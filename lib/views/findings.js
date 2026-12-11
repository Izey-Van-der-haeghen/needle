// Fix this first's card, as HTML.
//
// The lib/views/ convention (PLAN 2.2), of which this file is the first example:
// - one module per card, lib/views/<card>.js, of pure functions that take plain data and return HTML;
// - every string that can come from the page is escaped here (escapeHtml, pageText, exampleHtml), and
//   each module has a test that feeds it the hostile payload (tests/views-<card>-*.test.js);
// - every control has an id, and a fold the reader can open has a data-fid, so popup.js's
//   rerender(slot, html) keeps focus and open folds when the card is drawn again;
// - popup.js keeps the state and the events, and draws the card with one rerender call.
import { escapeHtml, tag, exampleHtml, fmtNum, nameBit, pageToggle, skipButton } from "../popup-helpers.js";
import { SEVERITY_LABEL } from "../findings.js";
import { SEV_KIND, leftOutNote } from "../labels.js";
import { ICON } from "./icons.js";

const SHOWN = 8;

/** The summary's tags: one per severity found, then the left-out count. */
function summaryTagsHtml(findings) {
  const counts = ["critical", "high", "medium", "low"].map((sv) => [sv, findings.filter((x) => x.severity === sv).length]).filter(([, n]) => n);
  const left = findings.leftOut?.length;
  return `${findings.length ? counts.map(([sv, n]) => tag(`${n} ${SEVERITY_LABEL[sv].toLowerCase()}`, SEV_KIND[sv])).join(" ") : tag("nothing found", "good")}${left ? ` ${tag(`${left} left out`, "info")}` : ""}`;
}

/**
 * The top of the card: why some findings are left out while the page is noindex, and a fold that
 * lists them. Empty when none are.
 * @param {Array & {leftOut?: Array}} findings
 * @param {boolean} [open] - whether the reader had the fold open
 * @returns {string}
 */
export function findingsTopHtml(findings, open = false) {
  const left = findings.leftOut || [];
  if (!left.length) return "";
  return `<p class="muted">${escapeHtml(leftOutNote(left.length))}</p>
        <details class="sub" data-fid="left-out"${open ? " open" : ""}><summary id="findings-left-out-summary">Show the ${left.length} left out</summary><ul class="plain-list muted">${left.map((x) => `<li>${escapeHtml(x.title)}</li>`).join("")}</ul></details>`;
}

/**
 * A finding's head: its severity, its title, and a way to see it on the page. One place gets the
 * crosshair; several get "Show N on page", which names its finding by ID.
 * @param {object} x - a finding from collectFindings
 * @returns {string}
 */
export function findingHeadHtml(x) {
  const id = escapeHtml(x.id);
  const targets = x.targets || [];
  const locate = targets.length === 1
    ? `<button type="button" class="locate" id="loc-${id}" aria-describedby="ft-${id}" data-highlight="${escapeHtml(JSON.stringify(targets[0]))}" aria-label="${escapeHtml(`Show on the page: ${nameBit(x.title)}`)}" title="Show on the page">${ICON.locate}</button>`
    : targets.length > 1 ? `<button type="button" class="link-btn" id="show-${id}" aria-describedby="ft-${id}" data-finding-show="${id}">Show ${targets.length} on page</button>` : "";
  return `<div class="finding-head">${tag(SEVERITY_LABEL[x.severity], SEV_KIND[x.severity])} <span class="finding-title" id="ft-${id}">${escapeHtml(x.title)}</span> ${locate}</div>`;
}

/**
 * A finding's "Why and how" fold: why it matters, the fix, and up to 8 examples.
 * @param {object} x - a finding from collectFindings
 * @param {boolean} open - whether the reader had it open
 * @returns {string}
 */
export function findingWhyHtml(x, open) {
  const id = escapeHtml(x.id);
  return `<details class="sub" data-fid="${id}"${open ? " open" : ""}><summary id="why-${id}" aria-describedby="ft-${id}">Why and how · ${escapeHtml(x.area)}<span class="visually-hidden">: ${escapeHtml(nameBit(x.title))}</span></summary>
            <p>${escapeHtml(x.why)}</p><p><strong>Fix:</strong> ${escapeHtml(x.fix)}</p>
            ${x.examples?.length ? `<ul class="plain-list mono">${x.examples.slice(0, SHOWN).map((e, i) => `<li>${exampleHtml(e, x.targets?.[i])}</li>`).join("")}</ul>${x.examples.length > SHOWN ? `<p class="muted">…and ${fmtNum(x.examples.length - SHOWN)} more</p>` : ""}` : ""}
          </details>`;
}

/**
 * The card's buttons: Show all on page (only when a finding has a place on the page) and the two copies.
 * @param {{findings: Array, issuesShown: boolean}} model
 * @returns {string}
 */
export function findingsActionsHtml({ findings, issuesShown }) {
  return `<div class="actions">
        ${findings.some((x) => x.targets?.length) ? pageToggle("toggle-issues", "findings", issuesShown, "Show all on page") : ""}
        <button type="button" class="secondary-btn copy-btn" id="copy-dev" data-copy-fn="issuesMarkdown">Copy for a developer</button>
        <button type="button" class="secondary-btn copy-btn" id="copy-ai" data-copy-fn="aiPrompt">Copy for AI</button>
      </div>`;
}

/** The note under the buttons. */
export function findingsNoteHtml() {
  return `<p class="muted">"Copy for AI" copies a prompt with this page's data for ChatGPT, Claude or Gemini.</p>`;
}

/**
 * The whole card: every problem from every check, most important first. Only "Show all" can draw 10
 * or more findings, so only it gets the skip button (a filter keeps the top 8).
 * @param {{findings: Array & {leftOut?: Array}, open: boolean, showAll: boolean, openWhy: Set<string>, issuesShown: boolean}} model
 *   open: the card itself; openWhy: the data-fid of every fold the reader had open
 * @returns {string}
 */
export function findingsCardHtml({ findings: f, open, showAll, openWhy, issuesShown }) {
  const shown = showAll ? f : f.slice(0, SHOWN);
  return `<details class="card collapsible" id="findings-card"${open ? " open" : ""}>
    <summary id="findings-summary" data-focus-fallback><h2 class="card-title">Fix this first</h2>
      ${summaryTagsHtml(f)}</summary>
    <div class="card-body">
      ${findingsTopHtml(f, openWhy.has("left-out"))}
      ${f.length ? `${skipButton(shown.length, "findings", "finding-items")}<ol class="finding-list" id="finding-items">${shown.map((x) => `<li class="finding">
          ${findingHeadHtml(x)}
          ${findingWhyHtml(x, openWhy.has(x.id))}
        </li>`).join("")}</ol>
      ${f.length > SHOWN ? `<button type="button" class="link-btn" id="findings-more">${showAll ? `Show the top ${SHOWN}` : `Show all ${f.length}`}</button>` : ""}`
      : "<p class=\"muted\">The automated checks found nothing to fix. Still read the page as a visitor would.</p>"}
      ${findingsActionsHtml({ findings: f, issuesShown })}
      ${findingsNoteHtml()}
    </div>
  </details>`;
}
