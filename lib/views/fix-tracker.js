// The fix tracker (X3, step 17), as HTML: its line at the top of Fix this first, the fold under the line, the
// marks in the list, the "I've fixed it, check again" row, and its part of the report (lib/export.js
// REPORT_PARTS.fixTracker). Findings are named by FINDING_INFO's names, never page text;
// every value is still escaped, since a comparison is built from what storage holds.
import { escapeHtml, tag, displayUrl } from "../popup-helpers.js";
import { countOf } from "../findings.js";
import { trackerSummary, trackerParts, trackerLead, trackerSentence, skipLine, notComparedLine } from "../changes.js";

/** The hint under the check-again button: what it does, and the reload's traps (the X3 reload probe). */
export const FIX_CHECK_HINT = "Reloads the page and audits it again, then shows what got fixed. Save your work in the page first, and clear your site's cache or CDN if it has one. If Chrome asks to resend a form, cancel and open the page's address again.";

const FIXED_MEANS = "“Fixed” means Needle no longer finds it on this page. Google sees the change after it crawls the page again.";
const NOTHING_ELSE = "Needle finds nothing else to fix.";
/** Why a finding isn't compared, by compareRun's why. */
const NOT_COMPARED_WHY = {
  cfg: "your image rules in Settings changed.",
  rendered: "the page after JavaScript wasn't read in both audits.",
  ai: "the AI checks didn't finish in both audits.",
  robots: "robots.txt couldn't be read in both audits.",
  "verdicts-google": "robots.txt couldn't be checked fully for Googlebot in both audits.",
  "verdicts-bing": "robots.txt couldn't be checked fully for Bingbot in both audits.",
  "verdicts-ai": "robots.txt couldn't be checked fully for the AI bots in both audits.",
  sitemap: "the sitemap couldn't be checked in both audits.",
  server: "the server sent a page that moves on at once in one of the audits."
};
// A screen reader reads commas between the parts; the screen shows dots.
const SEP = `<span aria-hidden="true"> · </span><span class="visually-hidden">, </span>`;

const list = (v) => (Array.isArray(v) ? v : []);
const many = (n) => Number.isInteger(n) && n > 1;
const ready = (model) => model && !model.skip && Array.isArray(model.fixed) && Array.isArray(model.added) && Array.isArray(model.open);
/** Something got fixed, and nothing else is listed: no finding is open or new. */
const allDone = (model, listEmpty) => listEmpty && list(model.fixed).length > 0 && !list(model.open).length && !list(model.added).length;

/**
 * The line as one sentence, as the summary reads: what popup.js announces when focus can't go to it.
 * @param {Object} model - compareRun's result or {skip}
 * @param {{listEmpty?: boolean, recheck?: boolean}} [opts] - listEmpty: Fix this first lists nothing; recheck: the
 *   audit of a Refresh or a check-again (trackerSummary)
 * @returns {string}
 */
export function trackerLine(model, { listEmpty = false, recheck = false } = {}) {
  const sentence = trackerSentence(model, { recheck, listEmpty });
  return !model?.skip && allDone(model, listEmpty) ? `${sentence}. ${NOTHING_ELSE}` : sentence;
}

/** One item of a list in the fold: its symbol for the eye, its words for everyone. */
const item = (sym, text) => `<li>${sym ? `<span aria-hidden="true">${sym} </span>` : ""}${escapeHtml(text)}</li>`;
const section = (title, items) => (items.length ? `<h3>${escapeHtml(title)}</h3><ul class="plain-list">${items.join("")}</ul>` : "");

/**
 * The tracker at the top of Fix this first.
 * @param {{state?: "none"|"pending"|"ready", model?: Object|null, open?: boolean, listEmpty?: boolean, recheck?: boolean}} opts -
 *   pending: this URL has a record and the comparison waits for the checks; model: compareRun's result or
 *   {skip}; open: the reader had the fold open; listEmpty: Fix this first lists nothing; recheck: the audit of a
 *   Refresh or a check-again, which says first when nothing moved (trackerSummary)
 * @returns {string}
 */
export function fixTrackerHtml({ state = "none", model = null, open = false, listEmpty = false, recheck = false } = {}) {
  if (state === "pending") return `<p class="muted fix-tracker">Comparing with your last audit…</p>`;
  if (state !== "ready" || !model) return "";
  if (model.skip) return `<p class="muted fix-tracker">${escapeHtml(skipLine(model.skip))}</p>`;
  if (!ready(model)) return "";
  const { lead, parts } = trackerSummary(model, { recheck, listEmpty });
  const words = parts.map(([text, kind]) => (kind ? tag(text, kind) : `<span>${escapeHtml(text)}</span>`)).join(SEP);
  const line = `${escapeHtml(lead)}${parts.length ? `: ${words}` : ""}${allDone(model, listEmpty) ? `<span>. ${NOTHING_ELSE}</span>` : ""}`;
  const fixed = model.fixed.filter((x) => !x?.site);
  const siteFixed = model.fixed.filter((x) => x?.site);
  const counted = model.open.filter((x) => x && x.before !== x.after);
  const update = model.updatedFrom && model.updatedTo
    ? `<p class="muted">Needle was updated since that audit (${escapeHtml(model.updatedFrom)} → ${escapeHtml(model.updatedTo)}). Some changes may come from Needle's own rules.</p>` : "";
  return `<details class="sub fix-tracker" id="fix-tracker" data-fid="fix-tracker"${open ? " open" : ""}><summary id="fix-tracker-summary"><span>${line}</span></summary>
        ${section("Fixed", fixed.map((x) => item("✓", many(x.before) ? `${x.name} (${x.before} before)` : x.name)))}
        ${section("Fixed, whole site: robots.txt, sitemap and server", siteFixed.map((x) => item("✓", x.name)))}
        ${section("New", model.added.map((x) => item("!", many(x?.after) ? `${x.name} (${x.after})` : x?.name)))}
        ${section("Fewer than before", counted.filter((x) => x.after < x.before).map((x) => item("", `${x.name}: ${x.before} → ${x.after}`)))}
        ${section("More than before", counted.filter((x) => !(x.after < x.before)).map((x) => item("", `${x.name}: ${x.before} → ${x.after}`)))}
        ${section("Not compared", list(model.notCompared).map((x) => item("", `${x?.name}: ${Object.hasOwn(NOT_COMPARED_WHY, x?.why) ? NOT_COMPARED_WHY[x.why] : "it wasn't checked in both audits."}`)))}
        ${update}<p class="muted">${escapeHtml(FIXED_MEANS)}</p>
        <p class="muted">${escapeHtml(notComparedLine())}</p>
      </details>`;
}

/**
 * After a finding's title in the list: "new" (! tag) when it is new since the last audit, or a muted
 * "(was 5)" when it is still open with another count. The count must still be the one compared: a redraw
 * after the image rules changed shows no stale "was".
 * @param {Object|null} model
 * @param {Object} finding
 * @returns {string}
 */
export function trackerMarkHtml(model, finding) {
  if (!ready(model) || !finding) return "";
  if (model.added.some((x) => x?.id === finding.id)) return ` ${tag("new", "warn")}`;
  const o = model.open.find((x) => x?.id === finding.id);
  return o && o.before !== o.after && countOf(finding) === o.after ? ` <span class="muted">(was ${escapeHtml(o.before)})</span>` : "";
}

/** What the busy check-again shows, in the words popup.js announces when it starts. */
export const FIX_CHECK_BUSY = "Reloading the page to check it again…";

/** The note shows at most this many characters of the address a check-again's reload ended on: it is the site's. */
const MOVED_MAX = 200;
/** The address a reload ended on, as people read it (hidden characters shown escaped), cut with "…". */
function movedAddress(url) {
  const c = [...displayUrl(url)];
  return c.length > MOVED_MAX ? `${c.slice(0, MOVED_MAX - 1).join("")}…` : c.join("");
}
const MOVED = ["The page moved to ", " when it reloaded."];

/**
 * Why a check-again shows no comparison when its reload ended on another address: the popup audits that page as
 * a new one. popup.js says it in the same sentence as "Page analysed"; the note under the button is the same words.
 * @param {string} url - the address the tab is on now
 * @returns {string}
 */
export function movedSentence(url) {
  return `${MOVED[0]}${movedAddress(url)}${MOVED[1]}`;
}

/** The note's HTML: a sentence, or where the reload ended ({movedTo}), the address isolated from the words around it
 *  and free to break anywhere, so a long one never makes a narrow panel scroll sideways. */
function noteHtml(note) {
  if (note && typeof note === "object") return typeof note.movedTo === "string" ? `${escapeHtml(MOVED[0])}<bdi class="wrap-anywhere">${escapeHtml(movedAddress(note.movedTo))}</bdi>${escapeHtml(MOVED[1])}` : "";
  return note ? escapeHtml(note) : "";
}

/**
 * The check-again's note on its own, for Fix this first when its list is empty: the page a reload ended on can have
 * nothing to fix, and there is no button then, but the note still says where the page moved.
 * @param {string|{movedTo: string}} [note]
 * @returns {string} HTML, or ""
 */
export function fixCheckNoteHtml(note = "") {
  const said = noteHtml(note);
  return said ? `<p id="fix-check-note">${said}</p>` : "";
}

/**
 * "I've fixed it, check again", in its own row under the list, with its hint, and the note when the reload
 * didn't happen or ended on another address.
 * @param {{note?: string|{movedTo: string}, busy?: boolean}} [opts] - note: why the reload didn't happen, or
 *   {movedTo}: the address it ended on; busy: waiting for the reload (aria-disabled, so a redraw meanwhile keeps it
 *   busy and keyboard focus stays on it), with what it does in words on screen; no role: popup.js says it once
 * @returns {string}
 */
export function fixCheckHtml({ note = "", busy = false } = {}) {
  const said = fixCheckNoteHtml(note);
  return `<div class="actions"><button type="button" class="secondary-btn" id="fix-check-again" aria-describedby="fix-check-hint"${busy ? ' aria-disabled="true"' : ""}>I've fixed it, check again</button></div>${busy ? `
      <div class="loading" id="fix-check-busy">${escapeHtml(FIX_CHECK_BUSY)}</div>` : ""}
      <p class="muted" id="fix-check-hint">${escapeHtml(FIX_CHECK_HINT)}</p>${said ? `
      ${said}` : ""}`;
}

/**
 * The report, under Fix this first's heading: since when, by date and time, the Fixed and New lists and what
 * "fixed" means; or why this audit wasn't compared. Empty without a comparison.
 * @param {{tracker?: Object|null, findings?: Array|null}} input - buildHtmlReport's input; findings: what Fix this
 *   first lists under it, which decides between "Nothing to fix" and "No change in the compared checks"
 * @param {{esc: Function, tag: Function}} h - the report's helpers
 * @returns {string}
 */
export function fixTrackerReportHtml({ tracker: t = null, findings = null } = {}, { esc, tag: rtag }) {
  if (t?.skip) return `<p class="muted">${esc(skipLine(t.skip))}</p>`;
  if (!ready(t) || !Number.isFinite(t.since)) return "";
  const { parts } = trackerParts(t);
  const when = new Date(t.since).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
  const words = parts.map(([text, kind]) => (kind ? rtag(text, kind) : esc(text))).join(", ");
  const names = (items) => `<ul>${items.map((x) => `<li>${x?.site ? "Whole site: " : ""}${esc(x?.name)}</li>`).join("")}</ul>`;
  const fixed = [...t.fixed.filter((x) => !x?.site), ...t.fixed.filter((x) => x?.site)];
  const lead = `${trackerLead(t, { listEmpty: Array.isArray(findings) && !findings.length })} of ${when}`;
  return `<p class="fix-tracker-head">${parts.length ? `<strong>${esc(`${lead}:`)}</strong> ${words}` : `<strong>${esc(lead)}</strong>`}</p>
    ${fixed.length ? `<h3>Fixed since then</h3>${names(fixed)}` : ""}
    ${t.added.length ? `<h3>New since then</h3>${names(t.added)}` : ""}
    <p class="muted">${esc(FIXED_MEANS)}</p>`;
}
