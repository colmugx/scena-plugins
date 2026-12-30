# `scena_ui:tree@1` UI Components Reference

This reference mirrors Scena's native renderer (`client/components/flex_tree.go`).

## Document Envelope & Hard Limits

```json
{
  "schema": "scena_ui:tree@1",
  "id": "community.my-plugin",
  "title": "Optional title",
  "root": { "type": "card", "children": [] }
}
```

- **Max nesting depth**: `32` (root is depth `0`). Deeper trees are rejected fail-closed.
- **Max total nodes**: `1024`. Larger trees are rejected fail-closed.
- Node `type` is case-insensitive (normalized to lowercase). Unknown `type` values render nothing.

---

## `layout` Properties (`FlexLayout`)

| Field | Accepted Values | Notes |
| :--- | :--- | :--- |
| `width`, `height` | `"fill"` \| `"100%"` \| `"intrinsic"` \| `"auto"` \| `number` \| `"120px"` | Numbers are DIPs (`>= 0`). |
| `min_width`, `max_width`, `min_height`, `max_height` | `number` | Applied when `> 0`. |
| `grow` | `number` | Flex grow factor when `> 0`. |
| `shrink` | `number` | Explicit flex shrink factor (e.g. `0` prevents shrinking). |
| `wrap` | `boolean` | Enables wrapping on `row` / flex containers. |
| `gap` | `number` | Spacing between children in DIPs. |
| `padding` | `number` \| `[v, h]` \| `[top, right, bottom, left]` | Uniform, 2-tuple, or 4-tuple DIPs. |
| `align` | `"start"` \| `"leading"` \| `"left"` \| `"top"` \| `"center"` \| `"end"` \| `"trailing"` \| `"right"` \| `"bottom"` \| `"stretch"` \| `"baseline"` | Cross-axis `AlignItems`. |
| `justify` | Same align keywords plus `"between"` / `"space_between"` / `"space-between"`, `"around"` / `"space_around"` / `"space-around"`, `"evenly"` / `"space_evenly"` / `"space-evenly"` | Main-axis `Justify`. |

> **Row default width rule**: `row` / `hstack` expands to full width when `layout.width === "fill"` or `layout.justify` is `between` / `around` / `evenly`. Otherwise it stays intrinsic with `shrink: 0` (when `grow == 0`, `!wrap`, and `shrink` is unset).

---

## `style` Properties (`FlexStyle`)

| Field | Accepted Values |
| :--- | :--- |
| `bg`, `fg`, `border` | Baskit semantic color token (see table below). |
| `border_width` | `number` (minimum hairline). |
| `radius` | `number` (corner radius in DIPs). |
| `elevation` | `"raised"` \| `"floating"` (applies shadow). |
| `text_role` | `"display"` (`26`), `"headline"`, `"title"`, `"body"`, `"row"`, `"secondary"` (default), `"label"`, `"fine"`. |
| `font_weight` | `"regular"` / `"normal"` (`400`), `"medium"` (`500`), `"semibold"` (`600`), `"bold"` (`700`). |
| `font_family` | `"mono"` (enables monospace + tabular numerals `tnum`) or default sans. |
| `single_line` | `boolean` (clamps `text` to one line; sets `shrink: 0` when `grow == 0` and `shrink` is unset). |
| `selectable` | `boolean` (allows text copy). |
| `button_variant` | `"primary"` \| `"destructive"` \| `"ghost"` \| `"default"` (any other value renders as `"default"`). |
| `opacity` | `number` (`0`..`1`). |

### Baskit Semantic Color Tokens

| Token | Aliases | Purpose |
| :--- | :--- | :--- |
| `canvas` | — | Window canvas background |
| `panel` | — | Subtle recessed surface (chips, tracks, code blocks) |
| `raised` | — | Card surface |
| `elevated` | — | Interactive/raised control surface |
| `line` | — | Standard divider / hairline border |
| `line_strong` | `linestrong` | Emphasized border |
| `fg` | `text` | Primary text |
| `muted` | — | Secondary text |
| `faint` | — | Subtle tertiary text / badges |
| `accent` | — | User-chosen theme accent |
| `accent_strong` | `accentstrong` | Hover/pressed accent |
| `accent_text` | `accenttext` | Foreground on `accent` fill |
| `running` | `info` | Informational / active state |
| `attention` | `warn`, `warning` | Warning / caution state |
| `danger` | `error` | Error / destructive state |
| `success` | `ok` | Positive / completed state |

---

## All 28 Node Types

### Layout Containers (8)

| `type` (alias) | Key Props | Behavior |
| :--- | :--- | :--- |
| `row` (`hstack`) | `layout`, `style`, `children` | Horizontal flex container. |
| `column` (`vstack`) | `layout`, `style`, `children` | Vertical flex container (defaults to `fill` width when unset). |
| `box` | `layout`, `style`, `children` | Generic container. |
| `card` | `title?`, `subtitle?`, `layout`, `style`, `children` | Rounded bordered card with optional header (defaults to `fill` width). |
| `split` | `layout`, `style`, `children` | Horizontal panes separated by vertical hairline dividers. |
| `scroll` | `layout`, `style`, `children` | Scrollable vertical column. |
| `overlay` (`zstack`) | `layout`, `style`, `children` | Stacks children on top of each other (children `>= 1` positioned absolutely). |
| `disclosure` | `key`, `title` / `label`, `open?`, `layout`, `style`, `children` | Expandable/collapsible section (state cached by `key`). |

### Layout Helpers (2)

| `type` | Key Props | Behavior |
| :--- | :--- | :--- |
| `spacer` | `layout` | Flexible spacer pushing siblings apart. |
| `divider` | `layout`, `style` | Full-width hairline horizontal divider. |

### Display Widgets (9)

| `type` | Key Props | Notes |
| :--- | :--- | :--- |
| `text` | `text`, `tone?`, `style`, `layout` | Styled text node. Use `style.single_line: true` for row titles/badges. |
| `markdown` | `text`, `layout` | Renders Markdown body text. |
| `code` | `text`, `language?`, `layout`, `style` | Selectable monospace code block (`language` accepted; no syntax-theme overrides). |
| `badge` | `text` / `label`, `tone?`, `style`, `layout` | Pill badge (20px high, tinted background). |
| `status_dot` | `tone?`, `layout.width?` | Circular status indicator (default `8px`). |
| `metric` | `label`, `text` / `value`, `delta?`, `tone?`, `layout`, `style` | KPI tile (`+` delta renders green, `-` renders red, tabular mono). |
| `kv` | `entries: [{ key, value }]`, `layout`, `style` | Key-value rows (values selectable). |
| `table` | `columns: string[]`, `rows: string[][]`, `layout`, `style` | Bordered data table with header row (cells selectable). |
| `icon` | `text` / `label`, `tone?`, `style` | **Only supports**: `"check"` (default), `"chevron"` / `"chevron_right"`, `"code"`. |

### Data Visualizations (2)

| `type` | Key Props | Notes |
| :--- | :--- | :--- |
| `chart` | `title?`, `chart_kind?: "bar" \| "stacked_bar"`, `segments: [{ label, value, value_label?, tone? }]` | Renders horizontal bars (default) or a stacked bar. |
| `heatmap` | `unit?`, `end_day?`, `cells: [{ day?, date?, value }]` | GitHub-style calendar heatmap (display-only, no cell click links). `day` is local epoch day integer. |

### Interactive Controls (7)

Every interactive control emits `onAction` (or `render` if `action_export` is omitted) with:
`input.action = { id: action_id, key: slot_key, payload: { ...action_payload, ...control_extra } }`.

| `type` | Key Props | `action.payload` Extra Fields |
| :--- | :--- | :--- |
| `button` | `label` / `text`, `action_id`, `action_payload?`, `disabled?`, `style.button_variant?` | None (sends `action_payload` only). |
| `tabs` | `key`, `items: [{ value, label, badge? }]`, `value?`, `action_id`, `action_payload?` | `{ value: string }` |
| `segmented` | `key`, `options: string[]`, `value?`, `action_id`, `action_payload?` | `{ value: string, index: number }` |
| `toggle` | `key`, `label?`, `value?: boolean`, `action_id`, `action_payload?` | `{ value: boolean }` |
| `select` | `key`, `label?`, `options: string[]`, `value?`, `action_id`, `action_payload?` | `{ value: string }` |
| `text_input` | `key`, `label?`, `value?: string`, `placeholder?`, `action_id`, `action_payload?` | `{ value: string }` |
| `slider` | `key`, `label?`, `value?: number`, `min?`, `max?` (defaults to `100` if `<= min`), `unit?`, `action_id`, `action_payload?` | `{ value: number }` |

> Always pass a unique, stable `key` on `tabs`, `segmented`, `toggle`, `select`, `text_input`, `slider`, and `disclosure`. Without `key`, widget state falls back to tree-index path and resets when siblings reorder.

---

## Not Supported in `scena_ui:tree@1`

- Images (`<img>`), custom SVGs, arbitrary icon names, avatars, audio/video
- Raw hex/RGB/HSL colors, CSS gradients, arbitrary CSS classes or animations
- Hyperlinks, external URL opening, or host session/page navigation
- Line charts, pie/donut charts, scatter plots, custom canvas drawing
- Modals, dialogs, popovers, tooltips (beyond built-in heatmap tooltips), context menus, drag-and-drop
