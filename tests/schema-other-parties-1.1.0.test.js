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
