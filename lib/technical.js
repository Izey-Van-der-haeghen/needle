import { isAllowedByRobots, robotsSitemaps, ROBOTS_MAX_BYTES } from "./robots.js";
import { HTML_SNIPPET_BYTES } from "./constants.js";
import { withoutTracking } from "./urls.js";
import { countWords } from "./words.js";
import { sitemapKind, sitemapEntries, decodeEntities } from "./sitemap-check.js";
import { routedFetcher, localTarget } from "./fetch-router.js";
import { escapeHidden } from "./popup-helpers.js";


const INTERESTING_HEADERS = [
  "content-type",
  "content-encoding",
  "server",
  "x-robots-tag",
  "cache-control",
  "strict-transport-security",
  "content-security-policy",
  "x-frame-options",
  "x-content-type-options",
  "referrer-policy",
  "link",
  // The Refresh header: Chrome runs it or a meta refresh, whichever comes sooner (serverRefresh).
  "refresh"
];

const PAGE_MAX_BYTES = 3 * 1024 * 1024;
const SITEMAP_MAX_BYTES = 5 * 1024 * 1024;

/**
 * @typedef {import("./page-fetch.js").FetchRequest} FetchRequest
 * @typedef {import("./page-fetch.js").FetchResult} FetchResult
 * @typedef {(requests: FetchRequest[]) => Promise<FetchResult[]>} Fetcher
 */

/**
 * @typedef {Object} TechnicalReport
 * @property {number} status - HTTP status of the page (0 = could not fetch)
 * @property {string} finalUrl - URL after following redirects
 * @property {boolean} redirected - the audited URL itself redirects
 * @property {string|null} fetchError
 * @property {Record<string, string>} headers - subset of interesting headers
 * @property {{ok: boolean, status?: number, error?: string, text?: string, truncated?: true, sitemaps: string[],
 *            pathAllowed: {allowed: boolean|null, rule: string|null, unchecked?: true}|null,
 *            bingAllowed: {allowed: boolean|null, rule: string|null, unchecked?: true}|null}} robotsTxt
 *   pathAllowed (Googlebot) is null when robots.txt answered 5xx/429 or could not be fetched:
 *   Google then pauses crawling instead of treating the site as allowed. Its allowed is null
 *   (unchecked: true) when the file's rules were too many to check for this URL in time (see
 *   ROBOTS_MATCH_MS in lib/robots.js): no verdict. bingAllowed is Bingbot's verdict, read the same way.
 *   Bingbot follows an msnbot group when no group names it.
 * @property {SitemapReport} sitemap
 * @property {{htmlLen: number, htmlSnippet: string, wordCount: number, headings: number,
 *            links: number, schema: number, robots: string, canonical: string, truncated?: true,
 *            view?: import("./crawler-view.js").ServerView|null}|null} raw - the HTML as served, before JavaScript.
 *   truncated: the page was longer than Needle reads (PAGE_MAX_BYTES). view: the HTML as a crawler without
 *   JavaScript reads it; the popup adds it (lib/crawler-view.js serverView), as it needs a DOMParser.
 * @property {string} [html] - the whole HTML as served, only with keepHtml: the popup reads it once and
 *   drops it before the result is saved
 */

/**
 * @typedef {Object} SitemapReport
 * @property {boolean} ok
 * @property {number} [status]
 * @property {string} [url]
 * @property {string} [line] - a robots.txt Sitemap line that isn't a full address, as written (cut at 200
 *   characters): page text, so always escaped; url is then the address it names on this site, if any
 * @property {number} [urlCount]
 * @property {boolean} [isIndex]
 * @property {"xml"|"rss"|"atom"|"text"} [format]
 * @property {boolean} [truncated]
 * @property {true} [compressed] - it arrived compressed (gzip) and was unpacked
 * @property {string} [host] - where it is, when not on the page's origin: its host name, or its whole
 *   origin when only the scheme or port differ
 * @property {true} [needsAccess] - on another site, which only access to websites lets Needle read; on a sitemap
 *   that failed, another one robots.txt names is on such a site (accessHost)
 * @property {string} [accessHost] - with needsAccess on a sitemap that failed: the host of the one access would read
 * @property {string} [reason]
 * @property {boolean} [unchecked] - the sitemap exists but can't be read from here (on another site without
 *   access, compressed in a way Needle couldn't unpack, or not a web address); that is no sign of a problem.
 *   A local-network sitemap named by a public site isn't requested, and is no valid sitemap: search engines
 *   can't reach it either.
 */

/**
 * Technical audit of one URL: status, headers, robots.txt, sitemap and the raw
 * (server-sent) HTML. All requests go through `fetcher`, which in the extension
 * runs them inside the audited tab (see lib/page-fetch.js).
 * @param {string} url
 * @param {Fetcher} fetcher
 * @param {{crossFetcher?: Fetcher|null, keepHtml?: boolean}} [opts] - crossFetcher reads sitemaps on another site
 *   (the extension page's fetcher, lib/fetch-router.js); give it only when the user granted access to
 *   websites. keepHtml: also return the whole server HTML (html), for the popup's crawler view
 * @returns {Promise<TechnicalReport>}
 */
export async function analyzeTechnical(url, fetcher, { crossFetcher = null, keepHtml = false } = {}) {
  const u = new URL(url);
  u.hash = "";
  const pageUrl = u.href;
  const origin = u.origin;

  const [main, robotsRes] = await fetcher([
    { url: pageUrl, maxBytes: PAGE_MAX_BYTES },
    { url: `${origin}/robots.txt`, maxBytes: ROBOTS_MAX_BYTES }
  ]);

  const robotsTxt = readRobots(robotsRes);
  // A campaign link (?utm_…) is the same page: judge the page's own path, as Google crawls it.
  const clean = new URL(withoutTracking(pageUrl));
  robotsTxt.pathAllowed = robotsPathVerdict(robotsTxt, clean.pathname + clean.search);
  robotsTxt.bingAllowed = robotsPathVerdict(robotsTxt, clean.pathname + clean.search, "bingbot", "msnbot");

  const sitemap = await readSitemaps(pageUrl, robotsTxt, fetcher, { crossFetcher });

  const headers = {};
  for (const name of INTERESTING_HEADERS) {
    const v = main?.headers?.[name];
    if (v) headers[name] = v;
  }

  return {
    status: main?.status || 0,
    finalUrl: main?.url || pageUrl,
    redirected: !!main?.redirected && (main?.url || pageUrl) !== pageUrl,
    fetchError: main?.status ? null : (main?.error || "Could not fetch the page"),
    headers,
    robotsTxt,
    sitemap,
    raw: main?.status ? { ...rawSnapshot(main.text || "", main.url || pageUrl), ...(main.truncated ? { truncated: true } : {}) } : null,
    ...(keepHtml && main?.status ? { html: main.text || "" } : {})
  };
}

/**
 * Did the server answer this address itself, with a page? A 2xx, no redirect, and no bot wall sent
 * instead of the page (Needle fetches without cookies). Its noindex and canonical are then the page's.
 * @param {TechnicalReport|null} tech
 * @returns {boolean}
 */
export function serverAnsweredThisUrl(tech) {
  return !!tech?.raw && !tech.raw.challenge && tech.status >= 200 && tech.status < 300 && !tech.redirected;
}

/**
 * The refresh Chrome runs, of the valid ones a page asks for, given in the order Chrome schedules them: the
 * Refresh header when the document is created, then each <meta http-equiv="refresh"> as the parser reaches
 * it. Chromium's scheduler keeps a refresh already scheduled only when it is strictly sooner
 * (third_party/blink/renderer/core/loader/http_refresh_scheduler.cc, HttpRefreshScheduler::Schedule:
 * "if (refresh_ && refresh_->delay < delay) return;"), so the soonest runs, and at the same delay the later
 * one. The HTML standard says the first one counts; Chrome doesn't do that, and Needle follows Chrome. A
 * null is a refresh that sets nothing: an invalid value, or one to a javascript: address.
 * @template {{delay: number}} T
 * @param {Iterable<T|null>} refreshes
 * @returns {T|null}
 */
export function refreshChromeRuns(refreshes) {
  let runs = null;
  for (const r of refreshes) if (r && !(runs && runs.delay < r.delay)) runs = r;
  return runs;
}

/**
 * The refresh the server's answer asks for, as Chrome runs it (refreshChromeRuns): the valid Refresh header
 * or the server HTML's meta refresh (raw.view, read by the popup: the one Chrome runs of the page's tags),
 * whichever comes sooner, the meta refresh at the same delay. self: it goes to this page; scroll: only to a
 * #fragment of it (onlyScrolls), so nothing reloads.
 * @param {TechnicalReport|null} tech
 * @returns {{delay: number, url: string, self: boolean, scroll?: true, from: "header"|"meta"}|null}
 */
export function serverRefresh(tech) {
  const page = tech?.finalUrl || "";
  const parsed = tech?.headers?.refresh ? parseRefresh(tech.headers.refresh, page) : null;
  // A header is a page string too: its address is kept as the server view keeps a meta refresh's.
  const header = parsed && { delay: parsed.delay, url: codePoints(parsed.url, REFRESH_URL_MAX), self: samePage(parsed.url, page),
    ...(onlyScrolls(parsed.url, page) ? { scroll: true } : {}), from: "header" };
  const view = tech?.raw?.view?.refresh;
  const meta = view && { delay: view.delay, url: view.url, self: !!view.self, ...(view.scroll ? { scroll: true } : {}), from: "meta" };
  return refreshChromeRuns([header, meta]);
}

/**
 * The refresh of the page the server sent for this address (serverAnsweredThisUrl): null when it sent
 * another page, a bot wall, a redirect or an error, whose refresh isn't this page's (the review's m10).
 * @param {TechnicalReport|null} tech
 * @returns {ReturnType<typeof serverRefresh>}
 */
export function pageRefresh(tech) {
  return serverAnsweredThisUrl(tech) ? serverRefresh(tech) : null;
}

/**
 * Did the server send this page? It answered this address (serverAnsweredThisUrl), and the page doesn't
 * move on at once: a refresh at 0 s sends visitors, and crawlers, to another address or back to this one
 * (a cookie bounce), so the HTML is a stub, not the page (the crawler-view review's M1). A refresh that
 * only scrolls to a #fragment of it doesn't move on.
 * @param {TechnicalReport|null} tech
 * @returns {boolean}
 */
export function serverSentThePage(tech) {
  const refresh = serverRefresh(tech);
  return serverAnsweredThisUrl(tech) && (refresh?.delay !== 0 || !!refresh.scroll);
}

/** Two addresses of one page: the same without #fragment and tracking parameters. */
export function samePage(a, b) {
  return withoutTracking(a) === withoutTracking(b);
}

/**
 * Does a refresh to url only scroll the page at page? It does when url is page's own address with a
 * #fragment (an empty one too): the HTML standard's navigate then does a fragment navigation, and returns
 * before anything loads. Any other difference, a tracking parameter included, loads the address.
 * @param {string} url - the refresh's whole address
 * @param {string} page - the address of the page that refreshes
 * @returns {boolean}
 */
export function onlyScrolls(url, page) {
  if (!String(url).includes("#")) return false;
  try {
    const to = new URL(url);
    const from = new URL(page);
    to.hash = "";
    from.hash = "";
    return to.href === from.href;
  } catch {
    return false;
  }
}

const ASCII_SPACE = /[\t\n\f\r ]/;
/** A refresh's address is kept to this many characters (code points): it is a page string. */
export const REFRESH_URL_MAX = 2000;
/** At most n characters (code points) of s, slicing first so a huge string is never split whole. */
const codePoints = (s, n) => Array.from(String(s ?? "").slice(0, 2 * n)).slice(0, n).join("");
/**
 * WCAG 2.2's failure techniques F40 (a timed redirect) and F41 (a timed reload) test a delay of 1 to 72,000
 * seconds (20 hours); a longer one is shown, not judged.
 */
export const REFRESH_TIMED_MAX = 72000;
/** Delays longer than this are written as "more than" it. */
const REFRESH_DELAY_WRITTEN_MAX = 1e9;

/**
 * A refresh value as the HTML standard's "shared declarative refresh steps" read it (the content of
 * <meta http-equiv="refresh">, or a Refresh header): a delay in whole seconds, then an optional address
 * after ";" or "," and an optional "url=", in quotes or not. "url" without "=" is part of the address.
 * @param {string} content
 * @param {string} docUrl - the document's address: where a refresh without an address goes
 * @param {string} [base] - what a relative address is resolved against (the document's base URL)
 * @returns {{delay: number, url: string}|null} null when the steps stop: no refresh happens
 */
export function parseRefresh(content, docUrl, base = docUrl) {
  const input = String(content ?? "");
  let at = 0;
  const skipSpace = () => { while (at < input.length && ASCII_SPACE.test(input[at])) at++; };
  skipSpace();
  const digits = /^[0-9]*/.exec(input.slice(at))[0];
  if (!digits && input[at] !== ".") return null;
  // A delay too long for a number is the largest whole number Needle counts (parseInt gives Infinity).
  const delay = digits ? Math.min(Number.parseInt(digits, 10), Number.MAX_SAFE_INTEGER) : 0;
  at += digits.length;
  at += /^[0-9.]*/.exec(input.slice(at))[0].length;
  let url = docUrl;
  if (at < input.length) {
    if (!(input[at] === ";" || input[at] === "," || ASCII_SPACE.test(input[at]))) return null;
    skipSpace();
    if (input[at] === ";" || input[at] === ",") at++;
    skipSpace();
  }
  if (at < input.length) {
    let address = input.slice(at);
    // "url", then spaces, "=" and spaces go, then an optional quote. A rest that doesn't start with "u"
    // goes straight to the quote (the steps' "skip quotes"); one that starts with "u" but isn't "url="
    // stays as it is.
    const m = /^[uU][rR][lL][\t\n\f\r ]*=[\t\n\f\r ]*/.exec(address);
    if (m || !/^[uU]/.test(address)) {
      if (m) address = address.slice(m[0].length);
      const quote = address[0] === "'" || address[0] === '"' ? address[0] : "";
      if (quote) {
        address = address.slice(1);
        const end = address.indexOf(quote);
        if (end >= 0) address = address.slice(0, end);
      }
    }
    let parsed;
    try { parsed = new URL(address, base); } catch { return null; }
    // "If urlRecord's scheme is "javascript", then return": no refresh happens.
    if (parsed.protocol === "javascript:") return null;
    url = parsed.href;
  }
  return { delay, url };
}

/**
 * A refresh's delay in words: "5 s" (short, for a row) or "5 seconds" (long, for a sentence).
 * @param {number} delay
 * @param {boolean} [long]
 * @returns {string}
 */
export function refreshDelayWords(delay, long = false) {
  const n = Math.min(delay, REFRESH_DELAY_WRITTEN_MAX);
  const unit = long ? (n === 1 ? "second" : "seconds") : "s";
  return `${delay > REFRESH_DELAY_WRITTEN_MAX ? "more than " : ""}${n.toLocaleString("en")} ${unit}`;
}

/**
 * @typedef {Object} RefreshRow - a row of the Server answer card, and of the report's server answer
 * @property {string} label - "Refresh header" or "Meta refresh"
 * @property {[string, "bad"|"warn"|"info"]} [tag] - the status words and their kind, drawn with tag()
 * @property {string} [text] - plain words after the tag (or alone)
 * @property {boolean} [muted] - text only, muted: nothing the page does
 * @property {string} [url] - the address it goes to, after text; cut at REFRESH_URL_MAX
 * @property {string} [hint] - a line under the value
 */

/** A refresh's tag, and its address when it goes elsewhere or to a #fragment of this page. */
function refreshValue({ delay, url, self, scroll }) {
  if (scroll) return { tag: [delay === 0 ? "scrolls at once" : `scrolls after ${refreshDelayWords(delay)}`, "info"], text: "to", url };
  if (self) return { tag: [delay === 0 ? "reloads at once" : `reloads every ${refreshDelayWords(delay)}`, delay <= REFRESH_TIMED_MAX ? "warn" : "info"] };
  return { tag: [delay === 0 ? "redirects at once" : `redirects after ${refreshDelayWords(delay)}`, delay === 0 ? "bad" : "warn"], text: "to", url };
}

/**
 * The Server answer's refresh rows (crawler-view.md 3.1, its review's m8 and m10): a Refresh header row
 * when the server sent one, first, as Chrome schedules it before any meta refresh; then the Meta refresh
 * row, from the server view. When both are valid, the one Chrome doesn't run (serverRefresh) is muted, with
 * the reason. Only for the page the server sent for this address: another page's refresh isn't this page's.
 * @param {TechnicalReport|null} tech
 * @returns {RefreshRow[]} none without a server answer
 */
export function refreshRows(tech) {
  const META = "Meta refresh";
  const HEADER = "Refresh header";
  if (!tech?.status) return [];
  if (tech.raw?.challenge || tech.redirected || tech.status < 200 || tech.status >= 300) {
    return [{ label: META, text: "not checked: the server didn't send this page", muted: true }];
  }
  const rows = [];
  const found = serverRefresh(tech);
  const fromHeader = found?.from === "header";
  if (tech.headers?.refresh) {
    const header = parseRefresh(tech.headers.refresh, tech.finalUrl || "");
    rows.push(fromHeader ? { label: HEADER, ...refreshValue(found) }
      : !header ? { label: HEADER, text: "not valid: browsers ignore it", muted: true }
        : { label: HEADER, text: header.delay === found.delay ? "ignored: at the same delay, Chrome follows the meta refresh" : "ignored: Chrome follows the meta refresh, which comes sooner", muted: true });
  }
  const view = tech.raw?.view;
  // A meta refresh only inside <noscript> runs only without JavaScript: its row says so, and claims no order.
  if (fromHeader && view?.refresh) rows.push({ label: META, text: "ignored: Chrome follows the Refresh header, which comes sooner", muted: true });
  else if (!view) rows.push({ label: META, text: "not checked: Needle could not read the server HTML", muted: true });
  else if (view.refresh) rows.push({ label: META, ...refreshValue(view.refresh) });
  else if (view.refreshNoscript) {
    const { tag: [words], url } = refreshValue(view.refreshNoscript);
    rows.push({ label: META, tag: ["only without JavaScript", "info"], text: url ? `${words} to` : words, ...(url ? { url } : {}),
      hint: "Browsers that run JavaScript ignore it; crawlers that don't may follow it." });
  } else rows.push({ label: META, text: "none" });
  return rows;
}

/**
 * Interpret the robots.txt response.
 * @param {FetchResult} r
 */
export function readRobots(r) {
  if (!r || !r.status) {
    return { ok: false, status: 0, error: r?.error || "Could not fetch robots.txt", sitemaps: [] };
  }
  const looksLikeHtml = /text\/html/i.test(r.headers?.["content-type"] || "") && /^\s*</.test(r.text || "");
  if (r.ok && !looksLikeHtml) {
    // truncated: longer than the ROBOTS_MAX_BYTES read (the robots.txt tester says its editor holds only that part).
    return { ok: true, status: r.status, text: r.text || "", sitemaps: robotsSitemaps(r.text), ...(r.truncated ? { truncated: true } : {}) };
  }
  // A 200 that serves an HTML page is a soft 404: Google treats it as a robots.txt
  // with no valid rules, which means "allow all".
  return { ok: false, status: r.ok ? 404 : r.status, softNotFound: r.ok && looksLikeHtml, sitemaps: [] };
}

/**
 * A crawler's verdict for a path, Googlebot's unless another is named. Missing robots.txt (4xx)
 * means "allow all"; a server error, 429 or network failure means Google pauses crawling, so
 * there is no verdict (null). Rules too many to check in time give {allowed: null, unchecked: true}.
 * @param {{ok: boolean, status?: number, text?: string}} robotsTxt
 * @param {string} path - path and query
 * @param {string} [ua="googlebot"]
 * @param {string|null} [fallbackUa] - the crawler whose group applies when none names ua ("msnbot" for Bingbot)
 * @returns {{allowed: boolean|null, rule: string|null, unchecked?: true}|null}
 */
export function robotsPathVerdict(robotsTxt, path, ua = "googlebot", fallbackUa = null) {
  if (robotsTxt.ok) return isAllowedByRobots(robotsTxt.text || "", path, ua, fallbackUa);
  const s = robotsTxt.status || 0;
  if (s >= 400 && s < 500 && s !== 429) return { allowed: true, rule: null };
  return null;
}

/** Put sitemaps that share the page's first path segment (e.g. /en-gb/) first. */
function orderSitemaps(list, u) {
  const seg = u.pathname.split("/").filter(Boolean)[0];
  if (!seg) return list;
  const mine = list.filter(s => { try { return new URL(s).pathname.startsWith(`/${seg}/`); } catch { return false; } });
  return [...mine, ...list.filter(s => !mine.includes(s))];
}

const COULD_NOT_UNPACK = "Needle couldn't unpack this compressed file";
/** The Sitemap card's sentence about a line that isn't a full address shows the line up to this many characters. */
const SITEMAP_LINE_MAX = 200;
/** "Sitemaps listed" shows a line up to this many characters: the sitemaps.org limit for an address. */
const SITEMAP_LIST_MAX = 2048;
/**
 * A robots.txt Sitemap line as written, cut with "…" past max characters (whole characters, so an emoji isn't split).
 * Its hidden characters are then shown escaped, as an address is (displayUrl): a U+202E in the line would turn it
 * around on screen (merged review R-5). A space, which can be seen, stays as written.
 * @param {string} s
 * @param {number} max
 * @returns {string}
 */
const shownLine = (s, max) => {
  const c = Array.from(String(s));
  return escapeHidden(c.length > max ? `${c.slice(0, max - 1).join("")}…` : c.join(""), { keepSpaces: true });
};
/**
 * A robots.txt Sitemap line in Needle's own sentence ("…: not a full address in robots.txt"), cut at 200 characters.
 * @param {string} s
 * @returns {string}
 */
export const lineAsWritten = (s) => shownLine(s, SITEMAP_LINE_MAX);
/**
 * A robots.txt Sitemap line in "Sitemaps listed" (the Technical tab and the report). It stands alone in its list item,
 * so it is shown whole up to 2,048 characters, and every realistic address with it: cut at 200, the report had a long
 * address nowhere whole (browser recheck, 16 December 2026). The limit only keeps a hostile robots.txt of 500 KiB from
 * putting one huge line into the tab and the report.
 * @param {string} s
 * @returns {string}
 */
export const listedLine = (s) => shownLine(s, SITEMAP_LIST_MAX);
/**
 * The Sitemap card's name for the sitemap Needle read (the popup, the report): its robots.txt line as written when it
 * isn't a full address (readSitemaps cuts it at 200), else its address's path, cut at 200 characters as such a line
 * is, so a hostile robots.txt can't put a path of a million characters into the card (browser recheck, 17 December
 * 2026, R-D-1); else /sitemap.xml, the address Needle tries without a Sitemap line.
 * @param {{ line?: string, url?: string } | null | undefined} s
 * @returns {string}
 */
export const sitemapLabel = (s) => {
  if (typeof s?.line === "string") return s.line;
  if (s?.url) {
    try { return lineAsWritten(new URL(s.url).pathname); } catch { /* not an address: the default below */ }
  }
  return "/sitemap.xml";
};

/**
 * The first readable sitemap of those robots.txt names (those under the page's first path segment
 * first), or /sitemap.xml when it names none; at most 3 are requested. Exported so the popup can read
 * the sitemap again on its own, after the user allowed access to websites.
 * @param {string} pageUrl
 * @param {{sitemaps: string[]}} robotsTxt - as readRobots gives it
 * @param {Fetcher} fetcher - the tab's fetcher
 * @param {{crossFetcher?: Fetcher|null}} [opts] - reads sitemaps on another site (see analyzeTechnical)
 * @returns {Promise<SitemapReport>}
 */
export async function readSitemaps(pageUrl, robotsTxt, fetcher, { crossFetcher = null } = {}) {
  const u = new URL(pageUrl);
  u.hash = "";
  const origin = u.origin;
  const listed = (robotsTxt?.sitemaps || []).length > 0;
  const candidates = listed ? orderSitemaps(robotsTxt.sitemaps, u) : [`${origin}/sitemap.xml`];
  // A public site's robots.txt can't make Needle request an address on the user's own network
  // (a router, a NAS): such a sitemap is read only when the audited page is local too. Search engines
  // can't reach it either, so it counts as failed. The router (lib/fetch-router.js) enforces it for
  // every request; here it also keeps such an address from taking one of the 3 tries.
  const isLocal = localTarget(u.href);
  const sameOrigin = [];
  const other = [];
  let local = null;
  let notWeb = null;
  // Google reads only a full address on a Sitemap line ("a fully qualified URL, including the protocol and host"):
  // a path on this site ("/sitemap.xml", "sitemap.xml", "//this-host/…") or a line that is no address at all is
  // shown as written, as not usable, and never requested (final check QB-1). Another host without a scheme
  // ("//10.0.0.1/…") stays as before: lib/release.js names a local one.
  let notFull = null;
  let invalid = null;
  for (const c of candidates) {
    let href;
    try {
      href = new URL(c).href;
    } catch {
      let resolved = null;
      try { resolved = new URL(c, `${origin}/robots.txt`); } catch {}
      if (!resolved) invalid ||= c;
      else if (resolved.origin === origin) notFull ||= { url: resolved.href, line: c };
      continue;
    }
    if (!/^https?:$/.test(new URL(href).protocol)) { notWeb ||= href; continue; }
    if (isLocal(href)) { local ||= href; continue; }
    (new URL(href).origin === origin ? sameOrigin : other).push(href);
  }
  const tryList = [...sameOrigin, ...other].slice(0, 3);
  const route = routedFetcher({ inPage: fetcher, extension: crossFetcher, origin, pageUrl: u.href });
  // A sitemap that fails is reported before one that can't be read from here; one on the web before a local
  // one, which the local-refs finding names already (lib/release.js refFindings), so each cause is seen.
  let failed = null;
  let unchecked = null;
  for (const url of tryList) {
    const at = new URL(url);
    const where = at.origin === origin ? {} : { host: at.hostname === u.hostname ? at.origin : at.hostname };
    const [r] = await route([{ url, maxBytes: SITEMAP_MAX_BYTES, unpack: true, maxUnpackedBytes: SITEMAP_MAX_BYTES }]);
    // The router drops an answer that redirected into the local network (a local address itself isn't tried).
    if (r?.refused) { failed ||= { ok: false, status: 0, url, reason: r.refused === "redirect" ? "redirects to a local network, which search engines can't reach" : "on a local network, which search engines can't reach", ...where }; continue; }
    if (!r?.status) {
      // Google accepts a sitemap on another host; the tab may read it only when that site allows it.
      // With access, the extension page asked for it, so no answer means it failed.
      if (where.host && !crossFetcher) unchecked ||= { ok: false, status: 0, url, unchecked: true, reason: "on another site, not checked", ...where, needsAccess: true };
      else failed ||= { ok: false, status: 0, url, reason: r?.error || "network error", ...where };
      continue;
    }
    if (listed && [401, 403, 429].includes(r.status)) { unchecked ||= { ok: false, status: r.status, url, unchecked: true, reason: `refused the check (HTTP ${r.status})`, ...where }; continue; }
    if (!r.ok) { failed ||= { ok: false, status: r.status, url, reason: `HTTP ${r.status}`, ...where }; continue; }
    // The gzip reader may refuse a file that isn't damaged (a second gzip member): neutral, no finding.
    if (r.unpackError) { unchecked ||= { ok: false, status: r.status, url, unchecked: true, reason: COULD_NOT_UNPACK, ...where }; continue; }
    const text = r.text || "";
    const kind = sitemapKind(text, url, r.headers?.["content-type"], { unpacked: !!r.unpacked });
    if (kind === "gzip") { unchecked ||= { ok: false, status: r.status, url, unchecked: true, reason: COULD_NOT_UNPACK, ...where }; continue; }
    // An HTML page, an empty answer, or another kind of file (a gzip file can unpack to anything).
    if (!kind) { failed ||= { ok: false, status: r.status, url, reason: "not a sitemap (HTML, empty or another kind of file)", ...where }; continue; }
    return {
      ok: true,
      status: r.status,
      url,
      format: { index: "xml", urlset: "xml" }[kind] || kind,
      urlCount: sitemapEntries(text, kind).length,
      isIndex: kind === "index",
      truncated: !!r.truncated,
      ...(r.unpacked ? { compressed: true } : {}),
      ...where
    };
  }
  // A line that isn't a full address, before a local one, which the local-refs finding names already.
  if (notFull) failed ||= { ok: false, status: 0, url: notFull.url, line: lineAsWritten(notFull.line), reason: "not a full address in robots.txt" };
  if (invalid) failed ||= { ok: false, status: 0, line: lineAsWritten(invalid), reason: "not a valid address in robots.txt" };
  if (local) failed ||= { ok: false, status: 0, url: local, reason: "on a local network, which search engines can't reach" };
  // A sitemap that failed is reported, and one on another site that access would let Needle read is still offered.
  if (failed) return unchecked?.needsAccess ? { ...failed, needsAccess: true, accessHost: unchecked.host } : failed;
  return unchecked || (notWeb ? { ok: false, status: 0, url: notWeb, unchecked: true, reason: "not a web address, not requested" } : null) || { ok: false, status: 404, reason: "not found" };
}

/**
 * Coarse counts of the HTML as served (before JavaScript runs), with its robots metas and
 * canonical, to compare with the page after JavaScript.
 * @param {string} text
 * @param {string} [pageUrl] - resolves a relative canonical
 */
export function rawSnapshot(text, pageUrl = "") {
  const { robots, canonical } = serverIndexingTags(text, pageUrl);
  const head = text.slice(0, 20000);
  const challenge = BOT_WALL.test(head);
  return {
    htmlLen: text.length,
    htmlSnippet: text.slice(0, HTML_SNIPPET_BYTES),
    wordCount: extractWordCount(text),
    headings: (text.match(/<h[1-6][\s>]/gi) || []).length,
    // [^<>]: each try stops at the next tag, so thousands of "<a " without ">" can't freeze the popup.
    // The price: a link with a "<" in an attribute before href (title="a < b") isn't counted.
    links: (text.match(/<a\s[^<>]*href=/gi) || []).length,
    schema: (text.match(/application\/ld\+json/gi) || []).length,
    robots,
    canonical,
    // A bot wall or captcha page sent instead of the page (Needle fetches without cookies). Its
    // noindex and canonical are the wall's, not the page's.
    challenge,
    // A wall that names its vendor: only this one makes the indexing verdict "Not verified" (checkTurnedAway).
    vendorWall: challenge && VENDOR_WALL.test(head)
  };
}

// Only what the wall pages themselves carry: Cloudflare, DataDome, PerimeterX and Incapsula also put
// scripts on ordinary pages, so their names alone don't mean a wall.
const BOT_WALL = /_cf_chl_opt|cf-chl-|<title>\s*(just a moment|attention required|access denied|checking your browser|request unsuccessful)|captcha-delivery\.com|id="px-captcha"|sucuri_cloudproxy_js/i;
// The same walls, except a bare "Access denied" title: that is also the 403 page of Drupal and other systems,
// which a site sends to visitors who aren't logged in, crawlers included. An Access denied page counts when it names its vendor: Akamai's
// reference (in HTML entities, as Akamai sends it) or Cloudflare's "used Cloudflare to restrict access".
const VENDOR_WALL = /_cf_chl_opt|cf-chl-|<title>\s*(just a moment|attention required|checking your browser|request unsuccessful)|captcha-delivery\.com|id="px-captcha"|sucuri_cloudproxy_js|errors(\.|&#46;)edgesuite(\.|&#46;)net|reference(\s|&#32;)(#|&#35;)\d|used cloudflare to restrict access/i;

/** The attributes of one start tag, names in lower case and values decoded. */
function tagAttributes(tag) {
  const attrs = {};
  const inner = tag.replace(/^<[a-z]+/i, "").replace(/\/?>$/, "");
  for (const m of inner.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const name = m[1].toLowerCase();
    if (!(name in attrs)) attrs[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

const TAG_MAX = 4096;

/**
 * The attributes of every <name …> start tag in html. A ">" inside a quoted value doesn't end
 * the tag, as in the HTML tokenizer. Linear in the length of html: a tag that doesn't close
 * within 4 KB is skipped, so a hostile page can't freeze the popup.
 */
function startTags(html, name) {
  const out = [];
  const open = new RegExp(`<${name}(?=[\\s/>])`, "gi");
  let m;
  while ((m = open.exec(html))) {
    const stop = Math.min(html.length, m.index + TAG_MAX);
    let i = m.index + m[0].length;
    let quote = "";
    let afterEquals = false;
    for (; i < stop; i++) {
      const c = html[i];
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === ">") break;
      if (afterEquals && (c === '"' || c === "'")) { quote = c; afterEquals = false; }
      else if (c === "=") afterEquals = true;
      else if (!/\s/.test(c)) afterEquals = false;
    }
    if (i >= stop) { open.lastIndex = stop; continue; }
    out.push(tagAttributes(html.slice(m.index, i + 1)));
    open.lastIndex = i + 1;
  }
  return out;
}

/**
 * What the server HTML says about indexing, read as the page in the tab is read (content.js):
 * the robots and googlebot metas anywhere in the document, joined with ", ", and the first
 * rel=canonical in <head>, made absolute (against <base href> when there is one). Comments,
 * scripts, templates and noscript don't count: they are no elements in the rendered page. Where
 * each one ends is found as the browser finds it (see withoutHidden). Linear in the length of html.
 * @param {string} html
 * @param {string} pageUrl
 * @returns {{robots: string, canonical: string}}
 */
export function serverIndexingTags(html, pageUrl) {
  const doc = withoutHidden(String(html || ""), ["script", "style", "template", "noscript", "textarea", "title"]);
  // As content.js reads them: robots first, then googlebot, then bingbot and msnbot, each under its own name.
  const metas = startTags(doc, "meta");
  const ruleOf = (re, named) => metas.filter((a) => re.test(a.name || "")).map((a) => [a.name.toLowerCase(), (a.content || "").trim()])
    .filter(([, c]) => c).map(([n, c]) => (named ? `${n}: ${c}` : c));
  const robots = [...ruleOf(/^robots$/i, false), ...ruleOf(/^googlebot$/i, true), ...ruleOf(/^(bingbot|msnbot)$/i, true)].join(", ");
  const end = doc.search(/<\/head\s*>|<body[\s>]/i);
  const head = end < 0 ? doc : doc.slice(0, end);
  const href = startTags(head, "link").find((a) => (a.rel || "").toLowerCase().split(/\s+/).includes("canonical"))?.href?.trim();
  let canonical = "";
  if (href) {
    const base = startTags(head, "base").find((a) => a.href)?.href;
    try { canonical = new URL(href, base ? new URL(base, pageUrl).href : pageUrl).href; } catch {}
  }
  return { robots, canonical };
}

/**
 * html with every comment and every element named in `names` replaced by a space, read left to
 * right as the HTML parser reads them, so a "<!--" inside a script is script text. Each one ends
 * where the browser ends it:
 *  - a comment at the first "-->" or "--!>"; "<!-->" and "<!--->" are empty comments;
 *  - an element at "</name" followed by a space, "/" or ">" ("</script >", "</script/>",
 *    "</title lang=x>"), and that end tag at the next ">";
 *  - "<svg …/>" ends itself (SVG elements may close themselves; HTML elements may not), and of an
 *    <svg> that is never closed only the start tag goes.
 * Any other one the browser doesn't see ending runs to the end of the text, as in the browser.
 * Each search starts where the last one ended (or reuses its answer) and an open end stops the
 * scan, so the work grows with the length of html and no faster: thousands of unclosed "<!--" or
 * "<script" can't freeze the popup. content.js has a copy (in htmlWordCount): change both together.
 * @param {string} html
 * @param {string[]} names - in lower case
 */
function withoutHidden(html, names) {
  // A tag name ends at a tab, line feed, form feed, space, "/" or ">" (a carriage return is a line
  // feed to the parser).
  const open = new RegExp(`<!--|<(${names.join("|")})(?=[\\t\\n\\f\\r />])`, "gi");
  const ends = new Map(names.map((n) => [n, new RegExp(`</${n}(?=[\\t\\n\\f\\r />])`, "gi")]));
  let out = "";
  let from = 0;
  // The next "-->" and "--!>" found so far (-1: none to the end), kept so that no stretch of the
  // text is searched twice.
  let dash = 0;
  let bang = 0;
  for (let m; (m = open.exec(html));) {
    out += `${html.slice(from, m.index)} `;
    let end = -1;
    const name = m[1]?.toLowerCase();
    if (!name) {
      // The "--" of "<!--" counts for "-->", not for "--!>".
      if (dash >= 0 && dash < m.index + 2) dash = html.indexOf("-->", m.index + 2);
      if (bang >= 0 && bang < m.index + 4) bang = html.indexOf("--!>", m.index + 4);
      end = Math.min(dash < 0 ? Infinity : dash + 3, bang < 0 ? Infinity : bang + 4);
      if (end === Infinity) end = -1;
    } else {
      const gt = name === "svg" ? html.indexOf(">", open.lastIndex) : -1;
      const close = ends.get(name);
      if (gt >= 0 && (html[gt - 1] === "/" || !close)) end = gt + 1;
      else if (close) {
        close.lastIndex = open.lastIndex;
        if (close.exec(html)) {
          const tagEnd = html.indexOf(">", close.lastIndex);
          if (tagEnd >= 0) end = tagEnd + 1;
        } else if (gt >= 0) {
          // An <svg> with no end tag after it ends, in the browser, at the next of many HTML tags
          // (<p>, <div>, <h1> …), so only its start tag goes. No later <svg> has an end tag either.
          ends.delete(name);
          end = gt + 1;
        }
      }
    }
    if (end < 0) return out;
    from = open.lastIndex = end;
  }
  return out + html.slice(from);
}

/**
 * s with each <name …>…</name> replaced by a space, as s.replace(/<name[\s>][\s\S]*?<\/name\s*>/gi, " ")
 * does (only the first with once), in linear time: when one has no end tag after it, no later one
 * has, so the search stops there.
 */
function withoutElements(s, name, once = false) {
  const open = new RegExp(`<${name}[\\s>]`, "gi");
  const close = new RegExp(`</${name}\\s*>`, "gi");
  let out = "";
  let from = 0;
  for (let m; (m = open.exec(s));) {
    close.lastIndex = open.lastIndex;
    if (!close.exec(s)) break;
    out += `${s.slice(from, m.index)} `;
    from = open.lastIndex = close.lastIndex;
    if (once) break;
  }
  return out + s.slice(from);
}

/**
 * Visible-text word count of an HTML string (scripts, styles, templates,
 * noscript, inline SVG and comments removed). Linear in the length of html.
 * content.js has a copy (htmlWordCount): change both together.
 * @param {string} html
 */
export function extractWordCount(html) {
  const body = html.search(/<body/i);
  // The <body> tag is optional: without it, leave out the <head> part (the title isn't page text).
  const text = withoutHidden(body >= 0 ? html.slice(body) : withoutElements(withoutElements(html, "head", true), "title"),
    ["script", "style", "template", "noscript", "svg"]);
  // Tags go up to the next ">". After the last ">" none can end, so that part is left as it is
  // (the regex would try every "<" there to the end).
  const last = text.lastIndexOf(">");
  const stripped = (text.slice(0, last + 1).replace(/<[^>]+>/g, " ") + text.slice(last + 1))
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return countWords(stripped);
}

/** Elements whose content the HTML parser reads as text, so a "<noscript>" inside them is no element. */
const RAW_TEXT = ["script", "style", "title", "textarea", "template", "xmp", "iframe", "noembed", "noframes"];
const SPACE = /[\t\n\f\r ]/;

/**
 * Where the tag whose name ends at i ends: the index after its ">". A quoted attribute value is skipped
 * whole, as the HTML tokenizer reads it, so a "<noscript>" or a ">" inside one is part of the value
 * (review: `content="How to use <noscript>"`). -1 when the document ends first (the browser then drops the tag).
 * @param {string} s
 * @param {number} i
 * @returns {number}
 */
function tagEnd(s, i) {
  for (const n = s.length; i < n;) {
    const c = s[i++];
    if (c === ">") return i;
    if (c !== "=") continue;
    while (i < n && SPACE.test(s[i])) i++;
    const q = s[i];
    if (q === '"' || q === "'") {
      const close = s.indexOf(q, i + 1);
      if (close < 0) return -1;
      i = close + 1;
    }
  }
  return -1;
}

/**
 * html without its <noscript> elements, each replaced by a space, as a browser with JavaScript reads the
 * page (it takes their content as text; content.js sees it so). DOMParser parses with scripting off, where
 * a <noscript><img></noscript> in <head> would close <head> early; serverOnpage removes them first.
 * It reads the markup as the HTML tokenizer does, tag by tag: comments, declarations, attribute values and
 * the content of the elements in RAW_TEXT are kept as they are, with any "<noscript>" text inside them
 * (review M2: `var s = "<noscript>"` in a script, or a title about <noscript>; and a "<noscript>" in an
 * attribute value). An element whose end tag never comes runs to the end, as in the browser: a <noscript>
 * takes the rest with it, a kept one keeps it. Each search starts where the last one ended, and an open
 * end stops the scan, so the work grows with the length of html and no faster.
 * @param {string} html
 * @returns {string}
 */
export function withoutNoscript(html) {
  const s = String(html || "");
  // A comment; a declaration, a processing instruction or "</" without a name (bogus comments, to ">");
  // a start or end tag with its name.
  const lt = /<(?:(!--)|([!?]|\/(?![A-Za-z]))|(\/?)([A-Za-z][^\t\n\f\r />]*))/g;
  const ends = new Map(["noscript", ...RAW_TEXT].map((n) => [n, new RegExp(`</${n}(?=[\\t\\n\\f\\r />])`, "gi")]));
  /** The index after the end tag of name that comes at or after i, or -1. */
  const closeOf = (name, i) => {
    const close = ends.get(name);
    close.lastIndex = i;
    return close.exec(s) ? tagEnd(s, close.lastIndex) : -1;
  };
  let out = "";
  let from = 0;
  // The next "-->" and "--!>" found so far (-1: none to the end), as in withoutHidden.
  let dash = 0;
  let bang = 0;
  for (let m; (m = lt.exec(s));) {
    let end;
    if (m[1]) {
      if (dash >= 0 && dash < m.index + 2) dash = s.indexOf("-->", m.index + 2);
      if (bang >= 0 && bang < m.index + 4) bang = s.indexOf("--!>", m.index + 4);
      end = Math.min(dash < 0 ? Infinity : dash + 3, bang < 0 ? Infinity : bang + 4);
      if (end === Infinity) end = -1;
    } else if (m[2]) {
      const gt = s.indexOf(">", lt.lastIndex);
      end = gt < 0 ? -1 : gt + 1;
    } else {
      end = tagEnd(s, lt.lastIndex);
      const name = m[4].toLowerCase();
      if (end >= 0 && !m[3] && name === "noscript") {
        out += `${s.slice(from, m.index)} `;
        end = closeOf(name, end);
        if (end < 0) return out;
        from = end;
      } else if (end >= 0 && !m[3] && RAW_TEXT.includes(name)) {
        end = closeOf(name, end);
      }
    }
    if (end < 0) return out + s.slice(from);
    lt.lastIndex = end;
  }
  return out + s.slice(from);
}
