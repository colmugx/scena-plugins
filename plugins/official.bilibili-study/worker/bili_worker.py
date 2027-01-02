#!/usr/bin/env python3
"""Optional local L2 (ASR) and L3 (keyframe extraction) worker for Scena's
`official.bilibili-study` plugin.

Uses Python standard library only. Reports real availability of external CLI/ML
dependencies on GET /health and never fabricates missing capabilities.

Usage:
    python3 bili_worker.py --host 127.0.0.1 --port 8765
"""
from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import time
from typing import Any
from urllib.parse import urlparse
import uuid

MAX_FRAMES = 6
JOB_ID_RE = re.compile(r"^[a-f0-9]{12}$")
FRAME_NAME_RE = re.compile(r"^[a-zA-Z0-9._-]+\.jpg$")


def detect_asr_backend() -> str:
    if importlib.util.find_spec("mlx_whisper") is not None:
        return "mlx_whisper"
    if importlib.util.find_spec("faster_whisper") is not None:
        return "faster_whisper"
    if shutil.which("whisper"):
        return "whisper_cli"
    return "none"


def capabilities() -> dict[str, Any]:
    return {
        "ok": True,
        "yt_dlp": shutil.which("yt-dlp") is not None,
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "asr_backend": detect_asr_backend(),
    }


def video_url(bvid: str, page: int) -> str:
    p = max(1, int(page or 1))
    return f"https://www.bilibili.com/video/{bvid}/?p={p}"


def download_media(bvid: str, page: int, out_dir: Path, audio_only: bool, sessdata: str | None) -> Path:
    if not shutil.which("yt-dlp"):
        raise RuntimeError("yt-dlp is not installed on PATH.")
    tpl = str(out_dir / ("audio.%(ext)s" if audio_only else "video.%(ext)s"))
    cmd = [
        "yt-dlp",
        "--no-playlist",
        "-f",
        "bestaudio/best" if audio_only else "worstvideo[height<=720][ext=mp4]/worst[ext=mp4]/best[height<=720]",
        "-o",
        tpl,
    ]
    if sessdata:
        cmd.extend(["--add-header", f"Cookie: SESSDATA={sessdata}"])
    cmd.append(video_url(bvid, page))
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if proc.returncode != 0:
        raise RuntimeError(f"yt-dlp failed: {proc.stderr.strip()[-500:]}")
    candidates = sorted(out_dir.glob("audio.*" if audio_only else "video.*"))
    if not candidates:
        raise RuntimeError("yt-dlp exited cleanly but produced no output file.")
    return candidates[0]


def run_asr(audio_path: Path, backend: str, model: str, language: str | None) -> list[dict[str, Any]]:
    if backend == "mlx_whisper":
        import mlx_whisper  # type: ignore

        kwargs: dict[str, Any] = {}
        if language:
            kwargs["language"] = language
        result = mlx_whisper.transcribe(str(audio_path), path_or_hf_repo=model or "mlx-community/whisper-base-mlx", **kwargs)
        return [
            {"from": round(float(s["start"]), 2), "to": round(float(s["end"]), 2), "content": s["text"].strip()}
            for s in result.get("segments", [])
        ]
    if backend == "faster_whisper":
        from faster_whisper import WhisperModel  # type: ignore

        wm = WhisperModel(model or "base", compute_type="auto")
        segs, _ = wm.transcribe(str(audio_path), language=language or None)
        return [
            {"from": round(float(s.start), 2), "to": round(float(s.end), 2), "content": s.text.strip()}
            for s in segs
        ]
    if backend == "whisper_cli":
        out_dir = audio_path.parent / "whisper_out"
        out_dir.mkdir(exist_ok=True)
        cmd = ["whisper", str(audio_path), "--model", model or "base", "--output_format", "json", "--output_dir", str(out_dir)]
        if language:
            cmd.extend(["--language", language])
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
        if proc.returncode != 0:
            raise RuntimeError(f"whisper CLI failed: {proc.stderr.strip()[-500:]}")
        json_files = sorted(out_dir.glob("*.json"))
        if not json_files:
            raise RuntimeError("whisper CLI produced no JSON transcript.")
        data = json.loads(json_files[0].read_text(encoding="utf-8"))
        return [
            {"from": round(float(s["start"]), 2), "to": round(float(s["end"]), 2), "content": s["text"].strip()}
            for s in data.get("segments", [])
        ]
    raise RuntimeError("No local Whisper backend installed (install mlx-whisper, faster-whisper, or openai-whisper).")


def extract_frames_ffmpeg(
    video_path: Path,
    frames_dir: Path,
    timestamps: list[float] | None,
    scene_threshold: float,
    max_frames: int,
) -> list[dict[str, Any]]:
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is not installed on PATH.")
    frames_dir.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []
    limit = max(1, min(MAX_FRAMES, int(max_frames or MAX_FRAMES)))

    if timestamps:
        for idx, ts in enumerate(timestamps[:limit]):
            t = max(0.0, float(ts))
            out_file = frames_dir / f"frame_{idx:02d}.jpg"
            cmd = [
                "ffmpeg", "-y", "-ss", f"{t:.3f}", "-i", str(video_path),
                "-frames:v", "1", "-q:v", "4", "-vf", "scale='min(1280,iw)':-2", str(out_file),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if proc.returncode == 0 and out_file.is_file():
                results.append({"file": out_file.name, "ts_sec": round(t, 2)})
        return results

    thr = max(0.05, min(0.9, float(scene_threshold or 0.30)))
    pattern = str(frames_dir / "scene_%02d.jpg")
    cmd = [
        "ffmpeg", "-y", "-i", str(video_path),
        "-vf", f"select='gt(scene,{thr:.2f})',scale='min(1280,iw)':-2",
        "-vsync", "vfr", "-frames:v", str(limit), "-q:v", "4", pattern,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg scene detection failed: {proc.stderr.strip()[-500:]}")
    for idx, fpath in enumerate(sorted(frames_dir.glob("scene_*.jpg"))[:limit]):
        results.append({"file": fpath.name, "ts_sec": idx})
    return results


class WorkerState:
    def __init__(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.root = Path(tempfile.mkdtemp(prefix="scena-bili-worker-"))
        self.lock = threading.Lock()
        self.jobs: dict[str, dict[str, Any]] = {}

    def create_job(self, kind: str, payload: dict[str, Any]) -> dict[str, Any]:
        job_id = uuid.uuid4().hex[:12]
        job = {
            "job_id": job_id,
            "kind": kind,
            "status": "queued",
            "created_at": int(time.time()),
            "bvid": str(payload.get("bvid", "")),
            "page": int(payload.get("page") or 1),
        }
        with self.lock:
            self.jobs[job_id] = job
        thread = threading.Thread(target=self._run_job, args=(job_id, kind, payload), daemon=True)
        thread.start()
        return job

    def _update(self, job_id: str, **fields: Any) -> None:
        with self.lock:
            if job_id in self.jobs:
                self.jobs[job_id].update(fields)

    def _run_job(self, job_id: str, kind: str, payload: dict[str, Any]) -> None:
        job_dir = self.root / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        try:
            self._update(job_id, status="running")
            bvid = str(payload.get("bvid", "")).strip()
            page = int(payload.get("page") or 1)
            sessdata = payload.get("sessdata")
            if not re.match(r"^BV[0-9A-Za-z]{10}$", bvid):
                raise RuntimeError(f"Invalid bvid: {bvid}")

            if kind == "asr":
                backend = detect_asr_backend()
                if backend == "none":
                    raise RuntimeError("No local Whisper backend installed (mlx-whisper, faster-whisper, or whisper CLI).")
                audio_path = download_media(bvid, page, job_dir, True, str(sessdata) if sessdata else None)
                segments = run_asr(audio_path, backend, str(payload.get("model") or ""), str(payload.get("language") or "") or None)
                lines = [f"[{int(s['from']) // 60:02d}:{int(s['from']) % 60:02d}] {s['content']}" for s in segments]
                self._update(job_id, status="completed", backend=backend, segment_count=len(segments), transcript="\n".join(lines), segments=segments)
            elif kind == "keyframes":
                video_path = download_media(bvid, page, job_dir, False, str(sessdata) if sessdata else None)
                raw_ts = payload.get("timestamps")
                ts_list = [float(v) for v in raw_ts] if isinstance(raw_ts, list) else None
                frames = extract_frames_ffmpeg(
                    video_path,
                    job_dir / "frames",
                    ts_list,
                    float(payload.get("scene_threshold") or 0.30),
                    int(payload.get("max_frames") or MAX_FRAMES),
                )
                for f in frames:
                    f["url"] = f"{self.base_url}/frames/{job_id}/{f['file']}"
                self._update(job_id, status="completed", frames=frames)
            else:
                raise RuntimeError(f"Unknown job kind: {kind}")
        except Exception as exc:  # noqa: BLE001
            self._update(job_id, status="error", error=str(exc))

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self.lock:
            job = self.jobs.get(job_id)
            return dict(job) if job else None

    def frame_path(self, job_id: str, filename: str) -> Path | None:
        if not JOB_ID_RE.match(job_id) or not FRAME_NAME_RE.match(filename):
            return None
        candidate = (self.root / job_id / "frames" / filename).resolve()
        try:
            candidate.relative_to(self.root.resolve())
        except ValueError:
            return None
        return candidate if candidate.is_file() else None


def make_handler(state: WorkerState):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:
            return

        def _send_json(self, code: int, obj: Any) -> None:
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0") or "0")
            raw = self.rfile.read(min(length, 1 << 20)) if length > 0 else b"{}"
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}

        def do_GET(self) -> None:
            path = urlparse(self.path).path
            if path == "/health":
                self._send_json(200, capabilities())
                return
            if path.startswith("/jobs/"):
                job_id = path[len("/jobs/"):]
                job = state.get_job(job_id)
                if not job:
                    self._send_json(404, {"ok": False, "error": "job not found"})
                    return
                self._send_json(200, job)
                return
            if path.startswith("/frames/"):
                parts = path[len("/frames/"):].split("/")
                if len(parts) == 2:
                    fpath = state.frame_path(parts[0], parts[1])
                    if fpath is not None:
                        data = fpath.read_bytes()
                        self.send_response(200)
                        self.send_header("Content-Type", "image/jpeg")
                        self.send_header("Content-Length", str(len(data)))
                        self.end_headers()
                        self.wfile.write(data)
                        return
                self._send_json(404, {"ok": False, "error": "frame not found"})
                return
            self._send_json(404, {"ok": False, "error": "not found"})

        def do_POST(self) -> None:
            path = urlparse(self.path).path
            try:
                payload = self._read_json()
            except Exception as exc:  # noqa: BLE001
                self._send_json(400, {"ok": False, "error": str(exc)})
                return
            if path == "/jobs/asr":
                self._send_json(202, state.create_job("asr", payload))
                return
            if path == "/jobs/keyframes":
                self._send_json(202, state.create_job("keyframes", payload))
                return
            self._send_json(404, {"ok": False, "error": "not found"})

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="Scena Bilibili Study L2/L3 local worker")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    base_url = f"http://{args.host}:{args.port}"
    state = WorkerState(base_url)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(state))
    print(f"bili_worker listening on {base_url} capabilities={json.dumps(capabilities())}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if os.path.isdir(state.root):
            shutil.rmtree(state.root, ignore_errors=True)


if __name__ == "__main__":
    main()
