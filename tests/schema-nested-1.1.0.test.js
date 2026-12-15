// Offers, aggregate ratings and reviews where real markup puts them: nested in the Product, the LocalBusiness or
// the Recipe they are about. Only a top-level Offer or AggregateRating was checked, so a product whose offer has
// no price was called valid (final check of 15 December 2026, R2-TH-3). Google (checked 15 December 2026):
// - product snippets: "A nested Offer or AggregateOffer to sell the product", which needs "price or
//   priceSpecification.price"; an AggregateOffer needs lowPrice and priceCurrency;
// - review snippets: "if the review is nested into another schema.org type using the review property, omit the
//   itemReviewed property"; an aggregate rating needs ratingValue and "At least one of ratingCount or reviewCount";
// - software apps: offers.price is required; events: offers and offers.price are only recommended.
import { describe, it, expect } from "vitest";
import { validateSchema } from "../lib/schema-validator.js";
import { collectFindings } from "../lib/findings.js";
import { computeHealthScore } from "../lib/popup-compute.js";

const ctx = "https://schema.org";
const issues = (raw) => validateSchema([{ raw: { "@context": ctx, ...raw } }])[0].issues;
const at = (level) => (raw) => issues(raw).filter((i) => i.level === level).map((i) => i.msg);
const errors = at("error");
const warns = at("warn");
const infos = at("info");
const product = (more) => ({ "@type": "Product", name: "Fiets", image: "https://www.fietsen.example/fiets.jpg", description: "Een fiets.", brand: { "@type": "Brand", name: "Gazelle" }, ...more });
const offer = (more) => ({ "@type": "Offer", price: "499.00", priceCurrency: "EUR", availability: "https://schema.org/InStock", ...more });
const rating = { "@type": "AggregateRating", ratingValue: 4.5, reviewCount: 12 };
const review = { "@type": "Review", author: { "@type": "Person", name: "An" }, reviewRating: { "@type": "Rating", ratingValue: 5 } };

describe("offers nested in a Product", () => {
  it("an offer without a price is an error", () => {
    expect(errors(product({ offers: { "@type": "Offer", priceCurrency: "EUR" } }))).toEqual(['Product › offers › Offer: missing required "price" or "priceSpecification.price"']);
  });

  it("a price in priceSpecification counts, as at the top level", () => {
    expect(errors(product({ offers: { "@type": "Offer", priceSpecification: { "@type": "UnitPriceSpecification", price: 499, priceCurrency: "EUR" } } }))).toEqual([]);
  });

  it("an offer with a price but no currency gets the currency warning", () => {
    expect(warns(product({ offers: offer({ priceCurrency: undefined }) }))).toEqual([
      'Product › offers › Offer: missing "priceCurrency" or "priceSpecification.priceCurrency". Google recommends it for product snippets and requires it for merchant listings.'
    ]);
  });

  it("an offer without a type is read as an Offer", () => {
    expect(errors(product({ offers: { priceCurrency: "EUR" } }))).toEqual(['Product › offers › Offer: missing required "price" or "priceSpecification.price"']);
  });

  it("an AggregateOffer needs lowPrice and priceCurrency", () => {
    expect(errors(product({ offers: { "@type": "AggregateOffer", offerCount: 3 } }))).toEqual([
      'Product › offers › AggregateOffer: missing required "lowPrice"', 'Product › offers › AggregateOffer: missing required "priceCurrency"'
    ]);
    expect(errors(product({ offers: { "@type": "AggregateOffer", lowPrice: 399, highPrice: 599, priceCurrency: "EUR" } }))).toEqual([]);
  });

  it("many variant offers without a price give the message once", () => {
    expect(errors(product({ offers: [offer(), { "@type": "Offer" }, { "@type": "Offer" }, { "@type": "Offer" }] })))
      .toEqual(['Product › offers › Offer: missing required "price" or "priceSpecification.price"']);
  });

  it("a complete offer gives nothing, and a reference to an Offer elsewhere is checked there", () => {
    expect(issues(product({ offers: offer(), aggregateRating: rating, review }))).toEqual([]);
    expect(issues(product({ offers: { "@id": "https://www.fietsen.example/#offer" }, aggregateRating: rating, review }))).toEqual([]);
  });

  it("an empty offer no longer silences the Product's own requirement", () => {
    expect(errors(product({ offers: {} }))).toEqual(['Product › offers › Offer: missing required "price" or "priceSpecification.price"']);
  });

  it("a Product that is the page's mainEntity is checked the same way", () => {
    expect(errors({ "@type": "ItemPage", mainEntity: product({ offers: { "@type": "Offer" } }) }))
      .toEqual(['mainEntity › Product › offers › Offer: missing required "price" or "priceSpecification.price"']);
  });

  it("a Product's types (a Car, a ProductGroup) have their offers checked too", () => {
    expect(errors({ "@type": "Car", name: "Auto", offers: { "@type": "Offer" } })).toEqual(['Car › offers › Offer: missing required "price" or "priceSpecification.price"']);
  });
});

describe("offers elsewhere", () => {
  it("a software app's offer needs a price, without the product-snippet notes", () => {
    expect(issues({ "@type": "SoftwareApplication", name: "App", applicationCategory: "BusinessApplication", operatingSystem: "Android", offers: { "@type": "Offer" }, aggregateRating: rating }))
      .toEqual([{ level: "error", msg: 'SoftwareApplication › offers › Offer: missing required "price" or "priceSpecification.price"' }]);
    expect(errors({ "@type": "MobileApplication", name: "App", offers: { "@type": "Offer", price: 0 } })).toEqual([]);
  });

  it("an event's ticket offer without a price is fine: Google only recommends it", () => {
    expect(errors({ "@type": "Event", name: "Concert", startDate: "2027-01-10", location: { "@type": "Place", name: "Zaal" }, offers: { "@type": "Offer", url: "https://tickets.example/" } })).toEqual([]);
    expect(warns({ "@type": "Event", name: "Concert", startDate: "2027-01-10", location: { "@type": "Place", name: "Zaal" }, offers: { "@type": "Offer" } })).toEqual([]);
  });
});

describe("aggregate ratings and reviews nested in the item they are about", () => {
  it("an aggregate rating without a count is an error in a Product, a LocalBusiness and a Recipe", () => {
    const noCount = { "@type": "AggregateRating", ratingValue: 4.5 };
    expect(errors(product({ aggregateRating: noCount }))).toEqual(['Product › aggregateRating › AggregateRating: missing required "ratingCount" or "reviewCount"']);
    expect(errors({ "@type": "LocalBusiness", name: "Zaak", address: "Veldstraat 1", aggregateRating: noCount }))
      .toEqual(['LocalBusiness › aggregateRating › AggregateRating: missing required "ratingCount" or "reviewCount"']);
    expect(errors({ "@type": "Recipe", name: "Soep", image: "https://www.koken.example/soep.jpg", aggregateRating: { ratingValue: 4.5 } }))
      .toEqual(['Recipe › aggregateRating › AggregateRating: missing required "ratingCount" or "reviewCount"']);
  });

  it("a nested review needs an author and a rating, not itemReviewed", () => {
    expect(errors(product({ review }))).toEqual([]);
    expect(errors(product({ review: { "@type": "Review", reviewBody: "Goed." } }))).toEqual([
      'Product › review › Review: missing required "reviewRating"', 'Product › review › Review: missing required "author"'
    ]);
    // At the top level a review still names what it is about.
    expect(errors({ "@type": "Review", author: { "@type": "Person", name: "An" }, reviewRating: { "@type": "Rating", ratingValue: 5 } }))
      .toEqual(['Review: missing required "itemReviewed"']);
  });

  it("a nested review of another kind keeps today's result", () => {
    expect(errors(product({ review: { "@type": "CriticReview" } }))).toEqual([]);
  });

  it("recommended properties of a nested offer are information", () => {
    expect(infos(product({ offers: offer({ availability: undefined }), aggregateRating: rating, review }))).toEqual(['Product › offers › Offer: missing recommended "availability"']);
  });
});

describe("end to end", () => {
  const page = { url: "https://www.fietsen.example/fiets/", title: "Fiets kopen in Gent bij Fietsen Peeters", description: "d".repeat(120),
    canonical: "https://www.fietsen.example/fiets/", headings: [{ level: 1, text: "Fiets" }], images: [], links: { details: [] }, og: {} };
  const tech = { status: 200, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true } } };

  it("a product whose offer has no price is a required-property finding and lowers the Schema markup score", () => {
    const schema = [{ type: "WebPage", raw: { "@context": ctx, "@type": "WebPage" } }, { type: "Product", raw: { "@context": ctx, ...product({ offers: { "@type": "Offer", priceCurrency: "EUR" } }) } }];
    expect(collectFindings({ onpage: { ...page, schema }, tech }).find((f) => f.id === "schema-required")?.examples)
      .toEqual(['Product › offers › Offer: missing required "price" or "priceSpecification.price"']);
    expect(computeHealthScore({ ...page, schema }, tech).checks.find((c) => c.label === "Schema markup").score).toBe(0.5);
  });
});
