// @vitest-environment jsdom
// Step 10 of 1.1.0, X11 step a: the Google preview shows this page's favicon and site name, laid out as
// Google's results are (favicon, then the site name over the address), and a "Site name and favicon" fold
// under "Title in Google" says where each comes from. Google reads both from the home page: on a deeper
// page, what this page declares (or doesn't) is not Google's, so it never says "missing" there. Information
// only: no finding, no score. The favicon loads in the preview only from an address that is whole and on
// the web (a local one only when the page is local too, LOCAL_NOT_LOADED); an image that fails to show is a
// muted note. The report shows the same rows as text and never loads the favicon.
// Sources: https://developers.google.com/search/docs/appearance/favicon-in-search and
// https://developers.google.com/search/docs/appearance/site-names (checked 7 December 2026, serp-writers.md 2.5).
import { describe, it, expect } from "vitest";
import { displaySiteName, pickFavicon, isHomePage, siteModel } from "../lib/site-name.js";
import { serpPreviewHtml, siteBlockHtml } from "../lib/views/serp-preview.js";
import { buildHtmlReport, LOCAL_NOT_LOADED } from "../lib/export.js";
import { displayUrl } from "../lib/popup-helpers.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dev/preview/fixtures/riverside.json"), "utf8"));

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const parse = (h) => new DOMParser().parseFromString(`<!doctype html><body>${h}</body>`, "text/html").body;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };

const SITE = "https://www.riverside.example";
const DEEP = `${SITE}/fietsen/herstelling/`;
const HOME = `${SITE}/`;
const icon = (over = {}) => ({ rel: "icon", href: `${SITE}/favicon.png`, sizes: "", type: "", inHead: true, hrefCut: false, ...over });
const page = (over = {}) => ({ url: DEEP, title: "Fietsherstelling | Riverside", description: "", og: { siteName: "" }, schema: [], icons: [], ...over });
const website = (name, alternateName) => ({ type: "WebSite", raw: { "@type": "WebSite", name, ...(alternateName ? { alternateName } : {}) } });
const everywhere = () => true;
const model = (over, opts = {}) => siteModel({ onpage: page(over), mayLoad: everywhere, ...opts });
const block = (m, opts = {}) => parse(siteBlockHtml(m, { localNote: LOCAL_NOT_LOADED, ...opts }));
const rowOf = (root, label) => [...root.querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label);
const rowText = (root, label) => words(rowOf(root, label).querySelector(".v"));
const report = (url, onpage) => new DOMParser().parseFromString(buildHtmlReport({ url, onpage, technical: null, offpage: null, geo: null, health: null,
  verdict: null, theme: "light", version: "0.0.0", now: new Date(2027, 0, 15, 12) }), "text/html");
const preview = (m) => parse(serpPreviewHtml({ title: "Fietsherstelling", description: "Snel en goed.", site: m }));
/** LOCAL_NOT_LOADED as a note after the address. */
const LOCAL_NOTE = LOCAL_NOT_LOADED[0].toLowerCase() + LOCAL_NOT_LOADED.slice(1);

describe("the site name the preview shows", () => {
  it("WebSite structured data first, then og:site_name, else the host", () => {
    expect(displaySiteName({ websiteName: "Riverside Bikes", alternateNames: [], ogSiteName: "Riverside" }, "riverside.example")).toEqual({ name: "Riverside Bikes", source: "website" });
    expect(displaySiteName({ websiteName: "", alternateNames: ["RB"], ogSiteName: "Riverside" }, "riverside.example")).toEqual({ name: "Riverside", source: "og" });
    expect(displaySiteName({ websiteName: "", alternateNames: [], ogSiteName: "" }, "riverside.example")).toEqual({ name: "riverside.example", source: "host" });
  });

  it("the model: the host without www, readable, when the page declares none", () => {
    expect(model({}).name).toBe("riverside.example");
    expect(model({}).nameSource).toBe("host");
    expect(siteModel({ onpage: page({ url: "https://www.xn--bcher-kva.example/a/" }), mayLoad: everywhere }).host).toBe("bücher.example");
  });
});

describe("the home page is the root of the host", () => {
  it('"/" is the home page, with or without a query; any deeper path is not', () => {
    expect(isHomePage(HOME)).toBe(true);
    expect(isHomePage(`${SITE}/?lang=nl`)).toBe(true);
    expect(isHomePage(DEEP)).toBe(false);
    expect(isHomePage(`${SITE}/index.html`)).toBe(false);
    expect(isHomePage("not a url")).toBe(false);
  });
});

describe("pickFavicon: the icon the preview shows", () => {
  it("an icon in <head> before one in <body>", () => {
    expect(pickFavicon([icon({ href: `${SITE}/body.png`, inHead: false }), icon({ href: `${SITE}/head.png` })]).href).toBe(`${SITE}/head.png`);
  });

  it("a square declared size of 48 px or more first, then the first rel icon, then apple-touch-icon", () => {
    const small = icon({ href: `${SITE}/16.png`, sizes: "16x16" });
    const big = icon({ href: `${SITE}/192.png`, sizes: "16X16 192x192" });
    const wide = icon({ href: `${SITE}/wide.png`, sizes: "96x48" });
    const apple = icon({ rel: "apple-touch-icon", href: `${SITE}/apple.png`, sizes: "180x180" });
    expect(pickFavicon([small, wide, big]).href).toBe(`${SITE}/192.png`);
    expect(pickFavicon([wide, small]).href).toBe(`${SITE}/wide.png`);
    expect(pickFavicon([apple, small]).href).toBe(`${SITE}/apple.png`);
    expect(pickFavicon([icon({ rel: "apple-touch-icon", href: `${SITE}/a.png` }), small]).href).toBe(`${SITE}/16.png`);
    expect(pickFavicon([icon({ rel: "shortcut icon", href: `${SITE}/favicon.ico` })]).href).toBe(`${SITE}/favicon.ico`);
  });

  it("48 px is enough, 47 px is not; the size keyword's X may be upper case", () => {
    const plain = icon({ href: `${SITE}/plain.png` });
    const sized = (sizes) => icon({ href: `${SITE}/${sizes}.png`, sizes });
    expect(pickFavicon([plain, sized("48x48")]).href).toBe(`${SITE}/48x48.png`);
    expect(pickFavicon([plain, sized("64x64")]).href).toBe(`${SITE}/64x64.png`);
    expect(pickFavicon([plain, sized("192X192")]).href).toBe(`${SITE}/192X192.png`);
    expect(pickFavicon([plain, sized("47x47")]).href).toBe(`${SITE}/plain.png`);
  });

  it("none, or none with an address, gives null", () => {
    expect(pickFavicon([])).toBeNull();
    expect(pickFavicon(undefined)).toBeNull();
    expect(pickFavicon([icon({ href: "" })])).toBeNull();
  });
});

describe("the favicon in the preview: loaded only from a whole address on the web", () => {
  it("an address on the web loads, with alt=\"\" and no referrer", () => {
    const img = preview(model({ icons: [icon()] })).querySelector(".g-site img.g-favicon");
    expect(img.getAttribute("src")).toBe(`${SITE}/favicon.png`);
    expect(img.getAttribute("alt")).toBe("");
    expect(img.id).toBe("g-favicon");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("no image for a cut address, a local one, a data: or javascript: address, or after an error: the empty circle", () => {
    const local = siteModel({ onpage: page({ icons: [icon({ href: "http://192.168.1.1/favicon.ico" })] }), mayLoad: (src) => !src.includes("192.168") });
    const cases = [
      ["cut", model({ icons: [icon({ href: `${SITE}/${"a".repeat(467)}`, hrefCut: true })] })],
      ["local", local],
      ["data", model({ icons: [icon({ href: "data:image/png;base64,AAAA" })] })],
      ["not-web", model({ icons: [icon({ href: "javascript:alert(1)" })] })],
      ["load", model({ icons: [icon()] }, { failed: true })],
      [undefined, model({})]
    ];
    for (const [load, m] of cases) {
      expect(m.icon?.load, load).toBe(load);
      const root = preview(m);
      expect(root.querySelector("img"), load).toBeNull();
      const none = root.querySelector(".g-site .g-favicon-none");
      expect(none.getAttribute("aria-hidden"), load).toBe("true");
    }
  });

  it("a data: address is a data: address also when content.js cut it (an inline PNG is often over 500 characters)", () => {
    const href = `data:image/png;base64,${"iVBORw0KGgo".repeat(60)}`.slice(0, 500);
    const m = model({ url: HOME, icons: [icon({ href, hrefCut: true })] });
    expect(m.icon.load).toBe("data");
    expect(preview(m).querySelector("img")).toBeNull();
    const root = block(m);
    expect(rowText(root, "Favicon")).toBe("a data: address, not a file Google can fetch");
    expect(root.textContent).not.toContain("iVBORw0KGgo");
  });

  it("a local icon loads when the audited page is local too (mayLoad decides)", () => {
    const m = siteModel({ onpage: page({ url: "http://192.168.1.1/admin/", icons: [icon({ href: "http://192.168.1.1/favicon.ico" })] }), mayLoad: () => true });
    expect(m.icon.load).toBe("load");
  });

  it("the site name sits above the address, then the title and the description", () => {
    const root = preview(model({ og: { siteName: "Riverside" } }));
    const box = root.querySelector('.serp-preview[role="group"][aria-label="Preview of the Google result"]');
    expect([...box.children].map((c) => c.className)).toEqual(["g-site", "g-title", "g-desc"]);
    expect(words(box.querySelector(".g-sitename"))).toBe("Riverside");
    expect(box.querySelector(".g-sitename bdi")).not.toBeNull();
    expect(words(box.querySelector(".g-crumbs"))).toBe("riverside.example › fietsen › herstelling");
  });

  it("the address line is text: a folder that decodes to markup stays text", () => {
    for (const [folder, text] of [["%3Cb%3Ex", "<b>x"], ["%3Cstyle%3E", "<style>"], ["%3Cplaintext%3E", "<plaintext>"]]) {
      const root = preview(model({ url: `${SITE}/${folder}/x/` }));
      const crumbs = root.querySelector(".g-crumbs");
      expect(crumbs.children.length, folder).toBe(0);
      expect(crumbs.textContent, folder).toBe(`riverside.example › ${text} › x`);
      expect([...root.querySelector(".serp-preview").children].map((c) => c.className), folder).toEqual(["g-site", "g-title", "g-desc"]);
    }
  });

  it("a missing title or description says so in the preview, as before", () => {
    const root = parse(serpPreviewHtml({ title: "", description: "", site: model({}) }));
    expect(root.querySelector(".g-title .missing").textContent).toBe("No title");
    expect(root.querySelector(".g-desc .missing").textContent).toBe("No description");
  });
});

describe("the fold: where the name and the favicon come from", () => {
  it("a deeper page that declares neither: Google reads the home page's, never \"missing\"", () => {
    const root = block(model({}));
    const d = root.querySelector("details#site-block");
    expect(d.dataset.fid).toBe("site-block");
    expect(d.open).toBe(false);
    expect(root.querySelector("summary#site-block-summary").hasAttribute("data-focus-fallback")).toBe(true);
    expect(rowText(root, "Site name")).toBe("not declared on this page; Google reads the home page's");
    expect(rowText(root, "Favicon")).toBe("not declared on this page; Google reads the home page's");
    expect(root.textContent).not.toMatch(/missing/i);
    expect(words(root.querySelector(".site-hint"))).toBe("Google picks the site name and favicon itself, from the home page. It may show other ones.");
  });

  it("a deeper page's closed fold says what this page declares, never as a warning", () => {
    const summary = (over) => {
      const s = block(model(over)).querySelector("summary");
      expect(s.querySelector(".tag.warn")).toBeNull();
      expect(s.querySelector(".tag.neutral")).not.toBeNull();
      return words(s);
    };
    expect(summary({})).toBe("Site name and favicon not declared on this page");
    expect(summary({ og: { siteName: "Riverside" } })).toBe("Site name and favicon site name from this page");
    expect(summary({ icons: [icon()] })).toBe("Site name and favicon favicon from this page");
    expect(summary({ schema: [website("Riverside Bikes")], icons: [icon()] })).toBe("Site name and favicon from this page");
  });

  it("a deeper page's own name and icon are this page's, not Google's", () => {
    const root = block(model({ schema: [website("Riverside Bikes")], icons: [icon()] }));
    expect(rowText(root, "Site name")).toBe("Riverside Bikes from WebSite structured data on this page; Google reads the home page's");
    expect(rowText(root, "Favicon")).toBe("https://www.riverside.example/favicon.png declared on this page; Google uses the home page's");
    const og = block(model({ og: { siteName: "Riverside" } }));
    expect(rowText(og, "Site name")).toBe("Riverside from og:site_name on this page; Google reads the home page's");
  });

  it("the home page: its own data is Google's, and a missing favicon says so with its symbol", () => {
    const none = block(model({ url: HOME }));
    expect(rowText(none, "Site name")).toBe("not set: Google may show riverside.example");
    expect(rowText(none, "Favicon")).toBe('missing no <link rel="icon"> on the home page');
    expect(none.querySelector(".row .tag.warn .tag-sym").textContent).toBe("!");
    expect(words(none.querySelector("summary"))).toBe("Site name and favicon no favicon");
    expect(words(none.querySelector(".site-hint"))).toBe("This is the home page, where Google reads them. Google picks the site name and favicon itself, and may show other ones.");
    const both = block(model({ url: HOME, schema: [website("Riverside Bikes")], icons: [icon()] }));
    expect(rowText(both, "Site name")).toBe("Riverside Bikes from WebSite structured data on the home page");
    expect(rowText(both, "Favicon")).toBe("https://www.riverside.example/favicon.png");
    expect(words(both.querySelector("summary"))).toBe("Site name and favicon favicon declared");
    const og = block(model({ url: HOME, og: { siteName: "Riverside" } }));
    expect(rowText(og, "Site name")).toBe("Riverside from og:site_name on the home page");
  });

  it("why an icon isn't shown, in words", () => {
    const local = siteModel({ onpage: page({ url: HOME, icons: [icon({ href: "http://192.168.1.1/favicon.ico" })] }), mayLoad: () => false });
    expect(rowText(block(local), "Favicon")).toBe(`http://192.168.1.1/favicon.ico ${LOCAL_NOTE}`);
    const cut = model({ url: HOME, icons: [icon({ href: `${SITE}/${"a".repeat(467)}`, hrefCut: true })] });
    expect(rowText(block(cut), "Favicon")).toMatch(/ address cut at 500 characters, not loaded$/);
    const data = model({ url: HOME, icons: [icon({ href: "data:image/png;base64,AAAA" })] });
    expect(rowText(block(data), "Favicon")).toBe("a data: address, not a file Google can fetch");
    const js = model({ url: HOME, icons: [icon({ href: "javascript:alert(1)" })] });
    expect(rowText(block(js), "Favicon")).toBe("javascript:alert(1) not a web address, not loaded");
    const failed = model({ url: HOME, icons: [icon()] }, { failed: true });
    expect(rowText(block(failed), "Favicon")).toBe("https://www.riverside.example/favicon.png Needle couldn't show it");
    const body = model({ url: HOME, icons: [icon({ inHead: false })] });
    expect(rowText(block(body), "Favicon")).toBe("https://www.riverside.example/favicon.png outside <head>; Google asks for it in the <head>");
  });

  it("an image that fails to show is a muted note: no warning, the summary stays the same", () => {
    const failed = block(model({ url: HOME, icons: [icon()] }, { failed: true }));
    const fine = block(model({ url: HOME, icons: [icon()] }));
    expect(words(failed.querySelector("summary"))).toBe(words(fine.querySelector("summary")));
    expect(rowOf(failed, "Favicon").querySelector(".tag")).toBeNull();
    expect(rowOf(failed, "Favicon").querySelector(".muted").textContent).toBe("Needle couldn't show it");
  });

  it("keeps the reader's open fold, and links Google's two guides in a new tab", () => {
    const root = block(model({}), { open: true, externalIcon: '<svg aria-hidden="true"></svg>' });
    expect(root.querySelector("details#site-block").open).toBe(true);
    const links = [...root.querySelectorAll("a")];
    expect(links.map((a) => [a.id, a.getAttribute("href")])).toEqual([
      ["site-block-favicon-guide", "https://developers.google.com/search/docs/appearance/favicon-in-search"],
      ["site-block-name-guide", "https://developers.google.com/search/docs/appearance/site-names"]
    ]);
    for (const a of links) expect([a.target, a.rel]).toEqual(["_blank", "noopener noreferrer"]);
  });

  it("no page, no fold", () => {
    expect(siteBlockHtml(null, { localNote: LOCAL_NOT_LOADED })).toBe("");
    expect(siteModel({ onpage: null, mayLoad: everywhere })).toBeNull();
  });
});

describe("page text stays text: the site name and the favicon's address", () => {
  const hostile = () => model({ url: HOME, schema: [website(`${PAYLOAD}Riverside`)], og: { siteName: PAYLOAD }, icons: [icon({ href: `${SITE}/f.png?q=${PAYLOAD}`, rel: `icon ${PAYLOAD}`, sizes: PAYLOAD, type: PAYLOAD })] });

  it("in the preview", () => {
    const root = preview(hostile());
    expect(injected(root)).toEqual([]);
    expect(root.querySelector(".g-sitename").textContent).toContain(MARK);
    expect(root.querySelector("img.g-favicon").getAttribute("src")).toBe(`${SITE}/f.png?q=${PAYLOAD}`);
  });

  it("in the fold", () => {
    const root = block(hostile());
    expect(injected(root)).toEqual([]);
    expect(rowText(root, "Site name")).toContain(MARK);
    expect(rowText(root, "Favicon")).toContain(MARK);
    expect(rowOf(root, "Favicon").querySelector("bdi")).not.toBeNull();
    const js = block(model({ url: HOME, icons: [icon({ href: `javascript:${PAYLOAD}` })] }));
    expect(injected(js)).toEqual([]);
    expect(rowText(js, "Favicon")).toContain(MARK);
  });

  it("in the report: Site name and Favicon rows as text, and no image for the favicon", () => {
    const onpage = { ...FX.onpage, url: HOME, schema: [website(`${PAYLOAD}Riverside`)], icons: [icon({ href: `${SITE}/f.png?q=${PAYLOAD}` })] };
    const doc = report(HOME, onpage);
    expect(injected(doc)).toEqual([]);
    const th = (label) => [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === label);
    expect(th("Site name").nextElementSibling.textContent).toBe(`${PAYLOAD}Riverside from WebSite structured data on the home page`);
    // As the popup shows addresses: a space is written %20, so it can't hide where the address ends.
    expect(th("Favicon").nextElementSibling.textContent).toBe(displayUrl(`${SITE}/f.png?q=${PAYLOAD}`));
    expect(th("Favicon").nextElementSibling.textContent).toContain(MARK);
    expect([...doc.querySelectorAll("img")].filter((i) => (i.getAttribute("src") || "").includes("f.png"))).toEqual([]);
  });

  it("the report on a deeper page says Google reads the home page's", () => {
    const onpage = { ...FX.onpage, url: DEEP, og: { ...FX.onpage.og, siteName: "" }, schema: [], icons: [icon()] };
    const doc = report(DEEP, onpage);
    const th = (label) => [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === label);
    expect(th("Site name").nextElementSibling.textContent).toBe("not declared on this page; Google reads the home page's");
    expect(th("Favicon").nextElementSibling.textContent).toBe(`${SITE}/favicon.png declared on this page; Google uses the home page's`);
  });

  it("the report loads nothing, so it never says \"not loaded\"; a data: address is never shown", () => {
    const row = (icons) => {
      const doc = report(HOME, { ...FX.onpage, url: HOME, icons });
      return [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === "Favicon").nextElementSibling.textContent;
    };
    expect(row([icon({ href: "javascript:alert(1)" })])).toBe("javascript:alert(1)");
    expect(row([icon({ href: "http://192.168.1.1/favicon.ico" })])).toBe("http://192.168.1.1/favicon.ico");
    const cut = `${SITE}/${"a".repeat(500 - SITE.length - 1)}`;
    expect(row([icon({ href: cut, hrefCut: true })])).toBe(`${cut} address cut at 500 characters`);
    const data = `data:image/png;base64,${"iVBORw0KGgo".repeat(60)}`.slice(0, 500);
    expect(row([icon({ href: data, hrefCut: true })])).toBe("a data: address, not a file Google can fetch");
  });
});
