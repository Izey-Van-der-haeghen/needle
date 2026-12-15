// Reviews and ratings a business shows of itself. Google's review snippets (checked 15 December 2026): "If the
// entity that's being reviewed controls the reviews about itself, their pages that use LocalBusiness or any other
// type of Organization structured data are ineligible for star review feature", and Local business and Organization
// get review snippets "only for sites that capture reviews about other" businesses or organizations. So a review or
// rating nested in an organisation that lacks a property Google needs costs no rich result on the business's own
// site: a note naming that rule, not a required-property finding that pushes the owner to add stars (review of the
// nested-item checks, 15 December 2026).
import { describe, it, expect } from "vitest";
import { validateSchema } from "../lib/schema-validator.js";
import { collectFindings } from "../lib/findings.js";
import { computeHealthScore } from "../lib/popup-compute.js";

const ctx = "https://schema.org";
const H = "https://www.dakwerken.example/";
const issues = (raw) => validateSchema([{ raw: { "@context": ctx, ...raw } }])[0].issues;
const at = (level) => (raw) => issues(raw).filter((i) => i.level === level).map((i) => i.msg);
const errors = at("error");
const notes = at("note");
const RULE = "Google shows no review stars for a business's reviews of itself, only on sites that review other businesses (its rule on self-serving reviews). Never add made-up ratings.";

const roofer = {
  "@type": "RoofingContractor", name: "Dakwerken Peeters", url: H, telephone: "+32 9 123 45 67",
  address: { "@type": "PostalAddress", streetAddress: "Veldstraat 1", addressLocality: "Gent", addressCountry: "BE" },
  review: [
    { "@type": "Review", author: { "@type": "Person", name: "An" }, reviewBody: "Snel en proper gewerkt." },
    { "@type": "Review", author: { "@type": "Person", name: "Bart" }, reviewBody: "Aanrader." }
  ]
};
const widgetRating = { "@type": "Organization", name: "Shop", url: H, logo: `${H}logo.png`, sameAs: ["https://www.facebook.example/shop"],
  aggregateRating: { "@type": "AggregateRating", ratingValue: "4.8", bestRating: "5" } };

describe("a review or rating nested in a business or another organisation", () => {
  it("testimonials without stars on a business's own markup are a note, not an error", () => {
    expect(errors(roofer)).toEqual([]);
    expect(notes(roofer)).toEqual([`RoofingContractor › review › Review: missing "reviewRating". ${RULE}`]);
  });

  it("a widget's rating without a count in an Organization is a note, not an error", () => {
    expect(errors(widgetRating)).toEqual([]);
    expect(notes(widgetRating)).toEqual([`Organization › aggregateRating › AggregateRating: missing "ratingCount" or "reviewCount". ${RULE}`]);
  });

  it("the same holds for a LocalBusiness that is the page's mainEntity", () => {
    const page = { "@type": "WebPage", mainEntity: { "@type": "LocalBusiness", name: "Zaak", address: "Veldstraat 1", aggregateRating: { "@type": "AggregateRating", ratingValue: 4.5 } } };
    expect(errors(page)).toEqual([]);
    expect(notes(page)).toEqual([`mainEntity › LocalBusiness › aggregateRating › AggregateRating: missing "ratingCount" or "reviewCount". ${RULE}`]);
  });

  it("a complete review in a business gives no error and no note", () => {
    const complete = { ...roofer, review: { "@type": "Review", author: { "@type": "Person", name: "An" }, reviewRating: { "@type": "Rating", ratingValue: 5 } } };
    expect(errors(complete)).toEqual([]);
    expect(notes(complete)).toEqual([]);
  });
});

describe("reviews and ratings Google does show stars for", () => {
  it("a Product's review without a rating is still an error", () => {
    expect(errors({ "@type": "Product", name: "Fiets", review: { "@type": "Review", author: { "@type": "Person", name: "An" } } }))
      .toEqual(['Product › review › Review: missing required "reviewRating"']);
  });

  it("a Recipe's and a Course's rating without a count is still an error", () => {
    expect(errors({ "@type": "Recipe", name: "Soep", image: "https://www.koken.example/soep.jpg", aggregateRating: { ratingValue: 4.5 } }))
      .toEqual(['Recipe › aggregateRating › AggregateRating: missing required "ratingCount" or "reviewCount"']);
    expect(errors({ "@type": "Course", name: "SEO", description: "d", aggregateRating: { "@type": "AggregateRating", ratingValue: 4.5 } }))
      .toEqual(['Course › aggregateRating › AggregateRating: missing required "ratingCount" or "reviewCount"']);
  });
});

describe("end to end", () => {
  const page = { url: H, title: "Dakwerken Peeters, dakwerker in Gent", description: "d".repeat(120), canonical: H,
    headings: [{ level: 1, text: "Dakwerken Peeters" }], images: [], links: { details: [] }, og: {}, schemaSignals: {} };
  const tech = { status: 200, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true } } };

  for (const [label, raw] of [["A roofer's testimonials", roofer], ["An Organization's widget rating", widgetRating]]) {
    it(`${label}: no required-property finding, and the Schema markup score stays at 1`, () => {
      const schema = [{ type: "WebSite", raw: { "@context": ctx, "@type": "WebSite", name: "Dakwerken Peeters", url: H } }, { type: raw["@type"], raw: { "@context": ctx, ...raw } }];
      expect(collectFindings({ onpage: { ...page, schema }, tech }).find((f) => f.id === "schema-required")).toBeUndefined();
      expect(computeHealthScore({ ...page, schema }, tech).checks.find((c) => c.label === "Schema markup").score).toBe(1);
    });
  }
});
