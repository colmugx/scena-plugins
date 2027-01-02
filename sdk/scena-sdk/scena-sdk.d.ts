/**
 * Ambient TypeScript definitions for Scena's host-provided shadow module
 * `"scena-sdk"`.
 *
 * Do NOT install this package from npm — Scena injects `"scena-sdk"` inside
 * its sandboxed JS/TS runtime and rejects all other external imports.
 */
declare module "scena-sdk" {
  export const SDK_VERSION: "1.0.0";

  export type SurfacePlacement =
    | "main_menu"
    | "launcher"
    | "right_pane"
    | "welcome_quickbar"
    | "welcome_hero"
    | "composer_strip";

  export const SURFACE: Readonly<{
    MAIN_MENU: "main_menu";
    LAUNCHER: "launcher";
    RIGHT_PANE: "right_pane";
    WELCOME_QUICKBAR: "welcome_quickbar";
    WELCOME_HERO: "welcome_hero";
    COMPOSER_STRIP: "composer_strip";
  }>;

  export type ColorToken =
    | "inherit"
    | "canvas"
    | "panel"
    | "raised"
    | "elevated"
    | "line"
    | "line_strong"
    | "fg"
    | "muted"
    | "faint"
    | "accent"
    | "accent_strong"
    | "accent_text"
    | "running"
    | "attention"
    | "danger"
    | "success";

  export type TextRole =
    | "display"
    | "headline"
    | "title"
    | "body"
    | "row"
    | "secondary"
    | "label"
    | "fine";

  export type FontWeight = "regular" | "medium" | "semibold" | "bold";
  export type FontFamily = "sans" | "mono";
  export type Elevation = "flat" | "raised" | "floating";
  export type ButtonVariant = "default" | "primary" | "secondary" | "ghost" | "destructive";
  export type Align = "start" | "center" | "end" | "stretch" | "baseline";
  export type Justify = "start" | "center" | "end" | "between" | "around" | "evenly";
  export type Extent = "intrinsic" | "fill" | number;
  export type Padding = number | [number, number] | [number, number, number, number];

  export interface FlexLayout {
    width?: Extent;
    height?: Extent;
    min_width?: number;
    max_width?: number;
    min_height?: number;
    max_height?: number;
    grow?: number;
    shrink?: number;
    wrap?: boolean;
    gap?: number;
    padding?: Padding;
    align?: Align;
    justify?: Justify;
  }

  export interface FlexStyle {
    bg?: ColorToken;
    fg?: ColorToken;
    border?: ColorToken;
    border_width?: number;
    radius?: number;
    elevation?: Elevation;
    text_role?: TextRole;
    font_weight?: FontWeight;
    font_family?: FontFamily;
    single_line?: boolean;
    selectable?: boolean;
    button_variant?: ButtonVariant;
    opacity?: number;
  }

  export interface TabItem {
    value: string;
    label: string;
    badge?: string;
  }

  export interface KVEntry {
    key: string;
    value: string;
  }

  export interface ChartSegment {
    label: string;
    value: number;
    value_label?: string;
    tone?: ColorToken;
  }

  export interface HeatmapCell {
    date?: string;
    day?: number;
    value: number;
  }

  export interface FlexNode {
    type: string;
    key?: string;
    layout?: FlexLayout;
    style?: FlexStyle;
    text?: string;
    title?: string;
    subtitle?: string;
    label?: string;
    placeholder?: string;
    delta?: string;
    unit?: string;
    tone?: ColorToken;
    language?: string;
    chart_kind?: "bar" | "stacked_bar";
    value?: unknown;
    min?: number;
    max?: number;
    step?: number;
    active?: boolean;
    disabled?: boolean;
    open?: boolean;
    options?: string[];
    items?: TabItem[];
    columns?: string[];
    rows?: string[][];
    entries?: KVEntry[];
    segments?: ChartSegment[];
    end_day?: number;
    cells?: HeatmapCell[];
    action_id?: string;
    action_payload?: Record<string, unknown>;
    children?: FlexNode[];
  }

  export interface FlexDocument {
    schema: "scena_ui:tree@1";
    id?: string;
    title?: string;
    root: FlexNode;
  }

  export type NodeProps = FlexLayout & {
    key?: string;
    layout?: FlexLayout;
    style?: FlexStyle;
    title?: string;
    subtitle?: string;
    label?: string;
    placeholder?: string;
    delta?: string;
    unit?: string;
    tone?: ColorToken;
    language?: string;
    chart_kind?: "bar" | "stacked_bar";
    value?: unknown;
    min?: number;
    max?: number;
    step?: number;
    disabled?: boolean;
    open?: boolean;
    action_id?: string;
    action_payload?: Record<string, unknown>;
    children?: Array<FlexNode | null | undefined | false>;
  };

  export type ChildList = Array<FlexNode | null | undefined | false>;

  export interface UIBuilder {
    node(type: string, props?: Record<string, unknown>, children?: ChildList): FlexNode;
    tree(root: FlexNode, opts?: { id?: string; title?: string }): FlexDocument;
    row(props?: NodeProps, children?: ChildList): FlexNode;
    column(props?: NodeProps, children?: ChildList): FlexNode;
    box(props?: NodeProps, children?: ChildList): FlexNode;
    card(props?: NodeProps, children?: ChildList): FlexNode;
    split(props?: NodeProps, children?: ChildList): FlexNode;
    scroll(props?: NodeProps, children?: ChildList): FlexNode;
    overlay(props?: NodeProps, children?: ChildList): FlexNode;
    disclosure(props?: NodeProps, children?: ChildList): FlexNode;
    spacer(props?: NodeProps): FlexNode;
    divider(props?: NodeProps): FlexNode;
    text(text: string, props?: NodeProps): FlexNode;
    markdown(text: string, props?: NodeProps): FlexNode;
    code(text: string, props?: NodeProps): FlexNode;
    badge(text: string, props?: NodeProps): FlexNode;
    statusDot(tone?: ColorToken, props?: NodeProps): FlexNode;
    metric(label: string, text: string, props?: NodeProps): FlexNode;
    kv(entries: KVEntry[], props?: NodeProps): FlexNode;
    table(columns: string[], rows: string[][], props?: NodeProps): FlexNode;
    chart(segments: ChartSegment[], props?: NodeProps): FlexNode;
    heatmap(cells: HeatmapCell[], props?: NodeProps): FlexNode;
    icon(name: "check" | "chevron" | "chevron_right" | "code", props?: NodeProps): FlexNode;
    button(label: string, props?: NodeProps): FlexNode;
    tabs(items: TabItem[], props?: NodeProps): FlexNode;
    segmented(options: string[], props?: NodeProps): FlexNode;
    toggle(label: string, props?: NodeProps): FlexNode;
    select(label: string, options: string[], props?: NodeProps): FlexNode;
    textInput(label: string, props?: NodeProps): FlexNode;
    slider(label: string, props?: NodeProps): FlexNode;
  }

  export const ui: Readonly<UIBuilder>;

  export interface HostContext {
    dark: boolean;
    accent: string;
    language: string;
    tz_offset_min: number;
    platform: string;
    arch: string;
  }

  export interface PluginActionEvent {
    id: string;
    key: string;
    payload?: Record<string, unknown>;
  }

  export interface PluginUIOutput {
    surface: SurfacePlacement | "rail_page" | "side_island";
    key: string;
    kind?: "scena_ui:tree@1";
    title?: string;
    body: FlexDocument;
  }

  export interface SurfaceEvent {
    key: string;
    type: string;
    payload?: unknown;
  }

  export interface ToolImageAttachment {
    kind: "image";
    media_type?: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
    /** Allowlisted http/https image URL fetched by the Scena host (never inside the plugin sandbox). */
    url?: string;
    /** Base64 image bytes (or `data:image/...;base64,...`), capped at 2 MiB decoded. */
    data_base64?: string;
    label?: string;
  }

  export interface WebViewSurfaceOptions {
    title?: string;
    /** External http/https URL (requires `permissions.webview` + user approval modal). */
    url?: string;
    /** Relative local asset directory served via `scena-surface://` (requires `permissions.webview`). */
    asset_dir?: string;
    initial_state?: Record<string, unknown>;
    ui?: PluginUIOutput;
    surface_events?: SurfaceEvent[];
    storage_patch?: Record<string, unknown>;
  }

  export interface OpenSurfaceRequest {
    key: string;
    kind: "webview";
    title?: string;
    url?: string;
    asset_dir?: string;
    initial_state?: Record<string, unknown>;
  }

  export interface SurfaceOutput {
    content?: string;
    is_error?: boolean;
    ui?: PluginUIOutput;
    open_surface?: OpenSurfaceRequest;
    surface_events?: SurfaceEvent[];
    storage_patch?: Record<string, unknown>;
  }

  export interface DSLOutputOptions {
    id?: string;
    title?: string;
    surface_events?: SurfaceEvent[];
    storage_patch?: Record<string, unknown>;
  }

  export const surface: Readonly<{
    dsl(placement: SurfacePlacement, key: string, root: FlexNode, opts?: DSLOutputOptions): SurfaceOutput;
    mainMenu(key: string, root: FlexNode, opts?: DSLOutputOptions): SurfaceOutput;
    rightPane(key: string, root: FlexNode, opts?: DSLOutputOptions): SurfaceOutput;
    webview(key: string, opts: Omit<WebViewSurfaceOptions, "ui" | "surface_events" | "storage_patch">): OpenSurfaceRequest;
    emit(key: string, type: string, payload?: unknown): SurfaceEvent;
    sidePaneWebView(key: string, opts: WebViewSurfaceOptions): SurfaceOutput;
  }>;

  export interface ToolOutput extends SurfaceOutput {
    content: string;
    is_error?: boolean;
    attachments?: ToolImageAttachment[];
  }

  export const tool: Readonly<{
    ok(content: string, opts?: Omit<ToolOutput, "content" | "is_error">): ToolOutput;
    error(content: string, opts?: Omit<ToolOutput, "content" | "is_error">): ToolOutput;
    image(opts: Omit<ToolImageAttachment, "kind">): ToolImageAttachment;
  }>;

  export interface HookOutput extends SurfaceOutput {
    decision?: "approve" | "approve_after_consent" | "reject";
    reason?: string;
    consent_scope?: string;
    append_ephemeral_context?: string;
    abort_reason?: string;
  }

  export const hook: Readonly<{
    approve(opts?: SurfaceOutput): HookOutput;
    approveAfterConsent(scope: string, opts?: SurfaceOutput): HookOutput;
    reject(reason: string, opts?: SurfaceOutput): HookOutput;
    appendContext(text: string): HookOutput;
    abort(reason: string): HookOutput;
    ack(opts?: SurfaceOutput): HookOutput;
  }>;

  export const storage: Readonly<{
    patch(entries: Record<string, unknown>): Record<string, unknown>;
    remove(key: string): Record<string, null>;
  }>;

  export interface HTTPRequestOptions {
    headers?: Record<string, string>;
    timeout_ms?: number;
  }

  export interface HTTPRequest extends HTTPRequestOptions {
    method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD" | "PATCH";
    url: string;
    body?: string;
  }

  export interface HTTPResponse {
    ok: boolean;
    status: number;
    status_text: string;
    headers: Record<string, string>;
    body: string;
    error?: string;
    json<T = unknown>(): T;
  }

  export const http: Readonly<{
    request(req: HTTPRequest): HTTPResponse;
    get(url: string, opts?: HTTPRequestOptions): HTTPResponse;
    post(url: string, body?: unknown, opts?: HTTPRequestOptions): HTTPResponse;
  }>;

  export interface PluginInput {
    end_day: number;
    title: string;
    unit: string;
    host: HostContext;
    settings?: Record<string, unknown>;
    action?: PluginActionEvent;
    storage?: Record<string, unknown>;
    days?: Array<{ day: number; tokens: number }>;
    usage_by_model?: Array<{
      provider: string;
      input: number;
      output: number;
      cached: number;
      total: number;
      requests: number;
    }>;
    quotas?: Array<{ provider: string; summary: unknown }>;
    sessions?: Array<{ id: string; title: string; updated_at: number; engine?: string; active: boolean }>;
    workspace?: { active_name: string; names: string[]; count: number };
    models?: Array<{ id: string; label: string; provider: string; active: boolean }>;
    activity?: { count: number };
    board?: { revision: number; tasks: unknown[] };
    band?: { guide_name: string };
    skills?: string[];
    profiles?: string[];
    mcp?: Record<string, string>;
  }

  export interface ToolInput extends PluginInput {
    tool: { name: string; arguments: Record<string, unknown> };
  }

  export interface BeforeToolInput extends PluginInput {
    hook: { stage: "before_tool"; tool: string; call_id: string; arguments: Record<string, unknown> };
  }

  export interface BeforeModelInput extends PluginInput {
    hook: { stage: "before_model"; last_user_text: string; message_count: number };
  }

  export interface PostEventInput extends PluginInput {
    hook: { stage: "on_post_event"; event_stage: string; payload: Record<string, unknown> };
  }

  export interface TurnHookInput extends PluginInput {
    hook: { stage: "on_turn_begin" | "on_turn_end"; phase: "begin" | "end" };
  }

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

  export function definePlugin<T extends PluginExports>(spec: T): T;
}
