// "What crawlers without JavaScript get" (X1): the Technical tab's card and the report's section, as HTML,
// from lib/crawler-view.js's model. The lib/views/ convention (lib/views/findings.js): pure builders, every
// page string escaped here, every control with an id (cv-…, or skip-cv-… for a skip button; never the On-page
// tab's heading-… and link-…, the crawler-view review's m6). popup.js keeps the state and the events.
import { escapeHtml, tag, row, pageText, displayUrl, fmtNum, nameBit, pageToggle, skipButton } from "../popup-helpers.js";
import { typeList, crawlerModel, CRAWLER_SHOW_MAX } from "../crawler-view.js";
import { CRAWLER_FAMILIES, CRAWLERS_CHECKED } from "../crawler-families.js";
import { ICON } from "./icons.js";

export const CRAWLER_VIEW_TITLE = "What crawlers without JavaScript get";
// The crawler-view review's M4: Needle's request isn't a crawler's; a site may send crawlers another version.
const LEAD = "Needle asked the server for this page without your cookies, and compares it with the page in your tab. Crawlers get the same HTML, unless the site serves them a different version (for example a pre-rendered one).";
const FOOTNOTE = "Parts the site shows only to you, for example when you are logged in or have accepted cookies, are listed as “only after JavaScript” too.";
const HEADINGS_SHOWN = 30;
const LINKS_SHOWN = 20;
const TYPES_SHOWN = 50;
// Google's own words (G2, read on CRAWLERS_CHECKED), and its reason about Shopping for Product and Offer (m15).
const TYPES_NOTE = "Google reads structured data that JavaScript adds when it renders the page. Crawlers that don't run JavaScript don't see it.";
const SHOPPING_NOTE = "For Product markup, Google adds: “dynamically-generated markup can make Shopping crawls less frequent and less reliable.”";
const LINKS_NOTE = "Google finds links that JavaScript adds when it renders the page. Crawlers that don't run JavaScript don't.";

/** "7 December 2026" from an ISO day. */
function longDay(isoDay) {
  const [y, m, d] = String(isoDay).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** "Show 3 on page", or the overlay's limit when there are more: the crawler card's toggles when off. */
export const crawlerShowLabel = (n) => (n > CRAWLER_SHOW_MAX ? `Show the first ${fmtNum(CRAWLER_SHOW_MAX)} on page` : `Show ${fmtNum(n)} on page`);
const more = (n, shown) => (n > shown ? `<p class="muted">…and ${fmtNum(n - shown)} more</p>` : "");

/** The "Only after JavaScript" lines: per kind a tag, or why it wasn't compared. */
function linesHtml(parts, view) {
  const muted = (t) => `<span class="muted">${escapeHtml(t)}</span>`;
  const count = (p) => (!p.comparable ? muted(p.reason) : p.added.length ? tag(`${fmtNum(p.added.length)} only after JavaScript`, "info") : tag("all in the server HTML", "good"));
  const t = parts.types;
  // The tab's types are the added ones and the server's that weren't removed.
  const inTab = t.added.length + (view?.types || []).reduce((n, x) => n + x.count, 0) - t.removed.length;
  const types = !t.comparable ? muted(t.reason)
    : t.added.length ? tag(`${typeList(t.added)} only after JavaScript`, "info")
    : inTab > 0 ? tag("all in the server HTML", "good") : muted("none on the page");
  return `<div class="cv-lines">${row("Headings", count(parts.headings))}${row("Links", count(parts.links))}${row("JSON-LD types", types)}</div>`;
}

// Each list starts with step 3's skip button (skipButton: 10 or more drawn items), which moves focus to the
// fold's Show on page; its id is skip-<list id>.
function headingsFold(h, shown) {
  if (!h.comparable || !h.added.length) return "";
  const rows = h.added.slice(0, HEADINGS_SHOWN).map((x) => {
    const id = `cv-heading-${escapeHtml(String(x.index))}`;
    return `<li class="h-row">
        <button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify({ kind: "heading", index: x.index, level: x.level, text: x.text }))}" aria-label="${escapeHtml(`Show this heading on the page: H${x.level} ${nameBit(x.text)}`)}" title="Show this heading on the page" aria-describedby="${id}-level ${id}-text">${ICON.locate}</button>
        <span class="h-level" id="${id}-level">H${escapeHtml(String(x.level))}</span>
        <span class="h-text" id="${id}-text">${pageText(x.text, '<em class="muted">empty heading</em>')}</span>
      </li>`;
  }).join("");
  return `<details class="sub" id="cv-headings"><summary>Headings only after JavaScript (${fmtNum(h.added.length)})</summary>
      ${skipButton(Math.min(h.added.length, HEADINGS_SHOWN), "headings", "cv-headings-list")}<ul class="h-tree" id="cv-headings-list">${rows}</ul>${more(h.added.length, HEADINGS_SHOWN)}
      <div class="actions">${pageToggle("cv-show-headings", "headings only after JavaScript", shown === "headings", crawlerShowLabel(h.added.length))}</div>
    </details>`;
}

function linksFold(l, shown) {
  if (!l.comparable || !l.added.length) return "";
  const internal = l.added.filter((x) => x.internal).length;
  const rows = l.added.slice(0, LINKS_SHOWN).map((x) => {
    const id = `cv-link-${escapeHtml(String(x.index))}`;
    return `<li class="item">
        <button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify({ kind: "link", index: x.index, href: x.href }))}" aria-label="${escapeHtml(`Show this link on the page: ${nameBit(x.text || displayUrl(x.href))}`)}" title="Show this link on the page" aria-describedby="${id}-text ${id}-url">${ICON.locate}</button>
        <div class="item-body">
          <div class="item-title" id="${id}-text">${pageText(x.text, '<em class="muted">no link text</em>')}</div>
          <div class="item-url mono" id="${id}-url">${escapeHtml(displayUrl(x.href))}</div>
        </div>
      </li>`;
  }).join("");
  return `<details class="sub" id="cv-links"><summary>Links only after JavaScript (${fmtNum(l.added.length)}, ${fmtNum(internal)} internal)</summary>
      ${skipButton(Math.min(l.added.length, LINKS_SHOWN), "links", "cv-links-list")}<ul class="item-list" id="cv-links-list">${rows}</ul>${more(l.added.length, LINKS_SHOWN)}
      <p class="muted">${escapeHtml(LINKS_NOTE)}</p>
      <div class="actions">${pageToggle("cv-show-links", "links only after JavaScript", shown === "links", crawlerShowLabel(l.added.length))}</div>
    </details>`;
}

function typesFold(t) {
  if (!t.comparable || (!t.added.length && !t.removed.length)) return "";
  // A type name is a page string of up to 100 characters without a space: it wraps anywhere.
  const names = (list) => `<p class="mono wrap-anywhere">${escapeHtml(list.slice(0, TYPES_SHOWN).join(", "))}</p>${more(list.length, TYPES_SHOWN)}`;
  if (!t.added.length) {
    return `<details class="sub" id="cv-types"><summary>JSON-LD types only in the server HTML (${fmtNum(t.removed.length)})</summary>${names(t.removed)}</details>`;
  }
  const shopping = t.added.some((x) => x === "Product" || x === "Offer");
  return `<details class="sub" id="cv-types"><summary>JSON-LD types only after JavaScript (${fmtNum(t.added.length)})</summary>
      ${names(t.added)}<p class="muted">${escapeHtml(TYPES_NOTE)}${shopping ? ` ${escapeHtml(SHOPPING_NOTE)}` : ""}</p>
      ${t.removed.length ? `<p class="muted">Only in the server HTML:</p>${names(t.removed)}` : ""}
    </details>`;
}

function serverTextFold(view) {
  return `<details class="sub" id="cv-text"><summary>The server HTML as text</summary>
      ${view.text ? `<pre class="code" dir="auto" tabindex="0" role="region" aria-label="Server HTML as text">${escapeHtml(view.text)}</pre>${view.textCut ? '<p class="muted">First 20,000 characters.</p>' : ""}`
        : '<p class="muted">The server HTML has no text.</p>'}
    </details>`;
}

function crawlersFold(externalIcon) {
  return `<details class="sub" id="cv-crawlers"><summary>Which crawlers run JavaScript</summary>
      <ul class="plain-list">${CRAWLER_FAMILIES.map((f) => `<li>${escapeHtml(f.line)} <a href="${escapeHtml(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.sourceName)} ${externalIcon}</a></li>`).join("")}</ul>
      <p class="muted">Checked ${escapeHtml(longDay(CRAWLERS_CHECKED))}.</p>
    </details>`;
}

/**
 * The Technical tab's card.
 * @param {ReturnType<typeof crawlerModel>} model
 * @param {{externalIcon?: string, shown?: "headings"|"links"|null}} [opts] - shown: whose marks are on the page
 * @returns {string}
 */
export function crawlerViewHtml(model, { externalIcon = ICON.external, shown = null } = {}) {
  const { raw, rendered, view, verdict, parts } = model;
  const n = (v) => fmtNum(v ?? 0);
  return `<details class="card collapsible" id="crawler-card">
    <summary><h2 class="card-title">${escapeHtml(CRAWLER_VIEW_TITLE)}</h2> ${tag(verdict.label, verdict.kind)}</summary>
    <div class="card-body">
      <p class="muted">${escapeHtml(LEAD)}</p>
      ${verdict.compared ? "" : `<p>${escapeHtml(verdict.sentence)}</p>`}
      <table class="data-table"><thead><tr><th scope="col"><span class="visually-hidden">Check</span></th><th scope="col">Server HTML</th><th scope="col">After JavaScript</th></tr></thead><tbody>
        <tr><th scope="row">Words</th><td>${n(raw.wordCount)}</td><td>${n(rendered.wordCount)}</td></tr>
        <tr><th scope="row">Headings</th><td>${n(raw.headings)}</td><td>${n(rendered.headings)}</td></tr>
        <tr><th scope="row">Links</th><td>${n(raw.links)}</td><td>${n(rendered.links)}</td></tr>
        <tr><th scope="row">JSON-LD blocks</th><td>${n(raw.schema)}</td><td>${n(rendered.schema)}</td></tr>
        <tr><th scope="row">HTML size</th><td>${n(raw.htmlLen)}</td><td>${n(rendered.htmlLen)}</td></tr>
      </tbody></table>
      ${verdict.compared && verdict.share !== null && verdict.share < 0.7 ? `<div class="notice"><strong>Much of the text needs JavaScript</strong><div>Crawlers that don't run JavaScript miss it. Google says not all bots can run JavaScript, and several AI vendors don't say whether their crawlers do.</div></div>` : ""}
      ${parts ? `${linesHtml(parts, view)}${headingsFold(parts.headings, shown)}${linksFold(parts.links, shown)}${typesFold(parts.types)}` : ""}
      ${verdict.compared && view && !model.hasPage ? '<p class="muted">The lists need the page itself; see the On-page tab.</p>' : ""}
      ${verdict.compared && view ? serverTextFold(view) : ""}
      <details class="sub" id="cv-snippet"><summary>First 5 KB of the server HTML</summary><pre class="code" tabindex="0" role="region" aria-label="Server HTML">${escapeHtml(raw.htmlSnippet || "")}</pre></details>
      ${verdict.compared ? crawlersFold(externalIcon) : ""}
      ${parts ? `<p class="muted">${escapeHtml(FOOTNOTE)}</p>` : ""}
    </div>
  </details>`;
}

/**
 * The report's section, after Response headers (REPORT_PARTS.crawlerView): the verdict, the counts, the
 * first 30 headings, the JSON-LD types and the number of links only after JavaScript. Empty without the
 * server HTML or the page after JavaScript.
 * @param {{technical?: Object|null, rendered?: Object|null, onpage?: Object|null}} input - buildHtmlReport's
 * @param {{esc: Function, tag: Function, kvTable: Function}} h - the report's own helpers
 * @returns {string}
 */
export function crawlerReportHtml({ technical, rendered, onpage }, { esc, tag: rtag, kvTable }) {
  if (!technical?.raw || !rendered) return "";
  const { raw, verdict, parts } = crawlerModel({ tech: technical, rendered, onpage });
  const both = (a, b) => `${esc(fmtNum(a ?? 0))} in the server HTML, ${esc(fmtNum(b ?? 0))} after JavaScript`;
  const reason = (p) => `<p class="muted">${esc(p.reason)}</p>`;
  const h = parts?.headings;
  const t = parts?.types;
  return `<div id="crawler-view">
    <h3>${esc(CRAWLER_VIEW_TITLE)}</h3>
    <p>${rtag(verdict.label, verdict.kind)}${verdict.compared ? "" : ` ${esc(verdict.sentence)}`}</p>
    ${kvTable([["Words", both(raw.wordCount, rendered.wordCount)], ["Headings", both(raw.headings, rendered.headings)],
      ["Links", both(raw.links, rendered.links)], ["JSON-LD blocks", both(raw.schema, rendered.schema)]])}
    ${h ? `<p><strong>Headings only after JavaScript${h.comparable ? ` (${esc(fmtNum(h.added.length))})` : ""}</strong></p>
    ${!h.comparable ? reason(h) : h.added.length ? `<ul class="code">${h.added.slice(0, HEADINGS_SHOWN).map((x) => `<li>H${esc(x.level)} ${pageText(x.text)}</li>`).join("")}</ul>${h.added.length > HEADINGS_SHOWN ? `<p class="muted">…and ${esc(fmtNum(h.added.length - HEADINGS_SHOWN))} more</p>` : ""}` : "<p>none: all in the server HTML</p>"}
    <p><strong>JSON-LD types only after JavaScript</strong></p>
    ${!t.comparable ? reason(t) : t.added.length ? `<p class="code">${esc(t.added.slice(0, TYPES_SHOWN).join(", "))}</p>` : "<p>none</p>"}
    <p><strong>${parts.links.comparable ? `Links only after JavaScript: ${esc(fmtNum(parts.links.added.length))}` : "Links only after JavaScript"}</strong></p>
    ${parts.links.comparable ? "" : reason(parts.links)}` : ""}
  </div>`;
}
