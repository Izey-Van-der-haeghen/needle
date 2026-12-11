import { isAllowedByRobots, robotsSitemaps, ROBOTS_MAX_BYTES } from "./robots.js";
import { HTML_SNIPPET_BYTES } from "./constants.js";
import { withoutTracking } from "./urls.js";
import { countWords } from "./words.js";
import { sitemapKind, sitemapEntries, decodeEntities } from "./sitemap-check.js";
import { routedFetcher, localTarget } from "./fetch-router.js";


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
  "link"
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
 * @property {{ok: boolean, status?: number, error?: string, text?: string, sitemaps: string[],
 *            pathAllowed: {allowed: boolean|null, rule: string|null, unchecked?: true}|null,
 *            bingAllowed: {allowed: boolean|null, rule: string|null, unchecked?: true}|null}} robotsTxt
 *   pathAllowed (Googlebot) is null when robots.txt answered 5xx/429 or could not be fetched:
 *   Google then pauses crawling instead of treating the site as allowed. Its allowed is null
 *   (unchecked: true) when the file's rules were too many to check for this URL in time (see
 *   ROBOTS_MATCH_MS in lib/robots.js): no verdict. bingAllowed is Bingbot's verdict, read the same way.
 *   Bingbot follows an msnbot group when no group names it.
 * @property {SitemapReport} sitemap
 * @property {{htmlLen: number, htmlSnippet: string, wordCount: number, headings: number,
 *            links: number, schema: number, robots: string, canonical: string}|null} raw - the HTML as served, before JavaScript
 */

/**
 * @typedef {Object} SitemapReport
 * @property {boolean} ok
 * @property {number} [status]
 * @property {string} [url]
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
 * @param {{crossFetcher?: Fetcher|null}} [opts] - crossFetcher reads sitemaps on another site (the extension
 *   page's fetcher, lib/fetch-router.js); give it only when the user granted access to websites
 * @returns {Promise<TechnicalReport>}
 */
export async function analyzeTechnical(url, fetcher, { crossFetcher = null } = {}) {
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
    raw: main?.status ? rawSnapshot(main.text || "", main.url || pageUrl) : null
  };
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
    return { ok: true, status: r.status, text: r.text || "", sitemaps: robotsSitemaps(r.text) };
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
  for (const c of candidates) {
    try {
      const href = new URL(c).href;
      if (!/^https?:$/.test(new URL(href).protocol)) { notWeb ||= href; continue; }
      if (isLocal(href)) { local ||= href; continue; }
      (new URL(href).origin === origin ? sameOrigin : other).push(href);
    } catch {}
  }
  const tryList = [...sameOrigin, ...other].slice(0, 3);
  const route = routedFetcher({ inPage: fetcher, extension: crossFetcher, origin, pageUrl: u.href });
  // A sitemap that fails is reported before one that can't be read from here.
  let failed = local ? { ok: false, status: 0, url: local, reason: "on a local network, which search engines can't reach" } : null;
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
    if (!kind) { failed ||= { ok: false, status: r.status, url, reason: "not a sitemap (HTML or empty)", ...where }; continue; }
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
    challenge: BOT_WALL.test(text.slice(0, 20000))
  };
}

// Only what the wall pages themselves carry: Cloudflare, DataDome, PerimeterX and Incapsula also put
// scripts on ordinary pages, so their names alone don't mean a wall.
const BOT_WALL = /_cf_chl_opt|cf-chl-|<title>\s*(just a moment|attention required|access denied|checking your browser|request unsuccessful)|captcha-delivery\.com|id="px-captcha"|sucuri_cloudproxy_js/i;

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
