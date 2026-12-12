// robots.txt "Try a change" (X8): the editor in the Technical tab's robots.txt card, and a test's result. Pure, as
// every lib/views/ module. The editor is drawn empty: popup.js sets the draft through .value, so a "</textarea>" in
// robots.txt can't end it. Rules, paths and notes come from the site or the reader, so they are escaped and may
// break anywhere. Each verdict is a word with a symbol (tag), never colour alone; the tester recommends nothing.
import { escapeHtml, tag } from "../popup-helpers.js";
import { botStatus } from "../labels.js";
import { ROBOTS_NOT_CHECKED_NOTE } from "../export.js";
import { testerHeadline, TESTER_MAX_PATHS } from "../robots-tester.js";

/**
 * The "Try a change" button and its box, drawn closed: the editor, the hint, the paths field, Test and Copy, and
 * the result's place. Every control has an id: a redraw gives focus back by id (PLAN 2.7).
 * @param {{hint?: string}} [opts] - hint: what the editor holds of the live file when it isn't all of it
 *   (initialDraft), shown under the editor's own hint and part of the editor's description
 * @returns {string} HTML
 */
export function robotsTryFormHtml({ hint = "" } = {}) {
  return `<div class="actions"><button type="button" class="secondary-btn" id="robots-try" aria-expanded="false" aria-controls="robots-try-box">Try a change</button></div>
      <div id="robots-try-box" class="robots-try" hidden>
        <div class="field"><label for="robots-try-text">robots.txt, edited here only</label>
          <textarea id="robots-try-text" class="code" rows="12" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="robots-try-hint${hint ? " robots-try-live-hint" : ""}"></textarea></div>
        <div class="hint" id="robots-try-hint">Nothing is published or saved. Closing Needle discards the edit: copy it first. Rules are matched as Google's open-source parser does; other crawlers may read unusual rules differently.</div>
        ${hint ? `<div class="hint" id="robots-try-live-hint">${escapeHtml(hint)}</div>` : ""}
        <div class="field"><label for="robots-try-paths">Paths to test, one per line <span class="muted">(up to ${TESTER_MAX_PATHS})</span></label>
          <textarea id="robots-try-paths" class="code" rows="2" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></div>
        <div class="actions">
          <button type="button" class="secondary-btn" id="robots-try-run">Test the change</button>
          <button type="button" class="secondary-btn copy-btn" id="robots-try-copy" data-copy-fn="robotsDraft">Copy edited file</button>
        </div>
        <div id="robots-try-result"></div>
      </div>`;
}

/** A rule is shown with at most this many characters: a robots.txt line can be as long as the file. */
const RULE_MAX = 300;

/** The first max characters (code points) of a text, with "…" when it was longer. */
function cut(text, max) {
  const c = [...String(text)];
  return c.length > max ? `${c.slice(0, max - 1).join("")}…` : c.join("");
}

/** One side's verdict: its word and symbol, then the rule that decides it. */
function verdictHtml(crawler, v) {
  if (v.noFile) return `${tag("allowed", "good")} <span class="muted">(no file)</span>`;
  const [word, kind] = botStatus({ ...crawler, allowed: v.allowed }, !v.unknown);
  if (v.unchecked) return `${tag(word, kind)} <span class="muted">${escapeHtml(ROBOTS_NOT_CHECKED_NOTE)}</span>`;
  return `${tag(word, kind)}${v.rule ? ` <span class="mono wrap-anywhere">${escapeHtml(cut(v.rule, RULE_MAX))}</span>` : ""}`;
}

/**
 * The rows worth a line: a verdict that changed, or one without a verdict. With an unreadable live file nothing can
 * change, so the rows are those the edit blocks or couldn't check.
 */
function shownRows(result, rows) {
  if (result.live === "unknown") return rows.filter((r) => r.after.allowed !== true);
  return rows.filter((r) => r.changed || r.before.unchecked || r.after.unchecked);
}

/** A note or hint under the result; a quoted line or address may hold no place to break, so it breaks anywhere. */
const hintHtml = (text) => `<div class="hint wrap-anywhere">${escapeHtml(text)}</div>`;

/** A path as its caption and line show it: with "(cut)" when it was longer than the tester reads. */
const pathHtml = (p) => `<span class="mono wrap-anywhere">${escapeHtml(p.path)}</span>${p.cut ? " (cut)" : ""}`;

/**
 * A test's result: the headline the popup says (with the number of crawlers in muted text), the paths field's notes,
 * then per path a table of the verdicts that change, or a line saying none does.
 * @param {Awaited<ReturnType<import("../robots-tester.js").compareRobots>>|null} result - null: no path to test
 * @param {string[]} [notes] - parseTestPaths' notes
 * @returns {string} HTML
 */
export function robotsTryResultHtml(result, notes = []) {
  const head = testerHeadline(result);
  const lines = notes.map(hintHtml).join("");
  if (!result?.paths?.length) return `<p>${tag(head.text, head.kind)}</p>${lines}${hintHtml("Type a path such as /blog/, one per line.")}`;
  const crawlers = result.paths[0].rows.length;
  const extra = [
    result.cutBytes && "Google reads only the first 500 KiB of robots.txt; the rest of your edit was ignored."
  ].filter(Boolean).map(hintHtml).join("");
  const none = result.live === "unknown" ? tag("nothing blocked", "info") : tag("no verdict changes", "good");
  const perPath = result.paths.map((p) => {
    const rows = shownRows(result, p.rows);
    if (!rows.length) return `<p class="robots-try-path">${pathHtml(p)} ${none}</p>`;
    return `<table class="data-table robots-try-table"><caption>Verdicts for ${pathHtml(p)}</caption>
      <thead><tr><th scope="col">Crawler</th><th scope="col">Live file</th><th scope="col">Your edit</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><th scope="row">${escapeHtml(r.ua)} <span class="muted">${escapeHtml(r.label || "")}</span></th>
        <td>${verdictHtml(r, r.before)}</td><td>${verdictHtml(r, r.after)}${r.changed ? ` ${tag("changed", "info")}` : ""}</td></tr>`).join("")}</tbody></table>`;
  }).join("");
  return `<p>${tag(head.text, head.kind)} <span class="muted">${escapeHtml(`${crawlers} crawlers each`)}</span></p>${lines}${extra}${perPath}`;
}
