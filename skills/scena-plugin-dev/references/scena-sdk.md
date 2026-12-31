# `scena-sdk` Shadow Module Reference

`"scena-sdk"` is Scena's **host-injected shadow ES module** provided directly inside the sandboxed `moejs` runtime (`pod_host/scena_sdk.go`). It is **never** published to npm, mooncakes, or luarocks.

- Any `import` from a specifier other than `"scena-sdk"` is **rejected fail-closed** at load time.
- TypeScript definitions live in [`../../../sdk/scena-sdk/scena-sdk.d.ts`](../../../sdk/scena-sdk/scena-sdk.d.ts).
- Single-file `.ts` plugins (without JSX) compile directly in Scena — no bundler required.
- Multi-file bundles (or TSX) must keep `"scena-sdk"` external:
  ```bash
  bun build src/index.ts --outfile index.js --format=esm --external scena-sdk --minify
  ```

---

## Constants

### `SDK_VERSION`
Current shadow SDK version string (`"1.0.0"`).

### `SURFACE`
```ts
export const SURFACE: Readonly<{
  MAIN_MENU: "main_menu";             // alias: "rail_page"
  LAUNCHER: "launcher";               // alias: "side_pane"
  RIGHT_PANE: "right_pane";           // alias: "side_island"
  WELCOME_QUICKBAR: "welcome_quickbar";
  WELCOME_HERO: "welcome_hero";
  COMPOSER_STRIP: "composer_strip";
}>;
```

---

## `ui` — `scena_ui:tree@1` Flex Builders

Every `ui.*` helper produces a plain `FlexNode` JSON object and automatically:
- Hoists layout shorthand props (`gap`, `padding`, `width`, `height`, `min_width`, `max_width`, `min_height`, `max_height`, `grow`, `shrink`, `align`, `justify`, `wrap`) into `node.layout`.
- Preserves `key` at the top level and merges explicit `props.layout`.
- Filters out `null`, `undefined`, and `false` children.

```ts
// Generic & document wrapper
ui.node(type, props?, children?)
ui.tree(root, { id?, title? }) // -> { schema: "scena_ui:tree@1", id?, title?, root }

// Layout containers
ui.row(props?, children?)
ui.column(props?, children?)
ui.box(props?, children?)
ui.card(props?, children?)
ui.split(props?, children?)
ui.scroll(props?, children?)
ui.overlay(props?, children?)
ui.disclosure(props?, children?)
ui.spacer(props?)
ui.divider(props?)

// Display nodes
ui.text(text, props?)
ui.markdown(text, props?)
ui.code(text, props?)
ui.badge(text, props?)
ui.statusDot(tone?, props?)
ui.metric(label, text, props?)
ui.kv(entries, props?)             // entries: Array<{ key: string; value: string }>
ui.table(columns, rows, props?)    // columns: string[], rows: string[][]
ui.chart(segments, props?)         // chart_kind: "bar" | "stacked_bar"
ui.heatmap(cells, props?)          // cells: Array<{ date?: string; day?: number; value: number }>
ui.icon(name, props?)              // "check" | "chevron" | "chevron_right" | "code"

// Interactive controls (emit action_id + action_payload)
ui.button(label, props?)
ui.tabs(items, props?)             // items: Array<{ value, label, badge? }>
ui.segmented(options, props?)      // options: string[]
ui.toggle(label, props?)
ui.select(label, options, props?)
ui.textInput(label, props?)
ui.slider(label, props?)
```

See [`ui-components.md`](ui-components.md) for all semantic color tokens, text roles, button variants, and action payload shapes.

---

## `surface` — Surface & WebView Output Helpers

```ts
surface.dsl(placement, key, root, { id?, title?, storage_patch? })
surface.mainMenu(key, root, { id?, title?, storage_patch? })
surface.rightPane(key, root, { id?, title?, storage_patch? })

// Build a WebView open_surface request (requires permissions.webview)
surface.webview(key, {
  title?: string;
  url?: string;                        // external http/https URL (3-choice auth modal)
  asset_dir?: string;                  // relative local dir served via scena-surface://
  initial_state?: Record<string, unknown>;
})

// Convenience wrapper returning { open_surface, ui?, storage_patch? }
surface.sidePaneWebView(key, {
  title?, url?, asset_dir?, initial_state?, ui?, storage_patch?
})
```

> **Note:** `open_surface` requests fail closed unless `manifest.json` declares `permissions.webview: { enabled: true, allow_hosts: [...] }`. External `http`/`https` URLs always pass through Scena's 3-choice authorization dialog (`Don't Allow` / `Allow Once` / `Allow While Using`). Local `asset_dir` paths must stay inside the plugin directory (no `..` or escaping symlinks).

---

## `http` — Host-Governed Allowlisted HTTP

Available only when `manifest.json` declares:
```json
"permissions": {
  "http": {
    "enabled": true,
    "allow": [{ "host": "127.0.0.1" }, { "host": "localhost" }]
  }
}
```

### Methods
```ts
http.request(req: {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD" | "PATCH";
  url: string;
  headers?: Record<string, string>;
  body?: string;
  timeout_ms?: number;
}): HTTPResponse

http.get(url: string, opts?: { headers?: Record<string, string>; timeout_ms?: number }): HTTPResponse

// Objects passed as `body` are JSON-stringified with Content-Type: application/json
http.post(url: string, body?: unknown, opts?: { headers?: Record<string, string>; timeout_ms?: number }): HTTPResponse
```

### `HTTPResponse`
```ts
interface HTTPResponse {
  ok: boolean;                       // true for 2xx responses
  status: number;                    // 0 on transport error
  status_text: string;
  headers: Record<string, string>;   // lowercased keys
  body: string;
  error?: string;
  json<T = unknown>(): T;            // JSON.parse(this.body || "null")
}
```

### Security & Runtime Limits
- **Schemes**: `http` and `https` only; control bytes rejected.
- **Host allowlist**: Enforced on the initial URL **and every HTTP redirect** (`CheckRedirect`, max `5` redirects). Exact host (`"127.0.0.1"`) or wildcard suffix (`"*.example.com"`).
- **Body caps**: Request `<= 1 MiB`, response `<= 8 MiB`.
- **Timeouts**: Default `3 s`, max `10 s` (bounded by the caller's execution timeout).
- **Error semantics**: Policy violations (missing permission, disallowed host, disallowed redirect, disallowed method, oversized body) **throw** `ErrPluginPermission`. Transient transport errors (connection refused, DNS error, timeout) return `{ ok: false, status: 0, error }` so plugins can probe local services honestly.
- **Keep `render()` pure**: Perform `http.*` calls only inside `onAction`, `onLaunch`, `onTool`, or hooks — never inside `render()`.

---

## `tool`, `hook`, `storage`, `definePlugin`

### `tool` (for `contributes.tools`)
```ts
tool.ok(content: string, opts?: { ui?, open_surface?, storage_patch? })
tool.error(content: string, opts?: { ui?, open_surface?, storage_patch? })
```
`onAction` and `onLaunch` can also return `tool.error(...)` with `ui` and `storage_patch` — Scena updates the UI card and surfaces `content` as an alarm toast without opening a broken WebView.

### `hook` (for `contributes.hooks` `PipelineHook` stages)
```ts
hook.approve(opts?: SurfaceOutput)
hook.approveAfterConsent(consent_scope: string, opts?: SurfaceOutput)
hook.reject(reason: string, opts?: SurfaceOutput)
hook.appendContext(text: string)
hook.abort(reason: string)
hook.ack(opts?: SurfaceOutput)
```

### `storage` (for `permissions.storage: true`)
```ts
storage.patch(entries: Record<string, unknown>)
storage.remove(key: string) // -> { [key]: null }
```

### `definePlugin`
Identity helper providing full TypeScript inference across all exported lifecycle handlers:
```ts
export interface PluginExports {
  render?: (input: PluginInput) => SurfaceOutput | null | undefined;
  onAction?: (input: PluginInput) => SurfaceOutput | null | undefined;
  onLaunch?: (input: PluginInput) => SurfaceOutput | null | undefined;
  onTool?: (input: ToolInput) => ToolOutput | null | undefined;
  beforeTool?: (input: BeforeToolInput) => HookOutput | null | undefined;
  beforeModel?: (input: BeforeModelInput) => HookOutput | null | undefined;
  onPostEvent?: (input: PostEventInput) => HookOutput | null | undefined;
  onTurnBegin?: (input: TurnHookInput) => HookOutput | null | undefined;
  onTurnEnd?: (input: TurnHookInput) => HookOutput | null | undefined;
}
```
