import {
  http,
  storage,
  surface,
  tool,
  ui,
  type FlexNode,
  type PluginInput,
  type ToolImageAttachment,
  type ToolInput,
} from "scena-sdk";

const PANEL_KEY = "video_panel";
const STAGE_KEY = "video_stage";
const DEFAULT_ENDPOINT = "http://127.0.0.1:8788";
const MAX_SNAPSHOT_FRAMES = 6;

interface WorkerHealth {
  checked?: boolean;
  online?: boolean;
  endpoint?: string;
  ffmpeg?: boolean;
  ffprobe?: boolean;
  hyperframes?: boolean;
  error?: string;
}

interface TimelineSummary {
  title?: string;
  width?: number;
  height?: number;
  fps?: number;
  duration?: number;
  engine?: string;
  clips?: Array<Record<string, unknown>>;
  subtitles?: Array<Record<string, unknown>>;
  overlays?: Array<Record<string, unknown>>;
}

interface RenderJob {
  job_id?: string;
  status?: string;
  progress?: number;
  output_path?: string;
  error?: string;
  engine?: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseJSONSafe(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeEndpoint(raw: string): string {
  let s = raw.trim();
  while (s.endsWith("/")) s = s.slice(0, -1);
  return s;
}

function getEndpoint(input: PluginInput, override?: unknown): string {
  const raw = String(override ?? input?.settings?.endpoint ?? DEFAULT_ENDPOINT).trim();
  return normalizeEndpoint(raw || DEFAULT_ENDPOINT);
}

function getDefaultEngine(input: PluginInput): string {
  const raw = String(input?.settings?.default_engine ?? "auto").trim();
  return raw || "auto";
}

function getHealth(input: PluginInput): WorkerHealth {
  const raw = input?.storage?.health;
  return isPlainObject(raw) ? (raw as unknown as WorkerHealth) : {};
}

function getTimeline(input: PluginInput): TimelineSummary {
  const raw = input?.storage?.timeline;
  return isPlainObject(raw) ? (raw as unknown as TimelineSummary) : {};
}

function getLastJob(input: PluginInput): RenderJob {
  const raw = input?.storage?.last_job;
  return isPlainObject(raw) ? (raw as unknown as RenderJob) : {};
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${mins}:${rem < 10 ? "0" : ""}${rem.toFixed(1)}`;
}

function probeHealth(endpoint: string): WorkerHealth {
  const resp = http.get(`${endpoint}/health`, { timeout_ms: 1200 });
  if (!resp.ok) {
    return {
      checked: true,
      online: false,
      endpoint,
      error: resp.error || `HTTP ${resp.status}`,
    };
  }
  const data = parseJSONSafe(resp.body);
  return {
    checked: true,
    online: true,
    endpoint,
    ffmpeg: Boolean(data?.ffmpeg),
    ffprobe: Boolean(data?.ffprobe),
    hyperframes: Boolean(data?.hyperframes),
  };
}

function fetchRemoteTimeline(endpoint: string): TimelineSummary | null {
  const resp = http.get(`${endpoint}/timeline`, { timeout_ms: 1500 });
  if (!resp.ok) return null;
  const data = parseJSONSafe(resp.body);
  return data ? (data as unknown as TimelineSummary) : null;
}

function buildPanel(
  input: PluginInput,
  overrideHealth?: WorkerHealth,
  overrideTimeline?: TimelineSummary,
  overrideJob?: RenderJob,
) {
  const health = overrideHealth ?? getHealth(input);
  const timeline = overrideTimeline ?? getTimeline(input);
  const job = overrideJob ?? getLastJob(input);
  const endpoint = health.endpoint || getEndpoint(input);

  const clipsCount = Array.isArray(timeline.clips) ? timeline.clips.length : 0;
  const subsCount = Array.isArray(timeline.subtitles) ? timeline.subtitles.length : 0;
  const overlaysCount = Array.isArray(timeline.overlays) ? timeline.overlays.length : 0;
  const w = Number(timeline.width) || 1280;
  const h = Number(timeline.height) || 720;
  const fps = Number(timeline.fps) || 30;
  const dur = Number(timeline.duration) || 0;

  const badgeText = !health.checked ? "Not checked" : health.online ? "Online" : "Offline";
  const badgeTone = !health.checked ? "muted" : health.online ? "success" : "danger";

  const children: Array<FlexNode | null | undefined | false> = [
    ui.row({ justify: "between", align: "center", gap: 8, width: "fill" }, [
      ui.text("Video Studio", { style: { text_role: "label", font_weight: "semibold", fg: "fg", single_line: true } }),
      ui.badge(badgeText, { tone: badgeTone }),
    ]),
    health.checked && health.online
      ? ui.row({ gap: 6, wrap: true }, [
          ui.badge(health.ffmpeg ? "FFmpeg OK" : "No FFmpeg", { tone: health.ffmpeg ? "success" : "danger" }),
          ui.badge(health.hyperframes ? "HyperFrames OK" : "HyperFrames absent", { tone: health.hyperframes ? "accent" : "muted" }),
        ])
      : null,
    health.checked && !health.online
      ? ui.text(health.error || `Start video_worker.py on ${endpoint}`, {
          style: { text_role: "fine", fg: "danger" },
        })
      : null,
    ui.kv([
      { key: "Worker", value: endpoint },
      { key: "Canvas", value: `${w}x${h} @ ${fps} fps` },
      { key: "Duration", value: formatDuration(dur) },
      { key: "Tracks", value: `${clipsCount} clip / ${subsCount} sub / ${overlaysCount} ovl` },
    ]),
  ];

  if (job.job_id) {
    const pct = Math.max(0, Math.min(100, Math.round(Number(job.progress) || 0)));
    children.push(
      ui.card({ gap: 4, padding: [8, 10, 8, 10], width: "fill", style: { bg: "panel", border: "line", radius: 8 } }, [
        ui.row({ justify: "between", align: "center", width: "fill" }, [
          ui.text(`Render ${job.job_id}`, { style: { text_role: "fine", font_weight: "semibold", fg: "fg", single_line: true } }),
          ui.badge(`${job.status || "queued"} ${pct}%`, {
            tone: job.status === "completed" ? "success" : job.status === "error" ? "danger" : "running",
          }),
        ]),
        job.output_path ? ui.text(job.output_path, { style: { text_role: "fine", fg: "muted", selectable: true } }) : null,
        job.error ? ui.text(job.error, { style: { text_role: "fine", fg: "danger" } }) : null,
      ]),
    );
  }

  const isRunning = job.status === "queued" || job.status === "running";
  children.push(
    ui.row({ gap: 6, wrap: true }, [
      ui.button("Refresh", { action_id: "refresh", style: { button_variant: "secondary" } }),
      ui.button("Open Stage", { action_id: "open_stage", style: { button_variant: "primary" } }),
      ui.button("Export MP4", { action_id: "export_mp4", style: { button_variant: "secondary" } }),
      isRunning && job.job_id
        ? ui.button("Cancel", {
            action_id: "cancel_render",
            action_payload: { job_id: job.job_id },
            style: { button_variant: "destructive" },
          })
        : null,
    ]),
  );

  const root = ui.card(
    { gap: 10, padding: [12, 14, 12, 14], width: "fill", style: { bg: "raised", border: "line", radius: 12 } },
    children,
  );
  return surface.rightPane(PANEL_KEY, root, { id: "official.video-studio", title: "Video Studio" });
}

function stageInitialState(endpoint: string, health: WorkerHealth, timeline: TimelineSummary, job: RenderJob) {
  return { endpoint, health, timeline, last_job: job };
}

function openStageResponse(
  input: PluginInput,
  endpoint: string,
  health: WorkerHealth,
  timeline: TimelineSummary,
  job: RenderJob,
) {
  const p = buildPanel(input, health, timeline, job);
  const patch = storage.patch({ health, timeline, last_job: job });
  if (!health.online) {
    return tool.error(
      `Video worker offline at ${endpoint} (${health.error || "unreachable"}). Run: python3 worker/video_worker.py`,
      { ui: p.ui, storage_patch: patch },
    );
  }
  const initState = stageInitialState(endpoint, health, timeline, job);
  return surface.sidePaneWebView(STAGE_KEY, {
    title: timeline.title || "Video Studio",
    asset_dir: "assets",
    initial_state: initState,
    ui: p.ui,
    surface_events: [surface.emit(STAGE_KEY, "timeline_updated", initState)],
    storage_patch: patch,
  });
}

// --- Lifecycle Exports ---

export function render(input: PluginInput) {
  return buildPanel(input);
}

export function onLaunch(input: PluginInput) {
  const ep = getEndpoint(input);
  const health = probeHealth(ep);
  const timeline = (health.online ? fetchRemoteTimeline(ep) : null) || getTimeline(input);
  return openStageResponse(input, ep, health, timeline, getLastJob(input));
}

export function onAction(input: PluginInput) {
  const ep = getEndpoint(input);
  const act = input?.action;
  const id = String(act?.id ?? "");
  const payload = isPlainObject(act?.payload) ? act!.payload : {};

  if (id === "open_stage") {
    const health = probeHealth(ep);
    const timeline = (health.online ? fetchRemoteTimeline(ep) : null) || getTimeline(input);
    return openStageResponse(input, ep, health, timeline, getLastJob(input));
  }

  if (id === "refresh" || id === "sync_state") {
    const health = probeHealth(ep);
    const timeline = (health.online ? fetchRemoteTimeline(ep) : null) || getTimeline(input);
    const job = getLastJob(input);
    const p = buildPanel(input, health, timeline, job);
    return {
      content: health.online ? "Synced" : health.error || "Offline",
      is_error: !health.online,
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "timeline_updated", stageInitialState(ep, health, timeline, job))],
      storage_patch: storage.patch({ health, timeline }),
    };
  }

  if (id === "export_mp4") {
    const resp = http.post(`${ep}/render`, {
      engine: String(payload.engine || getDefaultEngine(input)),
      quality: String(payload.quality || "standard"),
      output_path: payload.output_path ? String(payload.output_path) : undefined,
    }, { timeout_ms: 4000 });
    if (!resp.ok) {
      const p = buildPanel(input);
      return tool.error(`Render failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`, { ui: p.ui });
    }
    const job = (parseJSONSafe(resp.body) || {}) as unknown as RenderJob;
    const p = buildPanel(input, undefined, undefined, job);
    return {
      content: `Started render ${job.job_id || ""}`,
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "render_progress", job)],
      storage_patch: storage.patch({ last_job: job }),
    };
  }

  if (id === "cancel_render") {
    const jobID = String(payload.job_id || getLastJob(input).job_id || "").trim();
    if (!jobID) return tool.error("No active render job to cancel.", { ui: buildPanel(input).ui });
    const resp = http.post(`${ep}/render/${encodeURIComponent(jobID)}/cancel`, {}, { timeout_ms: 3000 });
    if (!resp.ok) {
      return tool.error(`Cancel failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`, { ui: buildPanel(input).ui });
    }
    const job = (parseJSONSafe(resp.body) || { job_id: jobID, status: "cancelled" }) as unknown as RenderJob;
    const p = buildPanel(input, undefined, undefined, job);
    return {
      content: `Cancelled render ${jobID}`,
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "render_progress", job)],
      storage_patch: storage.patch({ last_job: job }),
    };
  }

  if (id === "seek_ack") {
    return {
      content: `Seeked to ${Number(payload.time) || 0}s`,
      surface_events: [surface.emit(STAGE_KEY, "seek", { time: Number(payload.time) || 0 })],
    };
  }

  return buildPanel(input);
}

export function onTool(input: ToolInput) {
  const name = String(input?.tool?.name ?? "");
  const args = isPlainObject(input?.tool?.arguments) ? input!.tool!.arguments : {};
  const ep = getEndpoint(input, args.endpoint);

  if (name === "video_status") {
    const health = probeHealth(ep);
    const timeline = (health.online ? fetchRemoteTimeline(ep) : null) || getTimeline(input);
    const p = buildPanel(input, health, timeline);
    return tool.ok(JSON.stringify({ health, timeline, last_job: getLastJob(input) }), {
      ui: p.ui,
      storage_patch: storage.patch({ health, timeline }),
    });
  }

  if (name === "video_probe") {
    const path = String(args.path ?? "").trim();
    if (!path) return tool.error("Parameter 'path' is required.");
    const resp = http.post(`${ep}/probe`, {
      path,
      detect_silence: Boolean(args.detect_silence),
      noise_db: Number(args.noise_db ?? -35),
      min_silence_sec: Number(args.min_silence_sec ?? 0.4),
    }, { timeout_ms: 8000 });
    if (!resp.ok) {
      return tool.error(`video_probe failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    return tool.ok(resp.body);
  }

  if (name === "video_apply_timeline") {
    const body = {
      title: args.title ? String(args.title) : "Untitled Project",
      width: Number(args.width) || 1280,
      height: Number(args.height) || 720,
      fps: Number(args.fps) || 30,
      engine: String(args.engine || getDefaultEngine(input)),
      clips: Array.isArray(args.clips) ? args.clips : [],
      subtitles: Array.isArray(args.subtitles) ? args.subtitles : [],
      overlays: Array.isArray(args.overlays) ? args.overlays : [],
    };
    const resp = http.post(`${ep}/timeline`, body, { timeout_ms: 5000 });
    if (!resp.ok) {
      return tool.error(`video_apply_timeline failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const timeline = (parseJSONSafe(resp.body) || body) as unknown as TimelineSummary;
    const health = getHealth(input);
    const job = getLastJob(input);
    const p = buildPanel(input, health, timeline, job);
    return tool.ok(JSON.stringify(timeline), {
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "timeline_updated", stageInitialState(ep, health, timeline, job))],
      storage_patch: storage.patch({ timeline }),
    });
  }

  if (name === "video_snapshot_frames") {
    const reqBody = {
      timestamps: Array.isArray(args.timestamps) ? args.timestamps.slice(0, MAX_SNAPSHOT_FRAMES) : undefined,
      count: Math.max(1, Math.min(MAX_SNAPSHOT_FRAMES, Math.floor(Number(args.count) || 4))),
    };
    const resp = http.post(`${ep}/snapshot`, reqBody, { timeout_ms: 9000 });
    if (!resp.ok) {
      return tool.error(`video_snapshot_frames failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const data = parseJSONSafe(resp.body) || {};
    const attachments: ToolImageAttachment[] = [];
    if (Array.isArray(data.frames)) {
      for (let i = 0; i < data.frames.length && attachments.length < MAX_SNAPSHOT_FRAMES; i++) {
        const f = data.frames[i];
        if (isPlainObject(f) && typeof f.url === "string" && f.url.trim()) {
          const ts = Number(f.ts_sec) || 0;
          attachments.push(tool.image({
            url: f.url,
            media_type: "image/jpeg",
            label: `frame_${formatDuration(ts)}`,
          }));
        }
      }
    }
    return tool.ok(JSON.stringify(data), attachments.length > 0 ? { attachments } : undefined);
  }

  if (name === "video_render") {
    const resp = http.post(`${ep}/render`, {
      output_path: args.output_path ? String(args.output_path) : undefined,
      quality: String(args.quality || "standard"),
      engine: String(args.engine || getDefaultEngine(input)),
    }, { timeout_ms: 4000 });
    if (!resp.ok) {
      return tool.error(`video_render failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const job = (parseJSONSafe(resp.body) || {}) as unknown as RenderJob;
    const p = buildPanel(input, undefined, undefined, job);
    return tool.ok(JSON.stringify(job), {
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "render_progress", job)],
      storage_patch: storage.patch({ last_job: job }),
    });
  }

  if (name === "video_render_status") {
    const jobID = String(args.job_id ?? "").trim();
    if (!jobID) return tool.error("Parameter 'job_id' is required.");
    const resp = http.get(`${ep}/render/${encodeURIComponent(jobID)}`, { timeout_ms: 3000 });
    if (!resp.ok) {
      return tool.error(`video_render_status failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const job = (parseJSONSafe(resp.body) || {}) as unknown as RenderJob;
    const p = buildPanel(input, undefined, undefined, job);
    return tool.ok(JSON.stringify(job), {
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "render_progress", job)],
      storage_patch: storage.patch({ last_job: job }),
    });
  }

  if (name === "video_cancel_render") {
    const jobID = String(args.job_id ?? "").trim();
    if (!jobID) return tool.error("Parameter 'job_id' is required.");
    const resp = http.post(`${ep}/render/${encodeURIComponent(jobID)}/cancel`, {}, { timeout_ms: 3000 });
    if (!resp.ok) {
      return tool.error(`video_cancel_render failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const job = (parseJSONSafe(resp.body) || { job_id: jobID, status: "cancelled" }) as unknown as RenderJob;
    const p = buildPanel(input, undefined, undefined, job);
    return tool.ok(JSON.stringify(job), {
      ui: p.ui,
      surface_events: [surface.emit(STAGE_KEY, "render_progress", job)],
      storage_patch: storage.patch({ last_job: job }),
    });
  }

  if (name === "video_open_stage") {
    const health = probeHealth(ep);
    const timeline = (health.online ? fetchRemoteTimeline(ep) : null) || getTimeline(input);
    return openStageResponse(input, ep, health, timeline, getLastJob(input));
  }

  return tool.error(`Unknown tool: ${name}`);
}
