// Who usually fixes a finding and how big the fix is (X2): the words for both, Fix this first's filters,
// and the report's lines. Owner and size come from FINDING_INFO in lib/findings.js (collectFindings puts
// them on each finding through fixInfo); they are Needle's own estimate, so every phrase says "usually"
// and the legend says whose estimate it is. No times anywhere: three size words with a definition.
import { fmtNum } from "./popup-helpers.js";

/** One phrase per owner, as "Why and how" and the report show it. */
export const OWNER_TEXT = Object.freeze({
  writer: "Usually fixed by the writer or editor",
  cms: "Usually fixed in the CMS or SEO-plugin settings",
  developer: "Usually fixed by a developer",
  server: "Usually fixed in the server or CDN settings",
  seo: "Usually a decision for the SEO lead or site owner"
});

/** The three size words. */
export const SIZE_LABEL = Object.freeze({ quick: "Quick edit", some: "Some work", release: "Needs a release" });

/**
 * The report's line under "Fix this first", and the developer copy's. The count rule names items generically:
 * every finding sized by its count (size "count" in FINDING_INFO) is the same edit on several items, and the
 * kinds named are examples (tests/findings-agree-1.1.0.test.js walks them).
 */
export const SIZE_LEGEND = "Who usually fixes each finding, and its rough size, are Needle's own estimate: Quick edit is one field, tag or setting; Some work is several items or a template; Needs a release is a code or server change. When a finding is the same edit on several items, such as images, links, headings or buttons, up to 3 of them count as a quick edit.";

const known = (f) => Object.hasOwn(OWNER_TEXT, f?.owner ?? "") && Object.hasOwn(SIZE_LABEL, f?.size ?? "");

/**
 * "Usually fixed by a developer · Needs a release". Empty for a finding that didn't come from
 * collectFindings (no owner): no words rather than a guess.
 * @param {{owner?: string, size?: string}} f
 * @returns {string}
 */
export function fixInfoText(f) {
  return known(f) ? `${OWNER_TEXT[f.owner]} · ${SIZE_LABEL[f.size]}` : "";
}

/** The same in the middle of a line, as the developer copy has it: "usually fixed by a developer · needs a release". */
export function fixInfoInline(f) {
  return known(f) ? `${OWNER_TEXT[f.owner].replace(/^U/, "u")} · ${SIZE_LABEL[f.size].toLowerCase()}` : "";
}

const none = (n, what) => (n === 1 ? `The one finding isn't ${what}.` : `None of the ${fmtNum(n)} findings is ${what}.`);

/**
 * Fix this first's filters, in the order of their buttons (ids filter-findings-<key>). The label never
 * changes with the pressed state (APG button pattern); the count after it does, with the data.
 * keep: which findings the filter lets through; hint: the line under the filters while it is on; empty:
 * what it says when it lets none through.
 */
export const FINDING_FILTERS = Object.freeze({
  all: { label: "All", keep: () => true },
  self: { label: "What I can fix myself", keep: (f) => f.owner === "writer" || f.owner === "cms",
    hint: "Findings usually fixed in the page editor or the CMS's settings, without a developer.",
    empty: (n) => none(n, "usually fixed without a developer") },
  quick: { label: "Quick wins", keep: (f) => f.size === "quick",
    hint: "Findings that usually take a quick edit: one field, tag or setting, or the same edit on up to 3 items, such as images, links, headings or buttons.",
    empty: (n) => none(n, "a quick edit") }
});

/**
 * The findings a filter lets through, in their order. A new array; an unknown filter hides nothing.
 * @param {Array} list
 * @param {string} filter - a key of FINDING_FILTERS
 * @returns {Array}
 */
export function filterFindings(list, filter) {
  return list.filter((FINDING_FILTERS[filter] || FINDING_FILTERS.all).keep);
}

/**
 * The critical and high findings a filter hides: [["critical", 1], ["high", 2]]. Medium and low ones
 * aren't named (the count on "All" already says it).
 * @param {Array} all
 * @param {Array} shown
 * @returns {Array<[string, number]>}
 */
export function hiddenSeverities(all, shown) {
  return ["critical", "high"].map((sv) => [sv, all.filter((f) => f.severity === sv).length - shown.filter((f) => f.severity === sv).length])
    .filter(([, n]) => n > 0);
}

/**
 * The line under a filter that matters most, in words a screen reader says: what it hides that is
 * critical or high ("Hidden by this filter: 1 critical, 2 high."), or that it leaves nothing. Empty for
 * All, and when it hides nothing that matters.
 * @param {Array} all
 * @param {string} filter
 * @returns {string}
 */
export function filterNote(all, filter) {
  const f = FINDING_FILTERS[filter];
  if (!f?.empty || !all.length) return "";
  const shown = filterFindings(all, filter);
  if (!shown.length) return f.empty(all.length);
  const hidden = hiddenSeverities(all, shown);
  return hidden.length ? `Hidden by this filter: ${hidden.map(([sv, n]) => `${fmtNum(n)} ${sv}`).join(", ")}.` : "";
}

/** The report's line under a finding's title (REPORT_PARTS.fixInfo in lib/export.js). */
export function reportFixInfo(input, { esc }, f) {
  const text = fixInfoText(f);
  return text ? `<p class="muted">${esc(text)}</p>` : "";
}

/** The report's legend under "Fix this first", when a finding carries owner and size (REPORT_PARTS.fixInfoLegend). */
export function reportFixInfoLegend({ findings }, { esc }) {
  return Array.isArray(findings) && findings.some(known) ? `<p class="muted">${esc(SIZE_LEGEND)}</p>` : "";
}
