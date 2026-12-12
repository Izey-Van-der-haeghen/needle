// The release check: this tab's path on another host (staging and live), read from the HTML each server
// sends, without cookies and before JavaScript. It lists what live still says or names that belongs to
// staging (or to a local address), and the indexing fields that differ. The popup asks for both pages
// only when the user presses the button; lib/views/release.js draws the result.
//
// Also here: the staging-refs and local-refs findings for "Fix this first" (refFindings). local-refs runs
// on every audit, from what the page read found: a canonical, hreflang, og:url, structured data or
// robots.txt Sitemap line on an address no visitor or search engine can reach, or a refresh that sends
// visitors there. Links and images alone don't count: developer docs link to localhost on purpose, and
// images only load on the developer's own machine; the release check lists those.
//
// A refresh is read as the Server answer card reads it (step 8, with its parser): the one Chrome runs, of the
// valid Refresh header and the valid meta refreshes outside <noscript>, the soonest (lib/technical.js
// serverRefresh and pageRefresh, lib/crawler-view.js metaRefreshChromeRuns).
//
// Everything a page or a server sent is capped here (TEXT_MAX and the list caps), and escaped where it is
// drawn (lib/views/release.js, buildReleaseMd).
import { isLocalUrl } from "./url-safety.js";
import { localTarget } from "./fetch-router.js";
import { withoutTracking } from "./urls.js";
import { readRobots, robotsPathVerdict, rawSnapshot, serverRefresh, pageRefresh } from "./technical.js";
import { serverBase, metaRefreshChromeRuns } from "./crawler-view.js";
import { ROBOTS_MAX_BYTES, parseRobots } from "./robots.js";
import { canonicalFromLinkHeader, robotsBlocksIndexing } from "./popup-compute.js";
import { parseCompetitorHtml } from "./parse-competitor.js";
import { displayUrl, localDate, plural } from "./popup-helpers.js";

/** As the server check reads a page. */
const PAGE_MAX_BYTES = 3 * 1024 * 1024;
/** Characters kept of a page text or an address. */
const TEXT_MAX = 300;
const HOST_MAX = 100;
/** A robots.txt rule, as the findings quote one. */
const RULE_MAX = 200;
const HREFLANG_MAX = 50;
/** Hosts kept per kind of reference (links, files, structured data), each with its first address. */
const HOSTS_MAX = 100;
/**
 * robots.txt Sitemap lines read, at most: the release check's comparison (robotsSitemaps), On-page's local-refs
 * and the URL list's site finding (lib/url-list.js) share it, so a list row matches On-page (seam review 2,
 * findings-4).
 */
export const SITEMAP_LINES_MAX = 100;
/** Web addresses read from the JSON-LD, and values looked at, at most. */
const JSONLD_URLS_MAX = 500;
const JSONLD_VALUES_MAX = 20000;
const HTTP_FILES_MAX = 5;

/** At most n characters (code points), cut with "…". Only the first 2n UTF-16 units are looked at. */
const cut = (s, n = TEXT_MAX) => {
  const str = String(s ?? "");
  const c = [...str.slice(0, 2 * n)];
  return c.length > n || str.length > 2 * n ? `${c.slice(0, n - 1).join("")}…` : str;
};
const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** A web address made absolute against base, or null (empty, not http(s), or not an address). */
function webUrl(value, base) {
  const v = String(value ?? "").trim();
  if (!v) return null;
  try {
    const u = new URL(v, base);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch { return null; }
}
/** host[:port] in lower case, without a trailing dot: the key two addresses on one host share. */
function hostKey(url) {
  try {
    const u = new URL(url);
    return `${u.hostname.toLowerCase().replace(/\.$/, "")}${u.port ? `:${u.port}` : ""}`;
  } catch { return ""; }
}

/** The rows of the field comparison, in order. */
const RELEASE_ROWS = Object.freeze([
  ["status", "HTTP status"],
  ["finalUrl", "Ends on"],
  ["xRobotsTag", "X-Robots-Tag"],
  ["robots", "Robots meta"],
  ["robotsPath", "robots.txt: this page (Googlebot)"],
  ["robotsRoot", "robots.txt: home page (Googlebot)"],
  ["canonical", "Canonical"],
  ["title", "Title"],
  ["description", "Meta description"],
  ["h1", "H1"]
]);

const fail = (title, detail) => ({ error: { title, detail } });

/**
 * The host typed in the release form. Without a scheme it takes the tab's ("staging.example.com",
 * "localhost:3000" and "me:pw@host" have none). A path is dropped: the path comes from the tab. Local
 * hosts are refused for now: whether Chrome lets an extension page reach the local network (Local
 * Network Access) isn't checked yet.
 * @param {string} input
 * @param {string} tabUrl
 * @returns {{origin: string, host: string, droppedPath: string} | {error: {title: string, detail: string}}}
 */
export function parseOtherHost(input, tabUrl) {
  const raw = String(input ?? "").trim();
  if (!raw) return fail("Type the other host", "For example staging.example.com.");
  let tab = null;
  try { tab = new URL(tabUrl); } catch {}
  if (!tab || (tab.protocol !== "http:" && tab.protocol !== "https:")) return fail("Open a web page first", "The release check uses this tab's path.");
  // "x:" is a scheme unless a port ("localhost:3000") or a password ("me:pw@host") follows it.
  const m = raw.match(/^([a-z][a-z0-9+.-]*):([\s\S]*)$/i);
  const hasScheme = !!m && !/^\d+(?:[/?#]|$)/.test(m[2]) && !(/^[^/?#]*@/.test(m[2]) && !m[2].startsWith("//"));
  let u;
  try { u = new URL(hasScheme ? raw : `${tab.protocol}//${raw}`); } catch { return fail("That isn't a host Needle can read", raw); }
  if (u.protocol !== "http:" && u.protocol !== "https:") return fail("Only http and https sites can be compared", raw);
  if (!u.hostname) return fail("That isn't a host Needle can read", raw);
  if (u.username || u.password) return fail("Leave out the user name and password", "Needle never sends them. If staging asks for a login, see below after a run.");
  if (hostKey(u.href) === hostKey(tab.href)) return fail("That's this tab's host", "Type the other site, for example staging.example.com.");
  if (isLocalUrl(u.href)) return fail("Needle can't check a local host yet", "Needle doesn't yet request addresses on your own network, such as localhost or 192.168.1.20. Compare with a staging host on the public web instead.");
  const origin = `${u.protocol}//${u.hostname.replace(/\.$/, "")}${u.port ? `:${u.port}` : ""}`;
  const path = u.pathname === "/" ? "" : u.pathname;
  return { origin, host: new URL(origin).host, droppedPath: `${path}${u.search}${u.hash}` };
}

/** The tab's path and query on another origin, without tracking parameters and the fragment. */
export function sameHostPath(tabUrl, origin) {
  const u = new URL(withoutTracking(tabUrl));
  return `${origin}${u.pathname}${u.search}`;
}

/** The path and query both hosts are asked for, from an address: without tracking parameters, capped. */
export function tabPath(url) {
  const u = new URL(withoutTracking(url));
  return cut(`${u.pathname}${u.search}`);
}

/** Is an address on this origin's host? The same host name and port; the scheme doesn't matter. */
export const stagingTarget = (origin) => {
  const key = hostKey(origin);
  return (url) => !!webUrl(url) && hostKey(url) === key;
};

/**
 * @typedef {Object} ReleaseSide
 * @property {string} url - the address asked for
 * @property {number} status - 0: no answer
 * @property {string|null} error - why there was no answer
 * @property {string|null} refused - routedFetcher's reason when Needle didn't request or read it
 * @property {string|null} finalUrl - where the answer came from, after redirects
 * @property {boolean} challenge - a bot wall answered instead of the page
 * Each field below is null when it isn't known (an error page, a bot wall, no answer, not HTML):
 * @property {string|null} xRobotsTag
 * @property {string|null} robots - the robots metas, as the server check joins them
 * @property {string|null} canonical - <link rel=canonical> in <head>, else the Link header, absolute
 * @property {string|null} title
 * @property {string|null} description
 * @property {string|null} h1 - the H1s, joined with " | "
 * @property {string|null} ogUrl
 * @property {Array<{lang: string, href: string}>|null} hreflang - <head> links only, absolute
 * @property {{links: Object<string, string>, files: Object<string, string>, jsonLd: Object<string, string>}|null} refs
 *   per host, the first address of each kind: links (a, area), files (img, source, script, iframe,
 *   stylesheets) and web addresses in the JSON-LD
 * @property {string[]|null} httpFiles - files loaded over http on an https page, the first 5
 * @property {{url: string, from: "header"|"meta", delay: number}|null} refresh - where the page's refresh
 *   sends visitors (refreshOf): the one Chrome runs, of the valid Refresh header and the valid meta refreshes
 *   outside <noscript>; null without one, or when it goes to no web address
 * Known from robots.txt whatever the page answered:
 * @property {{allowed: boolean|null, rule: string|null}|null} robotsPath - Googlebot, this page
 * @property {{allowed: boolean|null, rule: string|null, wholeSite: boolean}|null} robotsRoot - Googlebot, "/";
 *   wholeSite when its rule blocks every path and no Allow rule in the file opens one
 * @property {string[]|null} robotsSitemaps
 */

/**
 * One host's side: the page and robots.txt, asked for in one batch, and nothing else.
 * @param {string} url
 * @param {import("./fetch-router.js").Fetcher} fetcher
 * @param {{Parser?: typeof DOMParser}} [opts] - the DOMParser (jsdom's in tests)
 * @returns {Promise<ReleaseSide>}
 */
export async function readReleaseSide(url, fetcher, { Parser } = {}) {
  const at = new URL(url);
  const robotsUrl = `${at.origin}/robots.txt`;
  let answers;
  try {
    answers = await fetcher([{ url, maxBytes: PAGE_MAX_BYTES }, { url: robotsUrl, maxBytes: ROBOTS_MAX_BYTES }]);
  } catch (e) {
    answers = [{ ok: false, status: 0, url, error: e?.message || "Could not connect" }, null];
  }
  const [page, robotsAnswer] = answers || [];
  const robotsTxt = robotsAnswer ? readRobots(robotsAnswer) : null;
  const verdict = (path) => {
    const v = robotsTxt && robotsPathVerdict(robotsTxt, path);
    return v ? { ...v, rule: v.rule == null ? null : cut(v.rule, RULE_MAX) } : null;
  };
  const robotsRoot = verdict("/");
  // "Disallow: /" (or "/*") blocks the whole site unless an Allow rule opens a part; any Allow rule in the
  // file counts, so the claim is never more than what is known.
  if (robotsRoot) robotsRoot.wholeSite = robotsRoot.allowed === false && /^Disallow: (?:\/\**|\*+)$/.test(robotsRoot.rule || "") && !parseRobots(robotsTxt.text || "").some((g) => g.allow.length);
  const status = page?.status || 0;
  /** @type {ReleaseSide} */
  const side = {
    url, status, error: status ? null : cut(page?.error || "Could not connect", 200), refused: page?.refused || null,
    finalUrl: status ? webUrl(page.url || url) || url : null, challenge: false,
    xRobotsTag: null, robots: null, canonical: null, title: null, description: null, h1: null, ogUrl: null,
    hreflang: null, refs: null, httpFiles: null, refresh: null,
    robotsPath: verdict(`${at.pathname}${at.search}`),
    robotsRoot,
    robotsSitemaps: robotsTxt?.ok ? robotsTxt.sitemaps.slice(0, SITEMAP_LINES_MAX).map((s) => cut(webUrl(s, robotsUrl) || s)) : robotsTxt?.status ? [] : null
  };
  const text = typeof page?.text === "string" ? page.text : "";
  const type = page?.headers?.["content-type"] || "";
  const html = /html/i.test(type) || (!type && /^\s*</.test(text));
  side.challenge = !!text && rawSnapshot(text.slice(0, 20000)).challenge;
  if (status < 200 || status >= 300 || !html || side.challenge) return side;

  const base = side.finalUrl;
  const parsed = parseCompetitorHtml(text, base, Parser);
  const header = canonicalFromLinkHeader(page.headers?.link || "");
  side.xRobotsTag = cut(page.headers?.["x-robots-tag"] || "");
  side.robots = cut(parsed.robots);
  side.canonical = cut(parsed.canonical || (header && webUrl(header, base)) || "");
  side.title = cut(squash(parsed.title));
  side.description = cut(squash(parsed.description));
  side.h1 = cut(parsed.h1s.join(" | "));
  const { metaRefresh, ...refs } = readReferences(text, base, Parser);
  Object.assign(side, refs);
  side.refresh = refreshOf(page.headers?.refresh, metaRefresh, base);
  return side;
}

/**
 * Where a page's refresh sends visitors, as the Server answer card reads it (lib/technical.js
 * serverRefresh): the one Chrome runs, the valid Refresh header or the page's meta refresh, whichever comes
 * sooner (the meta refresh at the same delay). Only a web address names a host; the address is cut.
 * @param {string|undefined} header - the Refresh header's value
 * @param {{delay: number, url: string}|null} meta - metaRefreshChromeRuns's
 * @param {string} pageUrl - the address the answer came from
 * @returns {{url: string, from: "header"|"meta", delay: number}|null}
 */
function refreshOf(header, meta, pageUrl) {
  const r = serverRefresh({ finalUrl: pageUrl, headers: { refresh: header }, raw: { view: { refresh: meta } } });
  const url = r && webUrl(r.url);
  return url ? { url: cut(url), from: r.from, delay: r.delay } : null;
}

/**
 * og:url, hreflang, every address the page names and the meta refresh Chrome runs, outside <noscript>,
 * read from a document of its own: parseCompetitorHtml removes the scripts before it is done. A parsed
 * document loads nothing (no image, script or frame), and it is never put into the popup.
 */
function readReferences(text, pageUrl, Parser) {
  const P = Parser || (typeof DOMParser !== "undefined" ? DOMParser : null);
  const doc = new P().parseFromString(text, "text/html");
  // A browser with JavaScript ignores <noscript>; DOMParser parses its content as elements.
  doc.querySelectorAll("noscript").forEach((n) => n.remove());
  // The refresh as the server view reads it (lib/crawler-view.js serverView), against its base.
  const metaRefresh = metaRefreshChromeRuns(doc.querySelectorAll("meta[http-equiv]"), pageUrl, serverBase(doc, pageUrl));
  // Relative addresses resolve against <base href> as the page's own do (the parsed document's own base
  // is the popup's address).
  const baseHref = doc.querySelector("base[href]")?.getAttribute("href");
  const base = (baseHref && webUrl(baseHref, pageUrl)) || pageUrl;
  const abs = (v) => webUrl(v, base);

  const og = doc.querySelector('meta[property="og:url" i]')?.getAttribute("content");
  const hreflang = [];
  for (const l of doc.head?.querySelectorAll('link[rel~="alternate" i][hreflang]') || []) {
    if (hreflang.length >= HREFLANG_MAX) break;
    const href = abs(l.getAttribute("href"));
    if (href) hreflang.push({ lang: cut(l.getAttribute("hreflang"), 40), href: cut(href) });
  }

  const byHost = () => new Map();
  const kinds = { links: byHost(), files: byHost(), jsonLd: byHost() };
  const note = (kind, url) => {
    const key = hostKey(url);
    if (key && !kinds[kind].has(key) && kinds[kind].size < HOSTS_MAX) kinds[kind].set(key, cut(url));
  };
  for (const a of doc.querySelectorAll("a[href], area[href]")) {
    const u = abs(a.getAttribute("href"));
    if (u) note("links", u);
  }
  const httpFiles = [];
  const https = /^https:/i.test(pageUrl);
  const FILES = 'img[src], source[src], script[src], iframe[src], link[rel~="stylesheet" i][href]';
  for (const el of doc.querySelectorAll(FILES)) {
    const u = abs(el.getAttribute(el.localName === "link" ? "href" : "src"));
    if (!u) continue;
    note("files", u);
    if (https && u.startsWith("http:") && httpFiles.length < HTTP_FILES_MAX) httpFiles.push(cut(u));
  }
  for (const u of jsonLdUrls(doc)) note("jsonLd", u);

  return {
    ogUrl: og == null ? "" : cut(abs(og) || og.trim()),
    hreflang,
    refs: Object.fromEntries(Object.entries(kinds).map(([k, m]) => [k, Object.fromEntries(m)])),
    httpFiles,
    metaRefresh
  };
}

/** How much of the JSON-LD is read: values looked at, and web addresses kept. Shared by all its blocks. */
const jsonLdBudget = () => ({ values: JSONLD_VALUES_MAX, urls: JSONLD_URLS_MAX });

/** The web addresses (http and https strings) in a document's JSON-LD. */
function jsonLdUrls(doc) {
  const budget = jsonLdBudget();
  const out = [];
  for (const s of doc.querySelectorAll('script[type="application/ld+json" i]')) {
    if (budget.values <= 0 || budget.urls <= 0) break;
    let data;
    try { data = JSON.parse(s.textContent || ""); } catch { continue; }
    out.push(...valueUrls(data, budget));
  }
  return out;
}

/**
 * Strings that are a web address (http:// or https:// and no space: a sentence that starts with one is
 * text) anywhere in a JSON value, in document order, walked without recursion (a hostile block can nest
 * thousands deep). Stops when the budget runs out.
 */
function valueUrls(value, budget) {
  const out = [];
  const stack = [value];
  while (stack.length && budget.values > 0 && budget.urls > 0) {
    budget.values--;
    const v = stack.pop();
    if (typeof v === "string") {
      const t = v.trim();
      if (/^https?:\/\/\S+$/i.test(t)) { out.push(t); budget.urls--; }
    } else if (Array.isArray(v)) for (let i = v.length - 1; i >= 0; i--) stack.push(v[i]);
    else if (v && typeof v === "object") for (const k of Object.keys(v).reverse()) stack.push(v[k]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// What live names: the leak list, and the places for Fix this first
// ---------------------------------------------------------------------------

/** A refresh's place, as the leak list and Fix this first name it. */
const refreshPlace = (r) => (r.from === "header" ? "Refresh header" : "meta refresh");

/**
 * Where on live a target's addresses appear, in the order of the leak list. Each place with its first
 * address; hreflang with every matching one (at most 50).
 * @returns {Array<{place: string, values: string[]}>}
 */
function placesOn(side, isTarget) {
  const out = [];
  const one = (place, value) => { if (value && isTarget(value)) out.push({ place, values: [value] }); };
  one("canonical", side.canonical);
  if (side.refresh) one(refreshPlace(side.refresh), side.refresh.url);
  const hreflang = (side.hreflang || []).map((h) => h.href).filter(isTarget);
  if (hreflang.length) out.push({ place: "hreflang", values: hreflang });
  one("robots.txt Sitemap line", (side.robotsSitemaps || []).find(isTarget));
  one("og:url", side.ogUrl);
  const first = (kind) => Object.values(side.refs?.[kind] || {}).find(isTarget);
  one("links", first("links"));
  one("images, scripts or styles", first("files"));
  one("structured data", first("jsonLd"));
  return out;
}

/** The leak for one place, for staging ("staging") or for a local address ("a local address (host)"). */
function placeLeak({ place, values }, where) {
  const n = values.length;
  const L = {
    "canonical": ["canonical", `Live's canonical points at ${where}`, "bad", "Make the canonical name the live address."],
    "meta refresh": ["refresh", `Live's meta refresh redirects to ${where}`, "bad", "Point the refresh at live, or remove it."],
    "Refresh header": ["refresh", `Live's Refresh header redirects to ${where}`, "bad", "Point the refresh at live, or remove it."],
    "hreflang": ["hreflang", `${n === 1 ? "1 hreflang link on live points" : `${plural(n, "hreflang link")} on live point`} at ${where}`, "bad", "Use live addresses in hreflang."],
    "robots.txt Sitemap line": ["sitemap-line", `Live's robots.txt lists a sitemap on ${where}`, "bad", "List live's own sitemap."],
    "og:url": ["og-url", `Live's og:url points at ${where}`, "warn", "Use the live address in og:url."],
    "links": ["links", `Links on live point at ${where}`, "warn", "Link to live addresses."],
    "images, scripts or styles": ["files", `Images, scripts or styles on live load from ${where}`, "warn", "Serve them from live or its CDN."],
    "structured data": ["json-ld", `Live's structured data names ${where}`, "warn", "Use live addresses in the JSON-LD."]
  }[place];
  return { id: L[0], title: L[1], kind: L[2], values: values.slice(0, 3), fix: L[3] };
}

/**
 * What live still says or names that belongs to staging, or to a local address, in the order of the
 * release check's list. Only a live side that answered has any.
 * @param {ReleaseSide} live
 * @param {{stagingOrigin: string}} opts
 * @returns {Array<{id: string, title: string, kind: "bad"|"warn", values: string[], fix: string}>}
 */
export function releaseLeaks(live, { stagingOrigin }) {
  if (!live?.status) return [];
  const out = [];
  const isStaging = stagingTarget(stagingOrigin);
  // Staging may itself be local (a development server in the tab): its addresses are named once, as staging.
  const isLocal = (u) => localTarget(live.url)(u) && !isStaging(u);
  // Live sent staging's page: what that page says and names is staging's own, so only the redirect and
  // live's robots.txt count.
  const redirected = redirectsTo(live, isStaging);
  // robotsBlocksIndexing at the start of time: noindex and none, not a passed unavailable_after date.
  if (!redirected && live.robots && robotsBlocksIndexing(live.robots, -Infinity)) out.push({ id: "noindex-meta", title: "Live says noindex in the robots meta tag", kind: "bad", values: [live.robots], fix: "Remove noindex from live; keep it on staging only." });
  if (!redirected && live.xRobotsTag && robotsBlocksIndexing(live.xRobotsTag, -Infinity)) out.push({ id: "noindex-header", title: "Live says noindex in the X-Robots-Tag header", kind: "bad", values: [live.xRobotsTag], fix: "Remove it at the server or CDN of live." });
  // "The whole site" only when nothing in the file opens a part of it (readReleaseSide), else what was checked.
  const whole = !!live.robotsRoot?.wholeSite;
  if (live.robotsRoot?.allowed === false) out.push({ id: "robots-root", title: `Live's robots.txt blocks the ${whole ? "whole site" : "home page"} for Googlebot`, kind: "bad", values: [live.robotsRoot.rule || ""], fix: whole ? "Remove the rule from live's robots.txt; it is common while a site is in development." : "Allow the home page in live's robots.txt." });
  else if (live.robotsPath?.allowed === false) out.push({ id: "robots-path", title: "Live's robots.txt blocks this page for Googlebot", kind: "bad", values: [live.robotsPath.rule || ""], fix: "Allow the path in live's robots.txt." });
  // A login, a refusal or "slow down" is said once, as the side's trouble (sideTrouble).
  if (live.status >= 400 && ![401, 403, 429].includes(live.status)) out.push({ id: "error", title: `Live answers HTTP ${live.status}`, kind: "bad", values: [], fix: "" });
  if (redirected) return [...out, { id: "redirect", title: "Live redirects to staging", kind: "bad", values: [cut(live.finalUrl)], fix: "Point the redirect at live." }];
  const staging = placesOn(live, isStaging);
  const local = placesOn(live, isLocal);
  for (const [place] of PLACE_ORDER) {
    const s = staging.find((p) => p.place === place);
    if (s) out.push(placeLeak(s, "staging"));
    const l = local.find((p) => p.place === place);
    if (l) out.push(placeLeak(l, `a local address (${cut(hostKey(l.values[0]), HOST_MAX)})`));
  }
  if (live.httpFiles?.length) out.push({ id: "http-files", title: "Files on live load over http", kind: "warn", values: live.httpFiles.slice(0, 1), fix: "Load them over https." });
  return out;
}
/** Did live's answer come from staging (a redirect)? Then the page read is staging's own. */
const redirectsTo = (live, isStaging) => !!live.finalUrl && isStaging(live.finalUrl);
const PLACE_ORDER = [["canonical"], ["meta refresh"], ["Refresh header"], ["hreflang"], ["robots.txt Sitemap line"], ["og:url"], ["links"], ["images, scripts or styles"], ["structured data"]];

// ---------------------------------------------------------------------------
// The fields, side by side
// ---------------------------------------------------------------------------

/** A robots.txt verdict as words, and as what is compared. */
const robotsWords = (v) => (v?.allowed === true ? "allowed" : v?.allowed === false ? `blocked by ${v.rule || "a rule"}` : null);

/**
 * The indexing fields of both sides, each with its state: same, differs, expected (on staging, a noindex,
 * a robots.txt block or a login that live doesn't have) or unknown (one side couldn't say; never a
 * difference). Addresses on staging's host are read as live's (on the origin live ends on, else the one
 * asked for: scheme, host and port) before they are compared. A field a page doesn't set is "not set".
 * @param {ReleaseSide} live
 * @param {ReleaseSide} staging
 * @param {{liveOrigin: string, stagingOrigin: string}} origins
 * @returns {Array<{key: string, label: string, live: string|null, staging: string|null, state: "same"|"differs"|"expected"|"unknown"}>}
 */
export function compareSides(live, staging, { liveOrigin, stagingOrigin }) {
  const onStaging = stagingTarget(stagingOrigin);
  const liveBase = live.finalUrl && stagingTarget(liveOrigin)(live.finalUrl) ? new URL(live.finalUrl).origin : new URL(liveOrigin).origin;
  const mapUrl = (v) => {
    const u = webUrl(v);
    if (!u) return squash(v);
    const m = new URL(u);
    return withoutTracking(onStaging(u) ? `${liveBase}${m.pathname}${m.search}${m.hash}` : m.href);
  };
  const noindex = (v) => !!v && robotsBlocksIndexing(v, -Infinity);
  const blocked = (v) => v?.allowed === false;
  const answered = (s) => s.status >= 200 && s.status < 300;
  // Not "none": as a robots rule, that means noindex, nofollow. Capped as shown (where a side ends on is
  // chosen by its server), compared in full.
  const shown = (v) => (v == null ? null : v === "" ? "not set" : cut(v));

  /** A row's values as shown, whether they are the same, and whether staging differs in the expected way. */
  const read = (key) => {
    if (key === "status") {
      return { a: live.status ? `HTTP ${live.status}` : null, b: staging.status ? `HTTP ${staging.status}` : null,
        same: live.status === staging.status, expected: answered(live) && (staging.status === 401 || staging.status === 403) };
    }
    if (key === "robotsPath" || key === "robotsRoot") {
      return { a: robotsWords(live[key]), b: robotsWords(staging[key]),
        same: live[key]?.allowed === staging[key]?.allowed, expected: blocked(staging[key]) && !blocked(live[key]) };
    }
    const rules = key === "robots" || key === "xRobotsTag";
    const norm = (v) => (key === "finalUrl" || key === "canonical" ? (v ? mapUrl(v) : "") : rules ? squash(v).toLowerCase() : squash(v));
    const [a, b] = [shown(live[key]), shown(staging[key])];
    return { a, b, same: a != null && b != null && norm(live[key]) === norm(staging[key]), expected: rules && noindex(staging[key]) && !noindex(live[key]) };
  };
  return RELEASE_ROWS.map(([key, label]) => {
    const { a, b, same, expected } = read(key);
    const state = a == null || b == null ? (expected ? "expected" : "unknown") : same ? "same" : expected ? "expected" : "differs";
    return { key, label, live: a, staging: b, state };
  });
}

// ---------------------------------------------------------------------------
// A side that didn't load, the verdict and the model
// ---------------------------------------------------------------------------

const LOGIN_PATH = /^\/(?:login|log-in|signin|sign-in|wp-login\.php|account\/login|user\/login|users\/sign_in|sso|auth)(?:[/?#.]|$)/i;

/**
 * Why a side has nothing to compare, in words, or null. A login, a refusal, a redirect to another host
 * or to a login page, no answer, a bot wall. Live redirecting to staging is a leak, not this.
 * @param {ReleaseSide} side
 * @param {{role: "Live"|"Staging", liveOrigin: string, stagingOrigin: string}} opts
 * @returns {string|null}
 */
export function sideTrouble(side, { role, liveOrigin, stagingOrigin }) {
  if (side.refused === "redirect") return `${role} redirected to an address on your own network, which Needle doesn't read`;
  if (!side.status) return `${role} didn't answer: ${side.error || "Could not connect"}`;
  if (side.status === 401) return `${role} asked for a login (HTTP 401)`;
  if (side.status === 403) return `${role} refused the check (HTTP 403)`;
  if (side.status === 429) return `${role} asked Needle to slow down (HTTP 429)`;
  const own = role === "Live" ? liveOrigin : stagingOrigin;
  const other = role === "Live" ? stagingOrigin : liveOrigin;
  if (side.finalUrl && !stagingTarget(own)(side.finalUrl)) {
    if (stagingTarget(other)(side.finalUrl)) return role === "Live" ? null : "Staging redirects to live: there is nothing separate to compare.";
    return `${role} redirected to ${cut(hostKey(side.finalUrl), HOST_MAX)}`;
  }
  if (side.finalUrl && side.finalUrl !== side.url) {
    try { if (LOGIN_PATH.test(new URL(side.finalUrl).pathname)) return `${role} redirected to a login page`; } catch {}
  }
  if (side.challenge) return `${role} answered with a bot check`;
  return null;
}

/**
 * The headline: problems on live first, then a side that didn't load, then the fields that differ.
 * @returns {{text: string, kind: "bad"|"neutral"|"warn"|"good"}}
 */
export function releaseVerdict({ leaks, rows, trouble }) {
  if (leaks.length) return { text: `${plural(leaks.length, "problem")} on live`, kind: "bad" };
  if (trouble.length) return { text: trouble[0], kind: "neutral" };
  const n = rows.filter((r) => r.state === "differs").length;
  if (n) return { text: n === 1 ? "1 SEO field differs" : `${n} SEO fields differ`, kind: "warn" };
  return { text: "The SEO fields match", kind: "good" };
}

/**
 * The whole result. The tab is live or staging (role); the other side is the other one.
 * @param {{tabSide: ReleaseSide, otherSide: ReleaseSide, role: "live"|"staging"}} input
 */
export function buildRelease({ tabSide, otherSide, role }) {
  const [live, staging] = role === "staging" ? [otherSide, tabSide] : [tabSide, otherSide];
  const liveOrigin = new URL(live.url).origin;
  const stagingOrigin = new URL(staging.url).origin;
  const origins = { liveOrigin, stagingOrigin };
  const trouble = [sideTrouble(live, { role: "Live", ...origins }), sideTrouble(staging, { role: "Staging", ...origins })].filter(Boolean);
  const leaks = releaseLeaks(live, { stagingOrigin });
  const rows = compareSides(live, staging, origins);
  const stagingHost = new URL(stagingOrigin).host;
  // Fix this first is about the page in this tab: only when it is live, and not when live's answer was
  // staging's page (the card lists that redirect).
  const forFindings = role === "staging" || redirectsTo(live, stagingTarget(stagingOrigin)) ? null : {
    stagingHost,
    refs: placesOn(live, stagingTarget(stagingOrigin)).map((p) => ({ place: p.place, value: p.values[0] }))
  };
  return {
    role, path: tabPath(live.url), liveUrl: live.url, stagingUrl: staging.url,
    liveHost: new URL(liveOrigin).host, stagingHost,
    leaks, rows, trouble,
    // The notice under a side that didn't load says this, except when staging is live itself.
    noCookies: trouble.some((t) => !t.startsWith("Staging redirects to live")),
    expected: rows.some((r) => r.state === "expected"),
    verdict: releaseVerdict({ leaks, rows, trouble }),
    forFindings
  };
}

// ---------------------------------------------------------------------------
// Copy as Markdown
// ---------------------------------------------------------------------------

/** Under a side that didn't load (lib/views/release.js shows it too). */
export const NO_COOKIES = "Needle sends no passwords or cookies in this check.";

/** One Markdown table cell or line of third-party text: no table break, no raw HTML, no link. */
const md = (v) => String(v ?? "").replace(/[\\[\]|`*_]/g, "\\$&").replace(/</g, "&lt;").replace(/\s*[\r\n]+\s*/g, " ");

/**
 * The result as Markdown, for a ticket or a chat.
 * @param {ReturnType<typeof buildRelease>} m
 * @param {{date?: Date}} [opts]
 * @returns {string}
 */
export function buildReleaseMd(m, { date = new Date() } = {}) {
  const STATE = { same: "same", differs: "differs", expected: "expected on staging", unknown: "not known" };
  const out = [
    `# Release check: ${md(m.path)}`,
    `Made with Needle · ${localDate(date)} · Live: ${md(m.liveHost)} · Staging: ${md(m.stagingHost)} · the HTML each server sends, before JavaScript`,
    "",
    `**${md(m.verdict.text)}**`
  ];
  if (m.trouble.length) out.push("", ...m.trouble.map((t) => `- ${md(t)}`), ...(m.noCookies ? ["", NO_COOKIES] : []));
  if (m.leaks.length) {
    out.push("", "## Problems on live", "");
    m.leaks.forEach((l, i) => out.push(`${i + 1}. ${md(l.title)}${l.values.length ? `: ${l.values.map((v) => md(displayUrl(v))).join(", ")}` : ""}${l.fix ? `. Fix: ${md(l.fix)}` : ""}`));
  }
  // As on screen: a side that didn't load has no fields to compare.
  if (!m.trouble.length) {
    out.push("", "## SEO fields", "", "| What | Live | Staging | Status |", "| --- | --- | --- | --- |");
    for (const r of m.rows) out.push(`| ${md(r.label)} | ${md(r.live ?? "not known")} | ${md(r.staging ?? "not known")} | ${STATE[r.state]} |`);
  }
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// Fix this first: staging-refs (from the release check) and local-refs (every audit)
// ---------------------------------------------------------------------------

/**
 * staging-refs, when the release check ran with this tab as live and found places that name staging;
 * local-refs, when a public page names a local address in its canonical, its refresh (the one the meta-refresh
 * finding reads: pageRefresh), hreflang, og:url, structured data or robots.txt Sitemap line. Either one that
 * names this page's own canonical takes the place of canonical-elsewhere: one cause, one finding
 * (foldsCanonical). Likewise local-refs takes the place of the sitemap finding when it names the robots.txt
 * Sitemap line and the sitemap check's failure is that local address (foldsSitemap): lib/technical.js
 * readSitemaps reports a sitemap on the web that fails first, so then it was the only failure.
 * @param {{onpage: Object, tech?: Object|null, release?: {stagingHost: string, refs: Array<{place: string, value: string}>}|null}} input
 * @returns {{findings: Object[], foldsCanonical: boolean, foldsSitemap: boolean}}
 */
export function refFindings({ onpage: d, tech = null, release = null }) {
  const findings = [];
  let foldsCanonical = false;
  let foldsSitemap = false;
  const pageUrl = d?.url || "";
  // The canonical that canonical-elsewhere reads: the page's own, else the Link header's.
  const canonical = webUrl(d?.canonical || canonicalFromLinkHeader(tech?.headers?.link || ""), pageUrl);
  const example = (place, value) => `${place}: ${cut(displayUrl(value))}`;

  const refs = (release?.refs || []).filter((r) => r?.place && r?.value);
  if (refs.length) {
    const host = cut(release.stagingHost, HOST_MAX);
    const places = [...new Set(refs.map((r) => r.place))];
    findings.push({ id: "staging-refs", severity: "high", area: "Indexing", title: `The live page points at staging (${host})`,
      why: `It names staging in: ${places.join(", ")}. Staging isn't the page you want found, and search engines may follow these.`,
      fix: "Replace staging addresses with live ones in the template or CMS settings.", examples: refs.map((r) => example(r.place, r.value)) });
    if (places.includes("canonical") && canonical && hostKey(canonical) === String(release.stagingHost).toLowerCase()) foldsCanonical = true;
  }

  if (pageUrl && webUrl(pageUrl) && !isLocalUrl(pageUrl)) {
    const local = [];
    const first = (place, values) => {
      const hit = values.map((v) => webUrl(v, pageUrl)).find((u) => u && isLocalUrl(u));
      if (hit) local.push({ place, value: hit });
    };
    first("canonical", canonical ? [canonical] : []);
    const refresh = pageRefresh(tech);
    if (refresh) first(refreshPlace(refresh), [refresh.url]);
    first("hreflang", (d.hreflang || []).slice(0, HREFLANG_MAX).map((h) => h?.href));
    first("og:url", d.og?.url ? [d.og.url] : []);
    const budget = jsonLdBudget();
    first("structured data", (d.schema || []).filter((s) => s?.type !== "Invalid JSON").flatMap((s) => valueUrls(s?.raw, budget)));
    const robotsUrl = webUrl("/robots.txt", pageUrl);
    first("robots.txt Sitemap line", (tech?.robotsTxt?.sitemaps || []).slice(0, SITEMAP_LINES_MAX).map((s) => webUrl(s, robotsUrl)));
    if (local.length) {
      findings.push({ id: "local-refs", severity: "high", area: "Indexing", title: `The page points at a local address (${cut(hostKey(local[0].value), HOST_MAX)})`,
        why: `It names an address on a local network, which no visitor or search engine can reach, in: ${local.map((l) => l.place).join(", ")}. This is usually left over from development.`,
        fix: "Replace local addresses with the live ones.", examples: local.map((l) => example(l.place, l.value)) });
      if (local[0].place === "canonical") foldsCanonical = true;
      // On a public page, a failed sitemap at a local address can only be a robots.txt line Needle didn't request.
      const sitemap = tech?.sitemap;
      if (local.some((l) => l.place === "robots.txt Sitemap line") && sitemap && !sitemap.ok && !sitemap.unchecked && isLocalUrl(String(sitemap.url || ""))) foldsSitemap = true;
    }
  }
  return { findings, foldsCanonical, foldsSitemap };
}
