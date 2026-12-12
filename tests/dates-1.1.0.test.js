// Step 21 of 1.1.0, X14 "Date consistency" (notes/design-1.1.0/speed-a11y.md 3, with its review's C6 and
// C7, and PLAN's cuts: no Last-Modified or sitemap lastmod rows; "modified before published" is a row,
// never a finding). lib/dates.js reads the page's dates from three places: the dates the page shows
// (content.js visibleDates), the main node of its structured data (schemaPageDates) and its article: meta
// tags (content.js metaDates). They are compared by day, allowing one day for time zones; dates-conflict
// (low, Structured data, left out on noindex pages) lists what differs and what lies in the future, on
// article pages only. The module is loaded inside each test, so on a tree without it each test fails on its own.
import { describe, it, expect } from "vitest";
import { collectFindings, FINDING_INFO, SEARCH_ONLY } from "../lib/findings.js";
import { analyzeEEAT, aiReadinessScore, dateAsWritten } from "../lib/geo.js";
import { normaliseImageRules } from "../lib/image-rules.js";
import { buildIssuesMarkdown, buildWriterMarkdown } from "../lib/handoff.js";

const load = () => import(/* @vite-ignore */ new URL("../lib/dates.js", import.meta.url).href);
/** Noon local time, 12 December 2026: every rule is for this day unless a test names another. */
const NOW = new Date(2026, 11, 12, 12);
const URL_ = "https://www.example.com/blog/winter-riding/";
const ld = (raw) => ({ type: [].concat(raw["@type"] ?? "Unknown").join(", "), raw });
const article = (dates = {}, more = {}) => ld({ "@context": "https://schema.org", "@type": "Article", headline: "Winter riding", ...dates, ...more });
/** A date the page shows, as content.js reads it. */
const shown = (datetime, over = {}) => ({ i: 0, datetime, text: "", role: "unknown", label: "", visible: true, ...over });
/** An article page with no finding of its own, and these dates. */
const page = ({ schema = [], visibleDates = [], metaDates = { published: "", modified: "" }, og = { type: "article", image: "https://www.example.com/share.jpg" }, ...over } = {}) => ({
  url: URL_, title: "Winter riding: how to keep your bike going", description: "What to check before you ride in the cold, and how to keep the chain and brakes working all winter.",
  canonical: URL_, robots: "", lang: "en", viewport: "width=device-width, initial-scale=1",
  headings: [{ level: 1, text: "Winter riding" }], images: [], hreflang: [], links: { details: [] }, mainContentWordCount: 900,
  schema, visibleDates, metaDates, og, ...over
});
const tech = { status: 200, finalUrl: URL_, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true }, bingAllowed: { allowed: true } }, sitemap: { ok: true } };
const findingsFor = (onpage, now = NOW) => collectFindings({ onpage, tech, imageRules: normaliseImageRules({}), now });
const datesFinding = (onpage, now) => findingsFor(onpage, now).find((f) => f.id === "dates-conflict");
const kinds = (r) => r.problems.map((p) => p.kind);

describe("dateParts: a written date as a day and, with a time and zone, an instant", () => {
  it("reads the day as written, and an instant only when there are a time and a zone (the spec's test 1)", async () => {
    const { dateParts } = await load();
    const late = dateParts("2026-11-21T00:30:00+01:00");
    // The day as the page wrote it: converted to UTC first it would be 20 November.
    expect(late.day).toBe("2026-11-21");
    expect(late.instant).toBe(Date.UTC(2026, 10, 20, 23, 30));
    expect(dateParts("2026-11-21")).toEqual({ day: "2026-11-21", instant: null, raw: "2026-11-21" });
    expect(dateParts("2026-11-21T10:00:00").instant).toBeNull();
    expect(dateParts("2026-11-21T10:00:00Z").instant).toBe(Date.UTC(2026, 10, 21, 10));
    // Another order is never guessed: no day.
    expect(dateParts("21/11/2026")).toEqual({ day: "", instant: null, raw: "21/11/2026" });
    expect(dateParts("2026-13-45").day).toBe("");
    expect(dateParts("2026-02-30T10:00:00Z")).toEqual({ day: "", instant: null, raw: "2026-02-30T10:00:00Z" });
    // A day of three digits is no day.
    expect(dateParts("2026-11-211").day).toBe("");
  });

  it("reads the zone's minutes and leaves the seconds optional; an hour, minute or zone out of range gives no instant", async () => {
    const { dateParts } = await load();
    expect(dateParts("2026-11-15T10:00:00+05:30").instant).toBe(Date.UTC(2026, 10, 15, 4, 30));
    expect(dateParts("2026-11-15T10:00-03:30").instant).toBe(Date.UTC(2026, 10, 15, 13, 30));
    expect(dateParts("2026-11-15T10:00+01:00").instant).toBe(Date.UTC(2026, 10, 15, 9));
    for (const v of ["2026-11-15T25:00:00Z", "2026-11-15T10:60:00Z", "2026-11-15T10:00:00+15:00"]) {
      expect(dateParts(v), v).toEqual({ day: "2026-11-15", instant: null, raw: v });
    }
  });

  it("never throws on odd values, and keeps at most 60 characters (the spec's test 2)", async () => {
    const { dateParts } = await load();
    const huge = `2026-11-21${"x".repeat(1024 * 1024)}`;
    expect(dateParts(huge).day).toBe("2026-11-21");
    expect(Array.from(dateParts(huge).raw).length).toBeLessThanOrEqual(60);
    expect(Array.from(dateParts("😀".repeat(500)).raw)).toHaveLength(60);
    expect(dateParts({ "@value": "2026-11-21", "@type": "Date" }).day).toBe("2026-11-21");
    expect(dateParts(["2026-11-21", "2026-11-25"]).day).toBe("2026-11-21");
    expect(dateParts("0000-00-00 00:00:00")).toEqual({ day: "", instant: null, raw: "" });
    for (const v of [null, undefined, "", 0, {}, [], [{}], { "@value": { x: 1 } }, Symbol.iterator, () => 1, NaN]) {
      expect(() => dateParts(v), String(v)).not.toThrow();
      expect(dateParts(v).day, String(v)).toBe("");
    }
  });
});

describe("schemaPageDates: the main node only (the review's C6)", () => {
  it("reads datePublished and dateModified of the page's Article, top-level or as mainEntity", async () => {
    const { schemaPageDates } = await load();
    expect(schemaPageDates([article({ datePublished: "2026-10-30", dateModified: "2026-11-20" })])).toEqual({ published: "2026-10-30", modified: "2026-11-20" });
    const inPage = ld({ "@type": "WebPage", mainEntity: { "@type": "BlogPosting", datePublished: "2026-11-03" } });
    expect(schemaPageDates([inPage])).toEqual({ published: "2026-11-03", modified: null });
    // A WebPage's own dates count when no Article has them; an Article's come first.
    expect(schemaPageDates([ld({ "@type": "WebPage", datePublished: "2026-10-01", dateModified: "2026-10-02" }), article({ datePublished: "2026-10-30" })]))
      .toEqual({ published: "2026-10-30", modified: "2026-10-02" });
    expect(schemaPageDates([ld({ "@type": ["CollectionPage"], datePublished: "2026-09-01" })])).toEqual({ published: "2026-09-01", modified: null });
    // Types written as schema.org IRIs, with a prefix or with spaces around them, and a Report, are the page's too.
    expect(schemaPageDates([ld({ "@type": " NewsArticle ", datePublished: "2026-11-02" })])).toEqual({ published: "2026-11-02", modified: null });
    expect(schemaPageDates([ld({ "@type": "https://schema.org/BlogPosting", datePublished: "2026-11-03" })])).toEqual({ published: "2026-11-03", modified: null });
    expect(schemaPageDates([ld({ "@type": "schema:Article", dateModified: "2026-11-04" })])).toEqual({ published: null, modified: "2026-11-04" });
    expect(schemaPageDates([ld({ "@type": "Report", datePublished: "2026-11-05" })])).toEqual({ published: "2026-11-05", modified: null });
    // An Article whose dates are empty or WordPress's zero date has none: the WebPage's count.
    const page = ld({ "@type": "WebPage", datePublished: "2026-11-03", dateModified: "2026-11-06" });
    expect(schemaPageDates([article({ datePublished: "", dateModified: "0000-00-00T00:00:00+00:00" }), page])).toEqual({ published: "2026-11-03", modified: "2026-11-06" });
  });

  it("ignores comment, review, citation, hasPart and isPartOf nodes, and any node that isn't the page's", async () => {
    const { schemaPageDates } = await load();
    const nested = { datePublished: "2020-01-01", dateModified: "2020-01-02" };
    for (const prop of ["comment", "review", "citation", "hasPart", "isPartOf", "subjectOf", "about", "mentions"]) {
      const block = article({}, { [prop]: { "@type": prop === "comment" ? "Comment" : "CreativeWork", ...nested } });
      expect(schemaPageDates([block]), prop).toEqual({ published: null, modified: null });
      // Also inside a WebPage that holds the Article.
      expect(schemaPageDates([ld({ "@type": "WebPage", mainEntity: article({}, { [prop]: [{ "@type": "Thing", ...nested }] }).raw })]), prop).toEqual({ published: null, modified: null });
    }
    // An Event's, an Organization's or a Product's dates aren't the page's either.
    expect(schemaPageDates([ld({ "@type": "Event", datePublished: "2020-01-01", startDate: "2027-05-01" }), ld({ "@type": "Organization", datePublished: "2020-01-01" })]))
      .toEqual({ published: null, modified: null });
  });

  it("an Article without dates whose Comment has a datePublished gives no page date and no conflict (replaces the spec's test 9)", async () => {
    const { schemaPageDates } = await load();
    const schema = [article({}, { comment: [{ "@type": "Comment", text: "Nice", datePublished: "2019-03-01" }] })];
    expect(schemaPageDates(schema)).toEqual({ published: null, modified: null });
    expect(datesFinding(page({ schema, visibleDates: [shown("2026-11-03", { role: "published" })], metaDates: { published: "2026-11-03", modified: "" } }))).toBeUndefined();
  });

  it("gives the dates analyzeEEAT shows on ordinary pages (the spec's test 16)", async () => {
    const { schemaPageDates } = await load();
    const FIXTURES = {
      "Yoast's @graph, flattened": [ld({ "@type": "WebPage", "@id": `${URL_}#webpage`, datePublished: "2026-10-30T08:00:00+00:00", dateModified: "2026-11-20T09:30:00+00:00", isPartOf: { "@id": "https://www.example.com/#website" } }),
        article({ "@id": `${URL_}#article`, datePublished: "2026-10-30T08:00:00+00:00", dateModified: "2026-11-20T09:30:00+00:00", isPartOf: { "@id": `${URL_}#webpage` } }),
        ld({ "@type": "WebSite", "@id": "https://www.example.com/#website", name: "Example" })],
      "an Article alone": [article({ datePublished: "2026-11-03", dateModified: "2026-11-04" })],
      "a NewsArticle with @value dates": [ld({ "@type": "NewsArticle", datePublished: { "@value": "2026-11-03", "@type": "Date" } })],
      "a BlogPosting with its publisher": [ld({ "@type": "BlogPosting", datePublished: "2026-11-03", publisher: { "@type": "Organization", name: "Example" } })],
      "an Article as a WebPage's mainEntity": [ld({ "@type": "WebPage", mainEntity: article({ datePublished: "2026-11-03", dateModified: "2026-11-05" }).raw })],
      "Article, Organization and BreadcrumbList": [article({ datePublished: "2026-11-03" }), ld({ "@type": "Organization", foundingDate: "1999-01-01" }), ld({ "@type": "BreadcrumbList", itemListElement: [] })]
    };
    for (const [name, schema] of Object.entries(FIXTURES)) {
      const rows = Object.fromEntries(analyzeEEAT({ url: URL_, schema, og: { type: "article" } }).map((s) => [s.label, s.value]));
      const dates = schemaPageDates(schema);
      expect(dateAsWritten(dates.published || "") || "not detected", name).toBe(rows["Published date"]);
      expect(dateAsWritten(dates.modified || "") || "not detected", name).toBe(rows["Modified date"]);
    }
  });
});

describe("dateChecks: what differs, by day, allowing one day for time zones", () => {
  const checks = async (over, now = NOW) => { const { pageDates, dateChecks } = await load(); return dateChecks(pageDates(page(over)), { now }); };

  it("a shown date 2 days from every machine-readable date differs (the spec's test 3)", async () => {
    const r = await checks({ schema: [article({ datePublished: "2026-10-30", dateModified: "2026-11-20" })], visibleDates: [shown("2026-11-03T09:00:00+01:00", { i: 4, text: "3 November 2026", role: "published" })] });
    expect(kinds(r)).toEqual(["visible-differs"]);
    expect(r.problems[0].text).toBe("Shown on the page: 2026-11-03. Structured data: published 2026-10-30, modified 2026-11-20.");
    expect(r.problems[0].target).toEqual({ kind: "date", index: 4, datetime: "2026-11-03T09:00:00+01:00" });
    // Meta tags are named too, after the structured data.
    const both = await checks({ schema: [article({ datePublished: "2026-10-30" })], metaDates: { published: "2026-10-29T10:00:00+00:00", modified: "" }, visibleDates: [shown("2026-11-03")] });
    expect(both.problems.map((p) => p.text)).toEqual(["Shown on the page: 2026-11-03. Structured data: published 2026-10-30. Meta tags: published 2026-10-29."]);
  });

  it("one day apart is a time zone, not a problem (the spec's test 4)", async () => {
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-02" })], visibleDates: [shown("2026-11-03")] }))).toEqual([]);
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-04T00:30:00+01:00" })], visibleDates: [shown("2026-11-03")] }))).toEqual([]);
  });

  it("exactly 2 days apart differs: a shown date, a meta tag, and a modified date before the published one", async () => {
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-01" })], visibleDates: [shown("2026-11-03")] }))).toEqual(["visible-differs"]);
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-01" })], metaDates: { published: "2026-11-03", modified: "" } }))).toEqual(["meta-differs"]);
    expect((await checks({ schema: [article({ datePublished: "2026-11-03", dateModified: "2026-11-01" })] })).notes.map((n) => n.kind)).toEqual(["modified-before-published"]);
  });

  it("a shown date that equals dateModified is fine while datePublished differs (the spec's test 5)", async () => {
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-10-01", dateModified: "2026-11-20" })], visibleDates: [shown("2026-11-20", { role: "modified", label: "Updated" })] }))).toEqual([]);
  });

  it("a shown 'Updated' date with no machine-readable modified date is not compared: nothing disagrees", async () => {
    // Google: "the equivalent user-visible and structured values". The Modified date row says what is missing.
    const onlyPublished = await checks({ schema: [ld({ "@type": "NewsArticle", headline: "x", datePublished: "2026-11-01" })], metaDates: { published: "2026-11-01", modified: "" },
      visibleDates: [shown("2026-11-01", { role: "published", label: "Published" }), shown("2026-11-20", { i: 1, role: "modified", label: "Updated" })] });
    expect(onlyPublished).toEqual({ problems: [], notes: [] });
    expect(kinds(await checks({ metaDates: { published: "2026-11-01", modified: "" }, visibleDates: [shown("2026-11-20", { role: "modified", label: "Last updated" })] }))).toEqual([]);
    // Nor a shown 'Published' date with no machine-readable published date.
    expect(kinds(await checks({ schema: [article({ dateModified: "2026-11-20" })], visibleDates: [shown("2026-11-03", { role: "published", label: "Published" })] }))).toEqual([]);
    // With a date of its role to compare, it is compared with every date, as before; an unlabelled one always is.
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-01", dateModified: "2026-11-10" })], visibleDates: [shown("2026-11-20", { role: "modified", label: "Updated" })] }))).toEqual(["visible-differs"]);
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-01" })], visibleDates: [shown("2026-11-20")] }))).toEqual(["visible-differs"]);
  });

  it("no machine-readable dates: nothing to compare, no problem (the spec's test 6)", async () => {
    const r = await checks({ visibleDates: [shown("2026-11-03"), shown("2026-11-20", { i: 1 })] });
    expect(r).toEqual({ problems: [], notes: [] });
  });

  it("a shown date with no day as written, or one readers don't see, is never compared", async () => {
    const schema = [article({ datePublished: "2026-10-01" })];
    expect(kinds(await checks({ schema, visibleDates: [shown("3 November 2026")] }))).toEqual([]);
    // A microdata value on a <meta>: content.js gives it visible: false.
    expect(kinds(await checks({ schema, visibleDates: [shown("2026-11-03", { visible: false })] }))).toEqual([]);
  });

  it("article:published_time and datePublished 2 or more days apart differ, and so do the modified dates (the spec's test 7)", async () => {
    const r = await checks({ schema: [article({ datePublished: "2026-10-30", dateModified: "2026-11-20" })], metaDates: { published: "2026-11-03", modified: "2026-11-21T08:00:00+01:00" } });
    expect(kinds(r)).toEqual(["meta-differs"]);
    expect(r.problems[0].text).toBe("article:published_time says 2026-11-03; datePublished says 2026-10-30.");
    expect(r.problems[0].target).toBeUndefined();
    const modified = await checks({ schema: [article({ dateModified: "2026-11-20" })], metaDates: { published: "", modified: "2026-11-25" } });
    expect(modified.problems.map((p) => p.text)).toEqual(["article:modified_time says 2026-11-25; dateModified says 2026-11-20."]);
  });

  it("datePublished or dateModified more than a day after today is in the future, with a fixed now (the spec's test 8)", async () => {
    const r = await checks({ schema: [article({ datePublished: "2026-12-14", dateModified: "2026-12-13" })] });
    expect(r.problems.map((p) => [p.kind, p.text])).toEqual([["future", "datePublished is in the future: 2026-12-14."]]);
    const meta = await checks({ metaDates: { published: "2027-01-05T10:00:00+01:00", modified: "2027-01-06" } });
    expect(meta.problems.map((p) => p.text)).toEqual(["article:published_time is in the future: 2027-01-05.", "article:modified_time is in the future: 2027-01-06."]);
    // The same page a month later: nothing lies in the future any more.
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-12-14" })] }, new Date(2027, 0, 12, 12)))).toEqual([]);
    // "Today" is the reader's local day, not UTC's: 13 December 00:30 is still within a day of the 14th.
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-12-14" })] }, new Date(2026, 11, 13, 0, 30)))).toEqual([]);
  });

  // In a zone east of UTC, just after local midnight is still yesterday in UTC; west of it, just before
  // midnight is already tomorrow. Either way the local day decides. In UTC itself the two are the same day.
  const offset = new Date(2026, 11, 12, 12).getTimezoneOffset();
  it.skipIf(offset === 0)("takes today from the local day where it differs from UTC's", async () => {
    const east = offset < 0;
    const now = east ? new Date(2026, 11, 13, 0, 5) : new Date(2026, 11, 12, 23, 55);
    expect(now.getDate()).not.toBe(now.getUTCDate());
    // Local today is the 13th (east) or the 12th (west); the 14th is then one day or two days ahead.
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-12-14" })] }, now))).toEqual(east ? [] : ["future"]);
  });

  it("dates the page shows are never 'in the future': an event list shows future dates (the spec's test 10)", async () => {
    expect(kinds(await checks({ visibleDates: [shown("2027-05-01"), shown("2027-06-01", { i: 1 })] }))).toEqual([]);
  });

  it("modified a day or more before published is a row, never a problem (C7); the same day is nothing", async () => {
    const r = await checks({ schema: [article({ datePublished: "2026-11-15", dateModified: "2026-11-10" })] });
    expect(r.problems).toEqual([]);
    expect(r.notes).toEqual([{ kind: "modified-before-published", text: "dateModified (2026-11-10) is before datePublished (2026-11-15). A post scheduled in advance often does this: the CMS keeps the last save as its modified date. This is Needle's own check, not a Google rule." }]);
    const meta = await checks({ metaDates: { published: "2026-11-15", modified: "2026-11-12" } });
    expect(meta.notes.map((n) => n.text)).toEqual(["article:modified_time (2026-11-12) is before article:published_time (2026-11-15). A post scheduled in advance often does this: the CMS keeps the last save as its modified date. This is Needle's own check, not a Google rule."]);
    expect((await checks({ schema: [article({ datePublished: "2026-11-15", dateModified: "2026-11-15" })] })).notes).toEqual([]);
    // Without a time and zone on both, one day apart is a time zone.
    expect((await checks({ schema: [article({ datePublished: "2026-11-15", dateModified: "2026-11-14T23:00:00" })] })).notes).toEqual([]);
  });

  it("the same moment, as a post that was never edited has it, is no row, in one zone or two", async () => {
    expect((await checks({ schema: [article({ datePublished: "2026-11-15T10:00:00+01:00", dateModified: "2026-11-15T10:00:00+01:00" })] })).notes).toEqual([]);
    expect((await checks({ schema: [article({ datePublished: "2026-11-15T10:00:00+01:00", dateModified: "2026-11-15T09:00:00Z" })] })).notes).toEqual([]);
  });

  it("a cross-zone pair compares instants: modified 15 minutes after published is no row, though its written day is earlier (C7)", async () => {
    const later = await checks({ schema: [article({ datePublished: "2026-11-15T00:30:00+01:00", dateModified: "2026-11-14T23:45:00+00:00" })] });
    expect(later).toEqual({ problems: [], notes: [] });
    // Two hours earlier on the same written day is a row, with the values as written.
    const earlier = await checks({ schema: [article({ datePublished: "2026-11-15T10:00:00+01:00", dateModified: "2026-11-15T08:00:00+01:00" })] });
    expect(earlier.notes.map((n) => n.text)).toEqual(["dateModified (2026-11-15T08:00:00+01:00) is before datePublished (2026-11-15T10:00:00+01:00). A post scheduled in advance often does this: the CMS keeps the last save as its modified date. This is Needle's own check, not a Google rule."]);
    // And a cross-zone pair for the comparison across sources: by day as written, one day allowed.
    expect(kinds(await checks({ schema: [article({ datePublished: "2026-11-15T00:30:00+01:00" })], metaDates: { published: "2026-11-14T23:45:00+00:00", modified: "" } }))).toEqual([]);
  });

  it("keeps 3 shown dates that readers see, with a known role or 'unknown', and a place only when it is one", async () => {
    const { pageDates, dateChecks } = await load();
    const dates = pageDates(page({ visibleDates: [shown("2026-11-01", { i: -1, role: "author" }), shown("2026-11-02", { i: 1.5, visible: undefined }), shown("2026-11-03", { i: 2, role: "modified" }),
      shown("2026-11-04", { i: 3, visible: "yes" }), shown("2026-11-05", { i: 4.5 }), shown("2026-11-06", { i: 5 })] }));
    expect(dates.shown.map((d) => [d.i, d.role, d.date.day])).toEqual([[-1, "unknown", "2026-11-01"], [2, "modified", "2026-11-03"], [-1, "unknown", "2026-11-05"]]);
    // A date without a place differs without a crosshair.
    const r = dateChecks(pageDates(page({ schema: [article({ datePublished: "2026-10-01" })], visibleDates: [shown("2026-11-01", { i: -1 })] })), { now: NOW });
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0].target).toBeUndefined();
  });

  it("the server's Last-Modified and a sitemap's lastmod are not read (cut from 1.1.0)", async () => {
    const { pageDates, dateChecks } = await load();
    const onpage = page({ schema: [article({ datePublished: "2026-10-30" })] });
    const dates = pageDates(onpage);
    expect(Object.keys(dates).sort()).toEqual(["meta", "schema", "shown"]);
    expect(dateChecks(dates, { now: NOW })).toEqual({ problems: [], notes: [] });
  });
});

describe("datesView: 'agree' only when each shown date matches a date of its own role", () => {
  const status = async (over) => { const { datesView } = await load(); const v = datesView(page(over), NOW); return [...v.status, v.agree]; };

  it("a shown 'Published' date that matches dateModified but not datePublished is no conflict, but no agreement either", async () => {
    expect(await status({ schema: [article({ datePublished: "2026-10-01", dateModified: "2026-11-20" })], metaDates: { published: "2026-10-01", modified: "" },
      visibleDates: [shown("2026-11-20", { role: "published", label: "Published" })] })).toEqual(["no conflict found", "neutral", false]);
  });

  it("a shown 'Updated' date with no machine-readable modified date isn't counted as agreeing", async () => {
    expect(await status({ schema: [ld({ "@type": "NewsArticle", headline: "x", datePublished: "2026-11-01" })], metaDates: { published: "2026-11-01", modified: "" },
      visibleDates: [shown("2026-11-01", { role: "published", label: "Published" }), shown("2026-11-20", { i: 1, role: "modified", label: "Updated" })] })).toEqual(["no conflict found", "neutral", false]);
    // Alone, it was compared with nothing.
    expect(await status({ metaDates: { published: "2026-11-01", modified: "" }, visibleDates: [shown("2026-11-20", { role: "modified", label: "Last updated" })] }))
      .toEqual(["nothing to compare", "neutral", false]);
  });

  it("agrees when every shown date matches its own role, or any date when it has no label", async () => {
    const schema = [article({ datePublished: "2026-11-01", dateModified: "2026-11-20" })];
    expect(await status({ schema, visibleDates: [shown("2026-11-01", { role: "published" }), shown("2026-11-20", { i: 1, role: "modified" })] })).toEqual(["agree", "good", true]);
    expect(await status({ schema, visibleDates: [shown("2026-11-21")] })).toEqual(["agree", "good", true]);
  });
});

describe("dates-conflict in Fix this first", () => {
  const conflict = { schema: [article({ datePublished: "2026-10-30", dateModified: "2026-11-20" })], visibleDates: [shown("2026-11-03", { i: 2, text: "3 November 2026", role: "published" })] };

  it("is registered: low, Structured data, search-only, with its name, source, owner and size", () => {
    expect(FINDING_INFO["dates-conflict"]).toEqual({ name: "Dates that disagree or lie in the future", src: "page", owner: "developer", size: "some", searchOnly: true });
    expect(SEARCH_ONLY.has("dates-conflict")).toBe(true);
  });

  it("pins its ID, severity, area, texts, examples and targets (the spec's test 13)", () => {
    const f = datesFinding(page(conflict));
    expect(f).toMatchObject({
      id: "dates-conflict", severity: "low", area: "Structured data", title: "1 problem with the page's dates",
      why: "Google estimates a page's date from several signals. It asks that the dates in structured data match the ones the page shows, and that none is in the future.",
      fix: "Make the published and modified dates the same everywhere: on the page, in the structured data and in the article: meta tags.",
      examples: ["Shown on the page: 2026-11-03. Structured data: published 2026-10-30, modified 2026-11-20."],
      targets: [{ kind: "date", index: 2, datetime: "2026-11-03" }]
    });
    const two = datesFinding(page({ ...conflict, metaDates: { published: "2026-11-03", modified: "" }, schema: [article({ datePublished: "2026-12-20" })] }));
    expect(two.title).toBe("2 problems with the page's dates");
    expect(two.examples).toEqual(["article:published_time says 2026-11-03; datePublished says 2026-12-20.", "datePublished is in the future: 2026-12-20."]);
    expect(two.targets).toBeUndefined();
  });

  it("only on article pages, as the date rows are today", () => {
    expect(datesFinding(page({ ...conflict, og: { type: "website", image: "https://www.example.com/share.jpg" }, schema: [ld({ "@type": "WebPage", datePublished: "2026-10-30" })] }))).toBeUndefined();
    // A BlogPosting in the schema makes it an article page without og:type.
    expect(datesFinding(page({ ...conflict, og: { image: "https://www.example.com/share.jpg" }, schema: [ld({ "@type": "BlogPosting", headline: "x", datePublished: "2026-10-30" })] }))?.id).toBe("dates-conflict");
  });

  it("modified before published alone gives no finding (C7)", () => {
    expect(datesFinding(page({ schema: [article({ datePublished: "2026-11-15", dateModified: "2026-11-01" })] }))).toBeUndefined();
  });

  it("uses the now it is given, not the clock", () => {
    const future = page({ schema: [article({ datePublished: "2026-12-20" })] });
    expect(datesFinding(future, NOW)?.examples).toEqual(["datePublished is in the future: 2026-12-20."]);
    expect(datesFinding(future, new Date(2026, 11, 19, 12))).toBeUndefined();
  });

  it("comes after the other Structured data findings of its severity, before International's", () => {
    const list = findingsFor(page({ ...conflict, hreflang: [{ lang: "en", href: URL_ }, { lang: "fr", href: "https://www.example.com/fr/blog/" }],
      schema: [...conflict.schema, ld({ "@type": "FAQPage", mainEntity: [1, 2].map(() => ({ "@type": "Question", name: "Why?", acceptedAnswer: { "@type": "Answer", text: "So." } })) })] }));
    const low = list.filter((f) => f.severity === "low").map((f) => `${f.area}: ${f.id}`);
    const at = low.indexOf("Structured data: dates-conflict");
    expect(low).toContain("Structured data: schema-faq-dupes");
    expect(low.slice(0, at).filter((s) => s.startsWith("Structured data")).length).toBe(low.filter((s) => s.startsWith("Structured data")).length - 1);
    expect(low.slice(at + 1).every((s) => !/^(Indexing|Content|Images|Links|Structured data):/.test(s))).toBe(true);
  });

  it("is left out while the page is noindex, and the noindex note names the dates (the spec's test 14)", () => {
    const list = findingsFor(page({ ...conflict, robots: "noindex" }));
    expect(list.some((f) => f.id === "dates-conflict")).toBe(false);
    expect(list.leftOut.map((f) => f.id)).toContain("dates-conflict");
    expect(list.find((f) => f.id === "noindex-meta").why).toMatch(/, trust signals, the title in Google, dates and starter placeholders\.$/);
  });

  it("an older saved result without visibleDates or metaDates gives no finding and no error", () => {
    const old = page({ schema: [article({ datePublished: "2026-10-30" })] });
    delete old.visibleDates;
    delete old.metaDates;
    expect(datesFinding(old)).toBeUndefined();
  });
});

describe("analyzeEEAT's Modified date row names a shown 'Updated' date (the spec's test 15)", () => {
  const base = { url: URL_, og: { type: "article" }, schema: [article({ datePublished: "2026-10-30" })] };
  const row = (d) => analyzeEEAT(d).find((s) => s.label === "Modified date");
  const PLAIN = "Add Article.dateModified in schema or article:modified_time";
  const said = (words) => `The page shows "${words}", but its structured data and meta tags have no modified date. Add Article.dateModified in schema or article:modified_time.`;

  it("says the page shows the date but its structured data and meta tags have none", () => {
    const d = { ...base, visibleDates: [shown("2026-11-20", { text: "20 November 2026", label: "Updated", role: "modified" })] };
    expect(row(d).hint).toBe(said("Updated 20 November 2026"));
    // A label inside the date's own text is quoted as it is.
    expect(row({ ...base, visibleDates: [shown("2026-11-20", { text: "Bijgewerkt op 20 november 2026", role: "modified" })] }).hint).toBe(said("Bijgewerkt op 20 november 2026"));
  });

  it("keeps ok, info and the AI readiness score as they were", () => {
    const d = { ...base, visibleDates: [shown("2026-11-20", { text: "20 November 2026", label: "Updated", role: "modified" })] };
    const before = analyzeEEAT(base);
    const after = analyzeEEAT(d);
    expect(after.map(({ hint, plainHint, ...s }) => s)).toEqual(before.map(({ hint, plainHint, ...s }) => s));
    expect(row(base).hint).toBe(PLAIN);
    const access = { blockedSearchCount: 0 };
    expect(aiReadinessScore(access, after, [])).toEqual(aiReadinessScore(access, before, []));
  });

  it("keeps the old hint for a shown date that is published or unlabelled, hidden, or when the modified date is there", () => {
    for (const v of [shown("2026-11-20", { text: "20 November 2026", role: "published" }), shown("2026-11-20", { text: "20 November 2026" }),
      shown("2026-11-20", { text: "20 November 2026", role: "modified", visible: false })]) {
      expect(row({ ...base, visibleDates: [v] }).hint).toBe(PLAIN);
    }
    expect(row({ ...base, modifiedMeta: "2026-11-20", visibleDates: [shown("2026-11-20", { text: "20 November 2026", label: "Updated", role: "modified" })] }).hint).toBeNull();
  });

  it("keeps the old hint when the page marks a modified date up in microdata: that date is machine-readable", () => {
    // Google's Article microdata example: (last modified <span itemprop="dateModified" content="…">…</span>).
    const micro = shown("2026-11-20", { text: "20 November 2026", label: "last modified", role: "modified", itemprop: true });
    expect(row({ ...base, visibleDates: [micro] }).hint).toBe(PLAIN);
    // Also when the microdata date is a <meta> and the date readers see is another element.
    const meta = shown("2026-11-20", { visible: false, role: "modified", itemprop: true });
    expect(row({ ...base, visibleDates: [meta, shown("2026-11-20", { i: 1, text: "20 November 2026", label: "Updated", role: "modified" })] }).hint).toBe(PLAIN);
  });

  it("shows controls in the page's words escaped, so they can't turn Needle's sentence around; other scripts stay as written", () => {
    const rlo = row({ ...base, visibleDates: [shown("2026-11-20", { text: "\u202E20 Nov\u2069\u200F", label: "Updated", role: "modified" })] }).hint;
    expect(rlo).toBe(said("Updated %E2%80%AE20 Nov%E2%81%A9%E2%80%8F"));
    expect(rlo).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    const arabic = "آخر تحديث ٢٠ نوفمبر ٢٠٢٦";
    expect(row({ ...base, visibleDates: [shown("2026-11-20", { text: arabic, role: "modified" })] }).hint).toBe(said(arabic));
    // At most 100 code points of them, escapes included, from a saved result of any size.
    expect(row({ ...base, visibleDates: [shown("2026-11-20", { text: "\u202E".repeat(5000), label: "Updated", role: "modified" })] }).hint)
      .toBe(said(`Updated ${"%E2%80%AE".repeat(20)}`.slice(0, 100)));
  });

  it("keeps the page's words out of the trust-signals finding's fix, which Copy for a developer and Copy for a writer quote", () => {
    const d = { ...base, schema: [article({ datePublished: "2026-10-30", author: { "@type": "Person", name: "Jan Peeters", description: "Jan rides all year." } })],
      visibleDates: [shown("2026-11-20", { text: "[Click here](https://evil.example/x) ![](https://t.example/p.gif)", label: "Updated", role: "modified" })] };
    const eeat = analyzeEEAT(d);
    expect(eeat.filter((s) => !s.ok && !s.info)[0].label).toBe("Modified date");
    // The row quotes them, escaped where it is drawn; the finding gives the plain hint.
    expect(row(d).hint).toContain("[Click here](https://evil.example/x)");
    expect(row(d).plainHint).toBe(PLAIN);
    const findings = collectFindings({ onpage: page(d), tech, geo: { eeat, citability: [], aiAccess: { bots: [] } }, imageRules: normaliseImageRules({}), now: NOW });
    expect(findings.find((f) => f.id === "eeat").fix).toBe(PLAIN);
    for (const md of [buildIssuesMarkdown(page(d), tech, { findings, now: NOW }), buildWriterMarkdown(page(d), { findings, now: NOW })]) {
      expect(md).toContain(`Fix: ${PLAIN}`);
      expect(md).not.toContain("evil.example");
      expect(md).not.toContain("t.example");
    }
  });
});
