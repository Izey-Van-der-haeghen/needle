// The release check's result in the Compare tab, as HTML (lib/release.js builds the model). Pure, as every
// lib/views/ module: hosts, addresses and page texts come from servers, so each is escaped here; popup.js
// draws the card with one rerender call. Status is a word with a symbol (tag), never colour alone.
import { escapeHtml, tag, row, displayUrl } from "../popup-helpers.js";
import { readableHost } from "../idn.js";
import { NO_COOKIES } from "../release.js";

/** A problem's weight as a word, as Fix this first says it: the symbol beside it is hidden from screen readers. */
const WEIGHT = { bad: "High", warn: "Medium" };

/** Each field's state as a word and a tag kind. */
const STATE = {
  same: ["same", "good"],
  differs: ["differs", "warn"],
  expected: ["expected on staging", "info"],
  unknown: ["not known", "neutral"]
};

/**
 * Text from a server, escaped, in its own direction (as pageText, through this module's escapeHtml, so
 * tests/popup-hostile-page-proof.test.js breaks it here too).
 */
const bdi = (t) => `<bdi>${escapeHtml(t)}</bdi>`;
/** A value from a server: an address shown readable. */
const shown = (v) => (v == null ? '<span class="muted">not known</span>' : bdi(/^https?:\/\//i.test(v) ? displayUrl(v) : v));
const list = (rows) => rows.map((r) => r.label).join(", ");

/**
 * The card.
 * @param {ReturnType<import("../release.js").buildRelease>} m
 * @returns {string} HTML
 */
export function releaseHtml(m) {
  const trouble = m.trouble.map((t) => `<div class="notice">
        <strong>${escapeHtml(t)}</strong>
        ${t.startsWith("Staging redirects to live") ? "" : `<div>${NO_COOKIES}</div>`}
      </div>`).join("");
  const problems = m.leaks.length ? `<h3>Problems on live</h3>
      <ol class="finding-list">${m.leaks.map((l) => `
        <li class="finding">
          <div class="finding-head">${tag(WEIGHT[l.kind], l.kind)} <span class="finding-title">${escapeHtml(l.title)}</span></div>
          ${l.values.length ? `<ul class="plain-list mono">${l.values.map((v) => `<li class="wrap-anywhere">${shown(v)}</li>`).join("")}</ul>` : ""}
          ${l.fix ? `<p><strong>Fix:</strong> ${escapeHtml(l.fix)}</p>` : ""}
        </li>`).join("")}
      </ol>` : "";
  // A side that didn't load has no fields to compare: its notice says why.
  let fields = "";
  if (!m.trouble.length) {
    const marked = m.rows.filter((r) => r.state === "differs" || r.state === "expected");
    const same = m.rows.filter((r) => r.state === "same");
    const unknown = m.rows.filter((r) => r.state === "unknown");
    fields = `${marked.length ? `<h3>What differs</h3>
      ${marked.map((r) => `<div class="meta-field">
        <div class="meta-label">${escapeHtml(r.label)} ${tag(...STATE[r.state])}</div>
        <div class="meta-value">${row("Live", shown(r.live))}${row("Staging", shown(r.staging))}</div>
      </div>`).join("")}` : ""}
      ${same.length ? `<p class="muted">The same on both: ${escapeHtml(list(same))}.</p>` : ""}
      ${unknown.length ? `<p class="muted">Not known: ${escapeHtml(list(unknown))}. One side couldn't say.</p>` : ""}`;
  }
  return `<div class="card" id="release-card">
      <h2>Release check</h2>
      <p class="verdict-counts">${tag(m.verdict.text, m.verdict.kind)}</p>
      ${m.expected && !m.trouble.length ? `<p class="muted">Some differences are expected on staging; they're marked.</p>` : ""}
      <p class="muted wrap-anywhere">Live: ${bdi(readableHost(m.liveHost))} · Staging: ${bdi(readableHost(m.stagingHost))} · Path: ${bdi(displayUrl(m.path))} · the HTML each server sends, before JavaScript</p>
      ${trouble}
      ${problems}
      ${fields}
      <div class="actions"><button type="button" class="secondary-btn" data-copy-fn="releaseMarkdown">Copy Markdown</button></div>
      <p class="muted">Needle reads the HTML each server sends, without cookies and before JavaScript. What JavaScript changes shows in On-page when you audit each page in a tab.</p>
    </div>`;
}
