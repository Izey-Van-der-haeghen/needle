// Who runs the site, and who the page only names. Since every schema.org type under Organization counts as one
// (lib/schema-types.js, final check of 15 December 2026), a band, a theatre group, a stadium, a cinema or a hospital
// nested in a page's markup could count as the site's organisation. The review of the merged fixes (15 December 2026,
// DIFF-3) found it for an album's artist (byArtist); this file checks each property that names another party.
import { describe, it, expect } from "vitest";
import { suggestMissingSchemas } from "../lib/schema-validator.js";
import { analyzeEEAT } from "../lib/geo.js";

const H = "https://www.site.example/";
const ctx = "https://schema.org";
const page = (blocks, signals = {}) => ({ url: H, title: "Site", og: { siteName: "Site" }, headings: [{ level: 1, text: "Site", hidden: false }],
  schema: blocks.map((raw) => ({ type: [].concat(raw["@type"] ?? "").join(", "), raw })), schemaSignals: { isHomepage: true, ...signals }, links: { details: [] } });
const suggested = (p) => suggestMissingSchemas(p).map((s) => s.type);
const entity = (p) => analyzeEEAT(p).find((r) => r.label === "Organization entity" || r.label === "Person entity");

describe("the site's own publisher", () => {
  const id = `${H}#band`;
  const band = { "@type": "MusicGroup", "@id": id, name: "The Band", url: H, logo: `${H}logo.png`, sameAs: ["https://instagram.example/theband"] };
  const site = { "@type": "WebSite", "@id": `${H}#website`, name: "The Band", url: H, publisher: { "@id": id } };
  const graph = (...nodes) => ({ "@context": ctx, "@graph": nodes });

  it("counts on a band's own site whose concert names the band as performer by @id", () => {
    const gig = { "@type": "MusicEvent", name: "Concert", startDate: "2027-01-10", location: { "@type": "Place", name: "Zaal", address: "Gent" }, performer: { "@id": id } };
    const p = page([graph(band, site, gig)]);
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
    expect(suggested(p)).not.toContain("Organization or Person");
  });

  it("counts on a band's own site whose album names the band as artist by @id", () => {
    const album = { "@type": "MusicAlbum", name: "Album", byArtist: { "@id": id } };
    const p = page([graph(band, site, album)]);
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
    expect(suggested(p)).not.toContain("Organization or Person");
  });

  it("counts on a company site whose author works for it, named by @id", () => {
    const org = { ...band, "@type": "Organization", name: "Company" };
    const post = { "@type": "BlogPosting", headline: "News", author: { "@type": "Person", name: "Jan Peeters", worksFor: { "@id": id } }, publisher: { "@id": id } };
    expect(entity(page([graph(org, site, post)]))).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });

  it("an employer that isn't the publisher still doesn't count", () => {
    const me = { "@type": "Person", "@id": `${H}#me`, name: "Jan Peeters", sameAs: ["https://github.example/jan"], worksFor: { "@id": "https://employer.example/#org" } };
    const employer = { "@type": "Organization", "@id": "https://employer.example/#org", name: "Employer", logo: "https://employer.example/logo.png" };
    const own = { "@type": "WebSite", "@id": `${H}#website`, url: H, publisher: { "@id": `${H}#me` } };
    expect(entity(page([graph(me, employer, own)]))).toMatchObject({ label: "Person entity", ok: true });
  });

  it("nor does the publisher of a book the page reviews", () => {
    const house = { "@type": "Organization", "@id": "https://books.example/#org", name: "Publishing house", logo: "https://books.example/logo.png" };
    const review = { "@type": "Review", reviewBody: "Good", itemReviewed: { "@type": "Book", name: "Book", publisher: { "@id": "https://books.example/#org" } } };
    const web = { "@type": "WebPage", "@id": `${H}review/`, mentions: { "@id": "https://books.example/#org" } };
    expect(entity(page([graph(house, review, web)]))).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });
});

const named = (type, name = type) => ({ "@type": type, name, url: `https://${name.toLowerCase()}.example/`, logo: `https://${name.toLowerCase()}.example/logo.png`, sameAs: [`https://x.example/${name}`] });
const at = (type) => ({ ...named(type), address: "Veldstraat 1, Gent" });
const event = (type, more) => ({ "@context": ctx, "@type": type, name: "Event", startDate: "2027-01-10", location: { "@type": "Place", name: "Hall", address: "Gent" }, ...more });

describe("another party named on the page isn't the site's organisation", () => {
  it.each([
    ["an album's artist (byArtist)", { "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: named("MusicGroup", "Band") }],
    ["a recording's artist (byArtist)", { "@context": ctx, "@type": "MusicRecording", name: "Song", byArtist: named("MusicGroup", "Band") }],
    ["a play's cast (actor)", event("TheaterEvent", { actor: named("TheaterGroup", "Troupe") })],
    ["a film's music (musicBy)", { "@context": ctx, "@type": "Movie", name: "Film", musicBy: named("MusicGroup", "Band") }],
    ["an event's attendees (attendee)", event("BusinessEvent", { attendee: named("Corporation", "Visitor") })],
    ["an event's performers, by the older name (performers)", event("MusicEvent", { performers: named("MusicGroup", "Band") })],
    ["a product certificate's issuer (issuedBy)", { "@context": ctx, "@type": "Product", name: "Fridge",
      hasCertification: { "@type": "Certification", name: "Energy label", issuedBy: named("GovernmentOrganization", "Agency") } }],
    ["an event's sponsor (sponsor)", event("SportsEvent", { sponsor: named("Corporation", "Bank") })],
    ["a report's funder (funder)", { "@context": ctx, "@type": "Report", name: "Report", funder: named("GovernmentOrganization", "Ministry") }],
    ["a product's brand (brand)", { "@context": ctx, "@type": "Product", name: "Shoe", brand: named("Organization", "Brand") }],
    ["a product's maker (manufacturer)", { "@context": ctx, "@type": "Product", name: "Shoe", manufacturer: named("Corporation", "Maker") }]
  ])("%s", (_, block) => {
    const p = page([block, { "@context": ctx, "@type": "WebSite", name: "Site", url: H }], { hasAddress: true, hasPhone: true });
    expect(suggested(p)).toEqual(expect.arrayContaining(["Organization or Person", "LocalBusiness"]));
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  // A business named there is in the page's markup already, so LocalBusiness isn't suggested (review round 2, issue 2).
  it.each([
    ["a match's stadium (location)", event("SportsEvent", { location: at("StadiumOrArena") })],
    ["a screening's cinema (location)", event("ScreeningEvent", { location: at("MovieTheater") })],
    ["a reviewed restaurant (itemReviewed)", { "@context": ctx, "@type": "Review", reviewBody: "Good", itemReviewed: at("Restaurant") }]
  ])("%s", (_, block) => {
    const p = page([block, { "@context": ctx, "@type": "WebSite", name: "Site", url: H }], { hasAddress: true, hasPhone: true });
    expect(suggested(p)).toContain("Organization or Person");
    expect(suggested(p)).not.toContain("LocalBusiness");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it("nor is an artist who is a person the site's person", () => {
    const p = page([{ "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: { "@type": "Person", name: "Singer", sameAs: ["https://x.example/singer"] } }]);
    expect(suggested(p)).toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", value: "no Organization schema" });
  });

  it.each([
    ["their workplace (workLocation)", { workLocation: named("Hospital", "Hospital") }],
    ["who recognises their degree (recognizedBy)", { hasCredential: { "@type": "EducationalOccupationalCredential", name: "Degree", recognizedBy: named("CollegeOrUniversity", "University") } }]
  ])("a personal site stays the person's, not %s", (_, more) => {
    const me = { "@context": ctx, "@type": "Person", name: "Jan Peeters", url: H, sameAs: ["https://github.example/jan"], ...more };
    expect(entity(page([me]))).toMatchObject({ label: "Person entity", ok: true, value: "1 sameAs link" });
  });
});

describe("who may run the site still counts", () => {
  it.each([
    ["the venue itself, described at the top level", [at("NightClub"), event("MusicEvent", { performer: named("MusicGroup", "Band") })]],
    ["the venue named as publisher, also as its events' location", [{ "@context": ctx, "@graph": [
      { ...at("NightClub"), "@id": `${H}#venue` }, { "@type": "WebSite", url: H, publisher: { "@id": `${H}#venue` } },
      { ...event("MusicEvent"), location: { "@id": `${H}#venue` } }] }]],
    ["a service's provider", [{ "@context": ctx, "@type": "Service", name: "Repairs", provider: at("Plumber") }]],
    ["an offer's seller", [{ "@context": ctx, "@type": "Product", name: "Shoe", offers: { "@type": "Offer", price: 10, priceCurrency: "EUR", seller: named("OnlineStore", "Shop") } }]],
    ["a job's employer", [{ "@context": ctx, "@type": "JobPosting", title: "Nurse", hiringOrganization: named("Hospital", "Hospital") }]],
    ["an article's author", [{ "@context": ctx, "@type": "NewsArticle", headline: "News", author: named("NewsMediaOrganization", "Paper") }]],
    ["an album's record label", [{ "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: named("MusicGroup", "Band"),
      albumRelease: { "@type": "MusicRelease", name: "Album", recordLabel: named("Organization", "Label") } }]]
  ])("%s", (_, blocks) => {
    const p = page(blocks);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true });
  });
});

describe("another party under the older names schema.org replaced", () => {
  it.each([
    ["an event's attendees (attendees, now attendee)", event("BusinessEvent", { attendees: named("Corporation", "Visitor") })],
    ["a film's cast (actors, now actor)", { "@context": ctx, "@type": "Movie", name: "Film", actors: named("TheaterGroup", "Troupe") }]
  ])("%s", (_, block) => {
    const p = page([block, { "@context": ctx, "@type": "WebSite", name: "Site", url: H }], { hasAddress: true, hasPhone: true });
    expect(suggested(p)).toEqual(expect.arrayContaining(["Organization or Person", "LocalBusiness"]));
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });
});

describe("the publisher of another work isn't the site's organisation", () => {
  const jan = { "@type": "Person", name: "Jan Peeters", sameAs: ["https://github.example/jan"] };
  const paper = { "@type": "ScholarlyArticle", name: "Paper", publisher: named("Organization", "Journal") };
  const interview = { "@type": "NewsArticle", headline: "Interview", publisher: named("NewsMediaOrganization", "Paper") };

  it("of a paper a blog post cites (citation)", () => {
    const post = { "@context": ctx, "@type": "BlogPosting", headline: "Post", author: jan, citation: paper };
    expect(entity(page([post]))).toMatchObject({ label: "Person entity", ok: true, value: "1 sameAs link" });
  });

  it("of an interview with the site's owner (subjectOf)", () => {
    const profile = { "@context": ctx, "@type": "ProfilePage", mainEntity: { ...jan, url: H, subjectOf: interview } };
    expect(entity(page([profile]))).toMatchObject({ label: "Person entity", ok: true, value: "1 sameAs link" });
  });

  it("nor in the Organization or Person suggestion", () => {
    expect(suggested(page([{ "@context": ctx, "@type": "BlogPosting", headline: "Post", author: "Jan Peeters", citation: paper }]))).toContain("Organization or Person");
    expect(suggested(page([{ "@context": ctx, "@type": "WebPage", name: "Home", subjectOf: interview }]))).toContain("Organization or Person");
  });
});

describe("an organisation's own location isn't another party; an event's venue is", () => {
  const contact = (blocks) => analyzeEEAT(page(blocks)).find((r) => r.label === "About & contact").value;
  const phone = "+32 9 123 45 67";

  it("the phone number of an organisation's shop is contact details in schema", () => {
    const company = { "@context": ctx, "@type": "Organization", name: "Company", logo: `${H}logo.png`,
      location: { "@type": "Store", name: "Shop", telephone: phone, address: "Veldstraat 1, Gent" } };
    expect(contact([company])).toBe("no about page · contact details in schema");
  });

  it("the phone number of the stadium a match is played in isn't", () => {
    expect(contact([event("SportsEvent", { location: { ...at("StadiumOrArena"), telephone: phone } })])).toBe("no about page · no contact");
  });
});

describe("only the site's own publisher is the site's", () => {
  const houseId = "https://books.example/#org";
  const house = { "@type": "Organization", "@id": houseId, name: "Publishing house", logo: "https://books.example/logo.png", sameAs: ["https://x.example/house"] };
  const graph = (...nodes) => ({ "@context": ctx, "@graph": nodes });
  const onPage = (url, blocks) => ({ ...page(blocks), url, schemaSignals: {} });

  it("not the publisher of a book the page reviews, given as a node of its own", () => {
    const book = { "@type": "Book", "@id": `${H}review/#book`, name: "Book", publisher: { "@id": houseId } };
    const review = { "@type": "Review", reviewBody: "Good", itemReviewed: { "@id": `${H}review/#book` } };
    const web = { "@type": "WebPage", "@id": `${H}review/`, mentions: { "@id": houseId } };
    expect(entity(onPage(`${H}review/`, [graph(house, book, review, web)]))).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it("not the publisher of a book a shop sells under that publisher's brand", () => {
    const product = { "@type": "Product", "@id": `${H}box/#product`, name: "Box set", brand: { "@id": houseId } };
    const book = { "@type": "Book", name: "Box set", publisher: { "@id": houseId } };
    expect(entity(onPage(`${H}box/`, [graph(house, product, book)]))).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it("but the publisher of the site's blog is, also when an author works for it", () => {
    const id = `${H}about/#company`;
    const company = { "@type": "Organization", "@id": id, name: "Company", logo: `${H}logo.png`, sameAs: ["https://x.example/company"] };
    const blog = { "@type": "Blog", "@id": `${H}blog/`, name: "Blog", publisher: { "@id": id } };
    const post = { "@type": "BlogPosting", headline: "News", author: { "@type": "Person", name: "Jan Peeters", worksFor: { "@id": id } } };
    expect(entity(onPage(`${H}blog/news/`, [graph(company, blog, post)]))).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });

  it("but the publisher of the page itself is, also when an author works for it", () => {
    const id = `${H}about/#company`;
    const company = { "@type": "Organization", "@id": id, name: "Company", logo: `${H}logo.png`, sameAs: ["https://x.example/company"] };
    const web = { "@type": "WebPage", "@id": `${H}news/`, publisher: { "@id": id }, author: { "@type": "Person", name: "Jan Peeters", worksFor: { "@id": id } } };
    expect(entity(onPage(`${H}news/`, [graph(company, web)]))).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });
});

describe("a party named at the site's own home address is the site's own", () => {
  const graph = (...nodes) => ({ "@context": ctx, "@graph": nodes });
  const own = (type, more) => ({ "@type": type, name: `The ${type}`, url: H, logo: `${H}logo.png`, sameAs: ["https://instagram.example/x"], ...more });
  const phone = "+32 9 123 45 67";
  const gig = (location) => ({ "@type": "MusicEvent", name: "Gig", startDate: "2027-01-10", location });

  it.each([
    ["a restaurant that names itself by @id as its events' venue", [graph(own("Restaurant", { "@id": `${H}#restaurant`, address: "Gent" }), gig({ "@id": `${H}#restaurant` }))]],
    ["the same with a WebSite that names no publisher", [graph(own("Restaurant", { "@id": `${H}#restaurant`, address: "Gent" }),
      { "@type": "WebSite", "@id": `${H}#website`, url: H, name: "Venue" }, gig({ "@id": `${H}#restaurant` }))]],
    ["a pub described only as its events' venue", [{ "@context": ctx, ...gig(own("BarOrPub", { address: "Gent" })) }]],
    ["a restaurant described only as its events' venue", [{ "@context": ctx, ...gig(own("Restaurant", { address: "Gent" })) }]],
    ["a business described only as its events' venue", [{ "@context": ctx, ...gig(own("LocalBusiness", { address: "Gent" })) }]],
    ["a night club named at its home without www", [{ "@context": ctx, ...gig(own("NightClub", { url: "http://site.example/", address: "Gent" })) }]],
    ["a night club named by an @id at its home", [{ "@context": ctx, ...gig(own("NightClub", { url: undefined, "@id": `${H}#club`, address: "Gent" })) }]],
    ["a band's own site with only album markup", [{ "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: own("MusicGroup") }]]
  ])("%s", (_, blocks) => {
    const p = page(blocks, { hasAddress: true, hasPhone: true });
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(suggested(p)).not.toContain("LocalBusiness");
  });

  it("a singer's own site with only album markup", () => {
    const p = page([{ "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: { "@type": "Person", name: "Singer", url: H, sameAs: ["https://x.example/singer"] } }]);
    expect(entity(p)).toMatchObject({ label: "Person entity", ok: true, value: "1 sameAs link" });
    expect(suggested(p)).not.toContain("Organization or Person");
  });

  it("its phone number as the venue is contact details in schema", () => {
    const row = analyzeEEAT(page([{ "@context": ctx, ...gig(own("BarOrPub", { address: "Gent", telephone: phone })) }])).find((r) => r.label === "About & contact");
    expect(row.value).toBe("no about page · contact details in schema");
  });

  it.each([
    ["a venue at another site's home, by @id", [graph({ ...at("StadiumOrArena"), "@id": "https://stadium.example/#venue" },
      { "@type": "SportsEvent", name: "Match", startDate: "2027-01-10", location: { "@id": "https://stadium.example/#venue" } })]],
    ["a venue with its own page on a ticket site", [{ "@context": ctx, ...gig({ ...own("BarOrPub", { address: "Gent" }), url: `${H}venues/the-pub/` }) }]],
    ["a band with its own page on a record shop's site", [{ "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: { ...own("MusicGroup"), url: `${H}artists/the-band/` } }]]
  ])("but not %s", (_, blocks) => {
    expect(entity(page(blocks))).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });
});

describe("on the home page, what the page is about is the site's own", () => {
  const company = { "@type": "Organization", name: "Company", logo: "https://cdn.example/logo.png", sameAs: ["https://x.example/company"] };
  const jan = { "@type": "Person", name: "Jan Peeters", sameAs: ["https://github.example/jan"] };

  it("an organisation", () => {
    const p = page([{ "@context": ctx, "@type": "WebPage", name: "Home", url: H, about: company }]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });

  it("a person", () => {
    const p = page([{ "@context": ctx, "@type": "ProfilePage", name: "Home", url: H, about: jan }]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Person entity", ok: true, value: "1 sameAs link" });
  });

  it.each([
    ["what the home page only mentions", { "@context": ctx, "@type": "WebPage", name: "Home", url: H, mentions: company }],
    ["what an article on it is about", { "@context": ctx, "@type": "NewsArticle", headline: "News", about: company }]
  ])("but not %s", (_, block) => {
    const p = page([block]);
    expect(suggested(p)).toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it("not on another page, such as a review of a restaurant", () => {
    const url = `${H}reviews/chez-marie/`;
    const p = { ...page([{ "@context": ctx, "@type": "WebPage", name: "Chez Marie", url, about: { ...company, "@type": "Restaurant", name: "Chez Marie" } }]), url, schemaSignals: {} };
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });
});

// Review of the fix-up (15 December 2026, round 2): an @id at the site's root makes a party the site's own only where
// the site names itself, as an event's or a work's party. A hand-written graph gives a business it reviews, a company
// it mentions or a brand it sells an @id at its own root too, and "#band" alone is at whatever page it is on.
describe("an @id at the site's home makes only an event's or a work's party the site's own", () => {
  const graph = (...nodes) => ({ "@context": ctx, "@graph": nodes });
  const party = (type, id, more) => ({ "@type": type, "@id": id, name: `The ${type}`, logo: "https://cdn.example/logo.png", sameAs: ["https://x.example/p"], ...more });
  const onPage = (url, blocks) => ({ ...page(blocks), url, schemaSignals: {} });

  it.each([
    ["a business a review page reviews (itemReviewed)", `${H}reviews/acme/`,
      graph(party("LocalBusiness", `${H}#acme`, { address: "Gent" }), { "@type": "Review", reviewBody: "Good", itemReviewed: { "@id": `${H}#acme` } })],
    ["a company an article mentions (mentions)", `${H}news/acme/`,
      graph(party("Corporation", `${H}#acme`), { "@type": "NewsArticle", headline: "News", mentions: { "@id": `${H}#acme` } })],
    ["a brand a shop sells (brand)", `${H}shoes/runner/`,
      graph(party("Organization", `${H}#brand`), { "@type": "Product", name: "Shoe", brand: { "@id": `${H}#brand` } })]
  ])("not %s, given an @id at the site's root", (_, url, block) => {
    expect(entity(onPage(url, [block]))).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it.each([
    ["a record shop's album names its band", { "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: party("MusicGroup", "#the-band") }],
    ["a ticket site's concert names its stadium", { "@context": ctx, "@type": "MusicEvent", name: "Gig", startDate: "2027-01-10",
      location: party("StadiumOrArena", "#venue", { address: "Gent" }) }]
  ])("not on the home page when %s with an @id of only #fragment", (_, block) => {
    const p = page([block]);
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
    expect(suggested(p)).toContain("Organization or Person");
  });

  it("but a brand named by @id whose node gives the site's home as its url is the site's own", () => {
    const roaster = party("Organization", `${H}#org`, { url: H });
    const p = onPage(`${H}coffee/house-blend/`, [graph(roaster, { "@type": "Product", name: "House blend", brand: { "@id": `${H}#org` } })]);
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });
});

// Review round 2, issue 4: a fan site's or a supporters' club's home page is about a club with a site of its own.
describe("on the home page, what the page is about isn't the site's own when it is at another site", () => {
  const club = { "@type": "SportsTeam", name: "Club", logo: "https://club.example/logo.png", sameAs: ["https://x.example/club"] };

  it.each([
    ["its url", { ...club, url: "https://club.example/" }],
    ["its @id", { ...club, "@id": "https://www.club.example/#team" }]
  ])("by %s", (_, about) => {
    const p = page([{ "@context": ctx, "@type": "CollectionPage", name: "Fans", url: H, about }]);
    expect(suggested(p)).toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it.each([
    ["the site's own home", "http://site.example/"],
    ["a page of the site's own, without www", "https://site.example/about-us/"]
  ])("but is when its url is %s", (_, url) => {
    const p = page([{ "@context": ctx, "@type": "CollectionPage", name: "Club", url: H, about: { ...club, url } }]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });
});

// Review round 2, issue 2: an About page is about whoever runs the site, as the home page is; so is the WebSite's
// about on the home page. Neither got "Add LocalBusiness" or "Organization or Person" on 1.0.3.
describe("what the About page is about, and on the home page what the WebSite is about, is the site's own", () => {
  const company = (type) => ({ "@type": type, name: "Company", logo: "https://cdn.example/logo.png", sameAs: ["https://x.example/company"], address: "Veldstraat 1, Gent" });
  const aboutPage = (about) => ({ ...page([{ "@context": ctx, "@type": "AboutPage", name: "About us", url: `${H}about/`, about }]),
    url: `${H}about/`, schemaSignals: { hasAddress: true, hasPhone: true } });

  it.each([["an organisation", "Organization"], ["a business", "LocalBusiness"]])("on the About page, %s", (_, type) => {
    const p = aboutPage(company(type));
    expect(suggested(p)).not.toContain("LocalBusiness");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });

  it("but not, on the About page, an organisation at another site", () => {
    expect(entity(aboutPage({ ...company("Organization"), url: "https://partner.example/" }))).toMatchObject({ label: "Organization entity", ok: false, value: "no Organization schema" });
  });

  it("on the home page, the organisation the WebSite is about", () => {
    const p = page([{ "@context": ctx, "@type": "WebSite", name: "Shop", url: H, about: company("Organization") }]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(entity(p)).toMatchObject({ label: "Organization entity", ok: true, value: "logo · 1 sameAs link" });
  });
});

// Review round 2, issue 2: the LocalBusiness suggestion asks the site to add one. When the page's markup already
// describes a business (a restaurant it reviews, the stadium of a match), the address and phone are most likely that
// business's, and its details are already there. 1.0.3 didn't suggest it for a restaurant a page reviews either.
describe("LocalBusiness isn't suggested when the page's markup already has one", () => {
  const review = (block) => ({ ...page([block]), url: `${H}reviews/chez-marie/`, schemaSignals: { hasAddress: true, hasPhone: true } });

  it.each([
    ["what a review page is about", { "@context": ctx, "@type": "WebPage", name: "Chez Marie", about: at("Restaurant") }],
    ["what a review reviews (itemReviewed)", { "@context": ctx, "@type": "Review", reviewBody: "Good", itemReviewed: at("Restaurant") }]
  ])("a restaurant as %s", (_, block) => {
    expect(suggested(review(block))).not.toContain("LocalBusiness");
  });

  it("but is when the page names only a band", () => {
    expect(suggested(review({ "@context": ctx, "@type": "MusicAlbum", name: "Album", byArtist: named("MusicGroup", "Band") }))).toContain("LocalBusiness");
  });
});

// Review round 2, issue 5: the site's own publishers are read without what the page only names, so the publisher of
// an article a post cites doesn't become the site's own publisher, also when the post mentions it by @id.
describe("the publisher of an article a post cites isn't the site's own publisher", () => {
  it("when the post also mentions it by @id", () => {
    const id = "https://paper.example/#org";
    const raw = { "@context": ctx, "@graph": [
      { "@type": "NewsMediaOrganization", "@id": id, name: "Paper", logo: "https://paper.example/logo.png", sameAs: ["https://x.example/paper"] },
      { "@type": "BlogPosting", headline: "Post", author: { "@type": "Person", name: "Jan Peeters", sameAs: ["https://github.example/jan"] },
        mentions: { "@id": id }, citation: { "@type": "NewsArticle", headline: "Cited", publisher: { "@id": id } } }] };
    const p = { ...page([raw]), url: `${H}post/`, schemaSignals: {} };
    expect(entity(p)).toMatchObject({ label: "Person entity", ok: true, value: "1 sameAs link" });
  });
});
