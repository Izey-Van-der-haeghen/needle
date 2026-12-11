// "Can AI products use this page?": the AI tab's first card, as HTML (lib/ai-verdict.js builds the model).
// Pure functions of plain data, as every lib/views/ module: each text can hold page text (a robots.txt
// rule), so each is escaped here; popup.js draws the card with one rerender call.
import { escapeHtml, tag } from "../popup-helpers.js";
import { AI_VERDICT_LABEL, AI_PRODUCTS_TITLE, AI_PRODUCTS_INTRO, verdictCounts, aiSourcesTitle } from "../labels.js";

/** Each vendor page once, in the products' order. */
function sources(model) {
  const seen = new Map();
  for (const p of model.products) for (const d of p.docs || []) if (!seen.has(d.url)) seen.set(d.url, d);
  return [...seen.values()];
}

/**
 * The card.
 * @param {ReturnType<import("../ai-verdict.js").aiProductVerdicts>} model
 * @param {{sourcesOpen?: boolean, externalIcon?: string}} [opts] - sourcesOpen: the reader had the sources
 *   open; externalIcon: the popup's "opens in a new tab" icon (fixed SVG, not page text)
 * @returns {string} HTML
 */
export function aiProductsHtml(model, { sourcesOpen = false, externalIcon = "" } = {}) {
  const rows = model.products.map((p) => `
        <li>
          ${tag(...AI_VERDICT_LABEL[p.status])}
          <span class="product-name">${escapeHtml(p.name)}</span>
          ${p.reasons.map((r) => `<span class="product-why">${escapeHtml(r.text)}</span>`).join("")}
          ${p.notes.map((n) => `<span class="product-note">${escapeHtml(n)}</span>`).join("")}
        </li>`).join("");
  // The vendors' pages, in one fold: one Tab stop while it is closed. https only, and never the page's address.
  // Stable ids: a redraw (step 7) puts keyboard focus back on the summary or link the reader was on.
  const links = sources(model).filter((d) => /^https:\/\//i.test(d.url)).map((d, i) => `<li><a id="ai-src-${i}" href="${escapeHtml(d.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(d.label)} ${externalIcon}</a></li>`).join("");
  return `<div class="card" id="ai-products-card">
      <h2>${escapeHtml(AI_PRODUCTS_TITLE)}</h2>
      <p class="verdict-counts">${verdictCounts(model.counts).map((c) => tag(...c)).join(" ")}</p>
      <p class="muted">${escapeHtml(AI_PRODUCTS_INTRO)}</p>
      <ul class="verdict-list">${rows}
      </ul>
      ${model.pageNotes.map((n) => `<p class="muted">${escapeHtml(n)}</p>`).join("")}
      <details class="sub" id="ai-products-sources" data-fid="ai-products-sources"${sourcesOpen ? " open" : ""}><summary id="ai-products-sources-summary" data-focus-fallback>${escapeHtml(aiSourcesTitle(model.checked))}</summary><ul class="plain-list">${links}</ul></details>
    </div>`;
}

/**
 * How long the popup waits before it announces the card. "Page analysed" comes first, then, on a noindex
 * page, the note on the findings left out: 1.5 s after the findings list that loadGEO draws just before
 * this card. The card comes 2 s after that note, so the note is said in full and never cut off.
 */
export const AI_PRODUCTS_ANNOUNCE_MS = 3500;

/** What the popup announces once the card is drawn: its title and the counts, as the screen shows them. */
export function aiProductsSummary(model) {
  return `${AI_PRODUCTS_TITLE} ${verdictCounts(model.counts).map(([label]) => label).join(", ")}`;
}
