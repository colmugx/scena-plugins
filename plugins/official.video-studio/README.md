# Video Studio (`official.video-studio`)

Local Video-as-Code editing workbench for [Scena](https://github.com/colmugx/scena) with live timeline preview, range quoting and frame capture to Composer, visual frame inspection, and async MP4 export.

## Quick Start

Requires Python 3.9+ (stdlib only) plus `ffmpeg` / `ffprobe` on `PATH` (and optional `hyperframes` CLI):

```bash
python3 worker/video_worker.py --host 127.0.0.1 --port 8788
```

## Tools

| Tool | Purpose |
| :--- | :--- |
| `video_status` | Probe local worker health (`ffmpeg`, `ffprobe`, `hyperframes`) and active timeline summary. |
| `video_probe` | Probe a local media file for duration, resolution, FPS, codecs, and optional silence intervals. |
| `video_apply_timeline` | Update clips, subtitles, and overlays, pushing `timeline_updated` to the live side-pane stage. |
| `video_snapshot_frames` | Extract up to 6 preview frames as multimodal `tool.image` attachments for visual inspection. |
| `video_render` | Submit an async MP4 export job. |
| `video_render_status` | Poll render progress and push `render_progress` to the live stage. |
| `video_cancel_render` | Terminate a running render job. |
| `video_open_stage` | Probe worker health and open or focus the embedded side-pane stage. |

<details>
<summary>Permissions &amp; Surface Bridge</summary>

### Permissions
- `workspace.info`: Active workspace context.
- `storage`: Caches worker health, active timeline, and last render job.
- `http`: Allowlisted to `127.0.0.1` and `localhost`.
- `webview` *(High Risk)*: Hosts the bundled `assets/index.html` inside an isolated local surface (no external web origins required).

### Surface Bridge (`assets/index.html`)
- Receives `timeline_updated`, `render_progress`, and `seek` events pushed via `surface.emit`.
- Sends selected timeline ranges to Composer via `window.scenaBridge.quote`.
- Attaches the current `<video>` frame to Composer via `window.scenaBridge.attachMedia`.
- Triggers sync, export, and cancel actions via `window.scenaBridge.action`.

</details>
