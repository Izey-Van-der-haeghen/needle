import { formatAge } from "./cache.js";
import { readableHost } from "./idn.js";

/**
 * Escape text for HTML (element content and quoted attributes).
 * For URLs in href/src also check isSafeHttpUrl.
 * @param {*} s
 * @returns {string}
 */
export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

const SYMBOLS = { good: "✓", warn: "!", bad: "✗" };

/**
 * A status label. The text is escaped, and good/warn/bad carry a symbol so
 * the meaning never rests on colour alone.
 * @param {string|number} text
 * @param {"good"|"warn"|"bad"|"neutral"|"info"} [kind="neutral"] - info: for information only, nothing to fix
 * @returns {string} HTML
 */
export function tag(text, kind = "neutral") {
  const sym = SYMBOLS[kind];
  return `<span class="tag ${kind}">${sym ? `<span class="tag-sym" aria-hidden="true">${sym}</span>` : ""}${escapeHtml(text)}</span>`;
}

/**
 * A label/value row.
 * @param {string} labelHtml - already safe HTML
 * @param {string} valueHtml - already safe HTML
 * @returns {string} HTML
 */
export function row(labelHtml, valueHtml) {
  return `<div class="row"><div class="k">${labelHtml}</div><div class="v">${valueHtml ?? "—"}</div></div>`;
}

let measureCtx;
const getMeasureCtx = () => {
  if (measureCtx === undefined) {
    try { measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null; } catch { measureCtx = null; }
  }
  return measureCtx;
};

/**
 * Pixel width of text in a font, measured with canvas.
 * @param {string} text
 * @param {string} [font="20px Arial"]
 * @returns {number}
 */
export function pixelWidth(text, font = "20px Arial") {
  const ctx = getMeasureCtx();
  if (!text || !ctx) return 0;
  ctx.font = font;
  return Math.ceil(ctx.measureText(text).width);
}

// The snippet widths live in lib/snippet.js (no DOM there), shared with findings and the score.
export { SNIPPET } from "./snippet.js";
import { cwvStatus } from "./labels.js";

/**
 * Status label for a pixel width.
 * @param {number} px
 * @param {number} ideal
 * @param {number} max - truncation point
 * @returns {string} HTML
 */
export function pixelTag(px, ideal, max) {
  const v = snippetWidthVerdict(px, ideal, max);
  return tag(v.label, v.kind);
}

/**
 * The verdict for a title or description width, the one rule the popup card and the report share.
 * @param {number} px
 * @param {number} ideal
 * @param {number} max - truncation point
 * @returns {{label: string, kind: "good"|"warn"|"bad"|"info"}}
 */
export function snippetWidthVerdict(px, ideal, max) {
  if (px === 0) return { label: "0 px", kind: "bad" };
  if (px > max) return { label: `${px} px, cut off`, kind: "warn" };
  // Between ideal and max it still fits: worth knowing, nothing to fix.
  if (px > ideal) return { label: `${px} px, near the limit`, kind: "info" };
  if (px < ideal * 0.5) return { label: `${px} px, short`, kind: "warn" };
  return { label: `${px} px`, kind: "good" };
}

/**
 * Status label for a character count.
 * @param {number} count
 * @param {number} idealMin
 * @param {number} idealMax
 * @param {number} [hardMax]
 * @param {boolean} [widthKnown] - the pixel width was measured: it gives the verdict (Google cuts by
 *   pixels), so the count is shown as information only
 * @returns {string} HTML
 */
export function charTag(count, idealMin, idealMax, hardMax, widthKnown = false) {
  if (count === 0) return tag("empty", "bad");
  const chars = plural(count, "character");
  if (widthKnown) return tag(chars, "info");
  if (hardMax && count > hardMax) return tag(`${chars}, too long`, "bad");
  if (count > idealMax) return tag(`${chars}, long`, "warn");
  if (count < idealMin) return tag(`${chars}, short`, "warn");
  return tag(chars, "good");
}

/**
 * Bytes as kilobytes, or as bytes under 1 KB: a 42-byte placeholder image is not "0.0 KB".
 * @param {number} b
 * @returns {string} e.g. "12.4 KB", "43 bytes", or "—" when unknown
 */
export function fmtKB(b) {
  if (!b) return "—";
  if (b < 1024) return plural(b, "byte");
  // 12,937.0 KB, with thousands separators as everywhere else
  return `${(b / 1024).toLocaleString("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`;
}

/**
 * Text as a part of a file name: letters, marks and digits in any script, and one dash for
 * everything else. Latin letters lose their accents (vélo → velo). Other scripts keep their
 * marks, because there the mark is part of the word (バイク, साइकिल, ซ่อม). Korean stays in its
 * composed form (NFC). The cut counts characters as people see them, so a syllable is never
 * split. "" when nothing is left, as for an emoji.
 * @param {string} text
 * @param {number} max - the most characters to keep
 * @returns {string}
 */
export function fileSlug(text, max) {
  const slug = String(text ?? "").normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1").normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  const chars = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(slug)].slice(0, max);
  return chars.map((c) => c.segment).join("").replace(/-+$/, "");
}

/** The page's path for a file name ("-fr-fietsen"), so pages of one site don't share a report name. */
export function pathSlug(url) {
  try {
    const slug = fileSlug(decodeURI(new URL(url).pathname), 40);
    return slug ? `-${slug}` : "";
  } catch { return ""; }
}

// Characters that can't be seen, are blank or change the reading direction, the space, and the
// lock emoji. Shown as they are, they could make an address read as another one, or as two
// words. These are the characters Chromium keeps escaped in its address bar (net/base/escape.cc).
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u0020\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\u2800\u{1F50F}\u{1F510}\u{1F512}\u{1F513}]/gu;

/**
 * Text with those characters shown escaped (%E2%80%AE), as displayUrl shows them: inside Needle's own sentence, a
 * U+202E would turn the words after it around. keepSpaces: the space stays a space.
 * @param {string} text
 * @param {{keepSpaces?: boolean}} [opts]
 */
export function escapeHidden(text, { keepSpaces = false } = {}) {
  return String(text ?? "").replace(HIDDEN, (ch) => (keepSpaces && ch === " " ? ch : encodeURIComponent(ch)));
}

// The start of an address up to its path: the scheme, "//" and the host with any user and port.
const AUTHORITY = /^((?:[a-z][a-z\d+.-]*:)?\/\/)([^/?#]*)/i;

/** The address with a punycode host shown readable (lib/idn.js). */
function withReadableHost(address) {
  const m = AUTHORITY.exec(address);
  if (!m || !/xn--/i.test(m[2])) return address;
  const at = m[2].lastIndexOf("@");
  return `${m[1]}${m[2].slice(0, at + 1)}${readableHost(m[2].slice(at + 1))}${address.slice(m[0].length)}`;
}

/**
 * An address as people read it: percent-escapes of letters decoded (Région, not R%C3%A9gion),
 * and a punycode host decoded (bücher.example, not xn--bcher-kva.example) unless its letters
 * could mislead (see lib/idn.js). For display only; links, copies and comparisons keep the raw
 * address. Escapes that mean something in a URL (%2F, %3F, %23 …) stay as they are, and so do
 * %25 ("%") and %20 (the space), as in Chrome's address bar. A hidden character (U+202E, a
 * zero-width space, a no-break space, a Hangul filler, a lock emoji …) is shown escaped,
 * whether the address had it escaped or not; the rest of the address is still decoded.
 * @param {string} url
 * @returns {string}
 */
export function displayUrl(url) {
  const raw = String(url ?? "");
  // Decoded around each %25: as "%", "%2541" would read as an escape of "A".
  const read = raw.split(/%25/).map((part) => { try { return decodeURI(part); } catch { return part; } }).join("%25");
  return escapeHidden(withReadableHost(read));
}

/**
 * "Saved 5 min ago · Refresh" line for cached results.
 * @param {number|null} age - ms since the result was saved; 0/null = fresh
 * @param {string|null} refreshKind - value for data-refresh on the button
 * @returns {string} HTML
 */
export function cachedBanner(age, refreshKind, { always = false, now = new Date() } = {}) {
  if (!age && !always) return "";
  // A fresh audit says when it was made: in the side panel it can stay open while the page changes.
  const when = age ? (formatAge(age) === "just now" ? "Saved just now" : `Saved result from ${formatAge(age)}`) : `Audited at ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  return `<div class="cached-banner">
    <span>${escapeHtml(when)}</span>
    ${refreshKind ? `<button type="button" class="link-btn" data-refresh="${escapeHtml(refreshKind)}">Refresh</button>` : ""}
  </div>`;
}

/**
 * Label for a Core Web Vitals category from CrUX.
 * @param {string} category - FAST, AVERAGE or SLOW
 * @returns {string} HTML
 */
export function cwvTag(category) {
  return tag(...cwvStatus(category));
}

/**
 * Relative time.
 * @param {number} ts - timestamp in ms
 * @returns {string}
 */
export function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return `on ${localDate(new Date(ts))}`;
}

/** Numbers with thousands separators, English style. */
export function fmtNum(n) {
  return n == null || Number.isNaN(Number(n)) ? "—" : Number(n).toLocaleString("en");
}

/**
 * Text from the page, escaped, in its own direction: Arabic or Hebrew after one of Needle's labels
 * keeps its punctuation on its own side. The fallback (HTML) when there is no text.
 * @param {string} text
 * @param {string} [fallback]
 * @returns {string}
 */
export function pageText(text, fallback = "") {
  return text ? `<bdi>${escapeHtml(text)}</bdi>` : fallback;
}

/**
 * One "Fix this first" example, in the popup and the report. For a heading ("H3 Text") the
 * heading's text is page text, so it goes in <bdi>.
 * @param {string} example
 * @param {{kind?: string, text?: string}} [target]
 * @returns {string}
 */
export function exampleHtml(example, target) {
  const e = String(example);
  const text = target?.kind === "heading" ? String(target.text ?? "") : "";
  if (!text || !e.endsWith(text)) return escapeHtml(e);
  return `${escapeHtml(e.slice(0, e.length - text.length))}${pageText(text)}`;
}

/**
 * A count with its noun, singular for exactly 1: "1 word", "1,200 words", "3 properties".
 * One helper for the popup, the findings and the report.
 * @param {number} n
 * @param {string} one - the singular
 * @param {string} [many] - the plural, when it isn't one + "s"
 * @returns {string}
 */
export function plural(n, one, many = `${one}s`) {
  return `${fmtNum(n)} ${Number(n) === 1 ? one : many}`;
}

/**
 * One spreadsheet cell for a copied table. Page text that starts with = + - @
 * would run as a formula when pasted, so it gets a leading apostrophe.
 * @param {*} v
 * @returns {string}
 */
export function sheetCell(v) {
  const s = String(v ?? "").replace(/[\t\r\n]+/g, " ");
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

/**
 * Text from a page as one Markdown table cell or line, for the Markdown that Compare, the list of pages and the
 * release check copy: no table break, no raw HTML, and no link, emphasis, code or strikethrough. Each of
 * Markdown's characters is escaped, and a bare address (https://, ftp://, www.) gets a backslash after its
 * scheme or "www", so GitHub-flavoured Markdown doesn't turn it into a link (handoff.js escapeBareAddresses does
 * the same). Rendered, the text reads as it was.
 * @param {*} v
 * @returns {string}
 */
export function mdText(v) {
  return String(v ?? "")
    .replace(/[\\[\]|`*_~]/g, "\\$&")
    .replace(/</g, "&lt;")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/(?:https?|ftp)(?=:\/\/)|www(?=\.)/gi, "$&\\");
}

/**
 * Tab-separated rows, ready to paste into a spreadsheet.
 * @param {string[]} header
 * @param {Array<Array<*>>} rows
 * @returns {string}
 */
export function tsv(header, rows) {
  return [header, ...rows].map((r) => r.map(sheetCell).join("\t")).join("\n");
}

/**
 * File names that say nothing: camera/CMS IDs, hashes, size and copy suffixes.
 * Real words pass, also when they end in a number ("iphone-15.jpg").
 * @param {string} src
 * @returns {boolean}
 */
export function hasUncleanFilename(src) {
  const filename = (String(src || "").split("?")[0].split("/").pop() || "").toLowerCase();
  const stem = filename.replace(/\.(jpe?g|png|gif|webp|avif|svg|bmp)(\.[a-z]+)?$/i, "");
  if (!stem) return true;
  if (/\d{2,}x\d{2,}/.test(stem)) return true; // 1200x630, not 4x4
  if (/-(jpg|jpeg|png|gif|webp|avif)$/i.test(stem)) return true;
  if (/-(scaled|copy|kopie)(-\d+)?$/.test(stem)) return true;
  // Camera and CMS names only when that is all the name says ("IMG_4512", not "photo-2024-team-day").
  if (/^(wp-image-\d+|img[_-]?\d+|image[_-]?\d+|dsc[_-]?\d+|photo[_-]?\d+|p\d{4,}|pic\d+|untitled(-\d+)?|screen-?shot(?:[-_ ]+\d.*)?)$/i.test(stem)) return true;
  // Phone and camera names with a date and time: IMG_20231105_123456 (Android), PXL_20231105_123456789.MP
  // (Pixel), IMG-20231105-WA0001 (WhatsApp), DSCF1234, DJI_0001, GOPR1234.
  if (/^(img|pxl|vid|mvimg|dsc[fn]?|dji|gopr)[_-]?\d+(?:[_-]\d+)*(?:[_.-](?:hdr|mp|portrait|night|wa\d+))?(?:~\d+)?$/i.test(stem)) return true;
  if (/^[a-f0-9]{8,}$/.test(stem)) return true;
  // Long run without separators: only flag it when it looks random (several digits, or no vowels).
  if (/^[a-z0-9]{12,}$/i.test(stem) && (/\d.*\d.*\d/.test(stem) || !/[aeiouy]/i.test(stem))) return true;
  return false;
}

/**
 * The popup's layout size at a browser zoom, given outerWidth / innerWidth.
 * Chrome caps a popup at 800 × 600 screen pixels. Only a ratio that matches one of
 * Chrome's zoom levels counts: an odd value (headless Chrome, a popup still growing)
 * must never shrink a popup at 100 %.
 * @param {number} ratio
 * @returns {{width: number, height: number}|null} null: use the normal 560 × 600
 */
export function popupSizeForZoom(ratio) {
  const zoom = [1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5].find((z) => Math.abs(ratio / z - 1) < 0.03);
  if (!zoom) return null;
  return { width: Math.min(560, Math.floor(800 / zoom)), height: Math.min(600, Math.floor(600 / zoom)) };
}

/**
 * Is the tab an HTML page? A text file, XML or an image opened in a tab is not, and
 * auditing it as a page only produces false alarms ("No <title>"). An empty type
 * (a result cached by an older version) counts as HTML.
 * @param {string} [contentType] - document.contentType of the tab
 */
export function isHtmlDocument(contentType) {
  return !contentType || /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType);
}

/**
 * What the tabs show instead of an audit when the tab is not an HTML page.
 * @param {string} contentType
 * @param {string} url
 * @returns {string} HTML
 */
export function notHtmlNotice(contentType, url) {
  const path = (() => { try { return new URL(url).pathname; } catch { return ""; } })();
  const llms = /^\/llms(-full)?\.txt$/i.test(path);
  const type = String(contentType || "").toLowerCase();
  // Plain words for the marketers who use Needle; the type itself only when there is no word for it.
  const what = /^text\/plain\b/.test(type) ? "a plain text file"
    : /xml/.test(type) ? "an XML file"
    : /^image\//.test(type) ? "an image"
    : /json/.test(type) ? "a JSON file"
    : /pdf/.test(type) ? "a PDF"
    : `a file of type <span class="mono">${escapeHtml(contentType)}</span>`;
  const subject = path && path !== "/" ? `<span class="mono">${escapeHtml(path)}</span>` : "This address";
  return `<div class="empty-state">
      <h2>This isn't an HTML page</h2>
      <p>${subject} is ${what}, not a web page. Needle audits web pages, so there is nothing to check here.</p>
      ${llms ? '<p>To see whether AI tools can find this file, open any page of the site: the AI tab lists <span class="mono">/llms.txt</span> and <span class="mono">/llms-full.txt</span>.</p>' : ""}
    </div>`;
}

/**
 * Today's date (or a given moment) as YYYY-MM-DD in the user's own timezone. toISOString() would
 * give the UTC day: in Brussels between midnight and 1:00 that is still yesterday.
 * @param {Date} [d]
 * @returns {string}
 */
export function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const ESCAPE = /%[0-9a-f]{2}/gi;

/**
 * The bytes in the body of a data: URL, as the browser decodes it (the Fetch standard's data: URL
 * processor): a percent-escape is one byte, and base64 drops its spaces and its "=" padding.
 * @param {string} body - everything after the first ","
 * @param {boolean} base64
 * @returns {number}
 */
function dataUrlBytes(body, base64) {
  if (!base64) return (body.match(ESCAPE)?.length ?? 0) + new TextEncoder().encode(body.replace(ESCAPE, "")).length;
  const text = body.replace(ESCAPE, (e) => String.fromCharCode(parseInt(e.slice(1), 16))).replace(/[\t\n\f\r ]+/g, "");
  return Math.floor(text.replace(/={1,2}$/, "").length * 3 / 4);
}

/**
 * A data: URL has no file name: name its type and size instead of showing kilobytes of base64.
 * @param {string} src
 * @returns {string} e.g. "Inline image (PNG, 2.3 KB)"; any other address unchanged
 */
export function inlineImageLabel(src) {
  const s = String(src);
  if (!/^data:/i.test(s)) return src;
  const m = s.match(/^data:image\/([a-z0-9.+-]+)?/i);
  const type = (m?.[1] || "").replace(/\+xml$/i, "").toUpperCase();
  const comma = s.indexOf(",");
  const b64 = /;base64,/i.test(s.slice(0, comma + 1));
  const bytes = comma < 0 ? 0 : dataUrlBytes(s.slice(comma + 1), b64);
  return `Inline image (${type ? `${type}, ` : ""}${fmtKB(bytes)})`;
}

/**
 * At most 80 characters of a text, for a button's name ("Show this link on the page: Bikes").
 * @param {unknown} t
 * @returns {string}
 */
export const nameBit = (t) => { const a = Array.from(String(t ?? "").replace(/\s+/g, " ").trim()); return a.length > 80 ? `${a.slice(0, 79).join("")}…` : a.join(""); };

/**
 * A Show/Hide on page toggle. Its name is the label, then what it marks: "Show on page (links)".
 * The "(links)" part is a hidden span named by aria-labelledby, so the name follows the label
 * wherever the label is set.
 * @param {string} id
 * @param {string} what
 * @param {boolean} [on]
 * @param {string} [offLabel]
 * @returns {string}
 */
export const pageToggle = (id, what, on = false, offLabel = "Show on page") =>
  `<button type="button" class="secondary-btn" id="${id}" aria-labelledby="${id} ${id}-what">${on ? "Hide on page" : offLabel}</button><span id="${id}-what" hidden>(${what})</span>`;

// P1: skip buttons before long lists (fix-workflow.md section 4). W3C technique G123: "Activating the
// link advances the keyboard focus past the block". A button, not a same-page link, so the popup's
// address never changes. It goes beyond WCAG 2.4.1, which covers blocks repeated across pages.
const SKIP_MIN = 10;

/**
 * A button before a list of 10 or more items that moves keyboard focus past it. Visually hidden until it
 * has keyboard focus (popup.css .skip-list); popup.js's one listener on data-skip-list moves the focus.
 * @param {number} n - the number of items the list draws
 * @param {string} noun - what they are, plural ("links")
 * @param {string} listId - the list's id; the button's id is skip-<listId>, so rerender gives focus back
 * @returns {string} HTML, or "" for a shorter list
 */
export function skipButton(n, noun, listId) {
  if (!Number.isFinite(n) || n < SKIP_MIN) return "";
  const id = escapeHtml(listId);
  return `<button type="button" class="link-btn skip-list" data-skip-list="${id}" id="skip-${id}">Skip past the ${fmtNum(n)} ${escapeHtml(noun)}</button>`;
}

const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex]";
const NATIVE = "a[href], button, input, select, textarea, summary";
const FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING

/** Whether Tab can reach el, as far as the markup tells (no layout). */
function tabbable(el) {
  if (el.hasAttribute("tabindex")) {
    // HTML's rules for parsing integers: a value that isn't one is ignored, so only native controls keep focus.
    const m = /^[\t\n\f\r ]*([+-]?\d+)/.exec(el.getAttribute("tabindex"));
    if (m ? Number(m[1]) < 0 : !el.matches(NATIVE)) return false;
  }
  if (el.matches(':disabled, input[type="hidden" i]') || el.closest("[hidden], [inert]")) return false;
  // Inside a closed <details>, only its own summary shows (and what is inside that summary).
  for (let d = el.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])")) {
    const own = [...d.children].find((c) => c.localName === "summary");
    if (!own?.contains(el)) return false;
  }
  return true;
}

/**
 * The first element after el in document order (not inside it) that Tab can reach. It passes over
 * tabindex -1, disabled controls, anything under [hidden] or [inert], and the content of a closed
 * <details> other than its own summary.
 * @param {Element|null} el - the list
 * @param {Document|Element} [root]
 * @returns {Element|null} null when nothing follows
 */
export function nextFocusableAfter(el, root = document) {
  if (!el) return null;
  for (const c of root.querySelectorAll(FOCUSABLE)) {
    if (!el.contains(c) && (el.compareDocumentPosition(c) & FOLLOWING) && tabbable(c)) return c;
  }
  return null;
}
