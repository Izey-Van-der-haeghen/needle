// X5 "Meta refresh": the Server answer's refresh rows as HTML, in the popup's card and in the report's
// table, from lib/technical.js's refreshRows (one model, so both say the same words). The address is page
// text: escaped here, and shown readable (displayUrl).
import { escapeHtml, tag, row, displayUrl } from "../popup-helpers.js";
import { refreshRows } from "../technical.js";

/**
 * A row's value: its status word, its words, its address, then its hint.
 * @param {import("../technical.js").RefreshRow} r
 * @param {{esc: (s: string) => string, tag: (text: string, kind: string) => string, code: string}} h - the
 *   popup's or the report's escaping and status tag, and the class of an address
 */
function valueHtml(r, h) {
  const words = r.text ? (r.muted ? `<span class="muted">${h.esc(r.text)}</span>` : h.esc(r.text)) : "";
  const parts = [r.tag ? h.tag(...r.tag) : "", words, r.url ? `<span class="${h.code}">${h.esc(displayUrl(r.url))}</span>` : ""];
  return parts.filter(Boolean).join(" ") + (r.hint ? `<div class="hint">${h.esc(r.hint)}</div>` : "");
}

/**
 * The Server answer card's rows, after Redirects. The Meta refresh value has an id: the hostile-page
 * harness and the announcement test find it by it.
 * @param {Object|null} tech - the server check, with the server view the popup added
 * @returns {string} HTML; empty without a server answer
 */
export function refreshRowsHtml(tech) {
  const h = { esc: escapeHtml, tag, code: "mono" };
  return refreshRows(tech).map((r) => row(escapeHtml(r.label), r.label === "Meta refresh" ? `<div id="server-refresh-meta">${valueHtml(r, h)}</div>` : valueHtml(r, h))).join("");
}

/**
 * The same rows for the report's server answer table, with the report's own helpers.
 * @param {Object|null} tech
 * @param {{esc: Function, tag: Function}} h - lib/export.js's PART_HELPERS
 * @returns {Array<[string, string]>} [label, valueHtml]
 */
export function refreshReportRows(tech, h) {
  return refreshRows(tech).map((r) => [r.label, valueHtml(r, { esc: h.esc, tag: h.tag, code: "code" })]);
}
