/**
 * Is a URL listed in the site's sitemaps? Follows sitemap indexes, reading
 * at most `maxFiles` files, and compares URLs without #fragment, trailing slash
 * or host case. Reads every format Google accepts: XML sitemaps and indexes,
 * RSS 2.0 (and mRSS), Atom 1.0 and text files with one URL per line.
 */

import { urlKey } from "./urls.js";
import { routedFetcher } from "./fetch-router.js";
import { fmtNum, plural } from "./popup-helpers.js";

// The shared URL key (no #fragment, no trailing slash on the path, host in lower case).
const norm = (u) => urlKey(String(u || "").trim()) || String(u || "").trim();
/**
 * A sitemap address as fetch() in the tab reads it, resolved against base: "//10.0.0.1/s.xml" and
 * "\\10.0.0.1\s.xml" name another host. "" when it doesn't parse: a file that can't be read.
 */
const resolve = (u, base) => {
  try { return new URL(u, base).href; } catch {}
  try { return new URL(u).href; } catch { return ""; }
};

const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * Decode the five XML entities and numeric character references (&#39; &#x27;), in one pass,
 * so "&amp;lt;" stays "&lt;". Also enough for URLs in HTML attributes.
 * @param {string} s
 * @returns {string}
 */
export function decodeEntities(s) {
  return String(s || "").replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e[0] !== "#") return XML_ENTITIES[e];
    const cp = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    try { return String.fromCodePoint(cp); } catch { return m; }
  });
}

/**
 * The elements with this name and their text, from a CDATA section or plain text. "[" and "]"
 * are ordinary characters in both, as in "?filter[color]=red". A URL has no "<", so each try
 * reads no further than the next "<", and the text is taken whole and trimmed afterwards. The work
 * grows with the file and no faster: unclosed tags, CDATA sections or long runs of spaces can't
 * make this slow.
 * @param {string} xml
 * @param {string} name - "loc" or "link"
 * @returns {string[]} trimmed, entities decoded, empty ones left out
 */
function elementTexts(xml, name) {
  const re = new RegExp(`<${name}[^<>]*>(?:\\s*<!\\[CDATA\\[([^<]*?)\\]\\]>\\s*|([^<]*))</${name}>`, "gi");
  return [...String(xml || "").matchAll(re)].map((m) => decodeEntities((m[1] ?? m[2]).trim())).filter(Boolean);
}

/**
 * The elements with this name, whole, as text.matchAll(/<name[\s>][\s\S]*?<\/name>/gi) finds them.
 * An opener after the last end tag can't match, and the regex would try each one to the end of the
 * file: thousands of unclosed <item>s took minutes. So the search stops at the last end tag, found
 * in the text itself (a lower-cased copy can be longer: "İ" becomes two characters), and the work
 * grows with the file and no faster.
 * @param {string} text
 * @param {"item"|"entry"} name
 * @returns {string[]}
 */
function wholeElements(text, name) {
  const close = new RegExp(`</${name}>`, "gi");
  let end = 0;
  while (close.exec(text)) end = close.lastIndex;
  return [...text.slice(0, end).matchAll(new RegExp(`<${name}[\\s>][\\s\\S]*?</${name}>`, "gi"))].map((m) => m[0]);
}

/** Pull <loc> values out of a sitemap or sitemap index. */
export function readLocs(xml) {
  return elementTexts(xml, "loc");
}

/**
 * What kind of sitemap a fetched file is:
 *   "index" (sitemap index), "urlset" (XML sitemap), "rss" (RSS 2.0 or mRSS), "atom" (Atom 1.0),
 *   "text" (a .txt or .txt.gz file, or a text/plain one, of URLs, one per line),
 *   "gzip" (a file that is still compressed: it arrived undecoded and wasn't unpacked, or was compressed twice),
 *   null for anything else, such as an HTML page or an empty answer.
 * @param {string} text
 * @param {string} [url]
 * @param {string} [contentType]
 * @param {{unpacked?: boolean}} [opts] - unpacked: the text was unpacked from gzip, so the Content-Type and
 *   the ".gz" in the address describe the packed file, not this text
 * @returns {"index"|"urlset"|"rss"|"atom"|"text"|"gzip"|null}
 */
export function sitemapKind(text, url = "", contentType = "", { unpacked = false } = {}) {
  const t = String(text || "").replace(/^\uFEFF/, "");
  const path = (() => { try { return new URL(url).pathname; } catch { return ""; } })();
  if (/<sitemapindex[\s>]/i.test(t)) return "index";
  if (/<urlset[\s>]/i.test(t)) return "urlset";
  const head = t.slice(0, 2048);
  const html = /<html[\s>]/i.test(head);
  if (!html && /<rss[\s>]/i.test(head) && /<channel[\s>]/i.test(t)) return "rss";
  if (!html && /<feed[\s>][^>]*http:\/\/www\.w3\.org\/2005\/Atom/i.test(head)) return "atom";
  // Gzip starts with the bytes 1F 8B; decoded as text, 8B comes out as U+FFFD (or "‹" in windows-1252).
  // eslint-disable-next-line no-control-regex -- 0x1F 0x8B: the gzip magic bytes, as text decoding leaves them
  if (/^\x1f[\uFFFD\x8B\u2039]/.test(t)) return "gzip";
  // sitemaps.org: "you may compress your Sitemap text file using gzip".
  if (/\.txt(\.gz)?$/i.test(path) || (!unpacked && /text\/plain/i.test(contentType))) {
    const lines = t.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => /^https?:\/\/\S+$/i.test(l))) return "text";
  }
  // Said to be compressed, and not readable as text: an empty answer is no compressed file.
  if (!unpacked && t.trim() && (/gzip/i.test(contentType) || (/\.gz$/i.test(path) && !/^\s*</.test(t)))) return "gzip";
  return null;
}

/**
 * The URLs a sitemap file lists (for an index: the sitemaps it lists).
 * @param {string} text
 * @param {ReturnType<typeof sitemapKind>} kind
 * @returns {string[]}
 */
export function sitemapEntries(text, kind) {
  const t = String(text || "");
  if (kind === "index" || kind === "urlset") return readLocs(t);
  if (kind === "rss") {
    // Each <item>'s <link>; the channel's own <link> is the site, not a listed page.
    return wholeElements(t, "item")
      .map((item) => elementTexts(item, "link")[0])
      .filter(Boolean);
  }
  if (kind === "atom") {
    // Each <entry>'s page link: the <link> without rel, or with rel="alternate".
    return wholeElements(t, "entry").map((entry) => {
      const links = [...entry.matchAll(/<link\b[^>]*>/gi)].map((l) => l[0]);
      const page = links.find((l) => !/\brel\s*=/i.test(l) || /\brel\s*=\s*["']?alternate["'\s/>]/i.test(l));
      return page?.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find((v) => v != null);
    }).filter(Boolean).map(decodeEntities);
  }
  if (kind === "text") return t.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
  return [];
}

/**
 * Why a sitemap file couldn't be read:
 * - otherHost: on another site, which the tab can't read (counted only without crossFetcher: with access, such a
 *   file failed for another reason);
 * - compressed: compressed, and Needle couldn't unpack it;
 * - local: a local-network address named by a public site, not requested;
 * - redirectLocal: requested, but it redirected into the local network, so the answer was dropped;
 * - notWeb: not a web address (ftp:, or one that doesn't parse), not requested;
 * - httpError: answered with an HTTP error (401, 404, 500 …);
 * - notSitemap: answered, but with something else, such as an HTML page or an empty file;
 * - noAnswer: no answer (a timeout, or a connection that failed).
 * @typedef {"otherHost"|"compressed"|"local"|"redirectLocal"|"notWeb"|"httpError"|"notSitemap"|"noAnswer"} UnreadCause
 */

/**
 * @typedef {Object} SitemapSearch
 * @property {boolean} found
 * @property {string|null} sitemap - the file that lists the page
 * @property {number} filesRead - files requested, or counted as unreadable without a request
 * @property {number} unread - files that couldn't be read at all (see unreadBy)
 * @property {Partial<Record<UnreadCause, number>>} unreadBy - the unread files by cause; causes with none are left out
 * @property {number} [httpStatus] - the first HTTP error status, when there was one
 * @property {number} partial - files cut off at 10 MB: read in part, so the page may be in the part not read
 * @property {number} [skipped] - when not found: files listed (by robots.txt or an index) that weren't read,
 *   because Needle stops after maxFiles; the page may be in one of them. Left out when there are none
 * @property {boolean} complete - every file was read whole, and none is left
 * @property {boolean} unreadable - none could be read at all
 */

/**
 * @param {string} pageUrl
 * @param {string[]} startUrls - sitemaps from robots.txt, or /sitemap.xml
 * @param {(reqs: Array<{url: string, maxBytes?: number}>) => Promise<Array<{ok: boolean, status: number, text?: string, headers?: Record<string, string>}>>} fetcher
 *   the tab's fetcher (lib/page-fetch.js)
 * @param {{maxFiles?: number, crossFetcher?: Function|null}} [opts] - crossFetcher: reads files on another
 *   site (lib/fetch-router.js extensionFetcher), given only when the user granted access to websites
 * @returns {Promise<SitemapSearch>}
 */
export async function findInSitemaps(pageUrl, startUrls, fetcher, { maxFiles = 15, crossFetcher = null } = {}) {
  const target = norm(pageUrl);
  const origin = (() => { try { return new URL(pageUrl).origin; } catch { return ""; } })();
  // As in the server check: a local-network sitemap is requested only when the page is local too.
  const route = routedFetcher({ inPage: fetcher, extension: crossFetcher, origin, pageUrl });
  // Sitemap lines are read from the site's root, as robots.txt names them: "sitemap.xml" is /sitemap.xml on any page.
  const queue = [...new Set(startUrls.map((u) => resolve(u, origin ? `${origin}/robots.txt` : pageUrl)))];
  const seen = new Set();
  let filesRead = 0;
  let unreadCount = 0;
  let partial = 0;
  let httpStatus = 0;
  /** @type {Partial<Record<UnreadCause, number>>} */
  const unreadBy = {};
  /** @param {UnreadCause} cause */
  const unread = (cause) => { unreadCount++; unreadBy[cause] = (unreadBy[cause] || 0) + 1; };
  const result = (found, sitemap) => {
    // Files still queued at the limit, each once: an address listed twice, or one already read, isn't left over.
    const skipped = found ? 0 : new Set(queue.filter((u) => !seen.has(u))).size;
    return { found, sitemap, filesRead, unread: unreadCount, partial,
      complete: found || (skipped === 0 && unreadCount === 0 && partial === 0), unreadable: !found && filesRead > 0 && unreadCount === filesRead,
      unreadBy: { ...unreadBy }, ...(httpStatus ? { httpStatus } : {}), ...(skipped ? { skipped } : {}) };
  };
  const REFUSED = { local: "local", redirect: "redirectLocal", web: "notWeb" };
  while (queue.length && filesRead < maxFiles) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    filesRead++;
    // An address that doesn't parse is a file that can't be read.
    if (!url) { unread("notWeb"); continue; }
    const [r] = await route([{ url, maxBytes: 10 * 1024 * 1024, unpack: true, maxUnpackedBytes: 10 * 1024 * 1024 }]);
    if (r?.refused) { unread(REFUSED[r.refused] || "noAnswer"); continue; }
    if (r?.unpackError) { unread("compressed"); continue; }
    if (!r?.status) {
      // No answer from another site: the tab may not read it (CORS). With access, it failed for another reason.
      unread(!crossFetcher && new URL(url).origin !== origin ? "otherHost" : "noAnswer");
      continue;
    }
    if (!r.ok) { httpStatus ||= r.status; unread("httpError"); continue; }
    const kind = r.text ? sitemapKind(r.text, url, r.headers?.["content-type"], { unpacked: !!r.unpacked }) : null;
    if (kind === "gzip") { unread("compressed"); continue; }
    // Some servers answer 200 with an HTML page, or with nothing.
    if (!kind) { unread("notSitemap"); continue; }
    const locs = sitemapEntries(r.text, kind);
    if (kind === "index") queue.push(...locs.map((l) => resolve(l, url)).filter((l) => !seen.has(l)));
    else if (locs.some((l) => norm(l) === target)) return result(true, url);
    // Cut off at 10 MB: read in part, and the page may be in the part that wasn't read.
    if (r.truncated) partial++;
  }
  return result(false, null);
}

const SITEMAP_FILES = (n) => `${n} sitemap file${n === 1 ? "" : "s"}`;

/** Each cause of an unread file, in the order the hint counts them, with its words in that count. */
const UNREAD_WORDS = [
  ["otherHost", "on another site"],
  ["compressed", "compressed and not unpacked"],
  ["local", "on your local network"],
  ["redirectLocal", "redirected to your local network"],
  ["notWeb", "not a web address"],
  ["httpError", "with an HTTP error"],
  ["notSitemap", "not a sitemap"],
  ["noAnswer", "with no answer"]
];

/** The hint when the one sitemap file couldn't be read, by cause. */
const ONE_UNREAD = {
  otherHost: () => "The sitemap is on another site. Needle can read it with access to websites.",
  compressed: () => "The sitemap is compressed, and Needle couldn't unpack it. Open it in a tab to check it.",
  local: () => "The sitemap is on your local network, which search engines can't reach. Needle doesn't request it from a public page.",
  redirectLocal: () => "The sitemap redirects to your local network, which search engines can't reach. Needle doesn't read the answer.",
  notWeb: () => "The sitemap's address isn't a web address, so Needle didn't request it.",
  httpError: (r) => `The sitemap answered with an error (HTTP ${r.httpStatus}). Open it in a tab to check it.`,
  notSitemap: () => "The file at the sitemap's address isn't a sitemap (an HTML page or an empty file, for example). Open it in a tab to check it.",
  noAnswer: () => "The sitemap did not answer. Open it in a tab to check it."
};

/**
 * The result line of "Is this page in the sitemap?": the tag's words and kind, the muted note after it, and the
 * sentence a screen reader hears, which says the tag's words. "not listed" only when no file was left unread at
 * Needle's limit of files: then the page may be in one it didn't read, so the line says how many more there are.
 * @param {SitemapSearch} r
 * @returns {{tag: string, kind: "good"|"warn"|"neutral", note: string, said: string}}
 */
export function sitemapCheckLine(r) {
  if (r.unreadable) return { tag: "could not read the sitemap", kind: "neutral", note: "", said: "Could not read the sitemap" };
  if (r.found) return { tag: "listed", kind: "good", note: "", said: "This page is listed in the sitemap" };
  const files = plural(r.filesRead, "sitemap file");
  if (r.skipped) {
    const note = [`${fmtNum(r.skipped)} more ${r.skipped === 1 ? "wasn't" : "weren't"} read (Needle's limit)`,
      r.unread && `${fmtNum(r.unread)} could not be read`, r.partial && `${fmtNum(r.partial)} read in part`].filter(Boolean).join(", ");
    return { tag: `not found in the first ${files}`, kind: "neutral", note, said: `This page was not found in the first ${files}` };
  }
  const note = r.complete ? `checked ${files}`
    : r.unread ? `${fmtNum(r.unread)} of ${files} could not be read`
    // Cut off at 10 MB: read in part (the hint says so).
    : `checked ${files}${r.partial === r.filesRead ? " in part" : `, ${fmtNum(r.partial)} in part`}`;
  return { tag: "not listed", kind: "warn", note, said: "This page is not listed in the sitemap" };
}

/**
 * The hint under the result of "Is this page in the sitemap?": that Needle stopped at its limit of files, why
 * files couldn't be read, and whether access to websites would let Needle read them.
 * @param {SitemapSearch} r
 * @returns {{text: string, offerAccess: boolean}}
 */
export function sitemapCheckHint(r) {
  const by = r.unreadBy || {};
  const offerAccess = (by.otherHost || 0) > 0;
  const limit = !r.found && r.skipped
    ? `Needle stops after ${plural(r.filesRead, "sitemap file")}, and ${fmtNum(r.skipped)} more ${r.skipped === 1 ? "is" : "are"} listed, so this page may be in one it didn't read.`
    : "";
  if (!r.unreadable) {
    const part = !r.partial ? ""
      : r.partial === 1 ? " Needle read only the first 10 MB of one sitemap file, and this page isn't in that part."
      : ` Needle read only the first 10 MB of ${SITEMAP_FILES(r.partial)}, and this page isn't in those parts.`;
    return { text: `${limit || "Pages you want in Google belong in the sitemap."}${part}${offerAccess ? " Needle can read sitemaps on another site with access to websites." : ""}`, offerAccess };
  }
  const causes = UNREAD_WORDS.filter(([cause]) => by[cause]);
  const more = limit ? ` ${limit}` : "";
  if (causes.length === 1 && r.unread === 1) return { text: `${ONE_UNREAD[causes[0][0]](r)}${more}`, offerAccess };
  return {
    text: `Needle couldn't read ${SITEMAP_FILES(r.unread)}: ${causes.map(([cause, what]) => `${by[cause]} ${what}`).join(", ")}.${offerAccess ? " Needle can read the ones on another site with access to websites." : ""}${more}`,
    offerAccess
  };
}
