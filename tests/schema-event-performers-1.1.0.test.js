// An event's performers and teams are other parties, not the site's own organisation. Since every schema.org type
// under Organization counts as one (lib/schema-types.js, final check of 15 December 2026, R1-SC-1), a MusicGroup
// or a SportsTeam nested in an Event did, so a venue's home page with only event markup lost the "Organization or
// Person" suggestion and its Organization entity row described the band (review of 15 December 2026). Now
// performer, competitor, homeTeam and awayTeam are read as mentions, like worksFor or brand.
import { describe, it, expect } from "vitest";
import { suggestMissingSchemas } from "../lib/schema-validator.js";
import { analyzeEEAT } from "../lib/geo.js";

const H = "https://www.zaal.example/";
const ctx = "https://schema.org";
const band = { "@type": "MusicGroup", name: "The Band", url: "https://theband.example/", sameAs: ["https://instagram.example/theband"], logo: "https://theband.example/logo.png" };
const concert = (more) => ({ "@context": ctx, "@type": "MusicEvent", name: "Concert", startDate: "2027-01-10",
  location: { "@type": "Place", name: "Zaal", address: "Veldstraat 1, Gent" }, performer: band, ...more });
const website = { "@context": ctx, "@type": "WebSite", name: "Zaal", url: H };
const page = (blocks, signals = {}) => ({ url: H, title: "Zaal", og: { siteName: "Zaal" }, headings: [{ level: 1, text: "Zaal", hidden: false }],
  schema: blocks.map((raw) => ({ type: [].concat(raw["@type"]).join(", "), raw })), schemaSignals: { isHomepage: true, ...signals }, links: { details: [] } });
const suggested = (p) => suggestMissingSchemas(p).map((s) => s.type);
const orgRow = (p) => analyzeEEAT(p).find((r) => r.label === "Organization entity");

describe("a venue's home page with only event markup", () => {
  it("a performing band doesn't count as the site's organisation", () => {
    const p = page([concert(), website]);
    expect(suggested(p)).toContain("Organization or Person");
    expect(orgRow(p)).toMatchObject({ ok: false, value: "no Organization schema" });
  });

  it("nor do the teams or competitors of a sports event", () => {
    const team = (name) => ({ "@type": "SportsTeam", name, url: `https://${name.toLowerCase()}.example/`, logo: `https://${name.toLowerCase()}.example/logo.png`, sameAs: [`https://x.example/${name}`] });
    const match = { "@context": ctx, "@type": "SportsEvent", name: "Match", startDate: "2027-01-10", location: { "@type": "Place", name: "Stadion", address: "Gent" },
      homeTeam: team("Home"), awayTeam: team("Away"), competitor: [team("Home"), team("Away")] };
    const p = page([match, website]);
    expect(suggested(p)).toContain("Organization or Person");
    expect(orgRow(p)).toMatchObject({ ok: false, value: "no Organization schema" });
  });

  it("an address and a phone on the page still get the LocalBusiness suggestion", () => {
    expect(suggested(page([concert(), website], { hasAddress: true, hasPhone: true }))).toContain("LocalBusiness");
  });
});

describe("what still counts", () => {
  it("the venue's own Organization, not the band's profiles", () => {
    const venue = { "@context": ctx, "@type": "Organization", name: "Zaal", url: H, logo: `${H}logo.png`, sameAs: ["https://facebook.example/zaal", "https://instagram.example/zaal"] };
    const p = page([concert(), venue, website]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(orgRow(p)).toMatchObject({ ok: true, value: "logo · 2 sameAs links" });
  });

  it("an event's organizer, as before", () => {
    const p = page([concert({ organizer: { "@type": "Organization", name: "Zaal", url: H, logo: `${H}logo.png`, sameAs: ["https://facebook.example/zaal"] } }), website]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(orgRow(p)).toMatchObject({ ok: true, value: "logo · 1 sameAs link" });
  });

  it("a band's own site that describes the band at the top level", () => {
    const p = page([{ "@context": ctx, ...band, url: H }, website]);
    expect(suggested(p)).not.toContain("Organization or Person");
    expect(orgRow(p)).toMatchObject({ ok: true, value: "logo · 1 sameAs link" });
  });
});
