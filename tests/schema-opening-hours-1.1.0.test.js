// Real-browser round of 16 December 2026, F1 (P2): a HairSalon whose markup gives its hours as
// openingHoursSpecification was told 'missing recommended "openingHours"'. Google's LocalBusiness documentation
// recommends openingHoursSpecification, "Array or single object (both supported) of OpeningHoursSpecification",
// and doesn't name openingHours; schema.org defines openingHours on LocalBusiness too. Either one meets the
// recommendation, and the note for neither names Google's first. The "Worth adding" ideas name it too.
import { describe, it, expect } from "vitest";
import { validateSchema, suggestMissingSchemas, flattenJsonLd } from "../lib/schema-validator.js";

const ctx = "https://schema.org";
const HOME = "https://www.kapsalon-anna.example/";
const weekdays = { "@type": "OpeningHoursSpecification", dayOfWeek: ["Tuesday", "Wednesday", "Thursday", "Friday"], opens: "09:00", closes: "18:00" };
const saturday = { "@type": "OpeningHoursSpecification", dayOfWeek: "Saturday", opens: "09:00", closes: "16:00" };
// As the HairSalon of the round: hours, geo, telephone, url and logo, but no priceRange.
const node = (type, more = {}) => ({ "@type": type, "@id": `${HOME}#salon`, name: "Kapsalon Anna", url: HOME,
  telephone: "+32 9 123 45 67", logo: `${HOME}logo.png`, geo: { "@type": "GeoCoordinates", latitude: 51.05, longitude: 3.72 },
  address: { "@type": "PostalAddress", streetAddress: "Veldstraat 1", addressLocality: "Gent", addressCountry: "BE" }, ...more });
/** A block of its own, with its @context. */
const business = (type, more = {}) => ({ "@context": ctx, ...node(type, more) });
const restaurant = (more = {}) => business("Restaurant", { servesCuisine: "Belgian", priceRange: "€€", ...more });

/** One JSON-LD block as content.js passes it on: an @graph's nodes each as an item. */
const items = (block) => flattenJsonLd(block).map((raw) => ({ type: [].concat(raw["@type"] ?? "")[0], raw }));
/** The recommended-property notes of every node in one block. */
const infos = (block) => validateSchema(items(block)).flatMap((v) => v.issues.filter((i) => i.level === "info").map((i) => i.msg));
const hoursNotes = (block) => infos(block).filter((m) => m.includes("openingHours"));
const NOTE = (type) => `${type}: missing recommended "openingHoursSpecification" or "openingHours"`;

describe("F1: openingHoursSpecification meets the opening-hours recommendation", () => {
  it("a HairSalon with only openingHoursSpecification, as one object, gets no opening-hours note", () => {
    expect(infos(business("HairSalon", { openingHoursSpecification: weekdays }))).toEqual(['HairSalon: missing recommended "priceRange"']);
  });

  it("nor as an array, nor for a LocalBusiness or another subtype", () => {
    for (const type of ["HairSalon", "LocalBusiness", "Dentist", "Plumber", "https://schema.org/BeautySalon"]) {
      expect(hoursNotes(business(type, { openingHoursSpecification: [weekdays, saturday] })), type).toEqual([]);
    }
  });

  it("nor as an @id reference to a node in the @graph", () => {
    const block = { "@context": ctx, "@graph": [
      { "@type": "WebPage", "@id": `${HOME}#webpage`, url: HOME, about: { "@id": `${HOME}#salon` } },
      node("HairSalon", { openingHoursSpecification: [{ "@id": `${HOME}#weekdays` }, { "@id": `${HOME}#saturday` }] }),
      { "@id": `${HOME}#weekdays`, ...weekdays },
      { "@id": `${HOME}#saturday`, ...saturday }
    ] };
    expect(hoursNotes(block)).toEqual([]);
    expect(infos(block)).toEqual(['HairSalon: missing recommended "priceRange"']);
    // A single reference, not in a list.
    const one = { "@context": ctx, "@graph": [node("HairSalon", { openingHoursSpecification: { "@id": `${HOME}#weekdays` } }), { "@id": `${HOME}#weekdays`, ...weekdays }] };
    expect(hoursNotes(one)).toEqual([]);
  });

  it("a Restaurant with only openingHoursSpecification gets no note at all", () => {
    expect(infos(restaurant({ openingHoursSpecification: weekdays }))).toEqual([]);
    expect(infos(restaurant({ openingHoursSpecification: [weekdays, saturday] }))).toEqual([]);
  });

  it("openingHours alone still meets it, as schema.org defines it on LocalBusiness", () => {
    expect(hoursNotes(business("HairSalon", { openingHours: "Tu-Fr 09:00-18:00" }))).toEqual([]);
    expect(hoursNotes(restaurant({ openingHours: ["Tu-Fr 09:00-18:00", "Sa 09:00-16:00"] }))).toEqual([]);
  });

  it("with neither, the note names openingHoursSpecification first, once per node", () => {
    expect(hoursNotes(business("HairSalon"))).toEqual([NOTE("HairSalon")]);
    expect(hoursNotes(business("LocalBusiness"))).toEqual([NOTE("LocalBusiness")]);
    expect(infos(restaurant())).toEqual([NOTE("Restaurant")]);
    // An empty list gives no hours.
    expect(hoursNotes(business("HairSalon", { openingHoursSpecification: [] }))).toEqual([NOTE("HairSalon")]);
    expect(hoursNotes(restaurant({ openingHoursSpecification: [], openingHours: "" }))).toEqual([NOTE("Restaurant")]);
    // A Restaurant that is also a Dentist brings both rules: the note is still said once.
    expect(hoursNotes(business(["Restaurant", "Dentist"]))).toEqual([NOTE("Restaurant")]);
  });
});

describe("F1: the Worth adding ideas name openingHoursSpecification", () => {
  const page = (schema, signals) => ({ url: `${HOME}contact/`, schema, schemaSignals: { isHomepage: false, ...signals } });
  const hoursIdea = (onpage) => suggestMissingSchemas(onpage).filter((s) => s.type.startsWith("LocalBusiness."));
  const shown = { hasOpeningHours: true };

  it("hours in the text and none in the business's markup: the idea and its reason name openingHoursSpecification", () => {
    const [idea] = hoursIdea(page(items(business("HairSalon")), shown));
    expect(idea.type).toBe("LocalBusiness.openingHoursSpecification");
    expect(idea.reason).toContain("openingHoursSpecification");
    expect(idea.reason).not.toMatch(/missing openingHours\b/);
  });

  it("no idea when the business gives its hours, at the top, in an @graph or nested as the page's mainEntity", () => {
    expect(hoursIdea(page(items(business("HairSalon", { openingHoursSpecification: weekdays })), shown))).toEqual([]);
    expect(hoursIdea(page(items(business("HairSalon", { openingHours: "Tu-Fr 09:00-18:00" })), shown))).toEqual([]);
    const graph = { "@context": ctx, "@graph": [node("HairSalon", { openingHoursSpecification: { "@id": `${HOME}#weekdays` } }), { "@id": `${HOME}#weekdays`, ...weekdays }] };
    expect(hoursIdea(page(items(graph), shown))).toEqual([]);
    const nested = { "@context": ctx, "@type": "WebPage", mainEntity: node("HairSalon", { openingHoursSpecification: [weekdays, saturday] }) };
    expect(hoursIdea(page(items(nested), shown))).toEqual([]);
  });

  it("hours of another party's place don't stand for the business's own: an event's venue, a reviewed restaurant", () => {
    // Review of the merged fix (16 December 2026): the walk counted hours on any node, so a venue's or a reviewed
    // restaurant's hours hid the idea for the page's own business, which main showed.
    const salon = node("HairSalon");
    const venue = { "@type": "Event", name: "Open day", startDate: "2027-01-09", location: { "@type": "Place", name: "Town hall", openingHoursSpecification: weekdays } };
    const review = { "@type": "Review", itemReviewed: { "@type": "Restaurant", name: "Chez Marie", openingHours: "Mo-Su 12:00-22:00" }, reviewRating: { "@type": "Rating", ratingValue: 4 } };
    for (const other of [venue, review]) {
      const graph = { "@context": ctx, "@graph": [salon, other] };
      expect(hoursIdea(page(items(graph), shown)).map((s) => s.type)).toEqual(["LocalBusiness.openingHoursSpecification"]);
    }
  });

  it("in microdata or RDFa, an OpeningHoursSpecification item anywhere counts (Needle reads only which types are there)", () => {
    const md = { url: `${HOME}contact/`, schema: [], microdataTypes: ["HairSalon", "PostalAddress", "OpeningHoursSpecification"], schemaSignals: { isHomepage: false, hasOpeningHours: true } };
    expect(hoursIdea(md)).toEqual([]);
    expect(hoursIdea({ ...md, microdataTypes: ["HairSalon", "PostalAddress"] }).map((s) => s.type)).toEqual(["LocalBusiness.openingHoursSpecification"]);
  });

  it("a business that is only another party's gets no idea: a restaurant the page reviews, a ticket page's venue", () => {
    // Review of d764da1: the idea asked whether a LocalBusiness was there on every node, but read the hours only on
    // the site's own, so a review page whose restaurant gives its hours was told to add them.
    const review = { "@context": ctx, "@type": "Review", itemReviewed: { "@type": "Restaurant", name: "Chez Marie", url: "https://chez-marie.example/", openingHours: "Mo-Su 12:00-22:00" }, reviewRating: { "@type": "Rating", ratingValue: 4 } };
    const ticket = { "@context": ctx, "@type": "Event", name: "Night", startDate: "2027-01-09", location: { "@type": "NightClub", name: "Club", url: "https://club.example/", openingHours: "Fr-Sa 22:00-05:00" } };
    for (const block of [review, ticket]) expect(hoursIdea(page(items(block), shown))).toEqual([]);
  });

  it("the site's own venue in a list of locations is read item by item: its hours count", () => {
    const own = { "@type": "NightClub", name: "Club", url: HOME, openingHours: "Fr-Sa 22:00-05:00" };
    const ev = (location) => ({ "@context": ctx, "@type": "Event", name: "Night", startDate: "2027-01-09", location });
    expect(hoursIdea(page(items(ev(own)), shown))).toEqual([]);
    expect(hoursIdea(page(items(ev([own])), shown))).toEqual([]);
  });

  it("an empty list of hours is no hours", () => {
    expect(hoursIdea(page(items(restaurant({ openingHoursSpecification: [] })), shown)).map((s) => s.type)).toEqual(["LocalBusiness.openingHoursSpecification"]);
  });

  it("the LocalBusiness idea lists openingHoursSpecification among what to add", () => {
    const website = { "@context": ctx, "@type": "WebSite", name: "Kapsalon Anna", url: HOME };
    const idea = suggestMissingSchemas(page(items(website), { hasAddress: true, hasPhone: true })).find((s) => s.type === "LocalBusiness");
    expect(idea.reason).toContain("openingHoursSpecification");
    expect(idea.reason).not.toMatch(/openingHours\b/);
  });
});
