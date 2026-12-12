// Labels and colours the popup and the downloaded report share, so the two never drift apart.
// Each helper returns [label, kind]; the caller wraps it in its own tag().
import { keepsOutOfAnswers, AI_LIST_CHECKED } from "./ai-bots.js";
import { CWV_GOOD, CWV_POOR } from "./crux.js";

/** Fix this first: severity → tag kind. */
/** Where a link or image sits, as Needle names it on screen and in the report. */
export const CONTEXT_NAME = { header: "header", nav: "menu", breadcrumb: "breadcrumb", main: "main content", sidebar: "sidebar", footer: "footer", other: "other" };

export const SEV_KIND = { critical: "bad", high: "bad", medium: "warn", low: "neutral" };

/** What each AI crawler is for. */
export const BOT_KIND_LABEL = { search: "AI search", user: "user fetch", training: "training", control: "Gemini use (token)" };

/**
 * A crawler's row: a block that keeps the site out of answers is a problem, a blocked training bot a
 * plain fact. A bot robots.txt was too complex to check for (allowed null, see lib/geo.js) is neither.
 */
export function botStatus(bot, robotsKnown) {
  if (!robotsKnown) return ["unknown", "neutral"];
  if (typeof bot.allowed !== "boolean") return ["not checked", "neutral"];
  if (bot.allowed) return ["allowed", "good"];
  return ["blocked", keepsOutOfAnswers(bot) ? "bad" : "info"];
}

/** A trust or quotability signal: ok, information only ("not scored"), or missing. A signal's own failText ("too few") goes first. */
export function signalStatus(signal, failText) {
  if (signal.ok) return ["ok", "good"];
  if (signal.info) return ["not scored", "info"];
  return [signal.failText || failText, "warn"];
}

/** /llms.txt or /llms-full.txt: information only. */
export function llmsStatus(file) {
  return file?.ok ? ["found", "good"] : ["not found", "info"];
}

/** A Core Web Vitals category from PageSpeed / CrUX. */
export function cwvStatus(category) {
  if (category === "FAST") return ["good", "good"];
  if (category === "AVERAGE") return ["needs work", "warn"];
  if (category === "SLOW") return ["poor", "bad"];
  return ["no data", "neutral"];
}

/**
 * A Core Web Vitals value against Google's limits ("good" up to CWV_GOOD, "poor" above CWV_POOR), with the
 * words the trend card and "Core Web Vitals from this visit" share. Anything but a finite number is not measured.
 * @param {"lcp"|"inp"|"cls"} key
 * @param {unknown} value - ms for LCP and INP, a score for CLS
 * @returns {[string, string]}
 */
export function vitalStatus(key, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return ["not measured", "neutral"];
  if (value <= CWV_GOOD[key]) return ["good", "good"];
  if (value <= CWV_POOR[key]) return ["needs work", "warn"];
  return ["poor", "bad"];
}

/** A structured-data issue's level → [word, tag kind]. */
export const SCHEMA_LEVEL = { error: ["required", "bad"], warn: ["warning", "warn"], note: ["note", "info"], info: ["recommended", "neutral"] };

/**
 * A structured-data issue → [word, tag kind], by its kind before its level: a starter's placeholder left in
 * is an error, but no required property is missing, so it says "placeholder".
 * @param {{level?: string, kind?: string}} issue
 * @returns {[string, string]}
 */
export function schemaIssueLabel(issue) {
  if (issue?.kind === "placeholder") return ["placeholder", "bad"];
  return Object.hasOwn(SCHEMA_LEVEL, String(issue?.level)) ? SCHEMA_LEVEL[issue.level] : SCHEMA_LEVEL.info;
}

/** An hreflang check's level → [word, tag kind]. Its "info" is a recommendation (no x-default): information, not a Low finding. */
export const HREFLANG_LEVEL = { error: ["error", "bad"], warn: ["warning", "warn"], info: ["note", "info"] };

/**
 * The H1 label of the Headings card and the report: one H1, several, only hidden ones, or none.
 * @param {Array<{level: number, hidden?: boolean}>} headings
 */
export function h1Status(headings) {
  const h1s = (headings || []).filter((h) => h.level === 1);
  const shown = h1s.filter((h) => !h.hidden).length;
  if (shown === 1) return ["one H1", "good"];
  if (shown > 1) return [`${shown} H1s`, "warn"];
  return h1s.length ? ["H1 hidden", "warn"] : ["no H1", "bad"];
}

/** The line above a noindex page's shorter Fix this first, in the popup, the report and the copy. */
export function leftOutNote(n) {
  return n === 1
    ? "1 finding that only matters in search results is left out while the page is noindex."
    : `${n.toLocaleString("en")} findings that only matter in search results are left out while the page is noindex.`;
}

/**
 * The Microsoft Copilot row of the Technical tab and the report, from copilotUse (lib/popup-compute.js):
 * what this page's own rules do for Copilot that day, and Bing's dated notes. null when the page has no
 * rule Bing reads for Copilot. A robots.txt block or a noindex has its own row and finding.
 * @param {{effect: "out"|"limited"|null, uncertain: boolean, caveat: string|null, notes: string[],
 *          legacy: string|null, grounding: string|null, unscoped: boolean}} use
 * @returns {{status: [string, string]|null, notes: string[]}|null} status as [label, kind]; notes are plain text
 */
export function copilotRow(use) {
  if (!use.legacy && !use.grounding && !use.unscoped) return null;
  const words = use.effect === "out" ? (use.uncertain ? "may be left out of answers" : "left out of answers")
    : use.effect === "limited" ? (use.uncertain ? "may show only link, title and snippet" : "link, title and snippet only")
    : null;
  return { status: words ? [words, "warn"] : null, notes: [...(use.caveat ? [use.caveat] : []), ...use.notes] };
}

/** "Can AI products use this page?" (lib/ai-verdict.js): each verdict's word and tag kind. unknown has no symbol. */
export const AI_VERDICT_LABEL = { may: ["may use", "good"], limited: ["limited", "warn"], out: ["kept out", "bad"], unknown: ["unknown", "neutral"] };

/** The card's title, in the popup and the report. */
export const AI_PRODUCTS_TITLE = "Can AI products use this page?";

/** What the verdicts rest on, and what "may use" doesn't promise. */
export const AI_PRODUCTS_INTRO = 'What Needle can see: robots.txt, the page\'s robots rules and the server\'s answer. "May use" means nothing here keeps the page out; it doesn\'t mean a product will show or cite it.';

/**
 * The counts as summary tags, in the order may, limited, kept out, unknown, without zeros.
 * @param {{may: number, limited: number, out: number, unknown: number}} counts
 * @returns {Array<[string, string]>} [label, kind]
 */
export function verdictCounts(counts) {
  return ["may", "limited", "out", "unknown"].filter((s) => counts[s] > 0).map((s) => [`${counts[s]} ${AI_VERDICT_LABEL[s][0]}`, AI_VERDICT_LABEL[s][1]]);
}

/** An ISO day as "7 December 2026". */
function longDay(isoDay) {
  const [y, m, d] = String(isoDay).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** The sources fold's title, with the day the vendors' pages were read: "Sources, checked 7 December 2026". */
export function aiSourcesTitle(isoDay) {
  return `Sources, checked ${longDay(isoDay)}`;
}

/** The line with the AI crawler list, in the AI tab and the report: the day every crawler page behind it was read. */
export function aiListCheckedLine(isoDay = AI_LIST_CHECKED) {
  return `Bot list checked against each vendor's documentation on ${longDay(isoDay)}.`;
}
