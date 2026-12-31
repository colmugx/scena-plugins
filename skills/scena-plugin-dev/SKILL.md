---
name: scena-plugin-dev
description: Build, modify, debug, or scope Scena desktop plugins (Manifest v2, moejs JS/TS runtime, scena_ui:tree@1 Flex UI, data projections, settings, and isolated KV storage). Enforces an upfront feasibility check so unsupported requests are reported honestly with exact reasons and supported alternatives.
---

# Scena Plugin Development

Use this skill whenever a user wants to design, build, debug, or evaluate a plugin for **Scena**.

Read the full reference files only when needed:
- UI layout, style tokens, all 28 node types, and action payloads: [`references/ui-components.md`](references/ui-components.md)
- `PluginInput`, all 12 data projections, surfaces, settings, and storage: [`references/data-projections.md`](references/data-projections.md)

---

## 1. Mandatory Feasibility & Honesty Gate (Run FIRST)

Before writing any code, classify every requirement in the user's request against Scena's **actual shipped runtime** (`moejs` + `scena_ui:tree@1`). Never pretend an unsupported capability exists.

### Supported Today

| Capability | Details |
| :--- | :--- |
| **Runtime** | Single-file ESM JavaScript or raw TypeScript (`entry.js`, authored in `.js` or `.ts` without JSX; multi-file bundles use `bun build --format=esm --external scena-sdk --minify`). Scena injects the host-only shadow module `"scena-sdk"` (never npm-installed; types in `sdk/scena-sdk/scena-sdk.d.ts`) and rejects all other external imports fail-closed. |
| **UI Surfaces** | Canonical interactive surfaces: `main_menu` (`rail_page`), `launcher` (App Launcher tile opening a side-pane WebView via `scena-surface://` or authorized http/https URL), and `right_pane` (`side_island`). Legacy slots: `welcome_quickbar`, `welcome_hero`, `composer_strip` (up to 4 visible chips). |
| **Allowlisted HTTP** | `http.get`, `http.post`, `http.request` from `"scena-sdk"` when `permissions.http` (`{ enabled: true, allow: [{ host }] }`) is declared. Enforces `http`/`https` only, host allowlist on every request **and** HTTP redirect, bounded bodies (`1 MiB` req / `8 MiB` resp), and timeouts (`3s` default, `10s` max). |
| **WebView (High Risk)** | Independent `permissions.webview` (`{ enabled: true, allow_hosts: [...] }`) lets plugins open local `asset_dir` (`scena-surface://`) or external http/https URLs in the side pane. Displays a red `HIGH RISK` tag in **Settings › Plugins**, and external URLs require the user's 3-choice authorization modal (`Don't Allow` / `Allow Once` / `Allow While Using`). |
| **Agent Tools & Hooks** | `contributes.tools` exposes deferred agent tools via `posoco-ext-pluginsys` (`LazyTools`, zero resident schema tax; exported via `onTool` or custom `export`). `contributes.hooks` exposes `PipelineHook` stages (`before_tool`, `before_model`, `on_post_event`, `on_turn_begin`, `on_turn_end`). |
| **Data Projections** | 12 read-only projections: `usage.dailyTokens`, `usage.byModel`, `usage.quota`, `sessions.summary`, `workspace.info`, `models.catalog`, `runtime.activity`, `board.tasks`, `band.roster`, `skills.list`, `profiles.list`, `mcp.status`. |
| **User Settings** | `contributes.settings` (`boolean`, `select`, `string`, `number`) rendered in **Settings › Plugins**, persisted in `gokv/bbolt`, injected as `input.settings`, triggering an immediate re-render on change. |
| **Plugin Storage** | Isolated per-plugin JSON KV store (`permissions.storage: true`): injected as `input.storage`, updated via returned `storage_patch` (shallow merge; `null` deletes a key; `1 MiB` max). |
| **Interactivity** | Synchronous MVU actions via `entry.js.action_export` (`onAction`, or `render` fallback when omitted), triggered by `button`, `tabs`, `segmented`, `toggle`, `select`, `text_input`, `slider`. `onLaunch` handles App Launcher clicks. |
| **UI Kit** | 28 `scena_ui:tree@1` node types (`depth <= 32`, `nodes <= 1024`) with Baskit semantic color tokens (auto Light/Dark & accent adaptation). |

### Partially Supported (Disclose Upfront)

- **Refresh cadence**: `usage.dailyTokens` re-renders live when tokens are consumed. All other projections refresh on plugin load, setting change, tool/hook execution, or user action — add an explicit **Refresh** button when users expect fresh reads.
- **No HTTP inside `render()`**: Keep `render()` pure (read cached `input.storage`); perform `http.*` probes inside `onAction`, `onLaunch`, `onTool`, or hooks so UI frames never block.
- **Single UI slot per call**: Each `render()` / `onAction()` invocation returns at most one `ui` object (plus optional `open_surface` and `storage_patch`).
- **Widget `icon` set**: Only `check`, `chevron` / `chevron_right`, and `code` exist.

### Unsupported Today (MUST State Honestly)

| Requested Feature | Why It Is Unsupported | Supported Alternative (If Any) |
| :--- | :--- | :--- |
| Unlisted outbound HTTP / WebSockets / arbitrary `fetch()` | Only synchronous `scena-sdk` `http.get`/`post`/`request` against `permissions.http.allow` hosts exists; no `fetch` or WebSockets. | Declare exact/wildcard hosts in `permissions.http.allow` and use `http.*` from `"scena-sdk"`. |
| Filesystem read/write, shell/git/subprocess, `process.env`, Node/Bun/DOM APIs | `moejs` is a pure sandboxed JS engine with no OS, Node, or browser globals (`URL` / `URLSearchParams` are not available either). | Build URLs with string interpolation + `encodeURIComponent`, store small state in `plugin.storage` (`<= 1 MiB`), or talk to a local companion HTTP service. |
| Chat transcripts / prompt or message content | `sessions.summary` only provides metadata (`id`, `title`, `updated_at`, `engine`, `active`). | Build session lists, counts, or engine breakdowns from metadata. |
| `/slash` commands, `@mention` completions | Not wired to JS plugins yet. | Expose capabilities via `contributes.tools` (deferred in `LazyTools`) or `contributes.surfaces`. |
| Background timers (`setTimeout`/`setInterval`), `async`/`await` host I/O, push polling | Plugins run synchronously per call (`250 ms` `render`, `5 s` hooks, `10 s` actions/tools, `32 MiB` memory). | Probe on demand in `onAction` / `onTool` / `onLaunch` or compute from `input.end_day` / `input.host.tz_offset_min`. |
| `.wasm` / `.aot` plugin execution | Manifest v2 reserves `entry.wasm` and `entry.aot`, but Scena ships no active Wasm/AOT executor today and fails closed on Wasm-only plugins. | Author and ship `entry.js` (TypeScript or JavaScript). |
| `composer_toolbar` / `status_droplet` surfaces | Constants exist in the host, but these surfaces are not rendered in the UI yet. | Use `composer_strip` (compact chip, max 4), `right_pane`, or `main_menu`. |
| Images, custom SVGs, raw hex/RGB colors, gradients, animations, audio/video in DSL | `scena_ui:tree@1` renders native desktop primitives using semantic tokens only. | Use Baskit tokens in DSL, or embed a rich web UI via `permissions.webview` (`asset_dir` or allowlisted URL). |
| Modals, popovers, context menus, drag-and-drop, line/pie/scatter charts in DSL | Not implemented in `scena_ui:tree@1`. | Use `disclosure`, `tabs`, `segmented`, `bar` / `stacked_bar` charts, `heatmap`, or a `webview` surface. |

### Honest Feedback Protocol

When a request asks for **any** unsupported feature:
1. **Lead with honesty**: Clearly name each unsupported part and its exact reason from the table above.
2. **Never fake it**: Do **not** write dead `fetch()` calls, fake mock API responses disguised as live data, Node imports, undocumented manifest fields, or Wasm-only bundles pretending Scena will run them.
3. **Offer the real subset**: If a meaningful part *is* achievable within Scena's supported surface (for example, building a local-only note/tracker card in `rail_page` instead of syncing to Notion via HTTP, or showing session counts/metadata instead of searching message bodies), clearly propose that exact scoped alternative before building it.

---

## 2. Manifest v2 Contract (`manifest.json`)

Every plugin lives in its own directory containing `manifest.json` and the declared entry file:

```json
{
  "plugin_id": "community.my-plugin",
  "name": "My Plugin",
  "version": "0.1.0",
  "author": "your-name",
  "description": "Concise one-line description.",
  "homepage": "https://github.com/your-name/scena-my-plugin",
  "entry": {
    "js": {
      "script_ref": "index.js",
      "export_name": "render",
      "action_export": "onAction"
    }
  },
  "permissions": {
    "projections": ["usage.byModel"],
    "storage": false
  },
  "contributes": {
    "slots": [
      {
        "surface": "welcome_quickbar",
        "key": "main_card",
        "title": "My Plugin"
      }
    ],
    "settings": []
  }
}
```

### Hard Validation Rules (Fail-Closed)
- `plugin_id`: required, matches `^[a-z0-9][a-z0-9._-]{1,63}$`.
- **Forbidden prefixes**: `posoco_ext_`, `scena_`, `cetas_`. Use `community.<name>` (or `official.<name>` for official repo plugins).
- `entry.js.script_ref`: required relative path contained inside the plugin directory (no `..`, no symlinks escaping root).
- `entry.js.export_name`: defaults to `"render"`.
- `entry.js.action_export`: optional; if omitted or missing, actions invoke `render(input)` with `input.action` set.
- **Slot allowlist**: Any `{ ui: { surface, key } }` returned at runtime **must** match an entry in `contributes.slots` exactly, otherwise the host rejects the output with `plugin permission denied`.
- `permissions.projections`: only declare projections you actually read. Undeclared projections are omitted from `input`.
- `permissions.storage`: must be `true` for `storage_patch` to persist.
- `contributes.settings`: only declared keys are merged into `input.settings` (undeclared keys are stripped).

---

## 3. Execution Model (`moejs`)

- Exports must be **synchronous** functions returning a plain JSON-serializable object: `{ ui?, storage_patch? }` (or `null`/`undefined`).
- **Limits**: `32 MiB` memory; `250 ms` (`render`), `5 s` (hooks), `10 s` (actions, `onLaunch`, and tools). Per-HTTP-request timeout defaults to `3 s` (`10 s` max).
- **State rule**: The host may reuse a JS runtime across calls and discards/recreates it on error or panic. **Never** keep durable state in module-level variables — persist everything via `storage_patch` and read it back from `input.storage`.
- **Shadow SDK only**: Import helpers (`ui`, `surface`, `tool`, `hook`, `storage`, `http`, `definePlugin`) strictly from `"scena-sdk"`. All other external imports fail closed.
- **Defensive input parsing**: Always guard optional fields (`input?.days ?? []`, `input?.settings ?? {}`, `input?.storage ?? {}`, `input?.usage_by_model ?? []`).
- **Date math**: Use `input.end_day` (local epoch day integer = `floor((unix + tz_offset_sec) / 86400)`) and `input.host.tz_offset_min` when computing day ranges so behavior matches the user's local timezone.
- **Pure JS only**: Avoid Node built-ins (`fs`, `path`, `crypto`, `process`), DOM APIs (`window`, `document`), `URL`/`URLSearchParams`, `fetch`, `setTimeout`, and `async`/`await`. Use `http.get`/`post`/`request` from `"scena-sdk"` for allowlisted HTTP.

---

## 4. Layout & Visual Craft Rules

- **Semantic tokens only**: Use Baskit color names (`canvas`, `panel`, `raised`, `elevated`, `line`, `line_strong`, `fg`, `muted`, `faint`, `accent`, `accent_strong`, `accent_text`, `running`, `attention`, `danger`, `success`). Never hardcode hex/RGB strings.
- **Prevent crushed row headers**: Put `style: { single_line: true }` on short title/label/badge `text` nodes inside `row`. Nested `row` containers default to intrinsic width (`shrink: 0`) unless `layout.width: "fill"` or `layout.justify: "between" | "around" | "evenly"`.
- **Restraint**: Avoid redundant helper labels and verbose descriptions — let clean layout, spacing, and hierarchy carry meaning.
- **Stable keys**: Give interactive controls (`tabs`, `segmented`, `toggle`, `select`, `text_input`, `slider`, `disclosure`) a stable `key` so client-side widget state persists across re-renders.
- **Tree limits**: Keep total nodes well under `1024` and nesting depth well under `32`. Pre-aggregate large series in JS instead of emitting hundreds of tiny nodes.
- **Respect settings**: When adding display toggles (e.g. `show_header`), read `input?.settings?.show_header ?? true` and conditionally omit the node rather than rendering an empty container.

---

## 5. Complete Recipes

### Recipe A: Read-Only Projection + User Settings (`welcome_quickbar`)

`manifest.json`:
```json
{
  "plugin_id": "community.model-usage",
  "name": "Model Usage",
  "version": "1.0.0",
  "author": "your-name",
  "description": "Display-only token breakdown by provider.",
  "entry": {
    "js": { "script_ref": "index.js", "export_name": "render" }
  },
  "permissions": {
    "projections": ["usage.byModel"]
  },
  "contributes": {
    "slots": [
      { "surface": "welcome_quickbar", "key": "provider_bars", "title": "Model Usage" }
    ],
    "settings": [
      { "key": "show_header", "type": "boolean", "label": "Show header", "default": true },
      { "key": "limit", "type": "number", "label": "Max providers", "default": 5, "min": 1, "max": 12, "step": 1 }
    ]
  }
}
```

`index.js` (single-file ESM, zero build step):
```js
function fmtTokens(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n);
}

export function render(input) {
  const settings = input?.settings ?? {};
  const showHeader = settings.show_header !== false;
  const limit = Math.max(1, Number(settings.limit) || 5);
  const items = (input?.usage_by_model ?? [])
    .filter((p) => (p?.total ?? 0) > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);

  const total = items.reduce((s, p) => s + p.total, 0);
  const children = [];

  if (showHeader) {
    children.push({
      type: "row",
      layout: { justify: "between", align: "center", gap: 8 },
      children: [
        { type: "text", text: "Model Usage", style: { text_role: "label", font_weight: "semibold", fg: "fg", single_line: true } },
        { type: "badge", text: fmtTokens(total) + " tokens", tone: "accent" },
      ],
    });
  }

  if (items.length === 0) {
    children.push({ type: "text", text: "No usage yet", style: { text_role: "fine", fg: "muted" } });
  } else {
    children.push({
      type: "chart",
      chart_kind: "bar",
      segments: items.map((p) => ({
        label: p.provider,
        value: p.total,
        value_label: fmtTokens(p.total),
      })),
    });
  }

  return {
    ui: {
      surface: "welcome_quickbar",
      key: "provider_bars",
      kind: "scena_ui:tree@1",
      title: "Model Usage",
      body: {
        schema: "scena_ui:tree@1",
        id: "community.model-usage",
        root: {
          type: "card",
          layout: { gap: 10, padding: [12, 16, 12, 16], width: "fill" },
          style: { bg: "raised", border: "line", radius: 12 },
          children,
        },
      },
    },
  };
}
```

### Recipe B: Interactive Stateful Plugin (`rail_page` + `storage_patch`)

```js
// Requires permissions.storage: true and slot { surface: "rail_page", key: "scratchpad" }
function buildView(notes, filter, draft) {
  const shown = filter === "pinned" ? notes.filter((n) => n.pinned) : notes;
  return {
    ui: {
      surface: "rail_page",
      key: "scratchpad",
      kind: "scena_ui:tree@1",
      title: "Notes",
      body: {
        schema: "scena_ui:tree@1",
        id: "community.notes",
        root: {
          type: "column",
          layout: { gap: 12, width: "fill" },
          children: [
            {
              type: "row",
              layout: { gap: 8, align: "center", width: "fill" },
              children: [
                {
                  type: "tabs",
                  key: "filter",
                  value: filter,
                  items: [
                    { value: "all", label: "All", badge: String(notes.length) },
                    { value: "pinned", label: "Pinned" },
                  ],
                  action_id: "set_filter",
                },
              ],
            },
            {
              type: "row",
              layout: { gap: 8, align: "end", width: "fill" },
              children: [
                { type: "text_input", key: "draft", value: draft, placeholder: "New note...", action_id: "set_draft", layout: { grow: 1 } },
                { type: "button", label: "Add", action_id: "add", style: { button_variant: "primary" } },
              ],
            },
            ...shown.map((note) => ({
              type: "card",
              key: "n-" + note.id,
              layout: { gap: 6, padding: [10, 12, 10, 12] },
              children: [
                {
                  type: "row",
                  layout: { justify: "between", align: "center", gap: 8 },
                  children: [
                    { type: "text", text: note.text, style: { text_role: "body", fg: "fg", selectable: true }, layout: { grow: 1 } },
                    {
                      type: "row",
                      layout: { gap: 4 },
                      children: [
                        { type: "button", label: note.pinned ? "Unpin" : "Pin", action_id: "toggle_pin", action_payload: { id: note.id }, style: { button_variant: "ghost" } },
                        { type: "button", label: "Delete", action_id: "delete", action_payload: { id: note.id }, style: { button_variant: "destructive" } },
                      ],
                    },
                  ],
                },
              ],
            })),
          ],
        },
      },
    },
    storage_patch: { notes, filter, draft: draft || null },
  };
}

export function render(input) {
  const s = input?.storage ?? {};
  return buildView(Array.isArray(s.notes) ? s.notes : [], s.filter === "pinned" ? "pinned" : "all", String(s.draft ?? ""));
}

export function onAction(input) {
  const s = input?.storage ?? {};
  let notes = Array.isArray(s.notes) ? s.notes.slice() : [];
  let filter = s.filter === "pinned" ? "pinned" : "all";
  let draft = String(s.draft ?? "");
  const act = input?.action ?? {};
  const p = act.payload ?? {};

  if (act.id === "set_filter" && (p.value === "all" || p.value === "pinned")) filter = p.value;
  if (act.id === "set_draft") draft = String(p.value ?? "");
  if (act.id === "add" && draft.trim()) {
    notes.unshift({ id: String(Date.now()), text: draft.trim(), pinned: false });
    draft = "";
  }
  if (act.id === "toggle_pin") notes = notes.map((n) => (n.id === p.id ? { ...n, pinned: !n.pinned } : n));
  if (act.id === "delete") notes = notes.filter((n) => n.id !== p.id);

  return buildView(notes, filter, draft);
}
```

### Recipe C: Compact Composer Chip (`composer_strip`)

Keep `composer_strip` chips compact, single-line, and low-noise (max 4 visible chips in the host):

```js
export function render(input) {
  const count = (input?.sessions ?? []).length;
  return {
    ui: {
      surface: "composer_strip",
      key: "session_count",
      kind: "scena_ui:tree@1",
      body: {
        schema: "scena_ui:tree@1",
        root: {
          type: "row",
          layout: { height: 28, padding: [0, 10, 0, 10], gap: 6, align: "center" },
          style: { bg: "panel", border: "line", radius: 14 },
          children: [
            { type: "status_dot", tone: "success", layout: { width: 6 } },
            { type: "text", text: count + " sessions", style: { text_role: "fine", fg: "muted", single_line: true } },
          ],
        },
      },
    },
  };
}
```

---

## 6. Build, Verify & Ship Workflow

### Bundle TypeScript / JSX (if authoring in `src/index.tsx`)
```bash
bun build src/index.tsx --outfile index.js --format=esm --target=browser --minify
```

### Local Smoke Test (Run Before Asking User to Install)
```bash
bun -e '
import * as fs from "node:fs";
const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
const mod = await import("./" + manifest.entry.js.script_ref);
const slots = new Set((manifest.contributes?.slots ?? []).map((s) => `${s.surface}/${s.key}`));
const t0 = performance.now();
const out = mod[manifest.entry.js.export_name || "render"]({
  end_day: 20815, title: "Tokens", unit: "tokens",
  host: { dark: false, accent: "blue", language: "en", tz_offset_min: 0, platform: "darwin", arch: "arm64" },
  settings: Object.fromEntries((manifest.contributes?.settings ?? []).map((s) => [s.key, s.default])),
  storage: {},
});
const dt = performance.now() - t0;
const json = JSON.stringify(out);
if (out?.ui && !slots.has(`${out.ui.surface}/${out.ui.key}`)) throw new Error("undeclared slot");
let count = 0, maxDepth = 0;
function walk(n, d) { if (!n) return; count++; if (d > maxDepth) maxDepth = d; for (const c of n.children ?? []) walk(c, d + 1); }
walk(out?.ui?.body?.root, 0);
if (count > 1024 || maxDepth > 32) throw new Error(`tree limits exceeded: nodes=${count}, depth=${maxDepth}`);
console.log(`OK nodes=${count} depth=${maxDepth} bytes=${json.length} time=${dt.toFixed(2)}ms`);
'
```

### Test in Scena
Open **Settings › Plugins › Install from local folder**, select the plugin directory, enable it, and use **Reload** after edits.

### Publish to `colmugx/scena-plugins`
1. Place files under `plugins/<plugin_id>/` (`manifest.json`, `index.js`, `README.md`, and optional `src/`).
2. Add an entry to `registry.json` with exact SHA-256 digests for every distributed file.
3. Run `python3 scripts/validate_registry.py` and open a pull request.
