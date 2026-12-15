import { localDate, plural } from "./popup-helpers.js";
import { computeIndexability } from "./popup-compute.js";
import { leftOutNote } from "./labels.js";
import { SEVERITY_LABEL, examplesLeft } from "./findings.js";
import { fixInfoInline, SIZE_LEGEND } from "./fix-info.js";
import { charCount } from "./snippet.js";
import { trackerParts, trackerLead } from "./changes.js";


// GitHub and GitLab drop raw HTML tags from Markdown, so "Add <link rel=canonical …> in <head>"
// would read "Add  in ." Tags become code; page text can't add links, bold or tags of its own.
const codeTags = (s) => String(s ?? "").replace(/<[^<>\n]+>/g, (t) => "`" + t.replace(/`/g, "'") + "`");
// Page text: Markdown's own characters escaped, then the bare addresses GitHub would link into a tag.
const pageText = (s) => escapeBareAddresses(String(s ?? "").replace(/[\\`*_[\]<>]/g, (c) => "\\" + c));

const ADDRESS_START = /https?(?=:\/\/)|ftp(?=:\/\/)|www(?=\.)/gi;
/**
 * GitHub links a bare https://, ftp:// or www. address up to the next space or "<", so the backslash before
 * that "<" would end up inside the link and the "<" would start a tag: such an address is escaped too, with
 * a backslash after its scheme or www. Its spaces are only tab, line feed, carriage return and space: a link
 * runs on through U+000B and U+000C. Each space-free run is read once, and only the address starts before
 * its last "<" are escaped: a look from every start to the run's end took seconds on "www." 62,500 times.
 * Exported for tests.
 * @param {string} s - page text, its Markdown characters already escaped
 * @returns {string}
 */
export const escapeBareAddresses = (s) => s.replace(/[^\t\n\r ]+/g, (run) => {
  const lt = run.lastIndexOf("<");
  return lt < 0 ? run : run.slice(0, lt).replace(ADDRESS_START, "$&\\") + run.slice(lt);
});

/**
 * A Markdown list of a page's problems for a developer, grouped by priority, each with who usually
 * fixes it and how big it is. It takes the findings the popup shows (collectFindings(findingInputs()) in popup.js) and
 * builds no list of its own: one built here missed what only the popup knows (the hreflang check,
 * snippet widths), so the hand-off and Fix this first could differ.
 * @param {Object} onpage - ANALYZE_ONPAGE result
 * @param {Object|null} tech - analyzeTechnical result
 * @param {{findings: Array, now?: Date, tracker?: Object|null}} opts - tracker: the fix tracker's comparison (X3)
 * @returns {string}
 */
export function buildIssuesMarkdown(onpage, tech, { findings: list, now = new Date(), tracker = null } = {}) {
  if (!Array.isArray(list)) throw new TypeError("buildIssuesMarkdown needs the findings the popup shows");
  const verdict = computeIndexability(onpage, tech);
  const out = [
    // Cut like the writer's heading. Only line breaks, tabs and spaces are joined: a vertical tab stays.
    `# SEO issues: ${pageText(cut(String(onpage.title || onpage.url || "").replace(/[\t\n\r ]+/g, " "), 300))}`,
    "",
    urlLine(onpage.url),
    `Checked: ${localDate(now)} with Needle`,
    `Indexability: ${verdict.verdict}`
  ];
  const added = trackerLine(out, tracker, list);
  if (!list.length) out.push("", "No problems found.");
  // Who usually fixes each one, and its size: Needle's own estimate, said once.
  if (list.some((f) => fixInfoInline(f))) out.push("", SIZE_LEGEND);
  leftOutLines(out, list.leftOut || []);
  // "(Technical · usually fixed by a developer · needs a release)", and "new · " first for a new finding (X3)
  bulletLines(out, list, (f) => [added.has(f.id) ? "new" : "", f.area, fixInfoInline(f)].filter(Boolean).join(" · "));
  // Last, under its own heading: nothing that follows reads as part of it.
  fixedLines(out, tracker);
  return out.join("\n");
}

/** A comparison the copy can show: compareRun's result with its time, not {skip} or null. */
const comparable = (t) => !!t && !t.skip && Array.isArray(t.fixed) && Array.isArray(t.added) && Array.isArray(t.open) && Number.isFinite(t.since);

/**
 * The fix tracker (X3), after Indexability: "Since your audit of 2026-12-03 14:05: 3 fixed, 1 new, 4 still open."
 * @param {string[]} out
 * @param {Object|null} t - compareRun's result, {skip} or null
 * @param {Array} list - the findings the copy lists: "Nothing to fix" only when there are none (trackerLead)
 * @returns {Set<string>} the IDs that are new since then
 */
function trackerLine(out, t, list) {
  if (!comparable(t)) return new Set();
  const { parts } = trackerParts(t);
  const d = new Date(t.since);
  const when = `${localDate(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  out.push("", `${trackerLead(t, { listEmpty: !list.length })} of ${when}${parts.length ? `: ${parts.map(([p]) => p).join(", ")}` : ""}.`);
  return new Set(t.added.map((x) => x.id));
}

/** What got fixed since then, whole-site findings last. Names are Needle's own (FINDING_INFO), never page text. */
function fixedLines(out, t) {
  if (!comparable(t) || !t.fixed.length) return;
  out.push("", "## Fixed since then");
  [...t.fixed.filter((x) => !x.site), ...t.fixed.filter((x) => x.site)].forEach((x) => out.push(`- ${x.site ? "Whole site: " : ""}${codeTags(x.name)}`));
}

/** "Left out while noindex", with the count, then one line per finding. */
function leftOutLines(out, leftOut) {
  if (!leftOut.length) return;
  out.push("", leftOutNote(leftOut.length), "", "Left out while noindex:");
  leftOut.forEach((f) => out.push(`- ${codeTags(f.title)}`));
}

/** The findings by severity, each with what goes in its parentheses, its why, its fix and up to 10 examples. */
function bulletLines(out, list, about) {
  for (const sev of ["critical", "high", "medium", "low"]) {
    const group = list.filter((f) => f.severity === sev);
    if (!group.length) continue;
    out.push("", `## ${SEVERITY_LABEL[sev]}`);
    for (const f of group) {
      out.push(`- **${codeTags(f.title)}** (${about(f)}). ${codeTags(f.why)} Fix: ${codeTags(f.fix)}`);
      // An example is page text (a heading, an address): one line each, cut like the page's title.
      (f.examples || []).slice(0, 10).forEach((x) => out.push(`  - ${pageText(oneLine(x, 500))}`));
      if (examplesLeft(f, 10)) out.push(`  - …and ${examplesLeft(f, 10)} more`);
    }
  }
}

/** Text cut to n code points, with "…" where cut. */
const cut = (s, n) => {
  const c = [...String(s ?? "").slice(0, 4 * n)];
  return c.length > n ? `${c.slice(0, n - 1).join("")}…` : c.join("");
};

/** Page text on one line, cut to n code points: a page can't add a heading, and a megabyte title stays short. */
const oneLine = (s, n) => cut(String(s ?? "").replace(/\s+/g, " ").trim(), n);

/** "URL: …": the page's address, which the page itself can set (history.pushState). Cut like other page
 *  text, and its [ ] and backticks percent-encoded, so it can't become a link with a label of the page's
 *  choosing. A backslash would break the address: GitHub links it before reading escapes. */
const urlLine = (url) => `URL: ${oneLine(url, 500).replace(/[[\]`]/g, (c) => encodeURI(c))}`;

/**
 * "Copy for a writer": the findings a writer or editor usually fixes (owner "writer"), with what the
 * page says now (title, description, H1 and language), so the writer can start without opening the page.
 * Every page text is on one line, cut and escaped. Like the developer copy, it takes the popup's list.
 * @param {Object} onpage - ANALYZE_ONPAGE result
 * @param {{findings: Array, now?: Date}} opts
 * @returns {string}
 */
export function buildWriterMarkdown(onpage, { findings: list, now = new Date() } = {}) {
  if (!Array.isArray(list)) throw new TypeError("buildWriterMarkdown needs the findings the popup shows");
  const mine = (fs) => fs.filter((f) => f.owner === "writer");
  const text = (s, n) => pageText(oneLine(s, n));
  const counted = (label, s, n) => (s ? `${label} (${plural(charCount(s), "character")}): ${text(s, n)}` : `${label}: (none)`);
  const h1 = (onpage.headings || []).filter((h) => h.level === 1 && !h.hidden).map((h) => oneLine(h.text, 300)).join(" | ");
  const out = [
    `# Content fixes: ${text(onpage.title || onpage.url, 300)}`,
    "",
    urlLine(onpage.url),
    `Checked: ${localDate(now)} with Needle`,
    `Page language: ${text(onpage.lang, 40) || "(not set)"}`,
    "",
    counted("Current title", onpage.title, 300),
    counted("Current meta description", onpage.description, 500),
    `Current H1: ${h1 ? text(h1, 300) : "(none)"}`
  ];
  const leftOut = list.leftOut || [];
  leftOutLines(out, mine(leftOut));
  const own = mine(list);
  if (own.length) bulletLines(out, own, (f) => f.area);
  else {
    // Point to the developer copy only when it holds something.
    const others = list.length + leftOut.length > mine(leftOut).length;
    out.push("", `No content fixes found by the automated checks.${others ? ' Other findings are in "Copy for a developer".' : ""}`);
  }
  return out.join("\n");
}
