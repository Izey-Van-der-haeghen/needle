// @vitest-environment jsdom
// Step 7 of 1.1.0, X1 "What crawlers without JavaScript get" (notes/design-1.1.0/crawler-view.md 2), trimmed
// as its review's "Scope" says, with the review's corrections: M1 (two predicates, an instant refresh is
// not the page), M3 (headings matched in two passes), M5 (the tag reads words and JSON-LD types only),
// M6 (caps on every page string), m1 (a cut server HTML), m2 (a character set Needle couldn't read),
// m3 (<base> anywhere), m4 (tracking parameters), m7 and m8 (the refresh steps and the Refresh header).
// The server HTML is read with the popup's DOMParser: jsdom's here. The new modules are loaded inside each
// test, so on a tree without them every test fails on its own.
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { storedBytes } from "../lib/cache.js";

const crawlerLib = () => import("../lib/crawler-view.js");
const technicalLib = () => import("../lib/technical.js");
const familiesLib = () => import("../lib/crawler-families.js");

const URL_ = "https://www.example.be/nl/fietsen/";
const OTHER = "https://www.example.be/nl/elders/";
const html = (body, head = "") => `<!DOCTYPE html><html><head><title>Fietsen</title>${head}</head><body>${body}</body></html>`;
const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
/** The page in the tab, as content.js reads it: only the fields the comparison reads. */
const tab = (over = {}) => ({ url: URL_, title: "Fietsen", headings: [], links: { details: [] }, schema: [], ...over });
const heading = (level, text) => ({ level, text, hidden: false });
const link = (index, href, over = {}) => ({ index, href, text: `Link ${index}`, internal: true, external: false, toolbar: false, ...over });
const schemaOf = (...types) => types.map((t) => ({ type: t, raw: { "@type": t } }));
/** The server check of the page: a 200 for this address, as analyzeTechnical leaves it. */
const techOf = (over = {}, raw = {}) => ({ status: 200, finalUrl: URL_, redirected: false, headers: {}, raw: { robots: "", canonical: "", wordCount: 100, challenge: false, ...raw }, ...over });

describe("parseRefresh reads a refresh as the HTML standard's shared declarative refresh steps do (m7)", () => {
  it.each([
    ["0; url=/nl/elders/", 0, OTHER],
    ["0;URL='/nl/elders/'tail", 0, OTHER],
    ['5, url = "/nl/elders/"', 5, OTHER],
    ["3 /nl/elders/", 3, OTHER],
    // "url" without "=": the whole rest is the address.
    ["0; urlx", 0, "https://www.example.be/nl/fietsen/urlx"],
    // No "url=": a rest that doesn't start with "u" still loses its quotes (the steps' "skip quotes").
    ["0; '/nl/elders/'", 0, OTHER],
    ['0, "/nl/elders/"', 0, OTHER],
    ["0;'/nl/elders/'tail", 0, OTHER],
    ['0; "/nl/elders/', 0, OTHER],
    // A rest that starts with "u" but isn't "url=" is the address as it is, quotes and all.
    ["0; u'x'", 0, "https://www.example.be/nl/fietsen/u'x'"],
    [".5; url=/nl/elders/", 0, OTHER],
    ["0.9.9;url=/nl/elders/", 0, OTHER],
    ["7", 7, URL_],
    ["0;", 0, URL_],
    ["  2  ", 2, URL_]
  ])("%j: after %d s, to %s", async (content, delay, url) => {
    const { parseRefresh } = await technicalLib();
    expect(parseRefresh(content, URL_)).toEqual({ delay, url });
  });

  it.each(["", "x", "-1; url=/a", "; url=/a", "0x; url=/a", "0; url=http://[::1"])("%j is no refresh", async (content) => {
    const { parseRefresh } = await technicalLib();
    expect(parseRefresh(content, URL_)).toBeNull();
  });

  it("resolves the address against the document's base, and a refresh without one reloads the document's own address", async () => {
    const { parseRefresh } = await technicalLib();
    expect(parseRefresh("0; url=fiets/", URL_, "https://cdn.example.be/base/")).toEqual({ delay: 0, url: "https://cdn.example.be/base/fiets/" });
    expect(parseRefresh("4", URL_, "https://cdn.example.be/base/")).toEqual({ delay: 4, url: URL_ });
  });

  it("keeps the Refresh header among the headers the server check shows (m8)", async () => {
    const { analyzeTechnical } = await technicalLib();
    const fetcher = async (requests) => requests.map((r) => (r.url === URL_
      ? { ok: true, status: 200, url: URL_, redirected: false, headers: { "content-type": "text/html", refresh: "0; url=/nl/elders/" }, text: html("<h1>Fietsen</h1>"), truncated: false }
      : { ok: false, status: 404, url: r.url, headers: {}, text: "" }));
    const tech = await analyzeTechnical(URL_, fetcher);
    expect(tech.headers.refresh).toBe("0; url=/nl/elders/");
  });

  it("records a server HTML cut at the 3 MB Needle reads (m1), and gives the HTML itself only when asked", async () => {
    const { analyzeTechnical } = await technicalLib();
    const fetcherOf = (truncated) => async (requests) => requests.map((r) => (r.url === URL_
      ? { ok: true, status: 200, url: URL_, redirected: false, headers: { "content-type": "text/html" }, text: html("<h1>Fietsen</h1>"), truncated }
      : { ok: false, status: 404, url: r.url, headers: {}, text: "" }));
    const cut = await analyzeTechnical(URL_, fetcherOf(true), { keepHtml: true });
    expect(cut.raw.truncated).toBe(true);
    expect(cut.html).toBe(html("<h1>Fietsen</h1>"));
    const whole = await analyzeTechnical(URL_, fetcherOf(false));
    expect(whole.raw.truncated).toBeUndefined();
    expect(whole.html).toBeUndefined();
  });
});

describe("serverAnsweredThisUrl and serverSentThePage: an instant refresh is not the page (M1)", () => {
  const meta = (delay, url) => ({ view: { refresh: { delay, url, self: url === URL_ } } });

  it("a 200 for this address with no refresh is the page", async () => {
    const { serverAnsweredThisUrl, serverSentThePage } = await technicalLib();
    expect(serverAnsweredThisUrl(techOf())).toBe(true);
    expect(serverSentThePage(techOf())).toBe(true);
  });

  it.each([
    ["a bot wall", techOf({}, { challenge: true })],
    ["a redirect", techOf({ redirected: true, finalUrl: OTHER })],
    ["HTTP 404", techOf({ status: 404 })],
    ["HTTP 503", techOf({ status: 503 })],
    ["HTTP 304", techOf({ status: 304 })],
    ["no server HTML", techOf({ raw: null })],
    ["no server answer", null]
  ])("%s: the server didn't answer this address with a page", async (_, tech) => {
    const { serverAnsweredThisUrl, serverSentThePage } = await technicalLib();
    expect(serverAnsweredThisUrl(tech)).toBe(false);
    expect(serverSentThePage(tech)).toBe(false);
  });

  it("a meta refresh at 0 s, to another address or to itself, answers this address but sends no page", async () => {
    const { serverAnsweredThisUrl, serverSentThePage, serverRefresh } = await technicalLib();
    for (const url of [OTHER, URL_]) {
      const tech = techOf({}, meta(0, url));
      expect(serverAnsweredThisUrl(tech)).toBe(true);
      expect(serverSentThePage(tech)).toBe(false);
      expect(serverRefresh(tech)).toEqual({ delay: 0, url, self: url === URL_, from: "meta" });
    }
  });

  it("a delayed meta refresh still sends the page", async () => {
    const { serverSentThePage } = await technicalLib();
    expect(serverSentThePage(techOf({}, meta(5, OTHER)))).toBe(true);
  });

  it("a Refresh header at 0 s sends no page; of a valid Refresh header and a meta refresh, the one Chrome runs counts (m8, browser round p2 F1)", async () => {
    const { serverSentThePage, serverRefresh } = await technicalLib();
    const header = techOf({ headers: { refresh: "0; url=/nl/elders/" } });
    expect(serverSentThePage(header)).toBe(false);
    expect(serverRefresh(header)).toEqual({ delay: 0, url: OTHER, self: false, from: "header" });
    // Chrome runs the sooner one: here the meta refresh at 0 s, so no page was sent.
    const both = techOf({ headers: { refresh: "10" } }, meta(0, OTHER));
    expect(serverSentThePage(both)).toBe(false);
    expect(serverRefresh(both)).toEqual({ delay: 0, url: OTHER, self: false, from: "meta" });
    const headerSooner = techOf({ headers: { refresh: "10" } }, meta(30, OTHER));
    expect(serverSentThePage(headerSooner)).toBe(true);
    expect(serverRefresh(headerSooner)).toEqual({ delay: 10, url: URL_, self: true, from: "header" });
    // An invalid header sets nothing, so the meta refresh counts.
    const invalid = techOf({ headers: { refresh: "soon" } }, meta(0, OTHER));
    expect(serverSentThePage(invalid)).toBe(false);
    expect(serverRefresh(invalid).from).toBe("meta");
  });
});

describe("serverView reads the server HTML as a crawler without JavaScript does", () => {
  it("returns null without a DOMParser", async () => {
    const { serverView } = await crawlerLib();
    expect(serverView(html("<h1>A</h1>"), URL_, { DOMParserImpl: null })).toBeNull();
  });

  it("reads the text in blocks, without scripts, styles, templates, the title, SVG, frames, objects and noscript", async () => {
    const { serverView } = await crawlerLib();
    const v = serverView(html(`<h1>Fietsen</h1><p>Een <b>goede</b>
      fiets.<br>Tweede regel</p><script>var x = "script text";</script><style>.a { color: red }</style>
      <template><p>Template</p></template><svg><text>SVG</text></svg><iframe>Frame</iframe><object>Object</object>
      <noscript><p>Zet JavaScript aan</p></noscript><div>Laatste <span>blok</span></div>`), URL_);
    expect(v.text).toBe("Fietsen\nEen goede fiets.\nTweede regel\nLaatste blok");
    expect(v.textCut).toBe(false);
  });

  it("keeps at most 20,000 characters of text", async () => {
    const { serverView, SERVER_TEXT_MAX } = await crawlerLib();
    const v = serverView(html(`<p>${"é".repeat(25000)}</p>`), URL_);
    expect(SERVER_TEXT_MAX).toBe(20000);
    expect([...v.text]).toHaveLength(20000);
    expect(v.textCut).toBe(true);
  });

  it("reads headings as content.js's cleanText does, with its text alternatives", async () => {
    const { serverView } = await crawlerLib();
    const v = serverView(html(`<h1>Fietsen</h1><h2>Prijs <script>x()</script><span hidden>verborgen</span><br>en   levering</h2>
      <h2>A<span hidden="until-found">B</span></h2><h3><img alt="Logo"></h3><h4 aria-label="Label"></h4>
      <h5><svg><title>Icoon</title></svg></h5><noscript><h6>Geen script</h6></noscript>`), URL_);
    expect(v.headings).toEqual([
      { level: 1, text: "Fietsen" }, { level: 2, text: "Prijs en levering" }, { level: 2, text: "AB" },
      { level: 3, text: "Logo" }, { level: 4, text: "Label" }, { level: 5, text: "Icoon" }]);
    expect(v.headingCount).toBe(6);
  });

  it("reads JSON-LD types as content.js does: flattened, bare, without empty blocks, counting the invalid ones", async () => {
    const { serverView } = await crawlerLib();
    const v = serverView(html("", `${ld({ "@context": "https://schema.org", "@graph": [{ "@type": "Organization" }, { "@type": ["Product", "schema:Thing"] }] })}
      <script type="application/ld+json">{bad</script><script type="application/ld+json">   </script>`), URL_);
    expect(v.types).toEqual([{ name: "Organization", count: 1 }, { name: "Product", count: 1 }, { name: "Thing", count: 1 }]);
    expect(v.typesCut).toBe(false);
    expect(v.invalidJsonLd).toBe(1);
  });

  it("counts links as content.js does (no #anchors), and keeps only fingerprints of their addresses", async () => {
    const { serverView } = await crawlerLib();
    const v = serverView(html('<a href="/nl/a/">A</a><a href="/nl/a/#x">A again</a><a href=" #top">Top</a><a href="">Empty</a><a href="https://other.example/">B</a>'), URL_);
    expect(v.linkCount).toBe(4);
    expect(v.linkKeys).toHaveLength(3);
    for (const k of v.linkKeys) expect(k).toMatch(/^[0-9a-z]+$/);
    expect(v.linksCut).toBe(false);
  });

  it("reads the first valid meta refresh outside noscript, against the document's base (m3, m7)", async () => {
    const { serverView } = await crawlerLib();
    const read = (head, body = "") => serverView(html(body, head), URL_).refresh;
    expect(read('<meta http-equiv="refresh" content="0; url=/nl/elders/">')).toEqual({ delay: 0, url: OTHER, self: false });
    expect(read('<meta http-equiv="REFRESH" content="3">')).toEqual({ delay: 3, url: URL_, self: true });
    expect(read('<meta http-equiv="refresh" content="0; url=?utm_source=x">')).toEqual({ delay: 0, url: `${URL_}?utm_source=x`, self: true });
    // An invalid one first doesn't stop a later valid one; of two valid ones, the first counts.
    expect(read('<meta http-equiv="refresh" content="soon"><meta http-equiv="refresh" content="0; url=/nl/elders/">')).toMatchObject({ delay: 0, url: OTHER });
    expect(read('<meta http-equiv="refresh" content="0; url=/nl/elders/"><meta http-equiv="refresh" content="30">')).toEqual({ delay: 0, url: OTHER, self: false });
    expect(read('<noscript><meta http-equiv="refresh" content="0; url=/nl/elders/"></noscript>')).toBeNull();
    // <meta> is one of the tags that break out of <svg>: the parser makes it an HTML element, as Chrome does.
    expect(read("", '<svg><meta http-equiv="refresh" content="0; url=/nl/elders/"></svg>')).toMatchObject({ delay: 0, url: OTHER });
    expect(read('<meta http-equiv="refresh " content="0; url=/nl/elders/">')).toBeNull();
    expect(read('<base href="https://cdn.example.be/b/"><meta http-equiv="refresh" content="0; url=x">')).toMatchObject({ url: "https://cdn.example.be/b/x" });
    expect(read("")).toBeNull();
  });
});

describe("jsOnlyParts: what the page in the tab has that the server HTML hasn't", () => {
  it("textKey ignores case, width, soft hyphens, zero-width characters, spacing and punctuation", async () => {
    const { textKey } = await crawlerLib();
    expect(textKey("\uff30rijs\u00ad-lijst\u200b 2026!")).toBe("prijslijst2026");
    expect(textKey("Café   & Co.")).toBe(textKey("CAFÉ&CO"));
  });

  it("matches headings by level and text as multisets, and gives the added ones with their index in the tab's list", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html("<h1>Fietsen</h1><h2>Prijs</h2><h2>Prijs</h2>"), URL_);
    const parts = jsOnlyParts(v, tab({ headings: [heading(1, "FIETSEN"), heading(2, "Prijs"), heading(2, "Prijs"), heading(3, "Prijs"), heading(2, "Prijs")] }));
    expect(parts.headings).toEqual({ comparable: true, added: [{ index: 3, level: 3, text: "Prijs" }, { index: 4, level: 2, text: "Prijs" }] });
  });

  it("pairs a heading whose hidden part the tab leaves out with the server's in a second pass (M3)", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html('<h1>Fietsen</h1><h2>Vergelijk <span class="hide-mobile">abonnementen</span></h2>'), URL_);
    expect(jsOnlyParts(v, tab({ headings: [heading(1, "Fietsen"), heading(2, "Vergelijk")] })).headings.added).toEqual([]);
    // An empty heading in the tab is no part of every server heading, even with a server H2 left over.
    const removed = serverView(html('<h1>Fietsen</h1><h2>Vergelijk abonnementen</h2><h2>Prijzen</h2>'), URL_);
    expect(jsOnlyParts(removed, tab({ headings: [heading(1, "Fietsen"), heading(2, "Vergelijk abonnementen"), heading(2, "")] })).headings.added)
      .toEqual([{ index: 2, level: 2, text: "" }]);
    // One server heading pairs with one tab heading only: of two parts of it, the second is added.
    expect(jsOnlyParts(v, tab({ headings: [heading(1, "Fietsen"), heading(2, "Vergelijk"), heading(2, "abonnementen")] })).headings.added)
      .toEqual([{ index: 2, level: 2, text: "abonnementen" }]);
    // The second pass pairs only the same level.
    expect(jsOnlyParts(v, tab({ headings: [heading(1, "Fietsen"), heading(3, "Vergelijk")] })).headings.added).toEqual([{ index: 1, level: 3, text: "Vergelijk" }]);
  });

  it("compares no headings when the server HTML has more than 100", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html("<h2>Kop</h2>".repeat(101)), URL_);
    expect(v.headings).toHaveLength(100);
    expect(v.headingCount).toBe(101);
    expect(jsOnlyParts(v, tab({ headings: [heading(1, "Nieuw")] })).headings).toEqual({ comparable: false,
      reason: "This page has more than 100 headings in the server HTML; Needle compares their number only.", added: [] });
  });

  it("matches links by address without the fragment and without tracking parameters (m4), and leaves out WordPress's toolbar", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html('<a href="/nl/a/?id=2">A</a><a href="b/">B</a>'), URL_);
    const parts = jsOnlyParts(v, tab({ links: { details: [
      link(0, "https://www.example.be/nl/a/?utm_source=nieuwsbrief&id=2#top"),
      link(1, "https://www.example.be/nl/fietsen/b/?_gl=1*abc"),
      link(2, "https://www.example.be/wp-admin/", { toolbar: true }),
      link(3, "https://www.example.be/nl/prijzen/", { text: "Prijzen" }),
      link(4, "https://other.example/", { internal: false, external: true })] } }));
    expect(parts.links).toEqual({ comparable: true, added: [
      { index: 3, href: "https://www.example.be/nl/prijzen/", text: "Prijzen", internal: true },
      { index: 4, href: "https://other.example/", text: "Link 4", internal: false }] });
  });

  it("reads <base href> from the whole document, after a head <noscript><img> closed <head> (m3)", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html('<a href="fiets/">Fiets</a>', '<noscript><img src="/pixel.gif"></noscript><base href="https://cdn.example.be/nl/">'), URL_);
    expect(jsOnlyParts(v, tab({ links: { details: [link(0, "https://cdn.example.be/nl/fiets/")] } })).links.added).toEqual([]);
  });

  it("compares JSON-LD types both ways, without Unknown and Invalid JSON", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html("", ld({ "@context": "https://schema.org", "@type": ["Organization", "WebSite"] })), URL_);
    const parts = jsOnlyParts(v, tab({ schema: [...schemaOf("Organization, https://schema.org/Product", "Unknown", "Invalid JSON"), { type: "BreadcrumbList", raw: {} }] }));
    expect(parts.types).toEqual({ comparable: true, added: ["Product", "BreadcrumbList"], removed: ["WebSite"] });
  });

  it("counts each JSON-LD type: a second block of one type is added, a type the tab has fewer of is removed", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const one = serverView(html("", ld({ "@type": "Organization" })), URL_);
    expect(jsOnlyParts(one, tab({ schema: schemaOf("Organization", "Organization") })).types).toEqual({ comparable: true, added: ["Organization"], removed: [] });
    const offers = serverView(html("", ld({ "@graph": [{ "@type": "Offer" }, { "@type": "Offer" }, { "@type": "Offer" }] })), URL_);
    expect(offers.types).toEqual([{ name: "Offer", count: 3 }]);
    expect(jsOnlyParts(offers, tab({ schema: schemaOf("Offer") })).types).toEqual({ comparable: true, added: [], removed: ["Offer", "Offer"] });
  });

  it("compares more than 50 JSON-LD nodes of fewer than 51 types exactly: the same page adds nothing", async () => {
    const { serverView, jsOnlyParts, crawlerModel } = await crawlerLib();
    // A collection page: the site's blocks, then one Product per tile.
    const nodes = ["Organization", "WebSite", "BreadcrumbList", ...Array(57).fill("Product")];
    const view = serverView(html("", ld({ "@context": "https://schema.org", "@graph": nodes.map((t) => ({ "@type": t })) })), URL_);
    expect(view.types).toEqual([{ name: "Organization", count: 1 }, { name: "WebSite", count: 1 }, { name: "BreadcrumbList", count: 1 }, { name: "Product", count: 57 }]);
    const onpage = tab({ schema: schemaOf(...nodes) });
    expect(jsOnlyParts(view, onpage).types).toEqual({ comparable: true, added: [], removed: [] });
    const model = crawlerModel({ tech: techOf({}, { wordCount: 600, view }), rendered: { wordCount: 600 }, onpage });
    expect(model.verdict).toMatchObject({ label: "mostly in the server HTML", kind: "good" });
  });

  it("compares no JSON-LD types past 50 different ones", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const names = Array.from({ length: 51 }, (_, i) => `Type${i}`);
    const view = serverView(html("", ld({ "@graph": names.map((t) => ({ "@type": t })) })), URL_);
    expect(view.types).toHaveLength(50);
    expect(view.typesCut).toBe(true);
    expect(jsOnlyParts(view, tab({ schema: schemaOf(...names) })).types)
      .toEqual({ comparable: false, reason: "not compared: more than 50 different JSON-LD types", added: [], removed: [] });
  });

  it("compares no lists past a cut: a server HTML longer than Needle reads (m1)", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html("<h1>Fietsen</h1>"), URL_, { truncated: true });
    const parts = jsOnlyParts(v, tab({ headings: [heading(1, "Fietsen"), heading(2, "Footer")], links: { details: [link(0, "https://www.example.be/x/")] }, schema: schemaOf("Product") }));
    const CUT = "not compared: the server HTML is longer than the 3 MB Needle reads";
    expect(parts.headings).toEqual({ comparable: false, reason: CUT, added: [] });
    expect(parts.links).toEqual({ comparable: false, reason: CUT, added: [] });
    expect(parts.types).toEqual({ comparable: false, reason: CUT, added: [], removed: [] });
  });

  it("compares no headings or links when the server HTML has U+FFFD and the tab hasn't: a character set Needle couldn't read (m2)", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html("<h1>Caf�</h1><a href='/caf�/'>x</a>", ld({ "@type": "Organization" })), URL_);
    const parts = jsOnlyParts(v, tab({ headings: [heading(1, "Café")], links: { details: [link(0, "https://www.example.be/caf%C3%A9/")] }, schema: schemaOf("Organization") }));
    const GARBLED = "not compared: Needle couldn't read the server HTML's character set";
    expect(parts.headings).toEqual({ comparable: false, reason: GARBLED, added: [] });
    expect(parts.links).toEqual({ comparable: false, reason: GARBLED, added: [] });
    expect(parts.types.comparable).toBe(true);
    // The same character in the tab: the page itself has it, so the lists compare.
    expect(jsOnlyParts(v, tab({ headings: [heading(1, "Caf�")] })).headings).toEqual({ comparable: true, added: [] });
  });

  it("reads U+FFFD only where it is compared: in the body text alone it is the page's own character, not a misread", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const text = serverView(html("<h1>Fietsen</h1><p>Prijs: 20 � per maand</p><a href='/nl/a/'>A</a>"), URL_);
    expect(text.garbled).toBe(false);
    const parts = jsOnlyParts(text, tab({ headings: [heading(1, "Fietsen"), heading(2, "Nieuw")], links: { details: [link(0, "https://www.example.be/nl/a/")] } }));
    expect(parts.headings).toEqual({ comparable: true, added: [{ index: 1, level: 2, text: "Nieuw" }] });
    expect(parts.links).toEqual({ comparable: true, added: [] });
    // In a link's address it is: the browser read that address with another character set.
    const href = serverView(html("<h1>Fietsen</h1><a href='/caf�/'>Café</a>"), URL_);
    expect(href.garbled).toBe(true);
    expect(jsOnlyParts(href, tab({ headings: [heading(1, "Fietsen")], links: { details: [link(0, "https://www.example.be/caf%C3%A9/")] } })).links)
      .toEqual({ comparable: false, reason: "not compared: Needle couldn't read the server HTML's character set", added: [] });
    // Unless the tab's address has it too: then the page itself has it.
    expect(jsOnlyParts(href, tab({ headings: [heading(1, "Fietsen")], links: { details: [link(0, "https://www.example.be/caf%EF%BF%BD/")] } })).links)
      .toEqual({ comparable: true, added: [] });
  });

  it("compares no links past 2,000 addresses", async () => {
    const { serverView, jsOnlyParts, SERVER_LINK_KEYS_MAX } = await crawlerLib();
    const v = serverView(html(Array.from({ length: 2001 }, (_, i) => `<a href="/p/${i}/">${i}</a>`).join("")), URL_);
    expect(SERVER_LINK_KEYS_MAX).toBe(2000);
    expect(v.linkKeys).toHaveLength(2000);
    expect(v.linksCut).toBe(true);
    expect(jsOnlyParts(v, tab({ links: { details: [link(0, "https://www.example.be/nieuw/")] } })).links)
      .toEqual({ comparable: false, reason: "not compared: more than 2,000 link addresses", added: [] });
  });

  it("stops reading links past 10,000, even to a few addresses, and compares none", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const v = serverView(html(Array.from({ length: 10001 }, (_, i) => `<a href="/p/${i % 3}/">${i}</a>`).join("")), URL_);
    expect(v.linkKeys).toHaveLength(3);
    expect(v.linkCount).toBe(10001);
    expect(v.linksCut).toBe(true);
    expect(jsOnlyParts(v, tab({ links: { details: [link(0, "https://www.example.be/nieuw/")] } })).links)
      .toEqual({ comparable: false, reason: "not compared: more than 10,000 links", added: [] });
  });

  it("gives nothing without a server view or without the page in the tab", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    expect(jsOnlyParts(null, tab())).toBeNull();
    expect(jsOnlyParts(serverView(html("<h1>A</h1>"), URL_), null)).toBeNull();
  });
});

describe("page strings are capped, in the view and in what the tab adds (M6)", () => {
  it("cuts each type at 100 characters, slicing first, and keeps at most 50", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const long = `T${"<".repeat(1024 * 1024)}`;
    const v = serverView(html("", ld({ "@graph": Array.from({ length: 60 }, (_, i) => ({ "@type": `${i}${"é".repeat(300)}` })) })), URL_);
    expect(v.types).toHaveLength(50);
    for (const t of v.types) expect([...t.name].length).toBeLessThanOrEqual(100);
    const added = jsOnlyParts(serverView(html(""), URL_), tab({ schema: schemaOf(long) })).types.added;
    expect(added).toEqual([long.slice(0, 100)]);
  });

  it("stays under 300 KB in Chrome's storage for the worst page: text, headings, types and addresses full of <", async () => {
    const { serverView } = await crawlerLib();
    const lt = (n) => "&lt;".repeat(n);
    const page = html(`<p>${lt(25000)}</p>${Array.from({ length: 150 }, () => `<h2>${lt(300)}</h2>`).join("")}
      ${Array.from({ length: 2100 }, (_, i) => `<a href="http://[${lt(200)}${i}">x</a>`).join("")}`,
    `${ld({ "@graph": Array.from({ length: 60 }, (_, i) => ({ "@type": `${i}${"<".repeat(150)}` })) })}
    <meta http-equiv="refresh" content="5; url=/${lt(200000)}">`);
    const v = serverView(page, URL_);
    expect([...v.text]).toHaveLength(20000);
    expect(v.headings).toHaveLength(100);
    for (const h of v.headings) expect([...h.text]).toHaveLength(200);
    expect(v.types).toHaveLength(50);
    expect(v.linkKeys).toHaveLength(2000);
    // The refresh's address is cut too: each "<" became "%3C", so it was 600,000 characters long.
    expect(v.refresh).toMatchObject({ delay: 5, self: false });
    expect(v.refresh.url).toHaveLength(2000);
    // An address that doesn't parse is fingerprinted too: no page string goes into linkKeys.
    for (const k of v.linkKeys) expect(k).toMatch(/^[0-9a-z]{1,7}$/);
    expect(storedBytes("technical::https://www.example.be/nl/fietsen/", v)).toBeLessThan(300 * 1024);
  });

  it("keeps at most 2,000 characters of a refresh's address, and tells a reload by the whole address", async () => {
    const { serverView } = await crawlerLib();
    const far = serverView(html("", `<meta http-equiv="refresh" content="5; url=/${"a".repeat(1024 * 1024)}">`), URL_).refresh;
    expect(far).toEqual({ delay: 5, url: `https://www.example.be/${"a".repeat(2000 - 23)}`, self: false });
    const self = serverView(html("", `<meta http-equiv="refresh" content="0; url=${URL_}?utm_source=${"a".repeat(1024 * 1024)}">`), URL_).refresh;
    expect(self.self).toBe(true);
    expect(self.url).toHaveLength(2000);
    // Past the cut, the address names another page: it is no reload.
    const other = serverView(html("", `<meta http-equiv="refresh" content="0; url=${URL_}?utm_source=${"a".repeat(1024 * 1024)}&id=2">`), URL_).refresh;
    expect(other.self).toBe(false);
  });
});

/**
 * A DOMParser whose documents count the nodes serverView touches: one for each step from a node to the
 * next, and a whole subtree for each call that reads, copies or searches one. So work that grows with the
 * square of the page fails without a clock (PLAN 3: no wall-clock limits in tests). Reading each heading
 * through 100 levels of nesting costs about 20 per element of the page below; a copy of the page per heading
 * cost 400 (1.7 million for the nested page's 4,203 elements).
 */
const LINEAR = 50;
function countingParser() {
  const { window } = new JSDOM("");
  let work = 0;
  const size = (n) => 1 + (n.getElementsByTagName ? n.getElementsByTagName("*").length : 0);
  const steps = window.Node.prototype;
  for (const name of ["firstChild", "lastChild", "nextSibling", "previousSibling", "parentNode", "childNodes"]) {
    const d = Object.getOwnPropertyDescriptor(steps, name);
    Object.defineProperty(steps, name, { ...d, get() { work++; return d.get.call(this); } });
  }
  const text = Object.getOwnPropertyDescriptor(steps, "textContent");
  Object.defineProperty(steps, "textContent", { ...text, get() { work += size(this); return text.get.call(this); } });
  for (const [proto, name] of [[steps, "cloneNode"], [window.Element.prototype, "querySelectorAll"], [window.Element.prototype, "querySelector"],
    [window.Document.prototype, "querySelectorAll"], [window.Document.prototype, "querySelector"]]) {
    const f = proto[name];
    proto[name] = function counted(...args) { work += size(this); return f.apply(this, args); };
  }
  return { DOMParserImpl: window.DOMParser, work: () => work, elements: (html) => new JSDOM(html).window.document.getElementsByTagName("*").length };
}

describe("serverView's work grows with the page, not with its square (the spec's test 18)", () => {
  it("headings nested in headings, the page inside them, are read without a copy of the page per heading", async () => {
    const { serverView } = await crawlerLib();
    const { DOMParserImpl, work, elements } = countingParser();
    const content = Array.from({ length: 2000 }, (_, i) => `<p>Paragraaf ${i} over fietsen.</p><a href="/p/${i}/">Fiets ${i}</a>`).join("");
    const page = `<!DOCTYPE html><html><body>${Array.from({ length: 100 }, (_, i) => `<h${(i % 6) + 1}><div>`).join("")}${content}</body></html>`;
    const v = serverView(page, URL_, { DOMParserImpl });
    expect(v.headingCount).toBe(100);
    for (const h of v.headings) expect(h.text).toMatch(/^Paragraaf 0 over fietsen\.Fiets 0Paragraaf 1/);
    expect([...v.headings[0].text]).toHaveLength(200);
    expect(work()).toBeLessThan(LINEAR * elements(page));
  });

  it("a heading's text is still read in order, past scripts, hidden parts and a megabyte of spaces", async () => {
    const { serverView } = await crawlerLib();
    const v = serverView(html(`<h2>${" ".repeat(1024 * 1024)}<b>Prijs</b><script>x()</script><span hidden>weg</span>
      ${"\n".repeat(5000)}<i>en</i><br><!-- opmerking -->levering</h2>`), URL_);
    expect(v.headings).toEqual([{ level: 2, text: "Prijs en levering" }]);
  });

  it("a 3 MiB page with 50,000 headings and 50,000 links: read within the caps, in linear work", async () => {
    const { serverView } = await crawlerLib();
    const { DOMParserImpl, work, elements } = countingParser();
    const body = Array.from({ length: 50000 }, (_, i) => `<h2>Kop ${i}</h2><a href="/p/${i}/">Link ${i}</a>`).join("");
    const page = `<!DOCTYPE html><html><body>${body}<p>${"tekst ".repeat(Math.floor((3 * 1024 * 1024 - body.length - 60) / 6))}</p></body></html>`;
    expect(page.length).toBeGreaterThan(3 * 1024 * 1024 - 100);
    const v = serverView(page, URL_, { DOMParserImpl });
    expect(v).toMatchObject({ headingCount: 50000, linkCount: 10001, linksCut: true });
    expect(v.headings).toHaveLength(100);
    expect([...v.text]).toHaveLength(20000);
    expect(work()).toBeLessThan(LINEAR * elements(page));
  }, 60000);
});

describe("crawlerVerdict: one tag, and why there is nothing to compare", () => {
  const parts = (types = []) => ({ headings: { comparable: true, added: [{ index: 1, level: 2, text: "Banner" }] }, links: { comparable: true, added: [] }, types: { comparable: true, added: types, removed: [] } });

  it.each([
    ["a bot wall", techOf({}, { challenge: true }), "challenge", "The server sent a bot check instead of this page, so there is nothing to compare. Crawlers may be shown it too."],
    ["a redirect", techOf({ redirected: true, finalUrl: OTHER }), "redirect", "This address redirects, so the server sent another page. Open the final address to compare."],
    ["an error page", techOf({ status: 404 }), "status", "The server answered HTTP 404, so it sent an error page. There is nothing to compare."],
    ["another status", techOf({ status: 304 }), "status", "The server answered HTTP 304, so there is nothing to compare."],
    ["an instant meta refresh", techOf({}, { view: { refresh: { delay: 0, url: OTHER, self: false } } }), "refresh", "The server sent a page that moves on at once (meta refresh), so there is nothing to compare."],
    ["an instant refresh to itself", techOf({}, { view: { refresh: { delay: 0, url: URL_, self: true } } }), "refresh", "The server sent a page that moves on at once (meta refresh), so there is nothing to compare."],
    ["an instant Refresh header", techOf({ headers: { refresh: "0; url=/nl/elders/" } }), "refresh", "The server sent a page that moves on at once (Refresh header), so there is nothing to compare."]
  ])("%s: not compared", async (_, tech, reason, sentence) => {
    const { crawlerVerdict } = await crawlerLib();
    expect(crawlerVerdict(tech, { wordCount: 600 }, parts())).toEqual({ compared: false, reason, sentence, label: "not compared", kind: "neutral", share: null });
  });

  it("reads the word share and the JSON-LD types only, not headings or links (M5)", async () => {
    const { crawlerVerdict } = await crawlerLib();
    const verdict = (raw, rendered, p = parts()) => {
      const v = crawlerVerdict(techOf({}, { wordCount: raw }), { wordCount: rendered }, p);
      return [v.label, v.kind];
    };
    expect(verdict(0, 0)).toEqual(["no text to compare", "neutral"]);
    expect(verdict(50, 0)).toEqual(["no text to compare", "neutral"]);
    expect(verdict(100, 600)).toEqual(["much of the text needs JavaScript", "warn"]);
    expect(verdict(500, 600)).toEqual(["partly built by JavaScript", "info"]);
    expect(verdict(590, 600, parts(["Product"]))).toEqual(["partly built by JavaScript", "info"]);
    // A consent banner's heading doesn't move the tag.
    expect(verdict(590, 600)).toEqual(["mostly in the server HTML", "good"]);
    expect(verdict(700, 600, null)).toEqual(["mostly in the server HTML", "good"]);
    // Exactly 70% is js-content's line: not "much", as Fix this first then has no js-content.
    expect(crawlerVerdict(techOf({}, { wordCount: 420 }), { wordCount: 600 }, null))
      .toEqual({ compared: true, label: "partly built by JavaScript", kind: "info", share: 0.7 });
  });

  it("typeList names each type once, at most 5, then how many more", async () => {
    const { typeList } = await crawlerLib();
    expect(typeList(["Offer", "Offer", "Product", "Offer"])).toBe("Offer, Product");
    expect(typeList(["A", "B", "C", "D", "E"])).toBe("A, B, C, D, E");
    expect(typeList(["A", "B", "C", "D", "E", "F"])).toBe("A, B, C, D, E and 1 more");
  });

  it("crawlerTargets marks at most 200, the overlay's limit (m5), and nothing that wasn't compared", async () => {
    const { crawlerTargets } = await crawlerLib();
    const added = Array.from({ length: 250 }, (_, i) => ({ index: i, level: 2, text: `Kop ${i}` }));
    const targets = crawlerTargets({ headings: { comparable: true, added } }, "headings");
    expect(targets).toHaveLength(200);
    expect(targets[0]).toEqual({ kind: "heading", index: 0, level: 2, text: "Kop 0" });
    expect(crawlerTargets({ headings: { comparable: false, reason: "x", added } }, "headings")).toEqual([]);
  });

  it("jsShare is the server's words over the tab's, or null without words in the tab", async () => {
    const { jsShare } = await crawlerLib();
    expect(jsShare({ wordCount: 150 }, { wordCount: 600 })).toBe(0.25);
    expect(jsShare({ wordCount: 150 }, { wordCount: 0 })).toBeNull();
    expect(jsShare({ wordCount: 150 }, null)).toBeNull();
  });
});

describe("lib/crawler-families.js: which crawlers run JavaScript, dated, with their sources (m14)", () => {
  it("has the four lines, each with its source, checked on 7 December 2026", async () => {
    const { CRAWLER_FAMILIES, CRAWLERS_CHECKED } = await familiesLib();
    expect(CRAWLERS_CHECKED).toBe("2026-12-07");
    expect(CRAWLER_FAMILIES.map((f) => f.line)).toEqual([
      "Google Search: runs JavaScript and indexes the rendered page, but rendering can wait in a queue.",
      "Bing (2018): “generally able to render JavaScript”, though not every framework.",
      "Applebot: “may render the content of your website within a browser”.",
      "OpenAI, Anthropic and Perplexity crawlers: their documentation doesn't say. Tests by others (Vercel, December 2024) found that OpenAI's, Anthropic's and Perplexity's crawlers didn't run JavaScript."
    ]);
    expect(CRAWLER_FAMILIES.map((f) => f.sourceUrl)).toEqual([
      "https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics",
      "https://blogs.bing.com/webmaster/october-2018/bingbot-Series-JavaScript,-Dynamic-Rendering,-and-Cloaking-Oh-My",
      "https://support.apple.com/en-us/119829",
      "https://vercel.com/blog/the-rise-of-the-ai-crawler"
    ]);
    for (const f of CRAWLER_FAMILIES) expect(f.sourceName).toMatch(/\S/);
  });

  it("names the bots Vercel tested, for the AI products card", async () => {
    const { VERCEL_TEST } = await familiesLib();
    expect(VERCEL_TEST).toMatchObject({ by: "Vercel", when: "December 2024", url: "https://vercel.com/blog/the-rise-of-the-ai-crawler" });
    expect(VERCEL_TEST.noJavaScript).toEqual(["OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Meta-ExternalAgent", "Bytespider", "PerplexityBot"]);
  });
});
