// Step 10 of 1.1.0, X11 step a: content.js lists the favicons a page declares, as `icons` next to `og`.
// Google reads rel="icon", also "shortcut icon" ("For historical reasons, we also support shortcut icon"),
// and the popup shows one of them in the Google preview. apple-touch-icon and apple-touch-icon-precomposed
// are listed too; mask-icon and manifest are not favicons. Every value is page text: at most 10 links, each
// address cut at 500 code points and marked when it was, rel, sizes and type cut at 60. A hostile address
// comes back as text: the popup decides what it may load (tests/popup-site-name-1.1.0.test.js).
import { describe, it, expect } from "vitest";
import { analyze, html } from "./helpers/content-harness.js";
import { siteNameSignals, displaySiteName, siteModel } from "../lib/site-name.js";
import { siteBlockHtml, serpSiteHtml, siteReportRows } from "../lib/views/serp-preview.js";
import { LOCAL_NOT_LOADED } from "../lib/export.js";
import { escapeHtml } from "../lib/popup-helpers.js";

const URL_ = "https://www.riverside.example/fietsen/herstelling/";
const read = (head, body = "<h1>Fietsherstelling</h1>") => analyze(html(body, head), { url: URL_ });
/** A lone surrogate: half of a character, what a cut in UTF-16 units leaves. */
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("icons: the favicons a page declares", () => {
  it("lists rel icon, shortcut icon, apple-touch-icon and apple-touch-icon-precomposed, in page order; not mask-icon or manifest", async () => {
    const res = await read(`
      <link rel="stylesheet" href="/site.css">
      <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
      <link rel="SHORTCUT ICON" href="/favicon.ico">
      <link rel="mask-icon" href="/mask.svg" color="#000000">
      <link rel="apple-touch-icon" href="/apple.png" sizes="180x180">
      <link rel="manifest" href="/site.webmanifest">
      <link rel="apple-touch-icon-precomposed" href="/apple-pre.png">
      <link rel="alternate icon" href="/old.ico">
      <link rel="iconic" href="/not-an-icon.png">`);
    expect(res.icons.map((i) => [i.rel, i.href])).toEqual([
      ["icon", "https://www.riverside.example/favicon-32.png"],
      ["shortcut icon", "https://www.riverside.example/favicon.ico"],
      ["apple-touch-icon", "https://www.riverside.example/apple.png"],
      ["apple-touch-icon-precomposed", "https://www.riverside.example/apple-pre.png"],
      ["alternate icon", "https://www.riverside.example/old.ico"]
    ]);
    expect(res.icons[0]).toEqual({ rel: "icon", href: "https://www.riverside.example/favicon-32.png", sizes: "32x32", type: "image/png", inHead: true, hrefCut: false });
    expect(res.icons[2]).toMatchObject({ sizes: "180x180", type: "" });
  });

  it("rel is split on any ASCII whitespace, as HTML does: tabs and newlines too", async () => {
    const res = await read('<link rel="shortcut\ticon" href="/tab.ico"><link rel="shortcut\nicon" href="/newline.ico">');
    expect(res.icons.map((i) => [i.rel, i.href])).toEqual([
      ["shortcut icon", "https://www.riverside.example/tab.ico"],
      ["shortcut icon", "https://www.riverside.example/newline.ico"]
    ]);
  });

  it("resolves an address against <base href>, as the browser and Google do", async () => {
    const res = await read('<base href="https://cdn.riverside.example/assets/"><link rel="icon" href="fav.png">');
    expect(res.icons[0].href).toBe("https://cdn.riverside.example/assets/fav.png");
  });

  it("a link in <body> is listed, with inHead false", async () => {
    const res = await read("", '<h1>Fietsherstelling</h1><link rel="icon" href="/body.png">');
    expect(res.icons).toEqual([{ rel: "icon", href: "https://www.riverside.example/body.png", sizes: "", type: "", inHead: false, hrefCut: false }]);
  });

  it("a link without an address is left out: an empty href is the page itself, not an icon", async () => {
    const res = await read('<link rel="icon" href=""><link rel="icon" href="  "><link rel="icon">');
    expect(res.icons).toEqual([]);
  });

  it("a page without icons gives an empty list", async () => {
    expect((await read("")).icons).toEqual([]);
  });
});

describe("icons: page text, capped", () => {
  it("at most 10 links, the first ten", async () => {
    const res = await read(Array.from({ length: 12 }, (_, i) => `<link rel="icon" href="/i${i}.png">`).join(""));
    expect(res.icons).toHaveLength(10);
    expect(res.icons.at(-1).href).toBe("https://www.riverside.example/i9.png");
  });

  it("the cap counts icons only: other links before them (a WordPress head) don't push them out", async () => {
    const others = Array.from({ length: 12 }, (_, i) => `<link rel="${i % 2 ? "preload" : "stylesheet"}" href="/s${i}.css">`).join("");
    const res = await read(`${others}<link rel="https://api.w.org/" href="/wp-json/"><link rel="icon" href="/site-icon.png">`);
    expect(res.icons.map((i) => i.href)).toEqual(["https://www.riverside.example/site-icon.png"]);
  });

  it("an address over 500 code points is cut and marked, so the popup never loads it", async () => {
    const res = await read(`<link rel="icon" href="/${"a".repeat(600)}.png"><link rel="icon" href="/short.png">`);
    expect(res.icons[0].href).toHaveLength(500);
    expect(res.icons[0].href.startsWith("https://www.riverside.example/aaa")).toBe(true);
    expect(res.icons[0].hrefCut).toBe(true);
    expect(res.icons[1].hrefCut).toBe(false);
  });

  it("javascript: and a 100 KB data: address come back as text, the long one cut", async () => {
    const data = `data:image/png;base64,${"A".repeat(100 * 1024)}`;
    const res = await read(`<link rel="icon" href="javascript:alert(1)"><link rel="icon" href="${data}">`);
    expect(res.icons[0]).toMatchObject({ href: "javascript:alert(1)", hrefCut: false });
    expect(res.icons[1].href).toBe(data.slice(0, 500));
    expect(res.icons[1].hrefCut).toBe(true);
  });

  it("rel, sizes and type with markup are cut at 60 code points, never inside a character", async () => {
    const markup = `"><img src=x onerror=1 data-needle-xss>`;
    const res = await read(`<link rel="icon ${"😀".repeat(80)}" href="/a.png" sizes='${markup}${"9".repeat(80)}' type='${markup}${"é".repeat(80)}'>`);
    const [icon] = res.icons;
    expect([...icon.rel]).toHaveLength(60);
    expect(icon.rel.startsWith("icon 😀")).toBe(true);
    expect(LONE.test(icon.rel)).toBe(false);
    expect([...icon.sizes]).toHaveLength(60);
    expect(icon.sizes.startsWith(markup)).toBe(true);
    expect([...icon.type]).toHaveLength(60);
  });

  it("an address that doesn't parse comes back as written, cut, never inside a character", async () => {
    const res = await read(`<link rel="icon" href="http://[${"😀".repeat(600)}">`);
    const [icon] = res.icons;
    expect([...icon.href]).toHaveLength(500);
    expect(icon.hrefCut).toBe(true);
    expect(LONE.test(icon.href)).toBe(false);
  });
});

describe("a long inline data: favicon, from the page to the fold and the report", () => {
  it("is a data: address Google can't fetch: no image, and its base64 shown nowhere", async () => {
    const data = `data:image/png;base64,${"iVBORw0KGgo".repeat(200)}`;
    const res = await read(`<link rel="icon" href="${data}">`);
    expect(res.icons[0].hrefCut).toBe(true);
    const m = siteModel({ onpage: { ...res, url: "https://www.riverside.example/" }, mayLoad: () => true });
    expect(m.icon.load).toBe("data");
    const fold = siteBlockHtml(m, { localNote: LOCAL_NOT_LOADED });
    expect(fold).toContain("a data: address, not a file Google can fetch");
    expect(serpSiteHtml(m)).not.toContain("<img");
    const rows = siteReportRows({ onpage: { ...res, url: "https://www.riverside.example/" } }, { esc: escapeHtml, tag: (t) => t });
    expect(rows.find(([k]) => k === "Favicon")[1]).toContain("a data: address, not a file Google can fetch");
    for (const html of [fold, serpSiteHtml(m), ...rows.flat()]) expect(html).not.toContain("iVBORw0KGgo");
  });
});

describe("the site name the preview shows, as content.js reads the page", () => {
  it("WebSite structured data in an @graph comes before og:site_name", async () => {
    const graph = { "@context": "https://schema.org", "@graph": [{ "@type": "Organization", name: "Riverside NV" }, { "@type": "WebSite", name: "Riverside Bikes", alternateName: "RB" }] };
    const res = await read(`<script type="application/ld+json">${JSON.stringify(graph)}</script><meta property="og:site_name" content="Riverside">`);
    expect(displaySiteName(siteNameSignals(res), "riverside.example")).toEqual({ name: "Riverside Bikes", source: "website" });
  });

  it("og:site_name, with the spaces a template leaves around it", async () => {
    const res = await read('<meta property="og:site_name" content="\n   Riverside   \n">');
    expect(displaySiteName(siteNameSignals(res), "riverside.example")).toEqual({ name: "Riverside", source: "og" });
  });
});
