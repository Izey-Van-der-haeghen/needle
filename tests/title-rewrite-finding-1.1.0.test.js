// Step 9 of 1.1.0, X10: the title-rewrite finding. Only the causes Google names that no other finding covers
// make it: a half-empty title (with Needle's reading of a title that is only the site name) and repeated
// boilerplate. No clear main title has h1-multiple; Google's best practices and the agreement of title, H1
// and description are information only (review/serp-writers.md corrections 1 and 9). The finding is low,
// in Content, says Google *may* replace the title link, and is left out while the page is noindex.
import { describe, it, expect } from "vitest";
import { collectFindings, FINDING_INFO, SEARCH_ONLY } from "../lib/findings.js";
import { titleRewriteRisk, titleLinkFindings } from "../lib/title-link.js";
import { computeHealthScore } from "../lib/popup-compute.js";
import { analyzeAIAccess, analyzeEEAT, analyzeCitability, aiReadinessScore } from "../lib/geo.js";
import { normaliseImageRules } from "../lib/image-rules.js";

const NOW = new Date(2027, 0, 15, 12);
const URL_ = "https://www.riverside.example/fietsen/herstelling/";
const page = (over = {}) => ({
  url: URL_, title: "Fietsherstelling in Gent, snel en vakkundig | Riverside", description: "Laat je fiets snel herstellen in Gent, met een vaste prijs en ophaling aan huis.",
  canonical: URL_, robots: "", lang: "nl-BE", viewport: "width=device-width, initial-scale=1",
  headings: [{ level: 1, text: "Fietsherstelling in Gent" }, { level: 2, text: "Prijzen" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "", siteName: "Riverside", image: "https://www.riverside.example/og.jpg" }, ...over
});
const tech = { status: 200, finalUrl: URL_, headers: {}, robotsTxt: { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true }, bingAllowed: { allowed: true } }, sitemap: { ok: true } };
const BOILER = { audited: 5, same: ["https://www.riverside.example/a/", "https://www.riverside.example/b/"] };
/** collectFindings for a page, with the Title in Google model the popup passes as titleLink. */
const findings = (over = {}, sameTitle = null, more = {}) => {
  const onpage = page(over);
  return collectFindings({ onpage, tech, imageRules: normaliseImageRules({}), now: NOW, titleLink: titleRewriteRisk({ onpage, sameTitle }), ...more });
};
const rewrite = (list) => list.find((f) => f.id === "title-rewrite");

describe("title-rewrite: Google may show a different title", () => {
  it("a half-empty title: low, in Content, with the cause and its source as the example", () => {
    const f = rewrite(findings({ title: "| Riverside, fietsherstelling in Gent en omgeving" }));
    expect(f).toEqual({
      id: "title-rewrite", severity: "low", area: "Content", title: "Google may show a different title", owner: "writer", size: "some",
      why: "Google may replace a title link when it finds an issue it documents, such as a half-empty title or the same boilerplate title on several pages.",
      fix: "Write the full title: what the page is about first, then the site name once.",
      examples: ['The title starts with a separator ("| Riverside, fietsherstelling in Gent en omgeving"), as if part of it is missing. (Google: half-empty title)']
    });
  });

  it("a title that is only the site name, labelled as Needle's reading", () => {
    const f = rewrite(findings({ title: "Riverside" }));
    expect(f.examples).toEqual(['On a page that isn\'t the home page, the title is only the site name ("Riverside"). (Needle\'s reading of a half-empty title)']);
    expect(f.fix).toBe("Write the full title: what the page is about first, then the site name once.");
  });

  it("repeated boilerplate", () => {
    const f = rewrite(findings({}, BOILER));
    expect(f.examples).toEqual(["2 other pages you audited on this site in the last 90 days have exactly this title. (Google: repeated boilerplate)"]);
    expect(f.fix).toBe("Give each page its own title that says what is on it.");
  });

  it("both: one finding with both causes, the first one's fix", () => {
    const f = findings({ title: "| Riverside" }, BOILER).filter((x) => x.id === "title-rewrite");
    expect(f).toHaveLength(1);
    expect(f[0].examples).toHaveLength(2);
    expect(f[0].fix).toBe("Write the full title: what the page is about first, then the site name once.");
  });

  it("not for no clear main title alone: h1-multiple reports it", () => {
    const list = findings({ headings: [{ level: 1, text: "Fietsherstelling" }, { level: 1, text: "Onze winkel" }] });
    expect(rewrite(list)).toBeUndefined();
    expect(list.map((f) => f.id)).toContain("h1-multiple");
  });

  it("not for Google's best practices, the agreement row, or one other page with the same title", () => {
    expect(rewrite(findings({ title: "Riverside | Fiets herstellen | fiets herstellen | Riverside" }))).toBeUndefined();
    expect(rewrite(findings({ headings: [{ level: 1, text: "Onze openingsuren" }] }))).toBeUndefined();
    expect(rewrite(findings({}, { audited: 5, same: ["https://www.riverside.example/a/"] }))).toBeUndefined();
  });

  it("not without the Title in Google model (the popup passes it), nor without a title", () => {
    expect(rewrite(collectFindings({ onpage: page({ title: "| Riverside" }), tech, now: NOW }))).toBeUndefined();
    expect(titleLinkFindings({ titleLink: null })).toEqual([]);
    expect(titleLinkFindings({ titleLink: titleRewriteRisk({ onpage: page({ title: "" }) }) })).toEqual([]);
  });

  it("a bidi control in the quoted title can't turn Needle's own words around it: it is shown escaped", () => {
    const f = rewrite(findings({ title: "| \u202Emoc.elpmaxe" }));
    expect(f.examples).toEqual(['The title starts with a separator ("| %E2%80%AEmoc.elpmaxe"), as if part of it is missing. (Google: half-empty title)']);
    expect(rewrite(findings({ title: "Fietsen \u2067in Gent |" })).examples[0]).toContain('("Fietsen %E2%81%A7in Gent |")');
    // A quote with $ in it stays as written.
    expect(rewrite(findings({ title: "| Riverside $& $1" })).examples[0]).toContain('("| Riverside $& $1")');
  });

  it("comes after the other title findings and before the description's, among the low ones", () => {
    const ids = findings({ title: "| Riverside", description: "Kort." }).filter((f) => f.severity === "low").map((f) => f.id);
    expect(ids.indexOf("title-short")).toBeLessThan(ids.indexOf("title-rewrite"));
    expect(ids.indexOf("title-rewrite")).toBeLessThan(ids.indexOf("desc-short"));
  });
});

describe("title-rewrite only matters in search results", () => {
  it("is registered as search-only, for the writer, with a cause of several items", () => {
    expect(FINDING_INFO["title-rewrite"]).toEqual({ name: "Google may show a different title", src: "page", owner: "writer", size: "some", searchOnly: true });
    expect(SEARCH_ONLY.has("title-rewrite")).toBe(true);
  });

  it("is left out while the page is noindex, and the note names the title in Google", () => {
    const list = findings({ title: "| Riverside", robots: "noindex" });
    expect(rewrite(list)).toBeUndefined();
    expect(list.leftOut.map((f) => f.id)).toContain("title-rewrite");
    expect(list.find((f) => f.id === "noindex-meta").why).toMatch(/snippet limits, trust signals, the title in Google, dates and starter placeholders\.$/);
  });
});

// A guard, not the proof: neither score reads a titleLink field today, so these can't fail on a change to
// lib/title-link.js. The proof that the finding moves no score is in tests/popup-title-link-1.1.0.test.js
// ("… the finding is in and the score is the same"), with the real popup before and after the finding.
describe("never scored (review: Tests to add)", () => {
  it("guard: the checklist score and the AI readiness score don't read a Title in Google model put on the page", () => {
    const onpage = page({ title: "| Riverside" });
    const withModel = { ...onpage, titleLink: titleRewriteRisk({ onpage, sameTitle: BOILER }) };
    expect(computeHealthScore(withModel, tech)).toEqual(computeHealthScore(onpage, tech));
    const ai = analyzeAIAccess({ text: "" });
    expect(aiReadinessScore(ai, analyzeEEAT(withModel), analyzeCitability(withModel))).toEqual(aiReadinessScore(ai, analyzeEEAT(onpage), analyzeCitability(onpage)));
    // The finding is there, so the scores above are for a page that has it.
    expect(rewrite(findings({ title: "| Riverside" }, BOILER))).toBeDefined();
  });
});
