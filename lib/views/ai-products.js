// "Can AI products use this page?": the AI tab's first card, as HTML (lib/ai-verdict.js builds the model).
// Pure functions of plain data, as every lib/views/ module: each text can hold page text (a robots.txt
// rule), so each is escaped here; popup.js draws the card with one rerender call.
import { escapeHtml, tag } from "../popup-helpers.js";
import { AI_VERDICT_LABEL, AI_PRODUCTS_TITLE, AI_PRODUCTS_INTRO, verdictCounts, aiSourcesTitle } from "../labels.js";
import { usagePrefsText } from "../ai-prefs.js";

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

/**
 * "Usage preferences (information only)", inside the AI search readiness card after the crawler list
 * (lib/ai-prefs.js reads them). The line, the agent names and the rule come from robots.txt, so each is
 * escaped. No status tags: nothing here is a verdict, and nothing is scored. The whole block may break
 * anywhere (overflow-wrap is inherited), so a long key or agent name never makes the tab scroll sideways.
 * @param {ReturnType<import("../ai-prefs.js").readUsagePrefs>|null} prefs
 * @returns {string} HTML
 */
export function usagePrefsHtml(prefs) {
  if (!prefs) return "";
  const t = usagePrefsText(prefs);
  const muted = (s) => (s ? `<p class="muted">${escapeHtml(s)}</p>` : "");
  const signals = t.signals.map((s) => `
      <p><strong>${escapeHtml(s.title)}</strong>: <span class="mono">${escapeHtml(s.raw)}</span></p>
      ${s.unreadable ? `<p class="hint">${escapeHtml(s.unreadable)}</p>` : ""}
      <ul class="plain-list">${s.values.map((v) => `<li>${escapeHtml(v)}</li>`).join("")}</ul>
      ${muted(s.unknownKeys)}
      ${muted([s.applies, s.notFor].filter(Boolean).join(" "))}`).join("");
  const training = t.training ? `
      <p><strong>${escapeHtml(t.training.title)}</strong>: ${escapeHtml(t.training.value)}${t.training.rule ? ` <span class="mono">${escapeHtml(t.training.rule)}</span>` : ""}</p>
      ${muted(t.training.note)}` : "";
  return `<div id="usage-prefs" class="wrap-anywhere">
      <h3>${escapeHtml(t.title)} <span class="muted">${escapeHtml(t.note)}</span></h3>
      ${muted(t.empty)}${signals}${muted(t.more)}${muted(t.cut)}${training}${muted(t.footer)}
    </div>`;
}
