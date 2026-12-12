// X16 (step 24 of 1.1.0): the Structured data card's "Worth adding", with a JSON-LD starter (lib/schema-starter.js)
// under each suggestion that has one, closed (notes: docs-schema.md 4.1). A starter shows its status as word and
// symbol, the block exactly as Copy writes it in a focusable region, what was filled from the page, what to fill
// in and what can be added. Once per card: what a starter is and isn't, and one Rich Results Test link that
// carries no page address, with words that tell it from the card's own link to test the page (review S3). "Not ready" keeps Copy in the Tab order, aria-disabled, with the reason in
// the status line (review minor 8). Page text is escaped here, at each use, and set in <bdi>.
import { escapeHtml, tag } from "../popup-helpers.js";
import { ICON } from "./icons.js";
import { buildStarters, checkStarter, starterStatus, starterText } from "../schema-starter.js";

const NOTE = "A starter holds only what this page shows; check every value before you publish. Structured data can make the page eligible for rich results in Google. Google doesn't need it for AI Overviews or AI Mode.";
/** The Rich Results Test without a page address: the reader pastes the starter under Code. */
const RICH_RESULTS_TEST = "https://search.google.com/test/rich-results";

/** Page text, escaped, in its own direction. */
const pageWords = (v) => `<bdi>${escapeHtml(v)}</bdi>`;

/**
 * One starter, closed: its summary, status line, block, lists and Copy.
 * @param {import("../schema-starter.js").Starter} starter
 * @param {{suggestion: string, index: number, uid: string, now?: Date|number}} where - the suggestion's type and the
 *   starter's place in it, and the moment it was built (Copy builds the starter again from them at the click), and
 *   an id prefix unique in the card
 * @returns {string} HTML
 */
export function starterHtml(starter, { suggestion, index, uid, now = Date.now() }) {
  const status = starterStatus(starter, checkStarter(starter));
  const type = escapeHtml(starter.type);
  const statusId = `${uid}-status`;
  const list = (title, items) => (items.length ? `<h4>${escapeHtml(title)}</h4><ul class="plain-list">${items.join("")}</ul>` : "");
  // The toast says what to do next: paste it, or fill in the REPLACE values first.
  const copyFn = status.kind === "good" ? "schemaStarter" : "schemaStarterFill";
  return `<details class="sub starter" data-suggestion="${escapeHtml(suggestion)}">
      <summary>Starter JSON-LD<span class="visually-hidden"> for ${type}</span> ${tag(status.tag, status.kind)}</summary>
      <p class="starter-status" id="${escapeHtml(statusId)}">${escapeHtml(status.text)}</p>
      ${starter.note ? `<p class="hint">${escapeHtml(starter.note)}</p>` : ""}
      <pre class="code" tabindex="0" role="region" aria-label="Starter JSON-LD: ${type}">${escapeHtml(starterText(starter))}</pre>
      ${list("Filled from this page", starter.filled.map((f) => `<li><span class="mono">${escapeHtml(f.prop)}</span>: "${pageWords(f.value)}", ${escapeHtml(f.from)}</li>`))}
      ${list("To fill in", starter.toFill.map((t) => `<li><span class="mono">${escapeHtml(t.prop)}</span>: ${escapeHtml(t.why)}</li>`))}
      ${list("You can add", starter.canAdd.map((c) => `<li>${escapeHtml(c)}</li>`))}
      <div class="actions"><button type="button" class="secondary-btn copy-btn" data-copy-fn="${copyFn}" data-suggestion="${escapeHtml(suggestion)}" data-starter="${Number(index) || 0}" data-now="${Number(new Date(now)) || 0}"${status.canCopy ? "" : ` aria-disabled="true" aria-describedby="${escapeHtml(statusId)}"`}>Copy starter<span class="visually-hidden"> (${type})</span></button></div>
    </details>`;
}

/**
 * The card's "Worth adding": each suggestion with its type, priority and reason, and its starters.
 * @param {Array<{type: string, priority: string, reason: string}>} suggestions - suggestMissingSchemas' answer
 * @param {Object} onpage - content.js's result
 * @param {{now?: Date|number}} [opts] - now: the moment the starters are built, which a date "after today" is
 *   counted from (lib/dates.js); Copy builds them again with it
 * @returns {string} HTML, "" without suggestions
 */
export function worthAddingHtml(suggestions, onpage, { now = Date.now() } = {}) {
  if (!Array.isArray(suggestions) || !suggestions.length) return "";
  let count = 0;
  const items = suggestions.map((s) => {
    const starters = buildStarters(s, onpage, { now }).map((st, i) => starterHtml(st, { suggestion: s.type, index: i, uid: `starter-${count++}`, now })).join("");
    return `<li><strong>${escapeHtml(s.type)}</strong> <span class="muted">${escapeHtml(s.priority)} priority</span><div class="hint">${escapeHtml(s.reason)}</div>${starters}</li>`;
  }).join("");
  return `<div id="schema-starters"><h3>Worth adding</h3><ul class="plain-list">${items}</ul>${count ? `
      <p class="muted">${escapeHtml(NOTE)}</p>
      <div class="actions"><a class="link-btn" href="${RICH_RESULTS_TEST}" target="_blank" rel="noopener noreferrer">Test a starter in the Rich Results Test ${ICON.external}</a></div>
      <p class="hint">Paste it under Code.</p>` : ""}</div>`;
}
