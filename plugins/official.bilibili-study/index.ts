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

const PANEL_KEY = "bili_study_panel";
const PLAYER_KEY = "bili_player";
const MAX_HISTORY = 15;
const MAX_CHAPTER_BUTTONS = 10;
const WBI_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_MAX_CHARS = 24000;
const MAX_ATTACHED_FRAMES = 6;

const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

interface ChapterItem {
  title: string;
  from: number;
  to: number;
}

interface HistoryEntry {
  bvid: string;
  aid: number;
  title: string;
  owner: string;
  duration: number;
  pages_count: number;
  subtitle_count: number;
  chapters?: ChapterItem[];
  active_page?: number;
  updated_at?: number;
}

interface WorkerStatus {
  checked?: boolean;
  online?: boolean;
  endpoint?: string;
  yt_dlp?: boolean;
  ffmpeg?: boolean;
  asr_backend?: string;
  error?: string;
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
  while (s.endsWith("/")) {
    s = s.slice(0, -1);
  }
  return s;
}

function truncate(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(0, maxLen - 3)) + "...";
}

function pad2(n: number): string {
  const v = Math.floor(Math.max(0, n));
  return v < 10 ? "0" + v : String(v);
}

function formatTimestamp(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${pad2(m)}:${pad2(rem)}`;
  return `${pad2(m)}:${pad2(rem)}`;
}

// --- Pure JS UTF-8 + RFC 1321 MD5 (no Node/Web crypto globals in sandboxed JS runtime) ---

function utf8Bytes(input: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

function add32(x: number, y: number): number {
  return (x + y) | 0;
}

function rol32(x: number, n: number): number {
  return (x << n) | (x >>> (32 - n));
}

function cmn(q: number, a: number, b: number, x: number, s: number, t: number): number {
  return add32(rol32(add32(add32(a, q), add32(x, t)), s), b);
}

function ff(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return cmn((b & c) | (~b & d), a, b, x, s, t);
}

function gg(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return cmn((b & d) | (c & ~d), a, b, x, s, t);
}

function hh(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return cmn(b ^ c ^ d, a, b, x, s, t);
}

function ii(a: number, b: number, c: number, d: number, x: number, s: number, t: number): number {
  return cmn(c ^ (b | ~d), a, b, x, s, t);
}

function wordToHexLE(w: number): string {
  const hex = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 4; i++) {
    const b = (w >>> (i * 8)) & 0xff;
    out += hex.charAt((b >>> 4) & 0xf) + hex.charAt(b & 0xf);
  }
  return out;
}

function md5Hex(str: string): string {
  const msg = utf8Bytes(str);
  const bitLen = msg.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) {
    msg.push(0);
  }
  const lowLen = bitLen >>> 0;
  const highLen = Math.floor(bitLen / 0x100000000) >>> 0;
  for (let i = 0; i < 4; i++) msg.push((lowLen >>> (i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) msg.push((highLen >>> (i * 8)) & 0xff);

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  for (let offset = 0; offset < msg.length; offset += 64) {
    const x: number[] = [];
    for (let j = 0; j < 16; j++) {
      const idx = offset + j * 4;
      x[j] = msg[idx] | (msg[idx + 1] << 8) | (msg[idx + 2] << 16) | (msg[idx + 3] << 24);
    }
    const oa = a;
    const ob = b;
    const oc = c;
    const od = d;

    a = ff(a, b, c, d, x[0], 7, -680876936);
    d = ff(d, a, b, c, x[1], 12, -389564586);
    c = ff(c, d, a, b, x[2], 17, 606105819);
    b = ff(b, c, d, a, x[3], 22, -1044525330);
    a = ff(a, b, c, d, x[4], 7, -176418897);
    d = ff(d, a, b, c, x[5], 12, 1200080426);
    c = ff(c, d, a, b, x[6], 17, -1473231341);
    b = ff(b, c, d, a, x[7], 22, -45705983);
    a = ff(a, b, c, d, x[8], 7, 1770035416);
    d = ff(d, a, b, c, x[9], 12, -1958414417);
    c = ff(c, d, a, b, x[10], 17, -42063);
    b = ff(b, c, d, a, x[11], 22, -1990404162);
    a = ff(a, b, c, d, x[12], 7, 1804603682);
    d = ff(d, a, b, c, x[13], 12, -40341101);
    c = ff(c, d, a, b, x[14], 17, -1502002290);
    b = ff(b, c, d, a, x[15], 22, 1236535329);

    a = gg(a, b, c, d, x[1], 5, -165796510);
    d = gg(d, a, b, c, x[6], 9, -1069501632);
    c = gg(c, d, a, b, x[11], 14, 643717713);
    b = gg(b, c, d, a, x[0], 20, -373897302);
    a = gg(a, b, c, d, x[5], 5, -701558691);
    d = gg(d, a, b, c, x[10], 9, 38016083);
    c = gg(c, d, a, b, x[15], 14, -660478335);
    b = gg(b, c, d, a, x[4], 20, -405537848);
    a = gg(a, b, c, d, x[9], 5, 568446438);
    d = gg(d, a, b, c, x[14], 9, -1019803690);
    c = gg(c, d, a, b, x[3], 14, -187363961);
    b = gg(b, c, d, a, x[8], 20, 1163531501);
    a = gg(a, b, c, d, x[13], 5, -1444681467);
    d = gg(d, a, b, c, x[2], 9, -51403784);
    c = gg(c, d, a, b, x[7], 14, 1735328473);
    b = gg(b, c, d, a, x[12], 20, -1926607734);

    a = hh(a, b, c, d, x[5], 4, -378558);
    d = hh(d, a, b, c, x[8], 11, -2022574463);
    c = hh(c, d, a, b, x[11], 16, 1839030562);
    b = hh(b, c, d, a, x[14], 23, -35309556);
    a = hh(a, b, c, d, x[1], 4, -1530992060);
    d = hh(d, a, b, c, x[4], 11, 1272893353);
    c = hh(c, d, a, b, x[7], 16, -155497632);
    b = hh(b, c, d, a, x[10], 23, -1094730640);
    a = hh(a, b, c, d, x[13], 4, 681279174);
    d = hh(d, a, b, c, x[0], 11, -358537222);
    c = hh(c, d, a, b, x[3], 16, -722521979);
    b = hh(b, c, d, a, x[6], 23, 76029189);
    a = hh(a, b, c, d, x[9], 4, -640364487);
    d = hh(d, a, b, c, x[12], 11, -421815835);
    c = hh(c, d, a, b, x[15], 16, 530742520);
    b = hh(b, c, d, a, x[2], 23, -995338651);

    a = ii(a, b, c, d, x[0], 6, -198630844);
    d = ii(d, a, b, c, x[7], 10, 1126891415);
    c = ii(c, d, a, b, x[14], 15, -1416354905);
    b = ii(b, c, d, a, x[5], 21, -57434055);
    a = ii(a, b, c, d, x[12], 6, 1700485571);
    d = ii(d, a, b, c, x[3], 10, -1894986606);
    c = ii(c, d, a, b, x[10], 15, -1051523);
    b = ii(b, c, d, a, x[1], 21, -2054922799);
    a = ii(a, b, c, d, x[8], 6, 1873313359);
    d = ii(d, a, b, c, x[15], 10, -30611744);
    c = ii(c, d, a, b, x[6], 15, -1560198380);
    b = ii(b, c, d, a, x[13], 21, 1309151649);
    a = ii(a, b, c, d, x[4], 6, -145523070);
    d = ii(d, a, b, c, x[11], 10, -1120210379);
    c = ii(c, d, a, b, x[2], 15, 718787259);
    b = ii(b, c, d, a, x[9], 21, -343485551);

    a = add32(a, oa);
    b = add32(b, ob);
    c = add32(c, oc);
    d = add32(d, od);
  }
  return wordToHexLE(a) + wordToHexLE(b) + wordToHexLE(c) + wordToHexLE(d);
}

// --- Bilibili helpers ---

function getSESSDATA(input: PluginInput): string {
  return String(input?.settings?.sessdata ?? "").trim();
}

function biliHeaders(input: PluginInput): Record<string, string> {
  const headers: Record<string, string> = {
    Referer: "https://www.bilibili.com/",
    Origin: "https://www.bilibili.com",
  };
  const sess = getSESSDATA(input);
  if (sess) {
    headers.Cookie = `SESSDATA=${sess}`;
  }
  return headers;
}

function getWorkerEndpoint(input: PluginInput, override?: unknown): string {
  const raw = String(override ?? input?.settings?.worker_endpoint ?? "").trim();
  return raw ? normalizeEndpoint(raw) : "";
}

function extractVideoID(raw: string): { bvid?: string; aid?: number; needsShortResolve?: boolean; shortURL?: string } {
  const s = raw.trim();
  const bvMatch = s.match(/BV[0-9A-Za-z]{10}/);
  if (bvMatch) {
    return { bvid: bvMatch[0] };
  }
  const avMatch = s.match(/(?:^|\/|[^a-zA-Z])av(\d+)/i);
  if (avMatch) {
    return { aid: Number(avMatch[1]) };
  }
  const shortMatch = s.match(/https?:\/\/b23\.tv\/[0-9A-Za-z]+/i);
  if (shortMatch) {
    return { needsShortResolve: true, shortURL: shortMatch[0] };
  }
  return {};
}

function resolveVideoIdentifier(input: PluginInput, rawID: string): { bvid?: string; aid?: number; error?: string } {
  const parsed = extractVideoID(rawID);
  if (parsed.bvid || parsed.aid) {
    return { bvid: parsed.bvid, aid: parsed.aid };
  }
  if (parsed.needsShortResolve && parsed.shortURL) {
    const resp = http.get(parsed.shortURL, { headers: biliHeaders(input), timeout_ms: 4000 });
    if (!resp.ok) {
      return { error: `Failed to resolve b23.tv link: ${resp.error || `HTTP ${resp.status}`}` };
    }
    const found = extractVideoID(resp.body || "");
    if (found.bvid || found.aid) {
      return { bvid: found.bvid, aid: found.aid };
    }
    return { error: "Could not find a BV/av identifier in the b23.tv response." };
  }
  return { error: `Unrecognized Bilibili video identifier: ${rawID}` };
}

function urlKeyStem(u: string): string {
  const noQuery = u.split("?")[0];
  const parts = noQuery.split("/");
  const last = parts[parts.length - 1] || "";
  const dot = last.indexOf(".");
  return dot > 0 ? last.slice(0, dot) : last;
}

function deriveMixinKey(imgKey: string, subKey: string): string {
  const orig = imgKey + subKey;
  let out = "";
  for (let i = 0; i < MIXIN_KEY_ENC_TAB.length && out.length < 32; i++) {
    const idx = MIXIN_KEY_ENC_TAB[i];
    if (idx < orig.length) {
      out += orig.charAt(idx);
    }
  }
  return out;
}

function getWBIMixinKey(input: PluginInput): { key?: string; patch?: Record<string, unknown>; error?: string } {
  const cachedKey = String(input?.storage?.wbi_mixin_key ?? "").trim();
  const cachedAt = Number(input?.storage?.wbi_fetched_at ?? 0);
  if (cachedKey && cachedAt > 0 && Date.now() - cachedAt < WBI_CACHE_TTL_MS) {
    return { key: cachedKey };
  }
  const resp = http.get("https://api.bilibili.com/x/web-interface/nav", {
    headers: biliHeaders(input),
    timeout_ms: 3000,
  });
  if (!resp.ok) {
    return { error: `Failed to fetch WBI keys: ${resp.error || `HTTP ${resp.status}`}` };
  }
  const parsed = parseJSONSafe(resp.body);
  const data = parsed && isPlainObject(parsed.data) ? parsed.data : null;
  const wbi = data && isPlainObject(data.wbi_img) ? data.wbi_img : null;
  const imgURL = wbi && typeof wbi.img_url === "string" ? wbi.img_url : "";
  const subURL = wbi && typeof wbi.sub_url === "string" ? wbi.sub_url : "";
  if (!imgURL || !subURL) {
    return { error: "Bilibili /x/web-interface/nav response missing wbi_img keys." };
  }
  const key = deriveMixinKey(urlKeyStem(imgURL), urlKeyStem(subURL));
  return {
    key,
    patch: { wbi_mixin_key: key, wbi_fetched_at: Date.now() },
  };
}

function signWBIQuery(params: Record<string, string | number>, mixinKey: string): string {
  const wts = Math.floor(Date.now() / 1000);
  const all: Record<string, string> = {};
  const srcKeys = Object.keys(params);
  for (let i = 0; i < srcKeys.length; i++) {
    const k = srcKeys[i];
    all[k] = String(params[k]).replace(/[!'()*]/g, "");
  }
  all.wts = String(wts);
  const sorted = Object.keys(all).sort();
  const pairs: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const k = sorted[i];
    pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(all[k])}`);
  }
  const query = pairs.join("&");
  const wRid = md5Hex(query + mixinKey);
  return `${query}&w_rid=${wRid}`;
}

function normalizeSubtitleURL(raw: string): string {
  const s = raw.trim();
  if (s.startsWith("//")) return "https:" + s;
  return s;
}

function fetchVideoView(input: PluginInput, ref: { bvid?: string; aid?: number }): { data?: Record<string, unknown>; error?: string } {
  const qs = ref.bvid
    ? `bvid=${encodeURIComponent(ref.bvid)}`
    : `aid=${encodeURIComponent(String(ref.aid ?? ""))}`;
  const resp = http.get(`https://api.bilibili.com/x/web-interface/view?${qs}`, {
    headers: biliHeaders(input),
    timeout_ms: 4000,
  });
  if (!resp.ok) {
    return { error: `Bilibili view API error: ${resp.error || `HTTP ${resp.status}`}` };
  }
  const parsed = parseJSONSafe(resp.body);
  if (!parsed) return { error: "Invalid JSON from Bilibili view API." };
  if (Number(parsed.code) !== 0 || !isPlainObject(parsed.data)) {
    return { error: `Bilibili view API code ${String(parsed.code)}: ${String(parsed.message ?? "")}` };
  }
  return { data: parsed.data };
}

function fetchPlayerV2(input: PluginInput, bvid: string, cid: number): {
  subtitles: Array<{ lan: string; lan_doc: string; subtitle_url: string }>;
  chapters: ChapterItem[];
  wbiPatch?: Record<string, unknown>;
  error?: string;
} {
  const wbi = getWBIMixinKey(input);
  if (!wbi.key) {
    return { subtitles: [], chapters: [], error: wbi.error };
  }
  const signed = signWBIQuery({ bvid, cid }, wbi.key);
  const resp = http.get(`https://api.bilibili.com/x/player/wbi/v2?${signed}`, {
    headers: biliHeaders(input),
    timeout_ms: 4000,
  });
  if (!resp.ok) {
    return { subtitles: [], chapters: [], wbiPatch: wbi.patch, error: `Player v2 API error: ${resp.error || `HTTP ${resp.status}`}` };
  }
  const parsed = parseJSONSafe(resp.body);
  if (!parsed || Number(parsed.code) !== 0 || !isPlainObject(parsed.data)) {
    return {
      subtitles: [],
      chapters: [],
      wbiPatch: wbi.patch,
      error: `Player v2 API code ${String(parsed?.code ?? "unknown")}: ${String(parsed?.message ?? "")}`,
    };
  }
  const data = parsed.data;
  const subtitles: Array<{ lan: string; lan_doc: string; subtitle_url: string }> = [];
  if (isPlainObject(data.subtitle) && Array.isArray(data.subtitle.subtitles)) {
    for (let i = 0; i < data.subtitle.subtitles.length; i++) {
      const item = data.subtitle.subtitles[i];
      if (isPlainObject(item) && typeof item.subtitle_url === "string" && item.subtitle_url.trim()) {
        subtitles.push({
          lan: String(item.lan ?? ""),
          lan_doc: String(item.lan_doc ?? item.lan ?? ""),
          subtitle_url: normalizeSubtitleURL(item.subtitle_url),
        });
      }
    }
  }
  const chapters: ChapterItem[] = [];
  if (Array.isArray(data.view_points)) {
    for (let i = 0; i < data.view_points.length; i++) {
      const vp = data.view_points[i];
      if (isPlainObject(vp) && typeof vp.content === "string") {
        chapters.push({
          title: vp.content.trim(),
          from: Number(vp.from) || 0,
          to: Number(vp.to) || 0,
        });
      }
    }
  }
  return { subtitles, chapters, wbiPatch: wbi.patch };
}

function getHistory(input: PluginInput): HistoryEntry[] {
  const raw = input?.storage?.history;
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i];
    if (isPlainObject(it) && typeof it.bvid === "string" && it.bvid) {
      out.push(it as unknown as HistoryEntry);
    }
  }
  return out;
}

function upsertHistory(history: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  const out: HistoryEntry[] = [entry];
  for (let i = 0; i < history.length && out.length < MAX_HISTORY; i++) {
    if (history[i].bvid !== entry.bvid) {
      out.push(history[i]);
    }
  }
  return out;
}

function getWorkerStatus(input: PluginInput): WorkerStatus {
  const raw = input?.storage?.worker_status;
  return isPlainObject(raw) ? (raw as unknown as WorkerStatus) : {};
}

function getActiveEntry(input: PluginInput): HistoryEntry | null {
  const history = getHistory(input);
  const active = String(input?.storage?.active_bvid ?? "");
  for (let i = 0; i < history.length; i++) {
    if (history[i].bvid === active) return history[i];
  }
  return history.length > 0 ? history[0] : null;
}

function probeWorker(endpoint: string): WorkerStatus {
  if (!endpoint) {
    return { checked: true, online: false, endpoint: "", error: "worker_endpoint not configured" };
  }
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
    yt_dlp: Boolean(data?.yt_dlp),
    ffmpeg: Boolean(data?.ffmpeg),
    asr_backend: typeof data?.asr_backend === "string" ? data.asr_backend : "none",
  };
}

function buildPlayerURL(bvid: string, page: number, sec: number): string {
  const p = Math.max(1, Math.floor(page || 1));
  const t = Math.max(0, Math.floor(sec || 0));
  return `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&p=${p}&t=${t}&high_quality=1&autoplay=0`;
}

// --- Pure Right Pane UI ---

function buildPanel(input: PluginInput, overrideHistory?: HistoryEntry[], overrideActive?: string, overrideWorker?: WorkerStatus) {
  const history = overrideHistory ?? getHistory(input);
  const activeBvid = overrideActive ?? String(input?.storage?.active_bvid ?? "");
  let active: HistoryEntry | null = null;
  for (let i = 0; i < history.length; i++) {
    if (history[i].bvid === activeBvid) {
      active = history[i];
      break;
    }
  }
  if (!active && history.length > 0) active = history[0];
  const worker = overrideWorker ?? getWorkerStatus(input);
  const hasCookie = getSESSDATA(input).length > 0;
  const workerConfigured = getWorkerEndpoint(input).length > 0;

  const children: Array<FlexNode | null | undefined | false> = [
    ui.row({ justify: "between", align: "center", gap: 8, width: "fill" }, [
      ui.text("Bilibili Study", { style: { text_role: "label", font_weight: "semibold", fg: "fg", single_line: true } }),
      ui.row({ gap: 6, align: "center" }, [
        ui.badge(hasCookie ? "Cookie set" : "No cookie", { tone: hasCookie ? "success" : "muted" }),
        worker.checked
          ? ui.badge(worker.online ? "Worker online" : "Worker offline", { tone: worker.online ? "success" : "danger" })
          : ui.badge(workerConfigured ? "Worker ready" : "L1 only", { tone: workerConfigured ? "accent" : "muted" }),
      ]),
    ]),
  ];

  if (active) {
    children.push(
      ui.card({ gap: 6, padding: [10, 12, 10, 12], width: "fill", style: { bg: "panel", border: "line", radius: 10 } }, [
        ui.text(truncate(active.title, 72), { style: { text_role: "secondary", font_weight: "semibold", fg: "fg" } }),
        ui.kv([
          { key: "BV", value: active.bvid },
          { key: "Author", value: active.owner || "-" },
          { key: "Duration", value: formatTimestamp(active.duration) },
          { key: "Subtitles", value: active.subtitle_count > 0 ? `${active.subtitle_count} track(s)` : "None found" },
        ]),
        ui.row({ gap: 6, wrap: true }, [
          ui.button("Open Player", {
            action_id: "open_player",
            action_payload: { bvid: active.bvid, page: active.active_page || 1, t: 0 },
            style: { button_variant: "primary" },
          }),
          ui.button("Check Worker", {
            action_id: "check_worker",
            style: { button_variant: "secondary" },
          }),
        ]),
      ]),
    );

    const chapters = Array.isArray(active.chapters) ? active.chapters.slice(0, MAX_CHAPTER_BUTTONS) : [];
    if (chapters.length > 0) {
      children.push(
        ui.column({ gap: 4, width: "fill" }, [
          ui.text("Chapters", { style: { text_role: "fine", font_weight: "semibold", fg: "muted", single_line: true } }),
          ...chapters.map((ch, idx) =>
            ui.button(`${formatTimestamp(ch.from)}  ${truncate(ch.title, 34)}`, {
              key: `ch-${idx}`,
              action_id: "jump_chapter",
              action_payload: { bvid: active!.bvid, page: active!.active_page || 1, t: ch.from, title: ch.title },
              style: { button_variant: "ghost" },
            }),
          ),
        ]),
      );
    }
  } else {
    children.push(
      ui.card({ gap: 6, padding: [12, 14, 12, 14], width: "fill", style: { bg: "panel", border: "line", radius: 10 } }, [
        ui.text("Ask the agent to study any BV ID or Bilibili link.", { style: { text_role: "secondary", fg: "muted" } }),
        ui.row({ gap: 6 }, [
          ui.button("Check Worker", { action_id: "check_worker", style: { button_variant: "secondary" } }),
        ]),
      ]),
    );
  }

  if (history.length > 1) {
    children.push(
      ui.column({ gap: 4, width: "fill" }, [
        ui.row({ justify: "between", align: "center", width: "fill" }, [
          ui.text("Recent Videos", { style: { text_role: "fine", font_weight: "semibold", fg: "muted", single_line: true } }),
          ui.button("Clear", { action_id: "clear_history", style: { button_variant: "ghost" } }),
        ]),
        ...history.slice(0, 6).map((item) =>
          ui.button(`${item.bvid} · ${truncate(item.title, 28)}`, {
            key: `hist-${item.bvid}`,
            action_id: "select_video",
            action_payload: { bvid: item.bvid },
            style: { button_variant: active && item.bvid === active.bvid ? "secondary" : "ghost" },
          }),
        ),
      ]),
    );
  }

  const root = ui.card(
    { gap: 10, padding: [12, 14, 12, 14], width: "fill", style: { bg: "raised", border: "line", radius: 12 } },
    children,
  );
  return surface.rightPane(PANEL_KEY, root, { id: "official.bilibili-study", title: "Bilibili Study" });
}

// --- Lifecycle Exports ---

export function render(input: PluginInput) {
  return buildPanel(input);
}

export function onLaunch(input: PluginInput) {
  const active = getActiveEntry(input);
  if (!active) {
    return tool.error("No video studied yet. Ask the agent to fetch a Bilibili BV ID first.", {
      ui: buildPanel(input).ui,
    });
  }
  return surface.sidePaneWebView(PLAYER_KEY, {
    title: truncate(active.title, 36),
    url: buildPlayerURL(active.bvid, active.active_page || 1, 0),
    ui: buildPanel(input).ui,
  });
}

export function onAction(input: PluginInput) {
  const act = input?.action;
  const id = String(act?.id ?? "");
  const payload = isPlainObject(act?.payload) ? act!.payload : {};

  if (id === "open_player" || id === "jump_chapter") {
    const ref = resolveVideoIdentifier(input, String(payload.bvid ?? ""));
    if (!ref.bvid) {
      return tool.error(ref.error || "Missing BV ID.", { ui: buildPanel(input).ui });
    }
    const page = Number(payload.page) || 1;
    const t = Number(payload.t) || 0;
    const title = String(payload.title ?? ref.bvid);
    return surface.sidePaneWebView(PLAYER_KEY, {
      title: truncate(title, 36),
      url: buildPlayerURL(ref.bvid, page, t),
      ui: buildPanel(input).ui,
    });
  }

  if (id === "select_video") {
    const bvid = String(payload.bvid ?? "");
    const p = buildPanel(input, undefined, bvid);
    return { ui: p.ui, storage_patch: storage.patch({ active_bvid: bvid }) };
  }

  if (id === "clear_history") {
    const p = buildPanel(input, [], "");
    return { ui: p.ui, storage_patch: storage.patch({ history: [], active_bvid: null }) };
  }

  if (id === "check_worker") {
    const status = probeWorker(getWorkerEndpoint(input));
    const p = buildPanel(input, undefined, undefined, status);
    return { ui: p.ui, storage_patch: storage.patch({ worker_status: status }) };
  }

  return buildPanel(input);
}

export function onTool(input: ToolInput) {
  const name = String(input?.tool?.name ?? "");
  const args = isPlainObject(input?.tool?.arguments) ? input!.tool!.arguments : {};

  if (name === "bili_fetch_video") {
    const rawID = String(args.id ?? "").trim();
    if (!rawID) return tool.error("Parameter 'id' is required.");
    const ref = resolveVideoIdentifier(input, rawID);
    if (ref.error) return tool.error(ref.error);

    const viewRes = fetchVideoView(input, ref);
    if (!viewRes.data) return tool.error(viewRes.error || "Failed to load video metadata.");
    const d = viewRes.data;
    const bvid = String(d.bvid ?? ref.bvid ?? "");
    const aid = Number(d.aid) || 0;
    const pagesRaw = Array.isArray(d.pages) ? d.pages : [];
    const pageIdx = Math.max(1, Math.min(pagesRaw.length || 1, Math.floor(Number(args.page) || 1)));
    const activePage = pagesRaw.length > 0 && isPlainObject(pagesRaw[pageIdx - 1]) ? pagesRaw[pageIdx - 1] : null;
    const cid = Number(activePage?.cid ?? d.cid ?? 0);

    const player = bvid && cid > 0 ? fetchPlayerV2(input, bvid, cid) : { subtitles: [], chapters: [] };
    const owner = isPlainObject(d.owner) ? String(d.owner.name ?? "") : "";
    const entry: HistoryEntry = {
      bvid,
      aid,
      title: String(d.title ?? bvid),
      owner,
      duration: Number(d.duration) || 0,
      pages_count: pagesRaw.length || 1,
      subtitle_count: player.subtitles.length,
      chapters: player.chapters,
      active_page: pageIdx,
      updated_at: Date.now(),
    };
    const nextHistory = upsertHistory(getHistory(input), entry);
    const patch: Record<string, unknown> = Object.assign(
      {},
      player.wbiPatch || {},
      { history: nextHistory, active_bvid: bvid },
    );
    const p = buildPanel(input, nextHistory, bvid);
    const pages = pagesRaw.slice(0, 20).map((pg, idx) =>
      isPlainObject(pg) ? { page: idx + 1, part: String(pg.part ?? ""), cid: Number(pg.cid) || 0, duration: Number(pg.duration) || 0 } : null,
    ).filter(Boolean);

    return tool.ok(JSON.stringify({
      bvid,
      aid,
      cid,
      title: entry.title,
      owner,
      desc: truncate(String(d.desc ?? ""), 1000),
      duration_sec: entry.duration,
      active_page: pageIdx,
      pages,
      chapters: player.chapters,
      subtitles_available: player.subtitles.map((s) => ({ lan: s.lan, lan_doc: s.lan_doc })),
      has_sessdata_cookie: getSESSDATA(input).length > 0,
      worker_configured: getWorkerEndpoint(input).length > 0,
      summary_style: String(input?.settings?.summary_style ?? "concise"),
    }), { ui: p.ui, storage_patch: patch });
  }

  if (name === "bili_get_subtitles") {
    const rawID = String(args.id ?? "").trim();
    if (!rawID) return tool.error("Parameter 'id' is required.");
    const ref = resolveVideoIdentifier(input, rawID);
    if (ref.error) return tool.error(ref.error);

    const viewRes = fetchVideoView(input, ref);
    if (!viewRes.data) return tool.error(viewRes.error || "Failed to load video metadata.");
    const d = viewRes.data;
    const bvid = String(d.bvid ?? ref.bvid ?? "");
    const pagesRaw = Array.isArray(d.pages) ? d.pages : [];
    const pageIdx = Math.max(1, Math.min(pagesRaw.length || 1, Math.floor(Number(args.page) || 1)));
    const activePage = pagesRaw.length > 0 && isPlainObject(pagesRaw[pageIdx - 1]) ? pagesRaw[pageIdx - 1] : null;
    const cid = Number(activePage?.cid ?? d.cid ?? 0);
    if (!bvid || cid <= 0) return tool.error("Video response missing bvid or cid.");

    const player = fetchPlayerV2(input, bvid, cid);
    if (player.subtitles.length === 0) {
      const hasCookie = getSESSDATA(input).length > 0;
      const hasWorker = getWorkerEndpoint(input).length > 0;
      return tool.ok(JSON.stringify({
        ok: false,
        bvid,
        page: pageIdx,
        title: String(d.title ?? bvid),
        chapters: player.chapters,
        subtitles_available: [],
        reason: hasCookie
          ? "No CC or AI subtitles returned for this video/part."
          : "No subtitles returned. Configure settings.sessdata to unlock Bilibili AI-generated subtitles, or configure settings.worker_endpoint for L2 ASR / L3 keyframe fallback.",
        worker_available: hasWorker,
        api_error: player.error || "",
      }), { storage_patch: player.wbiPatch });
    }

    const wantedLan = String(args.lan ?? "").trim().toLowerCase();
    let chosen = player.subtitles[0];
    if (wantedLan) {
      for (let i = 0; i < player.subtitles.length; i++) {
        if (player.subtitles[i].lan.toLowerCase() === wantedLan) {
          chosen = player.subtitles[i];
          break;
        }
      }
    }
    const subResp = http.get(chosen.subtitle_url, { headers: biliHeaders(input), timeout_ms: 4000 });
    if (!subResp.ok) {
      return tool.error(`Failed to download subtitle track (${chosen.lan}): ${subResp.error || `HTTP ${subResp.status}`}`);
    }
    const subData = parseJSONSafe(subResp.body);
    const bodyArr = subData && Array.isArray(subData.body) ? subData.body : [];
    const offsetSec = Math.max(0, Number(args.offset_sec) || 0);
    const maxChars = Math.max(1000, Math.min(60000, Math.floor(Number(args.max_chars) || DEFAULT_MAX_CHARS)));

    const lines: string[] = [];
    let totalChars = 0;
    let truncated = false;
    for (let i = 0; i < bodyArr.length; i++) {
      const cue = bodyArr[i];
      if (!isPlainObject(cue)) continue;
      const from = Number(cue.from) || 0;
      if (from < offsetSec) continue;
      const text = String(cue.content ?? "").trim();
      if (!text) continue;
      const line = `[${formatTimestamp(from)}] ${text}`;
      if (totalChars + line.length + 1 > maxChars) {
        truncated = true;
        break;
      }
      lines.push(line);
      totalChars += line.length + 1;
    }

    return tool.ok(JSON.stringify({
      ok: true,
      bvid,
      page: pageIdx,
      title: String(d.title ?? bvid),
      lan: chosen.lan,
      lan_doc: chosen.lan_doc,
      chapters: player.chapters,
      line_count: lines.length,
      truncated,
      transcript: lines.join("\n"),
    }), { storage_patch: player.wbiPatch });
  }

  if (name === "bili_get_comments") {
    const rawID = String(args.id ?? "").trim();
    if (!rawID) return tool.error("Parameter 'id' is required.");
    const ref = resolveVideoIdentifier(input, rawID);
    if (ref.error) return tool.error(ref.error);

    let aid = ref.aid || 0;
    if (!aid) {
      const viewRes = fetchVideoView(input, ref);
      if (!viewRes.data) return tool.error(viewRes.error || "Failed to load video metadata.");
      aid = Number(viewRes.data.aid) || 0;
    }
    const limit = Math.max(1, Math.min(20, Math.floor(Number(args.limit) || 10)));
    const resp = http.get(`https://api.bilibili.com/x/v2/reply/main?type=1&oid=${aid}&mode=3&ps=${limit}`, {
      headers: biliHeaders(input),
      timeout_ms: 4000,
    });
    if (!resp.ok) {
      return tool.error(`Bilibili comments API error: ${resp.error || `HTTP ${resp.status}`}`);
    }
    const parsed = parseJSONSafe(resp.body);
    if (!parsed || Number(parsed.code) !== 0 || !isPlainObject(parsed.data)) {
      return tool.error(`Comments API code ${String(parsed?.code ?? "unknown")}: ${String(parsed?.message ?? "")}`);
    }
    const data = parsed.data;
    const formatReply = (r: Record<string, unknown>, pinned: boolean) => ({
      pinned,
      author: isPlainObject(r.member) ? String(r.member.uname ?? "") : "",
      likes: Number(r.like) || 0,
      message: isPlainObject(r.content) ? truncate(String(r.content.message ?? ""), 600) : "",
    });
    const pinned: Array<Record<string, unknown>> = [];
    if (isPlainObject(data.top) && isPlainObject(data.top.upper)) {
      pinned.push(formatReply(data.top.upper, true));
    }
    if (Array.isArray(data.top_replies)) {
      for (let i = 0; i < data.top_replies.length; i++) {
        if (isPlainObject(data.top_replies[i])) pinned.push(formatReply(data.top_replies[i], true));
      }
    }
    const top: Array<Record<string, unknown>> = [];
    if (Array.isArray(data.replies)) {
      for (let i = 0; i < data.replies.length && top.length < limit; i++) {
        if (isPlainObject(data.replies[i])) top.push(formatReply(data.replies[i], false));
      }
    }
    return tool.ok(JSON.stringify({ aid, pinned, top }));
  }

  if (name === "bili_open_player") {
    const ref = resolveVideoIdentifier(input, String(args.bvid ?? ""));
    if (!ref.bvid) return tool.error(ref.error || "Parameter 'bvid' is required.");
    const page = Math.max(1, Math.floor(Number(args.page) || 1));
    const sec = Math.max(0, Math.floor(Number(args.timestamp_sec) || 0));
    const title = truncate(String(args.title || ref.bvid), 36);
    const url = buildPlayerURL(ref.bvid, page, sec);
    return tool.ok(`Opened ${ref.bvid} p${page} at ${formatTimestamp(sec)}`, {
      open_surface: surface.webview(PLAYER_KEY, { title, url }),
      ui: buildPanel(input).ui,
    });
  }

  if (name === "bili_worker_status") {
    const ep = getWorkerEndpoint(input, args.endpoint);
    if (!ep) {
      return tool.ok(JSON.stringify({
        online: false,
        configured: false,
        hint: "Set settings.worker_endpoint (e.g. http://127.0.0.1:8765) and run: python3 worker/bili_worker.py",
      }));
    }
    const status = probeWorker(ep);
    const p = buildPanel(input, undefined, undefined, status);
    return tool.ok(JSON.stringify(status), { ui: p.ui, storage_patch: storage.patch({ worker_status: status }) });
  }

  if (name === "bili_transcribe_audio" || name === "bili_extract_frames") {
    const ep = getWorkerEndpoint(input, args.endpoint);
    if (!ep) {
      return tool.error("Local worker not configured. Start worker/bili_worker.py and set settings.worker_endpoint (e.g. http://127.0.0.1:8765).");
    }
    const rawID = String(args.id ?? "").trim();
    if (!rawID) return tool.error("Parameter 'id' is required.");
    const ref = resolveVideoIdentifier(input, rawID);
    if (ref.error || !ref.bvid) return tool.error(ref.error || "Could not resolve BV ID.");
    const page = Math.max(1, Math.floor(Number(args.page) || 1));
    const isASR = name === "bili_transcribe_audio";
    const path = isASR ? "/jobs/asr" : "/jobs/keyframes";
    const body = isASR
      ? {
          bvid: ref.bvid,
          page,
          language: args.language ? String(args.language) : undefined,
          model: args.model ? String(args.model) : undefined,
          sessdata: getSESSDATA(input) || undefined,
        }
      : {
          bvid: ref.bvid,
          page,
          timestamps: Array.isArray(args.timestamps) ? args.timestamps.slice(0, MAX_ATTACHED_FRAMES) : undefined,
          scene_threshold: Number(args.scene_threshold) || 0.3,
          max_frames: Math.max(1, Math.min(MAX_ATTACHED_FRAMES, Math.floor(Number(args.max_frames) || MAX_ATTACHED_FRAMES))),
          sessdata: getSESSDATA(input) || undefined,
        };
    const resp = http.post(`${ep}${path}`, body, { timeout_ms: 4000 });
    if (!resp.ok) {
      return tool.error(`Worker ${path} failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const data = parseJSONSafe(resp.body) || {};
    return tool.ok(JSON.stringify(data), {
      storage_patch: storage.patch({ last_job_id: data.job_id || null }),
    });
  }

  if (name === "bili_job_status") {
    const ep = getWorkerEndpoint(input, args.endpoint);
    if (!ep) return tool.error("Local worker not configured.");
    const jobID = String(args.job_id ?? "").trim();
    if (!jobID) return tool.error("Parameter 'job_id' is required.");
    const resp = http.get(`${ep}/jobs/${encodeURIComponent(jobID)}`, { timeout_ms: 3000 });
    if (!resp.ok) {
      return tool.error(`Worker job query failed: ${resp.error || resp.body || `HTTP ${resp.status}`}`);
    }
    const data = parseJSONSafe(resp.body) || {};
    const attachments: ToolImageAttachment[] = [];
    if (data.status === "completed" && Array.isArray(data.frames)) {
      for (let i = 0; i < data.frames.length && attachments.length < MAX_ATTACHED_FRAMES; i++) {
        const f = data.frames[i];
        if (isPlainObject(f) && typeof f.url === "string" && f.url.trim()) {
          const ts = Number(f.ts_sec) || 0;
          attachments.push(tool.image({
            url: f.url,
            media_type: "image/jpeg",
            label: `frame_${formatTimestamp(ts)}`,
          }));
        }
      }
    }
    return tool.ok(JSON.stringify(data), attachments.length > 0 ? { attachments } : undefined);
  }

  return tool.error(`Unknown tool: ${name}`);
}
