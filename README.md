# Scena Plugins

Official plugin registry and developer resources for [Scena](https://github.com/colmugx/scena).

Install plugins directly from **Settings › Plugins** inside Scena. Every distributed file in `registry.json` is SHA-256 verified before installation, and plugins run with fail-closed declarative permissions.

## Official Plugins

| Plugin | Version | Description |
| :--- | :--- | :--- |
| [`official.activity-calendar`](plugins/official.activity-calendar) | `2.1.0` | Display-only GitHub-style daily token consumption heatmap for the welcome screen. |
| [`official.comfyui`](plugins/official.comfyui) | `1.0.0` | Control a local ComfyUI instance from Scena's Agent and open its web UI in the side pane. |
| [`official.bilibili-study`](plugins/official.bilibili-study) | `1.0.0` | Study Bilibili videos with chapters, WBI-signed subtitles, pinned errata comments, player jumps, and optional local ASR/keyframe fallback. |
| [`official.video-studio`](plugins/official.video-studio) | `1.0.0` | Video-as-Code editing workbench with live timeline preview, frame-to-composer capture, visual frame inspection, and async MP4 export. |

## Developer Resources

- [`sdk/scena-sdk/`](sdk/scena-sdk/) — TypeScript declarations and API guide for the built-in `"scena-sdk"` module.
- [`skills/scena-plugin-dev/`](skills/scena-plugin-dev/SKILL.md) — Skill for developers and coding agents building Scena plugins.
- [`templates/`](templates/) — Minimal starter templates.

<details>
<summary>Submitting a Plugin</summary>

1. Add your plugin under `plugins/<plugin_id>/` with `manifest.json`, entry script (or `.wasm`), and `README.md`.
2. Add an entry to `registry.json` with exact SHA-256 digests for every distributed file.
3. Run `python3 scripts/validate_registry.py`.
4. Open a pull request.

</details>

<details>
<summary>Repository Structure</summary>

```text
plugins/                 Official plugins indexed by registry.json
sdk/scena-sdk/           Ambient TypeScript definitions and SDK guide
skills/scena-plugin-dev/ Agent skill and contract references
templates/               Minimal plugin starter templates
scripts/                 Registry validation tooling
registry.json            Authoritative plugin index with SHA-256 digests
```

</details>
