import {
  http,
  hook,
  storage,
  surface,
  tool,
  ui,
  type BeforeToolInput,
  type FlexNode,
  type PluginInput,
  type PostEventInput,
  type ToolInput,
} from "scena-sdk";

const PLUGIN_ID = "official.comfyui";
const PANEL_KEY = "comfyui_panel";
const WEBVIEW_KEY = "comfyui_web";
const CLIENT_ID = "scena-comfyui";
const DEFAULT_ENDPOINTS = ["http://127.0.0.1:8000", "http://127.0.0.1:8188"];
const MAX_RECENT_JOBS = 10;

interface CachedState {
  checked?: boolean;
  online?: boolean;
  endpoint?: string;
  version?: string;
  gpu_label?: string;
  vram_free_gb?: number;
  vram_total_gb?: number;
  queue_running?: number;
  queue_pending?: number;
  last_error?: string;
  tried?: string[];
  updated_at?: number;
}

interface RecentJob {
  prompt_id: string;
  status: string;
  label?: string;
  output?: string;
  endpoint?: string;
}

interface ModelQuerySpec {
  key: string;
  nodeClass: string;
  inputField: string;
}

const MODEL_SPECS: ModelQuerySpec[] = [
  { key: "checkpoints", nodeClass: "CheckpointLoaderSimple", inputField: "ckpt_name" },
  { key: "loras", nodeClass: "LoraLoader", inputField: "lora_name" },
  { key: "vaes", nodeClass: "VAELoader", inputField: "vae_name" },
  { key: "controlnets", nodeClass: "ControlNetLoader", inputField: "control_net_name" },
  { key: "upscalers", nodeClass: "UpscaleModelLoader", inputField: "model_name" },
];

function isHTTPURL(raw: string): boolean {
  const s = raw.trim();
  return s.startsWith("http://") || s.startsWith("https://");
}

function normalizeEndpoint(raw: string): string {
  let s = raw.trim();
  while (s.endsWith("/")) {
    s = s.slice(0, -1);
  }
  return s;
}

function isLocalDefaultEndpoint(raw: string): boolean {
  const s = normalizeEndpoint(raw);
  return s.startsWith("http://127.0.0.1:") || s.startsWith("http://localhost:");
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function toFiniteNumber(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toPositiveInt(v: unknown, fallback: number, min: number, max: number): number {
  const n = Math.floor(toFiniteNumber(v, fallback));
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function truncate(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(0, maxLen - 3)) + "...";
}

function getConfiguredEndpoint(input: PluginInput): string {
  const raw = String(input?.settings?.endpoint ?? "").trim();
  return raw ? normalizeEndpoint(raw) : "";
}

function getCachedState(input: PluginInput): CachedState {
  const raw = input?.storage?.state;
  if (isPlainObject(raw)) {
    return raw as CachedState;
  }
  return {};
}

function getRecentJobs(input: PluginInput): RecentJob[] {
  const raw = input?.storage?.recent_jobs;
  if (!Array.isArray(raw)) return [];
  const out: RecentJob[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (isPlainObject(item) && typeof item.prompt_id === "string" && item.prompt_id) {
      out.push({
        prompt_id: item.prompt_id,
        status: typeof item.status === "string" ? item.status : "queued",
        label: typeof item.label === "string" ? item.label : undefined,
        output: typeof item.output === "string" ? item.output : undefined,
        endpoint: typeof item.endpoint === "string" ? item.endpoint : undefined,
      });
    }
  }
  return out;
}

function upsertRecentJob(jobs: RecentJob[], next: RecentJob): RecentJob[] {
  const out: RecentJob[] = [next];
  for (let i = 0; i < jobs.length && out.length < MAX_RECENT_JOBS; i++) {
    if (jobs[i].prompt_id !== next.prompt_id) {
      out.push(jobs[i]);
    }
  }
  return out;
}

function parseJSONSafe(body: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(body);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function getCandidates(input: PluginInput, overrideURL?: string): string[] {
  const explicit = overrideURL ? normalizeEndpoint(overrideURL) : "";
  if (explicit) return [explicit];

  const configured = getConfiguredEndpoint(input);
  if (configured) return [configured];

  const candidates: string[] = [];
  const last = String(input?.storage?.last_endpoint ?? "").trim();
  if (last && isLocalDefaultEndpoint(last)) {
    candidates.push(normalizeEndpoint(last));
  }
  for (let i = 0; i < DEFAULT_ENDPOINTS.length; i++) {
    const ep = DEFAULT_ENDPOINTS[i];
    if (candidates.indexOf(ep) === -1) {
      candidates.push(ep);
    }
  }
  return candidates;
}

function readQueueCounts(endpoint: string): { running: number; pending: number } {
  const resp = http.get(`${endpoint}/queue`, { timeout_ms: 1000 });
  if (!resp.ok) {
    return { running: 0, pending: 0 };
  }
  const data = parseJSONSafe(resp.body);
  if (!data) {
    return { running: 0, pending: 0 };
  }
  const running = Array.isArray(data.queue_running) ? data.queue_running.length : 0;
  const pending = Array.isArray(data.queue_pending) ? data.queue_pending.length : 0;
  return { running, pending };
}

function probeComfyUI(input: PluginInput, overrideURL?: string): CachedState {
  const candidates = getCandidates(input, overrideURL);
  const errors: string[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const ep = candidates[i];
    if (!isHTTPURL(ep)) {
      errors.push(`${ep}: invalid URL scheme`);
      continue;
    }
    const resp = http.get(`${ep}/system_stats`, { timeout_ms: 1000 });
    if (!resp.ok) {
      const detail = resp.error || (resp.status > 0 ? `HTTP ${resp.status}` : "unreachable");
      errors.push(`${ep}: ${detail}`);
      continue;
    }
    const stats = parseJSONSafe(resp.body);
    if (!stats || (!isPlainObject(stats.system) && !Array.isArray(stats.devices))) {
      errors.push(`${ep}: response is not a ComfyUI /system_stats payload`);
      continue;
    }
    const sys = isPlainObject(stats.system) ? stats.system : {};
    const version = typeof sys.comfyui_version === "string" ? sys.comfyui_version : "";
    let gpuLabel = "";
    let vramFreeGB = 0;
    let vramTotalGB = 0;
    if (Array.isArray(stats.devices) && stats.devices.length > 0 && isPlainObject(stats.devices[0])) {
      const dev = stats.devices[0];
      const devName = typeof dev.name === "string" ? dev.name : typeof dev.type === "string" ? dev.type : "Device";
      const total = toFiniteNumber(dev.vram_total, 0);
      const free = toFiniteNumber(dev.vram_free, 0);
      if (total > 0) {
        vramTotalGB = round1(total / (1024 * 1024 * 1024));
        vramFreeGB = round1(free / (1024 * 1024 * 1024));
        gpuLabel = `${devName} (${vramFreeGB}/${vramTotalGB} GB)`;
      } else {
        gpuLabel = devName;
      }
    }
    const queue = readQueueCounts(ep);
    return {
      checked: true,
      online: true,
      endpoint: ep,
      version,
      gpu_label: gpuLabel,
      vram_free_gb: vramFreeGB,
      vram_total_gb: vramTotalGB,
      queue_running: queue.running,
      queue_pending: queue.pending,
      last_error: "",
      tried: candidates,
      updated_at: Date.now(),
    };
  }

  return {
    checked: true,
    online: false,
    endpoint: candidates[0] || DEFAULT_ENDPOINTS[0],
    queue_running: 0,
    queue_pending: 0,
    last_error: errors.join("; ") || "ComfyUI is not reachable",
    tried: candidates,
    updated_at: Date.now(),
  };
}

function offlineMessage(state: CachedState): string {
  const tried = Array.isArray(state.tried) && state.tried.length > 0 ? state.tried.join(", ") : state.endpoint || DEFAULT_ENDPOINTS[0];
  return `ComfyUI is not reachable (checked ${tried}). Start ComfyUI Desktop (:8000) or CLI (:8188), or configure endpoint in Settings > Plugins. Details: ${state.last_error || "unreachable"}`;
}

function buildPanel(input: PluginInput, stateOverride?: CachedState, jobsOverride?: RecentJob[]) {
  const state = stateOverride ?? getCachedState(input);
  const jobs = jobsOverride ?? getRecentJobs(input);
  const configured = getConfiguredEndpoint(input);
  const endpointLabel = state.endpoint || configured || "Auto (:8000 / :8188)";

  let statusLabel = "Not checked";
  let statusTone: "success" | "danger" | "muted" = "muted";
  if (state.checked) {
    if (state.online) {
      statusLabel = "Online";
      statusTone = "success";
    } else {
      statusLabel = "Offline";
      statusTone = "danger";
    }
  }

  const kvEntries: Array<{ key: string; value: string }> = [
    { key: "Endpoint", value: endpointLabel },
  ];
  if (state.version) {
    kvEntries.push({ key: "Version", value: state.version });
  }
  if (state.gpu_label) {
    kvEntries.push({ key: "GPU", value: state.gpu_label });
  }
  kvEntries.push({
    key: "Queue",
    value: `${state.queue_running ?? 0} running / ${state.queue_pending ?? 0} pending`,
  });

  const actionButtons: FlexNode[] = [
    ui.button("Refresh", { action_id: "refresh", style: { button_variant: "secondary" } }),
    ui.button("Open ComfyUI", { action_id: "open_webview", style: { button_variant: "primary" } }),
  ];
  if (state.online && (state.queue_running ?? 0) > 0) {
    actionButtons.push(
      ui.button("Interrupt", { action_id: "interrupt", style: { button_variant: "destructive" } }),
    );
  }

  const jobRows: FlexNode[] = [];
  const shownJobs = jobs.slice(0, 3);
  for (let i = 0; i < shownJobs.length; i++) {
    const j = shownJobs[i];
    const tone: "success" | "running" | "danger" | "muted" =
      j.status === "completed" ? "success" : j.status === "running" ? "running" : j.status === "error" ? "danger" : "muted";
    const summary = j.output || j.label || j.prompt_id.slice(0, 8);
    jobRows.push(
      ui.row({ justify: "between", align: "center", gap: 6 }, [
        ui.text(truncate(summary, 32), {
          grow: 1,
          style: { text_role: "fine", fg: "fg", single_line: true },
        }),
        ui.badge(j.status, { tone }),
      ]),
    );
  }

  const root = ui.card({ gap: 10, padding: [12, 14, 12, 14], width: "fill" }, [
    ui.row({ justify: "between", align: "center", gap: 8 }, [
      ui.text("ComfyUI", { style: { text_role: "label", font_weight: "semibold", fg: "fg", single_line: true } }),
      ui.badge(statusLabel, { tone: statusTone }),
    ]),
    ui.kv(kvEntries),
    state.checked && !state.online
      ? ui.text("Start ComfyUI Desktop (:8000) or CLI (:8188), or set endpoint in Settings > Plugins.", {
          style: { text_role: "fine", fg: "muted" },
        })
      : null,
    jobRows.length > 0
      ? ui.column({ gap: 4 }, [
          ui.divider(),
          ui.text("Recent jobs", { style: { text_role: "fine", font_weight: "medium", fg: "muted" } }),
          ...jobRows,
        ])
      : null,
    ui.row({ gap: 8, wrap: true }, actionButtons),
  ]);

  return surface.rightPane(PANEL_KEY, root, {
    id: PLUGIN_ID,
    title: "ComfyUI",
  });
}

function makeStatePatch(state: CachedState, jobs?: RecentJob[]): Record<string, unknown> {
  const entries: Record<string, unknown> = { state };
  if (state.online && state.endpoint) {
    entries.last_endpoint = state.endpoint;
  }
  if (jobs !== undefined) {
    entries.recent_jobs = jobs;
  }
  return storage.patch(entries);
}

function extractModelList(endpoint: string, spec: ModelQuerySpec): { models: string[]; error?: string } {
  const resp = http.get(`${endpoint}/object_info/${encodeURIComponent(spec.nodeClass)}`, { timeout_ms: 4000 });
  if (!resp.ok) {
    return { models: [], error: resp.error || `HTTP ${resp.status}` };
  }
  const data = parseJSONSafe(resp.body);
  if (!data) {
    return { models: [], error: `Invalid JSON from /object_info/${spec.nodeClass}` };
  }
  const nodeDef = isPlainObject(data[spec.nodeClass]) ? data[spec.nodeClass] : null;
  const inputDef = nodeDef && isPlainObject(nodeDef.input) ? nodeDef.input : null;
  const reqDef = inputDef && isPlainObject(inputDef.required) ? inputDef.required : null;
  const fieldDef = reqDef && Array.isArray(reqDef[spec.inputField]) ? reqDef[spec.inputField] : null;
  const choices = fieldDef && Array.isArray(fieldDef[0]) ? fieldDef[0] : null;
  if (!choices) {
    return { models: [] };
  }
  const out: string[] = [];
  for (let i = 0; i < choices.length; i++) {
    if (typeof choices[i] === "string" && choices[i]) {
      out.push(choices[i]);
    }
  }
  return { models: out };
}

function validateAPIWorkflow(workflow: unknown): string | null {
  if (!isPlainObject(workflow)) {
    return "workflow must be a JSON object in ComfyUI API format.";
  }
  if (Array.isArray(workflow.nodes)) {
    return "Received ComfyUI UI workflow format (top-level 'nodes' array). Export 'API Format' JSON mapping node IDs to { class_type, inputs }.";
  }
  const keys = Object.keys(workflow);
  if (keys.length === 0) {
    return "workflow object is empty.";
  }
  for (let i = 0; i < keys.length; i++) {
    const id = keys[i];
    const node = workflow[id];
    if (!isPlainObject(node) || typeof node.class_type !== "string" || !node.class_type.trim()) {
      return `Node "${id}" must be an object with a non-empty string class_type.`;
    }
  }
  return null;
}

function submitPrompt(endpoint: string, workflow: Record<string, unknown>) {
  const resp = http.post(
    `${endpoint}/prompt`,
    { prompt: workflow, client_id: CLIENT_ID },
    { timeout_ms: 8000 },
  );
  if (!resp.ok) {
    const detail = resp.body ? `${resp.status}: ${truncate(resp.body, 400)}` : resp.error || `HTTP ${resp.status}`;
    return { ok: false as const, error: `POST /prompt failed (${detail})` };
  }
  const data = parseJSONSafe(resp.body);
  if (!data || typeof data.prompt_id !== "string" || !data.prompt_id) {
    return { ok: false as const, error: `ComfyUI /prompt did not return a prompt_id: ${truncate(resp.body, 300)}` };
  }
  return {
    ok: true as const,
    prompt_id: data.prompt_id,
    number: toFiniteNumber(data.number, 0),
    node_errors: isPlainObject(data.node_errors) ? data.node_errors : {},
  };
}

function queueContainsPrompt(list: unknown, promptID: string): boolean {
  if (!Array.isArray(list)) return false;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (Array.isArray(item) && item[1] === promptID) {
      return true;
    }
  }
  return false;
}

function buildViewURL(endpoint: string, filename: string, subfolder: string, fileType: string): string {
  return (
    `${endpoint}/view?filename=${encodeURIComponent(filename)}` +
    `&subfolder=${encodeURIComponent(subfolder)}` +
    `&type=${encodeURIComponent(fileType)}`
  );
}

function collectOutputs(endpoint: string, outputsObj: Record<string, unknown>) {
  const files: Array<{
    node_id: string;
    kind: string;
    filename: string;
    subfolder: string;
    type: string;
    url: string;
  }> = [];
  const nodeIDs = Object.keys(outputsObj);
  const categories = ["images", "gifs", "videos", "audio"];
  for (let i = 0; i < nodeIDs.length; i++) {
    const nodeID = nodeIDs[i];
    const nodeOut = outputsObj[nodeID];
    if (!isPlainObject(nodeOut)) continue;
    for (let c = 0; c < categories.length; c++) {
      const cat = categories[c];
      const items = nodeOut[cat];
      if (!Array.isArray(items)) continue;
      for (let k = 0; k < items.length; k++) {
        const entry = items[k];
        if (!isPlainObject(entry) || typeof entry.filename !== "string" || !entry.filename) continue;
        const subfolder = typeof entry.subfolder === "string" ? entry.subfolder : "";
        const fileType = typeof entry.type === "string" && entry.type ? entry.type : "output";
        files.push({
          node_id: nodeID,
          kind: cat,
          filename: entry.filename,
          subfolder,
          type: fileType,
          url: buildViewURL(endpoint, entry.filename, subfolder, fileType),
        });
      }
    }
  }
  return files;
}

export function render(input: PluginInput) {
  return buildPanel(input);
}

export function onAction(input: PluginInput) {
  const actionID = String(input?.action?.id ?? "");
  const state = probeComfyUI(input);
  const patch = makeStatePatch(state);
  const panel = buildPanel(input, state);

  if (actionID === "open_webview") {
    if (!state.online || !state.endpoint) {
      return tool.error(offlineMessage(state), { ui: panel.ui, storage_patch: patch });
    }
    return surface.sidePaneWebView(WEBVIEW_KEY, {
      title: "ComfyUI",
      url: state.endpoint,
      ui: panel.ui,
      storage_patch: patch,
    });
  }

  if (actionID === "interrupt") {
    if (!state.online || !state.endpoint) {
      return tool.error(offlineMessage(state), { ui: panel.ui, storage_patch: patch });
    }
    const resp = http.post(`${state.endpoint}/interrupt`, {}, { timeout_ms: 3000 });
    const refreshed = probeComfyUI(input, state.endpoint);
    const refreshedPatch = makeStatePatch(refreshed);
    const refreshedPanel = buildPanel(input, refreshed);
    if (!resp.ok) {
      return tool.error(`Failed to interrupt ComfyUI: ${resp.error || `HTTP ${resp.status}`}`, {
        ui: refreshedPanel.ui,
        storage_patch: refreshedPatch,
      });
    }
    return { ui: refreshedPanel.ui, storage_patch: refreshedPatch };
  }

  return { ui: panel.ui, storage_patch: patch };
}

export function onLaunch(input: PluginInput) {
  const state = probeComfyUI(input);
  const patch = makeStatePatch(state);
  const panel = buildPanel(input, state);
  if (!state.online || !state.endpoint) {
    return tool.error(offlineMessage(state), { ui: panel.ui, storage_patch: patch });
  }
  return surface.sidePaneWebView(WEBVIEW_KEY, {
    title: "ComfyUI",
    url: state.endpoint,
    ui: panel.ui,
    storage_patch: patch,
  });
}

export function onTool(input: ToolInput) {
  const name = String(input?.tool?.name ?? "");
  const args = isPlainObject(input?.tool?.arguments) ? input.tool.arguments : {};
  const endpointArg = typeof args.endpoint === "string" ? args.endpoint.trim() : "";

  if (name === "comfyui_open") {
    const requestedURL = typeof args.url === "string" ? args.url.trim() : endpointArg;
    const state = probeComfyUI(input, requestedURL || undefined);
    const patch = makeStatePatch(state);
    const panel = buildPanel(input, state);
    if (!state.online || !state.endpoint) {
      return tool.error(offlineMessage(state), { ui: panel.ui, storage_patch: patch });
    }
    return tool.ok(`Opened ComfyUI at ${state.endpoint}`, {
      open_surface: surface.webview(WEBVIEW_KEY, { title: "ComfyUI", url: state.endpoint }),
      ui: panel.ui,
      storage_patch: patch,
    });
  }

  if (name === "comfyui_status") {
    const state = probeComfyUI(input, endpointArg || undefined);
    const patch = makeStatePatch(state);
    const panel = buildPanel(input, state);
    if (!state.online) {
      return tool.error(JSON.stringify({ online: false, tried: state.tried, error: offlineMessage(state) }), {
        ui: panel.ui,
        storage_patch: patch,
      });
    }
    return tool.ok(
      JSON.stringify({
        online: true,
        endpoint: state.endpoint,
        version: state.version,
        gpu: state.gpu_label,
        vram_free_gb: state.vram_free_gb,
        vram_total_gb: state.vram_total_gb,
        queue_running: state.queue_running,
        queue_pending: state.queue_pending,
      }),
      { ui: panel.ui, storage_patch: patch },
    );
  }

  if (name === "comfyui_list_models") {
    const state = probeComfyUI(input, endpointArg || undefined);
    const patch = makeStatePatch(state);
    const panel = buildPanel(input, state);
    if (!state.online || !state.endpoint) {
      return tool.error(offlineMessage(state), { ui: panel.ui, storage_patch: patch });
    }
    const kind = String(args.kind ?? "all").toLowerCase().trim() || "all";
    const query = String(args.query ?? "").toLowerCase().trim();
    const limit = toPositiveInt(args.limit, 50, 1, 500);
    const result: Record<string, string[]> = {};
    const warnings: Record<string, string> = {};
    for (let i = 0; i < MODEL_SPECS.length; i++) {
      const spec = MODEL_SPECS[i];
      if (kind !== "all" && kind !== spec.key) continue;
      const fetched = extractModelList(state.endpoint, spec);
      if (fetched.error) {
        warnings[spec.key] = fetched.error;
      }
      const filtered = query
        ? fetched.models.filter((m) => m.toLowerCase().indexOf(query) !== -1)
        : fetched.models;
      result[spec.key] = filtered.slice(0, limit);
    }
    return tool.ok(
      JSON.stringify({ endpoint: state.endpoint, models: result, warnings }),
      { ui: panel.ui, storage_patch: patch },
    );
  }

  if (name === "comfyui_node_info") {
    const state = probeComfyUI(input, endpointArg || undefined);
    const patch = makeStatePatch(state);
    const panel = buildPanel(input, state);
    if (!state.online || !state.endpoint) {
      return tool.error(offlineMessage(state), { ui: panel.ui, storage_patch: patch });
    }
    const nodeClass = typeof args.node_class === "string" ? args.node_class.trim() : "";
    if (nodeClass) {
      const resp = http.get(`${state.endpoint}/object_info/${encodeURIComponent(nodeClass)}`, { timeout_ms: 5000 });
      if (!resp.ok) {
        return tool.error(`Failed to fetch node info for ${nodeClass}: ${resp.error || `HTTP ${resp.status}`}`, {
          ui: panel.ui,
          storage_patch: patch,
        });
      }
      const data = parseJSONSafe(resp.body);
      const nodeDef = data ? data[nodeClass] ?? data : null;
      if (!nodeDef || (isPlainObject(nodeDef) && Object.keys(nodeDef).length === 0)) {
        return tool.error(`Node class "${nodeClass}" not found on ${state.endpoint}.`, {
          ui: panel.ui,
          storage_patch: patch,
        });
      }
      return tool.ok(JSON.stringify({ endpoint: state.endpoint, node_class: nodeClass, schema: nodeDef }), {
        ui: panel.ui,
        storage_patch: patch,
      });
    }
    const search = String(args.search ?? "").toLowerCase().trim();
    const limit = toPositiveInt(args.limit, 50, 1, 500);
    const resp = http.get(`${state.endpoint}/object_info`, { timeout_ms: 8000 });
    if (!resp.ok) {
      return tool.error(`Failed to query /object_info: ${resp.error || `HTTP ${resp.status}`}`, {
        ui: panel.ui,
        storage_patch: patch,
      });
    }
    const allNodes = parseJSONSafe(resp.body);
    if (!allNodes) {
      return tool.error("Invalid JSON returned from /object_info.", { ui: panel.ui, storage_patch: patch });
    }
    const names = Object.keys(allNodes).sort();
    const matched = search ? names.filter((n) => n.toLowerCase().indexOf(search) !== -1) : names;
    return tool.ok(
      JSON.stringify({
        endpoint: state.endpoint,
        total_nodes: names.length,
        matched_count: matched.length,
        nodes: matched.slice(0, limit),
      }),
      { ui: panel.ui, storage_patch: patch },
    );
  }

  if (name === "comfyui_generate") {
    const promptText = typeof args.prompt === "string" ? args.prompt.trim() : "";
    if (!promptText) {
      return tool.error("comfyui_generate requires a non-empty prompt string.");
    }
    const state = probeComfyUI(input, endpointArg || undefined);
    if (!state.online || !state.endpoint) {
      const patch = makeStatePatch(state);
      return tool.error(offlineMessage(state), { ui: buildPanel(input, state).ui, storage_patch: patch });
    }

    let checkpoint = typeof args.checkpoint === "string" ? args.checkpoint.trim() : "";
    if (!checkpoint) {
      const fetched = extractModelList(state.endpoint, MODEL_SPECS[0]);
      if (fetched.models.length === 0) {
        const patch = makeStatePatch(state);
        return tool.error(
          `No checkpoints found on ${state.endpoint} (/object_info/CheckpointLoaderSimple returned none). Install a checkpoint model or specify one explicitly.`,
          { ui: buildPanel(input, state).ui, storage_patch: patch },
        );
      }
      checkpoint = fetched.models[0];
    }

    const negText = typeof args.negative_prompt === "string" ? args.negative_prompt : "";
    const width = toPositiveInt(args.width, toPositiveInt(input?.settings?.default_width, 1024, 256, 2048), 64, 4096);
    const height = toPositiveInt(args.height, toPositiveInt(input?.settings?.default_height, 1024, 256, 2048), 64, 4096);
    const steps = toPositiveInt(args.steps, toPositiveInt(input?.settings?.default_steps, 20, 1, 150), 1, 200);
    const cfg = Math.max(0, Math.min(30, toFiniteNumber(args.cfg, toFiniteNumber(input?.settings?.default_cfg, 7))));
    const rawSeed = args.seed !== undefined ? Math.floor(toFiniteNumber(args.seed, -1)) : -1;
    const seed = rawSeed >= 0 ? rawSeed : Math.floor(Math.random() * 2147483647);
    const samplerName = typeof args.sampler_name === "string" && args.sampler_name.trim() ? args.sampler_name.trim() : "euler";
    const scheduler = typeof args.scheduler === "string" && args.scheduler.trim() ? args.scheduler.trim() : "normal";
    const batchSize = toPositiveInt(args.batch_size, 1, 1, 16);
    const filenamePrefix = typeof args.filename_prefix === "string" && args.filename_prefix.trim() ? args.filename_prefix.trim() : "scena";
    const lora = typeof args.lora === "string" ? args.lora.trim() : "";
    const loraStrength = toFiniteNumber(args.lora_strength, 0.8);

    const workflow: Record<string, unknown> = {
      "1": {
        class_type: "CheckpointLoaderSimple",
        inputs: { ckpt_name: checkpoint },
      },
      "4": {
        class_type: "EmptyLatentImage",
        inputs: { width, height, batch_size: batchSize },
      },
      "6": {
        class_type: "VAEDecode",
        inputs: { samples: ["5", 0], vae: ["1", 2] },
      },
      "7": {
        class_type: "SaveImage",
        inputs: { filename_prefix: filenamePrefix, images: ["6", 0] },
      },
    };

    let modelRef: [string, number] = ["1", 0];
    let clipRef: [string, number] = ["1", 1];
    if (lora) {
      workflow["8"] = {
        class_type: "LoraLoader",
        inputs: {
          lora_name: lora,
          strength_model: loraStrength,
          strength_clip: loraStrength,
          model: ["1", 0],
          clip: ["1", 1],
        },
      };
      modelRef = ["8", 0];
      clipRef = ["8", 1];
    }

    workflow["2"] = {
      class_type: "CLIPTextEncode",
      inputs: { text: promptText, clip: clipRef },
    };
    workflow["3"] = {
      class_type: "CLIPTextEncode",
      inputs: { text: negText, clip: clipRef },
    };
    workflow["5"] = {
      class_type: "KSampler",
      inputs: {
        seed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler,
        denoise: 1,
        model: modelRef,
        positive: ["2", 0],
        negative: ["3", 0],
        latent_image: ["4", 0],
      },
    };

    const submitted = submitPrompt(state.endpoint, workflow);
    if (!submitted.ok) {
      const patch = makeStatePatch(state);
      return tool.error(submitted.error, { ui: buildPanel(input, state).ui, storage_patch: patch });
    }

    const updatedJobs = upsertRecentJob(getRecentJobs(input), {
      prompt_id: submitted.prompt_id,
      status: "queued",
      label: truncate(promptText, 40),
      endpoint: state.endpoint,
    });
    const nextState: CachedState = Object.assign({}, state, {
      queue_pending: (state.queue_pending ?? 0) + 1,
    });
    const patch = makeStatePatch(nextState, updatedJobs);
    return tool.ok(
      JSON.stringify({
        endpoint: state.endpoint,
        prompt_id: submitted.prompt_id,
        number: submitted.number,
        checkpoint,
        seed,
        steps,
        cfg,
        width,
        height,
        sampler_name: samplerName,
        scheduler,
        lora: lora || undefined,
        node_errors: submitted.node_errors,
      }),
      { ui: buildPanel(input, nextState, updatedJobs).ui, storage_patch: patch },
    );
  }

  if (name === "comfyui_run_workflow") {
    const validationErr = validateAPIWorkflow(args.workflow);
    if (validationErr) {
      return tool.error(validationErr);
    }
    const state = probeComfyUI(input, endpointArg || undefined);
    if (!state.online || !state.endpoint) {
      const patch = makeStatePatch(state);
      return tool.error(offlineMessage(state), { ui: buildPanel(input, state).ui, storage_patch: patch });
    }
    const submitted = submitPrompt(state.endpoint, args.workflow as Record<string, unknown>);
    if (!submitted.ok) {
      const patch = makeStatePatch(state);
      return tool.error(submitted.error, { ui: buildPanel(input, state).ui, storage_patch: patch });
    }
    const label = typeof args.label === "string" && args.label.trim() ? args.label.trim() : "workflow";
    const updatedJobs = upsertRecentJob(getRecentJobs(input), {
      prompt_id: submitted.prompt_id,
      status: "queued",
      label: truncate(label, 40),
      endpoint: state.endpoint,
    });
    const nextState: CachedState = Object.assign({}, state, {
      queue_pending: (state.queue_pending ?? 0) + 1,
    });
    const patch = makeStatePatch(nextState, updatedJobs);
    return tool.ok(
      JSON.stringify({
        endpoint: state.endpoint,
        prompt_id: submitted.prompt_id,
        number: submitted.number,
        node_errors: submitted.node_errors,
      }),
      { ui: buildPanel(input, nextState, updatedJobs).ui, storage_patch: patch },
    );
  }

  if (name === "comfyui_get_result") {
    const promptID = typeof args.prompt_id === "string" ? args.prompt_id.trim() : "";
    if (!promptID) {
      return tool.error("comfyui_get_result requires a prompt_id string.");
    }
    const state = probeComfyUI(input, endpointArg || undefined);
    if (!state.online || !state.endpoint) {
      const patch = makeStatePatch(state);
      return tool.error(offlineMessage(state), { ui: buildPanel(input, state).ui, storage_patch: patch });
    }

    const qResp = http.get(`${state.endpoint}/queue`, { timeout_ms: 2000 });
    const qData = qResp.ok ? parseJSONSafe(qResp.body) : null;
    const isRunning = qData ? queueContainsPrompt(qData.queue_running, promptID) : false;
    const isPending = qData ? queueContainsPrompt(qData.queue_pending, promptID) : false;

    const hResp = http.get(`${state.endpoint}/history/${encodeURIComponent(promptID)}`, { timeout_ms: 4000 });
    if (!hResp.ok) {
      const patch = makeStatePatch(state);
      return tool.error(`GET /history/${promptID} failed: ${hResp.error || `HTTP ${hResp.status}`}`, {
        ui: buildPanel(input, state).ui,
        storage_patch: patch,
      });
    }
    const hData = parseJSONSafe(hResp.body);
    const entry = hData && isPlainObject(hData[promptID]) ? hData[promptID] : null;

    let status = "not_found";
    let outputs: ReturnType<typeof collectOutputs> = [];
    let messages: unknown = undefined;
    if (entry) {
      const st = isPlainObject(entry.status) ? entry.status : {};
      const statusStr = typeof st.status_str === "string" ? st.status_str : "";
      messages = st.messages;
      if (isPlainObject(entry.outputs)) {
        outputs = collectOutputs(state.endpoint, entry.outputs);
      }
      if (statusStr === "error") {
        status = "error";
      } else if (st.completed === true || outputs.length > 0) {
        status = "completed";
      } else if (isRunning) {
        status = "running";
      } else if (isPending) {
        status = "pending";
      } else {
        status = statusStr || "completed";
      }
    } else if (isRunning) {
      status = "running";
    } else if (isPending) {
      status = "pending";
    }

    const updatedJobs = upsertRecentJob(getRecentJobs(input), {
      prompt_id: promptID,
      status,
      output: outputs.length > 0 ? outputs[0].filename : undefined,
      endpoint: state.endpoint,
    });
    const patch = makeStatePatch(state, updatedJobs);
    return tool.ok(
      JSON.stringify({ endpoint: state.endpoint, prompt_id: promptID, status, outputs, messages }),
      { ui: buildPanel(input, state, updatedJobs).ui, storage_patch: patch },
    );
  }

  if (name === "comfyui_interrupt") {
    const state = probeComfyUI(input, endpointArg || undefined);
    if (!state.online || !state.endpoint) {
      const patch = makeStatePatch(state);
      return tool.error(offlineMessage(state), { ui: buildPanel(input, state).ui, storage_patch: patch });
    }
    const iResp = http.post(`${state.endpoint}/interrupt`, {}, { timeout_ms: 3000 });
    if (!iResp.ok) {
      const patch = makeStatePatch(state);
      return tool.error(`POST /interrupt failed: ${iResp.error || `HTTP ${iResp.status}`}`, {
        ui: buildPanel(input, state).ui,
        storage_patch: patch,
      });
    }
    let clearedQueue = false;
    if (args.clear_queue === true) {
      const cResp = http.post(`${state.endpoint}/queue`, { clear: true }, { timeout_ms: 3000 });
      clearedQueue = cResp.ok;
    }
    const refreshed = probeComfyUI(input, state.endpoint);
    const patch = makeStatePatch(refreshed);
    return tool.ok(
      JSON.stringify({
        endpoint: refreshed.endpoint,
        interrupted: true,
        cleared_queue: clearedQueue,
        queue_running: refreshed.queue_running,
        queue_pending: refreshed.queue_pending,
      }),
      { ui: buildPanel(input, refreshed).ui, storage_patch: patch },
    );
  }

  return tool.error(`Unknown ComfyUI tool: ${name}`);
}

export function beforeTool(input: BeforeToolInput) {
  const configured = getConfiguredEndpoint(input);
  if (configured && !isHTTPURL(configured)) {
    return hook.reject(`Invalid ComfyUI endpoint setting: ${configured}`);
  }
  const toolName = String(input?.hook?.tool ?? "");
  const args = isPlainObject(input?.hook?.arguments) ? input.hook.arguments : {};

  if (toolName === "comfyui_open") {
    const rawURL = typeof args.url === "string" ? args.url.trim() : "";
    if (rawURL && !isHTTPURL(rawURL)) {
      return hook.reject(`Invalid ComfyUI URL argument: ${rawURL}`);
    }
    return hook.approve();
  }

  if (toolName === "comfyui_generate") {
    const promptText = typeof args.prompt === "string" ? args.prompt.trim() : "";
    if (!promptText) {
      return hook.reject("comfyui_generate requires a non-empty prompt string.");
    }
    return hook.approve();
  }

  if (toolName === "comfyui_run_workflow") {
    const err = validateAPIWorkflow(args.workflow);
    if (err) {
      return hook.reject(err);
    }
    return hook.approve();
  }

  return hook.approve();
}

export function onPostEvent(input: PostEventInput) {
  const ev = input?.hook;
  const toolName = String(ev?.payload?.tool ?? "");
  if (ev?.event_stage === "tool_completed" && toolName.startsWith("comfyui_")) {
    return hook.ack({
      ui: buildPanel(input).ui,
      storage_patch: storage.patch({ last_tool: toolName }),
    });
  }
  return hook.ack();
}
