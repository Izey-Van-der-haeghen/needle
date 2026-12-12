// Step 24 of 1.1.0, X16: a starter's "REPLACE:" value is a safety net, never a value. Needle's validator
// reports one left in published structured data (spec test 33), as the new finding schema-placeholder
// (test 34), and every author, date, site-name and entity read treats it as empty (review M3), so a
// published placeholder can't turn another check green. The structured data card labels it "placeholder",
// not "required" (M8). bylineName is the byline expression analyzeEEAT had, moved out unchanged (test 35).
import { describe, it, expect } from "vitest";
import { PLACEHOLDER_PREFIX, isPlaceholder, validateSchema, MAX_SCHEMA_DEPTH } from "../lib/schema-validator.js";
import { collectFindings, FINDING_INFO, SEARCH_ONLY } from "../lib/findings.js";
import { schemaAuthor, schemaAuthorNode, analyzeEEAT, bylineName } from "../lib/geo.js";
import { schemaPageDates, pageDates } from "../lib/dates.js";
import { schemaIssueLabel, SCHEMA_LEVEL } from "../lib/labels.js";
import { siteNameSignals, displaySiteName, homeFromPage, homeFindings } from "../lib/site-name.js";
import { titleRewriteRisk, titleLinkFindings } from "../lib/title-link.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const P = "REPLACE: the author's name, as the byline shows it";
const ld = (raw) => ({ type: [].concat(raw["@type"]).join(", "), raw });
const article = (over) => ld({ "@context": "https://schema.org", "@type": "Article", headline: "Bike repairs", ...over });
const placeholderIssues = (raw) => validateSchema([ld(raw)])[0].issues.filter((i) => i.kind === "placeholder");

describe("isPlaceholder", () => {
  it("is true only for a string that starts with REPLACE:", () => {
    expect(PLACEHOLDER_PREFIX).toBe("REPLACE:");
    for (const v of ["REPLACE: x", "REPLACE:", "  REPLACE: x", "\nREPLACE:x"]) expect(isPlaceholder(v), JSON.stringify(v)).toBe(true);
    for (const v of ["replace: x", "Please REPLACE: x", "REPLACE x", "", null, undefined, 3, ["REPLACE: x"], { name: "REPLACE: x" }]) {
      expect(isPlaceholder(v), JSON.stringify(v)).toBe(false);
    }
  });
});

describe("the validator reports a REPLACE: value as a placeholder (spec test 33)", () => {
  it("at any depth, with its path, as an error of kind placeholder", () => {
    const issues = placeholderIssues({ "@context": "https://schema.org", "@type": "Article", headline: "x",
      author: { "@type": "Person", name: P }, datePublished: "REPLACE: the publication date readers see" });
    expect(issues).toEqual([
      { level: "error", kind: "placeholder", msg: 'Article › author › name: still says "REPLACE: the author\'s name, as the byline shows it". Put in the real value from the page, or remove the property.' },
      { level: "error", kind: "placeholder", msg: 'Article › datePublished: still says "REPLACE: the publication date readers see". Put in the real value from the page, or remove the property.' }
    ]);
  });

  it("names the list item, and shows at most 60 characters of the value", () => {
    const issues = placeholderIssues({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://www.example.com/" },
      { "@type": "ListItem", position: 2, name: `REPLACE: ${"x".repeat(100)}` }
    ] });
    expect(issues).toHaveLength(1);
    expect(issues[0].msg).toBe(`BreadcrumbList › itemListElement 2 › name: still says "REPLACE: ${"x".repeat(51)}…". Put in the real value from the page, or remove the property.`);
    // A list of one item has no number, as the validator's mainEntity labels.
    expect(placeholderIssues({ "@context": "https://schema.org", "@type": "WebSite", url: "https://www.example.com/", name: [P] })[0].msg).toMatch(/^WebSite › name: /);
  });

  it("a placeholder still counts as present for the required check: it is one error, not two", () => {
    const [item] = validateSchema([ld({ "@context": "https://schema.org", "@type": "WebSite", name: "REPLACE: your site's name", url: "https://www.example.com/" })]);
    expect(item.issues.filter((i) => i.level === "error")).toHaveLength(1);
    expect(item.issues[0].kind).toBe("placeholder");
  });

  it("stops at MAX_SCHEMA_DEPTH and at 20 messages", () => {
    let deep = { name: P };
    for (let i = 0; i < MAX_SCHEMA_DEPTH + 6; i++) deep = { "@type": "Thing", child: deep };
    expect(() => placeholderIssues({ "@context": "https://schema.org", "@type": "Thing", child: deep })).not.toThrow();
    expect(placeholderIssues({ "@context": "https://schema.org", "@type": "Thing", child: deep })).toEqual([]);
    // The boundary: a value MAX_SCHEMA_DEPTH levels below the block is read, one level more is not.
    const at = (levels) => {
      let v = P;
      for (let i = 1; i < levels; i++) v = { child: v };
      return placeholderIssues({ "@context": "https://schema.org", "@type": "Thing", child: v });
    };
    expect(at(MAX_SCHEMA_DEPTH)).toHaveLength(1);
    expect(at(MAX_SCHEMA_DEPTH)[0].msg).toMatch(/^Thing › child › child › /);
    expect(at(MAX_SCHEMA_DEPTH + 1)).toEqual([]);
    const many = { "@context": "https://schema.org", "@type": "Thing", ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, P])) };
    expect(placeholderIssues(many)).toHaveLength(20);
  });

  it("a long or hostile property name is cut in the path", () => {
    const key = `<img src=x onerror=1>${"k".repeat(200)}`;
    const [issue] = placeholderIssues({ "@context": "https://schema.org", "@type": "Thing", [key]: P });
    expect(issue.msg.length).toBeLessThan(220);
    expect(issue.msg.startsWith("Thing › <img src=x onerror=1>")).toBe(true);
  });

  it("a long type in the path is cut, also an @graph node's (review: uncapped @type)", () => {
    const long = "T".repeat(50000);
    for (const raw of [{ "@context": "https://schema.org", "@type": long, name: "REPLACE: x" },
      { "@context": "https://schema.org", "@graph": [{ "@type": long, name: "REPLACE: x" }] }]) {
      const [issue] = placeholderIssues(raw);
      expect(issue.msg.length).toBeLessThan(200);
      expect(issue.msg.startsWith(`${"T".repeat(40)}… › name: still says "REPLACE: x"`)).toBe(true);
    }
  });

  it("control and bidi characters from the page are shown escaped, so they can't turn Needle's sentence around", () => {
    const [value] = placeholderIssues({ "@context": "https://schema.org", "@type": "Thing", name: "REPLACE: \u202Eabc\u0000" });
    expect(value.msg).toBe('Thing › name: still says "REPLACE: %E2%80%AEabc%00". Put in the real value from the page, or remove the property.');
    const [key] = placeholderIssues({ "@context": "https://schema.org", "@type": "Th\u2067ing", ["na\u202Eme"]: "REPLACE: x" });
    expect(key.msg.startsWith('Th%E2%81%A7ing › na%E2%80%AEme: still says "REPLACE: x"')).toBe(true);
    expect(`${value.msg}${key.msg}`).not.toMatch(/[\p{Cc}\p{Cf}]/u);
  });

  it("an @graph names each node by its type", () => {
    const issues = placeholderIssues({ "@context": "https://schema.org", "@graph": [
      { "@type": "WebSite", name: "Riverside Bikes", url: "https://www.example.com/" },
      { "@type": "Organization", name: "REPLACE: your organisation's name" }
    ] });
    expect(issues.map((i) => i.msg.split(":")[0])).toEqual(["Organization › name"]);
  });
});

describe("the finding schema-placeholder (spec test 34)", () => {
  const input = (schema, onpage = {}) => ({ onpage: { url: "https://www.example.com/", title: "A clear title for this guide, about forty chars",
    description: "A description long enough to pass the length check, saying what the reader gets here.", canonical: "https://www.example.com/",
    robots: "", lang: "en", viewport: "width=device-width, initial-scale=1", headings: [{ level: 1, text: "Main topic" }], images: [], hreflang: [],
    links: { details: [] }, mainContentWordCount: 600, og: { title: "A clear title", image: "https://www.example.com/share.jpg" }, schema, ...onpage },
  tech: null, now: new Date(2026, 11, 7, 12) });

  it("medium, Structured data, one example per placeholder, and not a missing required property", () => {
    const found = collectFindings(input([ld({ "@context": "https://schema.org", "@type": "WebSite", name: "REPLACE: your site's name", url: "https://www.example.com/" }),
      article({ author: { "@type": "Person", name: P } })]));
    const f = found.find((x) => x.id === "schema-placeholder");
    expect(f).toMatchObject({ severity: "medium", area: "Structured data", title: "2 starter placeholders left in structured data",
      why: "Search engines read a placeholder as the real value, so the markup no longer describes the page.",
      fix: "Replace each REPLACE: value with the value shown on the page, or remove that property." });
    expect(f.examples).toHaveLength(2);
    expect(f.examples[0]).toMatch(/^WebSite › name: still says "REPLACE: your site's name"/);
    expect(found.map((x) => x.id)).not.toContain("schema-required");
    expect(collectFindings(input([article({ author: { "@type": "Person", name: P } })])).find((x) => x.id === "schema-placeholder").title)
      .toBe("1 starter placeholder left in structured data");
  });

  it("is registered, search-only and left out on a noindex page", () => {
    expect(FINDING_INFO["schema-placeholder"]).toMatchObject({ name: "Placeholders left in structured data", src: "page", owner: "developer", size: "count", searchOnly: true });
    expect(SEARCH_ONLY.has("schema-placeholder")).toBe(true);
    const ids = collectFindings(input([article({ author: { "@type": "Person", name: P } })], { robots: "noindex" })).map((x) => x.id);
    expect(ids).toContain("noindex-meta");
    expect(ids).not.toContain("schema-placeholder");
  });

  it("the schema-suggest fix points to the starter in Needle's Structured data card", () => {
    const f = collectFindings(TRIGGERS["schema-suggest"][0].input).find((x) => x.id === "schema-suggest");
    expect(f.fix).toBe("Add it as JSON-LD (Needle's Structured data card has a starter to copy) and test it with the Rich Results Test.");
  });
});

describe("every author, date, site-name and entity read treats a placeholder as empty (review M3)", () => {
  const page = (schema, over = {}) => ({ url: "https://www.example.com/blog/post/", og: { type: "article" }, schema, links: { details: [] }, sectionLinks: [], ...over });
  const row = (d, label) => analyzeEEAT(d).find((s) => s.label === label);

  it("schemaAuthor and schemaAuthorNode: an author placeholder is no author", () => {
    for (const author of [{ "@type": "Person", name: P }, P, [P], { "@type": "Person", name: `  ${P}` }]) {
      expect(schemaAuthor([article({ author })]), JSON.stringify(author)).toBe("");
      expect(schemaAuthorNode([article({ author })]), JSON.stringify(author)).toBeNull();
    }
    // A placeholder node by @id is no name either.
    const graph = [article({ author: { "@id": "#jan" } }), ld({ "@context": "https://schema.org", "@type": "Person", "@id": "#jan", name: P })];
    expect(schemaAuthor(graph)).toBe("");
    // A real author after it still counts.
    expect(schemaAuthor([article({ author: [{ "@type": "Person", name: P }, { "@type": "Person", name: "Jan Peeters" }] })])).toBe("Jan Peeters");
  });

  it("the Author byline row: a placeholder gives no author", () => {
    expect(row(page([article({ author: { "@type": "Person", name: P } })]), "Author byline")).toMatchObject({ ok: false, value: "not detected" });
  });

  it("the Published date and Modified date rows: a placeholder gives no date", () => {
    const d = page([article({ datePublished: "REPLACE: the publication date readers see", dateModified: "REPLACE: x" })]);
    expect(row(d, "Published date")).toMatchObject({ ok: false, value: "not detected" });
    expect(row(d, "Modified date")).toMatchObject({ ok: false, value: "not detected" });
    // A real date in a later node still counts.
    const later = page([article({ datePublished: "REPLACE: x" }), ld({ "@context": "https://schema.org", "@type": "WebPage", datePublished: "2026-11-03" })]);
    expect(row(later, "Published date").value).toBe("2026-11-03");
  });

  it("Dates on this page: a placeholder in the structured data is no date", () => {
    const schema = [article({ datePublished: "REPLACE: x", dateModified: [{ "@value": "REPLACE: y" }] })];
    expect(schemaPageDates(schema)).toEqual({ published: null, modified: null });
    expect(pageDates({ schema }).schema.published.raw).toBe("");
  });

  it("the Author details row: a placeholder url, sameAs or description gives nothing", () => {
    const d = page([article({ author: { "@type": "Person", name: "Jan Peeters", url: "REPLACE: x", sameAs: ["REPLACE: y"], description: "REPLACE: z", jobTitle: "REPLACE: w" } })]);
    expect(row(d, "Author details").value).toBe("no author page · no bio · no profiles");
  });

  it("the site's entity: a node named with a placeholder is not the site's organisation or person", () => {
    const org = (over) => ld({ "@context": "https://schema.org", "@type": "Organization", name: "Riverside Bikes", url: "https://www.example.com/", logo: "https://www.example.com/logo.png", sameAs: ["https://www.linkedin.com/company/riverside"], ...over });
    expect(row(page([org({ name: "REPLACE: your organisation's name" })]), "Organization entity").value).toBe("no Organization schema");
    expect(row(page([org({ logo: "REPLACE: x" })]), "Organization entity").value).toBe("no logo · 1 sameAs link");
    expect(row(page([org({ logo: { "@type": "ImageObject", url: "REPLACE: x" } })]), "Organization entity").value).toBe("no logo · 1 sameAs link");
    expect(row(page([org({ logo: { "@type": "ImageObject", url: "https://www.example.com/logo.png" } })]), "Organization entity").value).toBe("logo · 1 sameAs link");
    expect(row(page([org({ sameAs: ["REPLACE: x"] })]), "Organization entity").value).toBe("logo · no sameAs");
    const person = (over) => ld({ "@context": "https://schema.org", "@type": "Person", name: "Jan Peeters", sameAs: ["https://www.linkedin.com/in/jan"], ...over });
    expect(row(page([person({ sameAs: ["REPLACE: x"] })]), "Person entity").value).toBe("no sameAs");
    expect(row(page([person({ name: P })]), "Person entity")).toBeUndefined();
  });

  // Steps 9 and 11 (the title in Google, the Google preview's site name and Check the home page) read the site
  // name through siteNameSignals: the page's own, and the home page's (parseHomeSignals and homeFromPage).
  const website = (over) => ld({ "@context": "https://schema.org", "@type": "WebSite", url: "https://www.example.com/", ...over });

  it("the site name for the Google preview (lib/site-name.js): a placeholder name, alternate name or og:site_name is none", () => {
    const signals = siteNameSignals({ schema: [website({ name: "REPLACE: your site's name, as the home page shows it", alternateName: ["REPLACE: x", "RB"] })], og: { siteName: "REPLACE: y" } });
    expect(signals).toEqual({ websiteName: "", alternateNames: ["RB"], ogSiteName: "" });
    expect(displaySiteName(signals, "www.example.com")).toEqual({ name: "www.example.com", source: "host" });
    // og:site_name or a later WebSite block still names the site.
    const og = siteNameSignals({ schema: [website({ name: "REPLACE: x" })], og: { siteName: "Riverside Bikes" } });
    expect(displaySiteName(og, "www.example.com")).toEqual({ name: "Riverside Bikes", source: "og" });
    expect(siteNameSignals({ schema: [website({ name: "REPLACE: x" }), website({ name: "Riverside Bikes" })] }).websiteName).toBe("Riverside Bikes");
  });

  it("Check the home page (lib/site-name.js): a placeholder WebSite name is none, so it doesn't differ from og:site_name", () => {
    const onpage = { url: "https://www.example.com/", schema: [website({ name: "  REPLACE: your site's name, as the home page shows it" })], og: { siteName: "Riverside Bikes" } };
    const home = homeFromPage(onpage, null);
    expect(home.names).toEqual({ websiteName: "", alternateNames: [], ogSiteName: "Riverside Bikes" });
    expect(homeFindings({ homeSignals: home, onpage }).map((f) => f.id)).not.toContain("site-name");
    // A real name that differs still gives the finding.
    const real = { ...onpage, schema: [website({ name: "Riverside Cycles" })] };
    expect(homeFindings({ homeSignals: homeFromPage(real, null), onpage: real }).map((f) => f.id)).toContain("site-name");
  });

  it("the title in Google (lib/title-link.js): a placeholder site name is no site name", () => {
    const onpage = { url: "https://www.example.com/blog/post/", title: "Bike repairs | REPLACE: x", description: "", headings: [],
      schema: [website({ name: "REPLACE: x", alternateName: "REPLACE: y" })], og: { siteName: "REPLACE: x" } };
    const r = titleRewriteRisk({ onpage });
    expect(r.siteNameKnown).toBe(false);
    expect(r.notes).toEqual([]);
    // A title that is only the placeholder isn't "only the site name": no title-rewrite finding.
    const only = titleRewriteRisk({ onpage: { ...onpage, title: "REPLACE: x" } });
    expect(only.causes).toEqual([]);
    expect(titleLinkFindings({ titleLink: only })).toEqual([]);
    // The site's real name still counts.
    expect(titleRewriteRisk({ onpage: { ...onpage, title: "Riverside Bikes", og: { siteName: "Riverside Bikes" } } }).causes.map((c) => c.id)).toEqual(["only-site-name"]);
  });

  it("contact details in schema: a placeholder email or telephone is no contact", () => {
    const d = (over) => page([ld({ "@context": "https://schema.org", "@type": "Organization", name: "Riverside Bikes", ...over })]);
    expect(row(d({ email: "info@example.com" }), "About & contact").value).toMatch(/contact details in schema/);
    expect(row(d({ email: "REPLACE: x", telephone: "REPLACE: y" }), "About & contact").value).toMatch(/no contact$/);
  });
});

describe("bylineName gives what analyzeEEAT gave before (spec test 35)", () => {
  // The expression analyzeEEAT had inline, copied unchanged.
  const before = (byline) => String(byline || "")
    .replace(/^\s*(written by|an article by|article by|geschreven door|geschreven by|een artikel van|ecrit par|écrit par|un article de|publie par|publié par|geschrieben von|verfasst von|ein beitrag von|scritto da|escrito por|posted by|gepost door|by|door|par|von|di|por)\s*:?\s+/i, "")
    .split(/\s*[·|•–—]\s*|\s+-\s+|\s+(?=\d)/)[0];
  const BYLINES = ["", undefined, null, "By Jane Doe", "Door Jan Peeters · 3 november 2026", "Door de redactie", "Jan Peeters", "Von Jürgen Weiß",
    "Door: Jan Peeters", "Jan Peeters | 5 december 2026", "Par Jan Peeters, journaliste", "Door mr. Jan Peeters", "Ein Beitrag von Rechtsanwalt Jürgen Weiß",
    "Par Maître Marie Dupont", "Autor: José García", "Door dr. An De Smet, cardioloog", "Von Dr. med. Hans Müller", "Jane Doe, MD", "John Roe, PhD",
    "By Dr Sarah Jones and Dr Tom Brown", "By Jane Doe in Personal Finance", "By Jane Doe · New York · Dec 3, 2026", "By John Smith, Data Protection team",
    "Jan Peeters, Partner – Real Estate", "Interview by Sarah Miller with Jan Peeters", "By our care team · Find a provider", "  Written by:  Jane Doe - 2026 ", "Posted by Jane 12 min read"];

  it("the same name for every byline in the trust-signal tests", () => {
    for (const b of BYLINES) expect(bylineName(b), String(b)).toBe(before(b));
  });
});

describe("the card labels a placeholder by its kind, before its level (review M8)", () => {
  it("placeholder (bad) for a placeholder error; the level's label otherwise", () => {
    expect(schemaIssueLabel({ level: "error", kind: "placeholder", msg: "x" })).toEqual(["placeholder", "bad"]);
    expect(schemaIssueLabel({ level: "error", msg: "x" })).toEqual(SCHEMA_LEVEL.error);
    expect(schemaIssueLabel({ level: "warn", msg: "x" })).toEqual(SCHEMA_LEVEL.warn);
    expect(schemaIssueLabel({ level: "odd", msg: "x" })).toEqual(SCHEMA_LEVEL.info);
    expect(schemaIssueLabel(null)).toEqual(SCHEMA_LEVEL.info);
  });
});
