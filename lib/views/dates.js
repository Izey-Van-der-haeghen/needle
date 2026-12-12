// X14's "Dates on this page" (step 21 of 1.1.0): under Trust signals in the AI tab, and after them in the
// report's AI section, from one model (lib/dates.js datesView). The dates by source in a table, what
// differs ("differs", "in the future"), a modified date before the published one as information only,
// and the rule in words. Dates the page shows are page text, in <bdi>; values as written are escaped.
import { escapeHtml, tag as popupTag, pageText } from "../popup-helpers.js";
import { datesView } from "../dates.js";

const TITLE = "Dates on this page";
const CAPTION = "Published and modified dates, by where Needle found them";
const RULE = "Dates are compared by day, allowing one day for time zones. Needle reads the dates a page shows only from its time elements and itemprop dates, so a date written as plain text isn't compared.";
const NOT_COMPARED = "Needle compares the dates on article pages only.";
const NONE = "—";

/** A date from the structured data or the meta tags: its day, or the value as written. */
const machineHtml = (p, esc) => (p.day ? `<span class="mono">${esc(p.day)}</span>` : p.raw ? pageText(p.raw) : NONE);

/** A date the page shows: its text as written, then its day (or its value as written), and "not labelled" without a role. */
function shownHtml(d, esc) {
  return `<div>${d.text ? `${pageText(d.text)} ` : ""}${machineHtml(d.date, esc)}${d.role === "unknown" ? ' <span class="muted">not labelled</span>' : ""}</div>`;
}

/** The table: Source | Published | Modified, one row per source, a caption or the heading that names it. */
function tableHtml(dates, esc, labelled) {
  const cell = (list) => (list.length ? list.map((d) => shownHtml(d, esc)).join("\n") : NONE);
  const row = (label, published, modified) => `<tr><th scope="row">${esc(label)}</th><td>${published}</td><td>${modified}</td></tr>`;
  return `<table class="data-table"${labelled ? ` aria-labelledby="${labelled}"` : ""}>${labelled ? "" : `<caption class="visually-hidden">${esc(CAPTION)}</caption>`}
      <thead><tr><th scope="col">Source</th><th scope="col">Published</th><th scope="col">Modified</th></tr></thead><tbody>
      ${row("Shown on the page", cell(dates.shown.filter((d) => d.role !== "modified")), cell(dates.shown.filter((d) => d.role === "modified")))}
      ${row("Structured data", machineHtml(dates.schema.published, esc), machineHtml(dates.schema.modified, esc))}
      ${row("Meta tags (article:)", machineHtml(dates.meta.published, esc), machineHtml(dates.meta.modified, esc))}
    </tbody></table>`;
}

/** What differs, the agreement, and the notes, each with its status word and symbol; then the rule. */
function linesHtml(view, esc, tag) {
  const problems = view.problems.length
    ? `<ul class="plain-list">${view.problems.map((p) => `<li>${tag(p.kind === "future" ? "in the future" : "differs", "warn")} ${esc(p.text)}</li>`).join("")}</ul>` : "";
  const agree = view.agree ? `<p>${tag("the dates agree", "good")}</p>` : "";
  const notes = view.notes.length
    ? `<ul class="plain-list">${view.notes.map((n) => `<li>${tag("modified first", "info")} ${esc(n.text)}</li>`).join("")}</ul>` : "";
  return `${problems}${agree}${notes}
      <p class="muted">${esc(view.article ? RULE : NOT_COMPARED)}</p>`;
}

/**
 * The AI tab's fold, under the Trust signals rows, drawn once per audit. Open when it holds a problem (the
 * dates-conflict finding). Empty on a page that is no article and shows no date.
 * @param {Object} onpage - content.js's result
 * @param {Date|number} now
 * @returns {string} HTML
 */
export function datesBlockHtml(onpage, now) {
  const view = datesView(onpage, now);
  if (!view) return "";
  return `<details class="sub" id="dates-block"${view.problems.length ? " open" : ""}><summary id="dates-summary">${escapeHtml(TITLE)} ${popupTag(...view.status)}</summary>
      ${tableHtml(view.dates, escapeHtml, "")}
      ${linesHtml(view, escapeHtml, popupTag)}</details>`;
}

/**
 * The report's dates, after Trust signals in its AI section (PLAN 2.6). The heading names the table.
 * @param {Object} onpage
 * @param {{esc: Function, tag: Function}} h - lib/export.js's PART_HELPERS
 * @param {Date|number} now
 * @returns {string} HTML
 */
export function datesReportHtml(onpage, h, now) {
  const view = datesView(onpage, now);
  if (!view) return "";
  return `<div id="dates">
    <h3 id="dates-heading">${h.esc(TITLE)}</h3>
    <p>${h.tag(...view.status)}</p>
    ${tableHtml(view.dates, h.esc, "dates-heading")}
    ${linesHtml(view, h.esc, h.tag)}
  </div>`;
}
