# Scena Plugins

Official plugin registry and developer templates for [Scena](https://github.com/colmugx/scena).

Plugins are installed on demand from **Settings › Plugins** inside Scena. Every file listed in `registry.json` is SHA-256 verified before installation, and plugins run with fail-closed declarative permissions.

## Official Plugins

| Plugin | Version | Runtime | Slot | Description |
| :--- | :--- | :--- | :--- | :--- |
| [`official.activity-calendar`](plugins/official.activity-calendar) | `2.1.0` | JS (`moejs`) | `welcome_quickbar/token_heatmap` | Display-only GitHub-style daily token consumption heatmap (no links, no navigation). |
| [`official.comfyui`](plugins/official.comfyui) | `1.0.0` | TS (`moejs`) | `launcher/comfyui_web`, `right_pane/comfyui_panel` | Control local ComfyUI from Scena's Agent (inspect GPUs/models/nodes, generate images, run API workflows, monitor/interrupt queue) and open ComfyUI in the side pane. |
| [`official.bilibili-study`](plugins/official.bilibili-study) | `1.0.0` | TS (`moejs`) | `right_pane/bili_study_panel`, `launcher/bili_player` | Study Bilibili videos with chapters, WBI-signed CC/AI subtitles, pinned author errata comments, timestamped player jumps, and optional local ASR/keyframe worker fallback. |
| [`official.video-studio`](plugins/official.video-studio) | `1.0.0` | TS (`moejs`) | `launcher/video_stage`, `right_pane/video_panel` | Video-as-Code editing workbench backed by a local FFmpeg/HyperFrames worker, live `scena-surface://` timeline preview, frame-to-composer capture, visual frame inspection, and async MP4 export. |

## Agent Skill & Shadow SDK

- [`skills/scena-plugin-dev/`](skills/scena-plugin-dev/SKILL.md) — Self-contained skill for AI coding agents and developers building Scena plugins. Includes an upfront feasibility & honesty gate, Manifest v2 contract (`surfaces`, `tools`, `hooks`, `http`, `webview`), shadow SDK reference ([`scena-sdk.md`](skills/scena-plugin-dev/references/scena-sdk.md)), `scena_ui:tree@1` component reference ([`ui-components.md`](skills/scena-plugin-dev/references/ui-components.md)), all 12 data projections ([`data-projections.md`](skills/scena-plugin-dev/references/data-projections.md)), and complete recipes.
- [`sdk/scena-sdk/scena-sdk.d.ts`](sdk/scena-sdk/scena-sdk.d.ts) — Ambient TypeScript declarations for Scena's host-injected shadow module `"scena-sdk"` (never published to npm; see [`sdk/scena-sdk/README.md`](sdk/scena-sdk/README.md)).

## Developer Templates

- [`templates/ts-plugin/`](templates/ts-plugin) — Zero-dependency TypeScript starter rendering `scena_ui:tree@1` Flex layout with isolated `plugin.storage` and MVU actions.
- [`templates/wasm-moonbit/`](templates/wasm-moonbit) — Reserved MoonBit WebAssembly starter (`.wasm` execution is currently reserved until Fuwabox's embedded Wasm runtime is attached; use JS/TS for plugins today).

## Submitting a Plugin

1. Add your plugin under `plugins/<plugin_id>/` with `manifest.json`, built `index.js` (or `plugin.wasm`), and `README.md`.
2. Add an entry to `registry.json` with exact SHA-256 digests for each distributed file.
3. Run `python3 scripts/validate_registry.py`.
4. Open a pull request.
