# Bilibili Study (`official.bilibili-study`)

Study Bilibili videos directly inside [Scena](https://github.com/colmugx/scena) with a progressive two-tier architecture:

- **L1 (Zero dependencies, pure `moejs`)**: Works immediately after installing the plugin. Resolves BV/av URLs and `b23.tv` short links, fetches video metadata/parts/chapters, signs `/x/player/wbi/v2` requests with WBI + pure JS MD5 to retrieve CC/AI subtitles, pulls pinned author errata comments, and opens a timestamped side-pane Bilibili WebView player.
- **L2 + L3 (Optional local worker)**: Start `worker/bili_worker.py` when a video has no subtitles or contains heavy slides/formulas/code. Submits async audio transcription (ASR) and smart keyframe extraction jobs; completed keyframe jobs return up to **6 JPEG images** as multimodal `tool.image` attachments so Scena's vision model can inspect them directly.

## Permissions

- `storage`: Caches WBI mixin keys, study history (up to 15 videos), and worker status.
- `http`: Allowlisted to `api.bilibili.com`, `aisubtitle.hdslb.com`, `b23.tv`, `www.bilibili.com`, `127.0.0.1`, and `localhost`.
- `webview` (`HIGH RISK`): Allowlisted strictly to `player.bilibili.com` for side-pane timestamped playback (guarded by Scena's 3-choice external URL authorization modal).

## Settings

| Key | Type | Purpose |
| :--- | :--- | :--- |
| `sessdata` | `secret` | Optional `SESSDATA` cookie (masked input) to unlock Bilibili AI-generated subtitles. |
| `worker_endpoint` | `string` | Optional local `bili_worker.py` URL (e.g. `http://127.0.0.1:8765`). Leave empty for L1-only mode. |
| `summary_style` | `select` | Preset hint (`concise`, `academic`, `code_walkthrough`). |

## Optional Local Worker (L2 / L3)

`worker/bili_worker.py` uses Python 3.9+ standard library only and honestly reports installed dependencies via `GET /health`:

- **L2 ASR** requires `yt-dlp` plus one of `mlx-whisper`, `faster-whisper`, or the `whisper` CLI.
- **L3 Keyframes** requires `yt-dlp` and `ffmpeg`.

```bash
python3 worker/bili_worker.py --host 127.0.0.1 --port 8765
```

Then set **Worker Endpoint** in **Settings › Plugins › Bilibili Study** to `http://127.0.0.1:8765`.

## Deferred Agent Tools

| Tool | Tier | Description |
| :--- | :--- | :--- |
| `bili_fetch_video` | L1 | Fetch metadata, multi-part pages, chapters, and subtitle availability. |
| `bili_get_subtitles` | L1 | Fetch WBI-signed timestamped `[mm:ss]` CC/AI subtitles. |
| `bili_get_comments` | L1 | Fetch pinned author errata/reference comments and top-liked comments. |
| `bili_open_player` | L1 | Open or seek the side-pane Bilibili WebView player to a timestamp. |
| `bili_worker_status` | L2/L3 | Probe `bili_worker.py` health and available local tools. |
| `bili_transcribe_audio` | L2 | Submit an async audio transcription job to the local worker. |
| `bili_extract_frames` | L3 | Submit an async keyframe extraction job (scene-change or explicit timestamps). |
| `bili_job_status` | L2/L3 | Poll an async worker job; returns up to 6 `tool.image` attachments on completed keyframe jobs. |
