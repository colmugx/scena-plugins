# ComfyUI (`official.comfyui`)

Control a local [ComfyUI](https://github.com/comfyanonymous/ComfyUI) instance from Scena's Agent and open its live web UI in the side pane.

## Prerequisites

Start ComfyUI locally before using this plugin:

- **ComfyUI Desktop**: `http://127.0.0.1:8000`
- **ComfyUI CLI (`python main.py`)**: `http://127.0.0.1:8188`
- **Custom endpoint**: set `endpoint` in **Settings › Plugins › ComfyUI**.

The plugin checks `/system_stats` before opening the WebView and reports an honest offline error instead of opening a blank page.

## Tools

| Tool | Purpose |
| :--- | :--- |
| `comfyui_status` | Probe `/system_stats` and `/queue` (version, GPU/VRAM, queue counts). |
| `comfyui_list_models` | List installed checkpoints, LoRAs, VAEs, ControlNets, or upscalers. |
| `comfyui_node_info` | Inspect a node class schema or search installed node classes. |
| `comfyui_generate` | Submit a text-to-image API workflow (`POST /prompt`) with optional LoRA. |
| `comfyui_run_workflow` | Submit an API-format workflow JSON graph (rejects UI-format exports). |
| `comfyui_get_result` | Check job status and fetch output filenames and `/view` URLs. |
| `comfyui_interrupt` | Interrupt the active generation and optionally clear pending queue. |
| `comfyui_open` | Verify reachability and open ComfyUI in the side pane. |

<details>
<summary>Configuration &amp; Permissions</summary>

### Permissions
| Permission | Purpose |
| :--- | :--- |
| `workspace.info` | Read workspace metadata for plugin context. |
| `plugin.storage` | Cache status, endpoint, and up to 10 recent jobs. |
| `network.http:127.0.0.1`, `network.http:localhost` | Call ComfyUI's REST API. Redirects to non-allowlisted hosts are blocked. |
| `webview:127.0.0.1`, `webview:localhost` *(High Risk)* | Open ComfyUI's web UI in the side pane through Scena's external URL authorization dialog. |

### Surfaces
- `launcher/comfyui_web` — App Launcher tile opening the live WebView.
- `right_pane/comfyui_panel` — Status, GPU/VRAM, queue counts, recent jobs, and quick controls.

### Settings
- `endpoint` — Leave empty to auto-detect `:8000` or `:8188`.
- `default_steps` (`20`), `default_cfg` (`7`), `default_width` / `default_height` (`1024` × `1024`).

### Hooks
- `before_tool` (`fail_closed: true`) — Validates URLs, non-empty prompts, and API-format workflow structure.
- `on_post_event` — Updates the right-pane card after `comfyui_*` tool calls.

</details>
