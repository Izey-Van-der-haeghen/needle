// Step 9 of 1.1.0, X10: "Title in Google". lib/title-link.js reads the causes Google names for replacing a
// title link (half-empty title, repeated boilerplate, no clear main title), the best practices it names
// (brand titles concisely, don't repeat words), the text Google may use instead, and Microsoft's advice
// that the title, H1 and description agree. lib/site-name.js gives the site name the checks need.
// Spec: notes/design-1.1.0/serp-writers.md section 1, with review/serp-writers.md corrections 1, 4, 9,
// 10, 26 and 27 (the review wins where they differ).
import { describe, it, expect } from "vitest";
import { titleParts, titleRewriteRisk, sameTitlePages, topicAgreement } from "../lib/title-link.js";
import { siteNameSignals } from "../lib/site-name.js";
import { snapText } from "../lib/changes.js";

const DAY = 24 * 3600 * 1000;
/** Noon local time, 15 January 2027: the moment every same-title count is for. */
const NOW = new Date(2027, 0, 15, 12).getTime();
const SITE = "https://www.riverside.example";
const URL_ = `${SITE}/fietsen/herstelling/`;
const page = (over = {}) => ({
  url: URL_, title: "Fietsherstelling in Gent | Riverside", description: "Laat je fiets snel herstellen in Gent.",
  headings: [{ level: 1, text: "Fietsherstelling in Gent" }, { level: 2, text: "Prijzen" }],
  og: { title: "", siteName: "Riverside" }, schema: [], canonical: URL_, robots: "", ...over
});
const risk = (over, sameTitle = null) => titleRewriteRisk({ onpage: page(over), sameTitle });
const causeIds = (m) => m.causes.map((c) => c.id);
const practiceIds = (m) => m.practices.map((p) => p.id);
const byId = (list, id) => list.find((x) => x.id === id);

describe("titleParts: the title split where sites put the site name", () => {
  it("splits on | – — · • » : ~ and on hyphens with spaces around them", () => {
    expect(titleParts("A | B – C — D · E • F » G : H ~ I - J")).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]);
  });

  it("never inside a word: e-mail, Saint-Tropez and a hyphen without spaces stay whole", () => {
    expect(titleParts("E-mail marketing in Saint-Tropez")).toEqual(["E-mail marketing in Saint-Tropez"]);
    expect(titleParts("Fietsen-Riverside")).toEqual(["Fietsen-Riverside"]);
    expect(titleParts("  | Riverside  ")).toEqual(["Riverside"]);
    expect(titleParts("")).toEqual([]);
  });

  it("reads only the first 1,000 code points of a megabyte title", () => {
    const parts = titleParts("a|".repeat(500000));
    expect(parts.length).toBe(500);
    expect(parts.every((p) => p === "a")).toBe(true);
  });
});

describe("half-empty: a cause Google names, and the finding's", () => {
  it("a title that starts with a separator, quoted from its start", () => {
    const m = risk({ title: "| Riverside" });
    expect(causeIds(m)).toEqual(["half-empty"]);
    const c = m.causes[0];
    expect(c.text).toBe('The title starts with a separator ("| Riverside"), as if part of it is missing.');
    expect(c.quote).toBe("| Riverside");
    expect(c.label).toBe("Google: half-empty title");
    expect(c.finding).toBe(true);
    expect(c.fix).toBe("Write the full title: what the page is about first, then the site name once.");
    expect(m.rewrite).toBe(true);
  });

  it("a title that ends with a separator, quoted from its end", () => {
    const m = risk({ title: "Riverside –" });
    expect(m.causes.map((c) => c.text)).toEqual(['The title ends with a separator ("Riverside –"), as if part of it is missing.']);
  });

  it("a hyphen counts only with a space after it at the start, or before it at the end", () => {
    expect(causeIds(risk({ title: "- Riverside" }))).toEqual(["half-empty"]);
    expect(causeIds(risk({ title: "Riverside -" }))).toEqual(["half-empty"]);
    expect(causeIds(risk({ title: "-Riverside fietsen" }))).toEqual([]);
    expect(causeIds(risk({ title: "Riverside fietsen-" }))).toEqual([]);
  });

  it("a whole title is no cause, on the home page or elsewhere", () => {
    expect(causeIds(risk({ title: "Riverside", url: `${SITE}/`, og: { siteName: "Riverside" } }))).toEqual([]);
    expect(causeIds(risk({}))).toEqual([]);
    expect(risk({}).rewrite).toBe(false);
  });

  it("a colon at the start or the end counts as a separator", () => {
    expect(causeIds(risk({ title: ": Riverside" }))).toEqual(["half-empty"]);
    expect(causeIds(risk({ title: "Fietsherstelling in Gent:" }))).toEqual(["half-empty"]);
  });

  it("» that closes a French quotation, or opens a German one, is a quote mark, not a separator", () => {
    for (const title of ["Exposition « Magritte, le jeu des mots »", "Macron : « Nous allons gagner »", "»Faust« – Goethe im Theater", "« Riverside »"]) {
      expect(causeIds(risk({ title })), title).toEqual([]);
    }
    // Without a quotation, » is a separator at either end.
    expect(causeIds(risk({ title: "Fietsherstelling in Gent »" }))).toEqual(["half-empty"]);
    expect(causeIds(risk({ title: "» Fietsherstelling in Gent" }))).toEqual(["half-empty"]);
  });

  it("quotes at most 80 code points of a long title, from the side the separator is on", () => {
    const long = `| ${"Fietsherstelling ".repeat(20)}`.trim();
    const start = risk({ title: long }).causes[0].quote;
    expect([...start].length).toBe(80);
    expect(start.startsWith("| Fietsherstelling")).toBe(true);
    expect(start.endsWith("…")).toBe(true);
    const end = risk({ title: `${"Fietsherstelling ".repeat(20)}|` }).causes[0].quote;
    expect([...end].length).toBe(80);
    expect(end.startsWith("…")).toBe(true);
    expect(end.endsWith("Fietsherstelling |")).toBe(true);
  });
});

describe("only the site name: Needle's reading of a half-empty title", () => {
  it("on a page that isn't the home page, a title that is only the site name (og:site_name)", () => {
    const m = risk({ title: "Riverside", og: { siteName: "Riverside" } });
    expect(causeIds(m)).toEqual(["only-site-name"]);
    expect(m.causes[0].text).toBe('On a page that isn\'t the home page, the title is only the site name ("Riverside").');
    expect(m.causes[0].label).toBe("Needle's reading of a half-empty title");
    expect(m.causes[0].finding).toBe(true);
  });

  it("from WebSite structured data, ignoring case and accents", () => {
    const schema = [{ type: "WebSite", raw: { "@type": "WebSite", name: "Rivèrside Bikes" } }];
    expect(causeIds(risk({ title: "RIVERSIDE BIKES", og: { siteName: "" }, schema }))).toEqual(["only-site-name"]);
  });

  it("not on the home page, nor on a language folder such as /nl/ or /fr-be/, which are home pages too", () => {
    for (const path of ["/", "/nl/", "/fr-be/", "/en"]) expect(causeIds(risk({ url: `${SITE}${path}`, title: "Riverside" })), path).toEqual([]);
    expect(causeIds(risk({ url: `${SITE}/nl/fietsen/`, title: "Riverside" }))).toEqual(["only-site-name"]);
  });

  it("not on a home page served under a path (/index.html, /home, /nl/home.html …), nor when the canonical is the home page", () => {
    for (const path of ["/index.html", "/index.php", "/home", "/home/", "/nl/home", "/nl/home.html", "/nl/index.php", "/be-nl/home/", "/default.aspx", "/start"]) {
      expect(causeIds(risk({ url: `${SITE}${path}`, title: "Riverside" })), path).toEqual([]);
    }
    expect(causeIds(risk({ url: `${SITE}/lp/zomer/`, canonical: `${SITE}/`, title: "Riverside" }))).toEqual([]);
    expect(causeIds(risk({ url: `${SITE}/lp/zomer/`, canonical: "/nl/", title: "Riverside" }))).toEqual([]);
    // A path that only starts like one is no home page.
    for (const path of ["/homeware/", "/nlhome", "/nl/home/fietsen/", "/index.html/fietsen"]) {
      expect(causeIds(risk({ url: `${SITE}${path}`, title: "Riverside" })), path).toEqual(["only-site-name"]);
    }
  });

  it("only the site name the page declares as its name: an alternateName never makes the cause", () => {
    const schema = [{ type: "WebSite", raw: { "@type": "WebSite", name: "Riverside", alternateName: "RB" } }];
    expect(causeIds(risk({ title: "RB", og: { siteName: "" }, schema }))).toEqual([]);
    expect(practiceIds(risk({ title: "RB | Fietsen | RB", og: { siteName: "" }, schema }))).toEqual([]);
  });

  it("not without a known site name: Needle never guesses it from the host", () => {
    expect(causeIds(risk({ title: "Riverside", og: { siteName: "" } }))).toEqual([]);
  });
});

describe("site name twice and a repeated part: Google best practice, never a cause or a finding", () => {
  it("the site name twice, ignoring case and accents", () => {
    const m = risk({ title: "Riverside | Fietsen | RIVERSIDE" });
    expect(causeIds(m)).toEqual([]);
    expect(m.rewrite).toBe(false);
    const p = byId(m.practices, "site-name-twice");
    expect(p.text).toBe('The site name "Riverside" appears 2 times in the title.');
    expect(p.label).toBe("Google best practice: brand your titles concisely");
    expect(p.finding).toBeUndefined();
  });

  it("not once, and not without a known site name, nor for a one-letter name", () => {
    expect(practiceIds(risk({ title: "Fietsen in Gent | Riverside" }))).toEqual([]);
    expect(practiceIds(risk({ title: "Riverside | Fietsen | Riverside", og: { siteName: "" } }))).toEqual([]);
    expect(practiceIds(risk({ title: "A | Fietsen | A", og: { siteName: "A" } }))).toEqual([]);
  });

  it("a part of two key words or more said twice; one-word parts such as Home | Home don't count", () => {
    const m = risk({ title: "Fiets herstellen | fiets herstellen | Riverside" });
    expect(causeIds(m)).toEqual([]);
    const p = byId(m.practices, "repeated-part");
    expect(p.text).toBe('The title repeats "Fiets herstellen".');
    expect(p.label).toBe("Google best practice: avoid repeating words");
    expect(practiceIds(risk({ title: "Home | Home" }))).toEqual([]);
    expect(practiceIds(risk({ title: "Fietsherstelling | Fietsherstelling | Riverside" }))).toEqual([]);
  });

  it("the site name counts only as whole words: Gentse and UGent don't name Gent", () => {
    const gent = { og: { siteName: "Gent" } };
    expect(practiceIds(risk({ title: "Gentse fietsen | Gent", ...gent }))).toEqual([]);
    expect(practiceIds(risk({ title: "UGent fietsen | Gent", ...gent }))).toEqual([]);
    expect(byId(risk({ title: "Gent fietsen | Gentse kaai | Gent", ...gent }).practices, "site-name-twice").text).toBe('The site name "Gent" appears 2 times in the title.');
  });

  it("one row each: the site name repeated is not also a repeated part, and two repeats make one row", () => {
    const bikes = { og: { siteName: "Riverside Bikes" } };
    expect(practiceIds(risk({ title: "Riverside Bikes | Fietsen | Riverside Bikes", ...bikes }))).toEqual(["site-name-twice"]);
    // Both names of the site repeat: one row.
    const schema = [{ type: "WebSite", raw: { "@type": "WebSite", name: "Riverside" } }];
    expect(practiceIds(risk({ title: "Riverside Bikes | Fietsen | Riverside Bikes", ...bikes, schema }))).toEqual(["site-name-twice"]);
    expect(practiceIds(risk({ title: "Fiets herstellen | fiets herstellen | Banden plakken | banden plakken" }))).toEqual(["repeated-part"]);
  });

  it("in a megabyte title, from its first 1,000 code points, with the part quoted at most 80 long", () => {
    const part = `Fiets herstellen ${"en onderhoud ".repeat(10)}`.trim();
    const m = risk({ title: `${part} | `.repeat(Math.ceil(1e6 / (part.length + 3))) });
    const p = byId(m.practices, "repeated-part");
    expect([...p.quote].length).toBe(80);
    expect(p.quote.endsWith("…")).toBe(true);
  });
});

describe("no clear main title: a cause Google names, which h1-multiple already reports", () => {
  it("two visible H1 headings with different text", () => {
    const m = risk({ headings: [{ level: 1, text: "Fietsherstelling" }, { level: 1, text: "Onze winkel" }] });
    expect(causeIds(m)).toEqual(["no-main-title"]);
    expect(m.causes[0].text).toBe("The page has 2 H1 headings with different text, so it isn't clear which one is the main title.");
    expect(m.causes[0].label).toBe("Google: no clear main title");
    expect(m.causes[0].finding).toBe(false);
    expect(m.rewrite).toBe(true);
  });

  it("not for H1s with the same text (a logo and a title), nor for a hidden one", () => {
    expect(causeIds(risk({ headings: [{ level: 1, text: "Riverside" }, { level: 1, text: "RIVERSIDE " }] }))).toEqual([]);
    expect(causeIds(risk({ headings: [{ level: 1, text: "Fietsherstelling" }, { level: 1, text: "Menu", hidden: true }] }))).toEqual([]);
  });

  it("not for an H1 without text (a logo image with an empty alt) next to the real one", () => {
    const m = risk({ headings: [{ level: 1, text: "" }, { level: 1, text: "Fietsherstelling" }] });
    expect(causeIds(m)).toEqual([]);
    expect(m.rewrite).toBe(false);
  });
});

describe("duplication of the site name: an issue Google names, shown as information", () => {
  const NOTE = 'The site name "Riverside" is in the title. If it\'s the site name of a whole domain, Google may leave it out of the title link, as the result already shows it.';

  it("a title that names the declared site name gets the note, never a cause or a finding", () => {
    const m = risk({});
    expect(m.notes).toEqual([{ id: "site-name-dropped", quote: "Riverside", label: "Google: duplication of the site name", text: NOTE }]);
    expect(causeIds(m)).toEqual([]);
    expect(m.rewrite).toBe(false);
    expect(m.siteNameKnown).toBe(true);
  });

  it("not when the title doesn't name it, or is only the site name, or names it inside a longer word", () => {
    expect(risk({ title: "Fietsherstelling in Gent" }).notes).toEqual([]);
    expect(risk({ title: "Riverside" }).notes).toEqual([]);
    expect(risk({ title: "Riverside", url: `${SITE}/` }).notes).toEqual([]);
    // Nothing but the site name and a separator: no title is left to trim (half-empty says it).
    expect(risk({ title: "| Riverside" }).notes).toEqual([]);
    // A site name with a separator in it, as the whole title.
    expect(risk({ title: "Riverside | Bikes", og: { siteName: "Riverside | Bikes" } }).notes).toEqual([]);
    expect(risk({ title: "Riversideshop | Fietsen" }).notes).toEqual([]);
  });

  it("without a declared site name the model says so, for the Not checked line", () => {
    const m = risk({ og: { siteName: "" } });
    expect(m.notes).toEqual([]);
    expect(m.siteNameKnown).toBe(false);
  });
});

describe("repeated boilerplate: other pages of the site with exactly this title", () => {
  const two = { audited: 4, same: [`${SITE}/a/`, `${SITE}/b/`] };

  it("2 other pages make the cause, with the finding", () => {
    const m = risk({}, two);
    expect(causeIds(m)).toEqual(["boilerplate"]);
    expect(m.causes[0].text).toBe("2 other pages you audited on this site in the last 90 days have exactly this title.");
    expect(m.causes[0].label).toBe("Google: repeated boilerplate");
    expect(m.causes[0].finding).toBe(true);
    expect(m.causes[0].fix).toBe("Give each page its own title that says what is on it.");
    expect(m.sameTitle).toBe(two);
  });

  it("1 other page, a skipped check or no snapshots yet make none", () => {
    expect(causeIds(risk({}, { audited: 4, same: [`${SITE}/a/`] }))).toEqual([]);
    expect(causeIds(risk({}, { skipped: "canonical" }))).toEqual([]);
    expect(causeIds(risk({}, { unchecked: "waiting" }))).toEqual([]);
    expect(causeIds(risk({}, null))).toEqual([]);
  });

  it("several causes are listed in Google's order", () => {
    const m = risk({ title: "| Riverside", headings: [{ level: 1, text: "Fietsen" }, { level: 1, text: "Winkel" }] }, two);
    expect(causeIds(m)).toEqual(["half-empty", "boilerplate", "no-main-title"]);
  });
});

describe("sameTitlePages: which snapshots count (review correction 4)", () => {
  const TITLE = "Fietsherstelling in Gent | Riverside";
  /** A snapshot entry as lib/changes.js stores it: {snap, ts, seen?}. */
  const entry = (snap, ts = NOW - DAY, seen) => ({ snap: { v: 3, title: snapText(TITLE), canonical: "", robots: "", xRobotsTag: "", ...snap }, ts, ...(seen ? { seen } : {}), prev: null, prevTs: null });
  const store = (entries) => Object.fromEntries(entries.map(([url, e]) => [snapText(url), e]));
  const count = (entries, opts = {}) => sameTitlePages(store(entries), { url: URL_, title: TITLE, canonical: URL_, now: NOW, ...opts });

  it("counts other pages on the same host, and lists those with exactly this title", () => {
    const r = count([
      [`${SITE}/a/`, entry({ canonical: `${SITE}/a/` })],
      [`${SITE}/b/`, entry({})],
      [`${SITE}/c/`, entry({ title: "Another title" })]
    ]);
    expect(r).toEqual({ audited: 3, same: [`${SITE}/a/`, `${SITE}/b/`] });
  });

  it("leaves out this page, its campaign and trailing-slash variants, and other hosts", () => {
    const r = count([
      [URL_, entry({})],
      [`${URL_}?utm_source=mail`, entry({})],
      [URL_.replace(/\/$/, ""), entry({})],
      ["https://riverside.example/a/", entry({})],
      ["https://www.other.example/a/", entry({})]
    ]);
    expect(r).toEqual({ audited: 0, same: [] });
  });

  it("leaves out a page whose canonical points elsewhere: to this page, or to a third page both share", () => {
    const r = count([
      [`${SITE}/a/`, entry({ canonical: URL_ })],
      [`${SITE}/schoenen?kleur=rood`, entry({ canonical: `${SITE}/schoenen` })],
      [`${SITE}/schoenen?kleur=blauw`, entry({ canonical: `${SITE}/schoenen` })]
    ]);
    expect(r).toEqual({ audited: 0, same: [] });
  });

  it("leaves out noindex pages, by robots meta or by X-Robots-Tag, but not a noindex for Bing only", () => {
    const r = count([
      [`${SITE}/a/`, entry({ robots: "noindex, follow" })],
      [`${SITE}/b/`, entry({ robots: "googlebot: noindex" })],
      [`${SITE}/c/`, entry({ xRobotsTag: "noindex" })],
      [`${SITE}/d/`, entry({ robots: "bingbot: noindex" })]
    ]);
    expect(r).toEqual({ audited: 1, same: [`${SITE}/d/`] });
  });

  it("counts only pages seen in the last 90 days (the last visit counts, else the snapshot's time)", () => {
    const r = count([
      [`${SITE}/old/`, entry({}, NOW - 91 * DAY)],
      [`${SITE}/seen/`, entry({}, NOW - 200 * DAY, NOW - 89 * DAY)],
      [`${SITE}/new/`, entry({}, NOW - 89 * DAY)],
      [`${SITE}/edge/`, entry({}, NOW - 90 * DAY)]
    ]);
    expect(r).toEqual({ audited: 3, same: [`${SITE}/seen/`, `${SITE}/new/`, `${SITE}/edge/`] });
  });

  it("counts each other page once: its campaign, trailing-slash and http spellings are one page, listed once", () => {
    const r = count([
      [`${SITE}/b/`, entry({ canonical: `${SITE}/b/` }, NOW - 3 * DAY)],
      [`${SITE}/b/?utm_source=nieuwsbrief&utm_medium=email`, entry({ canonical: `${SITE}/b/` }, NOW - 2 * DAY)],
      [`${SITE}/b`, entry({}, NOW - DAY)],
      [`${SITE.replace("https:", "http:")}/b/`, entry({}, NOW - 4 * DAY)]
    ]);
    // One page: no repeated boilerplate. The newest spelling is the one listed.
    expect(r).toEqual({ audited: 1, same: [`${SITE}/b`] });
    expect(causeIds(risk({}, r))).toEqual([]);
  });

  it("the newest audit of a page decides: a page made noindex since, or given another title, counts as it is now", () => {
    expect(count([[`${SITE}/b/`, entry({}, NOW - 3 * DAY)], [`${SITE}/b`, entry({ robots: "noindex" }, NOW - DAY)]])).toEqual({ audited: 0, same: [] });
    expect(count([[`${SITE}/b/`, entry({}, NOW - 3 * DAY)], [`${SITE}/b`, entry({ title: "Another title" }, NOW - DAY)]])).toEqual({ audited: 1, same: [] });
  });

  it("this page's own http spelling is this page", () => {
    expect(count([[URL_.replace("https:", "http:"), entry({})]])).toEqual({ audited: 0, same: [] });
  });

  describe("Google's own click parameters (Merchant Center's srsltid, Google Ads' gad_source and gad_campaignid)", () => {
    // Without a canonical nothing else folds them: this page, opened twice from Google, isn't two other pages.
    const own = (query) => `${URL_}?${query}`;
    const bare = (entries, url = URL_) => sameTitlePages(store(entries), { url, title: TITLE, canonical: "", now: NOW });

    it("this page's srsltid spellings are this page", () => {
      const r = bare([[own(`srsltid=AfmBOo${"1".repeat(40)}`), entry({})], [own(`srsltid=AfmBOo${"2".repeat(40)}`), entry({})]]);
      expect(r).toEqual({ audited: 0, same: [] });
      expect(causeIds(risk({ canonical: "" }, r))).toEqual([]);
    });

    it("this page's gad_source and gad_campaignid spellings are this page, with or without gclid", () => {
      expect(bare([
        [own("gad_source=1&gclid=Cj0KCQa"), entry({})],
        [own("gad_source=2&gclid=Cj0KCQb"), entry({})],
        [own("gad_source=1&gad_campaignid=123&gclid=x"), entry({})],
        [own("gad_campaignid=456"), entry({})],
        [own("GAD_SOURCE=5&Srsltid=z"), entry({})]
      ])).toEqual({ audited: 0, same: [] });
    });

    it("audited under a click spelling, this page leaves out its clean address and its other spellings", () => {
      expect(bare([[URL_, entry({})], [own("srsltid=B"), entry({})]], own("srsltid=A"))).toEqual({ audited: 0, same: [] });
    });

    it("another page's click spellings are that one page, listed once by its newest audit", () => {
      const r = bare([[`${SITE}/b/?srsltid=A`, entry({}, NOW - 2 * DAY)], [`${SITE}/b/?gad_source=1`, entry({}, NOW - DAY)], [`${SITE}/b/`, entry({}, NOW - 3 * DAY)]]);
      expect(r).toEqual({ audited: 1, same: [`${SITE}/b/?gad_source=1`] });
    });

    it("keeps other parameters: ?page=2 and a name that only starts like one are other pages", () => {
      const r = bare([[own("page=2&srsltid=A"), entry({})], [own("gad_sourcex=1"), entry({})]]);
      expect(r).toEqual({ audited: 2, same: [own("page=2&srsltid=A"), own("gad_sourcex=1")] });
    });

    it("this page's canonical with a click parameter is this page", () => {
      expect(count([[`${SITE}/a/`, entry({})]], { canonical: own("srsltid=A") }).audited).toBe(1);
    });

    it("counts another page whose canonical is its own address without the click parameter", () => {
      const r = bare([[`${SITE}/b?srsltid=A`, entry({ canonical: `${SITE}/b` })], [`${SITE}/c/?gad_source=1&gclid=x`, entry({ canonical: "/c/" })]]);
      expect(r).toEqual({ audited: 2, same: [`${SITE}/b?srsltid=A`, `${SITE}/c/?gad_source=1&gclid=x`] });
    });
  });

  it("leaves out error pages, which Google doesn't index", () => {
    const r = count([
      [`${SITE}/a/`, entry({ status: 404 })],
      [`${SITE}/b/`, entry({ status: 500 })],
      [`${SITE}/c/`, entry({ status: 200 })],
      [`${SITE}/d/`, entry({ status: null })]
    ]);
    expect(r).toEqual({ audited: 2, same: [`${SITE}/c/`, `${SITE}/d/`] });
  });

  it("counts a page whose canonical is its own address in another spelling", () => {
    const r = count([[`${SITE}/a/`, entry({ canonical: `${SITE}/a` })], [`${SITE}/b?utm_source=x`, entry({ canonical: `${SITE}/b` })]]);
    expect(r).toEqual({ audited: 2, same: [`${SITE}/a/`, `${SITE}/b?utm_source=x`] });
  });

  describe("addresses longer than the snapshots keep (200 code points, then a fingerprint)", () => {
    // A Greek article: its percent-encoded address is about 280 characters long.
    const LONG = `${SITE}/${encodeURIComponent("άρθρα")}/${encodeURIComponent("πώς-να-επισκευάσετε-το-ποδήλατό-σας-γρήγορα")}/`;
    const OTHER = `${SITE}/${encodeURIComponent("άλλο")}/${"x".repeat(250)}/`;
    const at = (entries, url = LONG) => sameTitlePages(store(entries), { url, title: TITLE, canonical: "", now: NOW });

    it("leaves out this page, audited before under its own address or another spelling of it", () => {
      expect(LONG.length).toBeGreaterThan(200);
      expect(at([[LONG, entry({})]])).toEqual({ audited: 0, same: [] });
      expect(at([[LONG, entry({})], [LONG.slice(0, -1), entry({})], [`${LONG}?utm_source=nieuwsbrief`, entry({})]])).toEqual({ audited: 0, same: [] });
      // A short address whose campaign spelling is long is this page too.
      expect(at([[`${URL_}?utm_source=nieuwsbrief&utm_campaign=${"x".repeat(200)}`, entry({})]], URL_)).toEqual({ audited: 0, same: [] });
    });

    it("counts another long page once, whatever spellings it was audited under, its own canonical included", () => {
      const r = at([[OTHER.slice(0, -1), entry({}, NOW - 2 * DAY)], [OTHER, entry({ canonical: snapText(OTHER) }, NOW - DAY)]]);
      expect(r.audited).toBe(1);
      expect(r.same).toEqual([snapText(OTHER)]);
    });
  });

  it("is skipped when this page's canonical points to another URL", () => {
    expect(count([[`${SITE}/a/`, entry({})], [`${SITE}/b/`, entry({})]], { canonical: `${SITE}/fietsen/` })).toEqual({ skipped: "canonical" });
    // A campaign variant of this page as canonical is this page.
    expect(count([[`${SITE}/a/`, entry({})]], { canonical: `${URL_}?utm_source=x` }).audited).toBe(1);
  });

  it("compares a long title by its fingerprint, as the snapshots keep it", () => {
    const long = `Fietsherstelling ${"en onderhoud ".repeat(30)}`;
    const other = `${long.slice(0, -5)}XXXXX`;
    const entries = [[`${SITE}/a/`, entry({ title: snapText(long) })], [`${SITE}/b/`, entry({ title: snapText(other) })]];
    expect(sameTitlePages(store(entries), { url: URL_, title: long, canonical: "", now: NOW })).toEqual({ audited: 2, same: [`${SITE}/a/`] });
  });

  it("reads an empty, missing or broken store as no other pages", () => {
    for (const s of [undefined, null, {}, { x: null }, { "not a url": entry({}) }, { [`${SITE}/a/`]: { snap: null } }]) {
      expect(sameTitlePages(s, { url: URL_, title: TITLE, canonical: "", now: NOW })).toEqual({ audited: 0, same: [] });
    }
  });
});

describe("candidates: text Google may use instead", () => {
  it("the first visible H1 and og:title, only when they differ from the title after folding", () => {
    const m = risk({ title: "| Riverside", og: { title: "Fietsherstelling Gent", siteName: "Riverside" },
      headings: [{ level: 1, text: "Menu", hidden: true }, { level: 1, text: "Fietsherstelling in Gent" }] });
    expect(m.candidates).toEqual([{ label: "H1", text: "Fietsherstelling in Gent" }, { label: "og:title", text: "Fietsherstelling Gent" }]);
  });

  it("never the title itself", () => {
    const m = risk({ title: "Fietsherstelling in Gent", og: { title: "FIETSHERSTELLING IN GENT ", siteName: "" } });
    expect(m.candidates).toEqual([]);
  });

  it("each quoted to at most 80 code points: a long H1 and a 1,000-code-point og:title", () => {
    const m = risk({ title: "| Riverside", og: { title: "o".repeat(1000), siteName: "Riverside" }, headings: [{ level: 1, text: "Fietsherstelling ".repeat(10).trim() }] });
    expect(m.candidates.map((c) => c.label)).toEqual(["H1", "og:title"]);
    for (const c of m.candidates) {
      expect([...c.text].length).toBe(80);
      expect(c.text.endsWith("…")).toBe(true);
    }
  });
});

describe("topicAgreement: Microsoft's advice that title, H1 and description agree, by key words", () => {
  const agree = (o) => topicAgreement({ title: "Fietsherstelling in Gent | Riverside", h1: "Fietsherstelling in Gent", description: "Laat je fiets herstellen in Gent.", siteNames: ["Riverside"], ...o });

  it("agree, with the shared words of the title and the H1", () => {
    expect(agree({})).toEqual({ status: "agree", shared: ["fietsherstelling", "gent"], reason: "" });
  });

  it("plural forms and compound words count as shared (the corrected example)", () => {
    expect(agree({ title: "Fietsen in Gent", h1: "Een fiets kopen" }).shared).toEqual(["fietsen"]);
    const r = agree({ title: "Fietsherstelling Gent | Riverside", h1: "Herstelling van je fiets", description: "Snel een herstelling, ook op zaterdag." });
    expect(r.status).toBe("agree");
    expect(r.shared).toEqual(["fietsherstelling"]);
  });

  it("different: the H1 shares no words with the title", () => {
    expect(agree({ h1: "Onze openingsuren" })).toEqual({ status: "different", shared: [], reason: "The H1 shares no words with the title." });
  });

  it("different: the description shares no words with the title or the H1", () => {
    expect(agree({ description: "Open op zaterdag." })).toEqual({ status: "different", shared: [], reason: "The description shares no words with the title or the H1." });
  });

  it("the site name doesn't count as a shared word", () => {
    expect(agree({ title: "Riverside | Fietsen", h1: "Riverside" }).status).toBe("different");
  });

  it("the site name is left out of the H1 too, so a description that only names the site shares nothing", () => {
    expect(agree({ title: "Fietsherstelling | Riverside", h1: "Fietsherstelling bij Riverside", description: "Riverside, ook op zaterdag open." }))
      .toEqual({ status: "different", shared: [], reason: "The description shares no words with the title or the H1." });
    // A site name that is a common noun: the H1's site name doesn't match the title's plural of it.
    expect(agree({ title: "Fietsenwinkels in Gent | Fietsenwinkel", h1: "Welkom bij Fietsenwinkel", description: "Fietsenwinkels in Gent.", siteNames: ["Fietsenwinkel"] }))
      .toEqual({ status: "different", shared: [], reason: "The H1 shares no words with the title." });
  });

  it("a plural and its singular are one shared word", () => {
    expect(agree({ title: "Fiets en fietsen", h1: "Fietsen", description: "fiets" }).shared).toEqual(["fiets"]);
  });

  it("the description may share its word with the H1 only, or with the title only", () => {
    const o = { title: "Fietsherstelling Gent | Riverside", h1: "Fietsherstelling en onderhoud" };
    expect(agree({ ...o, description: "Snel onderhoud, ook op zaterdag." })).toEqual({ status: "agree", shared: ["fietsherstelling"], reason: "" });
    expect(agree({ ...o, description: "Wij zitten in Gent, ook op zaterdag." })).toEqual({ status: "agree", shared: ["fietsherstelling"], reason: "" });
  });

  it("not checked when a text has only stop words, such as the H1 Over ons", () => {
    expect(agree({ h1: "Over ons" })).toEqual({ status: "unchecked", shared: [], reason: "the H1 has no words to compare" });
    expect(agree({ title: "Over ons" })).toEqual({ status: "unchecked", shared: [], reason: "the title has no words to compare" });
    expect(agree({ description: "Over ons." })).toEqual({ status: "unchecked", shared: [], reason: "the description has no words to compare" });
  });

  it("not checked: no H1, no description, a title of only the site name, or text without spaces", () => {
    expect(agree({ h1: "" })).toEqual({ status: "unchecked", shared: [], reason: "no H1" });
    expect(agree({ description: "" })).toEqual({ status: "unchecked", shared: [], reason: "no description" });
    expect(agree({ title: "| Riverside" })).toEqual({ status: "unchecked", shared: [], reason: "the title has no words besides the site name" });
    expect(agree({ h1: "東京の自転車修理" }).reason).toBe("text without spaces between words (Japanese, Chinese, Thai…)");
    expect(agree({ description: "ซ่อมจักรยาน" }).status).toBe("unchecked");
  });

  it("names at most 5 shared words", () => {
    const words = "fietsen herstellen onderhoud banden remmen verlichting zadels";
    expect(agree({ title: words, h1: words, description: words }).shared).toHaveLength(5);
  });

  it("cuts a long shared word to 80 code points, as any quote of page text", () => {
    const long = "f".repeat(300);
    const [w] = agree({ title: long, h1: long, description: long }).shared;
    expect([...w].length).toBe(80);
    expect(w.endsWith("…")).toBe(true);
  });

  it("reads only the first 1,000 code points of each text", () => {
    const r = agree({ title: `${"x".repeat(1000)} fietsherstelling`, h1: "Fietsherstelling" });
    expect(r.status).toBe("different");
  });
});

describe("titleRewriteRisk: the whole block's model", () => {
  it("no title: nothing (title-missing covers it)", () => {
    expect(risk({ title: "" })).toBeNull();
    expect(risk({ title: "   " })).toBeNull();
  });

  it("the agreement row comes with the model, the site name taken from the page", () => {
    expect(risk({}).agreement).toEqual({ status: "agree", shared: ["fietsherstelling", "gent"], reason: "" });
  });

  it("the agreement row reads the first visible H1 with text, as the candidates do", () => {
    // An older theme's logo in an H1 without text, or a hidden one, before the real H1.
    expect(risk({ headings: [{ level: 1, text: "" }, { level: 1, text: "Fietsherstelling in Gent" }] }).agreement.status).toBe("agree");
    expect(risk({ headings: [{ level: 1, text: "Menu", hidden: true }, { level: 1, text: "Fietsherstelling in Gent" }] }).agreement.status).toBe("agree");
  });

  it("alternate names of the site don't count as shared words either", () => {
    const schema = [{ type: "WebSite", raw: { "@type": "WebSite", name: "Riverside", alternateName: "RB Gent" } }];
    const m = risk({ title: "Fietsen kopen | RB Gent", headings: [{ level: 1, text: "Welkom bij RB Gent" }], description: "Fietsen in Gent", og: { siteName: "" }, schema });
    expect(m.agreement).toEqual({ status: "different", shared: [], reason: "The H1 shares no words with the title." });
  });

  it("names the host as people read it, not in punycode", () => {
    expect(risk({ url: "https://www.xn--fietsenhrstel-brssel-i2b04b.example/a/" }).host).toBe("www.fietsenhérstel-brüssel.example");
  });

  it("a megabyte title of separators gives its causes and quotes cut short", () => {
    const m = risk({ title: `${"|".repeat(1e6)}` });
    expect(causeIds(m)).toEqual(["half-empty"]);
    expect([...m.causes[0].quote].length).toBe(80);
  });
});

describe("siteNameSignals: the site name a page declares", () => {
  it("WebSite name and alternateName, and og:site_name", () => {
    const schema = [
      { type: "Organization", raw: { "@type": "Organization", name: "Riverside NV" } },
      { type: "WebSite", raw: { "@type": "WebSite", name: " Riverside ", alternateName: ["RB", "Riverside Bikes"] } }
    ];
    expect(siteNameSignals({ schema, og: { siteName: "Riverside Bikes" } })).toEqual({ websiteName: "Riverside", alternateNames: ["RB", "Riverside Bikes"], ogSiteName: "Riverside Bikes" });
  });

  it("a WebSite type given as a list or a full schema.org address; text only", () => {
    const schema = [{ type: "https://schema.org/WebSite, Thing", raw: { "@type": ["https://schema.org/WebSite", "Thing"], name: { "@value": "x" }, alternateName: "Riverside" } }];
    expect(siteNameSignals({ schema, og: {} })).toEqual({ websiteName: "", alternateNames: ["Riverside"], ogSiteName: "" });
    expect(siteNameSignals({})).toEqual({ websiteName: "", alternateNames: [], ogSiteName: "" });
  });

  it("the first WebSite node's name wins", () => {
    const schema = [{ type: "WebSite", raw: { "@type": "WebSite", name: "Riverside" } }, { type: "WebSite", raw: { "@type": "WebSite", name: "Other" } }];
    expect(siteNameSignals({ schema }).websiteName).toBe("Riverside");
  });

  it("caps what a page can put there: 200 code points per name, 10 alternate names", () => {
    const schema = [{ type: "WebSite", raw: { "@type": "WebSite", name: "n".repeat(5000), alternateName: Array.from({ length: 50 }, (_, i) => `name ${i}`) } }];
    const s = siteNameSignals({ schema, og: { siteName: "s".repeat(5000) } });
    expect([...s.websiteName].length).toBe(200);
    expect([...s.ogSiteName].length).toBe(200);
    expect(s.alternateNames).toHaveLength(10);
  });
});
