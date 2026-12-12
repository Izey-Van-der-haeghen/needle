// @vitest-environment jsdom
// Step 11 of 1.1.0, X11 step b: "Check the home page". Google reads a site's favicon and site name from its
// home page, so on a deeper page Needle reads the home page only when the reader asks (one request from the
// tab, same origin, no cookies), then its favicon file. Two low findings follow, titled "Home page: …":
// favicon (Technical) and site-name (Structured data). They are dropped when the home page is noindex, not
// when the audited page is (review correction 6), and they never move a score.
//  - The favicon's robots.txt rule is Googlebot-Image's group, else Googlebot's, else * (correction 2); a
//    robots.txt that answered a server error, 429 or no answer is unknown, never allowed.
//  - "Doesn't load" and the format come from the favicon's own answer (status and Content-Type), never from
//    an image that fails to show in the popup; a cut address is never requested (correction 5).
//  - Under 8×8 px and not square are causes; 48 px or less is information only.
//  - Two site names are consistent when one holds the other, or an alternateName matches (correction 23).
// Sources (checked 12 December 2026): https://developers.google.com/search/docs/appearance/favicon-in-search,
// https://developers.google.com/search/docs/appearance/site-names and
// https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as sn from "../lib/site-name.js";
import * as views from "../lib/views/serp-preview.js";
import { collectFindings, FINDING_INFO, SEARCH_ONLY } from "../lib/findings.js";
import { buildHtmlReport, LOCAL_NOT_LOADED } from "../lib/export.js";
import { normaliseImageRules } from "../lib/image-rules.js";
import { computeHealthScore } from "../lib/popup-compute.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.riverside.example";
const DEEP = `${SITE}/fietsen/herstelling/`;
const HOME = `${SITE}/`;
const FAV = `${SITE}/favicon.png`;
const NOW = new Date(2026, 11, 12, 12);
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;

const icon = (over = {}) => ({ rel: "icon", href: FAV, sizes: "", type: "", inHead: true, hrefCut: false, ...over });
const names = (websiteName = "Riverside Bikes", ogSiteName = "Riverside Bikes", alternateNames = []) => ({ websiteName, alternateNames, ogSiteName });
/** The home page as the check read it: one favicon, the same name in both places. */
const home = (over = {}) => ({ source: "check", url: HOME, robots: "", xRobotsTag: "", icons: [icon()], names: names(), truncated: false, checked: true, favicon: null, measured: null, ...over });
const answered = (contentType = "image/png", over = {}) => ({ href: FAV, status: 200, contentType, error: "", ...over });
const robotsFile = (text, over = {}) => ({ ok: true, status: 200, text, sitemaps: [], ...over });
const ALLOW_ALL = robotsFile("User-agent: *\nDisallow: /checkout/\n");
const issues = (h, over = {}) => sn.homeIssues(h, { pageUrl: DEEP, robotsTxt: ALLOW_ALL, now: NOW, ...over });
const causes = (r) => r.causes.map((c) => c.id);
const parse = (h) => new DOMParser().parseFromString(`<!doctype html><body>${h}</body>`, "text/html").body;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const rowOf = (root, label) => [...root.querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label);
const rowText = (root, label) => words(rowOf(root, label).querySelector(".v"));
const page = (over = {}) => ({ url: DEEP, title: "Fietsherstelling | Riverside", description: "", og: { siteName: "" }, schema: [], icons: [], robots: "", ...over });
const model = (h, over = {}, opts = {}) => sn.siteModel({ onpage: page(over), home: h, robotsTxt: ALLOW_ALL, mayLoad: () => true, now: NOW, ...opts });
const block = (m, opts = {}) => parse(views.siteBlockHtml(m, { localNote: LOCAL_NOT_LOADED, ...opts }));

/** A home page's HTML with these head and body parts. */
const homeHtml = (head, body = "<h1>Riverside Bikes</h1>") => `<!doctype html><html lang="nl"><head><title>Riverside Bikes</title>${head}</head><body>${body}</body></html>`;
/** A tab fetcher that answers each address from `pages` and records every call. */
function fetcherOf(pages) {
  const calls = [];
  const fetcher = vi.fn(async (requests) => {
    calls.push(requests);
    return requests.map((r) => pages[r.url] || { ok: false, status: 404, url: r.url, headers: { "content-type": "text/html" }, text: "" });
  });
  return { fetcher, calls };
}
const htmlAnswer = (text, over = {}) => ({ ok: true, status: 200, url: HOME, redirected: false, headers: { "content-type": "text/html; charset=utf-8" }, text, truncated: false, ...over });

// A collectFindings input for a clean deeper page with the server check, plus homeSignals.
const cleanPage = { url: DEEP, title: "A clear title for this guide, about forty chars", description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: DEEP, robots: "", lang: "nl", viewport: "width=device-width, initial-scale=1", headings: [{ level: 1, text: "Main topic" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "A clear title", image: `${SITE}/share.jpg` } };
const cleanTech = { status: 200, finalUrl: DEEP, headers: {}, robotsTxt: { ...ALLOW_ALL, pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const findingsFor = (homeSignals, { onpage = {}, tech = {} } = {}) => collectFindings({ onpage: { ...cleanPage, ...onpage }, tech: { ...cleanTech, ...tech }, imageRules: normaliseImageRules({}), now: NOW, homeSignals });
const withLeftOut = (list) => [...list, ...(list.leftOut || [])];
const byId = (list, id) => withLeftOut(list).find((f) => f.id === id);

describe("parseHomeSignals: the home page's favicons, site names and indexing rules, from its HTML", () => {
  it("lists the favicons Google reads, in page order, resolved against <base href>; not mask-icon, manifest or a stylesheet", () => {
    const h = sn.parseHomeSignals(homeHtml(`<base href="/assets/">
      <link rel="icon" href="fav.png" sizes="32x32" type="image/png">
      <link rel="mask-icon" href="mask.svg"><link rel="manifest" href="/site.webmanifest"><link rel="stylesheet" href="s.css">
      <link rel="Shortcut Icon" href="/s.ico">
      <link rel="apple-touch-icon" href="a.png" sizes="180x180">
      <link rel="apple-touch-icon-precomposed" href="https://cdn.example/p.png">`), HOME);
    expect(h.source).toBe("check");
    expect(h.icons.map((i) => [i.rel, i.href])).toEqual([
      ["icon", `${SITE}/assets/fav.png`], ["shortcut icon", `${SITE}/s.ico`], ["apple-touch-icon", `${SITE}/assets/a.png`], ["apple-touch-icon-precomposed", "https://cdn.example/p.png"]
    ]);
    expect(h.icons[0]).toEqual({ rel: "icon", href: `${SITE}/assets/fav.png`, sizes: "32x32", type: "image/png", inHead: true, hrefCut: false });
  });

  it("an icon in <body> says so; an empty href is no icon; <noscript> holds none (Chrome runs scripts)", () => {
    const h = sn.parseHomeSignals(homeHtml('<link rel="icon" href=""><noscript><link rel="icon" href="/ns.png"></noscript>', '<link rel="icon" href="/body.png">'), HOME);
    expect(h.icons.map((i) => [i.href, i.inHead])).toEqual([[`${SITE}/body.png`, false]]);
  });

  it("is capped: 10 icons, an address cut at 500 code points (and marked cut), rel, sizes and type at 60", () => {
    const many = Array.from({ length: 12 }, (_, i) => `<link rel="icon" href="/i${i}.png">`).join("");
    expect(sn.parseHomeSignals(homeHtml(many), HOME).icons).toHaveLength(10);
    const long = `/${"a".repeat(600)}.png`;
    const [i] = sn.parseHomeSignals(homeHtml(`<link rel="icon ${"x".repeat(100)}" href="${long}" sizes="${"9".repeat(100)}" type="${"t".repeat(100)}">`), HOME).icons;
    expect([...i.href]).toHaveLength(500);
    expect(i.hrefCut).toBe(true);
    expect([i.rel.length, i.sizes.length, i.type.length]).toEqual([60, 60, 60]);
  });

  it("reads the site name from WebSite structured data (in @graph too) and og:site_name", () => {
    const ld = { "@context": "https://schema.org", "@graph": [{ "@type": "Organization", name: "Riverside Ltd" }, { "@type": "https://schema.org/WebSite", name: "Riverside Bikes", alternateName: ["RB", "Riverside"] }] };
    const h = sn.parseHomeSignals(homeHtml(`<meta property="og:site_name" content="  Riverside
      Bikes "><script type="application/ld+json">${JSON.stringify(ld)}</script><script type="application/ld+json">{not json</script>`), HOME);
    expect(h.names).toEqual({ websiteName: "Riverside Bikes", alternateNames: ["RB", "Riverside"], ogSiteName: "Riverside Bikes" });
  });

  it("keeps the robots and googlebot meta tags and the X-Robots-Tag header, the final address, and whether only the first part was read", () => {
    const h = sn.parseHomeSignals(homeHtml('<meta name="robots" content="index"><meta name="googlebot" content="noindex">'), `${SITE}/nl/`, { headers: { "x-robots-tag": "noarchive" }, truncated: true });
    expect(h.robots).toBe("index, googlebot: noindex");
    expect(h.xRobotsTag).toBe("noarchive");
    expect(h.url).toBe(`${SITE}/nl/`);
    expect(h.truncated).toBe(true);
    expect([h.favicon, h.measured, h.checked]).toEqual([null, null, false]);
  });

  it("reads og:site_name from <meta name> too, name first and in any case, as content.js reads an audited page", () => {
    const og = (head) => sn.parseHomeSignals(homeHtml(head), HOME).names.ogSiteName;
    expect(og('<meta name="og:site_name" content="Riverside\n  Shop">')).toBe("Riverside Shop");
    expect(og('<meta name="OG:Site_Name" content="Riverside Shop">')).toBe("Riverside Shop");
    expect(og('<meta property="og:site_name" content="By property"><meta name="og:site_name" content="By name">')).toBe("By name");
  });

  it("a refresh to another address, by the Refresh header or a meta tag: where it leads (Needle doesn't follow it)", () => {
    const meta = (content) => sn.parseHomeSignals(homeHtml(`<meta http-equiv="Refresh" content="${content}">`), HOME).refresh;
    expect(meta("0; url=/nl/")).toEqual({ to: `${SITE}/nl/`, by: "meta refresh" });
    expect(meta("5;URL='https://www.riverside.example/fr/'")).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    expect(meta("0, /nl/")).toEqual({ to: `${SITE}/nl/`, by: "meta refresh" });
    // A reload, of the page itself or with no address, is no redirect; neither is a value that isn't a refresh.
    for (const none of ["30", "0; url=/", `0; url=${HOME}`, "", "soon"]) expect(meta(none), none).toBeNull();
    // Nor is one to a part of the page itself (#top): the browser only scrolls.
    expect(meta("300; url=/#top")).toBeNull();
    expect(sn.parseHomeSignals(homeHtml(""), HOME, { headers: { refresh: "0; url=/#main" } }).refresh).toBeNull();
    // Resolved against <base href>, as the browser resolves it, but compared with the page's own address;
    // of the Refresh header and a meta refresh, the one Chrome runs counts: at the same delay, the meta tag.
    expect(sn.parseHomeSignals(homeHtml('<base href="/nl/"><meta http-equiv="refresh" content="0; url=start">'), HOME).refresh.to).toBe(`${SITE}/nl/start`);
    expect(sn.parseHomeSignals(homeHtml('<base href="/en/"><meta http-equiv="refresh" content="300; url=/">'), HOME).refresh).toBeNull();
    expect(sn.parseHomeSignals(homeHtml('<base href="/en/"><meta http-equiv="refresh" content="300; url=./">'), HOME).refresh).toEqual({ to: `${SITE}/en/`, by: "meta refresh" });
    // A <base href> after the meta doesn't count: the browser resolves a meta refresh when it reaches the tag.
    expect(sn.parseHomeSignals(homeHtml('<meta http-equiv="refresh" content="300; url=/"><base href="https://cdn.example.net/">'), HOME).refresh).toBeNull();
    expect(sn.parseHomeSignals(homeHtml('<meta http-equiv="refresh" content="0; url=./"><base href="/en/">'), HOME).refresh).toBeNull();
    expect(sn.parseHomeSignals(homeHtml('<meta http-equiv="refresh" content="0; url=start"><base href="/nl/">'), HOME).refresh.to).toBe(`${SITE}/start`);
    expect(sn.parseHomeSignals(homeHtml('<base href="/en/"><meta http-equiv="refresh" content="0; url=./"><base href="/fr/">'), HOME).refresh.to).toBe(`${SITE}/en/`);
    expect(sn.parseHomeSignals(homeHtml('<meta http-equiv="refresh" content="0; url=/fr/">'), HOME, { headers: { refresh: "0; url=/nl/" } }).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    expect(sn.parseHomeSignals(homeHtml('<meta http-equiv="refresh" content="5; url=/fr/">'), HOME, { headers: { refresh: "0; url=/nl/" } }).refresh).toEqual({ to: `${SITE}/nl/`, by: "Refresh header" });
    expect(sn.parseHomeSignals(homeHtml(""), HOME).refresh).toBeNull();
    // Capped as an icon's address is.
    expect([...meta(`0; url=/${"n".repeat(900)}`).to]).toHaveLength(500);
  });

  it("caps the home page's address at 2,000 code points", () => {
    expect([...sn.parseHomeSignals("", `${HOME}?q=${"a".repeat(3000)}`).url]).toHaveLength(2000);
  });
});

describe("homeFromPage: on the home page itself, its own data is the home page's", () => {
  it("uses the page's icons, names and robots meta, and the server check's X-Robots-Tag", () => {
    const onpage = page({ url: HOME, icons: [icon()], robots: "noarchive", og: { siteName: "Riverside" }, schema: [{ raw: { "@type": "WebSite", name: "Riverside Bikes" } }] });
    expect(sn.homeFromPage(onpage, { headers: { "x-robots-tag": "noindex" } })).toEqual({
      source: "page", url: HOME, robots: "noarchive", xRobotsTag: "noindex", icons: [icon()], names: names("Riverside Bikes", "Riverside"),
      truncated: false, checked: false, favicon: null, measured: null
    });
    expect(sn.homeFromPage(page({ url: HOME }), null).xRobotsTag).toBe("");
  });
});

describe("readHomePage: one request, for the home page, from the tab", () => {
  it("asks the tab for {origin}/ once, at most 1 MB, and parses what it answers (after redirects)", async () => {
    const { fetcher, calls } = fetcherOf({ [HOME]: htmlAnswer(homeHtml('<link rel="icon" href="fav.png">'), { url: `${SITE}/nl/`, redirected: true }) });
    const h = await sn.readHomePage(fetcher, DEEP);
    expect(calls).toEqual([[{ url: HOME, maxBytes: 1024 * 1024 }]]);
    expect(h.url).toBe(`${SITE}/nl/`);
    expect(h.icons[0].href).toBe(`${SITE}/nl/fav.png`);
  });

  it("says in plain words why it couldn't read it", async () => {
    const failing = (answer) => sn.readHomePage(async (rs) => rs.map((r) => ({ url: r.url, headers: {}, text: "", ...answer })), DEEP);
    await expect(failing({ ok: false, status: 0, error: "Could not connect" })).rejects.toThrow("The request failed. A common cause is a home page that redirects to another site, which this tab can't read.");
    await expect(failing({ ok: false, status: 0, error: "Timed out" })).rejects.toThrow("The request timed out.");
    await expect(failing({ ok: false, status: 503 })).rejects.toThrow("It answered HTTP 503.");
    // A 4xx is an error page, never parsed as the home page (it would have no favicon).
    await expect(failing({ ok: false, status: 404 })).rejects.toThrow("It answered HTTP 404.");
    await expect(failing({ ok: false, status: 400 })).rejects.toThrow("It answered HTTP 400.");
    await expect(failing({ ok: true, status: 200, headers: { "content-type": "application/json" } })).rejects.toThrow("It isn't an HTML page.");
  });
});

describe("faviconFacts: the favicon's own answer and its size", () => {
  const measure = (size) => vi.fn(async () => size);

  it("on this site: one request from the tab for its headers only, then its size as the popup draws it", async () => {
    const { fetcher, calls } = fetcherOf({ [FAV]: { ok: true, status: 200, url: FAV, headers: { "content-type": "image/png" }, text: "" } });
    const m = measure({ w: 32, h: 32 });
    const h = await sn.faviconFacts(home({ checked: false }), { fetcher, pageUrl: DEEP, mayLoad: () => true, measure: m });
    expect(calls).toEqual([[{ url: FAV, body: false }]]);
    expect(m).toHaveBeenCalledWith(FAV);
    expect([h.favicon, h.measured, h.checked]).toEqual([answered(), { href: FAV, w: 32, h: 32 }, true]);
  });

  it("on another host (a CDN): no request from the tab, which can't read it; measured in the popup", async () => {
    const cdn = "https://cdn.example/fav.png";
    const { fetcher } = fetcherOf({});
    const m = measure({ w: 64, h: 64 });
    const h = await sn.faviconFacts(home({ icons: [icon({ href: cdn })] }), { fetcher, pageUrl: DEEP, mayLoad: () => true, measure: m });
    expect(fetcher).not.toHaveBeenCalled();
    expect([h.favicon, h.measured]).toEqual([null, { href: cdn, w: 64, h: 64 }]);
  });

  it("never requests or loads a cut address, a data: or javascript: address, or a local one the popup may not load", async () => {
    for (const i of [icon({ hrefCut: true, href: `${SITE}/${"a".repeat(470)}` }), icon({ href: "data:image/png;base64,AAAA" }), icon({ href: "javascript:alert(1)" })]) {
      const { fetcher } = fetcherOf({});
      const m = measure({ w: 32, h: 32 });
      const h = await sn.faviconFacts(home({ icons: [i] }), { fetcher, pageUrl: DEEP, mayLoad: () => true, measure: m });
      expect([fetcher.mock.calls.length, m.mock.calls.length, h.favicon, h.measured, h.checked]).toEqual([0, 0, null, null, true]);
    }
    const m = measure({ w: 32, h: 32 });
    await sn.faviconFacts(home({ icons: [icon({ href: "http://192.168.1.1/favicon.ico" })] }), { fetcher: fetcherOf({}).fetcher, pageUrl: DEEP, mayLoad: () => false, measure: m });
    expect(m).not.toHaveBeenCalled();
  });

  it("isn't measured when it answers an error or a web page; a request that got no answer is measured", async () => {
    for (const [answer, measured] of [[{ status: 404, headers: { "content-type": "text/html" } }, false], [{ status: 200, headers: { "content-type": "text/html" } }, false], [{ status: 0, error: "Could not connect" }, true]]) {
      const m = measure({ w: 32, h: 32 });
      await sn.faviconFacts(home(), { fetcher: async (rs) => rs.map((r) => ({ ok: false, url: r.url, headers: {}, text: "", ...answer })), pageUrl: DEEP, mayLoad: () => true, measure: m });
      expect(m.mock.calls.length > 0).toBe(measured);
    }
  });

  it("a fetcher that throws is no answer, and a size of 0 is no size", async () => {
    const h = await sn.faviconFacts(home(), { fetcher: async () => { throw new Error("The tab was closed"); }, pageUrl: DEEP, mayLoad: () => true, measure: measure({ w: 0, h: 0 }) });
    expect(h.favicon).toEqual({ href: FAV, status: 0, contentType: "", error: "The tab was closed" });
    expect(h.measured).toBeNull();
    const long = await sn.faviconFacts(home(), { fetcher: async () => { throw new Error("x".repeat(300)); }, pageUrl: DEEP });
    expect([...long.favicon.error]).toHaveLength(200);
  });

  it("an error answer is never measured, whatever its Content-Type says", async () => {
    const m = measure({ w: 32, h: 32 });
    await sn.faviconFacts(home(), { fetcher: async (rs) => rs.map((r) => ({ ok: false, status: 404, url: r.url, headers: { "content-type": "image/png" }, text: "" })), pageUrl: DEEP, mayLoad: () => true, measure: m });
    expect(m).not.toHaveBeenCalled();
  });

  it("an audit that is over (Refresh) when the favicon answers: nothing is measured (review item 29)", async () => {
    let over = false;
    const fetcher = async (rs) => { over = true; return rs.map((r) => ({ ok: true, status: 200, url: r.url, headers: { "content-type": "image/png" }, text: "" })); };
    const m = measure({ w: 32, h: 32 });
    const h = await sn.faviconFacts(home(), { fetcher, pageUrl: DEEP, mayLoad: () => true, measure: m, stale: () => over });
    expect(m).not.toHaveBeenCalled();
    expect(h.measured).toBeNull();
  });
});

describe("the favicon's robots.txt rule: Googlebot-Image's group, else Googlebot's, else * (review correction 2)", () => {
  it("a Googlebot group that disallows the favicon decides, though * allows it", () => {
    const r = issues(home(), { robotsTxt: robotsFile("User-agent: Googlebot\nDisallow: /favicon.png\n\nUser-agent: *\nAllow: /\n") });
    expect(causes(r)).toEqual(["blocked"]);
    expect(r.causes[0].title).toBe("Home page: robots.txt blocks Google from the favicon");
    expect(r.causes[0].why).toBe("The rule Disallow: /favicon.png stops Googlebot-Image from crawling the favicon file.");
  });

  it("the reverse: Googlebot allows it, so a * group that disallows it doesn't apply", () => {
    expect(causes(issues(home(), { robotsTxt: robotsFile("User-agent: Googlebot\nAllow: /\n\nUser-agent: *\nDisallow: /favicon.png\n") }))).toEqual([]);
  });

  it("a Googlebot-Image group of its own decides over Googlebot's", () => {
    expect(causes(issues(home(), { robotsTxt: robotsFile("User-agent: Googlebot-Image\nDisallow: /fav\n\nUser-agent: Googlebot\nAllow: /\n") }))).toEqual(["blocked"]);
    expect(causes(issues(home(), { robotsTxt: robotsFile("User-agent: Googlebot-Image\nAllow: /\n\nUser-agent: Googlebot\nDisallow: /\n") }))).toEqual(["home-blocked"]);
  });

  it("a robots.txt server error, a 429 or no answer is unknown: no cause, and the row says it wasn't checked", () => {
    for (const r of [{ ok: false, status: 503, sitemaps: [] }, { ok: false, status: 429, sitemaps: [] }, { ok: false, status: 0, error: "Could not fetch robots.txt", sitemaps: [] }]) {
      const out = issues(home(), { robotsTxt: r });
      expect(causes(out)).toEqual([]);
      expect(out.notes).toContain("robots.txt not checked: it couldn't be read");
    }
    // A missing robots.txt (4xx) allows everything.
    const missing = issues(home({ favicon: answered() }), { robotsTxt: { ok: false, status: 404, sitemaps: [] } });
    expect([causes(missing), missing.notes]).toEqual([[], []]);
  });

  it("a favicon on another host: that host's robots.txt isn't read, and the row says so", () => {
    const out = issues(home({ icons: [icon({ href: "https://cdn.example/fav.png" })] }), { robotsTxt: robotsFile("User-agent: *\nDisallow: /\n") });
    expect(causes(out)).toEqual(["home-blocked"]);
    expect(out.notes).toContain("on another host: Needle doesn't check that host's robots.txt");
  });

  it("a home page that redirects on its own host: the address it lands on counts too", () => {
    expect(causes(issues(home({ url: `${SITE}/nl/` }), { robotsTxt: robotsFile("User-agent: *\nDisallow: /nl/\n") }))).toEqual(["home-blocked"]);
  });

  it("the favicon's query counts, as Google matches it; a cut address isn't checked (it isn't the page's)", () => {
    expect(causes(issues(home({ icons: [icon({ href: `${SITE}/favicon.ico?v=2` })] }), { robotsTxt: robotsFile("User-agent: *\nDisallow: /*?v=\n") }))).toEqual(["blocked"]);
    const cut = icon({ href: `${SITE}/fav${"a".repeat(470)}`, hrefCut: true });
    expect(causes(issues(home({ icons: [cut] }), { robotsTxt: robotsFile("User-agent: *\nDisallow: /fav\n") }))).toEqual([]);
  });

  it("before the server check answered, or with too many rules to check in time: not checked, and the row says so", () => {
    const before = issues(home({ favicon: answered() }), { robotsTxt: null });
    expect([causes(before), before.notes]).toEqual([[], ["robots.txt not checked"]]);
    // A clock that jumps a minute at every look: every search lib/robots.js starts is out of time.
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (clock += 60000));
    try {
      const slow = issues(home({ favicon: answered() }), { robotsTxt: robotsFile("# step 11, out of time\nUser-agent: *\nDisallow: /*favicon\n") });
      expect([causes(slow), slow.notes]).toEqual([[], ["robots.txt not checked: too many rules to check in time"]]);
    } finally { vi.restoreAllMocks(); }
  });

  it("the rule is the site's text: quoted to 200 characters with its controls escaped, and the fold's row shows it (spec 2.1)", () => {
    const r = issues(home({ favicon: answered() }), { robotsTxt: robotsFile(`User-agent: *\nDisallow: /f${"*".repeat(5000)}avicon.png\n`) });
    expect(causes(r)).toEqual(["blocked"]);
    expect([...r.causes[0].why].length).toBeLessThan(300);
    expect(r.causes[0].why).toContain("…");
    expect(r.notes[0]).toMatch(/^robots\.txt: Disallow: \/f\*+…$/);
    // A U+202E in the rule (and so in the path it matches) can't reverse Needle's sentence.
    const rtl = issues(home({ icons: [icon({ href: `${SITE}/%E2%80%AEfav.png` })], favicon: null }), { robotsTxt: robotsFile("User-agent: *\nDisallow: /\u202Efav\n") });
    expect(causes(rtl)).toEqual(["blocked"]);
    expect(`${rtl.causes[0].why} ${rtl.notes.join(" ")}`).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
    expect(rtl.causes[0].why).toBe("The rule Disallow: /%E2%80%AEfav stops Googlebot-Image from crawling the favicon file.");
    // In the fold and the report: the tag, then the rule; for the home page blocked too.
    const blocked = robotsFile("User-agent: *\nDisallow: /favicon.png\n");
    expect(rowText(block(model(home({ favicon: answered() }), {}, { robotsTxt: blocked }), { check: { state: "done" } }), "Favicon")).toBe(`blocked ${FAV} PNG · robots.txt: Disallow: /favicon.png`);
    const homeBlocked = robotsFile("User-agent: *\nDisallow: /\nAllow: /favicon.png\n");
    expect(rowText(block(model(home({ favicon: answered() }), {}, { robotsTxt: homeBlocked }), { check: { state: "done" } }), "Favicon")).toBe(`home page blocked ${FAV} PNG · robots.txt: Disallow: /`);
  });

  it("robots.txt blocking the home page is a cause on a deeper page; on the home page itself robots-blocked already says it", () => {
    const blocked = robotsFile("User-agent: *\nDisallow: /\nAllow: /favicon.png\n");
    const r = issues(home(), { robotsTxt: blocked });
    expect(causes(r)).toEqual(["home-blocked"]);
    expect(r.causes[0].title).toBe("Home page: robots.txt blocks Google from the home page");
    expect(r.causes[0].why).toBe("The rule Disallow: / stops Googlebot from crawling the home page, where Google reads the favicon.");
    expect(causes(issues(home({ source: "page" }), { robotsTxt: blocked, pageUrl: HOME }))).toEqual([]);
  });
});

describe("the causes Google names for a favicon", () => {
  it("no favicon on the home page", () => {
    const r = issues(home({ icons: [] }));
    expect(causes(r)).toEqual(["missing"]);
    expect(r.causes[0]).toMatchObject({ title: "Home page: no favicon", fix: 'Add <link rel="icon" href="/favicon.png"> to the home page\'s <head>: a square PNG or ICO, larger than 48×48 px.' });
    // The check reads the HTML as the server sends it; on the home page itself content.js read it after JavaScript.
    expect(r.causes[0].why).toBe("Google can show a site's favicon next to its results. It reads it from a <link> tag on the home page, and the home page's HTML has none before JavaScript runs.");
    expect(issues(home({ icons: [], source: "page", checked: false }), { pageUrl: HOME }).causes[0].why).toBe("Google can show a site's favicon next to its results. It reads it from a <link> tag on the home page, and this home page has none.");
  });

  it("a home page that redirects by refresh and links no favicon: a note, never a finding (Google follows the redirect, Needle doesn't)", async () => {
    const r = issues(home({ icons: [], refresh: { to: `${SITE}/nl/`, by: "meta refresh" } }));
    expect([causes(r), r.notes]).toEqual([[], ["none on this page, which redirects (meta refresh); Needle didn't follow it"]]);
    expect(byId(findingsFor(home({ icons: [], refresh: { to: `${SITE}/nl/`, by: "Refresh header" } })), "favicon")).toBeUndefined();
    // As read: a bilingual home page whose "/" only redirects to /nl/.
    const { fetcher } = fetcherOf({ [HOME]: htmlAnswer(homeHtml('<meta http-equiv="refresh" content="0; url=/nl/">')) });
    const h = await sn.readHomePage(fetcher, DEEP);
    expect(causes(issues({ ...h, checked: true }))).toEqual([]);
    // A home page that only reloads itself, to #top, through <base href> or before a later one, has no favicon: a finding.
    for (const head of ['<meta http-equiv="refresh" content="300; url=/#top">', '<base href="/en/"><meta http-equiv="refresh" content="300; url=/">',
      '<meta http-equiv="refresh" content="300; url=/"><base href="https://cdn.example.net/">']) {
      const self = await sn.readHomePage(fetcherOf({ [HOME]: htmlAnswer(homeHtml(head)) }).fetcher, DEEP);
      expect(causes(issues({ ...self, checked: true })), head).toEqual(["missing"]);
    }
  });

  it("an HTTP error starts at 400, and an error answer's Content-Type is no format", () => {
    expect(causes(issues(home({ favicon: answered("text/html", { status: 400 }) })))).toEqual(["no-load"]);
    expect(causes(issues(home({ favicon: answered("image/svg+xml", { status: 404 }) })))).toEqual(["no-load"]);
  });

  it("the format comes from the favicon's answer only: one declared as SVG that wasn't requested has none (review correction 5)", () => {
    const svg = icon({ href: `${SITE}/favicon.svg`, type: "image/svg+xml" });
    expect(causes(issues(home({ source: "page", checked: false, icons: [svg] }), { pageUrl: HOME }))).toEqual([]);
    const cdn = icon({ href: "https://cdn.example/favicon.svg", type: "image/svg+xml" });
    expect(causes(issues(home({ icons: [cdn], measured: { href: cdn.href, w: 64, h: 64 } })))).toEqual([]);
  });

  it("an HTTP error is \"doesn't load\"; a web page at its address is no image; a failed request is no answer (a note)", () => {
    expect(issues(home({ favicon: answered("text/html", { status: 404 }) })).causes[0].title).toBe("Home page: the favicon doesn't load (HTTP 404)");
    expect(issues(home({ favicon: answered("text/html; charset=utf-8") })).causes[0].title).toBe("Home page: the favicon's address serves a web page");
    const none = issues(home({ favicon: answered("", { status: 0, error: "Could not connect" }) }));
    expect([causes(none), none.notes]).toEqual([[], ["Needle couldn't request it from this tab (Could not connect)"]]);
  });

  it("the format, by Content-Type: SVG, WebP or AVIF only; not with a PNG or ICO also declared; an unknown type is no cause (dated 12 December 2026)", () => {
    expect(issues(home({ favicon: answered("image/svg+xml") })).causes[0].title).toBe("Home page: the favicon's format isn't one Google lists (SVG)");
    expect(issues(home({ favicon: answered("image/webp") })).causes[0].title).toBe("Home page: the favicon's format isn't one Google lists (WebP)");
    expect(causes(issues(home({ icons: [icon(), icon({ href: `${SITE}/f.ico` })], favicon: answered("image/svg+xml") })))).toEqual([]);
    expect(causes(issues(home({ icons: [icon(), icon({ href: `${SITE}/f`, type: "image/png" })], favicon: answered("image/svg+xml") })))).toEqual([]);
    for (const ok of ["image/png", "image/x-icon", "image/vnd.microsoft.icon", "image/gif", "image/jpeg", "image/bmp", "image/tiff", "application/octet-stream", ""]) {
      expect(causes(issues(home({ favicon: answered(ok) }))), ok).toEqual([]);
    }
  });

  it("the size the popup measured: not square, or under 8×8 px; a size measured for another address doesn't count", () => {
    expect(issues(home({ measured: { href: FAV, w: 64, h: 32 } })).causes.map((c) => c.title)).toEqual(["Home page: the favicon isn't square (64×32 px)"]);
    expect(issues(home({ measured: { href: FAV, w: 4, h: 4 } })).causes.map((c) => c.title)).toEqual(["Home page: the favicon is smaller than 8×8 px (4×4 px)"]);
    expect(causes(issues(home({ measured: { href: FAV, w: 6, h: 4 } })))).toEqual(["not-square", "tiny"]);
    expect(causes(issues(home({ measured: { href: FAV, w: 8, h: 8 } })))).toEqual([]);
    expect(causes(issues(home({ measured: { href: FAV, w: 7, h: 7 } })))).toEqual(["tiny"]);
    expect(causes(issues(home({ measured: { href: `${SITE}/other.png`, w: 64, h: 32 } })))).toEqual([]);
  });

  it("without a measured size, a single declared size counts, and says it was declared", () => {
    expect(issues(home({ icons: [icon({ sizes: "64x32" })] })).causes.map((c) => c.title)).toEqual(["Home page: the favicon isn't square (declared as 64×32 px)"]);
    expect(causes(issues(home({ icons: [icon({ sizes: "4X4" })] })))).toEqual(["tiny"]);
    // Several sizes (an ICO's), "any" or a measured size: the declared one doesn't count.
    for (const sizes of ["16x16 64x32", "any", "64x32 any"]) expect(causes(issues(home({ icons: [icon({ sizes })] }))), sizes).toEqual([]);
    expect(causes(issues(home({ icons: [icon({ sizes: "64x32" })], measured: { href: FAV, w: 32, h: 32 } })))).toEqual([]);
  });

  it("48×48 px or less is small: information only, with Google's recommendation", () => {
    const r = issues(home({ favicon: answered(), measured: { href: FAV, w: 16, h: 16 } }));
    expect(causes(r)).toEqual([]);
    expect(r.size).toBe("16×16 px, PNG");
    expect(r.small).toBe(true);
    expect(issues(home({ favicon: answered(), measured: { href: FAV, w: 48, h: 48 } })).small).toBe(true);
    expect(issues(home({ favicon: answered(), measured: { href: FAV, w: 49, h: 49 } })).small).toBe(false);
  });

  it("an ICO's size is the one Chrome draws, and the row says so", () => {
    expect(issues(home({ favicon: answered("image/x-icon"), measured: { href: FAV, w: 32, h: 32 } })).notes).toContain("ICO: the size Chrome shows");
    // Without an answer, by its extension.
    const ico = `${SITE}/favicon.ico`;
    expect(issues(home({ icons: [icon({ href: ico })], measured: { href: ico, w: 32, h: 32 } })).notes).toContain("ICO: the size Chrome shows");
  });

  it("the order: the home page blocked, missing, blocked, the answer, the format, then the size", () => {
    const r = issues(home({ favicon: answered("image/svg+xml"), measured: { href: FAV, w: 6, h: 4 } }), { robotsTxt: robotsFile("User-agent: *\nDisallow: /\n") });
    expect(causes(r)).toEqual(["home-blocked", "blocked", "format", "not-square", "tiny"]);
  });

  it("a data: favicon and one outside <head> are information only", () => {
    expect(causes(issues(home({ icons: [icon({ href: "data:image/png;base64,AAAA" })] })))).toEqual([]);
    expect(causes(issues(home({ icons: [icon({ inHead: false })] })))).toEqual([]);
  });

  it("no favicon in the first 1 MB of a longer home page: not a cause, a note", () => {
    const r = issues(home({ icons: [], truncated: true }));
    expect([causes(r), r.notes]).toEqual([[], ["not found in the first 1 MB of the home page"]]);
  });
});

describe("the site name: WebSite structured data against og:site_name", () => {
  const mismatch = (websiteName, og, alt = []) => issues(home({ names: names(websiteName, og, alt) })).nameMismatch;

  it("two different names are reported, as page text", () => {
    expect(mismatch("Riverside Bikes", "Fietsen Gent")).toEqual({ website: "Riverside Bikes", og: "Fietsen Gent" });
  });

  it("are consistent when equal ignoring case and accents, when one holds the other in whole words, or when an alternateName matches", () => {
    expect(mismatch("Riverside Bikes", "RIVERSIDE BÏKES")).toBeNull();
    expect(mismatch("Riverside Bikes", "Riverside")).toBeNull();
    expect(mismatch("Riverside", "Riverside Bikes | Gent")).toBeNull();
    expect(mismatch("Riverside Bikes", "RB", ["RB"])).toBeNull();
    // Punctuation aside.
    expect(mismatch("Riverside-Bikes", "Riverside Bikes")).toBeNull();
    expect(mismatch("Riverside Bikes.", "Riverside Bikes")).toBeNull();
    expect(mismatch("Riverside Bikes", "Rivers")).toEqual({ website: "Riverside Bikes", og: "Rivers" });
    // Without spaces between words, a name inside the other counts.
    expect(mismatch("株式会社リバーサイド", "リバーサイド")).toBeNull();
  });

  it("is not checked when either is missing", () => {
    expect(mismatch("", "Riverside")).toBeNull();
    expect(mismatch("Riverside", "")).toBeNull();
  });
});

describe("the favicon and site-name findings", () => {
  const bad = () => home({ icons: [], names: names("Riverside Bikes", "Fietsen Gent") });

  it("are registered: low, from the home page check, for the whole site, not left out on a noindex page", () => {
    expect(FINDING_INFO.favicon).toEqual({ name: "Home page: the favicon doesn't follow Google's guidelines", src: "home", site: true, owner: "cms", size: "quick" });
    expect(FINDING_INFO["site-name"]).toEqual({ name: "Home page: the site name differs between WebSite data and og:site_name", src: "home", site: true, owner: "cms", size: "quick" });
    expect([SEARCH_ONLY.has("favicon"), SEARCH_ONLY.has("site-name")]).toEqual([false, false]);
  });

  it("appear only once the home page is known", () => {
    expect([byId(findingsFor(null), "favicon"), byId(findingsFor(null), "site-name")]).toEqual([undefined, undefined]);
    const list = findingsFor(bad());
    expect(byId(list, "favicon")).toEqual({ id: "favicon", severity: "low", area: "Technical", title: "Home page: no favicon", owner: "cms", size: "quick",
      why: "Google can show a site's favicon next to its results. It reads it from a <link> tag on the home page, and the home page's HTML has none before JavaScript runs.",
      fix: 'Add <link rel="icon" href="/favicon.png"> to the home page\'s <head>: a square PNG or ICO, larger than 48×48 px.' });
    expect(byId(list, "site-name")).toEqual({ id: "site-name", severity: "low", area: "Structured data", title: "Home page: the site name differs between WebSite data and og:site_name", owner: "cms", size: "quick",
      why: 'The home page\'s WebSite structured data says "Riverside Bikes", and its og:site_name says "Fietsen Gent". Google asks for the site name in structured data to be consistent with the other sources on the home page.',
      fix: "Use the same name in both. Put a second name, such as a short form, in alternateName." });
  });

  it("the first cause is the title; with more, every cause is an example", () => {
    const f = byId(findingsFor(home({ favicon: answered("image/svg+xml"), measured: { href: FAV, w: 64, h: 32 } })), "favicon");
    expect(f.title).toBe("Home page: the favicon's format isn't one Google lists (SVG)");
    expect(f.examples).toEqual(["the favicon's format isn't one Google lists (SVG)", "the favicon isn't square (64×32 px)"]);
  });

  it("a small favicon is never a finding", () => {
    expect(byId(findingsFor(home({ favicon: answered(), measured: { href: FAV, w: 16, h: 8 } })), "favicon")).toBeDefined();
    expect(byId(findingsFor(home({ favicon: answered(), measured: { href: FAV, w: 16, h: 16 } })), "favicon")).toBeUndefined();
  });

  it("a noindex home page drops both, by its meta tag or its X-Robots-Tag header", () => {
    expect([byId(findingsFor(bad()), "favicon")?.id, byId(findingsFor(bad()), "site-name")?.id]).toEqual(["favicon", "site-name"]);
    for (const over of [{ robots: "noindex, follow" }, { robots: "googlebot: noindex" }, { xRobotsTag: "noindex" }, { robots: "unavailable_after: 2020-01-01" }]) {
      const list = findingsFor(home({ ...bad(), ...over }));
      expect([byId(list, "favicon"), byId(list, "site-name")], JSON.stringify(over)).toEqual([undefined, undefined]);
    }
  });

  it("an unavailable_after date still to come keeps both", () => {
    const list = findingsFor(home({ ...bad(), robots: "unavailable_after: 2030-01-01" }));
    expect([byId(list, "favicon")?.id, byId(list, "site-name")?.id]).toEqual(["favicon", "site-name"]);
  });

  it("quotes each name cut to 80 code points, its bidi controls escaped, so a name can't turn Needle's sentence around", () => {
    expect(byId(findingsFor(home({ names: names("R".repeat(300), "Fietsen Gent") })), "site-name").why).toContain(`"${"R".repeat(79)}…"`);
    const rlo = byId(findingsFor(home({ names: names("Riverside Bikes", "\u202EsekiB edisreviR \u2066x\u2069") })), "site-name").why;
    expect(rlo).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
    expect(rlo).toContain('its og:site_name says "%E2%80%AEsekiB edisreviR %E2%81%A6x%E2%81%A9". Google asks');
    // A joiner that a script or an emoji needs is kept.
    expect(byId(findingsFor(home({ names: names("Riverside Bikes", "Fiets\u200Cwerk") })), "site-name").why).toContain("Fiets\u200Cwerk");
  });

  it("a noindex audited page keeps both, in the list, not left out", () => {
    const list = findingsFor(bad(), { onpage: { robots: "noindex" } });
    expect(list.map((f) => f.id)).toEqual(expect.arrayContaining(["noindex-meta", "favicon", "site-name"]));
    expect((list.leftOut || []).map((f) => f.id)).not.toContain("favicon");
    expect((list.leftOut || []).map((f) => f.id)).not.toContain("site-name");
  });

  it("never move the health score", () => {
    const before = computeHealthScore(cleanPage, cleanTech, { titlePx: 400, descPx: 700 });
    expect(byId(findingsFor(bad()), "favicon")).toBeTruthy();
    expect(computeHealthScore(cleanPage, cleanTech, { titlePx: 400, descPx: 700 })).toEqual(before);
  });
});

describe("the headline the check draws and says", () => {
  it("counts the problems, or says there are none, or that the home page is noindex", () => {
    expect(sn.homeHeadline(issues(home({ icons: [], names: names("A", "B") })))).toEqual({ text: "Home page checked: 2 problems", kind: "warn" });
    expect(sn.homeHeadline(issues(home({ icons: [] })))).toEqual({ text: "Home page checked: 1 problem", kind: "warn" });
    expect(sn.homeHeadline(issues(home({ favicon: answered() })))).toEqual({ text: "Home page checked: no problems found", kind: "good" });
    expect(sn.homeHeadline(issues(home({ icons: [], robots: "noindex" })))).toEqual({ text: "Home page checked: it is set to noindex", kind: "info" });
    // None found, but Needle couldn't check the favicon: not green.
    expect(sn.homeHeadline(issues(home({ icons: [icon({ href: "https://cdn.example/fav.png" })] })))).toEqual({ text: "Home page checked: no problems found", kind: "info" });
  });
});

describe("pickFavicon: a format Google lists before one it doesn't, when the page declares both", () => {
  it("an SVG icon first, then a PNG: the PNG; an SVG alone: the SVG", () => {
    const svg = icon({ href: `${SITE}/f.svg`, type: "image/svg+xml" });
    const png = icon({ href: `${SITE}/f.png`, type: "image/png" });
    expect(sn.pickFavicon([svg, png]).href).toBe(`${SITE}/f.png`);
    expect(sn.pickFavicon([icon({ href: `${SITE}/f.svg` }), icon({ href: `${SITE}/g.ico` })]).href).toBe(`${SITE}/g.ico`);
    expect(sn.pickFavicon([svg]).href).toBe(`${SITE}/f.svg`);
  });
});

describe("the fold with the home page's data", () => {
  it("a deeper page before the check: the button, what it requests, and an empty result", () => {
    const root = block(model(null));
    const btn = root.querySelector("button#home-check");
    expect([btn.type, btn.className, btn.textContent, btn.getAttribute("aria-describedby")]).toEqual(["button", "secondary-btn", "Check the home page", "home-check-note"]);
    expect(btn.hasAttribute("aria-disabled")).toBe(false);
    // Without cookies and before JavaScript: the request from the tab; the image the popup draws to measure may carry cookies.
    expect(words(root.querySelector("#home-check-note"))).toBe("Reads https://www.riverside.example/ from this tab without cookies, before JavaScript runs. Then checks its favicon file and loads it once to measure it.");
    expect(root.querySelector("#home-check-result").textContent).toBe("");
  });

  it("while it runs: the button is busy but keeps focus, and the result says what it does as a status", () => {
    const root = block(model(null), { check: { state: "loading" } });
    expect(root.querySelector("#home-check").getAttribute("aria-disabled")).toBe("true");
    const status = root.querySelector('#home-check-result .loading[role="status"]');
    expect(status.textContent).toBe("Reading the home page…");
  });

  it("before the server check answers: the button is busy, and says why without a status that speaks", () => {
    const root = block(model(null), { check: { state: "waiting" } });
    expect(root.querySelector("#home-check").getAttribute("aria-disabled")).toBe("true");
    expect(words(root.querySelector("#home-check-result"))).toBe("Available once the server check has answered.");
    expect(root.querySelector('#home-check-result [role="status"], #home-check-result .loading')).toBeNull();
  });

  it("an error: the notice says why, as text", () => {
    const root = block(model(null), { check: { state: "error", title: "Needle could not read the home page", detail: `It answered HTTP 503. ${PAYLOAD}` } });
    expect(injected(root)).toEqual([]);
    expect(root.querySelector("#home-check-result .notice.notice-bad strong").textContent).toBe("Needle could not read the home page");
    expect(root.querySelector("#home-check-result .notice div").textContent).toContain(MARK);
  });

  it("after the check: the home page's name and favicon, with their status in word and symbol, and the headline", () => {
    const h = home({ names: names("Riverside Bikes", "Fietsen Gent"), favicon: answered("text/html", { status: 404 }) });
    const root = block(model(h), { check: { state: "done" } });
    expect(rowText(root, "Site name")).toBe("Riverside Bikes from WebSite structured data on the home page differs og:site_name: Fietsen Gent");
    expect(rowOf(root, "Site name").querySelector(".tag.warn .tag-sym").textContent).toBe("!");
    expect(rowText(root, "Favicon")).toBe(`doesn't load ${FAV}`);
    expect(rowOf(root, "Favicon").querySelector(".tag.warn .tag-sym").textContent).toBe("!");
    expect(rowText(root, "Home page")).toBe(HOME);
    expect(words(root.querySelector("#site-block-summary"))).toBe("Site name and favicon 2 problems");
    expect(root.querySelector("#site-block").dataset.finding).toBe("1");
    expect(words(root.querySelector("#home-check-result p"))).toBe("Home page checked: 2 problems");
    expect(root.querySelector("#home-check-result p .tag.warn")).not.toBeNull();
    // Under the button too, each problem in words, with the names as page text.
    expect([...root.querySelectorAll("#home-check-result li")].map(words)).toEqual([
      "The favicon doesn't load (HTTP 404)", "The site name differs: Riverside Bikes in WebSite data, Fietsen Gent in og:site_name"]);
    expect(root.querySelectorAll("#home-check-result li bdi")).toHaveLength(2);
    expect(words(root.querySelector("#home-check-result p.muted"))).toBe("Added to Fix this first.");
    expect(words(root.querySelector(".site-hint"))).toBe("Read from the home page. Google picks the site name and favicon itself, and may show other ones.");
  });

  it("a favicon that follows the guidelines: ok, its size and format; a small one: small, as information", () => {
    const fine = block(model(home({ favicon: answered(), measured: { href: FAV, w: 96, h: 96 } })), { check: { state: "done" } });
    expect(rowText(fine, "Favicon")).toBe(`ok ${FAV} 96×96 px, PNG`);
    expect(rowOf(fine, "Favicon").querySelector(".tag.good .tag-sym").textContent).toBe("✓");
    expect(words(fine.querySelector("#site-block-summary"))).toBe("Site name and favicon no problems found");
    expect(fine.querySelector("#site-block").dataset.finding).toBeUndefined();
    expect(words(fine.querySelector("#home-check-result"))).toBe("Home page checked: no problems found");
    const small = block(model(home({ favicon: answered(), measured: { href: FAV, w: 16, h: 16 } })), { check: { state: "done" } });
    expect(rowText(small, "Favicon")).toBe(`small ${FAV} 16×16 px, PNG · Google recommends larger than 48×48 px`);
    expect(rowOf(small, "Favicon").querySelector(".tag.info")).not.toBeNull();
  });

  it("a favicon Needle couldn't request or draw is never \"ok\": a note says so, and no problems found isn't green", () => {
    const cdn = icon({ href: "https://cdn.example.net/fav.png" });
    const r = issues(home({ icons: [cdn] }));
    expect([causes(r), r.ok, r.notes]).toEqual([[], false, ["on another host: Needle doesn't check that host's robots.txt", "Needle couldn't read its answer or size"]]);
    const noAnswer = home({ favicon: answered("", { status: 0, error: "Could not connect" }) });
    expect(issues(noAnswer).ok).toBe(false);
    for (const h of [home({ icons: [cdn] }), noAnswer]) {
      const root = block(model(h), { check: { state: "done" } });
      expect(rowOf(root, "Favicon").querySelector(".tag.good")).toBeNull();
      expect(rowText(root, "Favicon")).not.toMatch(/^ok /);
      expect(words(root.querySelector("#site-block-summary"))).toBe("Site name and favicon no problems found");
      expect(root.querySelector("#site-block-summary .tag.info")).not.toBeNull();
      expect(root.querySelector("#home-check-result p .tag.info")).not.toBeNull();
    }
    // Not before the check: on the home page itself, before "Check the favicon", nothing was tried.
    expect(issues(home({ source: "page", checked: false }), { pageUrl: HOME }).notes).toEqual([]);
  });

  it("a home page that redirects by refresh: the rows say where it leads and that Needle didn't follow it", () => {
    const root = block(model(home({ icons: [], names: names("", ""), refresh: { to: `${SITE}/nl/`, by: "meta refresh" } })), { check: { state: "done" } });
    expect(rowText(root, "Home page")).toBe(`${HOME} redirects to ${SITE}/nl/ (meta refresh); Needle didn't follow it`);
    expect(rowText(root, "Site name")).toBe("not found: the home page redirects (meta refresh), and Needle didn't follow it");
    expect(rowText(root, "Favicon")).toBe("none on this page, which redirects (meta refresh); Needle didn't follow it");
    expect(root.querySelector("#site-block").dataset.finding).toBeUndefined();
    expect(root.querySelector("#home-check-result p .tag.info")).not.toBeNull();
  });

  it("closed, with one problem: the summary says which; a missing favicon's row says what the check read", () => {
    const missing = block(model(home({ icons: [] })));
    expect(words(missing.querySelector("#site-block-summary"))).toBe("Site name and favicon no favicon");
    expect(rowText(missing, "Favicon")).toBe('missing no <link rel="icon"> in the home page\'s HTML before JavaScript');
    expect(words(block(model(home({ names: names("Riverside Bikes", "Fietsen Gent"), favicon: answered() }))).querySelector("#site-block-summary"))).toBe("Site name and favicon site names differ");
  });

  it("a favicon that didn't show in the preview is noted only for that address, not for the home page's other one", () => {
    expect(model(home(), {}, { failed: `${SITE}/other.png` }).failed).toBe(false);
    expect(model(home(), {}, { failed: FAV }).failed).toBe(true);
  });

  it("only the first 1 MB was read and no WebSite name was in it: it says so instead of \"not set\"", () => {
    const root = block(model(home({ names: names("", ""), truncated: true })), { check: { state: "done" } });
    expect(rowText(root, "Site name")).toBe("not found in the first 1 MB of the home page: Google may show riverside.example");
    expect(rowText(root, "Home page")).toBe(`${HOME} read the first 1 MB`);
  });

  it("a noindex home page: its causes stay visible as information, and the fold says why nothing is listed", () => {
    const root = block(model(home({ icons: [], robots: "noindex" })), { check: { state: "done" } });
    expect(words(root.querySelector("#site-block-summary"))).toBe("Site name and favicon noindex home page");
    expect(root.querySelector("#site-block").dataset.finding).toBeUndefined();
    expect(rowOf(root, "Favicon").querySelector(".tag.info")).not.toBeNull();
    expect(rowOf(root, "Favicon").querySelector(".tag.warn")).toBeNull();
    expect(words(root.querySelector(".home-noindex"))).toBe("The home page is set to noindex, so Needle lists no favicon or site name findings for it.");
    expect(words(root.querySelector("#home-check-result p"))).toBe("Home page checked: it is set to noindex");
    expect(root.querySelector("#home-check-result p.muted")).toBeNull();
  });

  it("the home page itself: a button for the favicon only, when there is one the tab or the popup can request", () => {
    const own = (icons) => sn.siteModel({ onpage: page({ url: HOME, icons }), home: sn.homeFromPage(page({ url: HOME, icons }), null), robotsTxt: ALLOW_ALL, mayLoad: () => true, now: NOW });
    const root = block(own([icon()]));
    expect(root.querySelector("#home-check").textContent).toBe("Check the favicon");
    expect(words(root.querySelector("#home-check-note"))).toBe("Requests the favicon file, to see how it answers and measure it.");
    expect(block(own([icon()]), { check: { state: "loading" } }).querySelector("#home-check-result .loading").textContent).toBe("Checking the favicon…");
    for (const none of [[], [icon({ href: "data:image/png;base64,AAAA" })], [icon({ hrefCut: true })], [icon({ href: "javascript:alert(1)" })]]) {
      expect(block(own(none)).querySelector("#home-check")).toBeNull();
    }
    // A favicon on another host: only when the popup may draw it (the tab can't request it).
    const cdn = [icon({ href: "https://cdn.example/fav.png" })];
    const ownCdn = (mayLoad) => sn.siteModel({ onpage: page({ url: HOME, icons: cdn }), home: sn.homeFromPage(page({ url: HOME, icons: cdn }), null), robotsTxt: ALLOW_ALL, mayLoad, now: NOW });
    expect(block(ownCdn(() => false)).querySelector("#home-check")).toBeNull();
    expect(block(ownCdn(() => true)).querySelector("#home-check")).not.toBeNull();
    // Before the click, the home page's own data already makes its findings: here, no favicon.
    const missing = block(own([]));
    expect(rowText(missing, "Favicon")).toBe('missing no <link rel="icon"> on the home page');
    expect(missing.querySelector("#site-block").dataset.finding).toBe("1");
  });

  it("the preview shows the home page's name and favicon once read; one that doesn't load is the empty circle", () => {
    const shown = parse(views.serpPreviewHtml({ title: "T", description: "D", site: model(home({ names: names("Riverside Bikes", "") })) }));
    expect(words(shown.querySelector(".g-sitename"))).toBe("Riverside Bikes");
    expect(shown.querySelector("img#g-favicon").getAttribute("src")).toBe(FAV);
    const broken = parse(views.serpPreviewHtml({ title: "T", description: "D", site: model(home({ favicon: answered("text/html", { status: 404 }) })) }));
    expect(broken.querySelector("img")).toBeNull();
    expect(broken.querySelector(".g-favicon-none")).not.toBeNull();
  });

  it("page text from the home page stays text: names, the favicon's address, the home page's address", () => {
    const h = home({ url: `${HOME}?q=${PAYLOAD}`, names: names(`${PAYLOAD}Riverside`, `${PAYLOAD}Other`), icons: [icon({ href: `${FAV}?q=${PAYLOAD}`, rel: `icon ${PAYLOAD}` })],
      favicon: { href: `${FAV}?q=${PAYLOAD}`, status: 200, contentType: `image/svg+xml; ${PAYLOAD}`, error: "" }, refresh: { to: `${SITE}/nl/?r=${PAYLOAD}`, by: "meta refresh" } });
    const root = block(model(h), { check: { state: "done" } });
    expect(injected(root)).toEqual([]);
    for (const label of ["Site name", "Favicon", "Home page"]) expect(rowText(root, label), label).toContain(MARK);
    expect(rowText(root, "Home page")).toMatch(new RegExp(`redirects to ${SITE}/nl/\\?r=.*${MARK}`));
    // The robots.txt rule in the fold's row is the site's text too. A rule must match the favicon's path,
    // where "<" is always percent-encoded, so the attempt is an entity that would turn into a "<".
    const ruledHref = `${SITE}/fav'&lt;img.png`;
    const ruled = home({ icons: [icon({ href: ruledHref })], favicon: { href: ruledHref, status: 200, contentType: "image/png", error: "" } });
    const ruledRoot = block(model(ruled, {}, { robotsTxt: robotsFile("User-agent: *\nDisallow: /fav'&lt;img\n") }), { check: { state: "done" } });
    expect(rowText(ruledRoot, "Favicon")).toContain("robots.txt: Disallow: /fav'&lt;img");
    expect(ruledRoot.querySelector("img")).toBeNull();
    const f = byId(findingsFor(h), "site-name");
    expect(f.why).toContain(MARK);
    expect(injected(parse(views.serpPreviewHtml({ title: "T", description: "D", site: model(h) })))).toEqual([]);
  });
});

describe("the report: the home page's rows as text, never its favicon as an image", () => {
  const report = (homeSignals, technical = cleanTech) => new DOMParser().parseFromString(buildHtmlReport({ url: DEEP, onpage: { ...cleanPage }, technical, offpage: null, geo: null, health: null,
    verdict: null, theme: "light", version: "0.0.0", now: NOW, homeSignals }), "text/html");
  const cell = (doc, label) => { const th = [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === label); return th && words(th.nextElementSibling); };

  it("after the check: the home page's site name and favicon, with their status words", () => {
    const doc = report(home({ names: names("Riverside Bikes", "Fietsen Gent"), favicon: answered("image/svg+xml") }));
    expect(cell(doc, "Site name")).toBe("Riverside Bikes from WebSite structured data on the home page differs og:site_name: Fietsen Gent");
    expect(cell(doc, "Favicon")).toBe(`format ${FAV} SVG`);
    expect(cell(doc, "Home page")).toBe(HOME);
    expect([...doc.querySelectorAll("img")].filter((i) => (i.getAttribute("src") || "").includes("favicon"))).toEqual([]);
  });

  it("a blocked favicon: the rule in the row, as in the popup", () => {
    const doc = report(home({ favicon: answered() }), { ...cleanTech, robotsTxt: robotsFile("User-agent: *\nDisallow: /favicon.png\n") });
    expect(cell(doc, "Favicon")).toBe(`blocked ${FAV} PNG · robots.txt: Disallow: /favicon.png`);
  });

  it("hostile home page text is escaped", () => {
    const doc = report(home({ url: `${HOME}?q=${PAYLOAD}`, names: names(`${PAYLOAD}A`, `${PAYLOAD}B`), icons: [icon({ href: `${FAV}?q=${PAYLOAD}` })] }));
    expect(injected(doc)).toEqual([]);
    for (const label of ["Site name", "Favicon", "Home page"]) expect(cell(doc, label), label).toContain(MARK);
  });

  it("without the check, a deeper page's rows are as before", () => {
    const doc = report(null);
    expect(cell(doc, "Site name")).toBe("not declared on this page; Google reads the home page's");
    expect(cell(doc, "Home page")).toBeUndefined();
  });
});

describe("the preview's demo site answers the home page check", () => {
  // Run the stub as dev/preview/serve.js serves it; its synchronous requests read the repo's files.
  const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
  const demo = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
  const origin = new URL(demo.url).origin;

  it("its home page names the site in WebSite data and og:site_name, and declares a PNG favicon that answers", async () => {
    history.replaceState(null, "", "/popup.html?delay=0");
    window.XMLHttpRequest = class {
      open(_method, url) { this.url = url; }
      send() { const f = FILES[this.url]; this.status = f ? 200 : 404; this.responseText = f ? readFileSync(path.join(ROOT, f), "utf8") : ""; }
    };
    delete window.chrome;
    (0, eval)(readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8"));
    const fetcher = async (requests) => (await window.chrome.scripting.executeScript({ target: { tabId: 1 }, func: function pageFetchAll() {}, args: [requests] }))[0].result;
    const h = await sn.readHomePage(fetcher, demo.url);
    expect(h.names).toEqual({ websiteName: "Riverside Bikes", alternateNames: [], ogSiteName: "Riverside Bikes" });
    expect(h.icons.map((i) => [i.href, i.type, i.sizes])).toEqual([[`${origin}/favicon.png`, "image/png", "32x32"]]);
    const full = await sn.faviconFacts(h, { fetcher, pageUrl: demo.url, mayLoad: () => false });
    expect(full.favicon).toEqual({ href: `${origin}/favicon.png`, status: 200, contentType: "image/png", error: "" });
    expect(sn.homeHeadline(sn.homeIssues(full, { pageUrl: demo.url, robotsTxt: robotsFile(demo.pages[`${origin}/robots.txt`].text), now: NOW }))).toEqual({ text: "Home page checked: no problems found", kind: "good" });
  });
});
