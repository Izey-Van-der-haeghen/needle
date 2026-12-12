// Core Web Vitals from this visit (N1, speed-a11y.md 1.4 with its review): what content.js's GET_VITALS
// answer means, for the Speed & keywords card, its announcement and the report. content.js only copies
// what Chrome recorded on this device since the page started loading; every rule is here. LCP and CLS only:
// no INP in 1.1.0 (review C1), no back/forward note (C3), no hint about moved images (C12).
//
// Sources (fetched 7 December 2026, speed-a11y.md 1.6): web.dev/articles/lcp ("2.5 seconds or less";
// "Google tools that measure LCP don't report this metric if the page was loaded in the background");
// web.dev/articles/cls (session windows "with less than 1-second in between each shift and a maximum of
// 5 seconds for the total window duration"; hadRecentInput); the timing entry types registry (150
// layout-shift entries kept); web-vitals 6.2.2 (a prerendered page counts from activationStart).
import { vitalStatus } from "./labels.js";
import { CWV_GOOD, CWV_POOR } from "./crux.js";
import { fmtKB } from "./popup-helpers.js";
import { DEFAULT_IMAGE_RULES } from "./image-rules.js";

/** Chrome keeps the first 150 layout shifts of a page (timing entry types registry, maxBufferSize). */
const SHIFT_BUFFER = 150;
/**
 * The card's name: its heading, the report's, and the start of what Measure again and its error say, so a screen
 * reader hears the heading it can jump to (seam review 2, truth-7).
 */
export const VITALS_NAME = "Core Web Vitals from this visit";
/** What the card and the report say when Chrome gives neither measurement. */
export const VITALS_UNSUPPORTED = "This browser doesn't expose these measurements.";
// content.js's readVitals groups the shifts by the same window rule and gives its 60 places to the worst
// window's elements first, by their share of it as clsWindows counts it: change both together
// (tests/vitals-content-1.1.0.test.js pins it).
const WINDOW_GAP_MS = 1000;
const WINDOW_MAX_MS = 5000;
const MOVED_SHOWN = 5;
const INSIDE = " (inside a component, or gone from the page)";
/** GET_VITALS's element index for an element in the page past Needle's limit of 60 elements (-1: Chrome gave no element). */
const UNLISTED = -2;

const num = (v) => typeof v === "number" && Number.isFinite(v);
const list = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === "string" ? v : "");
const cap = (s, n) => { const a = Array.from(s); return a.length > n ? `${a.slice(0, n - 1).join("")}…` : s; };

/**
 * The LCP of this visit: the last candidate before the page was first hidden, counted from when a
 * prerendered page was shown. Hidden before that (a background tab) leaves no value.
 * @param {Array<{t: number}>} lcps - GET_VITALS's candidates, in the order Chrome recorded them
 * @param {{vis?: Array<{name: string, t: number}>, activationStart?: number}} page
 * @returns {{ms: number|null, why: ""|"background"|"none", candidate: Object|null}}
 */
export function lcpFromCandidates(lcps, { vis = [], activationStart = 0 } = {}) {
  const act = num(activationStart) && activationStart > 0 ? activationStart : 0;
  // A prerendered page is hidden from 0 until it is shown: only hidden after that counts (review C2).
  const hidden = list(vis).find((e) => e?.name === "hidden" && num(e.t) && e.t >= act);
  const hiddenAt = hidden ? hidden.t : Infinity;
  const before = list(lcps).filter((c) => c && num(c.t) && c.t >= 0 && c.t < hiddenAt);
  const candidate = before[before.length - 1] || null;
  // Hidden is checked first: a background tab often has no candidate at all.
  if (!candidate) return { ms: null, why: hidden ? "background" : "none", candidate: null };
  return { ms: Math.max(candidate.t - act, 0), why: "", candidate };
}

/**
 * CLS: the largest session window of shifts not right after input, and the elements that moved in it,
 * largest share first (ties in the order they moved), at most 5. A source without an element can't be
 * counted (Chrome gives no node for one element in each shift it moves in): unnamed only says there was
 * one. unlisted: an element in the page past Needle's limit of 60 moved too.
 * @param {Array<{t: number, value: number, recent: boolean, src: number[]}>} shifts
 * @returns {{value: number, moved: Array<{index: number, value: number}>, movedTotal: number, unnamed: boolean,
 *   unlisted: boolean, recentOnly: boolean, nothing: boolean}}
 */
export function clsWindows(shifts) {
  const valid = list(shifts).filter((s) => s && num(s.t) && num(s.value) && s.value >= 0)
    .map((s, i) => ({ s, i })).sort((a, b) => a.s.t - b.s.t || a.i - b.i).map(({ s }) => s);
  const counted = valid.filter((s) => !s.recent);
  let best = null;
  let cur = null;
  for (const s of counted) {
    if (cur && s.t - cur.last < WINDOW_GAP_MS && s.t - cur.first < WINDOW_MAX_MS) {
      cur.value += s.value;
      cur.last = s.t;
      cur.shifts.push(s);
    } else {
      cur = { first: s.t, last: s.t, value: s.value, shifts: [s] };
    }
    if (!best || cur.value > best.value) best = cur;
  }
  const share = new Map();
  let unnamed = false;
  let unlisted = false;
  for (const s of best?.shifts || []) {
    const seen = new Set();
    for (const i of list(s.src)) {
      if (i === UNLISTED) { unlisted = true; continue; }
      if (!Number.isInteger(i) || i < 0) { unnamed = true; continue; }
      if (seen.has(i)) continue;
      seen.add(i);
      share.set(i, (share.get(i) || 0) + s.value);
    }
  }
  const moved = [...share].map(([index, value]) => ({ index, value })).sort((a, b) => b.value - a.value).slice(0, MOVED_SHOWN);
  return { value: best ? best.value : 0, moved, movedTotal: share.size, unnamed, unlisted, recentOnly: valid.length > 0 && !counted.length, nothing: !valid.length };
}

/** "2.50 s"; three decimals when two would land on a limit the value isn't (2501 ms is not "2.50 s", good). */
function secondsText(ms) {
  const two = (ms / 1000).toFixed(2);
  const onLimit = [CWV_GOOD.lcp, CWV_POOR.lcp].some((limit) => Math.round(Number(two) * 1000) === limit && ms !== limit);
  return `${onLimit ? (ms / 1000).toFixed(3) : two} s`;
}

/** The file name in an address, for "image hero.jpg"; "" when there is none. */
function fileOf(url) {
  try {
    const u = new URL(url);
    const seg = u.pathname.split("/").filter(Boolean).pop() || u.hostname;
    try { return cap(decodeURIComponent(seg), 80); } catch { return cap(seg, 80); }
  } catch {
    return cap(url, 80);
  }
}

/** What the largest element is, from its candidate and GET_VITALS's elements. */
function largestElement(candidate, els) {
  if (!candidate) return null;
  const url = str(candidate.url);
  const e = Number.isInteger(candidate.el) && candidate.el >= 0 && els[candidate.el] && typeof els[candidate.el] === "object" ? els[candidate.el] : null;
  const tag = e ? str(e.tag).toLowerCase() : "";
  const desc = e ? str(e.desc) : "";
  // Chrome gives no element inside a shadow root, or for one removed since (review C4). An element past
  // Needle's limit (UNLISTED) is in the page: it is named by its address alone.
  const inside = !e && candidate.el !== UNLISTED;
  const kind = !url ? "text" : !e || tag === "img" || tag === "image" ? "image" : tag === "video" ? "video" : "background";
  const file = /^data:/i.test(url) ? "" : fileOf(url);
  const label = kind === "text" ? (str(e?.text) ? `text "${e.text}"` : !e ? "text" : `text in ${desc}`)
    : kind === "image" ? (/^data:/i.test(url) ? "inline image" : `image ${file}`)
      : kind === "video" ? `video ${file}`
        : `background image of ${desc}`;
  return { kind, label: `${label.trim()}${inside ? INSIDE : ""}`, desc, inside, url, index: e ? candidate.el : -1,
    tag, lazy: !!e?.lazy, fetchpriority: str(e?.fetchpriority).toLowerCase(), bytes: num(candidate.bytes) && candidate.bytes > 0 ? candidate.bytes : 0 };
}

/**
 * Everything the card says, from a GET_VITALS answer: state "ok", "unsupported" (Chrome gives neither
 * measurement) or "invalid" (not an answer of this shape: the caller shows an error). Values that aren't
 * numbers become "not measured", never "NaN s".
 * @param {unknown} reply
 */
export function summariseVitals(reply) {
  if (!reply || typeof reply !== "object" || reply.v !== 1 || !reply.supported || typeof reply.supported !== "object") return { state: "invalid" };
  const supported = { lcp: reply.supported.lcp === true, cls: reply.supported.cls === true };
  if (!supported.lcp && !supported.cls) return { state: "unsupported" };
  const els = list(reply.els);

  const found = supported.lcp ? lcpFromCandidates(reply.lcps, { vis: reply.vis, activationStart: reply.activationStart }) : { ms: null, why: "unsupported", candidate: null };
  const ms = found.ms == null ? null : Math.round(found.ms);
  const lcp = { ms, text: ms == null ? null : secondsText(ms), status: vitalStatus("lcp", ms), why: found.why, element: largestElement(found.candidate, els) };

  let cls = { value: null, text: null, status: vitalStatus("cls", null), moved: [], movedTotal: 0, unnamed: false, unlisted: false, recentOnly: false, nothing: false };
  if (supported.cls) {
    const w = clsWindows(reply.shifts);
    // Two decimals, as the Chrome UX Report gives CLS, before the limits: "0.10" is good.
    const value = Math.round(w.value * 100) / 100;
    cls = { value, text: value.toFixed(2), status: vitalStatus("cls", value),
      moved: w.moved.map((m) => ({ index: m.index, desc: str(els[m.index]?.desc), value: m.value })),
      movedTotal: w.movedTotal, unnamed: w.unnamed, unlisted: w.unlisted, recentOnly: w.recentOnly, nothing: w.nothing };
  }

  const notes = [];
  if (lcp.why === "background") notes.push({ id: "background", text: "This page was in a background tab while it loaded, so LCP can't be measured (Google's tools leave it out too). Reload the page in this tab to measure it." });
  if (str(reply.readyState) && reply.readyState !== "complete") notes.push({ id: "loading", text: "The page was still loading. Choose Measure again when it has finished." });
  const navPath = str(reply.navPath);
  const path = str(reply.path);
  if (navPath && path && navPath !== path) {
    notes.push({ id: "softNav", text: `This page opened inside the site's app without a full page load. LCP is from the first page loaded in this tab (${navPath}); shifts count everything since then.` });
  }
  if (supported.cls && num(reply.shiftCount) && reply.shiftCount >= SHIFT_BUFFER) notes.push({ id: "shiftsCapped", text: `Chrome keeps the first ${SHIFT_BUFFER} layout shifts; later ones aren't counted.` });
  return { state: "ok", lcp, cls, notes };
}

/**
 * What to try for the largest element (hints only, never findings): lazy-loaded, over the Settings size
 * limit, no fetchpriority="high" on a slow image, a CSS background on a slow page.
 * @param {ReturnType<typeof summariseVitals>} summary
 * @param {{maxKB?: number}} [rules] - the image size limit from Settings
 * @returns {Array<{id: string, text: string}>}
 */
export function vitalsHints(summary, { maxKB = DEFAULT_IMAGE_RULES.maxKB } = {}) {
  const el = summary?.state === "ok" ? summary.lcp.element : null;
  if (!el) return [];
  const slow = summary.lcp.status[1] === "warn" || summary.lcp.status[1] === "bad";
  const out = [];
  if (el.kind === "image" && el.lazy) out.push({ id: "lcp-lazy", text: "It's lazy-loaded (loading=\"lazy\" or a lazy-load script), so Chrome starts loading it late. Load this image normally." });
  if ((el.kind === "image" || el.kind === "background") && num(maxKB) && el.bytes > maxKB * 1024) out.push({ id: "lcp-heavy", text: `It's ${fmtKB(el.bytes)}, over your ${maxKB} KB limit (Settings).` });
  if (slow && el.kind === "image" && el.tag === "img" && el.fetchpriority !== "high") out.push({ id: "lcp-priority", text: "Add fetchpriority=\"high\" to this image so Chrome loads it first." });
  if (slow && el.kind === "background") out.push({ id: "lcp-background", text: "It's a CSS background image, which Chrome finds later than an <img> in the HTML." });
  return out;
}

/**
 * The one sentence after Measure again: the values and words the rows show.
 * @param {ReturnType<typeof summariseVitals>} summary
 * @returns {string}
 */
export function vitalsAnnouncement(summary) {
  if (summary?.state === "unsupported") return VITALS_UNSUPPORTED;
  if (summary?.state !== "ok") return "";
  const part = (name, m) => (m.text ? `${name} ${m.text}, ${m.status[0]}` : `${name} not measured`);
  return `${VITALS_NAME}: ${part("LCP", summary.lcp)}; ${part("CLS", summary.cls)}.`;
}
