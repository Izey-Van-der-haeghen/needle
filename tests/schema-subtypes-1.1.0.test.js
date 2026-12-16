// schema.org subtypes, as Google asks sites to use them: "Use the most specific LocalBusiness sub-type possible"
// (local-business documentation), "the most specific schema.org subtype of Organization" (organization), event
// types on schema.org (event) and MobileApplication (software app). Final check of 15 December 2026:
// - R1-SC-1: a HairSalon, AccountingService or MedicalClinic didn't count as an organisation, so its home page got
//   a ready Organization starter, a LocalBusiness suggestion, "no Organization schema" and "no contact";
// - R2-TH-1: rules were looked up by the exact type, so a Dentist, Plumber, ClothingStore, MusicEvent or
//   MobileApplication with a gap was called valid, while the same gap typed LocalBusiness was an error.
// The type tree is schema.org's own (lib/schema-types.js, tests/schema-types-1.1.0.test.js).
import { describe, it, expect } from "vitest";
import { validateSchema, suggestMissingSchemas, isOrgType } from "../lib/schema-validator.js";
import { buildStarters } from "../lib/schema-starter.js";
import { analyzeEEAT } from "../lib/geo.js";
import { collectFindings } from "../lib/findings.js";
import { computeHealthScore } from "../lib/popup-compute.js";

const ctx = "https://schema.org";
const issues = (raw) => validateSchema([{ raw: { "@context": ctx, ...raw } }])[0].issues;
const at = (level) => (raw) => issues(raw).filter((i) => i.level === level).map((i) => i.msg);
const errors = at("error");
const notes = at("note");
const infos = at("info");

const HOME = "https://www.kapsalon-anna.example/";
const business = (type, more = {}) => ({ "@context": ctx, "@type": type, name: "Kapsalon Anna", url: HOME, telephone: "+32 9 123 45 67",
  logo: `${HOME}logo.png`, sameAs: ["https://www.facebook.com/kapsalonanna"],
  address: { "@type": "PostalAddress", streetAddress: "Veldstraat 1", addressLocality: "Gent", addressCountry: "BE" }, ...more });
const homePage = (schema, more = {}) => ({
  url: HOME, title: "Kapsalon Anna | Kapper in Gent", og: { siteName: "Kapsalon Anna" }, headings: [{ level: 1, text: "Kapsalon Anna", hidden: false }],
  schema: [...schema, { type: "WebSite", raw: { "@context": ctx, "@type": "WebSite", name: "Kapsalon Anna", url: HOME } }],
  schemaSignals: { isHomepage: true, hasAddress: true, hasPhone: true }, links: { details: [] }, ...more
});
const typesOf = (onpage) => suggestMissingSchemas(onpage).map((s) => s.type);

// The types the list in lib/schema-validator.js named before 1.1.0's final check: each is still an organisation.
const LISTED_BEFORE = ["Organization", "Corporation", "OnlineBusiness", "OnlineStore", "NGO", "EducationalOrganization",
  "LocalBusiness", "HomeAndConstructionBusiness", "RoofingContractor", "Electrician", "Plumber", "HVACBusiness", "GeneralContractor",
  "HousePainter", "Locksmith", "MovingCompany", "ProfessionalService", "FinancialService", "LegalService", "Attorney", "Dentist", "Physician",
  "MedicalBusiness", "Store", "BikeStore", "BookStore", "ClothingStore", "ElectronicsStore", "FurnitureStore", "GroceryStore", "HardwareStore",
  "HomeGoodsStore", "PetStore", "SportingGoodsStore", "AutoDealer", "AutoRepair", "Restaurant", "FoodEstablishment", "CafeOrCoffeeShop",
  "Bakery", "BarOrPub", "Hotel", "LodgingBusiness", "RealEstateAgent", "TravelAgency", "SportsActivityLocation",
  "HealthAndBeautyBusiness", "EntertainmentBusiness", "NewsMediaOrganization", "SportsOrganization"];

describe("R1-SC-1: every schema.org type under Organization is an organisation", () => {
  it("salons, services, clinics, shops, schools and public bodies count, as a name or an address", () => {
    for (const t of ["HairSalon", "BeautySalon", "DaySpa", "HealthClub", "NailSalon", "AccountingService", "InsuranceAgency", "Notary",
      "MedicalClinic", "Optician", "Pharmacy", "VeterinaryCare", "Hospital", "Florist", "ShoeStore", "AutoBodyShop", "ExerciseGym",
      "FastFoodRestaurant", "BedAndBreakfast", "GovernmentOrganization", "MedicalOrganization", "School", "CollegeOrUniversity",
      "BankOrCreditUnion", "MusicGroup", "SportsTeam", "Airline", "OnlineMarketplace", "https://schema.org/HairSalon", "schema:Notary",
      // schema.org types these as a MedicalSpecialty too, but puts them under MedicalBusiness (review of 15 December 2026).
      "Physiotherapy", "Dermatology", "Pediatric", "PrimaryCare", "Optometric", "Psychiatric", ...LISTED_BEFORE]) {
      expect(isOrgType(t), t).toBe(true);
    }
  });

  it("places, people and works don't", () => {
    for (const t of ["Museum", "Park", "Place", "CivicStructure", "TouristAttraction", "Person", "WebSite", "WebPage", "Product", "Event", "Thing", "", "Organisation"]) {
      expect(isOrgType(t), t).toBe(false);
    }
  });

  for (const type of ["HairSalon", "AccountingService", "MedicalClinic", "Physiotherapy", "https://schema.org/AccountingService"]) {
    it(`a home page typed ${type} gets no Organization starter and no LocalBusiness suggestion`, () => {
      const onpage = homePage([{ type, raw: business(type) }]);
      const suggested = suggestMissingSchemas(onpage);
      expect(suggested.map((s) => s.type)).toEqual([]);
      expect(suggested.flatMap((s) => buildStarters(s, onpage)).map((s) => s.type)).not.toContain("Organization");
      expect(collectFindings({ onpage }).find((f) => f.id === "schema-suggest")).toBeUndefined();
    });
  }

  it("the trust signals find the organisation and its contact details in a HairSalon block", () => {
    const org = analyzeEEAT(homePage([{ type: "HairSalon", raw: business("HairSalon") }])).find((r) => r.label === "Organization entity");
    expect(org.ok).toBe(true);
    expect(org.value).toBe("logo · 1 sameAs link");
    const contact = analyzeEEAT({ ...homePage([{ type: "HairSalon", raw: { "@context": ctx, "@type": "HairSalon", name: "Kapsalon Anna", telephone: "+32 9 123 45 67", email: "info@kapsalon-anna.example" } }]),
      links: { details: [{ href: `${HOME}diensten/`, text: "Diensten", internal: true }, { href: `${HOME}over-ons/`, text: "Over ons", internal: true }] } })
      .find((r) => r.label === "About & contact");
    expect(contact.value).toMatch(/contact details in schema/);
  });

  it("microdata typed HairSalon gets neither suggestion", () => {
    expect(typesOf({ ...homePage([]), schema: [], microdataTypes: ["HairSalon", "PostalAddress"] })).toEqual(["WebSite"]);
  });

  it("a HairSalon without opening hours in its markup gets the opening-hours note, as a LocalBusiness does", () => {
    const signals = { isHomepage: false, hasOpeningHours: true };
    expect(typesOf({ url: `${HOME}contact/`, schema: [{ type: "HairSalon", raw: business("HairSalon") }], schemaSignals: signals })).toEqual(["LocalBusiness.openingHoursSpecification"]);
    expect(typesOf({ url: `${HOME}contact/`, schema: [{ type: "LocalBusiness", raw: business("LocalBusiness") }], schemaSignals: signals })).toEqual(["LocalBusiness.openingHoursSpecification"]);
  });

  it("a page with a UserReview gets no AggregateRating suggestion, as a page with a Review doesn't", () => {
    const review = (type) => ({ type, raw: { "@context": ctx, "@type": type, author: { "@type": "Person", name: "An" }, reviewRating: { "@type": "Rating", ratingValue: 5 } } });
    for (const type of ["Review", "UserReview", "CriticReview"]) {
      expect(typesOf({ url: `${HOME}reviews/`, schema: [review(type)], schemaSignals: { hasRating: true } }), type).toEqual([]);
    }
  });
});

describe("R2-TH-1: a subtype without rules of its own is checked by the nearest type above it that has them", () => {
  const noAddress = (type) => ({ "@type": type, name: "Zaak", telephone: "+32 9 123 45 67" });

  it("LocalBusiness's types need a name and an address, each once, named by the node's own type", () => {
    for (const type of ["Dentist", "Plumber", "Electrician", "Attorney", "MedicalClinic", "DaySpa", "HealthClub", "FastFoodRestaurant", "Motel",
      "BedAndBreakfast", "RealEstateAgent", "AutoRepair", "HairSalon", "Hospital", "Physiotherapy", "Dermatology"]) {
      expect(errors(noAddress(type)), type).toEqual([`${type}: missing required "address"`]);
      expect(errors({ "@type": type }), type).toEqual([`${type}: missing required "name"`, `${type}: missing required "address"`]);
    }
  });

  it("a Store's types are checked as a Store, not also as a LocalBusiness", () => {
    expect(errors(noAddress("ClothingStore"))).toEqual(['ClothingStore: missing required "address"']);
    expect(infos(noAddress("ClothingStore"))).toEqual(infos(noAddress("Store")).map((m) => m.replace(/^Store/, "ClothingStore")));
  });

  it("Google's own example of several types gives one address error", () => {
    expect(errors(noAddress(["Electrician", "Plumber", "Locksmith"]))).toEqual(['Electrician: missing required "address"']);
  });

  it("a type of the node with rules of its own keeps them and their name; the subtype adds only what they lack", () => {
    // As before: LocalBusiness's rules, named LocalBusiness.
    expect(errors(noAddress(["LocalBusiness", "Dentist"]))).toEqual(['LocalBusiness: missing required "address"']);
    expect(errors(noAddress(["Dentist", "LocalBusiness"]))).toEqual(['LocalBusiness: missing required "address"']);
    // Yoast's local shape: Place asks for the name, the Dentist for the address; the name is asked once.
    expect(errors({ "@type": ["Organization", "Place", "Dentist"] })).toEqual(['Place: missing required "name"', 'Dentist: missing required "address"']);
    expect(errors({ ...noAddress(["Organization", "Place", "Dentist"]) })).toEqual(['Dentist: missing required "address"']);
  });

  it("an Organization's types get Organization's recommendations, and no requirement", () => {
    for (const type of ["Corporation", "NGO", "NewsMediaOrganization", "OnlineStore", "GovernmentOrganization"]) {
      expect(errors({ "@type": type }), type).toEqual([]);
      expect(infos({ "@type": type }), type).toEqual(infos({ "@type": "Organization" }).map((m) => m.replace(/^Organization/, type)));
    }
    // An online shop is no local business: no address needed.
    expect(errors({ "@type": "OnlineStore", name: "Shop" })).toEqual([]);
  });

  it("an Event's types need a start date and a location", () => {
    for (const type of ["MusicEvent", "Festival", "SportsEvent", "BusinessEvent", "TheaterEvent"]) {
      expect(errors({ "@type": type, name: "Feest" }), type).toEqual([`${type}: missing required "startDate"`, `${type}: missing required "location"`]);
    }
  });

  it("a MobileApplication is checked as a SoftwareApplication; a VideoGame only with another app type", () => {
    expect(errors({ "@type": "MobileApplication", name: "App" })).toEqual(['MobileApplication: missing required "offers"']);
    expect(notes({ "@type": "MobileApplication", name: "App" })).toHaveLength(1);
    expect(errors({ "@type": ["VideoGame", "MobileApplication"], name: "Game" })).toEqual(['MobileApplication: missing required "offers"']);
    expect(issues({ "@type": "VideoGame", name: "Game" })).toEqual([]);
  });

  it("types whose rules Google doesn't apply below them keep today's result", () => {
    // Review's rules don't pass to a ClaimReview, Recipe keeps its own, a ProductGroup isn't asked for offers,
    // and a broadcast or a series is no event to attend.
    expect(issues({ "@type": "ClaimReview" })).toEqual([]);
    expect(errors({ "@type": "ProductGroup", name: "Shirts" })).toEqual([]);
    for (const type of ["BroadcastEvent", "EventSeries", "CourseInstance", "OperatingSystem"]) expect(issues({ "@type": type }), type).toEqual([]);
    expect(errors({ "@type": "Recipe", name: "Soep" })).toEqual(['Recipe: missing required "image"']);
  });

  it("end to end: a Dentist without an address is a required-property finding and lowers the score, like a LocalBusiness", () => {
    const page = { url: "https://www.tandarts.example/", title: "Tandarts Peeters in Gent", description: "d".repeat(120), canonical: "https://www.tandarts.example/",
      headings: [{ level: 1, text: "Tandarts" }], images: [], links: { details: [] }, og: {} };
    const tech = { status: 200, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true } } };
    for (const type of ["LocalBusiness", "Dentist", "Plumber"]) {
      const schema = [{ type: "WebPage", raw: { "@context": ctx, "@type": "WebPage" } }, { type, raw: { "@context": ctx, ...noAddress(type) } }];
      const finding = collectFindings({ onpage: { ...page, schema }, tech }).find((f) => f.id === "schema-required");
      expect(finding?.examples, type).toEqual([`${type}: missing required "address"`]);
      expect(computeHealthScore({ ...page, schema }, tech).checks.find((c) => c.label === "Schema markup").score, type).toBe(0.5);
    }
  });
});

describe("a type named like a built-in property", () => {
  // Rules were read as REQUIRED_BY_TYPE[type], so "@type": "constructor" read Object's constructor and threw,
  // and On-page and Fix this first stopped as with R1-SC-2. Rules are now read only for types that have them.
  it("gets no rules and doesn't stop the check", () => {
    for (const type of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
      expect(() => issues({ "@type": type }), type).not.toThrow();
      expect(issues({ "@type": type }), type).toEqual([]);
      expect(isOrgType(type), type).toBe(false);
    }
  });
});
