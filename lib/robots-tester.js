// robots.txt "Try a change" (X8): the live robots.txt and the reader's edit, matched for Googlebot, Bingbot and
// every AI bot by the parser the real checks use (lib/robots.js), so a draft shows what the Technical and AI tabs
// would say once it is published. Nothing is requested, saved or sent: the live file is the one the server check
// already read, and the edit lives in the popup's memory only. The tester recommends nothing.
import { isAllowedByRobots, ROBOTS_MAX_BYTES } from "./robots.js";
import { AI_BOTS } from "./ai-bots.js";
import { robotsPathVerdict } from "./technical.js";
import { BOT_KIND_LABEL } from "./labels.js";
import { plural, fmtNum } from "./popup-helpers.js";

/** The most paths one test checks (ai-verdict review, scope: 5, not 20). */
export const TESTER_MAX_PATHS = 5;
/** The most characters of a path; a longer one is cut and marked. */
export const TESTER_PATH_MAX = 2048;
/** The time one test may take in all, in milliseconds; past it a verdict not found yet is "not checked". */
export const TESTER_BUDGET_MS = 3000;

/** The most characters of a refused line a note quotes. */
const QUOTE_MAX = 100;
/** The most notes about single lines; past them one line says how many more there were. */
const NOTES_MAX = 5;

/**
 * The crawlers the tester checks: Googlebot, Bingbot (msnbot's group when no group names Bingbot, as Bing
 * documents), then every AI bot with its own fallback (Applebot reads Googlebot's group): 22. Googlebot and
 * Bingbot are search crawlers, so a block is shown as the problem it is (ai-verdict review 17).
 * @returns {Array<{ua: string, vendor: string, kind: string, label: string, fallback?: string, honoursRobots?: true}>}
 */
export function testerCrawlers() {
  return [
    { ua: "Googlebot", vendor: "Google", kind: "search", label: "Google Search" },
    { ua: "Bingbot", vendor: "Microsoft", kind: "search", label: "Bing", fallback: "msnbot" },
    ...AI_BOTS.map(({ ua, vendor, kind, fallback, honoursRobots }) => ({ ua, vendor, kind, label: BOT_KIND_LABEL[kind] || kind,
      ...(fallback ? { fallback } : {}), ...(honoursRobots ? { honoursRobots } : {}) }))
  ];
}

/**
 * What the server check found at /robots.txt, as the real check reads it (robotsPathVerdict): a file; none
 * (4xx, or an HTML page: everything is allowed); or unknown (5xx, 429, no answer: crawlers stay away).
 * @param {{ok: boolean, status?: number}|null} robotsTxt - technical.robotsTxt
 * @returns {"file"|"none"|"unknown"}
 */
export function liveState(robotsTxt) {
  if (!robotsTxt) return "unknown";
  if (robotsTxt.ok) return "file";
  return robotsPathVerdict(robotsTxt, "/")?.allowed === true ? "none" : "unknown";
}

/**
 * The editor's first text: the live file exactly as fetched; a comment when there is none; nothing, with a hint,
 * when it couldn't be read. A file longer than the server check reads (ROBOTS_MAX_BYTES, as Google) comes cut,
 * with a hint, since a copy of the edit would lose the rest of it.
 * @param {{ok: boolean, status?: number, text?: string, truncated?: true}|null} robotsTxt
 * @returns {{text: string, hint: string}}
 */
export function initialDraft(robotsTxt) {
  const state = liveState(robotsTxt);
  if (state === "file") {
    return { text: robotsTxt.text || "", hint: robotsTxt.truncated
      ? "The live file is over 500 KiB, and the editor holds only its first 500 KiB, as much as Google reads. A copy of your edit won't hold the rest of the file."
      : "" };
  }
  if (state === "none") return { text: "# No robots.txt on this site: everything is allowed.\n\n", hint: "" };
  const what = robotsTxt?.status ? `HTTP ${robotsTxt.status}` : "no answer";
  return { text: "", hint: `Needle couldn't read the live file (${what}). You can still type rules to test them.` };
}

/** The first QUOTE_MAX characters (code points) of what a note names, with "…" when it was longer. */
function short(text) {
  const c = [...String(text)];
  return c.length > QUOTE_MAX ? `${c.slice(0, QUOTE_MAX - 1).join("")}…` : c.join("");
}

/**
 * The paths field's first line: this page's path, or its whole address when the path starts with "//", which the
 * field would read as an address without its scheme (parseTestPaths). Either way the field reads back the path.
 * @param {string} path - path and query, as "This URL for Googlebot" reads them
 * @param {string} pageUrl
 * @returns {string}
 */
export function prefillPath(path, pageUrl) {
  if (!String(path).startsWith("//")) return path;
  try { return new URL(pageUrl).origin + path; } catch { return path; }
}

/**
 * The paths field: one path or address per line. A path, or an address on this site (same scheme, host and port:
 * robots.txt is per origin), becomes path and query as a crawler requests it, percent-encoded, without the #
 * fragment. A line without a leading "/" is read from the site's root, and a note says so. Another site's
 * address, or something that is no web address, is left out with a note. Blank lines are skipped, a path is
 * tested once, and at most TESTER_MAX_PATHS are; a path is cut at TESTER_PATH_MAX characters (cut: true).
 * At most NOTES_MAX notes name a line; one more says how many there were past them.
 * @param {string} input
 * @param {string} pageUrl - the audited page: its origin is the site
 * @returns {{paths: Array<{path: string, cut: boolean}>, notes: string[]}}
 */
export function parseTestPaths(input, pageUrl) {
  let origin = "";
  try { origin = new URL(pageUrl).origin; } catch { /* no site: every address is another one */ }
  const paths = [];
  const notes = [];
  let more = 0;
  const note = (text) => { if (notes.length < NOTES_MAX) notes.push(text); else more += 1; };
  let leftOut = "";
  const seen = new Set();
  const lines = String(input || "").split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (paths.length >= TESTER_MAX_PATHS) {
      leftOut = `Line ${i + 1} and later were left out: up to ${TESTER_MAX_PATHS} paths.`;
      break;
    }
    // An address names its scheme ("https:") or starts with "//"; anything else is a path on this site.
    const address = /^[a-z][a-z0-9+.-]*:/i.test(line) || line.startsWith("//");
    let url = null;
    try { url = new URL(line, `${origin || "https://invalid.invalid"}/`); } catch { /* refused below */ }
    if (!url || (address && !/^https?:$/.test(url.protocol))) {
      note(`Line ${i + 1}: "${short(line)}" isn't a path or a web address.`);
      continue;
    }
    if (address && url.origin !== origin) {
      note(`Line ${i + 1}: ${short(url.origin)} is another site; this robots.txt applies only to ${short(origin)}.`);
      continue;
    }
    let path = url.pathname + url.search;
    if (!address && !line.startsWith("/")) note(`Line ${i + 1} doesn't start with /: tested as ${short(path)}.`);
    const cut = path.length > TESTER_PATH_MAX;
    if (cut) path = path.slice(0, TESTER_PATH_MAX);
    if (seen.has(path)) continue;
    seen.add(path);
    paths.push({ path, cut });
  }
  if (more) notes.push(more === 1 ? "1 more note isn't shown." : `${fmtNum(more)} more notes aren't shown.`);
  if (leftOut) notes.push(leftOut);
  return { paths, notes };
}

/** A turn for the popup between two crawlers' checks: scheduler.yield() where Chrome has it, else a task. */
const giveATurn = () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0)));

/** Is the edit longer than Google reads (500 KiB, in bytes)? */
function overBytes(text) {
  // A UTF-16 code unit takes at most 3 bytes in UTF-8, so a short text needs no encoding.
  return text.length * 3 > ROBOTS_MAX_BYTES && new TextEncoder().encode(text).length > ROBOTS_MAX_BYTES;
}

/**
 * Match the live file and the edit for every crawler and path. All the live file's verdicts come first and then
 * all the edit's, so lib/robots.js reads each file once (2 parses for any number of paths; ai-verdict review 5).
 * The budget reaches every call as a deadline, and the popup gets a turn between one crawler and the next. The
 * live file may use half the budget: a slow live file never leaves the edit, which the test is for, unread.
 * @param {string} liveText - "" when live isn't "file"
 * @param {string} editedText
 * @param {Array<string|{path: string, cut?: boolean}>} paths - from parseTestPaths
 * @param {{live?: "file"|"none"|"unknown", yieldFn?: () => Promise<void>, cancelled?: () => boolean, budgetMs?: number}} [opts]
 *   live: what the server check found (liveState); cancelled: true once the audit the test was for is over
 * @returns {Promise<null|{live: string, changed: number, cutBytes: boolean,
 *   paths: Array<{path: string, cut: boolean, rows: Array<{ua, vendor, kind, label, fallback?, honoursRobots?,
 *   before: {allowed: boolean|null, rule: string|null, unchecked?: true, noFile?: true, unknown?: true},
 *   after: {allowed: boolean|null, rule: string|null, unchecked?: true}, changed: boolean}>}>}>}
 *   null when cancelled. changed: both verdicts known and different.
 */
export async function compareRobots(liveText, editedText, paths, { live = "file", yieldFn = giveATurn, cancelled = () => false, budgetMs = TESTER_BUDGET_MS } = {}) {
  const crawlers = testerCrawlers();
  const list = paths.map((p) => (typeof p === "string" ? { path: p, cut: false } : { path: p.path, cut: !!p.cut }));
  const start = performance.now();
  let checked = 0;
  /** One crawler's verdict, after the popup's turn; undefined once cancelled. */
  const verdict = async (text, path, c, deadline) => {
    if (checked++ > 0) await yieldFn();
    if (cancelled()) return undefined;
    return isAllowedByRobots(text, path, c.ua, c.fallback || null, { deadline });
  };
  /** Every path's verdicts for one file, crawler by crawler, until the deadline; null once cancelled. */
  const all = async (text, deadline) => {
    const out = [];
    for (const { path } of list) {
      const row = [];
      for (const c of crawlers) {
        const v = await verdict(text, path, c, deadline);
        if (v === undefined) return null;
        row.push(v);
      }
      out.push(row);
    }
    return out;
  };
  const fixed = (v) => list.map(() => crawlers.map(() => ({ ...v })));
  const before = live === "file" ? await all(String(liveText || ""), start + budgetMs / 2)
    : fixed(live === "none" ? { allowed: true, rule: null, noFile: true } : { allowed: null, rule: null, unknown: true });
  if (!before) return null;
  const after = await all(String(editedText || ""), start + budgetMs);
  if (!after) return null;
  let changed = 0;
  const result = list.map(({ path, cut }, p) => ({ path, cut, rows: crawlers.map((c, i) => {
    const b = before[p][i];
    const a = after[p][i];
    const differs = typeof b.allowed === "boolean" && typeof a.allowed === "boolean" && b.allowed !== a.allowed;
    if (differs) changed += 1;
    return { ...c, before: b, after: a, changed: differs };
  }) }));
  return { live, changed, cutBytes: overBytes(String(editedText || "")), paths: result };
}

/**
 * The result's headline: the words its tag shows, which the popup also says. null: no path to test.
 * @param {Awaited<ReturnType<typeof compareRobots>>|null} result
 * @returns {{text: string, kind: "good"|"warn"|"neutral"|"info"}}
 */
export function testerHeadline(result) {
  if (!result?.paths?.length) return { text: "No path to test", kind: "warn" };
  const tested = `Tested ${plural(result.paths.length, "path")}`;
  const rows = result.paths.flatMap((p) => p.rows);
  const unchecked = rows.filter((r) => r.before.unchecked || r.after.unchecked).length;
  const notChecked = unchecked ? `, ${fmtNum(unchecked)} not checked` : "";
  if (result.live === "unknown") {
    // Nothing to compare with: count the edit's blocked verdicts, named as such (the tag reads "22 crawlers each").
    const blocked = rows.filter((r) => r.after.allowed === false).length;
    return { text: `${tested}: ${blocked ? plural(blocked, "blocked verdict") : "no blocked verdicts"} in your edit${notChecked}, live file unknown`, kind: "info" };
  }
  if (result.changed) return { text: `${tested}: ${plural(result.changed, "verdict changes", "verdicts change")}${notChecked}`, kind: "warn" };
  if (unchecked) return { text: `${tested}: no verdict changes found${notChecked}`, kind: "neutral" };
  return { text: `${tested}: no verdict changes`, kind: "good" };
}
