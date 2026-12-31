# ComfyUI (`official.comfyui`)

Official Scena plugin for controlling a real local [ComfyUI](https://github.com/comfyanonymous/ComfyUI) instance from Scena's Agent and opening the ComfyUI web UI inside Scena's side-pane WebView.

## Prerequisites

Run ComfyUI locally before using this plugin:

- **ComfyUI Desktop**: defaults to `http://127.0.0.1:8000`
- **ComfyUI CLI (`python main.py`)**: defaults to `http://127.0.0.1:8188`
- **Custom endpoint**: configure `endpoint` in **Settings › Plugins › ComfyUI** (if on another host, add it to `permissions.http.allow` and `permissions.webview.allow_hosts`).

The plugin probes `/system_stats` before opening the WebView or running tools. If ComfyUI is offline, it reports an honest offline error and does not open a blank WebView.

## Permissions

| Permission | Purpose |
| :--- | :--- |
| `workspace.info` | Read workspace metadata for plugin context. |
| `plugin.storage` | Cache last probed status, endpoint, and up to 10 recent jobs. |
| `network.http:127.0.0.1`, `network.http:localhost` | Call ComfyUI's REST API (`/system_stats`, `/queue`, `/object_info`, `/prompt`, `/history`, `/interrupt`). Redirects to non-allowlisted hosts are blocked. |
| `webview:127.0.0.1`, `webview:localhost` *(High Risk)* | Open ComfyUI's web UI in the side pane through Scena's 3-choice external URL authorization dialog (`Don't Allow` / `Allow Once` / `Allow While Using`). |

## Surfaces

- **App Launcher (`launcher/comfyui_web`)**: Probes ComfyUI and opens the live WebView in Scena's side pane.
- **Right Pane (`right_pane/comfyui_panel`)**: Shows online/offline status, ComfyUI version, GPU/VRAM, live queue counts, recent jobs, and **Refresh** / **Open ComfyUI** / **Interrupt** controls.

## Settings

- `endpoint` — Leave empty to auto-detect `:8000` (Desktop) or `:8188` (CLI).
- `default_steps` — Default sampling steps (`20`).
- `default_cfg` — Default CFG scale (`7`).
- `default_width` / `default_height` — Default latent dimensions (`1024` × `1024`).

## Agent Tools (Deferred in `LazyTools`)

| Tool | Purpose |
| :--- | :--- |
| `comfyui_status` | Probe `/system_stats` and `/queue` (version, GPU/VRAM, queue counts). |
| `comfyui_list_models` | List installed checkpoints, LoRAs, VAEs, ControlNets, or upscalers from `/object_info`. |
| `comfyui_node_info` | Inspect a node class schema or search installed node classes. |
| `comfyui_generate` | Build and submit a txt2img API workflow (`POST /prompt`), auto-picking the first installed checkpoint if omitted. Supports optional LoRA. |
| `comfyui_run_workflow` | Submit any arbitrary ComfyUI API-format workflow JSON graph (`POST /prompt`). Rejects UI-format `{ "nodes": [...] }` exports. |
| `comfyui_get_result` | Check execution status (`running`/`pending`/`completed`/`error`) and fetch output filenames and `/view` URLs. |
| `comfyui_interrupt` | Interrupt the active generation (`POST /interrupt`) and optionally clear pending queue. |
| `comfyui_open` | Verify ComfyUI is reachable and open its WebView in the side pane. |

## Pipeline Hooks

- `before_tool` (`fail_closed: true`): Validates endpoint/URL arguments on `comfyui_open`, non-empty prompts on `comfyui_generate`, and API-format graph structure on `comfyui_run_workflow`.
- `on_post_event`: Records the last completed `comfyui_*` tool in plugin storage and refreshes the right-pane status card.
