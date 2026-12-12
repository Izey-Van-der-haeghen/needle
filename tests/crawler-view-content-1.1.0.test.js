// Step 7 of 1.1.0, X1: the server HTML read by lib/crawler-view.js against the same HTML read by the real
// content.js (tests/helpers/content-harness.js). With no script run the two are one page, so nothing may be
// listed as "only after JavaScript" (the crawler-view review's test 1, the strongest guard against false
// alarms). Then a script's additions are listed, and the popup's crosshair finds each of them on the page.
// The review's M3: a heading part the tab doesn't draw (display:none) is still the server's heading.
// The DOMParser is a jsdom window's, as the popup's is the browser's.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { loadContentScript, html } from "./helpers/content-harness.js";

const crawlerLib = () => import("../lib/crawler-view.js");
const PAGES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures/pages");
const DOMParserImpl = new JSDOM("").window.DOMParser;
// Where each fixture says it belongs (its <base> and relative links need it); the harness's own address otherwise.
const ADDRESS = { "edge-cases-fr-be.html": "https://www.example.be/fr-be/atelier/velo/" };
const URL_ = "https://www.example.be/nl-be/page/";

const opened = [];
afterEach(() => { while (opened.length) opened.pop().window.close(); });
async function inTab(page, url = URL_, options = {}) {
  const loaded = await loadContentScript(page, { url, ...options });
  opened.push(loaded);
  return loaded;
}

describe("the same HTML in the tab and from the server: nothing is only after JavaScript", () => {
  const files = readdirSync(PAGES).filter((f) => f.endsWith(".html")).sort();

  it("covers every page fixture", () => {
    expect(files).toEqual(["edge-cases-fr-be.html", "landing-nl-be.html", "nearly-empty.html"]);
  });

  it.each(files)("%s", async (file) => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const page = readFileSync(path.join(PAGES, file), "utf8");
    const url = ADDRESS[file] || URL_;
    const onpage = await (await inTab(page, url)).send({ type: "ANALYZE_ONPAGE" });
    const view = serverView(page, url, { DOMParserImpl });
    // Not vacuous: both sides read the same headings, links and JSON-LD blocks.
    expect(view.headingCount).toBe(onpage.headings.length);
    expect(view.linkCount).toBe(onpage.links.details.length);
    expect(jsOnlyParts(view, onpage)).toEqual({
      headings: { comparable: true, added: [] },
      links: { comparable: true, added: [] },
      types: { comparable: true, added: [], removed: [] }
    });
  });

  it("the fixtures hold headings, links and JSON-LD types to compare", async () => {
    const { serverView } = await crawlerLib();
    const views = readdirSync(PAGES).filter((f) => f.endsWith(".html"))
      .map((f) => serverView(readFileSync(path.join(PAGES, f), "utf8"), ADDRESS[f] || URL_, { DOMParserImpl }));
    expect(views.reduce((n, v) => n + v.headingCount, 0)).toBeGreaterThan(5);
    expect(views.reduce((n, v) => n + v.linkCount, 0)).toBeGreaterThan(5);
    expect(views.reduce((n, v) => n + v.types.length, 0)).toBeGreaterThan(0);
  });

  it("a JSON-LD block nested deeper than content.js reads is invalid on both sides: its type is in neither list", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    let deep = {};
    for (let i = 0; i < 70; i++) deep = { a: deep };
    const page = html("<h1>Fietsen</h1>", `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", deep })}</script>`);
    const onpage = await (await inTab(page)).send({ type: "ANALYZE_ONPAGE" });
    expect(onpage.schema.map((s) => s.type)).toEqual(["Invalid JSON"]);
    const view = serverView(page, URL_, { DOMParserImpl });
    expect(view.invalidJsonLd).toBe(1);
    expect(jsOnlyParts(view, onpage).types).toEqual({ comparable: true, added: [], removed: [] });
  });

  it("a <base href> that a head <noscript><img> pushed into <body> counts on both sides (m3)", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const page = html('<a href="fiets/">Fiets</a>', '<noscript><img src="/pixel.gif"></noscript><base href="https://cdn.example.be/nl/">');
    const onpage = await (await inTab(page)).send({ type: "ANALYZE_ONPAGE" });
    expect(onpage.links.details[0].href).toBe("https://cdn.example.be/nl/fiets/");
    expect(jsOnlyParts(serverView(page, URL_, { DOMParserImpl }), onpage).links).toEqual({ comparable: true, added: [] });
  });
});

describe("what a script adds is listed, and the crosshair finds it on the page", () => {
  it("lists an added H2, link and Product; each target is the tab's own item and HIGHLIGHT finds it", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const page = html('<h1>Fietsen</h1><p>Wij herstellen fietsen.</p><a href="/nl-be/contact/">Contact</a>',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization"}</script>');
    const loaded = await inTab(page);
    // What a script does after load: a price section, a link to it and Product markup.
    const doc = loaded.document;
    doc.body.insertAdjacentHTML("beforeend", '<h2>Prijzen</h2><a href="/nl-be/prijzen/?utm_source=app">Alle prijzen</a>');
    const script = doc.createElement("script");
    script.type = "application/ld+json";
    script.textContent = '{"@context":"https://schema.org","@type":"Product","name":"Fiets"}';
    doc.head.append(script);
    const onpage = await loaded.send({ type: "ANALYZE_ONPAGE" });
    const parts = jsOnlyParts(serverView(page, URL_, { DOMParserImpl }), onpage);
    expect(parts.headings.added).toEqual([{ index: 1, level: 2, text: "Prijzen" }]);
    expect(parts.links.added).toEqual([{ index: 1, href: "https://www.example.be/nl-be/prijzen/?utm_source=app", text: "Alle prijzen", internal: true }]);
    expect(parts.types).toEqual({ comparable: true, added: ["Product"], removed: [] });
    // The index is the tab's: the popup's crosshair and "Show on page" send these targets.
    const h = parts.headings.added[0];
    expect(onpage.headings[h.index]).toMatchObject({ level: 2, text: "Prijzen" });
    expect(await loaded.send({ type: "HIGHLIGHT", target: { kind: "heading", index: h.index, level: h.level, text: h.text } })).toMatchObject({ ok: true });
    const l = parts.links.added[0];
    expect(onpage.links.details[l.index].href).toBe(l.href);
    expect(await loaded.send({ type: "HIGHLIGHT", target: { kind: "link", index: l.index, href: l.href } })).toMatchObject({ ok: true });
  });

  it("a heading part the tab doesn't draw (display:none) still pairs with the server's heading (M3)", async () => {
    const { serverView, jsOnlyParts } = await crawlerLib();
    const page = html('<h1>Fietsen</h1><h2>Vergelijk <span class="hide-mobile">abonnementen</span></h2>', "<style>.hide-mobile { display: none }</style>");
    // Chrome's checkVisibility, which jsdom lacks: content.js then leaves the hidden part out, as Chrome does.
    const setup = (window) => {
      window.Element.prototype.checkVisibility = function checkVisibility() { return window.getComputedStyle(this).display !== "none"; };
    };
    const onpage = await (await inTab(page, URL_, { setup })).send({ type: "ANALYZE_ONPAGE" });
    expect(onpage.headings.map((h) => h.text)).toEqual(["Fietsen", "Vergelijk"]);
    expect(jsOnlyParts(serverView(page, URL_, { DOMParserImpl }), onpage).headings).toEqual({ comparable: true, added: [] });
  });
});
