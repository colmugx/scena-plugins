# `scena-sdk` (Host Shadow Module)

`scena-sdk` is a **shadow package** injected directly inside Scena's sandboxed `moejs` runtime. It is never published to npm, mooncakes, or luarocks, and any other external `import` specifier is rejected fail-closed at load time.

## TypeScript Setup

Point your `tsconfig.json` `types` or `include` at `scena-sdk.d.ts` (for example, inside this repo):

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true
  },
  "include": ["index.ts", "../../sdk/scena-sdk/scena-sdk.d.ts"]
}
```

Scena compiles raw `.ts` files directly — no bundler required for single-file plugins. If you bundle multiple local files with `bun build`, keep `"scena-sdk"` external:

```bash
bun build src/index.ts --outfile index.js --format=esm --external scena-sdk --minify
```

## Surface Placements

| Placement | Alias | Where It Renders |
| :--- | :--- | :--- |
| `"main_menu"` | `"rail_page"` | Main menu rail extension area (renders `scena_ui:tree@1` DSL) |
| `"launcher"` | `"side_pane"` | App Launcher bar tile that opens a side-pane WebView (`scena-surface://` or authorized external URL) |
| `"right_pane"` | `"side_island"` | Right-hand side pane next to the chat area (renders `scena_ui:tree@1` DSL) |

## Allowlisted HTTP (`http`)

Plugins can call local or external HTTP APIs with `http.get`, `http.post`, and `http.request` only when `manifest.json` declares `permissions.http`:

```json
"permissions": {
  "http": {
    "enabled": true,
    "allow": [{ "host": "127.0.0.1" }, { "host": "localhost" }]
  }
}
```

Scena validates every request URL and HTTP redirect target against `permissions.http.allow` (fail-closed), enforces `http`/`https` schemes only, caps request/response bodies (1 MiB / 8 MiB), and bounds timeouts (default 3s, max 10s). Transient network failures return `{ ok: false, status: 0, error }` so plugins can report honest offline diagnostics.

## Surface Events & Multimodal Tool Attachments

- **Push live events to embedded surfaces**: Return `surface_events: [surface.emit(key, type, payload)]` from `render`, `onAction`, `onLaunch`, `onTool`, or hooks (requires `permissions.webview`, max `16` events per call).
- **Return images to Scena's vision model**: Return `attachments: [tool.image({ url, media_type?, label? })]` or `tool.image({ data_base64, media_type?, label? })` from `onTool` (max `6` images, `<= 2 MiB` decoded per image). Prefer allowlisted `url` so image bytes are fetched and staged directly by the Go host without consuming `moejs` memory.
- **Masked secret settings**: Declare `"type": "secret"` in `contributes.settings` to render a password-masked input with a Clear button in **Settings › Plugins** (stored only in `gokv/bbolt`).

## Embedded WebView Bridge (`window.scenaBridge`)

Pages served from a plugin's `asset_dir` (`scena-surface://`) receive `window.scenaBridge`:

- `window.scenaBridge.ready()` — signal initialization and flush queued events (receives `init` with `initial_state`).
- `window.scenaBridge.on(handler)` — subscribe to `init`, `state_update`, and custom events pushed via `surface.emit(...)`.
- `window.scenaBridge.action(actionId, payload)` — invoke the plugin's `onAction` handler and await its JSON reply.
- `window.scenaBridge.quote({ text, source, anchor })` — insert a cited blockquote directly into Scena's Composer.
- `window.scenaBridge.attachMedia(dataBase64, mediaType, prefix)` — attach a captured image frame (`<= 2 MiB`, PNG/JPEG/WebP/GIF) directly to Composer.
