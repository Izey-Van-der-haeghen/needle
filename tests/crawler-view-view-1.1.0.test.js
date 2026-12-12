// @vitest-environment jsdom
// Step 7 of 1.1.0, X1: the crawler card (lib/views/crawler-view.js) and its report section (lib/export.js),
// drawn from lib/crawler-view.js's model. Every text in it may be page text: the server HTML's text and
// headings, the tab's headings, link texts and addresses, and JSON-LD types. Each is drawn as text, cut to
// its cap. Ids carry the cv- prefix (the review's m6), status is a word with ✓ ! ✗ where it has one.
// The new modules are loaded inside each test, so on a tree without them each test fails on its own.
import { describe, it, expect } from "vitest";
import { buildHtmlReport } from "../lib/export.js";

const crawlerLib = () => import("../lib/crawler-view.js");
const viewLib = () => import("../lib/views/crawler-view.js");

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const URL_ = "https://www.example.be/nl/fietsen/";
const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 3h4v4"/></svg>';
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const parse = (html) => { const el = document.createElement("div"); el.innerHTML = html; return el; };
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

/** A server HTML and a page in the tab whose every text is the attempt, and the tab has more of everything. */
async function hostileModel({ rendered = { wordCount: 600, headings: 2, links: 1, schema: 1, htmlLen: 900 } } = {}) {
  const { serverView, crawlerModel } = await crawlerLib();
  const server = `<!DOCTYPE html><html><head><title>${esc(PAYLOAD)}</title>
    <script type="application/ld+json">${JSON.stringify({ "@type": `${PAYLOAD}Server` }).replace(/</g, "\\u003c")}</script></head>
    <body><h1>${esc(PAYLOAD)}</h1><p>${esc(PAYLOAD)} tekst</p></body></html>`;
  const view = serverView(server, URL_);
  const tech = { status: 200, finalUrl: URL_, redirected: false, headers: {}, raw: { robots: "", canonical: "", wordCount: 5, headings: 1, links: 0, schema: 1, htmlLen: 300, htmlSnippet: server.slice(0, 5000), challenge: false, view } };
  const onpage = { url: URL_, title: "Fietsen", headings: [{ level: 1, text: PAYLOAD }, { level: 2, text: `${PAYLOAD}Prijzen` }],
    links: { details: [{ index: 0, href: `${URL_}?q=${PAYLOAD}`, text: PAYLOAD, internal: true }] },
    schema: [{ type: `${PAYLOAD}Product`, raw: {} }, { type: `${PAYLOAD}${"<".repeat(5000)}`, raw: {} }] };
  return { model: crawlerModel({ tech, rendered, onpage }), tech, onpage, rendered };
}

describe("lib/views/crawler-view.js: the card", () => {
  it("draws every page text as text: the folds hold the attempt, and nothing is made of it", async () => {
    const { crawlerViewHtml } = await viewLib();
    const { model } = await hostileModel();
    const root = parse(crawlerViewHtml(model, { externalIcon: ICON }));
    expect(injected(root)).toEqual([]);
    for (const id of ["cv-headings", "cv-links", "cv-types"]) expect(root.querySelector(`#${id}`)?.textContent, id).toContain(MARK);
    expect(root.querySelector('pre[aria-label="Server HTML as text"]').textContent).toContain(MARK);
    // The data-highlight JSON survives the attribute as it was.
    const target = JSON.parse(root.querySelector("#cv-headings button.locate").dataset.highlight);
    expect(target).toEqual({ kind: "heading", index: 1, level: 2, text: `${PAYLOAD}Prijzen` });
    // A type is cut at 100 characters.
    expect(root.querySelector("#cv-types").textContent).not.toContain("<".repeat(101));
    // Only cv- ids, each once.
    const ids = [...root.querySelectorAll("[id]")].map((el) => el.id);
    for (const id of ids) expect(id).toMatch(/^(crawler-card|cv-)/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("draws at most 30 headings and 20 links, then says how many more, and caps Show on page at 200", async () => {
    const { serverView, crawlerModel } = await crawlerLib();
    const { crawlerViewHtml } = await viewLib();
    const view = serverView("<!DOCTYPE html><html><body><p>Een</p></body></html>", URL_);
    const onpage = { url: URL_, title: "x", headings: Array.from({ length: 250 }, (_, i) => ({ level: 2, text: `Kop ${i}` })),
      links: { details: Array.from({ length: 250 }, (_, i) => ({ index: i, href: `${URL_}${i}/`, text: `L${i}`, internal: i % 2 === 0 })) }, schema: [] };
    const tech = { status: 200, finalUrl: URL_, redirected: false, headers: {}, raw: { wordCount: 1, headings: 0, links: 0, schema: 0, htmlLen: 10, htmlSnippet: "", challenge: false, view } };
    const root = parse(crawlerViewHtml(crawlerModel({ tech, rendered: { wordCount: 600, headings: 250, links: 250, schema: 0, htmlLen: 9000 }, onpage }), { externalIcon: ICON }));
    expect(root.querySelectorAll("#cv-headings button.locate")).toHaveLength(30);
    expect(root.querySelector("#cv-headings").textContent).toContain("…and 220 more");
    expect(root.querySelectorAll("#cv-links button.locate")).toHaveLength(20);
    expect(root.querySelector("#cv-links").textContent).toContain("…and 230 more");
    expect(root.querySelector("#cv-links summary").textContent).toBe("Links only after JavaScript (250, 125 internal)");
    expect(root.querySelector("#cv-show-headings").textContent).toBe("Show the first 200 on page");
    expect(root.querySelector("#cv-show-links").textContent).toBe("Show the first 200 on page");
  });

  it("not compared: the reason instead of the lists; the table and the first 5 KB stay", async () => {
    const { crawlerModel } = await crawlerLib();
    const { crawlerViewHtml } = await viewLib();
    const { tech, onpage, rendered } = await hostileModel();
    const root = parse(crawlerViewHtml(crawlerModel({ tech: { ...tech, redirected: true }, rendered, onpage }), { externalIcon: ICON }));
    expect(root.querySelector("summary .tag").textContent).toBe("not compared");
    expect(root.textContent).toContain("This address redirects, so the server sent another page. Open the final address to compare.");
    expect(root.querySelector("table.data-table")).not.toBeNull();
    expect(root.querySelector('pre[aria-label="Server HTML"]')).not.toBeNull();
    for (const id of ["cv-headings", "cv-links", "cv-types"]) expect(root.querySelector(`#${id}`), id).toBeNull();
    expect(injected(root)).toEqual([]);
  });

  it("without the page in the tab: the table, and a word that the lists need it", async () => {
    const { crawlerModel } = await crawlerLib();
    const { crawlerViewHtml } = await viewLib();
    const { tech, rendered } = await hostileModel();
    const root = parse(crawlerViewHtml(crawlerModel({ tech, rendered, onpage: null }), { externalIcon: ICON }));
    expect(root.textContent).toContain("The lists need the page itself; see the On-page tab.");
    expect(root.querySelector("#cv-headings")).toBeNull();
  });

  it("without a server view (a result saved before, or no DOMParser): the table only", async () => {
    const { crawlerModel } = await crawlerLib();
    const { crawlerViewHtml } = await viewLib();
    const { tech, rendered, onpage } = await hostileModel();
    const root = parse(crawlerViewHtml(crawlerModel({ tech: { ...tech, raw: { ...tech.raw, view: undefined } }, rendered, onpage }), { externalIcon: ICON }));
    expect(root.querySelector("table.data-table")).not.toBeNull();
    expect(root.querySelector(".cv-lines")).toBeNull();
    expect(root.querySelector("#cv-headings")).toBeNull();
    expect(root.querySelector('pre[aria-label="Server HTML as text"]')).toBeNull();
  });
});

describe("the card's branches", () => {
  /** The card for a server HTML and a page in the tab, with the words given on each side. */
  async function card({ server = "<p>Een fiets</p>", head = "", onpage = {}, words = [600, 600], tech = {} } = {}) {
    const { serverView, crawlerModel } = await crawlerLib();
    const { crawlerViewHtml } = await viewLib();
    const page = `<!DOCTYPE html><html><head>${head}</head><body>${server}</body></html>`;
    const view = serverView(page, URL_);
    const t = { status: 200, finalUrl: URL_, redirected: false, headers: {}, raw: { wordCount: words[0], headings: 0, links: 0, schema: 0, htmlLen: page.length, htmlSnippet: "", challenge: false, view }, ...tech };
    const tab = { url: URL_, title: "Fietsen", headings: [], links: { details: [] }, schema: [], ...onpage };
    return parse(crawlerViewHtml(crawlerModel({ tech: t, rendered: { wordCount: words[1], headings: 0, links: 0, schema: 0, htmlLen: 900 }, onpage: tab }), { externalIcon: ICON }));
  }
  const line = (root, k) => [...root.querySelectorAll(".cv-lines .row")].find((r) => r.querySelector(".k").textContent === k).querySelector(".v");
  const ld = (type) => `<script type="application/ld+json">${JSON.stringify({ "@type": type })}</script>`;

  it("JSON-LD: \"none on the page\" without types on either side, a ✓ when the tab's are all in the server HTML", async () => {
    const none = line(await card(), "JSON-LD types");
    expect(none.querySelector(".tag")).toBeNull();
    expect(none.textContent).toBe("none on the page");
    const same = line(await card({ head: ld("Organization"), onpage: { schema: [{ type: "Organization", raw: {} }] } }), "JSON-LD types");
    expect(same.querySelector(".tag.good").textContent).toContain("all in the server HTML");
    // The server HTML has three Offers and the tab one: that one is in the server HTML too.
    const offers = `<script type="application/ld+json">${JSON.stringify({ "@graph": [{ "@type": "Offer" }, { "@type": "Offer" }, { "@type": "Offer" }] })}</script>`;
    const fewer = line(await card({ head: offers, onpage: { schema: [{ type: "Offer", raw: {} }] } }), "JSON-LD types");
    expect(fewer.querySelector(".tag.good").textContent).toContain("all in the server HTML");
  });

  it("types only in the server HTML: their own fold, which says so, without Google's note", async () => {
    const root = await card({ head: ld("WebSite") });
    const fold = root.querySelector("#cv-types");
    expect(fold.querySelector("summary").textContent).toBe("JSON-LD types only in the server HTML (1)");
    expect(fold.textContent).not.toContain("Google reads structured data");
  });

  it("Offer alone brings Google's Shopping sentence too, and a long type name wraps", async () => {
    const root = await card({ onpage: { schema: [{ type: "Offer", raw: {} }, { type: "X".repeat(100), raw: {} }] } });
    const fold = root.querySelector("#cv-types");
    expect(fold.textContent).toContain("“dynamically-generated markup can make Shopping crawls less frequent and less reliable.”");
    for (const p of fold.querySelectorAll("p.mono")) expect(p.classList.contains("wrap-anywhere")).toBe(true);
  });

  it("the notice \"Much of the text needs JavaScript\" shows under 70% of the words, not at 70%", async () => {
    const NOTICE = "Much of the text needs JavaScript";
    expect((await card({ words: [419, 600] })).querySelector(".notice strong")?.textContent).toBe(NOTICE);
    expect((await card({ words: [420, 600] })).querySelector(".notice")).toBeNull();
  });

  it("not compared: no crawler fold and no footnote, as there are no lists", async () => {
    const root = await card({ tech: { status: 404 } });
    expect(root.querySelector("summary .tag").textContent).toContain("not compared");
    expect(root.querySelector("#cv-crawlers")).toBeNull();
    expect(root.textContent).not.toContain("Parts the site shows only to you");
    const compared = await card();
    expect(compared.querySelector("#cv-crawlers")).not.toBeNull();
    expect(compared.textContent).toContain("Parts the site shows only to you");
  });

  it("the server text says when it is cut at 20,000 characters, and only then", async () => {
    expect((await card({ server: `<p>${"fiets ".repeat(5000)}</p>` })).querySelector("#cv-text").textContent).toContain("First 20,000 characters.");
    expect((await card()).querySelector("#cv-text").textContent).not.toContain("First 20,000 characters.");
  });

  it("Show on page names the number up to the overlay's 200, and \"the first 200\" past it", async () => {
    const { crawlerShowLabel } = await viewLib();
    expect(crawlerShowLabel(1)).toBe("Show 1 on page");
    expect(crawlerShowLabel(200)).toBe("Show 200 on page");
    expect(crawlerShowLabel(201)).toBe("Show the first 200 on page");
  });
});

describe("the report's section", () => {
  it("draws the verdict, the counts, the first 30 headings, the types and the links' count, all as text", async () => {
    const { tech, onpage, rendered } = await hostileModel();
    const doc = new DOMParser().parseFromString(buildHtmlReport({ url: URL_, onpage: { ...onpage, hreflang: [], images: [], og: {}, twitter: {} }, technical: { ...tech, robotsTxt: { ok: false, status: 404, sitemaps: [] }, sitemap: { ok: false, status: 404, reason: "not found" } },
      rendered, geo: null, offpage: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: new Date(2026, 11, 12, 12) }), "text/html");
    const section = doc.getElementById("crawler-view");
    expect(section.querySelector("h3").textContent).toBe("What crawlers without JavaScript get");
    expect(section.textContent).toContain("much of the text needs JavaScript");
    expect(section.textContent).toContain(`H2 ${PAYLOAD}Prijzen`);
    expect(section.textContent).toContain(`${PAYLOAD}Product`);
    expect(section.textContent).toContain("Links only after JavaScript: 1");
    expect(section.textContent).not.toContain("<".repeat(101));
    expect([...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)]).toEqual([]);
  });

  it("lists the first 30 headings only after JavaScript, then how many more", async () => {
    const { serverView } = await crawlerLib();
    const { crawlerReportHtml } = await viewLib();
    const view = serverView("<!DOCTYPE html><html><body><p>Een</p></body></html>", URL_);
    const onpage = { url: URL_, title: "x", headings: Array.from({ length: 31 }, (_, i) => ({ level: 2, text: `Kop ${i}` })), links: { details: [] }, schema: [] };
    const technical = { status: 200, finalUrl: URL_, redirected: false, headers: {}, raw: { wordCount: 1, headings: 0, links: 0, schema: 0, htmlLen: 10, htmlSnippet: "", challenge: false, view } };
    const h = { esc: (v) => esc(String(v)), tag: (label) => `<span>${esc(label)}</span>`, kvTable: () => "<table></table>" };
    const section = parse(crawlerReportHtml({ technical, rendered: { wordCount: 600 }, onpage }, h));
    expect(section.querySelectorAll("ul.code li")).toHaveLength(30);
    expect(section.textContent).toContain("Kop 29");
    expect(section.textContent).not.toContain("Kop 30");
    expect(section.textContent).toContain("…and 1 more");
  });

  it("is empty without the page after JavaScript", async () => {
    const { tech, onpage } = await hostileModel();
    const doc = new DOMParser().parseFromString(buildHtmlReport({ url: URL_, onpage: { ...onpage, hreflang: [], images: [], og: {}, twitter: {} }, technical: { ...tech, robotsTxt: { ok: false, status: 404, sitemaps: [] }, sitemap: { ok: false, status: 404, reason: "not found" } },
      geo: null, offpage: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: new Date(2026, 11, 12, 12) }), "text/html");
    expect(doc.getElementById("crawler-view")).toBeNull();
  });
});

describe("the hostile report: the crawler section and js-content from the hostile page and server", () => {
  it("draws the attempt as text, and js-content names the 1 MB JSON-LD type cut at 100 characters (M6)", async () => {
    const { hostileReport } = await import("./helpers/hostile-page.js");
    const doc = await hostileReport();
    const section = doc.getElementById("crawler-view");
    expect(section.textContent).toContain(PAYLOAD);
    expect([...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)]).toEqual([]);
    const why = [...doc.querySelectorAll("#fix-first li p.muted")].map((p) => p.textContent).find((t) => t.includes("Only after JavaScript:"));
    expect(why).toContain(`${PAYLOAD}${"x".repeat(100 - [...PAYLOAD].length)}`);
    expect(why).not.toContain("x".repeat(101));
    expect(why.length).toBeLessThan(2000);
  });
});
