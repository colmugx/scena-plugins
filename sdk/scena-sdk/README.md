# `scena-sdk` (Built-In Shadow Module)

`scena-sdk` is a **shadow package** injected directly inside Scena's sandboxed JS/TS runtime. It is never published to npm, mooncakes, or luarocks, and any other external `import` specifier is rejected fail-closed at load time.

## TypeScript Setup

Point your `tsconfig.json` `include` at `scena-sdk.d.ts`:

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
| `"main_menu"` | `"rail_page"` | Main menu rail extension area (`scena_ui:tree@1`) |
| `"launcher"` | `"side_pane"` | App Launcher tile opening a side-pane WebView (`scena-surface://` or authorized URL) |
| `"right_pane"` | `"side_island"` | Right-hand side pane next to the chat area (`scena_ui:tree@1`) |

<details>
<summary>Allowlisted HTTP, Surface Events, Attachments &amp; Bridge</summary>

### Allowlisted HTTP (`http`)

Declare `permissions.http` in `manifest.json` to use `http.get`, `http.post`, and `http.request`:

```json
"permissions": {
  "http": {
    "enabled": true,
    "allow": [{ "host": "127.0.0.1" }, { "host": "localhost" }]
  }
}
```

Scena validates every request URL and HTTP redirect target against `permissions.http.allow` (fail-closed), enforces `http`/`https` only, caps request/response bodies (1 MiB / 8 MiB), and bounds timeouts (default 3s, max 10s). Transient network failures return `{ ok: false, status: 0, error }`.

### Surface Events &amp; Multimodal Tool Attachments

- **Live events**: Return `surface_events: [surface.emit(key, type, payload)]` from `render`, `onAction`, `onLaunch`, `onTool`, or hooks (requires `permissions.webview`, max `16` events per call).
- **Image attachments**: Return `attachments: [tool.image({ url, media_type?, label? })]` or `tool.image({ data_base64, media_type?, label? })` from `onTool` (max `6` images, `<= 2 MiB` decoded per image). Prefer allowlisted `url` so image bytes are fetched and staged directly by the host without consuming plugin sandbox memory.
- **Masked secret settings**: Declare `"type": "secret"` in `contributes.settings` to render a password-masked input with a Clear button in **Settings › Plugins** (stored in Scena's local plugin preferences).

### Embedded WebView Bridge (`window.scenaBridge`)

Pages served from a plugin's `asset_dir` (`scena-surface://`) receive `window.scenaBridge`:

- `ready()` — signal initialization and flush queued events (receives `init` with `initial_state`).
- `on(handler)` — subscribe to `init`, `state_update`, and events pushed via `surface.emit(...)`.
- `action(actionId, payload)` — invoke the plugin's `onAction` handler and await its JSON reply.
- `quote({ text, source, anchor })` — insert a cited blockquote directly into Scena's Composer.
- `attachMedia(dataBase64, mediaType, prefix)` — attach a captured image frame (`<= 2 MiB`, PNG/JPEG/WebP/GIF) directly to Composer.

</details>
