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
import { FINDING_FILTERS, filterFindings, hiddenSeverities, fixInfoText } from "../fix-info.js";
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
  const who = fixInfoText(x);
  return `<details class="sub" data-fid="${id}"${open ? " open" : ""}><summary id="why-${id}" aria-describedby="ft-${id}">Why and how · ${escapeHtml(x.area)}<span class="visually-hidden">: ${escapeHtml(nameBit(x.title))}</span></summary>
            ${who ? `<p class="muted">${escapeHtml(who)}</p>` : ""}<p>${escapeHtml(x.why)}</p><p><strong>Fix:</strong> ${escapeHtml(x.fix)}</p>
            ${x.examples?.length ? `<ul class="plain-list mono">${x.examples.slice(0, SHOWN).map((e, i) => `<li>${exampleHtml(e, x.targets?.[i])}</li>`).join("")}</ul>${x.examples.length > SHOWN ? `<p class="muted">…and ${fmtNum(x.examples.length - SHOWN)} more</p>` : ""}` : ""}
          </details>`;
}

/**
 * The card's buttons: Show all on page (only when a finding has a place on the page) and the three
 * copies. Copy for a writer is always there, so the row doesn't jump when the AI checks add a finding.
 * @param {{findings: Array, issuesShown: boolean|string}} model - findings: the list as the filter shows it;
 *   issuesShown: whether marks are on the page (popup.js: false, "all" or "one")
 * @returns {string}
 */
export function findingsActionsHtml({ findings, issuesShown }) {
  return `<div class="actions">
        ${findings.some((x) => x.targets?.length) ? pageToggle("toggle-issues", "findings", issuesShown, "Show all on page") : ""}
        <button type="button" class="secondary-btn copy-btn" id="copy-dev" data-copy-fn="issuesMarkdown">Copy for a developer</button>
        <button type="button" class="secondary-btn copy-btn" id="copy-writer" data-copy-fn="writerMarkdown">Copy for a writer</button>
        <button type="button" class="secondary-btn copy-btn" id="copy-ai" data-copy-fn="aiPrompt">Copy for AI</button>
      </div>`;
}

/** The note under the buttons. */
export function findingsNoteHtml() {
  return `<p class="muted">"Copy for AI" copies a prompt with this page's data for ChatGPT, Claude or Gemini.</p>`;
}

/** Brings every finding back from under a filter; popup.js gives focus to "All" afterwards. */
const UNFILTER = `<button type="button" class="link-btn" id="findings-unfilter">Show all findings</button>`;

/**
 * Fix this first's filters, only when there are findings: All, What I can fix myself, Quick wins, each
 * with its count, one pressed (aria-pressed; the label never changes with it). Under a filter: its hint,
 * then what it hides that is critical or high (verdict first), or that it leaves nothing.
 * @param {{findings: Array, filter: string}} model - filter: a key of FINDING_FILTERS
 * @returns {string}
 */
export function findingsFilterHtml({ findings: f, filter }) {
  if (!f.length) return "";
  const buttons = Object.entries(FINDING_FILTERS).map(([key, { label }]) =>
    `<button type="button" class="filter-btn${key === filter ? " active" : ""}" aria-pressed="${key === filter}" data-filter-val="${key}" id="filter-findings-${key}">${escapeHtml(`${label} ${fmtNum(filterFindings(f, key).length)}`)}</button>`).join("");
  const on = filter !== "all" && FINDING_FILTERS[filter];
  const shown = on ? filterFindings(f, filter) : f;
  const hidden = on ? hiddenSeverities(f, shown) : [];
  return `<div class="filter-row" role="group" aria-label="Filter findings" data-filter-group="findings">${buttons}</div>${on ? `
      <p class="muted" id="findings-filter-hint">${escapeHtml(on.hint)}</p>
      ${!shown.length ? `<p id="findings-filter-note">${escapeHtml(on.empty(f.length))} ${UNFILTER}</p>`
        : hidden.length ? `<p id="findings-filter-note">Hidden by this filter: ${hidden.map(([sv, n]) => tag(`${fmtNum(n)} ${sv}`, SEV_KIND[sv])).join(", ")}. ${UNFILTER}</p>` : ""}` : ""}`;
}

/**
 * The whole card: every problem from every check, most important first, as the filter shows them. The
 * list, its top 8, "Show all N", its skip button and "Show all on page" act on the filtered list; the
 * summary's tags count every finding. Only "Show all" can draw 10 or more findings, so only it gets the
 * skip button (a filter keeps the top 8).
 * @param {{findings: Array & {leftOut?: Array}, open: boolean, showAll: boolean, openWhy: Set<string>, issuesShown: boolean|string, filter?: string}} model
 *   open: the card itself; openWhy: the data-fid of every fold the reader had open; filter: a key of FINDING_FILTERS
 * @returns {string}
 */
export function findingsCardHtml({ findings: f, open, showAll, openWhy, issuesShown, filter = "all" }) {
  const key = Object.hasOwn(FINDING_FILTERS, filter) ? filter : "all";
  const list = filterFindings(f, key);
  const shown = showAll ? list : list.slice(0, SHOWN);
  return `<details class="card collapsible" id="findings-card"${open ? " open" : ""}>
    <summary id="findings-summary" data-focus-fallback><h2 class="card-title">Fix this first</h2>
      ${summaryTagsHtml(f)}</summary>
    <div class="card-body">
      ${findingsTopHtml(f, openWhy.has("left-out"))}
      ${findingsFilterHtml({ findings: f, filter: key })}
      ${list.length ? `${skipButton(shown.length, "findings", "finding-items")}<ol class="finding-list" id="finding-items">${shown.map((x) => `<li class="finding">
          ${findingHeadHtml(x)}
          ${findingWhyHtml(x, openWhy.has(x.id))}
        </li>`).join("")}</ol>
      ${list.length > SHOWN ? `<button type="button" class="link-btn" id="findings-more">${showAll ? `Show the top ${SHOWN}` : `Show all ${list.length}`}</button>` : ""}`
      : f.length ? "" : "<p class=\"muted\">The automated checks found nothing to fix. Still read the page as a visitor would.</p>"}
      ${findingsActionsHtml({ findings: list, issuesShown })}
      ${findingsNoteHtml()}
    </div>
  </details>`;
}
