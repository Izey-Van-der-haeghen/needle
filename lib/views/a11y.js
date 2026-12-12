// N2 with X12 (step 20): the On-page tab's "Accessibility basics" card, last in the tab, and the report's
// section after Social previews, both from lib/a11y.js's a11ySummary. Each row says its result as word and
// symbol; each listed element has a crosshair named by what it is and its descriptor. Descriptors, addresses,
// ids, alt texts and the language are page text. The card opens by itself only when it holds a finding
// (PLAN 2.3), and isn't drawn for a result without `a11y`.
import { ICON } from "./icons.js";
import { escapeHtml, tag, row, pageText, nameBit, skipButton, plural, fmtNum } from "../popup-helpers.js";
import { a11ySummary, A11Y_TITLE, A11Y_INTRO, A11Y_TOOLS } from "../a11y.js";

/** Items drawn per list, in the card and the report; the rest is "…and N more." */
const SHOWN = 20;
const PLURAL = { "form field": "form fields", link: "links", button: "buttons", "alt text": "alt texts", element: "elements", reference: "references" };
const nouns = (noun) => PLURAL[noun] || `${noun}s`;
/** At most n code points of page text. */
const cut = (s, n) => { const c = Array.from(String(s ?? "").slice(0, 4 * n)); return c.length > n ? `${c.slice(0, n - 1).join("")}…` : c.join(""); };

/** The summary's tag: the number of problems, or that none of the common ones were found. */
const headTag = (s, t) => (s.problems ? t(plural(s.problems, "problem"), "warn") : t("no common problems found", "good"));

/** A row's value: "3 of 12", "none · 12 checked", "none on the page", or the page's language. */
function valueHtml(r, t) {
  if (r.key === "lang") return r.lang ? t(cut(r.lang, 40), "good") : t("not set", "warn");
  if (!r.count) return r.checked ? `${t("none", "good")} <span class="muted">${fmtNum(r.checked)} checked</span>` : t("none on the page", "good");
  return `${t(`${fmtNum(r.count)} of ${fmtNum(Math.max(r.checked, r.count))}`, "warn")}${r.see ? ` <span class="muted">See ${escapeHtml(r.see)}</span>` : ""}`;
}

/** An item's address, tabindex value or missing ids, each part from the page isolated (<bdi>). */
function detailHtml(r, it) {
  const raw = it.raw || {};
  if (r.key === "linksNoName") return pageText(it.detail);
  if (r.key === "positiveTabindex") return `tabindex="${pageText(String(raw.value ?? ""))}"`;
  if (r.key === "ariaMissingRefs") return `${escapeHtml(String(raw.attr ?? ""))}: ${(Array.isArray(raw.ids) ? raw.ids : []).map((id) => pageText(String(id))).join(", ")}`;
  return it.detail ? escapeHtml(it.detail) : "";
}

/** What an item adds under its descriptor: where it sits, then its address, value or ids; an alt text and why. */
function metaHtml(r, it) {
  if (r.key === "altQuality") return `<span>alt: ${pageText(it.detail)}</span> · ${escapeHtml(it.reason)}`;
  return [it.where && escapeHtml(it.where), detailHtml(r, it)].filter(Boolean).join(" · ");
}

function itemHtml(r, it, k) {
  const id = `a11y-${r.key}-${k}`;
  const meta = metaHtml(r, it);
  const what = `Show this ${r.locate} on the page`;
  return `<li class="item">
          <div class="item-body" id="${id}">
            <div class="item-url">${pageText(it.text)}</div>
            ${meta ? `<div class="item-meta">${meta}</div>` : ""}
          </div>
          <button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify(it.target))}" aria-label="${escapeHtml(`${what}: ${nameBit(it.text)}`)}" title="${escapeHtml(what)}" aria-describedby="${id}">${ICON.locate}</button>
        </li>`;
}

/** A row's fold: "Show the 3 form fields", the first 20 with a crosshair each, and how many more. Nothing listed: no
 *  fold, and why, if the row says. data-row names it by its row, so a redraw in place keeps it open (open). */
function foldHtml(r, open = false) {
  if (!r.items.length) return r.unlisted ? `<p class="muted">${escapeHtml(r.unlisted)}</p>` : "";
  const shown = r.items.slice(0, SHOWN);
  const more = Math.max(0, r.count - shown.length);
  const listId = `a11y-${r.key}-list`;
  return `<details class="sub" data-row="${escapeHtml(r.key)}"${open ? " open" : ""}>
      <summary>${escapeHtml(r.count === 1 ? `Show the ${r.noun}` : `Show the ${fmtNum(r.count)} ${nouns(r.noun)}`)}</summary>
      ${skipButton(shown.length, nouns(r.noun), listId)}
      <ul class="item-list" id="${listId}">${shown.map((it, k) => itemHtml(r, it, k)).join("")}</ul>
      ${more ? `<p class="muted">…and ${fmtNum(more)} more.</p>` : ""}
    </details>`;
}

const toolsHtml = (link) => `For a full check: ${A11Y_TOOLS.slice(0, -1).map(link).join(", ")} or ${link(A11Y_TOOLS.at(-1))}.`;

/** The card's summary and body, for a11yCardHtml and for drawing the card again in place (open: the rows whose fold
 *  the reader had open). */
function cardInner(s, open = new Set()) {
  const link = (x) => `<a href="${escapeHtml(x.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(x.name)} ${ICON.external}</a>`;
  return `<summary><h2 class="card-title">${escapeHtml(A11Y_TITLE)}</h2> ${headTag(s, tag)}</summary>
      <div class="card-body">
        <p class="muted">${escapeHtml(A11Y_INTRO)}</p>
        ${s.rows.map((r) => `${row(escapeHtml(r.label), valueHtml(r, tag))}${r.count && r.noun ? foldHtml(r, open.has(r.key)) : ""}`).join("")}
        ${s.notes.map((n) => `<p class="hint">${escapeHtml(n)}</p>`).join("")}
        <p class="muted">${toolsHtml(link)}</p>
      </div>`;
}

/**
 * The On-page tab's Accessibility basics card.
 * @param {Object|null} onpage - content.js's result
 * @returns {string} HTML, or "" for a result without `a11y`
 */
export function a11yCardHtml(onpage) {
  const s = a11ySummary(onpage);
  if (!s) return "";
  return `<details class="card collapsible" id="a11y-card"${s.problems ? " open" : ""}>
      ${cardInner(s)}
    </details>`;
}

/**
 * The card's contents without the card itself, to draw it again in place (the Images card's "Check
 * again" reads the page anew), keeping whether the reader has it open and which row lists they opened.
 * @param {Object|null} onpage
 * @param {{open?: Set<string>}} [opts] - open: the rows (data-row) whose fold was open; a row without a list now has none
 * @returns {string} HTML, or "" for a result without `a11y`
 */
export function a11yCardInnerHtml(onpage, { open = new Set() } = {}) {
  const s = a11ySummary(onpage);
  return s ? cardInner(s, open) : "";
}

/**
 * The report's Accessibility basics section, after Social previews: the same rows, then the first 20 of
 * each list, the notes, and the three tools by name (the report links nothing here).
 * @param {Object|null} onpage
 * @param {{esc: Function, tag: Function, kvTable: Function}} h - lib/export.js's PART_HELPERS
 * @returns {string} HTML, or "" for a result without `a11y`
 */
export function a11yReportHtml(onpage, h) {
  const s = a11ySummary(onpage);
  if (!s) return "";
  const li = (r, it) => `<li>${pageText(it.text)}${metaHtml(r, it) ? ` ${metaHtml(r, it)}` : ""}</li>`;
  const lists = s.rows.filter((r) => r.count && r.noun).map((r) => {
    if (!r.items.length) return r.unlisted ? `<h3>${h.esc(r.label)}</h3><p class="muted">${h.esc(r.unlisted)}</p>` : "";
    const shown = r.items.slice(0, SHOWN);
    const more = Math.max(0, r.count - shown.length);
    return `<h3>${h.esc(r.label)}</h3><ul>${shown.map((it) => li(r, it)).join("")}</ul>${more ? `<p class="muted">…and ${fmtNum(more)} more.</p>` : ""}`;
  }).join("");
  return `<section id="a11y">
    <h2>${h.esc(A11Y_TITLE)}</h2>
    <p>${headTag(s, h.tag)}</p>
    <p class="muted">${h.esc(A11Y_INTRO)}</p>
    ${h.kvTable(s.rows.map((r) => [r.label, valueHtml(r, h.tag)]))}
    ${lists}
    ${s.notes.map((n) => `<p class="muted">${h.esc(n)}</p>`).join("")}
    <p class="muted">${toolsHtml((x) => h.esc(x.name))}</p>
  </section>`;
}
