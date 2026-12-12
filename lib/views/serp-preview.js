// The Google preview in the On-page tab, laid out as Google's results are (X11): the site line (the
// favicon, then the site name over the address), the title and the description. Under "Title in Google",
// the "Site name and favicon" fold says where each comes from; the report shows its rows as text and never
// loads the favicon. Pure functions of plain data, as every lib/views/ module. The site name and the
// favicon's address are page text: escaped here, and shown in <bdi>. lib/site-name.js builds the model.
import { escapeHtml, tag, row, pageText, displayUrl } from "../popup-helpers.js";
import { siteModel } from "../site-name.js";

const FAVICON_GUIDE = "https://developers.google.com/search/docs/appearance/favicon-in-search";
const SITE_NAME_GUIDE = "https://developers.google.com/search/docs/appearance/site-names";
/** On a deeper page: what it declares, or doesn't, is not what Google shows. */
const READS_HOME = "not declared on this page; Google reads the home page's";
const HINT_HOME = "This is the home page, where Google reads them. Google picks the site name and favicon itself, and may show other ones.";
const HINT_DEEPER = "Google picks the site name and favicon itself, from the home page. It may show other ones.";

/** The address line as the preview shows it: the readable host, then at most two folders. */
function crumbsOf(m) {
  let crumbs = m?.host || "";
  try {
    const parts = new URL(m.url).pathname.split("/").filter(Boolean).slice(0, 2).map(displayUrl);
    if (parts.length) crumbs += ` › ${parts.join(" › ")}`;
  } catch { /* no address: the host only */ }
  return crumbs;
}

/**
 * The preview's site line: the favicon, or an empty circle when there is none to show, then the site name
 * over the address. The image has alt="": the fold's rows say the same in words.
 * @param {ReturnType<import("../site-name.js").siteModel>} m
 * @returns {string} HTML
 */
export function serpSiteHtml(m) {
  const icon = m?.icon?.load === "load" && !m.failed
    ? `<img class="g-favicon" id="g-favicon" src="${escapeHtml(m.icon.href)}" alt="" width="18" height="18" referrerpolicy="no-referrer">`
    : '<span class="g-favicon g-favicon-none" aria-hidden="true"></span>';
  return `${icon}<div class="g-site-text"><div class="g-sitename">${pageText(m?.name || "")}</div><div class="g-crumbs">${escapeHtml(crumbsOf(m))}</div></div>`;
}

/**
 * The Google preview.
 * @param {{title: string, description: string, site: ReturnType<import("../site-name.js").siteModel>}} p -
 *   title and description already cut where Google would cut them; "" when the page has none
 * @returns {string} HTML
 */
export function serpPreviewHtml({ title, description, site }) {
  const missing = (text) => `<em class="missing">${escapeHtml(text)}</em>`;
  return `<div class="serp-preview" role="group" aria-label="Preview of the Google result">
          <div class="g-site" id="g-site">${serpSiteHtml(site)}</div>
          <div class="g-title">${escapeHtml(title) || missing("No title")}</div>
          <div class="g-desc">${escapeHtml(description) || missing("No description")}</div>
        </div>`;
}

/** Where the site name comes from, in words. */
function nameSourceText(m) {
  const what = m.nameSource === "website" ? "WebSite structured data" : "og:site_name";
  return m.home ? `from ${what} on the home page` : `from ${what} on this page; Google reads the home page's`;
}

/** "Local-network address, not loaded" as a note after the address. */
const lowerFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : "");

/** Why the preview shows no favicon, or "" when it does. The popup only: the report loads none. */
function loadNote(m, localNote) {
  if (m.icon.load === "cut") return "address cut at 500 characters, not loaded";
  if (m.icon.load === "local") return lowerFirst(localNote);
  if (m.icon.load === "not-web") return "not a web address, not loaded";
  return m.failed ? "Needle couldn't show it" : "";
}

/**
 * The favicon row's words: a status tag or null, the address ("" when none is shown) and muted notes.
 * @param {Object} m - siteModel()
 * @param {{popup: boolean, localNote?: string}} where
 */
function faviconWords(m, { popup, localNote = "" }) {
  if (!m.icon) return m.home ? { tag: ["missing", "warn"], address: "", notes: ['no <link rel="icon"> on the home page'] } : { tag: null, address: "", notes: [READS_HOME] };
  const data = m.icon.load === "data";
  const notes = [
    data ? "a data: address, not a file Google can fetch" : "",
    popup ? loadNote(m, localNote) : m.icon.load === "cut" ? "address cut at 500 characters" : "",
    m.icon.inHead ? "" : "outside <head>; Google asks for it in the <head>",
    m.home ? "" : "declared on this page; Google uses the home page's"
  ].filter(Boolean);
  return { tag: null, address: data ? "" : m.icon.href, notes };
}

/** The site name row's value as HTML: the name in <bdi> and where it comes from, or why there is none. */
function nameHtml(m, esc) {
  if (m.nameSource !== "host") return `${pageText(m.name)} <span class="muted">${esc(nameSourceText(m))}</span>`;
  return m.home ? `<span class="muted">not set: Google may show ${pageText(m.host)}</span>` : `<span class="muted">${esc(READS_HOME)}</span>`;
}

/** The favicon row's value as HTML, with the caller's status tag. */
function faviconHtml(f, esc, tagFn, addressClass) {
  return [
    f.tag ? tagFn(...f.tag) : "",
    f.address ? `<span class="${addressClass}">${pageText(displayUrl(f.address))}</span>` : "",
    f.notes.length ? `<span class="muted">${esc(f.notes.join(" · "))}</span>` : ""
  ].filter(Boolean).join(" ");
}

/**
 * The fold's summary word: what a reader should know with the fold closed. On a deeper page, what this page
 * declares, never a warning: Google reads the home page's.
 */
function summaryTag(m) {
  if (m.home) return m.icon ? ["favicon declared", "info"] : ["no favicon", "warn"];
  const name = m.nameSource !== "host";
  if (name && m.icon) return ["from this page", "neutral"];
  if (name) return ["site name from this page", "neutral"];
  return m.icon ? ["favicon from this page", "neutral"] : ["not declared on this page", "neutral"];
}

/**
 * The "Site name and favicon" fold under "Title in Google". Information only: Google picks both itself.
 * @param {ReturnType<import("../site-name.js").siteModel>} m
 * @param {{open?: boolean, localNote?: string, externalIcon?: string}} [opts] - open: the reader had it
 *   open; localNote: lib/export.js LOCAL_NOT_LOADED, the words for an image left out; externalIcon: the
 *   popup's "opens in a new tab" icon (fixed SVG)
 * @returns {string} HTML; "" without a page
 */
export function siteBlockHtml(m, { open = false, localNote = "", externalIcon = "" } = {}) {
  if (!m) return "";
  const f = faviconWords(m, { popup: true, localNote });
  const link = (id, href, text) => `<a id="${id}" href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)} ${externalIcon}</a>`;
  return `<details class="sub site-block" id="site-block" data-fid="site-block"${open ? " open" : ""}>
        <summary id="site-block-summary" data-focus-fallback>Site name and favicon ${tag(...summaryTag(m))}</summary>
        ${row("Site name", nameHtml(m, escapeHtml))}
        ${row("Favicon", faviconHtml(f, escapeHtml, tag, "mono wrap-anywhere"))}
        <p class="muted site-hint">${escapeHtml(m.home ? HINT_HOME : HINT_DEEPER)}</p>
        <p>${link("site-block-favicon-guide", FAVICON_GUIDE, "Google's favicon guide")} · ${link("site-block-name-guide", SITE_NAME_GUIDE, "Google's site name guide")}</p>
      </details>`;
}

/**
 * The report's "Site name" and "Favicon" rows in the meta table, in the popup's words. The favicon is its
 * address as text: the report loads no image for it (privacy.html, image previews).
 * @param {{onpage?: Object}} input - buildHtmlReport's input
 * @param {{esc: (s: string) => string, tag: (text: string, kind: string) => string}} helpers - the report's own
 * @returns {Array<[string, string]>}
 */
export function siteReportRows(input, { esc, tag: reportTag }) {
  const m = siteModel({ onpage: input?.onpage || null });
  if (!m) return [];
  return [["Site name", nameHtml(m, esc)], ["Favicon", faviconHtml(faviconWords(m, { popup: false }), esc, reportTag, "code")]];
}
