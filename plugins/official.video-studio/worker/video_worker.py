#!/usr/bin/env python3
"""Local Video-as-Code worker for Scena's `official.video-studio` plugin.

Uses Python standard library only. Wraps real local `ffprobe`, `ffmpeg`, and
optional `hyperframes` CLI when installed. Sends CORS headers so Scena's
`scena-surface://` embedded WebView can scrub `<video crossorigin="anonymous">`
and capture frames onto `<canvas>` without tainting.

Usage:
    python3 video_worker.py --host 127.0.0.1 --port 8788
"""
from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import time
from typing import Any
from urllib.parse import parse_qs, urlparse
import uuid

MAX_FRAMES = 6
FRAME_NAME_RE = re.compile(r"^[a-zA-Z0-9._-]+\.jpg$")
SILENCE_START_RE = re.compile(r"silence_start:\s*([0-9.]+)")
SILENCE_END_RE = re.compile(r"silence_end:\s*([0-9.]+)")


def capabilities() -> dict[str, Any]:
    return {
        "ok": True,
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "ffprobe": shutil.which("ffprobe") is not None,
        "hyperframes": shutil.which("hyperframes") is not None,
    }


def probe_media(path: str, detect_silence: bool, noise_db: float, min_silence_sec: float) -> dict[str, Any]:
    p = Path(path).expanduser()
    if not p.is_file():
        raise FileNotFoundError(f"Media file not found: {p}")
    if not shutil.which("ffprobe"):
        raise RuntimeError("ffprobe is not installed on PATH.")
    cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json",
        "-show_format", "-show_streams", str(p),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {proc.stderr.strip()[-400:]}")
    info = json.loads(proc.stdout or "{}")
    fmt = info.get("format") or {}
    streams = info.get("streams") or []
    vstream = next((s for s in streams if s.get("codec_type") == "video"), None)
    astream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fps = 0.0
    if vstream and vstream.get("r_frame_rate") and "/" in str(vstream["r_frame_rate"]):
        num, den = str(vstream["r_frame_rate"]).split("/", 1)
        if float(den or 0) > 0:
            fps = round(float(num) / float(den), 3)
    out: dict[str, Any] = {
        "ok": True,
        "path": str(p.resolve()),
        "duration": round(float(fmt.get("duration") or 0), 3),
        "size_bytes": int(fmt.get("size") or 0),
        "width": int(vstream.get("width") or 0) if vstream else 0,
        "height": int(vstream.get("height") or 0) if vstream else 0,
        "fps": fps,
        "video_codec": vstream.get("codec_name") if vstream else None,
        "audio_codec": astream.get("codec_name") if astream else None,
    }
    if detect_silence and shutil.which("ffmpeg"):
        scmd = [
            "ffmpeg", "-i", str(p),
            "-af", f"silencedetect=noise={noise_db}dB:d={min_silence_sec}",
            "-f", "null", "-",
        ]
        sproc = subprocess.run(scmd, capture_output=True, text=True, timeout=120)
        silences: list[dict[str, float]] = []
        current_start: float | None = None
        for line in (sproc.stderr or "").splitlines():
            ms = SILENCE_START_RE.search(line)
            if ms:
                current_start = float(ms.group(1))
            me = SILENCE_END_RE.search(line)
            if me and current_start is not None:
                end = float(me.group(1))
                silences.append({"start": round(current_start, 3), "end": round(end, 3), "duration": round(end - current_start, 3)})
                current_start = None
        out["silences"] = silences
    return out


def escape_drawtext(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def format_srt_time(sec: float) -> str:
    ms = int(max(0.0, sec) * 1000)
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


class StudioState:
    def __init__(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.root = Path(tempfile.mkdtemp(prefix="scena-video-worker-"))
        self.frames_dir = self.root / "frames"
        self.frames_dir.mkdir(parents=True, exist_ok=True)
        self.renders_dir = self.root / "renders"
        self.renders_dir.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.timeline: dict[str, Any] = {
            "title": "Untitled Project",
            "width": 1280,
            "height": 720,
            "fps": 30,
            "duration": 0.0,
            "engine": "auto",
            "clips": [],
            "subtitles": [],
            "overlays": [],
        }
        self.jobs: dict[str, dict[str, Any]] = {}
        self.procs: dict[str, subprocess.Popen[str]] = {}

    def set_timeline(self, payload: dict[str, Any]) -> dict[str, Any]:
        clips_out: list[dict[str, Any]] = []
        total_dur = 0.0
        for raw in payload.get("clips") or []:
            if not isinstance(raw, dict) or not raw.get("path"):
                continue
            p = Path(str(raw["path"])).expanduser().resolve()
            if not p.is_file():
                raise FileNotFoundError(f"Clip not found: {p}")
            start = max(0.0, float(raw.get("start") or 0))
            end = float(raw["end"]) if raw.get("end") is not None else 0.0
            dur = max(0.0, end - start) if end > start else 0.0
            if dur <= 0 and shutil.which("ffprobe"):
                try:
                    dur = probe_media(str(p), False, -35, 0.4)["duration"]
                    dur = max(0.0, dur - start)
                except Exception:  # noqa: BLE001
                    dur = 0.0
            clips_out.append({
                "path": str(p),
                "start": round(start, 3),
                "end": round(start + dur, 3) if dur > 0 else round(end, 3),
                "duration": round(dur, 3),
                "label": str(raw.get("label") or p.name),
            })
            total_dur += dur

        tl = {
            "title": str(payload.get("title") or "Untitled Project"),
            "width": max(160, min(3840, int(payload.get("width") or 1280))),
            "height": max(160, min(3840, int(payload.get("height") or 720))),
            "fps": max(1, min(120, int(payload.get("fps") or 30))),
            "duration": round(total_dur, 3),
            "engine": str(payload.get("engine") or "auto"),
            "clips": clips_out,
            "subtitles": payload.get("subtitles") if isinstance(payload.get("subtitles"), list) else [],
            "overlays": payload.get("overlays") if isinstance(payload.get("overlays"), list) else [],
        }
        with self.lock:
            self.timeline = tl
        return tl

    def get_timeline(self) -> dict[str, Any]:
        with self.lock:
            return json.loads(json.dumps(self.timeline))

    def snapshot_frames(self, timestamps: list[float] | None, count: int) -> dict[str, Any]:
        if not shutil.which("ffmpeg"):
            raise RuntimeError("ffmpeg is not installed on PATH.")
        tl = self.get_timeline()
        clips = tl.get("clips") or []
        if not clips:
            raise RuntimeError("No clips on active timeline.")
        clip0 = clips[0]
        src = str(clip0["path"])
        base_start = float(clip0.get("start") or 0)
        dur = float(tl.get("duration") or 0) or 10.0
        limit = max(1, min(MAX_FRAMES, int(count or 4)))
        if timestamps:
            ts_list = [max(0.0, float(t)) for t in timestamps[:MAX_FRAMES]]
        else:
            step = dur / (limit + 1)
            ts_list = [round(step * (i + 1), 2) for i in range(limit)]
        frames: list[dict[str, Any]] = []
        for ts in ts_list:
            fname = f"snap_{uuid.uuid4().hex[:8]}.jpg"
            out_path = self.frames_dir / fname
            cmd = [
                "ffmpeg", "-y", "-ss", f"{base_start + ts:.3f}", "-i", src,
                "-frames:v", "1", "-q:v", "4", "-vf", "scale='min(1280,iw)':-2",
                str(out_path),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
            if proc.returncode == 0 and out_path.is_file():
                frames.append({
                    "file": fname,
                    "ts_sec": ts,
                    "url": f"{self.base_url}/frames/{fname}",
                })
        return {"ok": True, "frames": frames}

    def start_render(self, payload: dict[str, Any]) -> dict[str, Any]:
        tl = self.get_timeline()
        clips = tl.get("clips") or []
        if not clips:
            raise RuntimeError("No clips on active timeline to render.")
        requested_engine = str(payload.get("engine") or tl.get("engine") or "auto")
        if requested_engine == "hyperframes" and not shutil.which("hyperframes"):
            raise RuntimeError("hyperframes CLI is not installed on PATH.")
        if not shutil.which("ffmpeg"):
            raise RuntimeError("ffmpeg is not installed on PATH.")

        job_id = uuid.uuid4().hex[:12]
        out_raw = str(payload.get("output_path") or "").strip()
        out_path = Path(out_raw).expanduser().resolve() if out_raw else (self.renders_dir / f"export_{job_id}.mp4")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        engine = "hyperframes" if (requested_engine == "hyperframes" and shutil.which("hyperframes")) else "ffmpeg"

        job = {
            "job_id": job_id,
            "status": "queued",
            "progress": 0,
            "engine": engine,
            "output_path": str(out_path),
            "created_at": int(time.time()),
        }
        with self.lock:
            self.jobs[job_id] = job
        t = threading.Thread(target=self._run_render, args=(job_id, tl, out_path, str(payload.get("quality") or "standard"), engine), daemon=True)
        t.start()
        return dict(job)

    def _run_render(self, job_id: str, tl: dict[str, Any], out_path: Path, quality: str, engine: str) -> None:
        with self.lock:
            self.jobs[job_id]["status"] = "running"
            self.jobs[job_id]["progress"] = 10
        try:
            clips = tl["clips"]
            crf = "28" if quality == "draft" else "18" if quality == "high" else "22"
            preset = "veryfast" if quality == "draft" else "medium"
            work_dir = self.renders_dir / job_id
            work_dir.mkdir(parents=True, exist_ok=True)

            if len(clips) == 1:
                c0 = clips[0]
                cmd = ["ffmpeg", "-y"]
                if float(c0.get("start") or 0) > 0:
                    cmd.extend(["-ss", str(c0["start"])])
                cmd.extend(["-i", c0["path"]])
                if float(c0.get("duration") or 0) > 0:
                    cmd.extend(["-t", str(c0["duration"])])
            else:
                list_file = work_dir / "concat.txt"
                lines = []
                for idx, c in enumerate(clips):
                    seg = work_dir / f"seg_{idx:03d}.mp4"
                    scmd = ["ffmpeg", "-y"]
                    if float(c.get("start") or 0) > 0:
                        scmd.extend(["-ss", str(c["start"])])
                    scmd.extend(["-i", c["path"]])
                    if float(c.get("duration") or 0) > 0:
                        scmd.extend(["-t", str(c["duration"])])
                    scmd.extend([
                        "-vf", f"scale={tl['width']}:{tl['height']}:force_original_aspect_ratio=decrease,pad={tl['width']}:{tl['height']}:(ow-iw)/2:(oh-ih)/2",
                        "-r", str(tl["fps"]), "-c:v", "libx264", "-preset", "veryfast", "-crf", crf,
                        "-c:a", "aac", str(seg),
                    ])
                    subprocess.run(scmd, check=True, capture_output=True, text=True)
                    lines.append(f"file '{seg}'")
                list_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
                cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(list_file)]

            vf_parts = [
                f"scale={tl['width']}:{tl['height']}:force_original_aspect_ratio=decrease,pad={tl['width']}:{tl['height']}:(ow-iw)/2:(oh-ih)/2",
            ]
            subs = tl.get("subtitles") or []
            if subs:
                srt_path = work_dir / "subs.srt"
                srt_blocks = []
                for i, s in enumerate(subs, start=1):
                    srt_blocks.append(
                        f"{i}\n{format_srt_time(float(s.get('start') or 0))} --> {format_srt_time(float(s.get('end') or 1))}\n{s.get('text', '')}\n"
                    )
                srt_path.write_text("\n".join(srt_blocks), encoding="utf-8")
                escaped_srt = str(srt_path).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
                vf_parts.append(f"subtitles='{escaped_srt}'")
            for ovl in tl.get("overlays") or []:
                txt = escape_drawtext(str(ovl.get("text") or ""))
                if not txt:
                    continue
                pos = str(ovl.get("position") or "top")
                y_expr = "40" if pos == "top" else "(h-text_h)/2" if pos == "center" else "h-text_h-80"
                st = float(ovl.get("start") or 0)
                en = float(ovl.get("end") or st + 3)
                vf_parts.append(
                    f"drawtext=text='{txt}':fontcolor=white:fontsize=36:x=(w-text_w)/2:y={y_expr}:enable='between(t,{st},{en})'"
                )

            cmd.extend([
                "-vf", ",".join(vf_parts),
                "-r", str(tl["fps"]), "-c:v", "libx264", "-preset", preset, "-crf", crf,
                "-c:a", "aac", "-movflags", "+faststart", str(out_path),
            ])
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            with self.lock:
                self.procs[job_id] = proc
                self.jobs[job_id]["progress"] = 35
            _, stderr = proc.communicate()
            with self.lock:
                self.procs.pop(job_id, None)
                if self.jobs[job_id].get("status") == "cancelled":
                    return
                if proc.returncode == 0 and out_path.is_file():
                    self.jobs[job_id]["status"] = "completed"
                    self.jobs[job_id]["progress"] = 100
                else:
                    self.jobs[job_id]["status"] = "error"
                    self.jobs[job_id]["error"] = (stderr or "ffmpeg render failed")[-400:]
        except Exception as exc:  # noqa: BLE001
            with self.lock:
                self.procs.pop(job_id, None)
                if self.jobs[job_id].get("status") != "cancelled":
                    self.jobs[job_id]["status"] = "error"
                    self.jobs[job_id]["error"] = str(exc)

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self.lock:
            j = self.jobs.get(job_id)
            return dict(j) if j else None

    def cancel_job(self, job_id: str) -> dict[str, Any] | None:
        with self.lock:
            j = self.jobs.get(job_id)
            if not j:
                return None
            j["status"] = "cancelled"
            proc = self.procs.pop(job_id, None)
            snap = dict(j)
        if proc is not None:
            proc.terminate()
        return snap


def make_handler(state: StudioState):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:
            return

        def _cors(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")
            self.send_header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length")

        def _send_json(self, code: int, obj: Any) -> None:
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0") or "0")
            raw = self.rfile.read(min(length, 2 << 20)) if length > 0 else b"{}"
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}

        def _serve_range_file(self, fpath: Path, ctype: str) -> None:
            size = fpath.stat().st_size
            range_hdr = self.headers.get("Range")
            start, end = 0, size - 1
            status = 200
            if range_hdr and range_hdr.startswith("bytes="):
                spec = range_hdr[len("bytes="):].split(",")[0].strip()
                if "-" in spec:
                    a, b = spec.split("-", 1)
                    if a:
                        start = int(a)
                    if b:
                        end = min(size - 1, int(b))
                    status = 206
            length = max(0, end - start + 1)
            self.send_response(status)
            self._cors()
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(length))
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            with fpath.open("rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = fh.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            qs = parse_qs(parsed.query)
            if path == "/health":
                self._send_json(200, capabilities())
                return
            if path == "/timeline":
                self._send_json(200, state.get_timeline())
                return
            if path.startswith("/render/"):
                job = state.get_job(path[len("/render/"):])
                if not job:
                    self._send_json(404, {"ok": False, "error": "job not found"})
                    return
                self._send_json(200, job)
                return
            if path.startswith("/frames/"):
                fname = path[len("/frames/"):]
                if FRAME_NAME_RE.match(fname):
                    fpath = (state.frames_dir / fname).resolve()
                    if fpath.is_file() and fpath.parent == state.frames_dir.resolve():
                        self._serve_range_file(fpath, "image/jpeg")
                        return
                self._send_json(404, {"ok": False, "error": "frame not found"})
                return
            if path == "/media":
                if "clip" in qs:
                    idx = int(qs["clip"][0] or 0)
                    clips = state.get_timeline().get("clips") or []
                    if 0 <= idx < len(clips):
                        fpath = Path(str(clips[idx]["path"]))
                        if fpath.is_file():
                            ctype = mimetypes.guess_type(str(fpath))[0] or "video/mp4"
                            self._serve_range_file(fpath, ctype)
                            return
                if "job" in qs:
                    job = state.get_job(qs["job"][0])
                    if job and job.get("output_path"):
                        fpath = Path(str(job["output_path"]))
                        if fpath.is_file():
                            self._serve_range_file(fpath, "video/mp4")
                            return
                self._send_json(404, {"ok": False, "error": "media not found"})
                return
            self._send_json(404, {"ok": False, "error": "not found"})

        def do_POST(self) -> None:
            path = urlparse(self.path).path
            try:
                payload = self._read_json()
                if path == "/probe":
                    res = probe_media(
                        str(payload.get("path") or ""),
                        bool(payload.get("detect_silence")),
                        float(payload.get("noise_db") if payload.get("noise_db") is not None else -35),
                        float(payload.get("min_silence_sec") if payload.get("min_silence_sec") is not None else 0.4),
                    )
                    self._send_json(200, res)
                    return
                if path == "/timeline":
                    self._send_json(200, state.set_timeline(payload))
                    return
                if path == "/snapshot":
                    raw_ts = payload.get("timestamps")
                    ts_list = [float(v) for v in raw_ts] if isinstance(raw_ts, list) else None
                    res = state.snapshot_frames(ts_list, int(payload.get("count") or 4))
                    self._send_json(200, res)
                    return
                if path == "/render":
                    self._send_json(202, state.start_render(payload))
                    return
                if path.startswith("/render/") and path.endswith("/cancel"):
                    job_id = path[len("/render/"):-len("/cancel")]
                    job = state.cancel_job(job_id)
                    if not job:
                        self._send_json(404, {"ok": False, "error": "job not found"})
                        return
                    self._send_json(200, job)
                    return
                self._send_json(404, {"ok": False, "error": "not found"})
            except Exception as exc:  # noqa: BLE001
                self._send_json(400, {"ok": False, "error": str(exc)})

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="Scena Video Studio local worker")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8788)
    args = parser.parse_args()

    base_url = f"http://{args.host}:{args.port}"
    state = StudioState(base_url)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(state))
    print(f"video_worker listening on {base_url} capabilities={json.dumps(capabilities())}", flush=True)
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
