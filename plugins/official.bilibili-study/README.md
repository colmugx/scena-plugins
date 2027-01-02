# Bilibili Study (`official.bilibili-study`)

Study Bilibili videos directly inside [Scena](https://github.com/colmugx/scena) with a two-tier workflow:

- **Built-in (zero dependencies)**: Resolves BV/av IDs and `b23.tv` links, fetches metadata/parts/chapters, signs requests to retrieve CC/AI subtitles, pulls pinned author errata comments, and opens a timestamped side-pane player.
- **Optional local worker (L2 / L3)**: Run `worker/bili_worker.py` for async audio transcription (ASR) and smart keyframe extraction returning up to 6 images as multimodal attachments.

## Tools

| Tool | Tier | Purpose |
| :--- | :--- | :--- |
| `bili_fetch_video` | L1 | Fetch metadata, multi-part pages, chapters, and subtitle availability. |
| `bili_get_subtitles` | L1 | Fetch timestamped `[mm:ss]` CC/AI subtitles. |
| `bili_get_comments` | L1 | Fetch pinned author errata/reference comments and top-liked comments. |
| `bili_open_player` | L1 | Open or seek the side-pane Bilibili WebView player to a timestamp. |
| `bili_worker_status` | L2/L3 | Probe `bili_worker.py` health and installed local tools. |
| `bili_transcribe_audio` | L2 | Submit an async audio transcription job to the local worker. |
| `bili_extract_frames` | L3 | Submit an async keyframe extraction job (scene-change or explicit timestamps). |
| `bili_job_status` | L2/L3 | Poll a worker job; returns up to 6 images on completed keyframe jobs. |

## Optional Local Worker

Requires Python 3.9+ (stdlib only), plus `yt-dlp` and `ffmpeg` (and `mlx-whisper`, `faster-whisper`, or `whisper` CLI for L2 ASR):

```bash
python3 worker/bili_worker.py --host 127.0.0.1 --port 8765
```

Set **Local Worker Endpoint** in **Settings › Plugins › Bilibili Study** to `http://127.0.0.1:8765`.

<details>
<summary>Permissions &amp; Settings</summary>

### Permissions
- `storage`: Caches WBI keys, study history (up to 15 videos), and worker status.
- `http`: Allowlisted to `api.bilibili.com`, `aisubtitle.hdslb.com`, `b23.tv`, `www.bilibili.com`, `127.0.0.1`, and `localhost`.
- `webview` *(High Risk)*: Allowlisted to `player.bilibili.com` for side-pane playback (gated by Scena's external URL authorization dialog).

### Settings
| Key | Type | Purpose |
| :--- | :--- | :--- |
| `sessdata` | `secret` | Optional `SESSDATA` cookie (masked input) for AI-generated subtitles. |
| `worker_endpoint` | `string` | Optional local worker URL (leave empty for L1-only mode). |
| `summary_style` | `select` | Summary preset hint (`concise`, `academic`, `code_walkthrough`). |

</details>
