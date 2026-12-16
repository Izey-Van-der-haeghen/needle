// Step 24 of 1.1.0, X16 "JSON-LD starter" (trimmed, PLAN section 1 and docs-schema review S2): a starter
// for each high-priority "Worth adding" suggestion, filled only with what a reader of the page sees
// (docs-schema.md 4.2) and checked by Needle's own validator. WebSite (name, url), Organization (name, url;
// logo and sameAs under "You can add"), BreadcrumbList (the visible trail) and Article (headline from the
// H1, author from the visible byline, datePublished from a single visible published date). Anything else
// is a "REPLACE:" placeholder, never a guess. The spec's tests 16, 17, 19 and 21 to 32, with the review's
// corrections (M3, M9, minor 6, 13), and the step review's: an author name ends at a date or a status word, a
// newsroom, an agency or the site is no Person, and To fill in gives the reason that fits the dates shown.
import { describe, it, expect } from "vitest";
import { buildStarters, checkStarter, starterStatus, starterText, scriptSafeJson, siteNameOnPage } from "../lib/schema-starter.js";
import { PLACEHOLDER_PREFIX, isPlaceholder, suggestMissingSchemas } from "../lib/schema-validator.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const HOME = "https://www.riverside-bikes.example/";
const PAGE = "https://www.fietsen.example/nl/fietsen/herstellen/";

/** A page as content.js reads it, every field present and visible unless a test changes it. */
const page = (over = {}) => ({
  url: PAGE, title: "Fietsen herstellen in Gent | Fietsen Peeters", canonical: PAGE,
  headings: [{ level: 1, text: "Fietsen herstellen in Gent", hidden: false }, { level: 2, text: "Prijzen", hidden: false }],
  og: { siteName: "" }, schema: [], schemaSignals: {}, links: { details: [] }, images: [],
  authorByline: "", authorLinks: [], bylineHidden: false, visibleDates: [], breadcrumbTrail: [], ...over
});
const suggestion = (type) => ({ type, priority: "high", reason: "A reason." });
/** The one starter a suggestion gives. */
function only(type, onpage) {
  const list = buildStarters(suggestion(type), onpage);
  expect(list).toHaveLength(1);
  return list[0];
}
const ld = (raw) => ({ type: [].concat(raw["@type"]).join(", "), raw });
const shown = (datetime, role = "published", more = {}) => ({ i: 0, datetime, text: datetime, role, label: "", visible: true, itemprop: false, ...more });
/** Every string in a value, at any depth. */
const strings = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);

describe("WebSite starter (spec tests 16 and 17)", () => {
  const home = (over) => page({ url: HOME, canonical: HOME, title: "Bike repairs in Riverside | Riverside Bikes", ...over });

  it("url is the home address; name is og:site_name when the page title shows it", () => {
    const s = only("WebSite", home({ og: { siteName: "Riverside Bikes" } }));
    expect(s.json).toEqual({ "@context": "https://schema.org", "@type": "WebSite", name: "Riverside Bikes", url: HOME });
    expect(s.filled.map((f) => f.prop)).toEqual(["name", "url"]);
    expect(s.filled[0].from).toMatch(/page title/);
    expect(s.toFill).toEqual([]);
    expect(s.canAdd.join(" ")).toMatch(/^alternateName/);
  });

  it("name is og:site_name when a visible heading shows it, not a hidden one", () => {
    const shownBy = (headings) => only("WebSite", home({ title: "Welcome", og: { siteName: "Fietsen Peeters" }, headings })).json.name;
    expect(shownBy([{ level: 1, text: "Welkom bij Fietsen Peeters", hidden: false }])).toBe("Fietsen Peeters");
    expect(isPlaceholder(shownBy([{ level: 1, text: "Welkom bij Fietsen Peeters", hidden: true }]))).toBe(true);
    // A whole word only: "Peeters" alone in the title doesn't show "Fietsen Peeters", "Bikes" doesn't show "Bike".
    expect(isPlaceholder(only("WebSite", home({ title: "Peeters", og: { siteName: "Fietsen Peeters" } })).json.name)).toBe(true);
    expect(isPlaceholder(only("WebSite", home({ title: "Riverside Bikes", og: { siteName: "Riverside Bike" } })).json.name)).toBe(true);
  });

  it("the name is matched in any case and in either Unicode form", () => {
    expect(only("WebSite", home({ title: "FIETSEN PEETERS | Home", og: { siteName: "Fietsen Peeters" } })).json.name).toBe("Fietsen Peeters");
    // A CMS that writes the title decomposed (e + U+0301), and one that writes og:site_name so: the name is given composed.
    const composed = "Café Zoë";
    const decomposed = composed.normalize("NFD");
    expect(decomposed).not.toBe(composed);
    expect(only("WebSite", home({ title: `${decomposed} | Home`, og: { siteName: composed } })).json.name).toBe(composed);
    expect(only("WebSite", home({ title: "Welkom", headings: [{ level: 1, text: `Welkom bij ${composed}`, hidden: false }], og: { siteName: decomposed } })).json.name).toBe(composed);
  });

  it("name stays a placeholder when og:site_name appears nowhere a reader sees it", () => {
    const s = only("WebSite", home({ title: "Welcome", og: { siteName: "Riverside Bikes" }, headings: [{ level: 1, text: "Hello", hidden: false }] }));
    expect(s.json.name.startsWith(PLACEHOLDER_PREFIX)).toBe(true);
    expect(s.toFill.map((t) => t.prop)).toEqual(["name"]);
    expect(s.filled.map((f) => f.prop)).toEqual(["url"]);
    // No og:site_name at all: the title alone is never taken as the name (it holds more than the name).
    expect(isPlaceholder(only("WebSite", home({ og: {} })).json.name)).toBe(true);
  });

  it("the home address is the canonical home page when there is one, else the page's origin", () => {
    expect(only("WebSite", home({ url: `${HOME}?utm_source=x`, canonical: "" })).json.url).toBe(HOME);
    expect(only("WebSite", home({ url: "http://riverside-bikes.example/", canonical: HOME })).json.url).toBe(HOME);
    // A canonical elsewhere is not this site's home page.
    expect(only("WebSite", home({ canonical: "https://www.example.com/other/" })).json.url).toBe(HOME);
    // Another site's home page is not this site's, though its path is "/".
    expect(only("WebSite", home({ canonical: "https://www.other.example/" })).json.url).toBe(HOME);
    expect(only("Organization or Person", home({ canonical: "https://www.other.example/", og: { siteName: "Riverside Bikes" } })).json.url).toBe(HOME);
    // A canonical on another host of this site that isn't its home page: the page's own origin.
    expect(only("WebSite", page({ url: PAGE, canonical: "http://fietsen.example/a/" })).json.url).toBe("https://www.fietsen.example/");
    // The home page of another host of this site is its home.
    expect(only("WebSite", page({ url: PAGE, canonical: "https://fietsen.example/" })).json.url).toBe("https://fietsen.example/");
  });
});

describe("Organization starter (spec test 19, review S2 and minor 13)", () => {
  const home = (over) => page({ url: HOME, canonical: HOME, title: "Riverside Bikes: repairs and servicing", og: { siteName: "Riverside Bikes" }, ...over });

  it("'Organization or Person' gives one Organization starter: name and url, with logo and sameAs under You can add", () => {
    const s = only("Organization or Person", home());
    expect(s.type).toBe("Organization");
    expect(s.json).toEqual({ "@context": "https://schema.org", "@type": "Organization", name: "Riverside Bikes", url: HOME });
    expect(s.canAdd.some((c) => /^logo\b/.test(c))).toBe(true);
    expect(s.canAdd.some((c) => /^sameAs\b/.test(c))).toBe(true);
    // A personal site: Google documents a person under ProfilePage (review minor 13).
    expect(s.note).toMatch(/ProfilePage/);
  });

  it("never takes its name from an employer, client or brand", () => {
    const schema = [
      ld({ "@context": "https://schema.org", "@type": "Person", name: "Jan Peeters", worksFor: { "@type": "Organization", name: "Employer BV" } }),
      ld({ "@context": "https://schema.org", "@type": "Product", name: "Bike", brand: { "@type": "Brand", name: "Employer BV" } })
    ];
    const s = only("Organization or Person", home({ og: {}, title: "Employer BV and Jan Peeters", schema }));
    expect(s.json.name).not.toBe("Employer BV");
    expect(isPlaceholder(s.json.name)).toBe(true);
    // With the site's own name shown, that one.
    expect(only("Organization or Person", home({ title: "Riverside Bikes | Employer BV", schema })).json.name).toBe("Riverside Bikes");
  });

  it("a top-level WebSite name confirms the name too, unless it is a placeholder", () => {
    const site = (name) => [ld({ "@context": "https://schema.org", "@type": "WebSite", name, url: HOME })];
    expect(only("Organization or Person", home({ og: {}, schema: site("Riverside Bikes") })).json.name).toBe("Riverside Bikes");
    expect(isPlaceholder(only("Organization or Person", home({ og: {}, title: "REPLACE: your site's name", schema: site("REPLACE: your site's name") })).json.name)).toBe(true);
    expect(siteNameOnPage(home({ og: { siteName: "REPLACE: your site's name" }, title: "REPLACE: your site's name" }))).toBeNull();
  });
});

describe("BreadcrumbList starter (spec test 21)", () => {
  const trail = [
    { text: "Home", href: "https://www.fietsen.example/" },
    { text: "Fietsen", href: "https://www.fietsen.example/nl/fietsen/?utm_source=nav#top" },
    { text: "Herstellen", href: "" }
  ];

  it("positions 1 to n from the visible trail; the last crumb has no item", () => {
    const s = only("BreadcrumbList", page({ breadcrumbTrail: trail }));
    expect(s.json).toEqual({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://www.fietsen.example/" },
      { "@type": "ListItem", position: 2, name: "Fietsen", item: "https://www.fietsen.example/nl/fietsen/" },
      { "@type": "ListItem", position: 3, name: "Herstellen" }
    ] });
    expect(s.toFill).toEqual([]);
    expect(s.filled).toHaveLength(1);
    expect(s.filled[0].value).toContain("Home › Fietsen › Herstellen");
  });

  it("a last crumb that links to the page itself keeps its item, as Google accepts", () => {
    const s = only("BreadcrumbList", page({ breadcrumbTrail: [trail[0], { text: "Herstellen", href: PAGE }] }));
    expect(s.json.itemListElement[1].item).toBe(PAGE);
  });

  it("javascript:, data: and relative links are never used as an item, and empty texts are dropped", () => {
    const s = only("BreadcrumbList", page({ breadcrumbTrail: [
      { text: "Home", href: "javascript:void(0)" }, { text: "  ", href: "https://www.fietsen.example/x/" },
      { text: "Fietsen", href: "/nl/fietsen/" }, { text: "Data", href: "data:text/html,hi" }, { text: "Herstellen", href: "" }
    ] }));
    const items = s.json.itemListElement;
    expect(items.map((i) => i.name)).toEqual(["Home", "Fietsen", "Data", "Herstellen"]);
    expect(items.map((i) => i.position)).toEqual([1, 2, 3, 4]);
    // A crumb before the last needs its address (Google requires item there): a placeholder, never the bad link.
    for (const i of items.slice(0, 3)) expect(isPlaceholder(i.item), i.name).toBe(true);
    expect(strings(s.json).filter((v) => /javascript:|data:|^\/nl/.test(v))).toEqual([]);
    expect(s.toFill).toHaveLength(3);
  });

  it("a crumb cut by content.js, or one that is a placeholder, gets a placeholder name", () => {
    const s = only("BreadcrumbList", page({ breadcrumbTrail: [trail[0], { text: "A".repeat(100), href: "", cut: true }] }));
    expect(isPlaceholder(s.json.itemListElement[1].name)).toBe(true);
    const p = only("BreadcrumbList", page({ breadcrumbTrail: [trail[0], { text: "REPLACE: x", href: "" }] }));
    expect(isPlaceholder(p.json.itemListElement[1].name)).toBe(true);
    expect(p.json.itemListElement[1].name).not.toBe("REPLACE: x");
  });

  it("a trail with a link to another site is no trail of this page: placeholders, so it is never ready (confirm review)", () => {
    const social = [{ text: "Facebook", href: "https://facebook.com/x" }, { text: "Instagram", href: "https://instagram.com/x" }];
    for (const breadcrumbTrail of [social, [trail[0], { text: "Partner", href: "https://www.partner.example/" }, trail[2]]]) {
      const s = only("BreadcrumbList", page({ breadcrumbTrail }));
      expect(s.json.itemListElement.every((i) => isPlaceholder(i.name) && isPlaceholder(i.item))).toBe(true);
      expect(strings(s.json).filter((v) => /facebook|instagram|partner|Home/i.test(v))).toEqual([]);
      expect(s.filled).toEqual([]);
      expect(s.toFill[0].why).toMatch(/another site/);
      expect(starterStatus(s, checkStarter(s)).tag).not.toBe("ready");
    }
    // Another host of the same site is the same site: a sub-site's trail that starts at the main site is kept.
    const sub = only("BreadcrumbList", page({ url: "https://onderwijs.fietsen.example/x/", breadcrumbTrail: [{ text: "Fietsen", href: "https://www.fietsen.example/" }, { text: "Onderwijs", href: "https://onderwijs.fietsen.example/" }, { text: "X", href: "" }] }));
    expect(sub.json.itemListElement.map((i) => i.name)).toEqual(["Fietsen", "Onderwijs", "X"]);
    expect(sub.toFill).toEqual([]);
  });

  it("no usable trail (none read, one crumb, or more than 12) gives two ListItems with placeholders", () => {
    for (const breadcrumbTrail of [[], undefined, [trail[0]], Array.from({ length: 13 }, (_, i) => ({ text: `Crumb ${i}`, href: `https://www.fietsen.example/${i}/` }))]) {
      const s = only("BreadcrumbList", page({ breadcrumbTrail }));
      expect(s.json.itemListElement).toHaveLength(2);
      expect(s.json.itemListElement.map((i) => i.position)).toEqual([1, 2]);
      expect(s.json.itemListElement.every((i) => isPlaceholder(i.name) && isPlaceholder(i.item))).toBe(true);
      expect(s.filled).toEqual([]);
      expect(s.toFill.length).toBe(4);
    }
  });
});

describe("Article starter (spec tests 22 and 23)", () => {
  const article = (over) => page({ authorByline: "Door Jan Peeters · 3 november 2026", ...over });

  it("headline, author and date come from what readers see", () => {
    const s = only("Article", article({
      authorLinks: [{ href: "https://www.fietsen.example/auteur/jan-peeters/?utm_medium=x", text: "Jan Peeters", ugc: false, author: false }],
      visibleDates: [shown("2026-11-03T09:00:00+01:00")]
    }));
    expect(s.json).toEqual({
      "@context": "https://schema.org", "@type": "Article", headline: "Fietsen herstellen in Gent",
      author: { "@type": "Person", name: "Jan Peeters", url: "https://www.fietsen.example/auteur/jan-peeters/" },
      datePublished: "2026-11-03T09:00:00+01:00"
    });
    expect(s.toFill).toEqual([]);
    expect(s.filled.map((f) => f.prop)).toEqual(["headline", "author.name", "author.url", "datePublished"]);
    expect(s.note).toMatch(/BlogPosting or NewsArticle/);
    expect(s.canAdd.some((c) => /^image\b/.test(c))).toBe(true);
  });

  it("a date only in a meta tag stays a placeholder", () => {
    const s = only("Article", article({ publishedMeta: "2026-11-03", metaDates: { published: "2026-11-03", modified: "" }, visibleDates: [] }));
    expect(isPlaceholder(s.json.datePublished)).toBe(true);
    // A microdata date with no box (a <meta itemprop>) isn't seen either.
    const meta = only("Article", article({ visibleDates: [shown("2026-11-03", "published", { visible: false, itemprop: true, text: "" })] }));
    expect(isPlaceholder(meta.json.datePublished)).toBe(true);
  });

  it("datePublished: one date marked published, or the only date shown; several unmarked dates stay a placeholder", () => {
    const date = (visibleDates) => only("Article", article({ visibleDates })).json.datePublished;
    expect(date([shown("2026-11-03", "unknown")])).toBe("2026-11-03");
    expect(date([shown("2026-11-03", "published"), shown("2026-11-20", "modified")])).toBe("2026-11-03");
    expect(date([shown("2026-11-03", "published"), shown("2026-11-03", "published")])).toBe("2026-11-03");
    expect(isPlaceholder(date([shown("2026-11-03", "unknown"), shown("2026-10-01", "unknown")]))).toBe(true);
    expect(isPlaceholder(date([shown("2026-11-03", "published"), shown("2026-10-01", "published")]))).toBe(true);
    expect(isPlaceholder(date([shown("2026-11-20", "modified")]))).toBe(true);
    // An unmarked date next to an updated one: two dates, none marked as published.
    expect(isPlaceholder(date([shown("2026-11-03", "unknown"), shown("2026-11-20", "modified")]))).toBe(true);
    // ISO 8601 only: another order, a date with a space instead of T, a placeholder.
    for (const d of ["03/11/2026", "2026-11-03 09:00", "2026-13-03", "REPLACE: x", "2026-11"]) expect(isPlaceholder(date([shown(d)])), d).toBe(true);
  });

  it("dateModified: one date marked as updated; otherwise it is left out, under You can add", () => {
    const s = only("Article", article({ visibleDates: [shown("2026-11-03"), shown("2026-11-20T10:00:00Z", "modified")] }));
    expect(s.json.dateModified).toBe("2026-11-20T10:00:00Z");
    const none = only("Article", article({ visibleDates: [shown("2026-11-03")] }));
    expect("dateModified" in none.json).toBe(false);
    expect(none.canAdd.some((c) => /^dateModified\b/.test(c))).toBe(true);
    // Two different dates marked as updated: Needle doesn't pick one.
    const two = only("Article", article({ visibleDates: [shown("2026-11-03"), shown("2026-11-20", "modified"), shown("2026-11-25", "modified")] }));
    expect("dateModified" in two.json).toBe(false);
    expect(two.canAdd.some((c) => /^dateModified\b/.test(c))).toBe(true);
    // The same updated date twice is one date.
    expect(only("Article", article({ visibleDates: [shown("2026-11-20", "modified"), shown("2026-11-20", "modified")] })).json.dateModified).toBe("2026-11-20");
  });

  it("To fill in says why datePublished is left: the reason fits what the page shows (review: wrong reason)", () => {
    const why = (visibleDates) => only("Article", article({ visibleDates })).toFill.find((t) => t.prop === "datePublished")?.why;
    expect(why([])).toBe("The page shows no date a machine can read. Use the date readers see, as 2026-11-03.");
    expect(why([shown("2026-11-20", "modified")])).toBe("The page shows only when it was updated, not when it was published. Use the date the article was first published.");
    expect(why([shown("2026-11-20", "modified"), shown("2026-11-25", "modified")])).toBe("The page shows only when it was updated, not when it was published. Use the date the article was first published.");
    expect(why([shown("2026-11-03", "published"), shown("2026-10-01", "published")])).toBe("The page marks more than one date as published. Use the one readers see as the publication date.");
    expect(why([shown("2026-11-03", "unknown"), shown("2026-10-01", "unknown")])).toBe("The page shows more than one date and none is marked as published. Use the date readers see as the publication date.");
    expect(why([shown("2026-11-03", "unknown"), shown("2026-11-20", "modified")])).toBe("The page shows more than one date and none is marked as published. Use the date readers see as the publication date.");
    expect(why([shown("03/11/2026", "published")])).toBe("The date the page shows isn't written as an ISO 8601 date in its datetime. Use the date readers see, as 2026-11-03.");
  });

  it("a byline hidden with CSS is not used", () => {
    for (const bylineHidden of [true, undefined]) {
      const s = only("Article", article({ bylineHidden }));
      expect(isPlaceholder(s.json.author.name), String(bylineHidden)).toBe(true);
      expect("url" in s.json.author).toBe(false);
    }
  });

  it("author.name holds only the name: no 'Door', no honorific, no date after it", () => {
    const name = (authorByline) => only("Article", article({ authorByline })).json.author.name;
    expect(name("By Dr. Jane Doe | 5 December 2026")).toBe("Jane Doe");
    expect(name("Geschreven door: mr. Jan Peeters")).toBe("Jan Peeters");
    expect(name("Jane Doe, MD")).toBe("Jane Doe");
    // Several people: each needs its own Person, so Needle doesn't write them as one name.
    for (const b of ["Jan Peeters and Marie Dubois", "Jan Peeters & Marie Dubois", "Jan Peeters en Marie Dubois", "Jan Peeters, Marie Dubois"]) expect(isPlaceholder(name(b)), b).toBe(true);
    expect(isPlaceholder(name(""))).toBe(true);
    // A byline content.js cut at 100 characters inside the name.
    expect(isPlaceholder(name(`By ${"Jan ".repeat(30)}`.slice(0, 100)))).toBe(true);
    // A byline of 100 characters whose name ends before the cut is kept.
    expect(name(`By Jane Doe · ${"Lange rubriek ".repeat(10)}`.slice(0, 100))).toBe("Jane Doe");
  });

  it("author.name: a label before a colon goes; names with particles, apostrophes and caseless scripts stay", () => {
    const name = (authorByline) => only("Article", article({ authorByline })).json.author.name;
    expect(name("Autor: José García")).toBe("José García");
    expect(name("Door Vincent van Gogh")).toBe("Vincent van Gogh");
    expect(name("By Leonardo da Vinci")).toBe("Leonardo da Vinci");
    expect(name("Par Jean d'Ormesson")).toBe("Jean d'Ormesson");
    expect(name("山田太郎")).toBe("山田太郎");
    // Particles alone, one letter, one character of a caseless script: no name.
    for (const b of ["Door van der", "By J", "山"]) expect(isPlaceholder(name(b)), b).toBe(true);
  });

  it("author.name: a newsroom, an agency or the site itself is no Person (review: organisations)", () => {
    const name = (authorByline, over = {}) => only("Article", article({ authorByline, ...over })).json.author.name;
    for (const b of ["By Staff", "Door Redactie", "Door de redactie", "By The Editors", "By Admin", "Par la rédaction", "By Reuters", "BBC News", "Door ANP",
      "By AFP", "By Associated Press", "Door Belga Nieuws", "By Fietsen Peeters", "Door VRT NWS"]) {
      expect(isPlaceholder(name(b, { og: { siteName: "Fietsen Peeters" } })), b).toBe(true);
    }
    const s = only("Article", article({ authorByline: "By Reuters" }));
    expect(s.toFill.find((t) => t.prop === "author.name").why).toBe("The byline may name a newsroom, an agency or the site rather than a person. Use the author's full name if the page shows one, or remove author.");
    // A surname written in capitals is still a name.
    expect(name("Par Jean DUPONT")).toBe("Jean DUPONT");
  });

  it("author.name: a date or a status word after the name ends it (review: Updated, Follow)", () => {
    const name = (authorByline) => only("Article", article({ authorByline })).json.author.name;
    for (const b of ["By Jane Doe Updated Dec 3, 2026", "By Jane DoeUpdated Dec 3, 2026", "By Jane Doe Published Dec. 3, 2026", "By Jane Doe Dec 3, 2026",
      "Jane Doe Follow", "Door Jane Doe Bijgewerkt op 3 december", "Par Jane Doe Mis à jour le 3 décembre", "Von Jane Doe Aktualisiert am 3. Dezember", "By Jane Doe Last updated: today"]) {
      expect(name(b), b).toBe("Jane Doe");
    }
    // A month name that is part of the name stays: no day follows it.
    expect(name("By April Kepner")).toBe("April Kepner");
    expect(name("By Theresa May")).toBe("Theresa May");
  });

  it("author.url: the byline's link is found by its name as written, with a title, without it, or as cleaned", () => {
    const url = (authorByline, text) => only("Article", article({ authorByline, authorLinks: [{ href: "https://www.fietsen.example/team/jane-doe/", text, ugc: false, author: false }] })).json.author.url;
    expect(url("By Dr. Jane Doe", "Dr. Jane Doe")).toBe("https://www.fietsen.example/team/jane-doe/");
    expect(url("By Dr. Jane Doe", "Jane Doe")).toBe("https://www.fietsen.example/team/jane-doe/");
    expect(url("Autor: Jane Doe", "Jane Doe")).toBe("https://www.fietsen.example/team/jane-doe/");
    // An address that names no author: only the link's text, the byline's name with its title, ties it to the byline.
    const plainLink = (authorByline, text) => only("Article", article({ authorByline, authorLinks: [{ href: "https://www.fietsen.example/p/123/", text, ugc: false, author: false }] })).json.author.url;
    expect(plainLink("By Dr. Jane Doe", "Dr. Jane Doe")).toBe("https://www.fietsen.example/p/123/");
  });

  it("headline is the first visible H1; none, a hidden one or a placeholder gives a placeholder", () => {
    const headline = (headings) => only("Article", article({ headings })).json.headline;
    expect(headline([{ level: 1, text: "Hidden", hidden: true }, { level: 2, text: "Two", hidden: false }, { level: 1, text: "Shown", hidden: false }])).toBe("Shown");
    expect(isPlaceholder(headline([{ level: 1, text: "Hidden", hidden: true }]))).toBe(true);
    expect(isPlaceholder(headline([{ level: 1, text: "REPLACE: the title", hidden: false }]))).toBe(true);
  });
});

describe("types without a starter in this version", () => {
  it("VideoObject, LocalBusiness, opening hours, AggregateRating and Recipe give none", () => {
    for (const type of ["VideoObject", "LocalBusiness", "LocalBusiness.openingHoursSpecification", "AggregateRating", "Recipe", "Unknown"]) {
      expect(buildStarters(suggestion(type), page()), type).toEqual([]);
    }
    expect(buildStarters(null, page())).toEqual([]);
  });
});

/**
 * Pages that make each high-priority suggestion, once with every value missing and once with every value
 * there (review M9: test 27 needs its own table, as the triggers carry no schemaSignals).
 */
const FILLED = {
  url: HOME, canonical: HOME, title: "Riverside Bikes: articles", og: { siteName: "Riverside Bikes" },
  schemaSignals: { isHomepage: true, hasArticleTag: true, hasAuthorByline: true, hasBreadcrumb: true },
  authorByline: "By Jane Doe", bylineHidden: false, visibleDates: [shown("2026-11-03"), shown("2026-11-20", "modified")],
  breadcrumbTrail: [{ text: "Home", href: HOME }, { text: "Articles", href: "" }]
};
const EMPTY = { url: HOME, canonical: "", title: "", og: {}, headings: [], schemaSignals: { isHomepage: true, hasArticleTag: true, hasPublishDate: true, hasBreadcrumb: true },
  authorByline: "", bylineHidden: true, visibleDates: [], breadcrumbTrail: [] };
// A deeper page of the same site as HOME: a breadcrumb never links to another site (confirm review).
const deep = (over) => ({ ...over, url: `${HOME}articles/fixing-a-puncture/`, schemaSignals: { ...over.schemaSignals, isHomepage: false } });
const CASES = [["every value there, home page", page(FILLED)], ["every value missing, home page", page(EMPTY)],
  ["every value there, deeper page", page(deep(FILLED))], ["every value missing, deeper page", page(deep(EMPTY))]];

describe("every starter passes Needle's validator apart from its placeholders (spec test 27, review M9)", () => {
  it("covers each starter type in the table", () => {
    const types = new Set(CASES.flatMap(([, p]) => suggestMissingSchemas(p).flatMap((s) => buildStarters(s, p)).map((s) => s.type)));
    expect([...types].sort()).toEqual(["Article", "BreadcrumbList", "Organization", "WebSite"]);
  });

  it("no problems on the table's pages and on every trigger page", () => {
    const pages = [...CASES, ...Object.entries(TRIGGERS).flatMap(([id, list]) => list.map((t) => [`${id}: ${t.note}`, t.input.onpage]))];
    let checked = 0;
    for (const [name, p] of pages) {
      for (const s of suggestMissingSchemas(p).flatMap((x) => buildStarters(x, p))) {
        expect(checkStarter(s).problems, `${name}, ${s.type}`).toEqual([]);
        // Each placeholder the validator finds is one the starter lists to fill in.
        expect(checkStarter(s).placeholders.length, `${name}, ${s.type}`).toBe(s.toFill.length);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it("with every value there, the starters have no placeholders; with every value missing, each lists what to fill in", () => {
    for (const [name, p] of CASES) {
      for (const s of suggestMissingSchemas(p).flatMap((x) => buildStarters(x, p))) {
        const { placeholders } = checkStarter(s);
        if (/there/.test(name)) expect(placeholders, `${name}, ${s.type}`).toEqual([]);
        else expect(placeholders.length, `${name}, ${s.type}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("starterStatus: ready, to fill in, not ready (spec test 28)", () => {
  const filled = only("BreadcrumbList", page({ breadcrumbTrail: [{ text: "Home", href: "https://www.fietsen.example/" }, { text: "Herstellen", href: "" }] }));
  const open = only("Article", page({ authorByline: "", visibleDates: [] }));

  it("ready: a good tag, and Copy works", () => {
    expect(starterStatus(filled, checkStarter(filled))).toEqual({ kind: "good", tag: "ready", canCopy: true,
      text: "Ready to paste: every value below comes from this page. Needle's validator found no problems." });
  });

  it("to fill in: a warn tag with the count, and Copy works", () => {
    const st = starterStatus(open, checkStarter(open));
    expect(st).toMatchObject({ kind: "warn", tag: "2 to fill in", canCopy: true });
    expect(st.text).toBe("Fill in the 2 values marked REPLACE, then paste it. Needle's validator finds no other problems.");
    const one = only("Article", page({ authorByline: "By Jane Doe", visibleDates: [] }));
    expect(starterStatus(one, checkStarter(one))).toMatchObject({ tag: "1 to fill in", text: "Fill in the value marked REPLACE, then paste it. Needle's validator finds no other problems." });
  });

  it("not ready: a bad tag with the validator's message, and Copy is off", () => {
    const broken = { ...filled, json: { "@context": "https://schema.org", "@type": "WebSite", url: HOME } };
    const st = starterStatus(broken, checkStarter(broken));
    expect(st).toMatchObject({ kind: "bad", tag: "not ready", canCopy: false });
    expect(st.text).toBe('Needle\'s validator found a problem in this starter, so it can\'t be copied: WebSite: missing required "name".');
  });
});

describe("addresses (spec test 29)", () => {
  it("http(s) only, without tracking parameters or fragments; data:, javascript: and relative addresses are never copied", () => {
    const s = only("Article", page({ authorByline: "By Jane Doe", authorLinks: [{ href: "https://www.fietsen.example/team/jane-doe/?gclid=1&x=2#bio", text: "Jane Doe", ugc: false, author: true }] }));
    expect(s.json.author.url).toBe("https://www.fietsen.example/team/jane-doe/?x=2");
    for (const href of ["javascript:alert(1)", "data:text/html,x", "/team/jane-doe/", "ftp://x.example/jane-doe/"]) {
      const bad = only("Article", page({ authorByline: "By Jane Doe", authorLinks: [{ href, text: "Jane Doe", ugc: false, author: true }] }));
      expect("url" in bad.json.author, href).toBe(false);
    }
    const crumbs = only("BreadcrumbList", page({ breadcrumbTrail: [{ text: "A", href: "https://www.fietsen.example/a/?fbclid=1#x" }, { text: "B", href: "" }] }));
    expect(crumbs.json.itemListElement[0].item).toBe("https://www.fietsen.example/a/");
    // A page address that isn't http(s): the home address is a placeholder.
    expect(isPlaceholder(only("WebSite", page({ url: "file:///", canonical: "" })).json.url)).toBe(true);
  });
});

describe("caps (spec test 30)", () => {
  it("a long H1 becomes a placeholder rather than being cut, also one content.js may have cut at 200", () => {
    const h1 = (text) => only("Article", page({ headings: [{ level: 1, text, hidden: false }] })).json.headline;
    expect(isPlaceholder(h1("Lange titel ".repeat(170)))).toBe(true);
    expect(isPlaceholder(h1("x".repeat(200)))).toBe(true);
    expect(h1("x".repeat(199))).toBe("x".repeat(199));
  });

  it("a long address becomes a placeholder; the whole starter stays under 8 KB", () => {
    const long = `https://www.fietsen.example/${"a".repeat(400)}/`;
    const s = only("BreadcrumbList", page({ breadcrumbTrail: [{ text: "A", href: long }, { text: "B", href: "" }] }));
    expect(isPlaceholder(s.json.itemListElement[0].item)).toBe(true);
    const worst = Array.from({ length: 12 }, (_, i) => ({ text: `${"ש".repeat(98)}${i}`.slice(0, 100), href: `https://www.fietsen.example/${String(i).padStart(270, "a")}/` }));
    const big = only("BreadcrumbList", page({ breadcrumbTrail: worst }));
    expect(big.json.itemListElement.every((i, n) => n === 11 || !isPlaceholder(i.item))).toBe(true);
    expect(new TextEncoder().encode(starterText(big)).length).toBeLessThan(8 * 1024 * 2);
    expect(starterText(big).length).toBeLessThan(8 * 1024);
  });
});

describe("scriptSafeJson and starterText (spec tests 31 and 32)", () => {
  it("writes <, U+2028 and U+2029 as \\u escapes, and JSON.parse gives back the page's text", () => {
    const value = { a: "x < y > z & w \u2028 \u2029 </script>", b: ["<!--"] };
    const json = scriptSafeJson(value);
    expect(json).not.toMatch(/[<\u2028\u2029]/);
    expect(json).toContain("\\u003c/script>");
    expect(json).toContain("\\u2028");
    expect(json).toContain("\\u2029");
    expect(JSON.parse(json)).toEqual(value);
  });

  it("writes bidi controls as \\u escapes, so page text can't reorder the block as it is shown", () => {
    const value = { headline: "abc\u202Edef\u2066g\u2069\u200F\u061C", name: "Zoë 👍🏽" };
    const json = scriptSafeJson(value);
    expect(json).not.toMatch(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/);
    expect(json).toContain("\\u202e");
    expect(json).toContain("Zoë 👍🏽");
    expect(JSON.parse(json)).toEqual(value);
  });

  it("an H1 of </script><img src=x onerror=…> can't end the script block", () => {
    const H1 = '</script><img src=x onerror="alert(1)"><script>';
    const s = only("Article", page({ headings: [{ level: 1, text: H1, hidden: false }] }));
    const text = starterText(s);
    expect(text.startsWith('<script type="application/ld+json">\n')).toBe(true);
    expect(text.split("</script").length - 1).toBe(1);
    expect(text.endsWith("\n</script>")).toBe(true);
    expect(text.split("<").length - 1).toBe(2);
    const body = text.slice('<script type="application/ld+json">'.length, -"</script>".length);
    expect(JSON.parse(body).headline).toBe(H1);
  });
});
