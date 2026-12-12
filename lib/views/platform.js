// N4's first step: the Technical tab's Platform card and the report's Platform section, from content.js's
// generators (each <meta name="generator">, at most 10, each cut at 100 characters). Information only: the
// page's own words about itself, never scored and never a finding. Each tag is page text, in <bdi>.
import { escapeHtml, row, pageText } from "../popup-helpers.js";

const PLATFORM_NOTE = "As the page names itself in its own tags.";

/** The tags as one value: one as text, several as a list, a muted none without any. */
function tagsHtml(generators, listClass) {
  if (!generators.length) return '<span class="muted">none</span>';
  if (generators.length === 1) return pageText(generators[0]);
  return `<ul${listClass ? ` class="${listClass}"` : ""}>${generators.map((g) => `<li>${pageText(g)}</li>`).join("")}</ul>`;
}

const label = (generators) => (generators.length === 1 ? "Generator tag" : "Generator tags");
const tagsOf = (onpage) => (Array.isArray(onpage?.generators) ? onpage.generators : []);

/**
 * The Platform card, last in the Technical tab.
 * @param {Object|null} onpage - content.js's result
 * @returns {string} HTML
 */
export function platformCardHtml(onpage) {
  const generators = tagsOf(onpage);
  return `<div class="card" id="platform-card">
      <h2>Platform</h2>
      <p class="muted">${escapeHtml(PLATFORM_NOTE)}</p>
      ${row(label(generators), tagsHtml(generators, "plain-list"))}
    </div>`;
}

/**
 * The report's Platform section, last in Technical.
 * @param {Object|null} onpage
 * @param {{esc: Function, kvTable: Function}} h - lib/export.js's PART_HELPERS
 * @returns {string} HTML
 */
export function platformReportHtml(onpage, h) {
  const generators = tagsOf(onpage);
  return `<div id="platform">
    <h3>Platform</h3>
    <p class="muted">${h.esc(PLATFORM_NOTE)}</p>
    ${h.kvTable([[label(generators), tagsHtml(generators, "")]])}
  </div>`;
}
