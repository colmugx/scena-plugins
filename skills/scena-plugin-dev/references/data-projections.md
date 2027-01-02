# Data Projections, Surfaces, Tools, Hooks, Settings & Storage Reference

This reference documents Scena's plugin host contract and injected payload shapes.

---

## Always-Injected `PluginInput` Fields

Present on every `render`, `onAction`, `onLaunch`, `onTool`, and hook invocation regardless of declared projections:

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

### Additional Inputs for Tools & `PipelineHook` Stages

```ts
interface ToolInput extends BasePluginInput {
  tool: { name: string; arguments: Record<string, unknown> };
}

interface BeforeToolInput extends BasePluginInput {
  hook: { stage: "before_tool"; tool: string; call_id: string; arguments: Record<string, unknown> };
}

interface BeforeModelInput extends BasePluginInput {
  hook: { stage: "before_model"; last_user_text: string; message_count: number };
}

interface PostEventInput extends BasePluginInput {
  hook: { stage: "on_post_event"; event_stage: string; payload: Record<string, unknown> };
}

interface TurnHookInput extends BasePluginInput {
  hook: { stage: "on_turn_begin" | "on_turn_end"; phase: "begin" | "end" };
}
```

### Output Envelopes

- `render` / `onAction` / `onLaunch` (`SurfaceOutput`):
  ```ts
  { content?: string; is_error?: boolean; ui?: PluginUIOutput; open_surface?: OpenSurfaceRequest; surface_events?: SurfaceEvent[]; storage_patch?: Record<string, unknown> }
  ```
- `onTool` (`ToolOutput`):
  ```ts
  { content: string; is_error?: boolean; ui?: PluginUIOutput; open_surface?: OpenSurfaceRequest; surface_events?: SurfaceEvent[]; attachments?: ToolImageAttachment[]; storage_patch?: Record<string, unknown> }
  ```
- Hooks (`HookOutput`):
  ```ts
  {
    decision?: "approve" | "approve_after_consent" | "reject";
    reason?: string;
    consent_scope?: string;
    append_ephemeral_context?: string;
    abort_reason?: string;
    ui?: PluginUIOutput;
    open_surface?: OpenSurfaceRequest;
    surface_events?: SurfaceEvent[];
    storage_patch?: Record<string, unknown>;
  }
  ```

---

## All 12 `permissions.projections`

Declare only the keys your plugin actually uses. Undeclared keys are never injected.

| Permission Key | Injected Field & Shape | Refresh Trigger | Explicitly Does NOT Include |
| :--- | :--- | :--- | :--- |
| `usage.dailyTokens` | `days: Array<{ day: number, tokens: number }>` (sorted ascending, positive totals only; up to 371 days) | Load + **live on every token spend** + setting/action/tool | Per-message tokens, prompt text, dollar cost |
| `usage.byModel` | `usage_by_model: Array<{ provider: string, input: number, output: number, cached: number, total: number, requests: number }>` | Load + setting/action/tool | Per-request history or prompts |
| `usage.quota` | `quotas: Array<{ provider: string, summary: unknown }>` | Load + setting/action/tool | Billing credentials or API keys |
| `sessions.summary` | `sessions: Array<{ id: string, title: string, updated_at: number, engine?: string, active: boolean }>` | Load + setting/action/tool | **Chat transcripts / message bodies / tool outputs** |
| `workspace.info` | `workspace: { active_name: string, names: string[], count: number }` | Load + setting/action/tool | **Absolute paths, file listings, file contents, git status/diff** |
| `models.catalog` | `models: Array<{ id: string, label: string, provider: string, active: boolean }>` | Load + setting/action/tool | API keys, endpoints, model switching |
| `runtime.activity` | `activity: { count: number }` | Load + setting/action/tool | Individual activity log lines |
| `board.tasks` | `board: { revision: number, tasks: unknown[] }` | Load + setting/action/tool | Direct task mutation API |
| `band.roster` | `band?: { guide_name: string }` (present when guide profile exists) | Load + setting/action/tool | Private agent memory / prompts |
| `skills.list` | `skills: string[]` | Load + setting/action/tool | Skill file contents |
| `profiles.list` | `profiles: string[]` | Load + setting/action/tool | Profile config contents |
| `mcp.status` | `mcp: Record<string, string>` (server name → status string) | Load + setting/action/tool | MCP tool calls or secrets |

---

## Network & Privileged Permissions

| Permission | Manifest Shape | Enforcement |
| :--- | :--- | :--- |
| **Allowlisted HTTP** | `"http": { "enabled": true, "allow": [{ "host": "127.0.0.1" }, { "host": "localhost" }] }` | Backed by `scena-sdk` `http.get`/`post`/`request`. Enforces `http`/`https` only, host allowlist on every request **and** redirect (`CheckRedirect`, max `5`), `1 MiB` req / `8 MiB` resp caps, `3 s` default / `10 s` max timeout. Policy violations throw; transient network failures return `{ ok: false, status: 0, error }`. |
| **WebView (High Risk)** | `"webview": { "enabled": true, "allow_hosts": ["127.0.0.1", "localhost"] }` (or `true` for local `asset_dir` only) | Independent highest-tier permission displaying a red `HIGH RISK` tag in **Settings › Plugins**. Allows opening `scena-surface://` local assets (`asset_dir` contained inside plugin root) or allowlisted external `http`/`https` URLs through Scena's 3-choice authorization dialog (`Don't Allow` / `Allow Once` / `Allow While Using`). |
| `permissions.allowed_host_tools` | `string[]` | **Not wired yet** — parsed as metadata only; plugins cannot call other host agent tools directly. |

---

## Surfaces Status (`contributes.surfaces[]` / legacy `contributes.slots[]`)

### Canonical Interactive Surfaces
| Surface | Alias | Status | Rendering Behavior |
| :--- | :--- | :--- | :--- |
| `main_menu` | `rail_page` | **Supported (Full)** | Appears in the left rail navigation; renders full `scena_ui:tree@1` FlexTree + actions in the primary island. |
| `launcher` | `side_pane` | **Supported (Full)** | Tile in the App Launcher bar. Click invokes `onLaunch` (or opens the declared `url` / `asset_dir`) in the side-pane WebView (`permissions.webview` required). |
| `right_pane` | `side_island` | **Supported (Full)** | Right-hand side pane next to the chat area. Upgraded to render full `scena_ui:tree@1` FlexTree + actions (as well as legacy `markdown`/`text`). Hidden when window width is narrow. |

### Legacy & Unrendered Slots
| Surface | Status | Rendering Behavior |
| :--- | :--- | :--- |
| `welcome_quickbar` | **Supported (Full)** | Renders `scena_ui:tree@1` Flex trees and routes actions on the empty new-session welcome screen. |
| `welcome_hero` | **Supported (Full)** | Replaces the default welcome hero heading with the first enabled `welcome_hero` plugin card (`scena_ui:tree@1`). |
| `composer_strip` | **Supported (Full)** | Renders compact chips above the composer (up to `4` visible chips; keep each chip compact and single-line). |
| `composer_toolbar` | **Not rendered yet** | Constant exists in host, not wired into UI. Use `composer_strip`, `right_pane`, or `main_menu`. |
| `status_droplet` | **Not rendered yet** | Constant exists in host, not wired into UI. Use `composer_strip`, `right_pane`, or `main_menu`. |

### Single UI Output Rule
Each call returns at most **one** `ui` object (plus optional `open_surface` and `storage_patch`). `ui.surface` (normalized via alias) and `ui.key` must exactly match a declared entry in `contributes.surfaces` or `contributes.slots`.

---

## User Settings (`contributes.settings`)

Settings appear automatically in **Settings › Plugins**, persist in Scena's local plugin preferences, and trigger an immediate plugin re-render on edit.

| `type` | Supported Fields | Injected Value Type |
| :--- | :--- | :--- |
| `"boolean"` | `key`, `label`, `description?`, `default?: boolean` | `boolean` |
| `"select"` | `key`, `label`, `description?`, `options: string[]`, `default?: string` | `string` |
| `"string"` | `key`, `label`, `description?`, `placeholder?`, `default?: string` | `string` |
| `"secret"` | `key`, `label`, `description?`, `placeholder?`, `default?: string` | `string` (password-masked input with Clear button) |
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
