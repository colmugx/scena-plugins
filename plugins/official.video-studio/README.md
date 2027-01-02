# Video Studio (`official.video-studio`)

Local Video-as-Code editing workbench for [Scena](https://github.com/colmugx/scena). Combines:

- **Local render worker (`worker/video_worker.py`)**: Wraps real local `ffprobe`, `ffmpeg`, and optional `hyperframes` CLI for media probing, silence detection, timeline storage, preview frame extraction, and async MP4 rendering.
- **Embedded side-pane stage (`assets/index.html`)**: Served via Scena's isolated `scena-surface://` scheme using `window.scenaBridge` for live `timeline_updated` / `render_progress` events, range quoting to Composer (`scenaBridge.quote`), frame capture to Composer (`scenaBridge.attachMedia`), and direct action calls (`scenaBridge.action`).
- **Right-pane control panel (`right_pane/video_panel`)**: Pure `render()` card displaying worker health, engine availability, active timeline metrics, render progress, and quick actions.
- **Multimodal frame inspection**: `video_snapshot_frames` returns up to **6 JPEG frames** as `tool.image` attachments so Scena's vision model can verify subtitle placement and framing before exporting.

## Start the Local Worker

Requires Python 3.9+ (stdlib only) plus `ffmpeg` / `ffprobe` on `PATH` (and optional `hyperframes` CLI):

```bash
python3 worker/video_worker.py --host 127.0.0.1 --port 8788
```

## Permissions

- `workspace.info`: Active workspace awareness.
- `storage`: Caches worker health, active timeline, and last render job.
- `http`: Allowlisted to `127.0.0.1` and `localhost`.
- `webview` (`HIGH RISK`): Hosts the local bundled `assets/index.html` inside `scena-surface://` (no external web origins required).

## Deferred Agent Tools

| Tool | Description |
| :--- | :--- |
| `video_status` | Probe local worker health (`ffmpeg`, `ffprobe`, `hyperframes`) and active timeline summary. |
| `video_probe` | Probe a local media file for duration, resolution, FPS, codecs, and optional silence intervals. |
| `video_apply_timeline` | Update clips, subtitles, and overlays, pushing `timeline_updated` to the live side-pane stage. |
| `video_snapshot_frames` | Extract up to 6 preview frames and return them as multimodal `tool.image` attachments. |
| `video_render` | Submit an async MP4 export job. |
| `video_render_status` | Poll render progress and push `render_progress` to the live stage. |
| `video_cancel_render` | Terminate a running render job. |
| `video_open_stage` | Probe worker health and open/focus the embedded `video_stage` WebView. |
