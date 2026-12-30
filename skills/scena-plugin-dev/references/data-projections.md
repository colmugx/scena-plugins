# Data Projections, Surfaces, Settings & Storage Reference

This reference mirrors Scena's host injection code (`client/plugins_runtime.go`, `client/shell_layout.go`, `pod_host/plugin_host.go`, `pod_host/plugin_storage.go`).

---

## Always-Injected `PluginInput` Fields

Present on every `render(input)` and `onAction(input)` call regardless of declared projections:

```ts
interface BasePluginInput {
  end_day: number; // local epoch day = floor((unix + tz_offset_sec) / 86400)
  title: string;   // localized default title (e.g. "Token Activity")
  unit: string;    // localized default unit (e.g. "tokens")
  host: {
    dark: boolean;
    accent: string;
    language: string;
    tz_offset_min: number;
    platform: string; // e.g. "darwin", "linux", "windows"
    arch: string;     // e.g. "arm64", "amd64"
  };
  settings?: Record<string, boolean | string | number>; // only declared contributes.settings keys
  action?: {
    id: string;
    key: string;
    payload?: Record<string, unknown>;
  };
  storage?: Record<string, unknown>; // present when plugin `.storage.json` is non-empty
}
```

---

## All 12 `permissions.projections`

Declare only the keys your plugin actually uses. Undeclared keys are never injected.

| Permission Key | Injected Field & Shape | Refresh Trigger | Explicitly Does NOT Include |
| :--- | :--- | :--- | :--- |
| `usage.dailyTokens` | `days: Array<{ day: number, tokens: number }>` (sorted ascending, positive totals only; up to 371 days) | Load + **live on every token spend** + setting/action | Per-message tokens, prompt text, dollar cost |
| `usage.byModel` | `usage_by_model: Array<{ provider: string, input: number, output: number, cached: number, total: number, requests: number }>` | Load + setting/action | Per-request history or prompts |
| `usage.quota` | `quotas: Array<{ provider: string, summary: unknown }>` | Load + setting/action | Billing credentials or API keys |
| `sessions.summary` | `sessions: Array<{ id: string, title: string, updated_at: number, engine?: string, active: boolean }>` | Load + setting/action | **Chat transcripts / message bodies / tool outputs** |
| `workspace.info` | `workspace: { active_name: string, names: string[], count: number }` | Load + setting/action | **Absolute paths, file listings, file contents, git status/diff** |
| `models.catalog` | `models: Array<{ id: string, label: string, provider: string, active: boolean }>` | Load + setting/action | API keys, endpoints, model switching |
| `runtime.activity` | `activity: { count: number }` | Load + setting/action | Individual activity log lines |
| `board.tasks` | `board: { revision: number, tasks: unknown[] }` | Load + setting/action | Direct task mutation API |
| `band.roster` | `band?: { guide_name: string }` (present when guide profile exists) | Load + setting/action | Private agent memory / prompts |
| `skills.list` | `skills: string[]` | Load + setting/action | Skill file contents |
| `profiles.list` | `profiles: string[]` | Load + setting/action | Profile config contents |
| `mcp.status` | `mcp: Record<string, string>` (server name → status string) | Load + setting/action | MCP tool calls or secrets |

### Unwired Manifest Fields (Do NOT Rely On)
- `permissions.http`: parsed as metadata only — **no outbound network bridge exists**.
- `permissions.allowed_host_tools`: parsed as metadata only — **plugins cannot invoke agent tools**.

---

## Surfaces Status (`contributes.slots[].surface`)

| Surface | Status | Rendering Behavior |
| :--- | :--- | :--- |
| `welcome_quickbar` | **Supported (Full)** | Renders `scena_ui:tree@1` Flex trees and routes actions on the empty new-session welcome screen. |
| `welcome_hero` | **Supported (Full)** | Replaces the default welcome hero heading with the first enabled `welcome_hero` plugin card (`scena_ui:tree@1`). |
| `rail_page` | **Supported (Full)** | Appears in the left rail navigation; renders full `scena_ui:tree@1` Flex tree + actions in the primary island. |
| `composer_strip` | **Supported (Full)** | Renders compact chips above the composer (up to `4` visible chips; keep each chip compact and single-line). |
| `side_island` | **Partial** | Renders right-hand panel using `body.markdown` or `body.text` **only**. Does **not** render `scena_ui:tree@1` Flex trees or route FlexTree actions yet; hidden when window width is narrow. |
| `composer_toolbar` | **Not rendered yet** | Constant exists in host, not wired into UI. Use `composer_strip` or `rail_page`. |
| `status_droplet` | **Not rendered yet** | Constant exists in host, not wired into UI. Use `composer_strip` or `rail_page`. |

### Single UI Output Rule
Each call to `render(input)` or `onAction(input)` returns at most **one** `ui` object:
```ts
{ ui?: { surface, key, kind?: "scena_ui:tree@1", title?, body }, storage_patch?: Record<string, unknown> }
```
`ui.surface` and `ui.key` must exactly match a declared entry in `manifest.json -> contributes.slots`.

---

## User Settings (`contributes.settings`)

Settings appear automatically in **Settings › Plugins**, persist in `gokv/bbolt`, and trigger an immediate plugin re-render on edit.

| `type` | Supported Fields | Injected Value Type |
| :--- | :--- | :--- |
| `"boolean"` | `key`, `label`, `description?`, `default?: boolean` | `boolean` |
| `"select"` | `key`, `label`, `description?`, `options: string[]`, `default?: string` | `string` |
| `"string"` | `key`, `label`, `description?`, `placeholder?`, `default?: string` | `string` |
| `"number"` | `key`, `label`, `description?`, `default?: number`, `min?`, `max?`, `step?` | `number` |

Only keys declared in `contributes.settings` are passed in `input.settings`; saved values override defaults, and non-declared keys are stripped.

---

## Isolated Plugin Storage (`permissions.storage`)

- Stored in `<plugin_dir>/.storage.json`, isolated per plugin.
- **Size limit**: `1 MiB` (`1048576` bytes). Oversized patches are rejected.
- **Requires** `"permissions": { "storage": true }` in `manifest.json` for `storage_patch` writes to persist.
- **Merge semantics**: Top-level shallow merge:
  - Setting a key to a JSON value creates or overwrites that key.
  - Setting a key to `null` deletes that key.
  - Omitted keys remain untouched.
- Writes are atomic (temp file + rename).
