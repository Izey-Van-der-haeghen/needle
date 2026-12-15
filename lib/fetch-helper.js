import { FETCH_TIMEOUT_MS } from "./constants.js";
import { isLocalUrl, isSafeHttpUrl } from "./url-safety.js";

/**
 * fetch() with one deadline that covers the headers and the body read.
 * Also honours an external AbortSignal (options.signal), e.g. when the popup closes.
 * @param {string} url
 * @param {RequestInit} [options]
 * @param {number} [timeoutMs]
 * @returns {Promise<Response>}
 */
export function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException("Timed out", "TimeoutError")), timeoutMs);
  const external = options.signal;
  if (external) {
    if (external.aborted) ctrl.abort(external.reason);
    else external.addEventListener("abort", () => ctrl.abort(external.reason), { once: true });
  }
  // The timer is not cleared when the headers arrive, so a slow body is cut off too.
  // Aborting after a finished read does nothing.
  return fetch(url, { ...options, signal: ctrl.signal }).catch(e => {
    clearTimeout(timer);
    throw e;
  });
}

/** How far a <meta charset> may sit in a page, as in the browser's prescan. */
const SNIFF_BYTES = 1024;

/** A decoder for a label; an unknown label is UTF-8, as in lib/page-fetch.js. UTF-16 in a meta tag means UTF-8 (HTML). */
function decoderFor(label) {
  const name = /^utf-16/i.test(label || "") ? "utf-8" : label || "utf-8";
  try { return new TextDecoder(name); } catch { return new TextDecoder("utf-8"); }
}

/** The charset of a Content-Type header ("text/html; charset=windows-1252"), or "". */
function charsetOf(contentType) {
  return (String(contentType || "").match(/charset\s*=\s*["']?([^;"'\s]+)/i) || [])[1] || "";
}

/**
 * The charset label of a file's Content-Type as On-page reads it: pageFetchAll in lib/page-fetch.js, which
 * runs in the tab and so keeps its own copy of this line (change both together). It is what follows
 * "charset=" up to ";" or white space, quotes included: a quoted label ('charset="iso-8859-1"') or one after
 * a space is no label TextDecoder knows, and the file is read as UTF-8 (tests/fetch-helper-1.1.0.test.js).
 */
function fileCharsetOf(contentType) {
  return (String(contentType || "").match(/charset=([^;\s]+)/i) || [])[1] || "";
}

/** The encoding a byte order mark at the start of these bytes names, or "" (WHATWG Encoding, "decode"). */
function bomEncoding(b) {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return "utf-8";
  if (b[0] === 0xfe && b[1] === 0xff) return "utf-16be";
  if (b[0] === 0xff && b[1] === 0xfe) return "utf-16le";
  return "";
}

/** The charset a page declares in <meta charset> or <meta http-equiv … content="…; charset=…"> in these bytes, or "". */
function metaCharset(bytes) {
  // Read as windows-1252: every byte is one character, and the ASCII of the tags stays as it is.
  const head = new TextDecoder("windows-1252").decode(bytes.subarray(0, SNIFF_BYTES));
  return (head.match(/<meta\s[^>]*?charset\s*=\s*["']?\s*([A-Za-z0-9_:.+-]+)/i) || [])[1] || "";
}

/**
 * Read a response body as text, stopping after maxBytes.
 * @param {Response} response
 * @param {number} maxBytes
 * @param {string|null} [charset="utf-8"] - the label to decode with (an unknown one is UTF-8); "" or null: the
 *   page's own <meta charset> in its first 1,024 bytes, else UTF-8. A byte order mark wins over both, as in
 *   browsers, and is not part of the text.
 * @param {{sniff?: boolean}} [opts] - sniff false: a file, not a page. It is decoded as On-page decodes one
 *   (lib/page-fetch.js): with the label, else UTF-8; no byte order mark or meta tag changes that, and TextDecoder
 *   drops only a mark of its own encoding.
 * @returns {Promise<{text: string, truncated: boolean}>}
 */
export async function readTextCapped(response, maxBytes, charset = "utf-8", { sniff = true } = {}) {
  if (!response.body?.getReader) {
    const t = await response.text();
    return { text: t.slice(0, maxBytes), truncated: t.length > maxBytes };
  }
  const reader = response.body.getReader();
  let decoder = null;
  if (!sniff) { try { decoder = new TextDecoder(charset || "utf-8"); } catch { decoder = new TextDecoder("utf-8"); } }
  // The first bytes wait until a byte order mark (3 bytes) and, without a charset, the meta tag can be read in them.
  const wait = charset ? 3 : SNIFF_BYTES;
  let first = [];
  let text = "";
  let bytes = 0;
  const sniffed = () => {
    const all = new Uint8Array(first.reduce((n, c) => n + c.byteLength, 0));
    let at = 0;
    for (const c of first) { all.set(c, at); at += c.byteLength; }
    const bom = bomEncoding(all);
    // TextDecoder drops the mark of its own encoding (ignoreBOM is false).
    decoder = bom ? new TextDecoder(bom) : decoderFor(charset || metaCharset(all));
    text += decoder.decode(all, { stream: true });
    first = [];
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (decoder) text += decoder.decode(value, { stream: true });
    else {
      first.push(value);
      if (bytes >= wait || bytes >= maxBytes) sniffed();
    }
    if (bytes >= maxBytes) {
      try { await reader.cancel(); } catch {}
      return { text: text + decoder.decode(), truncated: true };
    }
  }
  if (!decoder) sniffed();
  return { text: text + decoder.decode(), truncated: false };
}

/** The headers the rules for a page read (X-Robots-Tag, a canonical in Link, Refresh), and Retry-After for a 429 or 503. */
const PAGE_HEADERS = ["content-type", "x-robots-tag", "link", "refresh", "retry-after"];
/** One header value is cut here: a server decides how long it is. */
const HEADER_MAX = 8192;
/** A page, as On-page tells one (popup-helpers.js isHtmlDocument, not imported: the service worker loads this file). */
const HTML_TYPE = /^(text\/html|application\/xhtml\+xml)\b/i;

/**
 * One page from the extension page (the popup), the way a list of pages loads them: without cookies,
 * following redirects, past the browser's HTTP cache (no-store, as On-page's server check in lib/page-fetch.js,
 * so a fix made since the last run shows), with a deadline for the headers and body together, and an external Stop. The
 * result has lib/page-fetch.js's FetchResult shape, so readRobots and rawSnapshot read it, plus a state
 * when the page wasn't read:
 *  - "local": a local or private-network address, never requested (unless allowLocal, for a local tab);
 *  - "local-redirect": it redirected to one; the body is cancelled, nothing is read;
 *  - "other-site": sameSite(finalUrl) said no after a redirect; the body is cancelled;
 *  - "timeout", "aborted" (the signal), "failed" (no answer).
 * A 429, a 503 or a file that isn't an HTML page (a feed, a sitemap, a PDF) keeps its status and headers,
 * without its body (anyType: any file is read, for robots.txt, and decoded as On-page decodes it: the header's
 * charset label as pageFetchAll reads it (fileCharsetOf), else UTF-8, so a UTF-16 robots.txt has no rules in
 * the list either).
 * @param {string} url
 * @param {{signal?: AbortSignal, timeoutMs?: number, maxBytes?: number, allowLocal?: boolean,
 *          sameSite?: ((finalUrl: string) => boolean)|null, anyType?: boolean}} [opts]
 * @returns {Promise<import("./page-fetch.js").FetchResult & {state?: string}>}
 */
export async function fetchPageText(url, { signal, timeoutMs = 15_000, maxBytes = 2 * 1024 * 1024, allowLocal = false, sameSite = null, anyType = false } = {}) {
  const start = Date.now();
  const fail = (state, error) => ({ ok: false, status: 0, url, redirected: false, headers: {}, text: "", truncated: false, ms: Date.now() - start, error, state });
  const failure = (e) => (signal?.aborted ? fail("aborted", "Stopped")
    : e?.name === "TimeoutError" ? fail("timeout", `No answer within ${Math.round(timeoutMs / 1000)} seconds`)
      : fail("failed", e?.message || "Could not connect"));
  if (!isSafeHttpUrl(url)) return fail("failed", "Not a web address");
  if (!allowLocal && isLocalUrl(url)) return fail("local", "Local and private-network addresses are not fetched.");
  if (signal?.aborted) return fail("aborted", "Stopped");
  let r;
  try {
    r = await fetchWithTimeout(url, { credentials: "omit", redirect: "follow", cache: "no-store", signal }, timeoutMs);
  } catch (e) {
    return failure(e);
  }
  const finalUrl = r.url || url;
  const headers = {};
  for (const name of PAGE_HEADERS) {
    const v = r.headers?.get?.(name);
    if (v) headers[name] = v.slice(0, HEADER_MAX);
  }
  const base = { ok: r.ok, status: r.status, url: finalUrl, redirected: !!r.redirected, headers, text: "", truncated: false };
  const unread = async (state) => {
    try { await r.body?.cancel(); } catch {}
    return { ...base, ms: Date.now() - start, ...(state && { state }) };
  };
  if (!allowLocal && isLocalUrl(finalUrl)) return unread("local-redirect");
  if (sameSite && !sameSite(finalUrl)) return unread("other-site");
  const type = headers["content-type"] || "";
  if (r.status === 429 || r.status === 503 || (!anyType && type && !HTML_TYPE.test(type))) return unread();
  try {
    const { text, truncated } = await readTextCapped(r, maxBytes, anyType ? fileCharsetOf(type) : charsetOf(type), { sniff: !anyType });
    return { ...base, text, truncated, ms: Date.now() - start };
  } catch (e) {
    return failure(e);
  }
}
