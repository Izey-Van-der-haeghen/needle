// The Google preview in the On-page tab, laid out as Google's results are (X11): the site line (the
// favicon, then the site name over the address), the title and the description. Under "Title in Google",
// the "Site name and favicon" fold says where each comes from; the report shows its rows as text and never
// loads the favicon. Pure functions of plain data, as every lib/views/ module. The site name and the
// favicon's address are page text: escaped here, and shown in <bdi>. lib/site-name.js builds the model.
// "Check the home page" (step 11) sits in the fold: its button, what it requests, and its result. Once it
// has read the home page, the rows, the preview and the report show the home page's name and favicon.
import { escapeHtml, tag, row, pageText, displayUrl, plural } from "../popup-helpers.js";
import { siteModel, homeHeadline, homeProblems } from "../site-name.js";

const FAVICON_GUIDE = "https://developers.google.com/search/docs/appearance/favicon-in-search";
const SITE_NAME_GUIDE = "https://developers.google.com/search/docs/appearance/site-names";
/** On a deeper page: what it declares, or doesn't, is not what Google shows. */
const READS_HOME = "not declared on this page; Google reads the home page's";
const HINT_HOME = "This is the home page, where Google reads them. Google picks the site name and favicon itself, and may show other ones.";
const HINT_DEEPER = "Google picks the site name and favicon itself, from the home page. It may show other ones.";
const HINT_CHECKED = "Read from the home page. Google picks the site name and favicon itself, and may show other ones.";
const WAITING = "Available once the server check has answered.";
const NOINDEX_NOTE = "The home page is set to noindex, so Needle lists no favicon or site name findings for it.";
const RECOMMENDED = "Google recommends larger than 48×48 px";
const NO_LINK = 'no <link rel="icon"> on the home page';
const NO_LINK_HTML = 'no <link rel="icon"> in the home page\'s HTML before JavaScript';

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
  const icon = m?.icon?.load === "load" && !m.failed && !m.icon.broken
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
  return m.home || m.homeKnown ? `from ${what} on the home page` : `from ${what} on this page; Google reads the home page's`;
}
/** The tag kind of a cause: a warning, or information while the home page is noindex (no finding). */
const causeKind = (m) => (m.issues?.noindex ? "info" : "warn");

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
  const is = m.issues;
  // One tag per cause the home page check found (two causes can share one: "doesn't load").
  const causes = is ? [...new Set(is.causes.map((c) => c.tag))].map((t) => [t, causeKind(m)]) : [];
  if (!m.icon) {
    if (!is) return m.home ? { tags: [["missing", "warn"]], address: "", notes: [NO_LINK] } : { tags: [], address: "", notes: [READS_HOME] };
    // Read by the check: the HTML as the server sends it, so a link that JavaScript adds isn't in it.
    return { tags: causes, address: "", notes: [...(causes.some(([t]) => t === "missing") ? [m.checked ? NO_LINK_HTML : NO_LINK] : []), ...is.notes] };
  }
  const data = m.icon.load === "data";
  const verdict = causes.length ? causes : is?.ok ? [is.small ? ["small", "info"] : ["ok", "good"]] : [];
  const notes = [
    is?.size || "",
    is?.small ? RECOMMENDED : "",
    ...(is?.notes || []),
    data ? "a data: address, not a file Google can fetch" : "",
    popup ? loadNote(m, localNote) : m.icon.load === "cut" ? "address cut at 500 characters" : "",
    m.icon.inHead ? "" : "outside <head>; Google asks for it in the <head>",
    m.home || m.homeKnown ? "" : "declared on this page; Google uses the home page's"
  ].filter(Boolean);
  return { tags: verdict, address: data ? "" : m.icon.href, notes };
}

/**
 * The site name row's value as HTML: the name in <bdi> and where it comes from, or why there is none;
 * then, when the home page's og:site_name differs from its WebSite name, that one with the caller's tag.
 */
function nameHtml(m, esc, tagFn) {
  let html;
  if (m.nameSource !== "host") html = `${pageText(m.name)} <span class="muted">${esc(nameSourceText(m))}</span>`;
  else if (m.refresh) html = `<span class="muted">${esc(`not found: the home page redirects (${m.refresh.by}), and Needle didn't follow it`)}</span>`;
  else if (m.checked && m.truncated) html = `<span class="muted">not found in the first 1 MB of the home page: Google may show ${pageText(m.host)}</span>`;
  else html = m.home || m.homeKnown ? `<span class="muted">not set: Google may show ${pageText(m.host)}</span>` : `<span class="muted">${esc(READS_HOME)}</span>`;
  const differs = m.issues?.nameMismatch;
  return differs ? `${html} ${tagFn("differs", causeKind(m))} <span class="muted">og:site_name:</span> ${pageText(differs.og)}` : html;
}

/** The home page row: the address the check read, after redirects, and where a refresh on it leads (not followed). */
function homeRowHtml(m, esc, addressClass) {
  const refresh = m.refresh ? ` <span class="muted">${esc("redirects to")}</span> <span class="${addressClass}">${pageText(displayUrl(m.refresh.to))}</span> <span class="muted">${esc(`(${m.refresh.by}); Needle didn't follow it`)}</span>` : "";
  return `<span class="${addressClass}">${pageText(displayUrl(m.homeUrl))}</span>${m.truncated ? ` <span class="muted">${esc("read the first 1 MB")}</span>` : ""}${refresh}`;
}

/** The favicon row's value as HTML, with the caller's status tags. */
function faviconHtml(f, esc, tagFn, addressClass) {
  return [
    ...f.tags.map((t) => tagFn(...t)),
    f.address ? `<span class="${addressClass}">${pageText(displayUrl(f.address))}</span>` : "",
    f.notes.length ? `<span class="muted">${esc(f.notes.join(" · "))}</span>` : ""
  ].filter(Boolean).join(" ");
}

/**
 * The fold's summary word: what a reader should know with the fold closed. On a deeper page, what this page
 * declares, never a warning: Google reads the home page's.
 */
function summaryTag(m) {
  const is = m.issues;
  const n = is ? is.causes.length + (is.nameMismatch ? 1 : 0) : 0;
  if (is?.noindex && (n || m.done)) return ["noindex home page", "info"];
  if (n === 1) return [is.causes[0]?.summary || "site names differ", "warn"];
  if (n > 1) return [plural(n, "problem"), "warn"];
  if (m.done) return ["no problems found", is?.ok ? "good" : "info"];
  if (m.home) return m.icon ? ["favicon declared", "info"] : ["no favicon", "warn"];
  const name = m.nameSource !== "host";
  if (name && m.icon) return ["from this page", "neutral"];
  if (name) return ["site name from this page", "neutral"];
  return m.icon ? ["favicon from this page", "neutral"] : ["not declared on this page", "neutral"];
}

/** A cause as the result lists it: its words with a capital. */
const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The result under the button: the headline, then each problem, as the findings list them. */
function resultHtml(m) {
  const is = m.issues;
  const h = homeHeadline(is);
  const items = is.noindex ? [] : [
    ...is.causes.map((c) => escapeHtml(sentence(c.text))),
    ...(is.nameMismatch ? [`The site name differs: ${pageText(is.nameMismatch.website)} in WebSite data, ${pageText(is.nameMismatch.og)} in og:site_name`] : [])
  ];
  return `<p>${tag(h.text, h.kind)}</p>${items.length ? `<ul class="plain-list">${items.map((i) => `<li>${i}</li>`).join("")}</ul><p class="muted">Added to Fix this first.</p>` : ""}`;
}

/**
 * "Check the home page" (or, on the home page, "Check the favicon"): the button, what it requests, and the
 * result as it stands. Busy while it runs (aria-disabled keeps focus on it), with a status in its place.
 */
function checkHtml(m, check) {
  if (!m.check) return "";
  // "waiting": the server check hasn't answered, and the result needs its robots.txt and X-Robots-Tag.
  const busy = check.state === "loading" || check.state === "waiting";
  const result = check.state === "waiting" ? `<p class="muted">${escapeHtml(WAITING)}</p>`
    : busy ? `<div class="loading" role="status">${escapeHtml(m.check.busy)}</div>`
    : check.state === "error" ? `<div class="notice notice-bad"><strong>${escapeHtml(check.title)}</strong>${check.detail ? `<div>${escapeHtml(check.detail)}</div>` : ""}</div>`
    : check.state === "done" && m.issues ? resultHtml(m) : "";
  return `<div class="actions"><button type="button" class="secondary-btn" id="home-check" aria-describedby="home-check-note"${busy ? ' aria-disabled="true"' : ""}>${escapeHtml(m.check.label)}</button></div>
        <p class="muted" id="home-check-note">${escapeHtml(m.check.note)}</p>
        <div id="home-check-result">${result}</div>`;
}

/**
 * The "Site name and favicon" fold under "Title in Google". Before the home page is known it is
 * information only: Google picks both itself. With the home page's data it says what Google's guides
 * would object to, and holds a finding (data-finding) unless the home page is noindex.
 * @param {ReturnType<import("../site-name.js").siteModel>} m
 * @param {{open?: boolean, localNote?: string, externalIcon?: string,
 *   check?: {state: "idle"|"waiting"|"loading"|"error"|"done", title?: string, detail?: string}}} [opts] - open: the
 *   reader had it open; localNote: lib/export.js LOCAL_NOT_LOADED, the words for an image left out;
 *   externalIcon: the popup's "opens in a new tab" icon (fixed SVG); check: the home page check's state
 *   (waiting: for the server check, the button busy; error: the notice's title and why)
 * @returns {string} HTML; "" without a page
 */
export function siteBlockHtml(m, { open = false, localNote = "", externalIcon = "", check = { state: "idle" } } = {}) {
  if (!m) return "";
  const f = faviconWords(m, { popup: true, localNote });
  const link = (id, href, text) => `<a id="${id}" href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)} ${externalIcon}</a>`;
  const is = m.issues;
  const noindex = is?.noindex && (m.done || is.causes.length || is.nameMismatch);
  return `<details class="sub site-block" id="site-block" data-fid="site-block"${homeProblems(is) ? ' data-finding="1"' : ""}${open ? " open" : ""}>
        <summary id="site-block-summary" data-focus-fallback>Site name and favicon ${tag(...summaryTag(m))}</summary>
        ${row("Site name", nameHtml(m, escapeHtml, tag))}
        ${row("Favicon", faviconHtml(f, escapeHtml, tag, "mono wrap-anywhere"))}
        ${m.checked ? row("Home page", homeRowHtml(m, escapeHtml, "mono wrap-anywhere")) : ""}
        ${noindex ? `<p class="muted home-noindex">${escapeHtml(NOINDEX_NOTE)}</p>` : ""}
        <p class="muted site-hint">${escapeHtml(m.checked ? HINT_CHECKED : m.home ? HINT_HOME : HINT_DEEPER)}</p>
        ${checkHtml(m, check)}
        <p>${link("site-block-favicon-guide", FAVICON_GUIDE, "Google's favicon guide")} · ${link("site-block-name-guide", SITE_NAME_GUIDE, "Google's site name guide")}</p>
      </details>`;
}

/**
 * The report's "Site name" and "Favicon" rows in the meta table, in the popup's words, and after "Check the
 * home page" a "Home page" row with the address it read. The favicon is its address as text: the report
 * loads no image for it (privacy.html, image previews).
 * @param {{onpage?: Object, homeSignals?: Object|null, technical?: Object|null, now?: Date}} input - buildHtmlReport's input
 * @param {{esc: (s: string) => string, tag: (text: string, kind: string) => string}} helpers - the report's own
 * @returns {Array<[string, string]>}
 */
export function siteReportRows(input, { esc, tag: reportTag }) {
  const m = siteModel({ onpage: input?.onpage || null, home: input?.homeSignals || null, robotsTxt: input?.technical?.robotsTxt || null, now: input?.now ?? new Date() });
  if (!m) return [];
  return [
    ["Site name", nameHtml(m, esc, reportTag)],
    ["Favicon", faviconHtml(faviconWords(m, { popup: false }), esc, reportTag, "code")],
    ...(m.checked ? [["Home page", homeRowHtml(m, esc, "code")]] : [])
  ];
}
