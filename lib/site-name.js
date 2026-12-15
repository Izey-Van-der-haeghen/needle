// The site name a page declares: Google reads it from WebSite structured data (name, alternateName) and
// og:site_name, among other places. Title in Google (lib/title-link.js) needs it to tell a title that is
// only the site name, or names it twice. Needle never guesses it from the host.
// The Google preview (X11) shows it with the page's favicon: siteModel() is what the preview, the "Site
// name and favicon" fold and the report's rows show (lib/views/serp-preview.js). Google reads both from the
// home page ("Add a <link> tag to the header of your home page"; "The WebSite structured data must be on
// the home page of the site", checked 7 December 2026), so a deeper page's own are only this page's.
// "Check the home page" (step 11) reads the home page when the reader asks: readHomePage(), then
// faviconFacts(). homeIssues() says what Google's favicon and site-name guides would object to, and
// homeFindings() turns that into the low findings favicon and site-name (checked 12 December 2026:
// https://developers.google.com/search/docs/appearance/favicon-in-search, …/site-names and
// https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers).
import { bareType, flattenJsonLd, isPlaceholder } from "./schema-validator.js";
import { readableHost } from "./idn.js";
import { isSafeHttpUrl } from "./url-safety.js";
import { robotsPathVerdict, serverIndexingTags, serverRefresh } from "./technical.js";
import { metaRefreshChromeRuns } from "./crawler-view.js";
import { robotsBlocksIndexing, pageRobotsHeader } from "./popup-compute.js";
import { isHtmlDocument, plural } from "./popup-helpers.js";
import { foldText } from "./terms.js";
import { hasNoSpaces } from "./words.js";

/** What a page can put in a name: 200 code points each, 10 alternate names. */
const NAME_MAX = 200;
const ALTERNATES_MAX = 10;

/** A name as text: trimmed and cut to NAME_MAX code points; "" for anything that isn't a string, and for a
 *  JSON-LD starter's placeholder left in (isPlaceholder): that is no name. */
function nameText(v) {
  if (typeof v !== "string" || isPlaceholder(v)) return "";
  const t = v.trim();
  // NAME_MAX code points fit in twice as many UTF-16 units, so a megabyte name is never spread whole.
  return [...t.slice(0, 2 * NAME_MAX)].slice(0, NAME_MAX).join("").trim();
}

/**
 * The site name signals of a page.
 * @param {{schema?: Array<{raw?: Object}>, og?: {siteName?: string}}} onpage
 * @returns {{websiteName: string, alternateNames: string[], ogSiteName: string}}
 */
export function siteNameSignals(onpage) {
  let websiteName = "";
  const alternates = new Set();
  for (const item of onpage?.schema || []) {
    const raw = item?.raw;
    if (!raw || typeof raw !== "object") continue;
    if (![].concat(raw["@type"] ?? []).some((t) => bareType(t) === "WebSite")) continue;
    websiteName ||= nameText(raw.name);
    for (const alt of [].concat(raw.alternateName ?? [])) {
      if (alternates.size >= ALTERNATES_MAX) break;
      const a = nameText(alt);
      if (a) alternates.add(a);
    }
  }
  return { websiteName, alternateNames: [...alternates], ogSiteName: nameText(onpage?.og?.siteName) };
}

/**
 * The name the preview shows: WebSite structured data first, then og:site_name; without either, the host,
 * which Google "may" show instead.
 * @param {{websiteName: string, ogSiteName: string}} signals - siteNameSignals()
 * @param {string} host - as people read it
 * @returns {{name: string, source: "website"|"og"|"host"}}
 */
export function displaySiteName(signals, host) {
  if (signals.websiteName) return { name: signals.websiteName, source: "website" };
  if (signals.ogSiteName) return { name: signals.ogSiteName, source: "og" };
  return { name: host, source: "host" };
}

/** Is this the home page, the root of its host, where Google reads the site name and favicon? */
export function isHomePage(url) {
  try { return new URL(url).pathname === "/"; } catch { return false; }
}

const relTokens = (icon) => String(icon.rel || "").split(" ");
/** A declared square size of 48 px or more ("192x192"; "any" is no size). */
const squareFrom48 = (icon) => String(icon.sizes || "").toLowerCase().split(/\s+/).some((s) => {
  const m = s.match(/^(\d+)x(\d+)$/);
  return !!m && m[1] === m[2] && Number(m[1]) >= 48;
});

/**
 * Image types Google lists for a favicon, by Content-Type, with the name people know them by: "Google
 * Search supports the following favicon file formats: BMP, GIF, ICO, PNG, JPEG, PPM, and TIFF" (checked
 * 12 December 2026). FAVICON_UNLISTED are common image types it doesn't list: only those make the format
 * cause, so a type Needle doesn't know (application/octet-stream) is never one.
 */
const FAVICON_FORMATS = Object.freeze({
  "image/png": "PNG", "image/x-icon": "ICO", "image/vnd.microsoft.icon": "ICO", "image/ico": "ICO", "image/icon": "ICO",
  "image/gif": "GIF", "image/jpeg": "JPEG", "image/jpg": "JPEG", "image/pjpeg": "JPEG", "image/bmp": "BMP", "image/x-bmp": "BMP",
  "image/x-ms-bmp": "BMP", "image/tiff": "TIFF", "image/x-portable-pixmap": "PPM"
});
const FAVICON_UNLISTED = Object.freeze({ "image/svg+xml": "SVG", "image/webp": "WebP", "image/avif": "AVIF", "image/jxl": "JPEG XL", "image/heic": "HEIC", "image/heif": "HEIF" });
const LISTED_EXTENSIONS = new Set(["png", "ico", "gif", "jpg", "jpeg", "bmp", "tif", "tiff", "ppm"]);
const UNLISTED_EXTENSIONS = new Set(["svg", "webp", "avif", "jxl", "heic", "heif"]);
/** A Content-Type or type attribute without its parameters, in lower case ("image/svg+xml; charset=…"). */
const mediaTypeOf = (t) => String(t || "").split(";")[0].trim().toLowerCase();
/** The extension of an address's path, in lower case; "" without one or for a data: address. */
function extensionOf(href) {
  try {
    const u = new URL(href);
    return u.protocol === "data:" ? "" : (u.pathname.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
  } catch { return ""; }
}
/** Does the page declare this icon in a format Google lists, by its type attribute or its extension? */
const declaredListed = (i) => !!FAVICON_FORMATS[mediaTypeOf(i.type)] || LISTED_EXTENSIONS.has(extensionOf(i.href));
/** …or in one it doesn't? */
const declaredUnlisted = (i) => !!FAVICON_UNLISTED[mediaTypeOf(i.type)] || UNLISTED_EXTENSIONS.has(extensionOf(i.href));

/**
 * The favicon the preview shows of those a page declares (content.js icons): those in <head> when there
 * are any, and of those the ones not declared as a format Google doesn't list (SVG, WebP …) when there
 * are others; then a square declared size of 48 px or more (Google recommends larger than 48×48), then
 * the first rel icon, then the first apple-touch-icon.
 * @param {Array<{rel: string, href: string, sizes?: string, type?: string, inHead?: boolean}>} icons
 * @returns {Object|null}
 */
export function pickFavicon(icons) {
  const all = (Array.isArray(icons) ? icons : []).filter((i) => i && typeof i.href === "string" && i.href);
  const inHead = all.filter((i) => i.inHead);
  const head = inHead.length ? inHead : all;
  const listed = head.filter((i) => !declaredUnlisted(i));
  const pool = listed.length ? listed : head;
  return pool.find(squareFrom48) || pool.find((i) => relTokens(i).includes("icon")) || pool[0] || null;
}

/**
 * Whether the popup may load the favicon, and why not: "load"; "data" (no file Google can fetch, also when
 * cut: an inline PNG is often over 500 characters); "cut" (content.js cut the address, so it isn't the
 * page's); "not-web" (javascript: and other schemes); "local" (a local-network address on a public page:
 * mayLoad, the image rule of lib/export.js, says no).
 */
function faviconLoad(icon, mayLoad) {
  if (/^data:/i.test(icon.href)) return "data";
  if (icon.hrefCut) return "cut";
  if (!isSafeHttpUrl(icon.href)) return "not-web";
  return mayLoad(icon.href) ? "load" : "local";
}

// ----- Check the home page (step 11) -----

/** The home page's first megabyte: its <head>, where the favicon and og:site_name are, comes first. */
const HOME_MAX_BYTES = 1024 * 1024;
const ICON_RELS = new Set(["icon", "apple-touch-icon", "apple-touch-icon-precomposed"]);
/** Page text cut to n code points, never inside a character (as content.js cuts it). */
const cutText = (s, n) => Array.from(String(s ?? "").slice(0, 2 * n)).slice(0, n).join("");

/**
 * Where the home page's refresh sends the reader, read as the Server answer card reads a refresh (steps 8
 * and 23b): lib/technical.js parseRefresh, the HTML standard's shared declarative refresh steps, so an
 * invalid value or one to a javascript: address sets nothing; of the valid Refresh header and the valid
 * meta refreshes, the one Chrome runs (serverRefresh, lib/crawler-view.js metaRefreshChromeRuns): the
 * soonest, and at the same delay the later one. A meta refresh is resolved against a <base href> only when
 * that comes before it (the browser resolves it when it reaches the tag). null when there is none, or when
 * it leads to the page itself without its #fragment and tracking parameters (samePage: a reload, or a jump
 * within the page). Only to say that the home page redirects: Google follows such a redirect to the page
 * with the favicon, Needle doesn't.
 * @returns {{to: string, by: "meta refresh"|"Refresh header"}|null} to: at most 2,000 characters of the address
 */
function homeRefresh(doc, url, header, baseEl, base) {
  const metaBase = (meta) => (baseEl && (baseEl.compareDocumentPosition(meta) & baseEl.DOCUMENT_POSITION_FOLLOWING) ? base : url);
  const meta = metaRefreshChromeRuns(doc.querySelectorAll("meta[http-equiv]"), url, metaBase);
  const r = serverRefresh({ finalUrl: url, headers: { refresh: header }, raw: { view: { refresh: meta } } });
  return !r || r.self ? null : { to: r.url, by: r.from === "header" ? "Refresh header" : "meta refresh" };
}

/**
 * What a home page says about its favicon, site name and indexing, from its HTML, as content.js reads a
 * page: the icons (rel icon, also "shortcut icon", apple-touch-icon and apple-touch-icon-precomposed; at
 * most 10, resolved against <base href>, the address cut at 500 code points and rel, sizes and type at
 * 60), the WebSite name and alternate names from JSON-LD, og:site_name, the robots meta tags, and a
 * refresh to another address (homeRefresh: the one Chrome runs, of the valid Refresh header and meta refreshes,
 * as the Server answer card reads it). Its own parser, not lib/parse-competitor.js, so Compare's cached entries
 * don't grow (review item 18).
 * @param {string} html
 * @param {string} url - the address it answered from, after redirects
 * @param {{headers?: Record<string, string>, truncated?: boolean}} [answer] - the answer's lower-case
 *   headers (X-Robots-Tag, Refresh) and whether only HOME_MAX_BYTES of it were read
 * @returns {HomeSignals}
 *
 * @typedef {{source: "check"|"page", url: string, robots: string, xRobotsTag: string,
 *   icons: Array<{rel: string, href: string, sizes: string, type: string, inHead: boolean, hrefCut: boolean}>,
 *   names: {websiteName: string, alternateNames: string[], ogSiteName: string}, truncated: boolean,
 *   refresh?: null|{to: string, by: "meta refresh"|"Refresh header"},
 *   checked: boolean, favicon: null|{href: string, status: number, contentType: string, error: string},
 *   measured: null|{href: string, w: number, h: number}}} HomeSignals
 *   refresh: the home page redirects by refresh, which Needle didn't follow;
 *   checked: faviconFacts() ran (favicon and measured are what it learned, null when it couldn't)
 */
export function parseHomeSignals(html, url, { headers = {}, truncated = false } = {}) {
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  // DOMParser parses with scripting off; Chrome, with scripting on, ignores what <noscript> holds.
  doc.querySelectorAll("noscript").forEach((n) => n.remove());
  let base = url;
  const baseEl = doc.querySelector("base[href]");
  const baseHref = baseEl?.getAttribute("href");
  if (baseHref) { try { base = new URL(baseHref, url).href; } catch { /* a broken <base> is ignored, as by the browser */ } }
  const icons = [];
  for (const link of doc.querySelectorAll("link[rel][href]")) {
    if (icons.length >= 10) break;
    const rel = link.getAttribute("rel").toLowerCase().split(/[\t\n\f\r ]+/).filter(Boolean);
    if (!rel.some((t) => ICON_RELS.has(t))) continue;
    const raw = link.getAttribute("href");
    if (!raw.trim()) continue;
    let full = raw;
    try { full = new URL(raw, base).href; } catch { /* kept as written: never loaded */ }
    const href = cutText(full, 500);
    icons.push({ rel: cutText(rel.join(" "), 60), href, sizes: cutText(link.getAttribute("sizes") || "", 60),
      type: cutText(link.getAttribute("type") || "", 60), inHead: !!link.closest("head"), hrefCut: href.length < full.length });
  }
  const schema = [];
  for (const script of doc.querySelectorAll("script[type]")) {
    if (script.getAttribute("type").trim().toLowerCase() !== "application/ld+json") continue;
    let parsed;
    try { parsed = JSON.parse(script.textContent || ""); } catch { continue; }
    for (const raw of flattenJsonLd(parsed)) if (schema.length < 500) schema.push({ raw });
  }
  // As content.js's getMeta reads it on an audited page: name first (any case), then property.
  const og = doc.querySelector('meta[name="og:site_name" i]') || doc.querySelector('meta[property="og:site_name"]');
  const names = siteNameSignals({ schema, og: { siteName: (og?.getAttribute("content") || "").replace(/[ \t\n\f\r]+/g, " ") } });
  const refresh = homeRefresh(doc, url, headers?.refresh, baseEl, base);
  return {
    source: "check", url: cutText(url, 2000), robots: cutText(serverIndexingTags(html, url).robots, 500),
    xRobotsTag: cutText(headers?.["x-robots-tag"] || "", 500), icons, names, truncated: !!truncated,
    refresh: refresh ? { to: cutText(refresh.to, 500), by: refresh.by } : null,
    checked: false, favicon: null, measured: null
  };
}

/**
 * On the home page itself, its own data is the home page's: what content.js read and the server check's
 * X-Robots-Tag, unless the server turned the check away (pageRobotsHeader): a bot check's or an error's header
 * isn't the home page's. No request.
 * @param {Object} onpage - content.js's page
 * @param {Object|null} tech - the server check, when it has answered
 * @returns {HomeSignals}
 */
export function homeFromPage(onpage, tech) {
  return {
    source: "page", url: String(onpage?.url || ""), robots: String(onpage?.robots || ""), xRobotsTag: pageRobotsHeader(tech),
    icons: Array.isArray(onpage?.icons) ? onpage.icons : [], names: siteNameSignals(onpage), truncated: false,
    checked: false, favicon: null, measured: null
  };
}

/**
 * Read the home page of the page's site: one request from the tab (lib/page-fetch.js: same origin, no
 * cookies, redirects followed), for its first HOME_MAX_BYTES. A redirect to another site fails inside
 * the tab and gives no address, so the error says what usually causes it (review item 11).
 * @param {(requests: Object[]) => Promise<Object[]>} fetcher - pageFetcher(tabId)
 * @param {string} pageUrl - the audited page
 * @returns {Promise<HomeSignals>} rejects with a sentence that says why
 */
export async function readHomePage(fetcher, pageUrl) {
  const home = `${new URL(pageUrl).origin}/`;
  const [r] = await fetcher([{ url: home, maxBytes: HOME_MAX_BYTES }]);
  if (!r?.status) {
    throw new Error(r?.error === "Timed out" ? "The request timed out." : "The request failed. A common cause is a home page that redirects to another site, which this tab can't read.");
  }
  if (r.status >= 400) throw new Error(`It answered HTTP ${r.status}.`);
  if (!isHtmlDocument(r.headers?.["content-type"] || "")) throw new Error("It isn't an HTML page.");
  return parseHomeSignals(r.text || "", r.url || home, { headers: r.headers || {}, truncated: !!r.truncated });
}

/** A Content-Type that is a web page, not an image. */
const isWebPage = (type) => /^(text\/html|application\/xhtml\+xml)$/.test(mediaTypeOf(type));

/**
 * What the favicon answers and how big it is, for homeIssues(). A favicon on the page's own origin is
 * requested from the tab for its headers only (status and Content-Type: Google's fetch, not the popup's,
 * decides whether it loads, review item 5); one on another host can't be read from the tab. The popup
 * then draws it once to measure it, when it may load it (lib/export.js's image rule) and it didn't answer
 * an error or a web page. A cut address, a data: one or one that isn't on the web is never requested.
 * @param {HomeSignals} signals
 * @param {{fetcher: Function, pageUrl: string, mayLoad?: (src: string) => boolean,
 *   measure?: ((href: string) => Promise<{w: number, h: number}|null>)|null, stale?: () => boolean}} opts -
 *   stale: the audit is over (Refresh): nothing more is requested or measured
 * @returns {Promise<HomeSignals>} the signals with checked, favicon and measured
 */
export async function faviconFacts(signals, { fetcher, pageUrl, mayLoad = () => false, measure = null, stale = () => false }) {
  const out = { ...signals, checked: true, favicon: null, measured: null };
  const icon = pickFavicon(signals.icons);
  if (!icon || icon.hrefCut || !isSafeHttpUrl(icon.href)) return out;
  let sameOrigin = false;
  try { sameOrigin = new URL(icon.href).origin === new URL(pageUrl).origin; } catch { /* not on this site */ }
  if (sameOrigin) {
    let r = null;
    let error = "";
    try { [r] = await fetcher([{ url: icon.href, body: false }]); } catch (e) { error = e?.message || ""; }
    out.favicon = { href: icon.href, status: r?.status || 0, contentType: cutText(r?.headers?.["content-type"] || "", 100), error: r?.status ? "" : cutText(error || r?.error || "Could not connect", 200) };
    if (stale()) return out;
  }
  const f = out.favicon;
  const drawable = !f || !f.status || (f.status < 400 && !isWebPage(f.contentType));
  if (measure && drawable && mayLoad(icon.href)) {
    const size = await measure(icon.href);
    if (size?.w > 0 && size?.h > 0) out.measured = { href: icon.href, w: size.w, h: size.h };
  }
  return out;
}

/** A single declared size such as "64x32" (an ICO lists several, "any" is none). */
function declaredSize(icon) {
  const sizes = String(icon?.sizes || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const m = sizes.length === 1 ? sizes[0].match(/^(\d{1,5})x(\d{1,5})$/) : null;
  return m ? { w: Number(m[1]), h: Number(m[2]), declared: true } : null;
}

// Control, format (bidi, zero-width) and separator characters: inside Needle's own sentence, a U+202E in
// a robots.txt rule would show the words after it reversed. Shown escaped, as lib/ai-verdict.js does.
const CONTROLS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
// In a name, only the bidi controls (as lib/title-link.js quotes a title): ZWNJ and ZWJ belong to scripts and emoji.
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/** Page text inside Needle's own sentence: at most n code points ("…" when cut), these characters escaped. */
function quote(s, n, chars) {
  const t = String(s ?? "");
  const c = [...t.slice(0, 2 * n).replace(chars, (ch) => encodeURIComponent(ch))];
  return c.length > n || t.length > 2 * n ? `${c.slice(0, n - 1).join("")}…` : c.join("");
}
/** A robots.txt rule is the site's text: quoted to 200 characters at most (as lib/findings.js quotes Bing's). */
const quoteRule = (rule) => quote(rule, 200, CONTROLS);

/**
 * The causes Google's favicon guide names, in this order: the home page blocked, no favicon, the favicon
 * blocked, its answer, its format, then its size. text is what the fold, the result and the finding's
 * title say; tag the fold's word; summary the closed fold's.
 */
const CAUSES = {
  "home-blocked": ({ rule }) => ({ text: "robots.txt blocks Google from the home page", tag: "home page blocked", summary: "home page blocked",
    why: `The rule ${rule} stops Googlebot from crawling the home page, where Google reads the favicon.`,
    fix: "Allow the home page (/) in robots.txt, so Google can read its favicon and site name." }),
  // Read by the check: the HTML as the server sends it, so a link that JavaScript adds isn't in it.
  "missing": ({ checked }) => ({ text: "no favicon", tag: "missing", summary: "no favicon",
    why: `Google can show a site's favicon next to its results. It reads it from a <link> tag on the home page, and ${checked ? "the home page's HTML has none before JavaScript runs" : "this home page has none"}.`,
    fix: 'Add <link rel="icon" href="/favicon.png"> to the home page\'s <head>: a square PNG or ICO, larger than 48×48 px.' }),
  "blocked": ({ rule }) => ({ text: "robots.txt blocks Google from the favicon", tag: "blocked", summary: "favicon blocked",
    why: `The rule ${rule} stops Googlebot-Image from crawling the favicon file.`,
    fix: "Allow the favicon's path in robots.txt." }),
  "no-load": ({ status }) => ({ text: `the favicon doesn't load (HTTP ${status})`, tag: "doesn't load", summary: "favicon doesn't load",
    why: "Google can't show a favicon it can't fetch.",
    fix: "Fix the link's address on the home page, or upload the file there." }),
  "not-image": () => ({ text: "the favicon's address serves a web page", tag: "doesn't load", summary: "favicon doesn't load",
    why: "Its address answers with an HTML page instead of an image, often one that says the file wasn't found.",
    fix: "Fix the link's address on the home page, or upload the file there." }),
  "format": ({ format }) => ({ text: `the favicon's format isn't one Google lists (${format})`, tag: "format", summary: "favicon format",
    why: "Google Search supports favicons in BMP, GIF, ICO, PNG, JPEG, PPM and TIFF.",
    fix: 'Add a PNG or ICO favicon with its own <link rel="icon">.' }),
  "not-square": ({ px }) => ({ text: `the favicon isn't square (${px})`, tag: "not square", summary: "favicon not square",
    why: "Google requires a square favicon.",
    fix: "Use an image as wide as it is high." }),
  "tiny": ({ px }) => ({ text: `the favicon is smaller than 8×8 px (${px})`, tag: "too small", summary: "favicon too small",
    why: "Google requires a favicon of at least 8×8 px, and recommends one larger than 48×48 px.",
    fix: "Use a larger square image, larger than 48×48 px." })
};
const cause = (id, values = {}) => { const c = CAUSES[id](values); return { id, ...c, title: `Home page: ${c.text}` }; };

/** A site name compared as people read it: case, accents and punctuation aside. */
const nameKey = (s) => foldText(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Does name a hold name b: equal, or b as whole words in a (inside it, for a script without spaces)? */
function holds(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return hasNoSpaces(a) || hasNoSpaces(b) ? a.includes(b) : ` ${a} `.includes(` ${b} `);
}
/**
 * Are the WebSite name and og:site_name consistent, as Google asks ("consistent with how you refer to your
 * site in other sources on your home page")? One may hold the other ("Riverside" and "Riverside Bikes |
 * Ghent"), or og:site_name may be one of the alternate names (review item 23).
 */
function consistentNames(website, og, alternates) {
  const a = nameKey(website);
  const b = nameKey(og);
  return holds(a, b) || holds(b, a) || alternates.some((alt) => { const k = nameKey(alt); return holds(k, b) || holds(b, k); });
}

/**
 * What Google's favicon and site-name guides would object to on the home page.
 *  - robots.txt is this site's, as the server check read it: Googlebot for the home page (on a deeper page:
 *    on the home page itself robots-blocked says it); for a favicon on this origin, Googlebot-Image's group,
 *    else Googlebot's, else * (lib/robots.js's fallback crawler; Google lists both tokens for Googlebot Image,
 *    review item 2). A server error, a 429, no answer or too many rules leave it unknown: never blocked,
 *    never allowed, and a note says so.
 *  - "doesn't load" and the format come from the favicon's own answer, the size from the popup's measure
 *    (or a single declared size when it couldn't measure). Under 8×8 px and not square are causes; 48 px
 *    or less is information.
 * @param {HomeSignals} home
 * @param {{pageUrl: string, robotsTxt?: Object|null, now?: Date|number}} opts - robotsTxt: the server
 *   check's (null before it answered)
 * @returns {{noindex: boolean, causes: Array<{id: string, text: string, tag: string, summary: string,
 *   title: string, why: string, fix: string}>, nameMismatch: null|{website: string, og: string},
 *   notes: string[], size: string, small: boolean, ok: boolean}}
 */
export function homeIssues(home, { pageUrl = "", robotsTxt = null, now = new Date() } = {}) {
  const at = new Date(now).getTime();
  const noindex = robotsBlocksIndexing(home.robots || "", at) || robotsBlocksIndexing(home.xRobotsTag || "", at);
  const causes = [];
  const notes = [];
  let robotsNote = "";
  const verdict = (path, ua, fallback = null) => {
    const v = robotsTxt ? robotsPathVerdict(robotsTxt, path, ua, fallback) : undefined;
    if (v === undefined) robotsNote ||= "robots.txt not checked";
    else if (v === null) robotsNote ||= "robots.txt not checked: it couldn't be read";
    else if (v.unchecked) robotsNote ||= "robots.txt not checked: too many rules to check in time";
    return v;
  };

  /** A rule that blocks: the cause, and the rule itself in the fold's row (spec 2.1, "robots.txt: {rule}"). */
  const blockedBy = (id, rule) => { const q = quoteRule(rule); causes.push(cause(id, { rule: q })); notes.push(`robots.txt: ${q}`); };

  if (!isHomePage(pageUrl)) {
    const paths = ["/"];
    try { const u = new URL(home.url); if (u.pathname + u.search !== "/") paths.push(u.pathname + u.search); } catch { /* "/" only */ }
    for (const p of paths) {
      const v = verdict(p, "googlebot");
      if (v?.allowed === false) { blockedBy("home-blocked", v.rule); break; }
    }
  }

  const icon = pickFavicon(home.icons);
  const webIcon = !!icon && !icon.hrefCut && isSafeHttpUrl(icon.href);
  if (!icon) {
    // Google follows a refresh to the page with the favicon; Needle read only the page that redirects.
    if (home.refresh) notes.push(`none on this page, which redirects (${home.refresh.by}); Needle didn't follow it`);
    else if (home.truncated) notes.push("not found in the first 1 MB of the home page");
    else causes.push(cause("missing", { checked: home.source === "check" }));
  } else if (webIcon) {
    let sameOrigin = false;
    try { sameOrigin = new URL(icon.href).origin === new URL(pageUrl).origin; } catch { /* another host */ }
    if (sameOrigin) {
      const u = new URL(icon.href);
      const v = verdict(u.pathname + u.search, "googlebot-image", "googlebot");
      if (v?.allowed === false) blockedBy("blocked", v.rule);
    } else notes.push("on another host: Needle doesn't check that host's robots.txt");
  }

  const f = icon && home.favicon?.href === icon.href ? home.favicon : null;
  const answered = !!f?.status && f.status < 400;
  if (f && !f.status) notes.push(`Needle couldn't request it from this tab (${f.error || "no answer"})`);
  else if (f?.status >= 400) causes.push(cause("no-load", { status: f.status }));
  else if (answered && isWebPage(f.contentType)) causes.push(cause("not-image"));

  const type = answered ? mediaTypeOf(f.contentType) : "";
  if (FAVICON_UNLISTED[type] && !home.icons.some((i) => i !== icon && declaredListed(i))) causes.push(cause("format", { format: FAVICON_UNLISTED[type] }));

  const m = icon && home.measured?.href === icon.href ? home.measured : null;
  // Checked, but neither requested from the tab nor drawn by the popup: nothing about the file is known.
  if (home.checked && webIcon && !f && !m) notes.push("Needle couldn't read its answer or size");
  const size = m || declaredSize(icon);
  if (size) {
    const px = `${size.declared ? "declared as " : ""}${size.w}×${size.h} px`;
    if (size.w !== size.h) causes.push(cause("not-square", { px }));
    if (Math.min(size.w, size.h) < 8) causes.push(cause("tiny", { px }));
  }

  const format = FAVICON_FORMATS[type] || FAVICON_UNLISTED[type] || "";
  if (m && (format === "ICO" || (!format && extensionOf(icon.href) === "ico"))) notes.push("ICO: the size Chrome shows");
  if (robotsNote) notes.push(robotsNote);

  const names = home.names || {};
  const nameMismatch = names.websiteName && names.ogSiteName && !consistentNames(names.websiteName, names.ogSiteName, names.alternateNames || [])
    ? { website: names.websiteName, og: names.ogSiteName } : null;
  const faviconCauses = causes.filter((c) => c.id !== "home-blocked");
  return {
    noindex, causes, nameMismatch, notes,
    size: [m ? `${m.w}×${m.h} px` : "", format].filter(Boolean).join(", "),
    small: !!m && (m.w <= 48 || m.h <= 48),
    ok: !faviconCauses.length && !!icon && (answered || !!m)
  };
}

/** How many problems the findings list for the home page: none while it is noindex. */
export function homeProblems(issues) {
  return issues && !issues.noindex ? issues.causes.length + (issues.nameMismatch ? 1 : 0) : 0;
}

/**
 * The headline under "Check the home page", which it also says: the number of problems, none, or noindex.
 * "No problems found" is good only when the favicon was checked and is fine (issues.ok); when Needle
 * couldn't read it, or found none to read, it is information.
 * @param {ReturnType<typeof homeIssues>} issues
 * @returns {{text: string, kind: "warn"|"good"|"info"}}
 */
export function homeHeadline(issues) {
  if (issues.noindex) return { text: "Home page checked: it is set to noindex", kind: "info" };
  const n = homeProblems(issues);
  return n ? { text: `Home page checked: ${plural(n, "problem")}`, kind: "warn" } : { text: "Home page checked: no problems found", kind: issues.ok ? "good" : "info" };
}

/** A name quoted in a finding: cut to 80 code points, its bidi controls escaped. */
const quoted = (s) => quote(s, 80, BIDI_CONTROLS);

/**
 * The findings of the home page check, for collectFindings: favicon (Technical) with the first cause as
 * its title and every cause as an example when there are more, and site-name (Structured data). Both low,
 * for the whole site, and left out when the home page is noindex, not when this page is (review item 6).
 * @param {{homeSignals?: HomeSignals|null, onpage: Object, tech?: Object|null, now?: Date|number}} input
 */
export function homeFindings({ homeSignals = null, onpage, tech = null, now = new Date() }) {
  if (!homeSignals) return [];
  const r = homeIssues(homeSignals, { pageUrl: onpage?.url || "", robotsTxt: tech?.robotsTxt || null, now });
  if (r.noindex) return [];
  const out = [];
  if (r.causes.length) {
    const [first] = r.causes;
    out.push({ id: "favicon", severity: "low", area: "Technical", title: first.title, why: first.why, fix: first.fix,
      ...(r.causes.length > 1 ? { examples: r.causes.map((c) => c.text) } : {}) });
  }
  if (r.nameMismatch) {
    out.push({ id: "site-name", severity: "low", area: "Structured data", title: "Home page: the site name differs between WebSite data and og:site_name",
      why: `The home page's WebSite structured data says "${quoted(r.nameMismatch.website)}", and its og:site_name says "${quoted(r.nameMismatch.og)}". Google asks for the site name in structured data to be consistent with the other sources on the home page.`,
      fix: "Use the same name in both. Put a second name, such as a short form, in alternateName." });
  }
  return out;
}

/** The home page's origin, for the button's note; "" without an address. */
const originOf = (url) => { try { return new URL(url).origin; } catch { return ""; } };

/**
 * This page's site name and favicon as the preview, the fold under "Title in Google" and the report show
 * them. With `home`, the home page's: "Check the home page" read it, or this is the home page.
 * @param {{onpage: Object|null, home?: HomeSignals|null, robotsTxt?: Object|null, mayLoad?: (src: string) => boolean,
 *   failed?: boolean|string, now?: Date|number}} input - onpage: content.js's page; home: the home page's
 *   signals; robotsTxt: the server check's; mayLoad: may the popup load this image (lib/export.js
 *   mayLoadPageImage for the page); failed: the favicon didn't show in the popup, or the address that
 *   didn't (a muted note, never a finding: the popup isn't Googlebot-Image)
 * @returns {null | {url: string, home: boolean, homeKnown: boolean, checked: boolean, done: boolean,
 *   homeUrl: string, truncated: boolean, host: string, name: string, nameSource: "website"|"og"|"host",
 *   icon: null | {href: string, inHead: boolean, load: "load"|"cut"|"data"|"not-web"|"local", broken: boolean},
 *   failed: boolean, refresh: null|{to: string, by: string}, issues: ReturnType<typeof homeIssues>|null,
 *   check: null|{label: string, note: string, busy: string}}}
 *   home: this page is the home page; homeKnown: the name and favicon are the home page's; checked: read
 *   by the check; done: the favicon was checked; refresh: the home page the check read redirects by
 *   refresh; check: the button the fold offers
 */
export function siteModel({ onpage, home = null, robotsTxt = null, mayLoad = () => false, failed = false, now = new Date() }) {
  if (!onpage) return null;
  let host = "";
  try { host = readableHost(new URL(onpage.url).hostname.replace(/^www\./, "")); } catch { /* no address: no host */ }
  const pageIsHome = isHomePage(onpage.url);
  const { name, source } = displaySiteName(home ? home.names : siteNameSignals(onpage), host);
  const issues = home ? homeIssues(home, { pageUrl: onpage.url, robotsTxt, now }) : null;
  const picked = pickFavicon(home ? home.icons : onpage.icons);
  const broken = !!issues?.causes.some((c) => c.id === "no-load" || c.id === "not-image");
  const icon = picked && { href: picked.href, inHead: picked.inHead !== false, load: faviconLoad(picked, mayLoad), broken };
  const failedNow = !!failed && icon?.load === "load" && (typeof failed !== "string" || failed === icon.href);
  // The button: on a deeper page it reads the home page; on the home page only its favicon is left to ask.
  let check = null;
  if (!pageIsHome && originOf(onpage.url)) {
    // The home page's request goes without cookies; the image the popup draws to measure may carry them.
    check = { label: "Check the home page", note: `Reads ${originOf(onpage.url)}/ from this tab without cookies, before JavaScript runs. Then checks its favicon file and loads it once to measure it.`, busy: "Reading the home page…" };
  } else if (pageIsHome && picked && !picked.hrefCut && isSafeHttpUrl(picked.href) && (originOf(picked.href) === originOf(onpage.url) || mayLoad(picked.href))) {
    check = { label: "Check the favicon", note: "Requests the favicon file, to see how it answers and measure it.", busy: "Checking the favicon…" };
  }
  return {
    url: String(onpage.url || ""), home: pageIsHome, homeKnown: !!home, checked: home?.source === "check", done: !!home?.checked,
    homeUrl: home?.url || "", truncated: !!home?.truncated, host, name, nameSource: source, icon, failed: failedNow,
    refresh: home?.source === "check" ? home.refresh || null : null, issues, check
  };
}
