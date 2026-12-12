// X14 "Date consistency" (step 21 of 1.1.0): a page's published and modified dates from three places,
// compared. The dates the page shows (content.js visibleDates: <time datetime> and itemprop dates at the
// top of the content), the page's own node in its structured data (schemaPageDates: the Article, or the
// WebPage, never a comment's, review's or cited work's), and its article: meta tags (content.js metaDates).
//
// Google asks that the dates in structured data match the ones a page shows, and that none is in the
// future (developers.google.com/search/docs/appearance/publication-dates). Dates are compared by the day
// as written, allowing one day for time zones; the server's Last-Modified and a sitemap's lastmod are
// not read. "Modified before published" is information only: no Google rule says it.
import { bareType, isPlaceholder, isArticleType } from "./schema-validator.js";
import { isArticleLike } from "./image-rules.js";
import { plural } from "./popup-helpers.js";

/** Longest date value kept, in code points. */
const DATE_MAX = 60;
const DAY_MS = 86400000;
/** Days apart from which two dates differ: one day is a time zone. */
const DIFFERS_FROM = 2;
const PAGE_TYPE = /Page$/;

/** Text cut to n code points; a huge value is never copied whole. */
const cap = (s, n) => Array.from(String(s).slice(0, 4 * n)).slice(0, n).join("");

/**
 * A date as a page writes it: its day as written (YYYY-MM-DD, from an ISO 8601 start), and, when it also
 * has a time and a zone, the moment it names. Another order ("21/11/2026") gives no day: the day order
 * is never guessed. Never throws.
 * @param {*} v - a string, {"@value": …}, or a list whose first value counts
 * @returns {{day: string, instant: number|null, raw: string}} raw: the value as written, at most 60 code points
 */
export function dateParts(v) {
  const first = Array.isArray(v) ? v[0] : v;
  const val = first && typeof first === "object" ? first["@value"] : first;
  const text = typeof val === "string" ? val : typeof val === "number" && Number.isFinite(val) ? String(val) : "";
  const raw = cap(text.slice(0, 4 * DATE_MAX).trim(), DATE_MAX);
  // WordPress writes 0000-00-00 for "no date".
  if (!raw || /^0000-00-00/.test(raw)) return { day: "", instant: null, raw: "" };
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (!m) return { day: "", instant: null, raw };
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (mo < 1 || mo > 12 || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return { day: "", instant: null, raw };
  const t = raw.match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)$/i);
  let instant = null;
  if (t && Number(t[1]) < 24 && Number(t[2]) < 60 && Number(t[3] || 0) < 61) {
    const z = t[4].toUpperCase() === "Z" ? 0 : (t[4][0] === "-" ? -1 : 1) * (Number(t[4].slice(1, 3)) * 60 + Number(t[4].replace(":", "").slice(3, 5) || 0));
    if (Math.abs(z) <= 14 * 60) instant = Date.UTC(y, mo - 1, d, Number(t[1]), Number(t[2]), Number(t[3] || 0)) - z * 60000;
  }
  return { day: m[0], instant, raw };
}

const typesOf = (node) => [].concat(node?.["@type"] ?? []).filter((t) => typeof t === "string").map(bareType);
// A starter's "REPLACE:" value is no date (docs-schema review M3).
const hasDate = (v) => { const { raw } = dateParts(v); return raw !== "" && !isPlaceholder(raw); };

/**
 * The page's own datePublished and dateModified in its structured data: from its Article nodes (any
 * subtype, isArticleType) first, then its WebPage-like ones, each top-level or the mainEntity of one.
 * Nested nodes (a comment, a review, a cited work, a part or the site it is part of) are never read:
 * their dates aren't the page's.
 * @param {Array<{raw: *}>} schema - content.js's schema blocks (a @graph is already one block per node)
 * @returns {{published: *, modified: *}} each the value as written in the schema, or null
 */
export function schemaPageDates(schema) {
  const nodes = [];
  for (const s of Array.isArray(schema) ? schema : []) {
    for (const node of [].concat(s?.raw ?? [])) {
      if (!node || typeof node !== "object") continue;
      nodes.push(node);
      for (const main of [].concat(node.mainEntity ?? [])) if (main && typeof main === "object") nodes.push(main);
    }
  }
  const ordered = [...nodes.filter((n) => typesOf(n).some(isArticleType)), ...nodes.filter((n) => typesOf(n).some((t) => PAGE_TYPE.test(t)))];
  const pick = (prop) => ordered.find((n) => hasDate(n[prop]))?.[prop] ?? null;
  return { published: pick("datePublished"), modified: pick("dateModified") };
}

/**
 * The page's dates by source, each as dateParts. shown: the dates readers see (visible ones only), with
 * the element's text, label, role and place on the page.
 * @param {Object} onpage - content.js's result; an older saved result without the fields has none
 * @returns {{shown: Array<{i: number, text: string, label: string, role: string, date: ReturnType<typeof dateParts>}>,
 *   schema: {published: Object, modified: Object}, meta: {published: Object, modified: Object}}}
 */
export function pageDates(onpage) {
  const list = Array.isArray(onpage?.visibleDates) ? onpage.visibleDates : [];
  const str = (v, n) => (typeof v === "string" ? cap(v, n) : "");
  const shown = list.filter((d) => d && typeof d === "object" && d.visible === true).slice(0, 3).map((d) => ({
    i: Number.isInteger(d.i) && d.i >= 0 ? d.i : -1,
    text: str(d.text, DATE_MAX),
    label: str(d.label, 40),
    role: ["published", "modified"].includes(d.role) ? d.role : "unknown",
    date: dateParts(d.datetime)
  }));
  const s = schemaPageDates(onpage?.schema);
  const meta = onpage?.metaDates && typeof onpage.metaDates === "object" ? onpage.metaDates : {};
  return {
    shown,
    schema: { published: dateParts(s.published), modified: dateParts(s.modified) },
    meta: { published: dateParts(meta.published), modified: dateParts(meta.modified) }
  };
}

const dayIndex = (day) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY_MS;
const daysApart = (a, b) => Math.abs(dayIndex(a) - dayIndex(b));
/** Is a day in the future: 2 or more days after now's day, the reader's local day (one day is a time zone)? */
function afterToday(day, now) {
  const at = new Date(now);
  return dayIndex(day) - Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / DAY_MS >= DIFFERS_FROM;
}
/** "published 2026-10-30, modified 2026-11-20", from the dates that have a day. */
const pairWords = (pair) => [["published", pair.published], ["modified", pair.modified]].filter(([, p]) => p.day).map(([w, p]) => `${w} ${p.day}`).join(", ");
const NAMES = {
  schema: { published: "datePublished", modified: "dateModified" },
  meta: { published: "article:published_time", modified: "article:modified_time" }
};
const SCHEDULED = "A post scheduled in advance often does this: the CMS keeps the last save as its modified date. This is Needle's own check, not a Google rule.";

/** The machine-readable dates of one role ("published" or "modified") that have a day. */
const ofRole = (dates, role) => [dates.schema[role], dates.meta[role]].filter((p) => p.day);

/**
 * The machine-readable dates a shown date is compared with. Every one, since a role read from a label
 * is a guess (an "Updated" date may match datePublished); but a date labelled "Updated" or "Published"
 * is compared only when a date of that role exists. Google asks that "the equivalent user-visible and
 * structured values" match: a missing dateModified is the Modified date row's to say, not a conflict.
 */
function counterparts(dates, d) {
  if (!d.date.day || (d.role !== "unknown" && !ofRole(dates, d.role).length)) return [];
  return [dates.schema.published, dates.schema.modified, dates.meta.published, dates.meta.modified].filter((p) => p.day);
}

/** Does the date check flag a shown date: compared with machine-readable dates, and 2 or more days from every one? */
function shownDiffers(dates, d) {
  const against = counterparts(dates, d);
  return against.length > 0 && !against.some((p) => daysApart(p.day, d.date.day) < DIFFERS_FROM);
}

/**
 * What differs between the sources, and what lies in the future.
 * - visible-differs: a date the page shows is 2 or more days from every date in the structured data and
 *   the meta tags (one per shown date, with its target for the crosshair). A date labelled "Published"
 *   or "Updated" is compared only when a machine-readable date of that role exists;
 * - meta-differs: article:published_time and datePublished, or the two modified dates, 2 or more days apart;
 * - future: a structured-data or meta date 2 or more days after today, the reader's local day. A date
 *   the page shows never is: an event list shows dates to come.
 * Notes, never problems: a modified date before the published one, within the structured data or the
 * meta tags (by the moment when both have a time and a zone, else 2 or more days).
 * @param {ReturnType<typeof pageDates>} dates
 * @param {{now?: Date|number}} [opts]
 * @returns {{problems: Array<{kind: string, text: string, target?: {kind: "date", index: number, datetime: string}}>,
 *   notes: Array<{kind: string, text: string}>}}
 */
export function dateChecks(dates, { now = new Date() } = {}) {
  const problems = [];
  const notes = [];
  for (const d of dates.shown) {
    if (!shownDiffers(dates, d)) continue;
    const parts = [`Shown on the page: ${d.date.day}.`];
    if (pairWords(dates.schema)) parts.push(`Structured data: ${pairWords(dates.schema)}.`);
    if (pairWords(dates.meta)) parts.push(`Meta tags: ${pairWords(dates.meta)}.`);
    problems.push({ kind: "visible-differs", text: parts.join(" "), ...(d.i >= 0 ? { target: { kind: "date", index: d.i, datetime: d.date.raw } } : {}) });
  }
  for (const which of ["published", "modified"]) {
    const [m, s] = [dates.meta[which], dates.schema[which]];
    if (m.day && s.day && daysApart(m.day, s.day) >= DIFFERS_FROM) {
      problems.push({ kind: "meta-differs", text: `${NAMES.meta[which]} says ${m.day}; ${NAMES.schema[which]} says ${s.day}.` });
    }
  }
  for (const source of ["schema", "meta"]) {
    for (const which of ["published", "modified"]) {
      const p = dates[source][which];
      if (p.day && afterToday(p.day, now)) problems.push({ kind: "future", text: `${NAMES[source][which]} is in the future: ${p.day}.` });
    }
  }
  for (const source of ["schema", "meta"]) {
    const { published: pub, modified: mod } = dates[source];
    if (!pub.day || !mod.day) continue;
    const exact = pub.instant !== null && mod.instant !== null;
    const before = exact ? mod.instant < pub.instant : dayIndex(pub.day) - dayIndex(mod.day) >= DIFFERS_FROM;
    if (!before) continue;
    const [a, b] = exact ? [mod.raw, pub.raw] : [mod.day, pub.day];
    notes.push({ kind: "modified-before-published", text: `${NAMES[source].modified} (${a}) is before ${NAMES[source].published} (${b}). ${SCHEDULED}` });
  }
  return { problems, notes };
}

/**
 * How a date the page shows would sit in its structured data as datePublished or dateModified, by
 * dateChecks' rules. For the Article starter (lib/schema-starter.js): it fills a date the page shows only
 * when this check would find nothing wrong with it once pasted (seam review 2, reading-1).
 * - future: 2 or more days after today;
 * - agrees: a machine-readable date of that role (the article: meta tag or the page's own node) is within
 *   a day of it; differs: one of that role is 2 or more days from it, the meta tag's first;
 * - otherRole: a date of the other role is within a day of it (an unlabelled date that is the update date).
 * @param {Object} onpage - content.js's result
 * @param {string} value - the date as the page writes it
 * @param {"published"|"modified"} role
 * @param {Date|number} now
 * @returns {{future: boolean, agrees: boolean, differs: {source: "meta"|"schema", day: string}|null,
 *   otherRole: {source: "meta"|"schema", day: string}|null}}
 */
export function dateFit(onpage, value, role, now) {
  const { day } = dateParts(value);
  if (!day) return { future: false, agrees: false, differs: null, otherRole: null };
  const dates = pageDates(onpage);
  const of = (r) => ["meta", "schema"].map((source) => ({ source, day: dates[source][r].day })).filter((p) => p.day);
  const near = (p) => daysApart(p.day, day) < DIFFERS_FROM;
  const same = of(role);
  return {
    future: afterToday(day, now),
    agrees: same.some(near),
    differs: same.find((p) => !near(p)) ?? null,
    otherRole: of(role === "published" ? "modified" : "published").find(near) ?? null
  };
}

/**
 * The dates the page shows that the date check would flag only once the page's own structured data gives these
 * dates. For the Article starter (lib/schema-starter.js): pasted, its node is the page's own (schemaPageDates reads
 * an Article first), and a date it leaves out stays the page's. Each day once, with its label's role.
 * @param {Object} onpage - content.js's result
 * @param {{published?: string, modified?: string}} filled - the dates the starter fills, "" for none
 * @returns {Array<{day: string, role: string}>}
 */
export function flaggedOnceFilled(onpage, { published = "", modified = "" } = {}) {
  const before = pageDates(onpage);
  const after = { ...before, schema: {
    published: published ? dateParts(published) : before.schema.published,
    modified: modified ? dateParts(modified) : before.schema.modified
  } };
  const out = [];
  for (const d of before.shown) {
    if (shownDiffers(after, d) && !shownDiffers(before, d) && !out.some((o) => o.day === d.date.day)) out.push({ day: d.date.day, role: d.role });
  }
  return out;
}

/**
 * Fix this first's dates-conflict, on article pages only (as the date rows of Trust signals): one finding
 * with an example per problem.
 * @param {Object} onpage
 * @param {Date|number} now
 * @returns {Array<Object>} the finding, or nothing
 */
export function dateFindings(onpage, now) {
  if (!isArticleLike(onpage)) return [];
  const { problems } = dateChecks(pageDates(onpage), { now });
  if (!problems.length) return [];
  const targets = problems.map((p) => p.target).filter(Boolean);
  return [{
    id: "dates-conflict", severity: "low", area: "Structured data",
    title: `${plural(problems.length, "problem")} with the page's dates`,
    // Its count is the title's: only a shown date has a place on the page (the fix tracker records the count).
    count: problems.length,
    why: "Google estimates a page's date from several signals. It asks that the dates in structured data match the ones the page shows, and that none is in the future.",
    fix: "Make the published and modified dates the same everywhere: on the page, in the structured data and in the article: meta tags.",
    examples: problems.map((p) => p.text),
    ...(targets.length ? { targets } : {})
  }];
}

/**
 * What "Dates on this page" shows, in the popup and the report: the dates by source, what differs, the
 * notes, and the status word. null when the page is no article and has no date at all. "agree" only when
 * something was compared and every shown date that was matches a date of its own role (an unlabelled one,
 * any date); a shown date that matches only a date of the other role, or that has nothing of its role to
 * match, is no conflict but no agreement either.
 * @param {Object} onpage
 * @param {Date|number} now
 * @returns {{article: boolean, dates: ReturnType<typeof pageDates>, problems: Array, notes: Array, agree: boolean,
 *   status: [string, string]}|null} status: [word, kind] for tag()
 */
export function datesView(onpage, now) {
  const dates = pageDates(onpage);
  const article = isArticleLike(onpage);
  const pairs = [dates.schema, dates.meta];
  const found = dates.shown.some((d) => d.date.raw || d.text) || pairs.some((p) => p.published.raw || p.modified.raw);
  if (!article && !found) return null;
  const { problems, notes } = article ? dateChecks(dates, { now }) : { problems: [], notes: [] };
  // Something was compared: a shown date with a machine-readable one, or a meta tag with its schema date.
  const compared = dates.shown.some((d) => counterparts(dates, d).length)
    || ["published", "modified"].some((w) => dates.schema[w].day && dates.meta[w].day);
  // Each shown date with a day matches a date of its own role, or any date when it has no label.
  const matched = (d) => !d.date.day || (d.role === "unknown" ? counterparts(dates, d) : ofRole(dates, d.role))
    .some((p) => daysApart(p.day, d.date.day) < DIFFERS_FROM);
  const agree = article && !problems.length && compared && dates.shown.every(matched);
  const status = !article ? ["not compared", "info"]
    : problems.length ? [plural(problems.length, "problem"), "warn"]
    : !found ? ["none found", "neutral"]
    : agree ? ["agree", "good"] : compared ? ["no conflict found", "neutral"] : ["nothing to compare", "neutral"];
  return { article, dates, problems, notes, agree, status };
}
