// Many pages of one site (Compare's third mode, step 25 of 1.1.0, N5). A pasted list of up to 50 addresses
// on one host; each page's HTML as the server sends it, three requests at a time, read by serverOnpage
// (lib/parse-competitor.js) and judged by the existing rules that need nothing else: the server's answer,
// the HTML before JavaScript and the site's robots.txt. Pure logic: the fetchers, the parser and the text
// measure come in as deps, so the tests run it without a network or a browser. lib/views/url-list.js draws it
// and lib/compare-export.js exports it.
import { collectFindings, FINDING_INFO, SEVERITY_LABEL } from "./findings.js";
import { computeIndexability } from "./popup-compute.js";
import { readRobots, robotsPathVerdict, rawSnapshot, serverSentThePage, serverRefresh } from "./technical.js";
import { analyzeAIAccess, AI_BOTS, keepsOutOfAnswers } from "./geo.js";
import { isLocalUrl } from "./url-safety.js";
import { exactUrlKey, urlKey, withoutTracking } from "./urls.js";
import { displayUrl, fmtNum, isHtmlDocument } from "./popup-helpers.js";
import { SEV_KIND } from "./labels.js";
import { readableHost } from "./idn.js";
import { charCount } from "./snippet.js";
import { SITEMAP_LINES_MAX } from "./release.js";

/** At most this many pages in one run. */
export const LIST_MAX = 50;
/** Fewer words than this in the server HTML: probably built with JavaScript, so text rules don't judge it. */
export const LOW_TEXT_WORDS = 50;
/** robots.txt matching may take this long in all for one origin; then it stops for that origin's other pages. */
export const ROBOTS_BUDGET_MS = 2000;
/** Requests in flight at once, robots.txt included: the link check's PER_HOST (lib/link-checker.js). */
const IN_FLIGHT = 3;
/** Only this much of a paste is read, and a longer line is no web address. */
const INPUT_MAX = 200_000;
const LINE_MAX = 2000;
/** Refusals, timeouts or bot walls in a row that stop the run. */
const REFUSALS_TO_STOP = 3;
/** Statuses that refuse a request (the link check's BLOCKED, without 429 and 503, which stop at once). */
const REFUSED = new Set([401, 403, 999]);
/** Longest Retry-After, in seconds, that is passed on. */
const RETRY_AFTER_MAX = 3600;
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * The finding IDs the list runs, each on the server HTML, its headers and robots.txt alone. Every ID in
 * lib/findings.js is here or in URL_LIST_EXCLUDED (tests/url-list-1.1.0.test.js, test 20).
 */
export const URL_LIST_RULES = new Set([
  "http-error", "redirect", "noindex-meta", "noindex-header", "noindex-bing",
  "robots-blocked", "robots-blocked-bing", "robots-unreachable", "robots-unchecked", "robots-too-complex",
  "meta-refresh", "meta-refresh-reload",
  "canonical-elsewhere", "canonical-missing", "canonical-multiple", "canonical-body", "local-refs",
  "title-missing", "title-long", "title-short", "desc-missing", "desc-long", "desc-short", "desc-body",
  "h1-missing", "h1-multiple", "heading-skips", "viewport", "lang", "og-image",
  "schema-invalid", "schema-required", "schema-faq-dupes", "schema-placeholder", "hreflang-body", "hreflang",
  "no-https", "mixed-content",
  "nosnippet", "copilot-noarchive", "copilot-nocache", "copilot-grounding", "copilot-legacy",
  "ai-blocked", "ai-google-extended", "ai-cloudflare"
]);

/** The finding IDs the list leaves out, each with the reason. */
export const URL_LIST_EXCLUDED = Object.freeze({
  "img-broken": "Whether an image loads needs the page drawn in a tab.",
  "img-alt": "Images are read from the page drawn in a tab, where lazy and script-added images are present.",
  "img-lazy-top": "Which images are above the fold needs the page drawn at a screen size.",
  "img-heavy": "File sizes need each image requested, which the list doesn't do.",
  "img-blurry": "The size an image is shown at needs the page drawn.",
  "img-dims": "Whether CSS reserves an image's space needs the page drawn.",
  "img-rule": "Image sizes need the page drawn and each image loaded.",
  "img-lead": "The main image and its width need the page drawn.",
  "link-broken": "It requests the links on the page; the link check in On-page does that for one page, up to 2,000 links.",
  "link-empty": "Links are read from the page drawn in a tab, where script-added links are present.",
  "link-redirect": "It requests the links on the page; the link check in On-page does that for one page, up to 2,000 links.",
  "js-content": "It compares the server HTML with the page after JavaScript, which the list doesn't run.",
  "noindex-js": "It compares the server HTML with the page after JavaScript, which the list doesn't run.",
  "canonical-js": "It compares the server HTML with the page after JavaScript, which the list doesn't run.",
  "thin": "The main content needs the page drawn, and the server HTML of a JavaScript page has little text.",
  "eeat": "Trust signals are read from the page drawn in a tab and the pages it links to.",
  "schema-suggest": "Suggestions read what the drawn page shows.",
  "dates-conflict": "The dates a page shows are read from the page drawn in a tab, where hidden ones are left out.",
  "hreflang-alternates": "It requests every alternate of the page, which the hreflang check in On-page does.",
  "sitemap": "The sitemap is the site's, not a page's, and the list doesn't read it.",
  "not-verified": "A page that didn't answer says so in its status; it isn't a finding.",
  "h1-hidden": "Whether an H1 is hidden needs the page's stylesheets, which the server HTML check doesn't apply.",
  "staging-refs": "It needs a staging host next to a live one, which the release check in Compare does.",
  "favicon": "It reads the site's home page and its favicon, which Check the home page under the Google preview does.",
  "site-name": "It reads the site's home page, which Check the home page under the Google preview does.",
  "title-rewrite": "It comes from the Title in Google block, which also reads the earlier audits saved in this browser; the list shows Same title on several pages instead.",
  "a11y-field-label": "Whether a field has a label or is hidden needs the page drawn in a tab, with its styles and the elements scripts add.",
  "a11y-link-name": "A link's name can come from text that CSS adds (::before or ::after) or from a script, so it needs the page drawn in a tab.",
  "a11y-button-name": "A button's name can come from text that CSS adds (::before or ::after) or from a script, so it needs the page drawn in a tab.",
  "a11y-tabindex": "Only elements the keyboard can reach count, and whether one is hidden needs the page drawn in a tab with its styles.",
  "a11y-aria-ref": "Scripts often add the elements ARIA references name, so a missing ID needs the page drawn in a tab.",
  "img-alt-quality": "Like img-alt, it judges content images by their size on screen, which needs the page drawn in a tab.",
  "soft-404": "It asks the site for a made-up address, which Check how a missing page answers in Technical does once for the whole site.",
  "soft-404-redirect": "It asks the site for a made-up address, which Check how a missing page answers in Technical does once for the whole site.",
  "missing-page-error": "It asks the site for a made-up address, which Check how a missing page answers in Technical does once for the whole site."
});

/** Rules for a redirect or an error page: about the answer, not the document it sent. */
export const TECH_ONLY_RULES = new Set(["http-error", "redirect", "robots-blocked", "robots-blocked-bing", "robots-unreachable",
  "robots-unchecked", "robots-too-complex", "no-https"]);
/**
 * Rules for a page whose server sent a stub that moves on at once (a refresh at 0 s, a cookie bounce): the
 * answer's, as for a redirect, and the refresh's own (meta-refresh, and local-refs for a refresh to a local address).
 * With no HTTP redirect, the answer's headers and robots.txt's verdicts are this address's, which crawlers without
 * cookies get: the X-Robots-Tag rules and AI bot access too (read on an empty page, they come from these alone).
 * docs/url-list.md marks the ones a redirect doesn't run (tools/docs.mjs).
 */
export const STUB_RULES = new Set([...TECH_ONLY_RULES, "meta-refresh", "meta-refresh-reload", "local-refs",
  "noindex-header", "noindex-bing", "nosnippet", "copilot-noarchive", "copilot-nocache", "copilot-grounding", "copilot-legacy",
  "ai-blocked", "ai-google-extended"]);
/** Rules about the site's robots.txt: shown once per origin, under Site, never in a row. */
export const SITE_LEVEL_RULES = new Set(["robots-unreachable", "robots-unchecked", "robots-too-complex", "ai-cloudflare"]);
/** Rules that judge text a page built with JavaScript may add later: not judged on a page with little server text. */
export const NEEDS_RENDERED_TEXT = new Set(["title-missing", "title-long", "title-short", "desc-missing", "desc-long", "desc-short",
  "h1-missing", "h1-multiple", "heading-skips", "canonical-missing", "og-image"]);

/** Rows that count as checked: everything but the pages not reached and the answer that stopped the run. */
const NOT_COUNTED = new Set(["not-checked", "rate-limit", "busy"]);
/** Rows the rules ran on. */
const JUDGED = new Set(["ok", "redirect", "refresh", "error"]);
/** Pages that answered nothing usable, listed under "Across pages". */
const NOT_LOADED = new Set(["timeout", "failed", "refused", "bot-check"]);

/** Text cut to n code points, with an ellipsis when cut. */
function clip(s, n) {
  const t = String(s ?? "");
  const c = Array.from(t.slice(0, 2 * n));
  return c.length > n || t.length > 2 * n ? `${c.slice(0, n - 1).join("")}…` : t;
}

/**
 * The host a list is on, for comparing: lower case, without "www." and a final dot, with its port when it
 * isn't the scheme's own (another port is another site). "" when unreadable.
 */
export function listHostKey(url) {
  try {
    const u = new URL(url);
    return u.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "") + (u.port ? `:${u.port}` : "");
  } catch { return ""; }
}

/** s as an http(s) URL, resolved against base when given; null for anything else, or text no URL parser reads. */
const webUrl = (s, base) => {
  try {
    const u = base === undefined ? new URL(s) : new URL(s, base);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch { return null; }
};

/**
 * The pasted list: one line, one address. A full http(s) address or a path starting with "/" (resolved
 * against the list's first full address, else the tab). One host: www and the bare domain, http and https
 * are the same host; another host, a subdomain or another port is skipped. Local addresses only when the tab is local.
 * Duplicates by exact URL without the fragment and tracking parameters (?utm_source=…, ?gclid=…: one page, as Title
 * in Google counts it). One spelling is kept, as typed, in the place of the first: the one without tracking
 * parameters when it was typed (what Google indexes), else the first. At most LIST_MAX, in the list's order.
 * @param {string} text
 * @param {{tabUrl?: string, allowLocal?: boolean}} [opts]
 * @returns {{urls: string[], host: string, key: string, total: number,
 *   skipped: {notUrl: number, otherHost: number, local: number, duplicate: number, tracking: number, overCap: number, noBase: number}}}
 *   tracking: the duplicates that differ from the kept address only in tracking parameters (counted in duplicate too)
 */
export function parseUrlList(text, { tabUrl = "", allowLocal = false } = {}) {
  const lines = String(text ?? "").slice(0, INPUT_MAX).split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
  const skipped = { notUrl: 0, otherHost: 0, local: 0, duplicate: 0, tracking: 0, overCap: 0, noBase: 0 };
  const usable = (u) => u && (allowLocal || !isLocalUrl(u.href));
  const full = (l) => l.length <= LINE_MAX && /^https?:\/\//i.test(l) ? webUrl(l) : null;
  const first = lines.map(full).find(usable);
  const tab = webUrl(tabUrl);
  const base = first?.origin || (usable(tab) ? tab.origin : null);
  let host = "";
  // listHostKey of the first address kept: what every other address is compared with (and the cache key).
  let hostKey = "";
  // Each page kept (its address without tracking parameters), with its place in kept; and each duplicate's page and address.
  const pages = new Map();
  const dupes = [];
  const kept = [];
  for (const line of lines) {
    if (line.length > LINE_MAX) { skipped.notUrl++; continue; }
    const isPath = line.startsWith("/") && !line.startsWith("//");
    if (isPath && !base) { skipped.noBase++; continue; }
    // A backslash is a slash to the URL parser: "/\other.example/x" resolves to another host, skipped below.
    const u = isPath ? webUrl((() => { try { return new URL(line, base).href; } catch { return ""; } })()) : full(line);
    if (!u) { skipped.notUrl++; continue; }
    if (!allowLocal && isLocalUrl(u.href)) { skipped.local++; continue; }
    if (!host) { host = u.host; hostKey = listHostKey(u.href); } else if (listHostKey(u.href) !== hostKey) { skipped.otherHost++; continue; }
    u.hash = "";
    const key = exactUrlKey(u.href);
    const page = exactUrlKey(withoutTracking(u.href));
    if (pages.has(page)) {
      const at = pages.get(page);
      const keptKey = exactUrlKey(kept[at]);
      // The spelling without tracking parameters takes the place of a campaign spelling typed before it.
      if (key === page && keptKey !== page) { dupes.push([page, keptKey]); kept[at] = u.href; } else dupes.push([page, key]);
      continue;
    }
    pages.set(page, kept.length);
    kept.push(u.href);
  }
  skipped.duplicate = dupes.length;
  skipped.tracking = dupes.filter(([page, key]) => key !== exactUrlKey(kept[pages.get(page)])).length;
  skipped.overCap = Math.max(0, kept.length - LIST_MAX);
  return { urls: kept.slice(0, LIST_MAX), host, key: hostKey, total: kept.length, skipped };
}

const count = (n, one, many) => `${fmtNum(n)} ${n === 1 ? one : many}`;

/**
 * What the list will do, one sentence per line, each only when it applies (the note under the field).
 * @param {ReturnType<typeof parseUrlList>} p
 * @returns {string[]}
 */
export function listNote(p) {
  const s = p.skipped;
  const out = [];
  if (s.overCap) out.push(`Only the first ${LIST_MAX} of ${fmtNum(p.total)} addresses will be checked.`);
  else if (p.urls.length) out.push(`${count(p.urls.length, "address", "addresses")} will be checked.`);
  if (s.notUrl) out.push(s.notUrl === 1 ? "1 line isn't a web address and was skipped." : `${fmtNum(s.notUrl)} lines aren't web addresses and were skipped.`);
  if (s.noBase) out.push(`${count(s.noBase, "path was", "paths were")} skipped: add one full address so Needle knows the site.`);
  if (s.otherHost) out.push(`${count(s.otherHost, "address on another host was", "addresses on other hosts were")} skipped. One host at a time: ${readableHost(p.host)}.`);
  if (s.local) out.push(`${count(s.local, "address on your local network was", "addresses on your local network were")} skipped.`);
  if (s.duplicate) out.push(`${count(s.duplicate, "duplicate was", "duplicates were")} skipped.`);
  if (s.tracking) {
    const differ = s.tracking === 1 ? "differs from another address" : "differ from other addresses";
    const who = s.tracking === s.duplicate ? (s.tracking === 1 ? "It differs from another address" : "They differ from other addresses") : `${fmtNum(s.tracking)} of them ${differ}`;
    out.push(`${who} in the list only in tracking parameters, such as utm_source.`);
  }
  return out;
}

/**
 * Why the list can't run, or null when it can.
 * @param {string} text
 * @param {ReturnType<typeof parseUrlList>} p
 * @returns {{title: string, detail?: string}|null}
 */
export function listInputError(text, p) {
  if (!String(text ?? "").trim()) return { title: "Add at least one web address." };
  if (p.urls.length) return null;
  if (p.skipped.noBase) return { title: "Add one full address first.", detail: "Paths like /page need the site: put one full address, like https://example.com/page, in the list." };
  if (p.skipped.local) return { title: "None of these addresses can be checked.", detail: listNote(p).join(" ") };
  return { title: "None of these lines is a web address.", detail: "Use full addresses like https://example.com/page, or paths like /page." };
}

/** A row before its page answered. */
function emptyRow(url, state = "not-checked") {
  return {
    url, finalUrl: url, status: 0, redirected: false, state, indexability: null,
    title: "", titleChars: 0, description: "", descChars: 0, h1s: [], h1Count: 0, canonical: "", robots: "", xRobotsTag: "",
    hreflang: 0, schemaTypes: [], words: null, lowText: false, ai: null, findings: []
  };
}

/** What collectFindings reads of a page, empty: for an answer whose document isn't the page's. */
const emptyOnpage = (url) => ({ url, contentType: "text/html", title: "", description: "", canonical: "", robots: "", lang: "", viewport: "",
  og: {}, headings: [], hreflang: [], hreflangOutsideHead: 0, schema: [], microdataTypes: [], wordCount: 0, mainContentWordCount: null,
  mixedContent: [], links: { details: [] }, images: [] });

const defaultClock = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
const UNCHECKED = Object.freeze({ allowed: null, rule: null, unchecked: true });

/**
 * robots.txt's verdicts for one address: Googlebot, Bingbot and (withAi) the AI bots. Matching is skipped
 * for the origin after a verdict ran out of time, or once it took ROBOTS_BUDGET_MS in all; the verdicts are
 * then unknown, and the site gets robots-too-complex once.
 */
function robotsVerdicts(o, url, { withAi, clock }) {
  const rt = o.robotsTxt;
  const robotsTxt = { ...rt, sitemaps: [] };
  const cloudflareManaged = !!rt.ok && /BEGIN Cloudflare Managed/i.test(rt.text || "");
  if (o.skipRobots && rt.ok) {
    o.unchecked = true;
    const bots = withAi ? AI_BOTS.map((b) => ({ ...b, ...UNCHECKED })) : [];
    return { robotsTxt: { ...robotsTxt, pathAllowed: UNCHECKED, bingAllowed: UNCHECKED }, aiAccess: { bots, cloudflareManaged } };
  }
  let path = "/";
  try { const clean = new URL(withoutTracking(url)); path = clean.pathname + clean.search; } catch { /* the root */ }
  const t0 = clock();
  robotsTxt.pathAllowed = robotsPathVerdict(rt, path);
  robotsTxt.bingAllowed = robotsPathVerdict(rt, path, "bingbot", "msnbot");
  const aiAccess = withAi ? analyzeAIAccess(rt.ok ? rt : null, path) : { bots: [], cloudflareManaged };
  o.spent += clock() - t0;
  if (rt.ok && (robotsTxt.pathAllowed?.unchecked || robotsTxt.bingAllowed?.unchecked || aiAccess.bots.some((b) => b.unchecked))) {
    o.unchecked = true;
    o.skipRobots = true;
  }
  if (o.spent >= ROBOTS_BUDGET_MS) o.skipRobots = true;
  return { robotsTxt, aiAccess };
}

/** The AI answer bots robots.txt lets read the address, as the AI column keeps them. */
function aiColumn(g) {
  const answerBots = (g.aiAccess?.bots || []).filter(keepsOutOfAnswers);
  return {
    allowed: answerBots.filter((b) => b.allowed === true).length,
    total: answerBots.length,
    blocked: answerBots.filter((b) => b.allowed === false).map((b) => b.ua),
    unchecked: answerBots.some((b) => b.unchecked)
  };
}

/** A finding as a row keeps it: short texts, no page text beyond 300 characters. */
const slim = (f) => ({ id: f.id, severity: f.severity, title: clip(f.title, 300), fix: clip(f.fix, 300) });

/**
 * One page of the list as a row: its state, what it is, and its findings within URL_LIST_RULES. A page that
 * moves on at once (state "refresh") keeps where it goes, refresh {url, self, from}, and its answer's own
 * X-Robots-Tag and AI bot access; nothing of the stub's HTML.
 * @param {string} url - the address as listed
 * @param {Object} page - fetchPageText's FetchResult (lib/fetch-helper.js), with its state
 * @param {{origin: {robotsTxt: Object, skipRobots: boolean, spent: number, unchecked?: boolean},
 *          parse: (html: string, url: string) => Object, measure?: {titlePx?: Function, descPx?: Function},
 *          at?: Date, geo?: Object, clock?: () => number}} ctx
 * @returns {Object} the row
 */
export function rowFor(url, page, { origin, parse, measure = {}, at = new Date(), geo = null, clock = defaultClock }) {
  const status = page?.status || 0;
  const finalUrl = clip(page?.url || url, LINE_MAX);
  // Redirects are followed (fetchPageText), so status is the answer of the page it ended on, never the
  // redirect's own code, which fetch doesn't show: the row keeps that it redirected, for its Status and the CSV.
  const noHash = (u) => String(u || "").split("#")[0];
  const redirected = !!page?.redirected && noHash(page.url) !== noHash(url);
  const row = (state, more = {}) => ({ ...emptyRow(url, state), finalUrl, status, redirected, ...more });
  const state = page?.state;
  if (state === "aborted") return emptyRow(url);
  // What a device on the local network answered isn't kept, as in the link check: only where the redirect went.
  if (state === "local-redirect") return row(state, { status: 0 });
  if (state === "other-site" || state === "timeout") return row(state);
  if (!status) return row("failed");
  if (status === 429) return row("rate-limit");
  if (status === 503) return row("busy");
  if (REFUSED.has(status)) return row("refused");
  const text = page.text || "";
  if (status < 400 && rawSnapshot(text.slice(0, 20000)).challenge) return row("bot-check");
  const error = status >= 300;
  const type = page.headers?.["content-type"] || "";
  // As On-page: only text/html and XHTML are pages. A feed, a sitemap or an SVG is another kind of file.
  if (!error && !redirected && !isHtmlDocument(type)) return row("not-html");

  const answered = !error && !redirected;
  let onpage = null;
  if (answered) {
    try { onpage = parse(text, page.url || url); } catch { return row("failed"); }
  }
  // The server's answer as On-page's server check keeps it, for the rules that read it: the meta refresh
  // (pageRefresh in lib/technical.js, with the Refresh header). A bot wall is a row of its own above.
  const tech = { status, finalUrl: page.url || url, redirected, fetchError: null, headers: page.headers || {}, robotsTxt: null, sitemap: null,
    raw: onpage ? { challenge: false, view: { refresh: onpage.refresh || null } } : null };
  // A refresh at 0 s (to another address, or back to this one: a cookie bounce) makes the HTML a stub, not the
  // page (serverSentThePage, M1). On-page never judges a stub's content: the tab shows the page the browser
  // moved on to, or the one sent with cookies. So the row is judged as a redirect's, with the refresh's own
  // rules (seam review 1, F1); a refresh after a delay, or one that only scrolls, leaves a page to judge.
  const isPage = answered && serverSentThePage(tech);
  const { robotsTxt, aiAccess } = robotsVerdicts(origin, url, { withAi: answered && !geo, clock });
  tech.robotsTxt = robotsTxt;
  const g = geo || { aiAccess };
  if (!isPage) {
    const rules = answered ? STUB_RULES : TECH_ONLY_RULES;
    const found = collectFindings({ onpage: emptyOnpage(page.url || url), tech, geo: g, now: at })
      .filter((f) => rules.has(f.id) && !SITE_LEVEL_RULES.has(f.id));
    const { level, verdict } = computeIndexability(null, tech);
    const moved = answered ? serverRefresh(tech) : null;
    // A stub that reloads itself (a cookie bounce): the page behind it comes with cookies, which the list never
    // sends. Its answer sets the verdict when it says Not indexable or Blocked; else the cell says Not checked.
    return row(error ? "error" : redirected ? "redirect" : "refresh", {
      indexability: moved?.self && verdict === "Indexable" ? null : { level, verdict }, findings: found.map(slim),
      ...(moved && { refresh: { url: clip(moved.url, LINE_MAX), self: moved.self, from: moved.from },
        xRobotsTag: clip(page.headers?.["x-robots-tag"], 500), ai: aiColumn(g) })
    });
  }

  const words = onpage.wordCount ?? 0;
  const lowText = words < LOW_TEXT_WORDS;
  const title = clip(onpage.title, 300);
  const description = clip(onpage.description, 500);
  const found = collectFindings({
    onpage, tech, geo: g, now: at,
    titlePx: measure.titlePx?.(title) || 0,
    descPx: measure.descPx?.(description) || 0
  }).filter((f) => URL_LIST_RULES.has(f.id) && !SITE_LEVEL_RULES.has(f.id) && !(lowText && NEEDS_RENDERED_TEXT.has(f.id)));
  const h1s = (onpage.headings || []).filter((h) => h.level === 1 && !h.hidden);
  const { level, verdict } = computeIndexability(onpage, tech);
  return row("ok", {
    indexability: { level, verdict },
    title, titleChars: charCount(onpage.title), description, descChars: charCount(onpage.description),
    h1s: h1s.slice(0, 3).map((h) => clip(h.text, 200)), h1Count: h1s.length,
    canonical: clip(onpage.canonical, LINE_MAX), robots: clip(onpage.robots, 500), xRobotsTag: clip(page.headers?.["x-robots-tag"], 500),
    hreflang: (onpage.hreflang || []).length,
    schemaTypes: [...new Set((onpage.schema || []).map((s) => clip(s.type, 100)))].slice(0, 20),
    words, lowText, ai: aiColumn(g),
    findings: found.map(slim)
  });
}

/** Requests in flight at most n at once, first come first served. */
function slots(n) {
  let free = n;
  const queue = [];
  return async (fn) => {
    if (free > 0) free--;
    else await new Promise((resolve) => queue.push(resolve));
    try { return await fn(); } finally {
      const next = queue.shift();
      if (next) next();
      else free++;
    }
  };
}

/** Whole seconds up to an hour from a Retry-After header; a date or anything else gives null. */
function retryAfterSeconds(v) {
  const s = String(v ?? "").trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= RETRY_AFTER_MAX ? n : null;
}

/** The findings of an origin's robots.txt, once for the site. */
function siteFindings(origin, o, at) {
  const rt = o.robotsTxt;
  const pageUrl = `${origin}/`;
  const tech = { status: 200, finalUrl: pageUrl, redirected: false, headers: {}, sitemap: null, raw: null,
    robotsTxt: { ...rt, sitemaps: [], pathAllowed: rt.ok ? { allowed: true, rule: null } : robotsPathVerdict(rt, "/"), bingAllowed: null } };
  const geo = { aiAccess: { bots: [], cloudflareManaged: !!rt.ok && /BEGIN Cloudflare Managed/i.test(rt.text || "") } };
  const out = collectFindings({ onpage: { ...emptyOnpage(pageUrl), canonical: pageUrl }, tech, geo, now: at })
    .filter((f) => SITE_LEVEL_RULES.has(f.id))
    .map((f) => ({ origin, ...slim(f) }));
  if (o.unchecked) {
    out.push({ origin, id: "robots-too-complex", severity: "low", title: "robots.txt is too complex to check fully",
      fix: "Matching its rules took longer than Needle allows, so for some pages it doesn't say whether Googlebot, Bingbot or AI bots may read them. Fewer wildcard (*) rules make the file quicker to check." });
  }
  if (!isLocalUrl(pageUrl)) {
    // A Sitemap line no URL parser reads ("Sitemap: http://", an unfilled template) is skipped, as release.js does.
    // As many lines as On-page's local-refs reads, so the list and On-page agree.
    const local = (rt.sitemaps || []).slice(0, SITEMAP_LINES_MAX).map((s) => webUrl(s, `${origin}/robots.txt`)).find((u) => u && isLocalUrl(u.href));
    if (local) {
      out.push({ origin, id: "local-refs", severity: "high", title: clip(`robots.txt names a local address as its sitemap (${local.host})`, 300),
        fix: "Replace the Sitemap line with the live sitemap's address: no search engine can reach an address on a local network." });
    }
  }
  return out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/**
 * Check the pages of a list: robots.txt once per origin, then each page, at most `inFlight` requests at
 * once in the list's order. A 429 or 503 stops the run at once and aborts what is in flight; so do three
 * refusals (401, 403, 999), timeouts or bot walls in a row. Nothing is retried.
 * @param {string[]} urls - parseUrlList's
 * @param {{fetchPage: (url: string, signal: AbortSignal) => Promise<Object>,
 *          fetchRobots: (origin: string, signal: AbortSignal) => Promise<Object>,
 *          parse: (html: string, url: string) => Object, measure?: Object, at?: Date,
 *          pause?: () => Promise<void>, signal?: AbortSignal, onProgress?: (done: number, total: number) => void,
 *          inFlight?: number, clock?: () => number}} deps
 * @returns {Promise<{rows: Object[], siteFindings: Object[], stopped: Object|null, checkedAt: number}>}
 */
export async function checkUrlList(urls, deps) {
  const { fetchPage, fetchRobots, parse, measure = {}, at = new Date(), signal = null, onProgress = null,
    inFlight = IN_FLIGHT, clock = defaultClock, pause = () => new Promise((resolve) => setTimeout(resolve, 0)) } = deps;
  const ctrl = new AbortController();
  if (signal?.aborted) ctrl.abort();
  else signal?.addEventListener("abort", () => ctrl.abort(), { once: true });
  let stopped = null;
  const halted = () => !!stopped || ctrl.signal.aborted;
  const stop = (why) => { if (!stopped) { stopped = why; ctrl.abort(); } };
  const rows = urls.map((u) => emptyRow(u));
  const run = slots(inFlight);
  const origins = new Map();
  // The refusals in a row so far, each with its status (0: a timeout or a bot wall).
  let refusals = [];
  let done = 0;

  const robotsOf = (origin) => {
    if (!origins.has(origin)) {
      origins.set(origin, run(async () => {
        if (halted()) return null;
        const r = await fetchRobots(origin, ctrl.signal);
        return !r || r.state === "aborted" ? null : { robotsTxt: readRobots(r), skipRobots: false, spent: 0, unchecked: false };
      }));
    }
    return origins.get(origin);
  };

  const judge = (row, page) => {
    if (row.state === "rate-limit" || row.state === "busy") {
      const wait = retryAfterSeconds(page?.headers?.["retry-after"]);
      stop({ reason: row.state, status: row.status, ...(wait && { retryAfter: wait }) });
    } else if (row.state === "refused" || row.state === "timeout" || row.state === "bot-check") {
      refusals.push(row.state === "refused" ? row.status : 0);
      // The notice names a status only when all three refusals had it.
      if (refusals.length >= REFUSALS_TO_STOP) stop({ reason: "refused", ...(refusals[0] && refusals.every((s) => s === refusals[0]) && { status: refusals[0] }) });
    } else if (row.status) refusals = [];
  };

  await Promise.all(urls.map(async (url, i) => {
    let origin;
    try { origin = new URL(url).origin; } catch { return; }
    const o = await robotsOf(origin);
    if (!o || halted()) return;
    const counted = await run(async () => {
      if (halted()) return false;
      let page;
      try { page = await fetchPage(url, ctrl.signal); } catch (e) { page = { ok: false, status: 0, url, error: e?.message || "Could not connect", state: "failed" }; }
      // Stopped while this page was on its way: it stays "not checked", as the pages not reached.
      if (halted()) return false;
      let row;
      // A page no rule expected (a parser or rule error) is that page's failure, not the run's.
      try { row = rowFor(url, page, { origin: o, parse, measure, at, clock }); } catch { row = { ...emptyRow(url, "failed"), status: page.status || 0 }; }
      if (row.state === "not-checked") return false;
      judge(row, page);
      rows[i] = row;
      onProgress?.(++done, urls.length);
      return true;
    });
    if (counted) await pause();
  }));

  const site = [];
  for (const [origin, p] of origins) {
    const o = await p;
    // A site-level error never costs the rows: that origin's site findings are left out instead.
    try { if (o) site.push(...siteFindings(origin, o, at)); } catch { /* left out */ }
  }
  return {
    rows,
    siteFindings: site,
    stopped: stopped || (ctrl.signal.aborted ? { reason: "user" } : null),
    checkedAt: new Date(at).getTime()
  };
}

/** How many pages of a result were checked (the stop notice's count). */
function pagesChecked(rows) {
  return rows.filter((r) => !NOT_COUNTED.has(r.state)).length;
}

/** Text for comparing titles and descriptions: NFC, single spaces, lower case. */
const sameText = (s) => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase().normalize("NFC");

/**
 * What the pages share or lack: the same title or description on several pages (only pages that answer 200
 * with HTML, have server text, aren't kept out of search and are their own canonical), the pages with little
 * server text, and those that didn't load.
 * @param {Object[]} rows
 * @returns {{dupTitles: Array<{text: string, urls: string[]}>, dupDescs: Array<{text: string, urls: string[]}>,
 *            lowText: string[], notLoaded: Array<{url: string, state: string}>}}
 */
export function crossPageIssues(rows) {
  // A campaign spelling (?utm_…) whose canonical is the address without it is its own, as in Title in Google.
  const own = (r) => !r.canonical || urlKey(withoutTracking(r.canonical)) === urlKey(withoutTracking(r.finalUrl || r.url));
  const eligible = rows.filter((r) => r.state === "ok" && r.status === 200 && !r.lowText && r.indexability?.level !== "bad" && own(r));
  const groups = (field) => {
    const by = new Map();
    for (const r of eligible) {
      const key = sameText(r[field]);
      if (!key) continue;
      if (!by.has(key)) by.set(key, { text: clip(String(r[field]).replace(/\s+/g, " ").trim(), 120), urls: [] });
      by.get(key).urls.push(r.url);
    }
    return [...by.values()].filter((g) => g.urls.length > 1);
  };
  return {
    dupTitles: groups("title"),
    dupDescs: groups("description"),
    lowText: rows.filter((r) => r.lowText).map((r) => r.url),
    notLoaded: rows.filter((r) => NOT_LOADED.has(r.state)).map((r) => ({ url: r.url, state: r.state }))
  };
}

/** A row's place in the duplicate groups: how many pages share its title and its description (0: none). */
function sharedCounts(row, cross) {
  const n = (groups) => groups.find((g) => g.urls.includes(row.url))?.urls.length || 0;
  return { title: n(cross.dupTitles), desc: n(cross.dupDescs) };
}

/** A row's problems: its findings, and the duplicate groups it is in (title medium, description low). */
function rowProblems(row, cross) {
  const shared = sharedCounts(row, cross);
  return [...row.findings.map((f) => f.severity), ...(shared.title ? ["medium"] : []), ...(shared.desc ? ["low"] : [])];
}

const pagesWord = (n) => (n === 1 ? "page" : "pages");
const has = (n, one, many) => (n === 1 ? one : many);

/**
 * The verdict line: what these checks found, never that the pages are fine.
 * @param {{rows: Object[]}} result
 * @param {ReturnType<typeof crossPageIssues>} [cross]
 * @returns {{kind: "good"|"warn"|"bad"|"info", text: string, note?: string}}
 */
export function listVerdict(result, cross = crossPageIssues(result.rows)) {
  const rows = result.rows;
  const checked = rows.filter((r) => !NOT_COUNTED.has(r.state));
  const judged = checked.filter((r) => JUDGED.has(r.state));
  if (!checked.length) return { kind: "info", text: "No page was checked" };
  if (!judged.length) {
    if (checked.every((r) => !r.status)) return { kind: "bad", text: "None of the pages answered", note: "Check your connection, or open one of them to see what happens." };
    return { kind: "warn", text: "None of these pages could be read", note: "The status of each page says why. Open one to see what happens." };
  }
  const n = judged.length;
  const unread = checked.length - n;
  const unreadNote = unread ? `${fmtNum(unread)} ${has(unread, "page wasn't", "pages weren't")} read, so these checks didn't run on ${has(unread, "it: see its", "them: see their")} status.` : "";
  const note = unreadNote ? { note: unreadNote } : {};
  const worst = judged.map((r) => rowProblems(r, cross));
  const k = worst.filter((sev) => sev.some((s) => s === "critical" || s === "high")).length;
  // At least half of the pages with little server text (review M4): probably built with JavaScript.
  const html = judged.filter((r) => r.state === "ok");
  const low = html.filter((r) => r.lowText).length;
  const mostLow = html.length && low * 2 >= html.length;
  const share = low * 2 > html.length ? "Most" : "Half";
  const lowWhy = "They are probably built with JavaScript, which Google runs later. Open a page for its full audit.";
  if (k) {
    // A problem the server HTML shows stays a ✗; the note still says the text rules couldn't judge most pages.
    const lowNote = mostLow ? `${share} of these pages have little text in the server HTML: title, description, headings, canonical and og:image weren't judged on them. ${lowWhy}` : "";
    const notes = [unreadNote, lowNote].filter(Boolean).join(" ");
    return { kind: "bad", text: `${fmtNum(k)} of ${fmtNum(n)} ${pagesWord(n)} ${has(k, "has", "have")} a critical or high problem`, ...(notes && { note: notes }) };
  }
  if (mostLow) {
    return { kind: "warn", text: `${share} of these pages have little text in the server HTML, so this check can't judge them`,
      note: [lowWhy, unreadNote].filter(Boolean).join(" ") };
  }
  const m = worst.filter((sev) => sev.length).length;
  if (m) return { kind: "warn", text: `No critical or high problems; ${fmtNum(m)} of ${fmtNum(n)} ${pagesWord(n)} ${has(m, "has", "have")} smaller ones`, ...note };
  return { kind: "good", text: `No problems found by these checks on ${n === 1 ? "this page" : `these ${fmtNum(n)} pages`}`, ...note };
}

/**
 * The problems across pages, one line per kind: its name, severity, the pages it is on, and for the
 * duplicates the groups. Sorted by severity, then pages, then name. Site findings apart.
 * @param {{rows: Object[], siteFindings: Object[]}} result
 * @param {ReturnType<typeof crossPageIssues>} [cross]
 */
export function listSummary(result, cross = crossPageIssues(result.rows)) {
  const by = new Map();
  for (const r of result.rows) {
    if (!JUDGED.has(r.state)) continue;
    for (const f of r.findings) {
      if (!by.has(f.id)) by.set(f.id, { id: f.id, severity: f.severity, label: FINDING_INFO[f.id]?.name || f.title, count: 0, urls: [] });
      const line = by.get(f.id);
      // One finding ID can differ in severity per page (hreflang): the line takes the worst.
      if (SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[line.severity]) line.severity = f.severity;
      if (!line.urls.includes(r.url)) { line.urls.push(r.url); line.count++; }
    }
  }
  const lines = [...by.values()];
  if (cross.dupTitles.length) lines.push({ id: "dup-title", severity: "medium", label: "Same title on several pages", count: cross.dupTitles.length, groups: cross.dupTitles });
  if (cross.dupDescs.length) lines.push({ id: "dup-desc", severity: "low", label: "Same description on several pages", count: cross.dupDescs.length, groups: cross.dupDescs });
  lines.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.count - a.count || a.label.localeCompare(b.label, "en"));
  return { lines, site: result.siteFindings || [] };
}

/**
 * Why a run stopped, with the pages checked, or "" when it ran to the end.
 * @param {{rows: Object[], stopped: Object|null}} result
 * @param {string} host
 */
export function stopNotice(result, host) {
  const s = result.stopped;
  if (!s) return "";
  const total = result.rows.length;
  const counted = `${fmtNum(pagesChecked(result.rows))} of ${fmtNum(total)} ${total === 1 ? "page was" : "pages were"} checked.`;
  const name = readableHost(host);
  if (s.reason === "rate-limit") {
    const wait = s.retryAfter ? ` The site asks to wait ${count(s.retryAfter, "second", "seconds")}.` : "";
    return `Stopped: ${name} asked Needle to slow down (HTTP ${s.status}). ${counted} Try again later.${wait}`;
  }
  if (s.reason === "busy") return `Stopped: ${name} answered ${s.status} (busy or down). ${counted} Try again later.`;
  if (s.reason === "refused") {
    return s.status
      ? `Stopped: ${name} refused 3 requests in a row (HTTP ${s.status}). The site may block automated requests. ${counted}`
      : `Stopped: ${name} didn't let Needle in 3 times in a row (no answer in time, or a bot check). The site may block automated requests. ${counted}`;
  }
  return `Stopped. ${counted}`;
}

/** The address a redirect ends on, short: its path on the same origin, else host and path. Raw text, for display. */
function endsOn(finalUrl, url) {
  const raw = String(finalUrl || "");
  try {
    // A refresh can go to an address with no host (mailto:, tel:, about:, data:): shown whole.
    if (new URL(raw).origin === "null") return clip(displayUrl(raw), 120);
    const rest = raw.slice(raw.indexOf("//") + 2);
    const slash = rest.indexOf("/");
    const path = slash >= 0 ? rest.slice(slash) : "/";
    return clip(displayUrl(new URL(raw).origin === new URL(url).origin ? path : rest), 120);
  } catch { return clip(raw, 120); }
}

const LEVEL_KIND = { good: "good", warn: "warn", bad: "bad" };

/** The Status words of a page that moves on at once: where its refresh goes, and how. */
function refreshStatus(row) {
  const how = row.refresh?.from === "header" ? "Refresh header" : "meta refresh";
  return row.refresh?.self ? `Reloads at once (${how})` : `Redirects at once to ${endsOn(row.refresh?.url, row.url)} (${how})`;
}

/**
 * The words and kinds of a row's cells, for the matrix and the exports: status, indexable, title,
 * description, H1 and problems. Each is [text, kind]; info is "nothing to judge".
 * @param {Object} row
 * @param {ReturnType<typeof crossPageIssues>} cross
 */
export function rowCells(row, cross) {
  const ids = new Set(row.findings.map((f) => f.id));
  const notChecked = ["Not checked", "info"];
  const status = {
    ok: [`OK (${row.status})`, "good"],
    // The code is the answer of the page it ends on: a followed redirect's own code isn't known (rowFor).
    redirect: [`Redirects to ${endsOn(row.finalUrl, row.url)}, which answers ${row.status}`, "warn"],
    refresh: [refreshStatus(row), "warn"],
    "other-site": [`Redirects to another site (${(() => { try { return readableHost(new URL(row.finalUrl).hostname); } catch { return "?"; } })()})`, "warn"],
    error: row.redirected ? [`Redirects to ${endsOn(row.finalUrl, row.url)}, which answers ${row.status}`, "bad"]
      : [`${row.status >= 500 ? "Server error" : "Error"} (${row.status})`, "bad"],
    timeout: ["Timed out", "bad"],
    refused: [`Refused (${row.status})`, "bad"],
    "rate-limit": [`Asked to slow down (${row.status})`, "warn"],
    busy: [`Busy (${row.status})`, "warn"],
    "bot-check": ["Bot check", "warn"],
    "not-html": ["Not HTML", "warn"],
    "local-redirect": ["Redirects to a local address", "bad"],
    failed: ["No answer", "bad"],
    "not-checked": notChecked
  }[row.state] || notChecked;
  const indexable = row.indexability ? [row.indexability.verdict, LEVEL_KIND[row.indexability.level] || "info"] : notChecked;
  if (row.state !== "ok") {
    const severities = row.findings.map((f) => f.severity);
    return { status, indexable, title: notChecked, description: notChecked, h1: notChecked, problems: problemsCell(severities, JUDGED.has(row.state)) };
  }
  const shared = sharedCounts(row, cross);
  const notJudged = ["Not judged", "info"];
  // A noindex page leaves out what only matters in search results (lib/findings.js SEARCH_ONLY: the title's
  // length and every description rule), as On-page does: those cells aren't judged, never "OK".
  const noindex = ["Not judged (noindex)", "info"];
  const isNoindex = ids.has("noindex-meta") || ids.has("noindex-header");
  const title = row.lowText ? notJudged
    : ids.has("title-missing") ? ["Missing", "bad"]
      : isNoindex ? noindex
        : shared.title ? [`Same on ${shared.title} pages`, "warn"]
          : ids.has("title-long") ? ["Too long", "warn"]
            : ids.has("title-short") ? ["Too short", "warn"] : ["OK", "good"];
  const description = ids.has("desc-body") ? ["Outside <head>", "bad"]
    : row.lowText ? notJudged
      : isNoindex ? noindex
        : ids.has("desc-missing") ? ["Missing", "warn"]
          : shared.desc ? [`Same on ${shared.desc} pages`, "warn"]
            : ids.has("desc-long") ? ["Too long", "warn"]
              : ids.has("desc-short") ? ["Too short", "warn"] : ["OK", "good"];
  // An H1 hidden by [hidden] or an inline style: no rule here judges it (h1-hidden needs the stylesheets).
  const h1 = row.lowText ? notJudged
    : ids.has("h1-missing") ? ["Missing", "bad"]
      : row.h1Count > 1 ? [`${row.h1Count} H1s`, "warn"]
        : row.h1Count === 1 ? ["One", "good"] : ["Hidden", "info"];
  return { status, indexable, title, description, h1, problems: problemsCell(rowProblems(row, cross), true) };
}

function problemsCell(severities, judged) {
  if (!judged) return ["Not checked", "info"];
  if (!severities.length) return ["No problems", "good"];
  const worst = [...severities].sort((a, b) => SEVERITY_ORDER[a] - SEVERITY_ORDER[b])[0];
  return [`${fmtNum(severities.length)} · ${SEVERITY_LABEL[worst]}`, SEV_KIND[worst]];
}

/** The worst severity of a row's problems, as a word, or "". */
export function worstSeverity(row, cross) {
  const sev = rowProblems(row, cross).sort((a, b) => SEVERITY_ORDER[a] - SEVERITY_ORDER[b])[0];
  return sev ? SEVERITY_LABEL[sev] : "";
}

/** The number of problems of a row: findings and duplicate groups; null for a row the rules didn't run on. */
export function problemCount(row, cross) {
  return JUDGED.has(row.state) ? rowProblems(row, cross).length : null;
}
