import { isContentImage } from "./image-rules.js";
import { FINDING_INFO, FINDING_IDS, FINDING_ID_RENAMES, countOf } from "./findings.js";
import { timeAgo } from "./popup-helpers.js";
import { pageId } from "./cache.js";
import { withoutTracking } from "./urls.js";
import { serverSentThePage } from "./technical.js";
import { checkTurnedAway } from "./popup-compute.js";
/**
 * "What changed since the last audit": a small snapshot of the fields people
 * edit and break, kept per URL on this device. Beside it, the fix tracker's record (X3): the finding IDs
 * and counts of the audit, so Fix this first can say what got fixed since then.
 */

const SNAPSHOT_FIELDS = [
  ["title", "Title"],
  ["description", "Meta description"],
  ["h1", "H1"],
  ["canonical", "Canonical"],
  ["robots", "Robots meta"],
  ["lang", "Language"],
  ["status", "HTTP status"],
  ["xRobotsTag", "X-Robots-Tag"],
  ["schemaTypes", "Structured data types"],
  ["hreflangCount", "Hreflang links"],
  ["headingCount", "Headings"],
  ["wordCount", "Words in the main content"],
  ["imagesWithoutAlt", "Images without alt"],
  ["score", "Checklist score"]
];

const MAX_URLS = 200;

// 2: robots metas carry their crawler's name (googlebot:, bingbot:), and heading text is what the
// page shows. A snapshot from before reads differently without anything having changed.
// 3: text fields and the URL are cut (snapText), so a long one from before would read as changed.
const SNAPSHOT_VERSION = 3;

// The audited page controls the text fields and its own URL (history.replaceState), and the store
// keeps two snapshots for each of MAX_URLS pages in Chrome's 10 MB, beside the 4 MB cache. Each is
// cut to TEXT_MAX code points, and Chrome counts "<", U+2028 and U+2029 as six bytes each
// (\uXXXX). So the worst case is 200 x (URL + 2 x 8 fields) x 200 x 6 bytes, plus the field
// names: 4.2 MB (tests/aikido-data-snapshots.test.js builds it).
const TEXT_MAX = 200;

/** Code points in `text`: a surrogate pair is one. */
function countPoints(text) {
  let n = text.length;
  for (let i = 0; i < text.length - 1; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = text.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { n--; i++; }
    }
  }
  return n;
}

/** A 32-bit FNV-1a fingerprint of `text` in base 36: it tells texts apart, it isn't secret. */
function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * Text cut at TEXT_MAX code points, with "…" when something was cut. 200 is also where content.js
 * cuts a heading.
 * @param {*} s
 * @returns {string}
 */
export function clipText(s) {
  const text = String(s ?? "");
  if (text.length <= TEXT_MAX) return text;
  // Only the start is split into code points (at most two units each): splitting all of a 3 MB
  // title would make millions of strings.
  const points = Array.from(text.slice(0, 2 * TEXT_MAX + 1));
  return points.length > TEXT_MAX ? `${points.slice(0, TEXT_MAX).join("")}…` : text;
}

/**
 * Page text as a snapshot keeps it: at most TEXT_MAX code points in all. Longer text keeps its
 * start, then "…", its length and a fingerprint of all of it, so an edit after the cut (the end of a
 * long meta description or canonical) still reads as a change.
 * @param {*} s
 * @returns {string}
 */
export function snapText(s) {
  const text = String(s ?? "");
  if (text.length <= TEXT_MAX) return text;
  const points = countPoints(text);
  if (points <= TEXT_MAX) return text;
  const tail = ` (${points} characters, ${fingerprint(text)})`;
  const head = TEXT_MAX - 1 - tail.length;
  return `${Array.from(text.slice(0, 2 * head)).slice(0, head).join("")}…${tail}`;
}

/**
 * @param {Object} onpage
 * @param {Object|null} tech
 * @param {number|null} score
 * @returns {Record<string, string|number|null>} xRobotsTag null: the server turned Needle's check away
 *   (checkTurnedAway), so the header that came isn't the page's and the page's isn't known (recordSnapshot keeps
 *   the last one known)
 */
export function snapshotOf(onpage, tech, score = null) {
  const h1 = (onpage.headings || []).filter((h) => h.level === 1 && !h.hidden).map((h) => h.text).join(" | ");
  return {
    v: SNAPSHOT_VERSION,
    title: snapText(onpage.title),
    description: snapText(onpage.description),
    h1: snapText(h1),
    canonical: snapText(onpage.canonical),
    robots: snapText(onpage.robots),
    lang: snapText(onpage.lang),
    status: tech?.status || null,
    xRobotsTag: checkTurnedAway(tech) ? null : snapText(tech?.headers?.["x-robots-tag"]),
    schemaTypes: snapText([...new Set((onpage.schema || []).map((s) => s.type).filter(Boolean))].sort().join(", ")),
    hreflangCount: (onpage.hreflang || []).length,
    headingCount: (onpage.headings || []).length,
    wordCount: onpage.mainContentWordCount ?? onpage.wordCount ?? 0,
    imagesWithoutAlt: (onpage.images || []).filter((i) => isContentImage(i) && (i.altMissing ?? !i.alt)).length,
    score
  };
}

/**
 * Bing's crawler under one name: 1.1.0 keeps <meta name="msnbot"> as "msnbot: …", where a snapshot from
 * before reads "bingbot: …" for the same tag. Only a name that starts a rule.
 */
const bingName = (robots) => (typeof robots === "string" ? robots.replace(/(^|,\s*)msnbot:/g, "$1bingbot:") : robots);

/** Fields where null means not known: the status without a server answer, the X-Robots-Tag of a turned-away one. */
const MAY_BE_UNKNOWN = new Set(["status", "xRobotsTag"]);

/** Small word-count and score moves are noise, not changes. Something not known is no change either. */
function meaningful(field, a, b) {
  if (field === "robots") [a, b] = [bingName(a), bingName(b)];
  if (a === b) return false;
  if (a == null || b == null) return !MAY_BE_UNKNOWN.has(field);
  if (field === "wordCount") return Math.abs(a - b) >= Math.max(20, 0.1 * Math.max(a, b));
  if (field === "score") return Math.abs(a - b) >= 3;
  return true;
}

/**
 * @param {Record<string, any>} before
 * @param {Record<string, any>} after
 * @returns {Array<{field: string, label: string, before: any, after: any}>}
 */
export function diffSnapshots(before, after) {
  if (!before || !after) return [];
  return SNAPSHOT_FIELDS
    .filter(([f]) => meaningful(f, before[f], after[f]))
    .map(([field, label]) => ({ field, label, before: before[field], after: after[field] }));
}

/**
 * The address a page's snapshot and findings record are kept under: without #fragment and without tracking
 * parameters (?utm_…, ?gclid=, ?srsltid=, new on every click), as History keys it. So a page opened from an ad or a
 * campaign is compared with its last audit. Other parameters (?page=2, ?lang=fr) stay: such an address is a page of
 * its own, as before. A site whose content changes with a tracking parameter shows those variants as one page.
 * @param {string} url
 * @returns {string}
 */
export function snapshotKey(url) {
  return pageId(withoutTracking(url));
}

/**
 * Whether an address is of the page an audit is for: the same snapshot key. The tab can move on while an audit
 * runs or a check-again reloads it (a redirect, an instant refresh, a script): a page read of another address is
 * never recorded under the audit's, and the popup audits a reload that ended elsewhere as a new page. An address
 * that isn't known counts as the same: Chrome gives none once the tab is on a site Needle may not read, and the
 * page read then fails on its own.
 * @param {*} url - the address read (content.js's location.href, or the tab's url)
 * @param {string} pageUrl - the address the audit is for
 * @returns {boolean}
 */
export function samePage(url, pageUrl) {
  return typeof url !== "string" || !url || snapshotKey(url) === snapshotKey(pageUrl);
}

/**
 * The store with this page's entry under its key. Before 1.1.0 a page was kept under the address as opened, its
 * tracking parameters included (pageId). When the page has no entry under its key yet, the one under that old key
 * is read as its own, once: it moves to the new key. When it has one, that one wins and the old entry goes. Either
 * way the old key is never read or written again, and Title in Google can't count it as another page. The store
 * read from storage isn't changed.
 * @param {Record<string, any>|undefined} store
 * @param {string} key - snapshotKey of the page
 * @param {string} oldKey - the address as opened, without #fragment (pageId)
 * @returns {Record<string, any>|undefined}
 */
export function adoptOldKey(store, key, oldKey) {
  const id = snapText(key);
  const old = snapText(oldKey);
  if (!store || typeof store !== "object" || id === old || !Object.hasOwn(store, old)) return store;
  const next = Object.hasOwn(store, id) ? { ...store } : { ...store, [id]: store[old] };
  delete next[old];
  return next;
}

/**
 * Record a new snapshot and return what changed. The store keeps, per URL, the
 * latest snapshot and the one before the last change, so reopening the popup
 * keeps showing the most recent change.
 * @param {Record<string, any>} store - {[snapText(url)]: {snap, ts, prev, prevTs}}
 * @param {string} url - without #fragment; stored cut like the text (snapText)
 * @param {Record<string, any>} snap
 * @param {number} now
 * @returns {{store: Record<string, any>, changes: Array, since: number|null, lastAt: number|null}} lastAt: when
 *   this URL was last audited before now (the fix tracker's "No change since your audit …"), null the first time
 */
export function recordSnapshot(store, url, snap, now) {
  const id = snapText(url);
  const next = { ...(store || {}) };
  // A snapshot from another version is never compared again. Drop them all at once: one from
  // before the cut could hold megabytes of a page's text.
  for (const k of Object.keys(next)) if (k !== id && next[k]?.snap?.v !== snap.v) delete next[k];
  const entry = next[id];
  let result;
  if (!entry || entry.snap?.v !== snap.v) {
    next[id] = { snap, ts: now, prev: null, prevTs: null };
    result = { changes: [], since: null, lastAt: null };
  } else {
    // An X-Robots-Tag Needle couldn't verify keeps the last one it could, so the next audit is compared with that.
    if (snap.xRobotsTag === null) snap = { ...snap, xRobotsTag: entry.snap.xRobotsTag ?? null };
    const fresh = diffSnapshots(entry.snap, snap);
    const times = [entry.ts, entry.seen].filter(Number.isFinite);
    const lastAt = times.length ? Math.max(...times) : null;
    if (fresh.length) {
      // The fix tracker's record rides along (recordFindings moves it, never this).
      next[id] = { snap, ts: now, prev: entry.snap, prevTs: entry.ts, ...(entry.fx === undefined ? {} : { fx: entry.fx }) };
      result = { changes: fresh, since: entry.ts, lastAt };
    } else {
      // Keep the baseline: small steps below the noise threshold add up to a change in the end.
      next[id] = { ...entry, seen: now };
      result = { changes: entry.prev ? diffSnapshots(entry.prev, entry.snap) : [], since: entry.prevTs, lastAt };
    }
  }
  const ids = Object.keys(next);
  if (ids.length > MAX_URLS) {
    ids.sort((a, b) => (next[a].seen || next[a].ts) - (next[b].seen || next[b].ts)).slice(0, ids.length - MAX_URLS).forEach((k) => delete next[k]);
  }
  return { store: next, ...result };
}

// ---------------------------------------------------------------------------
// The fix tracker (X3): what got fixed since the last audit of this URL on this device
// ---------------------------------------------------------------------------

/** The format of the tracker's record (entry.fx.v), apart from SNAPSHOT_VERSION. */
export const FX_VERSION = 1;

/** The checks that run in every audit. The others run only on a click, so their findings are never compared:
 *  a link check skipped after "check again" would read as "3 broken links fixed". */
export const FX_SOURCES = Object.freeze(["page", "rendered", "ai"]);

/** What some findings need besides the checks that ran, kept in a record's `ran` after its checks when the audit
 *  had it. A finding that needs one is compared only when both audits had it: robots.txt answering 503 once must
 *  not read as "robots.txt blocks Google from this page" fixed.
 *  - robots: robots.txt answered (with rules, or a 4xx that means "no rules");
 *  - verdicts-google, verdicts-bing, verdicts-ai: its rules were matched in time for Googlebot, for Bingbot, and
 *    for each AI bot the AI checks asked about. A crawler it ran out of time for has no verdict, so its block is
 *    neither there nor gone; the other crawlers' blocks still are;
 *  - sitemap: the sitemap was checked;
 *  - server: the server sent the page itself, not a stub that moves on at once (a refresh at 0 s, a cookie bounce),
 *    so its HTML can be set against the page in the tab. */
export const FX_INPUTS = Object.freeze(["robots", "verdicts-google", "verdicts-bing", "verdicts-ai", "sitemap", "server"]);
const FX_RAN = [...FX_SOURCES, ...FX_INPUTS];

/** The checks that run only on a click, by the collectFindings input they give. Their findings are never recorded,
 *  and the record is made without them (withoutClickChecks): one can fold a finding that is, as the release check's
 *  staging-refs takes canonical-elsewhere's place when it names this page's canonical. */
export const CLICK_INPUTS = Object.freeze(["hreflangCluster", "release", "homeSignals", "missingPage"]);

/**
 * collectFindings' input as an audit's record reads it: without the checks that run only on a click.
 * @param {Object} input
 * @returns {Object}
 */
export function withoutClickChecks(input) {
  return Object.fromEntries(Object.entries(input || {}).filter(([k]) => !CLICK_INPUTS.includes(k)));
}

/** The findings that need more than their check, with what they need (FX_INPUTS, or the AI checks). When the
 *  two audits don't both have several of them, the line names the first. Copilot's noarchive and nocache
 *  findings swap with copilot-legacy when robots.txt's ai-training group is read or not. local-refs can name a
 *  robots.txt Sitemap line, and is then a local sitemap's only finding (lib/release.js foldsSitemap): it is
 *  compared only when both audits read robots.txt, as a record keeps no places. Each robots.txt block needs its
 *  crawler's verdict; Bing's also needs Google's, as robots-blocked folds it. robots-too-complex appears when a
 *  crawler has no verdict, and also names the AI bots the AI checks ask about. Its needs are in the order the line
 *  names a cause: Googlebot's and Bingbot's verdicts, the AI checks, then the AI bots' verdicts. Found in both
 *  audits with the same count, it is still open, as any finding is (diffRecords). The three that set the server's
 *  HTML against the page in the tab drop out when the server sent a stub. */
const ROBOTS = Object.freeze(["robots"]);
const GOOGLE = Object.freeze(["robots", "verdicts-google"]);
const AI_BOTS = Object.freeze(["robots", "verdicts-ai"]);
const SERVER = Object.freeze(["server"]);
export const FX_NEEDS = Object.freeze({
  "robots-blocked": GOOGLE, "robots-blocked-bing": Object.freeze([...GOOGLE, "verdicts-bing"]),
  "robots-too-complex": Object.freeze(["robots", "verdicts-google", "verdicts-bing", "ai", "verdicts-ai"]),
  "ai-blocked": AI_BOTS, "ai-google-extended": AI_BOTS, "ai-cloudflare": ROBOTS,
  "copilot-legacy": ROBOTS, "copilot-noarchive": ROBOTS, "copilot-nocache": ROBOTS,
  "local-refs": ROBOTS,
  sitemap: Object.freeze(["sitemap"]),
  "canonical-js": SERVER, "js-content": SERVER, "noindex-js": SERVER
});

/** Whether matching robots.txt finished in time for a crawler: one it ran out of time for has
 *  {allowed: null, unchecked: true} (ROBOTS_MATCH_MS in lib/robots.js). A crawler without a verdict object wasn't
 *  asked about, so it has none to miss. */
const inTime = (v) => !v?.unchecked && v?.allowed !== null;

/** What this audit had, as FX_INPUTS names it. The sitemap is found through robots.txt. */
function inputsOf(tech, geo) {
  const rt = tech?.robotsTxt;
  const robots = rt?.pathAllowed != null;
  const bots = Array.isArray(geo?.aiAccess?.bots) ? geo.aiAccess.bots : [];
  const had = {
    robots,
    "verdicts-google": robots && inTime(rt.pathAllowed),
    "verdicts-bing": robots && inTime(rt.bingAllowed),
    "verdicts-ai": robots && bots.every(inTime),
    sitemap: robots && !!tech.sitemap && typeof tech.sitemap === "object" && !tech.sitemap.unchecked,
    server: serverSentThePage(tech)
  };
  return FX_INPUTS.filter((k) => had[k]);
}

/** What the line that says so calls each check that isn't compared, in its order. */
const NOT_COMPARED_LABEL = { links: "the link check", sizes: "image sizes", alternates: "hreflang alternates", home: "the home page check", release: "the release check",
  "missing-page": "the missing-page check" };

const COUNT_MAX = 99999;
// A version as the manifest gives it ("1.1.0"): anything else is stored as "" and never shown.
const VERSION = /^\d{1,5}(\.\d{1,5}){0,3}$/;

/** Why an audit can't be compared: its findings are another page's (an error page, a bot check, a redirect). */
const SKIP_WHY = {
  redirected: "this URL redirected to another page",
  challenge: "the server sent a bot check instead of the page",
  unchecked: "the server check didn't answer"
};

/**
 * "The link check, image sizes, … aren't compared.": every source in FINDING_INFO that isn't one of the three.
 * @returns {string}
 */
export function notComparedLine() {
  const present = new Set(Object.values(FINDING_INFO).map((e) => e.src));
  const names = Object.keys(NOT_COMPARED_LABEL).filter((src) => present.has(src)).map((src) => NOT_COMPARED_LABEL[src]);
  const list = new Intl.ListFormat("en-GB").format(names);
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} aren't compared.`;
}

/** Whether the server check says this audit is of the page itself. A 429 or 503 reached through a redirect gives
 *  its status: that redirect is part of the answer, not the page's (checkTurnedAway), as in the verdict. */
function skipOf(tech) {
  if (!tech?.status || !tech.raw) return { why: "unchecked" };
  if (tech.raw.challenge) return { why: "challenge" };
  if (tech.redirected && !checkTurnedAway(tech)) return { why: "redirected" };
  if (!(tech.status >= 200 && tech.status < 300)) return { why: "status", status: tech.status };
  return null;
}

/**
 * The line for an audit that can't be compared.
 * @param {{why: string, status?: number}} skip
 * @returns {string}
 */
export function skipLine(skip) {
  const why = skip?.why === "status" && Number.isInteger(skip.status) ? `the page answered HTTP ${skip.status} this time` : SKIP_WHY[skip?.why] || SKIP_WHY.unchecked;
  return `Not compared with your last audit: ${why}.`;
}

/**
 * What one audit records: its finding IDs and counts (the list and the findings left out while noindex),
 * from the checks that ran in it and are compared. No titles, examples or page text.
 * @param {Array & {leftOut?: Array}} findings - collectFindings' list, made without the checks that run on a click
 *   (withoutClickChecks)
 * @param {{at: number, ran: string[], cfg: string, nv: string, tech: Object|null, geo?: Object|null}} audit - ran: the
 *   sources that ran; cfg: the image rules ("100|0x0|ratio"), stored hashed; nv: Needle's version; geo: the AI
 *   checks, whose AI bots' robots.txt verdicts count too
 * @returns {{skip: {why: string, status?: number}} | {at: number, nv: string, cfg: string, ran: string[], ids: Object<string, number>}}
 *   ran: the sources that ran, then what the audit had besides (FX_INPUTS)
 */
export function runOf(findings, { at, ran = [], cfg = "", nv = "", tech = null, geo = null } = {}) {
  const skip = skipOf(tech);
  if (skip) return { skip };
  const sources = FX_SOURCES.filter((s) => Array.isArray(ran) && ran.includes(s));
  const ids = {};
  for (const f of [...(findings || []), ...(findings?.leftOut || [])]) {
    const id = f?.id;
    if (typeof id !== "string" || !Object.hasOwn(FINDING_INFO, id) || !sources.includes(FINDING_INFO[id].src)) continue;
    ids[id] = Math.min(COUNT_MAX, Math.max(1, Math.floor(countOf(f)) || 1));
  }
  const version = String(nv ?? "");
  return { at, nv: version.length <= 23 && VERSION.test(version) ? version : "", cfg: fingerprint(String(cfg ?? "")), ran: [...sources, ...inputsOf(tech, geo)], ids };
}

/**
 * A stored record as Needle can trust it, or null. Storage may hold anything (another version, a broken
 * write): only known IDs of the sources that ran, with whole counts 1..99999, renamed IDs read as their new ID.
 */
function cleanRecord(r, renames) {
  if (!r || typeof r !== "object" || Array.isArray(r) || !Number.isFinite(r.at) || !Array.isArray(r.ran)) return null;
  if (!r.ids || typeof r.ids !== "object" || Array.isArray(r.ids)) return null;
  const ran = FX_RAN.filter((s) => r.ran.includes(s));
  const ids = {};
  for (const [stored, n] of Object.entries(r.ids)) {
    const id = Object.hasOwn(renames, stored) ? renames[stored] : stored;
    if (typeof id !== "string" || !Object.hasOwn(FINDING_INFO, id) || !ran.includes(FINDING_INFO[id].src)) continue;
    if (!Number.isInteger(n) || n < 1 || n > COUNT_MAX) continue;
    ids[id] = Math.max(ids[id] || 0, n);
  }
  const nv = typeof r.nv === "string" && r.nv.length <= 23 && VERSION.test(r.nv) ? r.nv : "";
  return { at: r.at, nv, cfg: typeof r.cfg === "string" ? r.cfg.slice(0, 16) : "", ran, ids };
}

/** The record of this audit kept in an entry, cleaned, or null. */
const currentRecord = (fx, renames = FINDING_ID_RENAMES) => (fx && typeof fx === "object" && fx.v === FX_VERSION ? cleanRecord(fx.cur, renames) : null);

/** Fixed, new and still open between two clean records, each list in FINDING_INFO's order. */
function diffRecords(prev, cur) {
  const both = prev.ran.filter((s) => cur.ran.includes(s));
  const cfgChanged = prev.cfg !== cur.cfg;
  const out = { since: prev.at, updatedFrom: null, updatedTo: null, fixed: [], added: [], open: [], notCompared: [] };
  if (prev.nv && cur.nv && prev.nv !== cur.nv) Object.assign(out, { updatedFrom: prev.nv, updatedTo: cur.nv });
  for (const id of FINDING_IDS) {
    const before = Object.hasOwn(prev.ids, id) ? prev.ids[id] : 0;
    const after = Object.hasOwn(cur.ids, id) ? cur.ids[id] : 0;
    if (!before && !after) continue;
    const e = FINDING_INFO[id];
    const missed = Object.hasOwn(FX_NEEDS, id) ? FX_NEEDS[id].find((n) => !both.includes(n)) : undefined;
    // A check that ran in only one of the two audits, or what a finding needs had in only one: its findings are
    // neither fixed nor new, nor another count. Found in both with the same count, it is still open all the same.
    if (!both.includes(e.src)) out.notCompared.push({ id, name: e.name, why: e.src });
    else if (missed && before !== after) out.notCompared.push({ id, name: e.name, why: missed });
    else if (cfgChanged && e.cfg) out.notCompared.push({ id, name: e.name, why: "cfg" });
    else if (!after) out.fixed.push({ id, name: e.name, before, site: !!e.site });
    else if (!before) out.added.push({ id, name: e.name, after, site: !!e.site });
    else out.open.push({ id, name: e.name, before, after, site: !!e.site });
  }
  return out;
}

/**
 * What got fixed, what is new and what is still open between the two audits a record holds.
 * @param {*} fx - an entry's fx, as storage holds it
 * @param {{renames?: Object<string, string>}} [opts]
 * @returns {null | {since: number, updatedFrom: string|null, updatedTo: string|null, fixed: Array, added: Array, open: Array, notCompared: Array}}
 *   null without two records to compare
 */
export function compareRun(fx, { renames = FINDING_ID_RENAMES } = {}) {
  if (!fx || typeof fx !== "object" || fx.v !== FX_VERSION) return null;
  const prev = cleanRecord(fx.prev, renames);
  const cur = cleanRecord(fx.cur, renames);
  return prev && cur ? diffRecords(prev, cur) : null;
}

/** Whether two records hold the same IDs with the same counts. */
function sameIds(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
}

/**
 * Whether this URL has a findings record to compare the next audit with.
 * @param {Object} store
 * @param {string} url
 * @returns {boolean}
 */
export function hasFindingsRecord(store, url) {
  const entry = store?.[snapText(url)];
  return !!entry && entry.snap?.v === SNAPSHOT_VERSION && !!currentRecord(entry.fx);
}

/**
 * Record an audit's findings (X3) in its URL's entry, which recordSnapshot wrote for the same audit at `now`.
 * The snapshot is written as soon as the server answers, as before 1.1.0; the findings follow once the page
 * after JavaScript and the AI checks are in. One baseline for both: they move together, when the snapshot moved
 * since the findings were last recorded or the IDs or their counts differ (never because time passed), so
 * "Changed since your audit" and the tracker name the same time, and a cached replay or a reopen shows the same
 * comparison. When only the findings moved, the snapshot's values stay, so small steps below its noise
 * threshold still add up. When the snapshot moved in an audit whose findings weren't recorded (a popup closed
 * early, another tab in the side panel), its time becomes this audit's, so both name it from then on.
 * @param {Object} store - the snapshots store, with this audit's snapshot in it
 * @param {string} url - without #fragment
 * @param {Object|null} run - runOf; null or a skip records nothing
 * @param {number} now - the time recordSnapshot was given
 * @param {{lastAt?: number|null}} [opts] - recordSnapshot's lastAt: the audit before this one
 * @returns {{store: Object, tracker: Object|null, changed: boolean}} changed: the store must be written;
 *   tracker: compareRun's result (unchangedSince: when nothing moved since the last audit), {skip} for an
 *   audit that can't be compared, or null with nothing to compare with
 */
export function recordFindings(store, url, run, now, { lastAt = null } = {}) {
  const id = snapText(url);
  const entry = store?.[id];
  const none = { store, tracker: null, changed: false };
  // No entry of this version: the history was cleared meanwhile, or the snapshot couldn't be written.
  if (!entry || entry.snap?.v !== SNAPSHOT_VERSION || !run) return none;
  const old = currentRecord(entry.fx);
  if (run.skip) return { ...none, tracker: old ? { skip: run.skip } : null };
  const cur = { at: now, nv: run.nv, cfg: run.cfg, ran: run.ran, ids: run.ids };
  const write = (next) => ({ store: { ...store, [id]: next }, changed: true });
  if (!old) {
    // The first record: the snapshot's time becomes the findings' time, so both name it later.
    return { ...write({ ...entry, ts: now, fx: { v: FX_VERSION, cur, prev: null } }), tracker: null };
  }
  const snapMoved = entry.ts !== old.at;
  if (snapMoved || !sameIds(old.ids, cur.ids)) {
    const fx = { v: FX_VERSION, cur, prev: old };
    // A snapshot that moved in an audit whose findings weren't recorded is still the page now: it takes this
    // audit's time, so the next audit finds both at one time and keeps this comparison (final check ST-1).
    return { ...write(snapMoved ? { ...entry, ts: now, fx } : { ...entry, ts: now, prev: entry.snap, prevTs: entry.ts, fx }), tracker: diffRecords(old, cur) };
  }
  // Nothing moved: the comparison stays; with no audit before it, the same findings as that record.
  const shown = compareRun(entry.fx) || diffRecords(old, old);
  return { ...none, tracker: { ...shown, unchangedSince: Number.isFinite(lastAt) ? lastAt : old.at } };
}

/**
 * The tracker's lead, without its time: "Since your audit" when something was fixed, is new or has another
 * count; "No other change since your audit" when only findings that weren't compared moved; "Same findings as
 * your audit" when the same findings are still open. When neither audit found anything in the compared checks:
 * "Nothing to fix, as in your audit" only when Fix this first lists nothing, else "No change in the compared
 * checks since your audit", since a check that isn't compared (a saved link check, image sizes, the home page)
 * can still list a finding under the line (final check R1-1).
 * @param {Object} t - compareRun's result
 * @param {{listEmpty?: boolean}} [opts] - listEmpty: Fix this first lists nothing
 * @returns {string}
 */
export function trackerLead(t, { listEmpty = false } = {}) {
  if (trackerParts(t).moved) return "Since your audit";
  if (t.notCompared?.length) return "No other change since your audit";
  if (t.open.length) return "Same findings as your audit";
  return listEmpty ? "Nothing to fix, as in your audit" : "No change in the compared checks since your audit";
}

/**
 * The tracker's line: its lead and its parts, zero parts left out. "fixed" is good (✓), "new" warn (!),
 * "still open" plain. After a Refresh or "I've fixed it, check again" (recheck) that found nothing moved, the
 * line says so first: the stored comparison alone would read as the check's result.
 * @param {Object} t - compareRun's result, with unchangedSince from recordFindings
 * @param {{recheck?: boolean, listEmpty?: boolean}} [opts] - listEmpty: Fix this first lists nothing (trackerLead)
 * @returns {{lead: string, parts: Array<[string, string|null]>}}
 */
export function trackerSummary(t, { recheck = false, listEmpty = false } = {}) {
  const { moved, parts } = trackerParts(t);
  const lead = `${trackerLead(t, { listEmpty })} ${timeAgo(t.since)}`;
  if (!recheck || !Number.isFinite(t.unchangedSince)) return { lead, parts };
  const none = `No change since your audit ${timeAgo(t.unchangedSince)}`;
  return { lead: moved ? `${none}. ${lead}` : none, parts };
}

/**
 * The line's parts without its time, for the copies and the report, which give a date instead.
 * @param {Object} t - compareRun's result
 * @returns {{moved: boolean, parts: Array<[string, string|null]>}} moved: something was fixed, is new or has
 *   another count
 */
export function trackerParts(t) {
  const moved = !!(t.fixed.length || t.added.length || t.open.some((x) => x && x.before !== x.after));
  const parts = [];
  if (t.fixed.length) parts.push([`${t.fixed.length} fixed`, "good"]);
  if (t.added.length) parts.push([`${t.added.length} new`, "warn"]);
  if (t.open.length) parts.push([`${t.open.length} still open`, null]);
  return { moved, parts };
}

/**
 * The line as one sentence, as a screen reader hears it: "Since your audit 2 d ago: 1 fixed, 3 still open".
 * @param {Object} t - compareRun's result, or {skip}
 * @param {{recheck?: boolean, listEmpty?: boolean}} [opts] - as trackerSummary
 * @returns {string}
 */
export function trackerSentence(t, opts) {
  if (t?.skip) return skipLine(t.skip);
  const { lead, parts } = trackerSummary(t, opts);
  return parts.length ? `${lead}: ${parts.map(([text]) => text).join(", ")}` : lead;
}
