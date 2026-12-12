// "Check how a missing page answers" (X19): its result in the Technical tab's Server answer card, and its row
// in the report's server answer table (REPORT_PARTS.missingPageRows). Pure, as every lib/views/ module. Where a
// redirect ended comes from the site, so it is escaped, cut to 300 characters and may break anywhere. Status
// is a word with a symbol (tag), never colour alone.
import { escapeHtml, tag, displayUrl } from "../popup-helpers.js";

/** A cell or line never holds more than this many characters of an address from the site. */
const MAX_URL = 300;

/** An address as a reader sees it, cut to MAX_URL characters. */
function shownUrl(url) {
  const c = [...displayUrl(url)];
  return c.length > MAX_URL ? `${c.slice(0, MAX_URL - 1).join("")}…` : c.join("");
}

/** The made-up address's path, for the line on what the site's logs may show. */
function probePath(probeUrl) {
  try { return new URL(probeUrl).pathname; } catch { return ""; }
}

/** What came back, in words, without the address: for the table cell and the report line. */
function answerWords(m) {
  if (m.status) return `HTTP ${m.status}`;
  if (m.verdict === "redirect-hidden") return "a redirect";
  if (m.verdict === "redirect-local") return "a redirect to a local-network address";
  return "no answer";
}

/** Did it end on another address than the one asked for? Then that address is shown. */
const elsewhere = (m) => !!m.status && !!m.finalUrl && m.finalUrl !== m.probeUrl;

/**
 * The card's result: the headline (said once by the popup), what Needle asked and what it got, the hint, an
 * "Allow access to websites" button when only that lets Needle follow the redirect, and the address Needle
 * made up.
 * @param {import("../missing-page.js").MissingPageResult|null} m
 * @returns {string} HTML
 */
export function missingPageHtml(m) {
  if (!m) return "";
  const head = `<p>${tag(m.headline, m.kind)}</p>`;
  const hint = m.hint ? `<div class="hint">${escapeHtml(m.hint)}</div>` : "";
  if (m.requested === false) return `${head}${hint}`;
  const got = elsewhere(m)
    ? `<span class="mono">${escapeHtml(shownUrl(m.finalUrl))}</span> <span class="muted">${escapeHtml(answerWords(m))}</span>`
    : escapeHtml(answerWords(m));
  const allow = m.needsAccess
    ? '<div class="actions"><button type="button" class="secondary-btn" data-grant="all-sites" data-retry="missing-page-check">Allow access to websites</button></div>'
    : "";
  return `${head}
    <table class="data-table"><thead><tr><th scope="col">You request</th><th scope="col">You get</th></tr></thead><tbody>
      <tr><td class="mono wrap-anywhere">${escapeHtml(shownUrl(m.probeUrl))}</td><td class="wrap-anywhere">${got}</td></tr>
    </tbody></table>
    ${hint}${allow}
    <p class="muted">${escapeHtml(`Needle asked for ${probePath(m.probeUrl)}, an address that can't exist. The site's logs may show it; the name says it was Needle.`)}</p>`;
}

/**
 * The report's row in the server answer table, only when the check ran: the headline, what Needle asked for
 * and got, the hint, and when it was checked.
 * @param {{missingPage?: (import("../missing-page.js").MissingPageResult)|null}} input
 * @param {{esc: Function, tag: Function, kvTable: Function}} helpers - the report's own
 * @returns {Array<[string, string]>}
 */
export function missingPageReportRows(input, { esc, tag: reportTag }) {
  const m = input?.missingPage;
  if (!m?.verdict) return [];
  const asked = m.requested === false ? ""
    : elsewhere(m) ? `Needle asked for ${shownUrl(m.probeUrl)} and got ${shownUrl(m.finalUrl)} (${answerWords(m)}).`
      : `Needle asked for ${shownUrl(m.probeUrl)} and got ${answerWords(m)}.`;
  const at = typeof m.at === "number" && Number.isFinite(m.at) ? new Date(m.at) : null;
  const when = at ? `Checked on ${at.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}.` : "";
  const lines = [asked, m.hint, when].filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join("");
  return [["Missing pages", `${reportTag(m.headline, m.kind)}${lines}`]];
}
