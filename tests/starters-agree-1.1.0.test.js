// Seam review 2 of 1.1.0 (notes/design-1.1.0/seam-review-2/report.md), step 27d: the JSON-LD starters (step 24)
// agree with the rest of Needle.
// - reading-1: the Article starter's dates, once pasted, give no dates-conflict (step 21). A date the page shows
//   is confirmed against the article: meta tags and the page's own structured data, which may confirm a
//   candidate (docs-schema.md 4.2): one that is the update date, differs from the publication date there, or
//   lies after today is left to fill in, with the reason; so is one that would leave another date the page
//   shows without a match (review of step 27d).
// - reading-2: one rule for article markup (schema.org's Article and every type under it) in the suggester and
//   the dates' page node, so a TechArticle page is never told to add an Article; and, next to it, the article
//   page test (isArticleLike), which leaves out forum and social media posts (review of step 27d). A work the
//   page only cites or mentions is no article markup of its own.
// - reading-3: "Breadcrumb navigation visible on page" only when content.js reads a trail readers see
//   (breadcrumbTrail), the one the BreadcrumbList starter is filled from.
import { describe, it, expect } from "vitest";
import { analyze, html } from "./helpers/content-harness.js";
import { suggestMissingSchemas, isPlaceholder, isArticlePageType } from "../lib/schema-validator.js";
import { buildStarters, checkStarter, starterStatus, starterText } from "../lib/schema-starter.js";
import { dateFindings, dateChecks, pageDates, schemaPageDates } from "../lib/dates.js";
import { isArticleLike, normaliseImageRules } from "../lib/image-rules.js";
import { collectFindings } from "../lib/findings.js";
import { analyzeEEAT } from "../lib/geo.js";

/** Noon local time, 12 December 2026. */
const NOW = new Date(2026, 11, 12, 12);
const ARTICLE_URL = "https://www.example.be/nl-be/blog/fietsen-herstellen/";

/** The block Copy writes, parsed back from its script element, as content.js would read it once pasted. */
function pasted(onpage, starter) {
  const text = starterText(starter);
  const raw = JSON.parse(text.slice(text.indexOf(">") + 1, text.lastIndexOf("</script>")));
  return { ...onpage, schema: [...(Array.isArray(onpage.schema) ? onpage.schema : []), { type: raw["@type"], raw }] };
}
/**
 * The problems Needle's date check finds (dates-conflict's examples). A shown date's problem is known by that
 * date: its text lists every source, so it changes with any date pasted.
 */
const dateProblems = (onpage) => dateChecks(pageDates(onpage), { now: NOW }).problems
  .map((p) => (p.kind === "visible-differs" ? `${p.kind} ${p.target?.datetime}` : p.text));
/** The problems pasting the starter adds: none, whatever the page had before. */
const added = (onpage, starter) => dateProblems(pasted(onpage, starter)).filter((p) => !dateProblems(onpage).includes(p));

/** The Article starter Worth adding offers for a page. */
function articleStarter(onpage) {
  const suggestion = suggestMissingSchemas(onpage).find((s) => s.type === "Article");
  expect(suggestion, "an Article suggestion").toBeTruthy();
  const [starter] = buildStarters(suggestion, onpage, { now: NOW });
  return starter;
}
const whyOf = (starter, prop) => starter.toFill.find((t) => t.prop === prop)?.why;

describe("reading-1: the Article starter's dates agree with Needle's date check once pasted", () => {
  // The reviewer's page: the theme shows one date without a label, the update date, as many CMS themes do.
  const harnessPage = ({ published, modified, shownDate }) => html(`<main><article>
    <h1>Fietsen herstellen</h1>
    <p class="meta">Door <a rel="author" href="/auteur/jan-peeters/">Jan Peeters</a> · <time datetime="${shownDate}">${shownDate}</time></p>
    <p>${"Een fiets herstellen begint met de juiste vragen en het juiste gereedschap in je werkplaats thuis. ".repeat(4)}</p>
    </article></main>`, `<title>Fietsen herstellen | Riverside</title>
    <meta property="og:type" content="article">
    ${published ? `<meta property="article:published_time" content="${published}">` : ""}
    ${modified ? `<meta property="article:modified_time" content="${modified}">` : ""}`);

  it("the only date shown is article:modified_time's: datePublished is left to fill in, and pasting the starter adds no dates-conflict", async () => {
    const onpage = await analyze(harnessPage({ published: "2026-10-01T09:00:00+02:00", modified: "2026-11-20T10:00:00+01:00", shownDate: "2026-11-20" }), { url: ARTICLE_URL });
    expect(dateFindings(onpage, NOW)).toEqual([]);
    const starter = articleStarter(onpage);
    expect(isPlaceholder(starter.json.datePublished)).toBe(true);
    expect(whyOf(starter, "datePublished")).toBe("The only date the page shows is the same as article:modified_time (2026-11-20), so it is probably when the article was last updated. Use the date it was first published.");
    expect(starterStatus(starter, checkStarter(starter)).tag).toBe("1 to fill in");
    expect(dateFindings(pasted(onpage, starter), NOW)).toEqual([]);
  });

  it("the only date shown is article:published_time's: it is filled, ready, and pasting it adds nothing", async () => {
    const onpage = await analyze(harnessPage({ published: "2026-11-20T09:00:00+01:00", modified: "2026-11-25T10:00:00+01:00", shownDate: "2026-11-20" }), { url: ARTICLE_URL });
    const starter = articleStarter(onpage);
    expect(starter.json.datePublished).toBe("2026-11-20");
    expect(starterStatus(starter, checkStarter(starter)).tag).toBe("ready");
    expect(dateFindings(pasted(onpage, starter), NOW)).toEqual([]);
  });

  /** An article page as content.js reads it, with these dates. */
  const page = ({ visibleDates = [], metaDates = { published: "", modified: "" }, schema = [] } = {}) => ({
    url: ARTICLE_URL, title: "Fietsen herstellen | Riverside", canonical: ARTICLE_URL,
    headings: [{ level: 1, text: "Fietsen herstellen", hidden: false }], og: { type: "article" },
    authorByline: "Door Jan Peeters", authorLinks: [], bylineHidden: false, breadcrumbTrail: [], links: { details: [] }, images: [],
    schemaSignals: { hasArticleTag: true, hasPublishDate: true, hasAuthorByline: true }, visibleDates, metaDates, schema
  });
  const shown = (datetime, role = "unknown") => ({ i: 0, datetime, text: datetime, role, label: "", visible: true, itemprop: false });
  const meta = (published, modified = "") => ({ published, modified });
  const webPage = (dates) => ({ type: "WebPage", raw: { "@context": "https://schema.org", "@type": "WebPage", name: "Fietsen herstellen", ...dates } });
  const AFTER_TODAY = "is after today. Use the date the article was first published.";

  // [what, page, datePublished: the value or the reason it is left, dateModified: the value, or the You can add line,
  //  the problems pasting adds (default none): only ones the reason names, on a starter that isn't ready]
  const CASES = [
    ["no machine-readable date: the only date shown is filled", page({ visibleDates: [shown("2026-11-03")] }), "2026-11-03", null],
    ["the only date shown is article:published_time's", page({ visibleDates: [shown("2026-11-03")], metaDates: meta("2026-11-03T09:00:00+01:00", "2026-11-20") }), "2026-11-03", null],
    ["a day apart from article:published_time is the same date (a time zone), as the date check counts it",
      page({ visibleDates: [shown("2026-11-04")], metaDates: meta("2026-11-03T23:30:00-05:00") }), "2026-11-04", null],
    ["the only date shown is article:modified_time's, and differs from article:published_time",
      page({ visibleDates: [shown("2026-11-20")], metaDates: meta("2026-10-01", "2026-11-20") }),
      { why: "The only date the page shows is the same as article:modified_time (2026-11-20), so it is probably when the article was last updated. Use the date it was first published." }, null],
    ["the only date shown is article:modified_time's, and there is no published date",
      page({ visibleDates: [shown("2026-11-20")], metaDates: meta("", "2026-11-20") }),
      { why: "The only date the page shows is the same as article:modified_time (2026-11-20), so it is probably when the article was last updated. Use the date it was first published." }, null],
    ["the only date shown is the dateModified of the page's own WebPage",
      page({ visibleDates: [shown("2026-11-20")], schema: [webPage({ dateModified: "2026-11-20" })] }),
      { why: "The only date the page shows is the same as the dateModified in the page's structured data (2026-11-20), so it is probably when the article was last updated. Use the date it was first published." }, null],
    ["the only date shown differs from article:published_time",
      page({ visibleDates: [shown("2026-11-05")], metaDates: meta("2026-10-01") }),
      { why: "The page shows 2026-11-05, but article:published_time says 2026-10-01. Use the date the article was first published, and make both say the same." }, null],
    ["the only date shown differs from the datePublished of the page's own WebPage",
      page({ visibleDates: [shown("2026-11-20")], schema: [webPage({ datePublished: "2026-10-01" })] }),
      { why: "The page shows 2026-11-20, but the page's structured data says 2026-10-01. Use the date the article was first published, and make both say the same." }, null],
    ["a date marked as published that differs from article:published_time",
      page({ visibleDates: [shown("2026-11-20", "published")], metaDates: meta("2026-10-01", "2026-11-20") }),
      { why: "The page shows 2026-11-20 as published, but article:published_time says 2026-10-01. Use the date the article was first published, and make both say the same." }, null],
    ["the only date shown lies after today (an event's date)", page({ visibleDates: [shown("2027-03-15")] }),
      { why: `The page shows 2027-03-15, which ${AFTER_TODAY}` }, null],
    ["a date marked as published lies after today", page({ visibleDates: [shown("2026-12-20", "published")] }),
      { why: `The page shows 2026-12-20 as published, which ${AFTER_TODAY}` }, null],
    ["tomorrow is no date in the future yet, as the date check counts it (a time zone)", page({ visibleDates: [shown("2026-12-13")] }), "2026-12-13", null],
    ["a date marked as updated that is article:modified_time's is filled",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2026-11-20", "modified")], metaDates: meta("2026-11-03", "2026-11-20") }), "2026-11-03", "2026-11-20"],
    ["a date marked as updated that differs from article:modified_time is left out, with the reason",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2026-11-25", "modified")], metaDates: meta("2026-11-03", "2026-11-20") }), "2026-11-03",
      { canAdd: "dateModified: the page shows 2026-11-25 as updated, but article:modified_time says 2026-11-20. Make both say the same, then add it." }],
    ["a date marked as updated that lies after today is left out, with the reason",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2027-01-10", "modified")] }), "2026-11-03",
      { canAdd: "dateModified: the page shows 2027-01-10 as updated, which is after today. Add the date the article was last changed." }],
    // A post never updated: WordPress writes the same day in both meta tags.
    ["the only date shown is both article:published_time's and article:modified_time's (never updated): filled",
      page({ visibleDates: [shown("2026-11-20")], metaDates: meta("2026-11-20T09:00:00+01:00", "2026-11-20T09:05:00+01:00") }), "2026-11-20", null],
    ["the only date shown is near neither meta date: the published one is named",
      page({ visibleDates: [shown("2026-11-05")], metaDates: meta("2026-10-01", "2026-11-20") }),
      { why: "The page shows 2026-11-05, but article:published_time says 2026-10-01. Use the date the article was first published, and make both say the same." }, null],
    ["exactly 2 days from article:published_time differs, as the date check counts it",
      page({ visibleDates: [shown("2026-11-05")], metaDates: meta("2026-11-03") }),
      { why: "The page shows 2026-11-05, but article:published_time says 2026-11-03. Use the date the article was first published, and make both say the same." }, null],
    ["the article: meta tag is named before the page's structured data",
      page({ visibleDates: [shown("2026-11-20")], metaDates: meta("2026-10-01"), schema: [webPage({ datePublished: "2026-09-01" })] }),
      { why: "The page shows 2026-11-20, but article:published_time says 2026-10-01. Use the date the article was first published, and make both say the same." }, null],
    ["the only date shown is a day from article:modified_time: both days are named",
      page({ visibleDates: [shown("2026-11-20")], metaDates: meta("", "2026-11-21T00:30:00+01:00") }),
      { why: "The only date the page shows, 2026-11-20, is within a day of article:modified_time (2026-11-21), so it is probably when the article was last updated. Use the date it was first published." }, null],
    // A second date the page shows is compared with every date once the starter is in the page.
    ["a date marked as published, and another without a label that no date matches: not ready, and the other date is named",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2026-11-20")] }),
      { why: "The page shows 2026-11-03 as published, and 2026-11-20 without a label. Once the starter is in the page, Needle's date check will ask which date 2026-11-20 is. If it is when the article was last updated, use it as dateModified, then use 2026-11-03 here." }, null],
    ["dates marked as published and updated, and a third without a label: not ready, and the third is named",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2026-11-20", "modified"), shown("2026-11-27")] }),
      { why: "The page shows 2026-11-03 as published, and 2026-11-27 without a label. Once the starter is in the page, Needle's date check will ask which date 2026-11-27 is. If it is when the article was last updated, use it as dateModified, then use 2026-11-03 here." },
      "2026-11-20", ["visible-differs 2026-11-27"]],
    ["a second date without a label that article:modified_time gives is no conflict: filled",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2026-11-20")], metaDates: meta("2026-11-03", "2026-11-20") }), "2026-11-03", null],
    ["a second date without a label within a day of the published one is the same date: filled",
      page({ visibleDates: [shown("2026-11-03", "published"), shown("2026-11-04")] }), "2026-11-03", null]
  ];

  it.each(CASES)("%s", (what, onpage, published, modified, addedByPaste = []) => {
    const starter = articleStarter(onpage);
    if (typeof published === "string") {
      expect(starter.json.datePublished).toBe(published);
      expect(whyOf(starter, "datePublished")).toBeUndefined();
    } else {
      expect(isPlaceholder(starter.json.datePublished)).toBe(true);
      expect(whyOf(starter, "datePublished")).toBe(published.why);
    }
    if (typeof modified === "string") expect(starter.json.dateModified).toBe(modified);
    else {
      expect("dateModified" in starter.json).toBe(false);
      if (modified) expect(starter.canAdd).toContain(modified.canAdd);
    }
    expect(checkStarter(starter).problems).toEqual([]);
    // The seam: what Needle offers as ready to paste never becomes a problem in its own date check, and a
    // problem pasting does add is one the starter's reason named, on a starter that isn't ready.
    expect(added(onpage, starter)).toEqual(addedByPaste);
    if (addedByPaste.length) {
      expect(starterStatus(starter, checkStarter(starter)).tag).not.toBe("ready");
      for (const p of addedByPaste) expect(whyOf(starter, "datePublished")).toContain(p.split(" ").pop());
    }
  });
});

describe("reading-2: an Article subtype is article markup everywhere in Needle", () => {
  // schema.org's Article and every type under it (https://schema.org/docs/full.html, checked 12 December 2026).
  const ARTICLE_TYPES = ["Article", "AdvertiserContentArticle", "NewsArticle", "AnalysisNewsArticle", "AskPublicNewsArticle",
    "BackgroundNewsArticle", "OpinionNewsArticle", "ReportageNewsArticle", "ReviewNewsArticle", "Report", "SatiricalArticle",
    "ScholarlyArticle", "MedicalScholarlyArticle", "SocialMediaPosting", "BlogPosting", "LiveBlogPosting", "DiscussionForumPosting",
    "TechArticle", "APIReference"];
  // A job offer is no article, though its name ends in Posting; nor are these.
  const OTHER_TYPES = ["JobPosting", "Product", "Event", "Review", "CriticReview", "Recipe", "Organization"];
  const SIGNALS = { hasArticleTag: true, hasPublishDate: true, hasAuthorByline: true };
  const node = (type) => ({ type, raw: { "@context": "https://schema.org", "@type": type, headline: "Repair a bike", datePublished: "2026-11-20" } });
  const onpageWith = (type) => ({ url: "https://docs.example.be/en/guides/repair-a-bike/", og: {}, schema: [node(type)], microdataTypes: [], schemaSignals: SIGNALS });
  const suggestsArticle = (onpage) => suggestMissingSchemas(onpage).some((s) => s.type === "Article");

  it("Worth adding offers no Article, and so no second Article block, on a page marked up with any Article type, in any spelling", () => {
    for (const type of ARTICLE_TYPES) {
      for (const spelled of [type, `https://schema.org/${type}`, `http://schema.org/${type}`, `schema:${type}`]) {
        expect(suggestsArticle(onpageWith(spelled)), spelled).toBe(false);
      }
      expect(suggestsArticle({ ...onpageWith("WebPage"), schema: [], microdataTypes: [type] }), `microdata ${type}`).toBe(false);
    }
    // In a @graph, or as a WebPage's mainEntity, it is the page's article too.
    expect(suggestsArticle({ ...onpageWith("WebPage"), schema: [{ type: "WebPage", raw: { "@type": "WebPage", mainEntity: { "@type": "TechArticle", headline: "x" } } }] })).toBe(false);
    for (const type of OTHER_TYPES) expect(suggestsArticle(onpageWith(type)), type).toBe(true);
  });

  // Article markup, but no article page: Google treats a forum thread as its own kind, and its later posts' dates are replies.
  const POSTS = ["SocialMediaPosting", "DiscussionForumPosting"];

  it("the suggester, isArticleLike and the dates' page node agree on every type: one rule, with posts no article page", () => {
    for (const type of [...ARTICLE_TYPES, ...OTHER_TYPES]) {
      const article = ARTICLE_TYPES.includes(type);
      const onpage = onpageWith(type);
      expect({ type, suggested: suggestsArticle(onpage), articleLike: isArticleLike(onpage), datesRead: schemaPageDates(onpage.schema).published !== null })
        .toEqual({ type, suggested: !article, articleLike: article && !POSTS.includes(type), datesRead: article });
      expect(isArticlePageType(type), type).toBe(article && !POSTS.includes(type));
    }
  });

  it.each(POSTS)("through content.js: a forum thread marked up as %s is no article page, so its replies' dates are no dates-conflict", async (type) => {
    const ld = { "@context": "https://schema.org", "@type": type, headline: "Ketting springt eraf na nieuwe cassette",
      text: "Ketting springt eraf.", url: "https://forum.example.be/t/ketting/123", datePublished: "2026-11-02T09:00:00+01:00",
      author: { "@type": "Person", name: "fietsfan", url: "https://forum.example.be/u/fietsfan" } };
    // XenForo-style posts: a short opening post, then replies with their own dates.
    const post = (who, day, text) => `<div class="post"><a rel="author" href="/u/${who}">${who}</a> <time datetime="${day}">${day}</time><p>${text}</p></div>`;
    const onpage = await analyze(html(`<main><h1>Ketting springt eraf na nieuwe cassette</h1>
      ${post("fietsfan", "2026-11-02T09:00:00+01:00", "Ketting springt eraf. Wie weet raad?")}
      ${post("monteur", "2026-11-05T10:00:00+01:00", "Check je derailleur.")}
      ${post("fietsfan", "2026-11-06T08:00:00+01:00", "Dank je, het werkt nu weer prima na het afstellen van de derailleur en het vervangen van de kabel die versleten was bij de shifter.")}
      </main>`, `<title>Ketting springt eraf | Fietsforum</title><script type="application/ld+json">${JSON.stringify(ld)}</script>`), { url: "https://forum.example.be/t/ketting/123" });
    expect(onpage.visibleDates.map((d) => d.datetime.slice(0, 10))).toEqual(["2026-11-02", "2026-11-05", "2026-11-06"]);
    expect(isArticleLike(onpage)).toBe(false);
    expect(dateFindings(onpage, NOW)).toEqual([]);
    // The article rows of Trust signals are notes there, as on any page that isn't an article.
    const eeat = analyzeEEAT(onpage);
    for (const label of ["Modified date", "External citations"]) expect(eeat.find((s) => s.label === label)?.info, label).toBe(true);
    // Still article markup: the thread is never told to add an Article, and its own date is the page's.
    expect(suggestsArticle(onpage)).toBe(false);
    expect(schemaPageDates(onpage.schema).published).toBe("2026-11-02T09:00:00+01:00");
  });

  it("a work the page only cites or mentions is no article markup of the page's own", () => {
    const page = (raw) => ({ ...onpageWith("WebPage"), schema: [{ type: raw["@type"], raw: { "@context": "https://schema.org", ...raw } }] });
    expect(suggestsArticle(page({ "@type": "WebPage", name: "Repair a bike", citation: { "@type": "ScholarlyArticle", name: "Chain wear" } })), "citation").toBe(true);
    expect(suggestsArticle(page({ "@type": "WebPage", name: "Repair a bike", mentions: [{ "@type": "SocialMediaPosting", headline: "x" }] })), "mentions").toBe(true);
    // The page's own article, also nested in a part of the page, still counts.
    expect(suggestsArticle(page({ "@type": "WebPage", mainEntity: { "@type": "TechArticle", headline: "x", citation: { "@type": "ScholarlyArticle" } } })), "mainEntity").toBe(false);
    expect(suggestsArticle(page({ "@type": "Blog", blogPost: [{ "@type": "BlogPosting", headline: "x" }] })), "blogPost").toBe(false);
  });

  it("through content.js: a TechArticle page gets no 'Structured data worth adding: Article' in Fix this first", async () => {
    const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "TechArticle", headline: "Repair a bike", datePublished: "2026-11-20",
      author: { "@type": "Person", name: "Jan Peeters" } });
    const onpage = await analyze(html(`<main><article><h1>Repair a bike</h1>
      <p>By <a rel="author" href="/authors/jan-peeters/">Jan Peeters</a> · <time datetime="2026-11-20">20 November 2026</time></p>
      <p>${"Repairing a bike starts with the right questions and the right tools in your own workshop at home. ".repeat(4)}</p>
      </article></main>`, `<title>Repair a bike | Docs</title><script type="application/ld+json">${ld}</script>`), { url: "https://docs.example.be/en/guides/repair-a-bike/" });
    expect(isArticleLike(onpage)).toBe(true);
    expect(suggestsArticle(onpage)).toBe(false);
    const tech = { status: 200, finalUrl: onpage.url, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true }, bingAllowed: { allowed: true } }, sitemap: { ok: true } };
    const suggest = collectFindings({ onpage, tech, imageRules: normaliseImageRules({}), now: NOW }).find((f) => f.id === "schema-suggest");
    expect(suggest?.title ?? "").not.toMatch(/Article/);
  });
});

describe("reading-3: BreadcrumbList is suggested only for a trail readers see, the one its starter is filled from", () => {
  const URL = "https://www.example.be/nl-be/diensten/fietsherstel/";
  const MAIN = "<main><h1>Fietsherstel</h1><p>Wij herstellen fietsen.</p></main>";
  const read = async (body) => analyze(html(body), { url: URL });
  const suggestsTrail = (onpage) => suggestMissingSchemas(onpage).some((s) => s.type === "BreadcrumbList");

  it.each([
    ["a page wrapper named after the breadcrumb (a theme's option class)", `<div class="page has-breadcrumbs"><header><a href="/">Riverside</a><nav><a href="/diensten/">Diensten</a></nav></header>${MAIN}</div>`],
    ["a trail hidden at this screen width", `<nav aria-label="Breadcrumb" style="display:none"><ol><li><a href="/">Home</a></li><li><a href="/diensten/">Diensten</a></li><li>Fietsherstel</li></ol></nav>${MAIN}`],
    ["a trail hidden by a stylesheet rule", `<style>.crumbs-mobile { display: none }</style><nav class="crumbs-mobile" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/diensten/">Diensten</a> › Fietsherstel</nav>${MAIN}`],
    ["a single back link styled as a breadcrumb", `<div class="breadcrumb"><a href="/diensten/">← Terug naar diensten</a></div>${MAIN}`]
  ])("%s: no trail, so no 'Breadcrumb navigation visible on page'", async (what, body) => {
    const onpage = await read(body);
    expect(onpage.breadcrumbTrail).toEqual([]);
    expect(onpage.schemaSignals.hasBreadcrumb).toBe(false);
    expect(suggestsTrail(onpage)).toBe(false);
  });

  it("a trail readers see: the suggestion, and a ready starter filled from that same trail", async () => {
    const onpage = await read(`<nav aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/diensten/">Diensten</a></li><li aria-current="page">Fietsherstel</li></ol></nav>${MAIN}`);
    expect(onpage.schemaSignals.hasBreadcrumb).toBe(true);
    const suggestion = suggestMissingSchemas(onpage).find((s) => s.type === "BreadcrumbList");
    expect(suggestion.reason).toMatch(/^Breadcrumb navigation visible on page/);
    const [starter] = buildStarters(suggestion, onpage, { now: NOW });
    expect(starter.filled).toEqual([{ prop: "itemListElement", value: "Home › Diensten › Fietsherstel", from: "the breadcrumb trail on the page" }]);
    expect(starterStatus(starter, checkStarter(starter)).tag).toBe("ready");
  });

  it("a hidden copy of the trail for phones next to the one shown: the shown one counts", async () => {
    const onpage = await read(`<nav aria-label="Breadcrumb" style="display:none"><a href="/">Home</a> › <a href="/diensten/">Diensten</a></nav>
      <nav aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/diensten/">Diensten</a> › Fietsherstel</nav>${MAIN}`);
    expect(onpage.schemaSignals.hasBreadcrumb).toBe(true);
    expect(suggestsTrail(onpage)).toBe(true);
  });
});
