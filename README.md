# Scena Plugins

Official plugin registry and developer templates for [Scena](https://github.com/colmugx/scena).

Plugins are installed on demand from **Settings › Plugins** inside Scena. Every file listed in `registry.json` is SHA-256 verified before installation, and plugins run with fail-closed declarative permissions.

## Official Plugins

| Plugin | Version | Runtime | Slot | Description |
| :--- | :--- | :--- | :--- | :--- |
| [`official.activity-calendar`](plugins/official.activity-calendar) | `2.0.0` | JS (`moejs`) | `welcome_quickbar/token_heatmap` | Display-only GitHub-style daily token consumption heatmap (no links, no navigation). |

## Developer Templates

- [`templates/ts-plugin/`](templates/ts-plugin) — Zero-dependency TypeScript starter rendering `scena_ui:tree@1` Flex layout with isolated `plugin.storage` and MVU actions.
- [`templates/wasm-moonbit/`](templates/wasm-moonbit) — MoonBit WebAssembly starter targeting `moon build --target wasm --release` with Baskit-style ADT builders and the `fuwabox.host_call` ABI (opcodes `70` / `71`).

## Submitting a Plugin

1. Add your plugin under `plugins/<plugin_id>/` with `manifest.json`, built `index.js` (or `plugin.wasm`), and `README.md`.
2. Add an entry to `registry.json` with exact SHA-256 digests for each distributed file.
3. Run `python3 scripts/validate_registry.py`.
4. Open a pull request.
