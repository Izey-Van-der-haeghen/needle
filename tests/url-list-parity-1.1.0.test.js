// Step 25 of 1.1.0 (N5): the rules for a list of pages run on serverOnpage (DOMParser, in the popup) where the
// current page's run on content.js (the DOM). Both must read the same HTML alike, or a page would get one
// verdict in the list and another when opened (spec section 7, tests 21 to 24). The content side is the real
// content.js in jsdom with scripting on, as Chrome runs it; the server side is serverOnpage with jsdom's
// DOMParser. Includes the review's fixtures: M1 (an <img> in <head> before the canonical), M2 (a "<noscript>"
// inside a script or title) and M3 (aria-hidden headings, and headings hidden by an ancestor).
import { describe, it, expect, beforeAll, vi } from "vitest";
import { JSDOM } from "jsdom";
import { analyze, html } from "./helpers/content-harness.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { withoutNoscript, readRobots, analyzeTechnical, serverSentThePage } from "../lib/technical.js";
import { collectFindings } from "../lib/findings.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { URL_LIST_RULES, rowFor } from "../lib/url-list.js";
import { serverView } from "../lib/crawler-view.js";
import { computeIndexability } from "../lib/popup-compute.js";

const URL = "https://www.example.com/page/";
const AT = new Date(2027, 0, 10, 12);
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const BASIC = '<meta name="viewport" content="width=device-width"><meta name="description" content="A description of this page that is long enough to be shown whole in Google results today.">';
const TEXT = `<p>${words(200)}</p>`;
const ld = (obj) => `<script type="application/ld+json">${typeof obj === "string" ? obj : JSON.stringify(obj)}</script>`;
const nested = (n) => { let v = { "@type": "Thing", name: "deep" }; for (let i = 0; i < n; i++) v = { "@type": "Thing", child: v }; return { "@context": "https://schema.org", ...v }; };

/** [name, head, body, lang] — html(body, head) as the content harness builds it; lang on <html> when given. */
const FIXTURES = [
  ["plain article", `<title>Bike repairs and servicing in Riverside today</title>${BASIC}<link rel="canonical" href="${URL}"><meta property="og:image" content="/i.png">`, `<h1>Bike repairs</h1><h2>Prices</h2>${TEXT}`, "en"],
  ["missing title", BASIC, `<h1>No title here</h1>${TEXT}`],
  ["long title", `<title>${"A very long title that goes on ".repeat(5)}</title>${BASIC}`, `<h1>Long</h1>${TEXT}`],
  ["short title and description", '<title>Hi</title><meta name="description" content="Short.">', `<h1>Short</h1>${TEXT}`],
  ["long description", `<title>Bike repairs and servicing in Riverside today</title><meta name="description" content="${"Long description words ".repeat(20)}">`, `<h1>x</h1>${TEXT}`],
  ["description outside head", '<title>Description after an image</title><img src="/p.gif"><meta name="description" content="After the image">', `<h1>x</h1>${TEXT}`],
  ["two canonicals", `<title>Two canonicals on one page here</title><link rel="canonical" href="${URL}"><link rel="canonical" href="https://www.example.com/other/">`, `<h1>x</h1>${TEXT}`],
  ["canonical elsewhere", `<title>A canonical to another page here</title><link rel="canonical" href="https://www.example.com/other/#top">`, `<h1>x</h1>${TEXT}`],
  ["canonical outside head", `<title>A canonical in the body of the page</title>`, `<link rel="canonical" href="${URL}"><h1>x</h1>${TEXT}`],
  ["relative canonical with base href", '<base href="https://cdn.example.com/base/"><title>Relative canonical against a base</title><link rel="canonical" href="page/?a=1">', `<h1>x</h1><img src="http://cdn.example.com/a.jpg">${TEXT}`],
  ["noindex for robots, googlebot and bingbot", '<title>noindex everywhere on this page</title><meta name="robots" content="noindex, follow"><meta name="googlebot" content="noarchive"><meta name="bingbot" content="nocache">', `<h1>x</h1>${TEXT}`],
  ["noindex for Bing only", '<title>noindex for Bing only on this page</title><meta name="bingbot" content="noindex">', `<h1>x</h1>${TEXT}`],
  ["nosnippet and max-snippet", '<title>Snippets limited on this page here</title><meta name="robots" content="max-snippet:0"><meta name="googlebot" content="nosnippet">', `<h1>x</h1>${TEXT}`],
  ["Bing noarchive", '<title>Copilot noarchive on this page here</title><meta name="bingbot" content="noarchive">', `<h1>x</h1>${TEXT}`],
  ["Bing nocache", '<title>Copilot nocache on this page here</title><meta name="msnbot" content="nocache">', `<h1>x</h1>${TEXT}`],
  ["Bing ai-grounding", '<title>Copilot ai-grounding on this page here</title><meta name="bingbot" content="ai-grounding:disallow">', `<h1>x</h1>${TEXT}`],
  ["no viewport and no lang", "<title>No viewport and no language here</title>", `<h1>x</h1>${TEXT}`],
  ["skipped headings", "<title>Headings that skip levels here</title>", `<h1>One</h1><h3>Three</h3><h6>Six</h6>${TEXT}`],
  ["no H1", "<title>A page without any H1 heading</title>", `<h2>Two</h2>${TEXT}`],
  ["two H1s", "<title>A page with two H1 headings here</title>", `<h1>One</h1><h1>Two <br>lines<script>void 0</script></h1>${TEXT}`],
  ["H1 as a logo", "<title>An H1 that is only a logo image</title>", `<h1><img src="/logo.png" alt="Riverside Bikes"></h1>${TEXT}`],
  ["hreflang in head and body", `<title>Hreflang links in head and in body</title><link rel="alternate" hreflang="en" href="${URL}"><link rel="alternate" hreflang="english" href="https://www.example.com/en/">`, `<link rel="alternate" hreflang="fr" href="https://www.example.com/fr/"><h1>x</h1>${TEXT}`],
  ["invalid JSON-LD", '<title>Structured data that cannot be read</title>', `${ld("{ not json")}<h1>x</h1>${TEXT}`],
  ["JSON-LD 65 levels deep", "<title>Structured data nested too deep here</title>", `${ld(nested(65))}<h1>x</h1>${TEXT}`],
  ["FAQ with repeated questions", "<title>FAQ with the same question twice</title>", `${ld({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [
    { "@type": "Question", name: "Do you fix e-bikes?", acceptedAnswer: { "@type": "Answer", text: "Yes." } },
    { "@type": "Question", name: "Do you fix e-bikes?", acceptedAnswer: { "@type": "Answer", text: "Yes, we do." } }] })}<h1>x</h1>${TEXT}`],
  // X16 (step 24): a starter published with a placeholder left in.
  ["published starter placeholder", "<title>A starter published with its placeholder</title>", `${ld({ "@context": "https://schema.org", "@type": "Article", headline: "x",
    author: { "@type": "Person", name: "REPLACE: the author's name, as the byline shows it" } })}<h1>x</h1>${TEXT}`],
  ["Product without required fields", "<title>A product without its required fields</title>", `${ld({ "@context": "https://schema.org", "@graph": [{ "@type": "Product", description: "x" }, { "@type": "BreadcrumbList", itemListElement: [] }] })}<h1>x</h1>${TEXT}`],
  ["mixed content", "<title>An http image on an https page here</title>", `<h1>x</h1><img src="http://www.example.com/a.jpg"><script src="http://cdn.example.com/a.js"></script>${TEXT}`],
  ["noscript img in head, then canonical", `<title>A noscript pixel before the canonical</title><noscript><img src="https://px.example/p.gif"></noscript><link rel="canonical" href="${URL}"><meta name="description" content="After the noscript">`, `<h1>x</h1>${TEXT}`],
  ["local canonical and og:url", '<title>Left over from development on this page</title><link rel="canonical" href="http://localhost:3000/page/"><meta property="og:url" content="http://127.0.0.1/page">', `<h1>x</h1>${TEXT}`],
  // M1: an element not allowed in <head> closes it, so the canonical after it is in <body>.
  ["M1: img in head before the canonical", `<img src="/p.gif"><link rel="canonical" href="https://www.example.com/c"><title>Canonical after an image</title>`, `<h1>x</h1>${TEXT}`],
  // M2: "<noscript>" as text inside a script or a title is no element.
  ["M2: <noscript> inside a script", `<script>var s = "<noscript>";</script><title>Real title of this page here</title><link rel="canonical" href="${URL}"><meta name="viewport" content="width=device-width">`, `<h1>Real H1</h1>${TEXT}`],
  ["M2: <noscript> inside the title", `<title>Use <noscript> wisely, a guide for authors</title><link rel="canonical" href="${URL}">`, `<h1>Guide</h1>${TEXT}`],
  // M3: aria-hidden hides from screen readers only; [hidden] and an inline style on an ancestor hide.
  ["M3: aria-hidden H1", "<title>An aria-hidden H1 is still visible</title>", `<h1 aria-hidden="true">Visible title</h1>${TEXT}`],
  ["M3: H1 inside a hidden ancestor", "<title>H1 inside hidden blocks on this page</title>", `<div hidden><h1>Hidden one</h1></div><section style="display: none"><h1>Hidden two</h1></section><div style="visibility:hidden"><h2>Hidden three</h2></div><h1>Shown</h1>${TEXT}`],
  ["M3: hidden H1 by its own style", "<title>H1 hidden by its own inline style</title>", `<h1 style="display:none">Hidden</h1><h2>Two</h2>${TEXT}`],
  // The review round: "<noscript>" or "<script>" inside an attribute value is part of the value (as M2).
  ["attr noscript unclosed, meta first", `<meta name="description" content="How to use the <noscript> tag for lazy images, with examples for authors."><title>A guide to the noscript tag here</title><meta name="viewport" content="width=device-width"><link rel="canonical" href="${URL}"><meta property="og:image" content="/i.png">`, `<h1>Noscript guide</h1>${TEXT}`, "en"],
  ["attr noscript unclosed, in body img alt", `<title>An image whose alt text names noscript</title>${BASIC}`, `<img alt="the <noscript> fallback"><h1>Real H1</h1>${TEXT}`],
  ["attr script opener hides real noscript", `<meta name="x" content="<script>"><title>A script opener in an attribute here</title><noscript><img src="https://px.example/p.gif"></noscript><link rel="canonical" href="${URL}">`, `<h1>x</h1>${TEXT}`],
  // An http <base href> makes a relative resource on an https page mixed content.
  ["http base href, relative image", `<base href="http://www.example.com/"><title>An http base under an https page here</title>`, `<h1>x</h1><img src="a.jpg">${TEXT}`],
  ["description over several lines", `<title>A description that runs over lines</title><meta name="description" content="
      A description that runs over several lines,
      with indents, as templates write it.  ">`, `<h1>x</h1>${TEXT}`],
  ["two canonicals that differ only in the fragment", `<title>Two canonicals with fragments only</title><link rel="canonical" href="https://www.example.com/c#a"><link rel="canonical" href="https://www.example.com/c#b">`, `<h1>x</h1>${TEXT}`],
  ["until-found text in a heading", "<title>A heading with until-found text in it</title>", `<h1>Shown <span hidden="until-found">found later</span><span hidden>never</span></h1>${TEXT}`],
  ["heading over 200 characters", "<title>A heading longer than two hundred</title>", `<h1>${"Long heading words ".repeat(20)}</h1>${TEXT}`],
  // White space before a heading's words counts as one character, as content.js collapses it (a confirm round).
  ["heading after 5,000 spaces", "<title>A heading after a lot of white space</title>", `<h1>${" ".repeat(5000)}Real heading</h1>${TEXT}`],
  ["heading inside 120 indented spans", "<title>A heading inside many indented spans</title>", `<h1>${Array.from({ length: 120 }, () => `\n${" ".repeat(40)}<span>`).join("")}Deep heading${"</span>".repeat(120)}</h1>${TEXT}`],
  ["pretty-printed SVG before the heading's words", "<title>An SVG logo before the words of the H1</title>", `<h1><svg>${Array.from({ length: 200 }, () => `\n${" ".repeat(30)}<path d="M0 0"/>`).join("")}<title>Logo</title></svg> Words after</h1>${TEXT}`],
  ["more than 20 mixed items", "<title>Twenty-five http images on this page</title>", `<h1>x</h1>${Array.from({ length: 25 }, (_, i) => `<img src="http://www.example.com/${i}.jpg">`).join("")}${TEXT}`]
];

let Parser;
const both = {};
beforeAll(async () => {
  Parser = new JSDOM("").window.DOMParser;
  for (const [name, head, body, lang] of FIXTURES) {
    let page = html(body, head);
    if (lang) page = page.replace("<html>", `<html lang="${lang}">`);
    const content = await analyze(page, { url: URL });
    const server = serverOnpage(page, URL, Parser);
    both[name] = { content, server, page };
  }
}, 60000);

const visible = (d) => (d.headings || []).filter((h) => !h.hidden).map((h) => `${h.level} ${h.text}`);
const hidden = (d) => (d.headings || []).filter((h) => h.hidden).map((h) => `${h.level} ${h.text}`);
const fields = (d) => ({
  title: d.title, description: d.description, canonical: d.canonical, robots: d.robots, lang: d.lang, viewport: d.viewport,
  ogImage: d.og?.image || "", ogUrl: d.og?.url || "", visible: visible(d), hidden: hidden(d),
  hreflang: (d.hreflang || []).map((h) => `${h.lang} ${h.href}`), hreflangOutsideHead: d.hreflangOutsideHead,
  schema: (d.schema || []).map((s) => (s.type === "Invalid JSON" ? `Invalid JSON: ${s.raw.error.startsWith("Nested") ? s.raw.error : "syntax"}` : s.type)),
  mixed: (d.mixedContent || []).map((m) => `${m.tag} ${m.url}`),
  descriptionOutsideHead: d.descriptionOutsideHead, canonicalOutsideHead: d.canonicalOutsideHead, canonicalDistinct: d.canonicalDistinct
});

const robotsTxt = (text) => ({ ...readRobots({ ok: true, status: 200, headers: { "content-type": "text/plain" }, text }), pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } });
const TECH = { status: 200, finalUrl: URL, redirected: false, fetchError: null, headers: {}, robotsTxt: robotsTxt("User-agent: *\nDisallow:\n"), sitemap: null, raw: null };
const GEO = { aiAccess: analyzeAIAccess({ text: "User-agent: *\nDisallow:\n" }, "/page/") };
const listIds = (onpage, { tech = TECH, geo = GEO, now = AT } = {}) => collectFindings({ onpage, tech, geo, now }).map((f) => f.id).filter((id) => URL_LIST_RULES.has(id)).sort();

describe("serverOnpage reads the server HTML as content.js reads the page", () => {
  it("21. field parity on every fixture, <noscript> in head and <base href> included", () => {
    for (const [name] of FIXTURES) {
      const { content, server } = both[name];
      expect(fields(server), name).toEqual(fields(content));
    }
    // Not vacuous: the fixtures do differ where they should.
    expect(both["M1: img in head before the canonical"].server.canonical).toBe("");
    expect(both["M1: img in head before the canonical"].server.canonicalOutsideHead).toBe(true);
    expect(both["noscript img in head, then canonical"].server.canonical).toBe(URL);
    expect(both["noscript img in head, then canonical"].server.descriptionOutsideHead).toBe(false);
    expect(both["relative canonical with base href"].server.canonical).toBe("https://cdn.example.com/base/page/?a=1");
    expect(both["M2: <noscript> inside a script"].server.title).toBe("Real title of this page here");
    expect(both["M2: <noscript> inside the title"].server.title).toBe("Use <noscript> wisely, a guide for authors");
    expect(visible(both["M3: aria-hidden H1"].server)).toEqual(["1 Visible title"]);
    expect(hidden(both["M3: H1 inside a hidden ancestor"].server)).toEqual(["1 Hidden one", "1 Hidden two", "2 Hidden three"]);
    // The review round's fixtures, each where it could go wrong.
    expect(both["attr noscript unclosed, meta first"].server).toMatchObject({ title: "A guide to the noscript tag here", canonical: URL, viewport: "width=device-width" });
    expect(visible(both["attr noscript unclosed, in body img alt"].server)).toEqual(["1 Real H1"]);
    expect(both["attr script opener hides real noscript"].server).toMatchObject({ canonical: URL, canonicalOutsideHead: false });
    expect(both["http base href, relative image"].server.mixedContent).toEqual([{ tag: "img", url: "http://www.example.com/a.jpg" }]);
    expect(both["description over several lines"].server.description).toBe("A description that runs over several lines, with indents, as templates write it.");
    expect(both["two canonicals that differ only in the fragment"].server.canonicalDistinct).toBe(1);
    expect(visible(both["until-found text in a heading"].server)).toEqual(["1 Shown found later"]);
    expect([...both["heading over 200 characters"].server.headings[0].text]).toHaveLength(200);
    expect(visible(both["heading after 5,000 spaces"].server)).toEqual(["1 Real heading"]);
    expect(visible(both["heading inside 120 indented spans"].server)).toEqual(["1 Deep heading"]);
    expect(visible(both["pretty-printed SVG before the heading's words"].server)).toEqual(["1 Words after"]);
    expect(both["more than 20 mixed items"].server.mixedContent).toHaveLength(20);
  });

  it("21. a <base href> that isn't http(s) is ignored: addresses resolve against the page, as Chrome's base URL does", () => {
    // Not in FIXTURES: jsdom keeps a javascript: base URL, where the HTML standard (and Chrome) falls back to the
    // document's address, so the content harness can't stand for Chrome here.
    const page = html(`<h1>x</h1><img src="http://cdn.example.com/a.jpg">${TEXT}`, '<base href="javascript:void(0)"><title>A base that is not a web address</title><link rel="canonical" href="page/?b=1">');
    expect(serverOnpage(page, URL, Parser).canonical).toBe("https://www.example.com/page/page/?b=1");
  });

  it("22. finding parity: the same IDs within URL_LIST_RULES on every fixture, with the same server answer", () => {
    for (const [name] of FIXTURES) {
      const { content, server } = both[name];
      expect(listIds(server), name).toEqual(listIds(content));
    }
    // The M1 page: canonical-missing and canonical-body on both sides (the review found the list gave only one).
    expect(listIds(both["M1: img in head before the canonical"].server)).toEqual(expect.arrayContaining(["canonical-body", "canonical-missing"]));
    // The M2 pages keep their title, canonical and H1, also with the "<noscript>" in an attribute.
    for (const name of ["M2: <noscript> inside a script", "M2: <noscript> inside the title", "attr noscript unclosed, meta first"]) {
      expect(listIds(both[name].server), name).not.toEqual(expect.arrayContaining(["title-missing"]));
      expect(listIds(both[name].server), name).not.toContain("h1-missing");
      expect(listIds(both[name].server), name).not.toContain("canonical-missing");
    }
  });

  it("23. every ID in URL_LIST_RULES fires in at least one fixture or server answer", () => {
    const fired = new Set(FIXTURES.flatMap(([name]) => listIds(both[name].server)));
    const plain = both["plain article"].server;
    const withTech = (tech, geo = GEO, now = AT) => listIds(plain, { tech: { ...TECH, ...tech }, geo, now }).forEach((id) => fired.add(id));
    withTech({ status: 404 });
    withTech({ redirected: true, finalUrl: "https://www.example.com/new/" });
    withTech({ headers: { "x-robots-tag": "noindex" } });
    withTech({ robotsTxt: { ...TECH.robotsTxt, pathAllowed: { allowed: false, rule: "Disallow: /" } } });
    withTech({ robotsTxt: { ...TECH.robotsTxt, bingAllowed: { allowed: false, rule: "Disallow: /" } } });
    withTech({ robotsTxt: { ok: false, status: 503, sitemaps: [], pathAllowed: null } });
    withTech({ robotsTxt: { ok: false, status: 0, error: "Failed", sitemaps: [], pathAllowed: null } });
    withTech({ robotsTxt: { ...TECH.robotsTxt, pathAllowed: { allowed: null, rule: null, unchecked: true } } });
    withTech({ finalUrl: "http://www.example.com/page/" });
    withTech({}, { aiAccess: analyzeAIAccess({ text: "User-agent: PerplexityBot\nUser-agent: Google-Extended\nDisallow: /\n# BEGIN Cloudflare Managed content\n" }, "/page/") });
    // A meta refresh, as the list puts the server's into the server check (rowFor): to another page, and to itself.
    const refreshed = (refresh) => ({ raw: { challenge: false, view: { refresh } } });
    withTech(refreshed({ delay: 0, url: "https://www.example.com/new/", self: false }));
    withTech(refreshed({ delay: 0, url: URL, self: true }));
    // After 1 March 2027 Bing no longer reads noarchive for Copilot.
    listIds(both["Bing noarchive"].server, { now: new Date(2027, 2, 2, 12) }).forEach((id) => fired.add(id));
    expect([...URL_LIST_RULES].filter((id) => !fired.has(id))).toEqual([]);
  });

  it("24. known divergence D1, pinned: an H1 hidden by a stylesheet is hidden for content.js and visible in the server HTML", async () => {
    const style = "<style>.x { display: none }</style><title>An H1 hidden by a stylesheet rule</title>";
    const one = html(`<h1 class="x">Hidden by CSS</h1>${TEXT}`, style);
    const two = html(`<h1 class="x">Hidden by CSS</h1><h1>Shown</h1>${TEXT}`, style);
    const ids = async (page) => [
      collectFindings({ onpage: await analyze(page, { url: URL }), tech: TECH, geo: GEO, now: AT }).map((f) => f.id).filter((id) => id.startsWith("h1-")).sort(),
      collectFindings({ onpage: serverOnpage(page, URL, Parser), tech: TECH, geo: GEO, now: AT }).map((f) => f.id).filter((id) => id.startsWith("h1-")).sort()
    ];
    // content.js: h1-hidden (excluded from the list, as it needs computed style); the server HTML counts the H1.
    expect(await ids(one)).toEqual([["h1-hidden"], []]);
    // With a second H1: content.js sees one visible H1, the server HTML two (h1-multiple, low).
    expect(await ids(two)).toEqual([["h1-hidden"], ["h1-multiple"]]);
  });
});

// Step 8's meta refresh in the list (the merge onto main): meta-refresh and meta-refresh-reload need only the
// server HTML and its Refresh header, so the list runs them. On-page reads the refresh from the server check:
// analyzeTechnical, then the popup's server view of the HTML (lib/crawler-view.js serverView); the list reads
// it with serverOnpage and rowFor. Both must give the same finding and verdict, and neither one when the
// server answered another address or an error (pageRefresh's guard).
describe("meta refresh and the Refresh header: the list reads them as On-page's server check does", () => {
  const refresh = (content) => `<meta http-equiv="refresh" content="${content}">`;
  const PAGE_HEAD = `<title>Bike repairs and servicing in Riverside today</title>${BASIC}<link rel="canonical" href="${URL}"><meta property="og:image" content="/i.png">`;
  const ROBOTS = { ok: true, status: 200, url: "https://www.example.com/robots.txt", headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\n" };
  /** [name, head, body, answer (status, headers, redirected, url), the refresh finding (id, severity) or null] */
  const CASES = [
    ["at once to another page", refresh("0; url=/new/"), "", {}, ["meta-refresh", "high"]],
    ["after 5 seconds to another page", refresh("5; url=https://www.example.com/later/"), "", {}, ["meta-refresh", "medium"]],
    ["reloads itself at once (a cookie bounce)", refresh("0"), "", {}, ["meta-refresh-reload", "low"]],
    ["reloads itself every 30 seconds", refresh("30"), "", {}, ["meta-refresh-reload", "low"]],
    ["reloads itself after more than 20 hours", refresh("80000"), "", {}, null],
    ["only to a #fragment of the page", refresh("0; url=#top"), "", {}, null],
    ["an invalid one doesn't count, a valid one does", `${refresh("soon")}${refresh("3; url=/later/")}`, "", {}, ["meta-refresh", "medium"]],
    ["of two valid ones, the sooner counts, as in Chrome", `${refresh("30; url=/later/")}${refresh("0; url=/now/")}`, "", {}, ["meta-refresh", "high"]],
    ["a javascript: address is none", refresh("0; url=javascript:alert(1)"), "", {}, null],
    ["inside <noscript>", `<noscript>${refresh("0; url=/no-js/")}</noscript>`, "", {}, null],
    ["as text in a script", `<script>var s = '${refresh("0; url=/x/")}';</script>`, "", {}, null],
    ["relative, under a <base href>", `<base href="https://www.example.com/base/">${refresh("0; url=next/")}`, "", {}, ["meta-refresh", "high"]],
    ["upper case and quotes", `<meta HTTP-EQUIV="Refresh" content="0;URL='/new/'">`, "", {}, ["meta-refresh", "high"]],
    ["in the body", "", refresh("2; url=/b/"), {}, ["meta-refresh", "medium"]],
    ["the Refresh header, at once", "", "", { headers: { refresh: "0; url=https://www.example.com/moved/" } }, ["meta-refresh", "high"]],
    ["the Refresh header, when it comes sooner than a meta refresh", refresh("20; url=/m/"), "", { headers: { refresh: "10; url=/h/" } }, ["meta-refresh", "medium"]],
    ["a meta refresh, when it comes sooner than the Refresh header", refresh("0; url=/m/"), "", { headers: { refresh: "10; url=/h/" } }, ["meta-refresh", "high"]],
    // pageRefresh's guard: another address's or an error page's refresh isn't this page's.
    ["a redirected answer's meta refresh", refresh("0; url=/elsewhere/"), "", { redirected: true, url: "https://www.example.com/new-home/" }, null],
    ["an error page's Refresh header", "", "", { status: 404, headers: { refresh: "0; url=https://www.example.com/" } }, null]
  ];
  const pick = (list) => list.filter((f) => f.id.startsWith("meta-refresh")).map((f) => `${f.id} ${f.severity}: ${f.title}`);
  /** One answer read both ways: On-page's findings (the server check, its server view, content.js) and the list's row. */
  async function bothSides(text, { status = 200, headers = {}, redirected = false, url: finalUrl = URL } = {}) {
    const answer = { ok: status < 400, status, url: finalUrl, redirected, text, truncated: false, ms: 5, headers: { "content-type": "text/html; charset=utf-8", ...headers } };
    // On-page: the server check, then the popup's server view of the HTML it kept.
    const fetcher = async (requests) => requests.map((r) => (r.url === URL ? answer : r.url.endsWith("/robots.txt") ? ROBOTS : { ok: false, status: 404, url: r.url, headers: {}, text: "" }));
    const tech = await analyzeTechnical(URL, fetcher, { keepHtml: true });
    const served = tech.html;
    delete tech.html;
    if (tech.raw) tech.raw.view = serverView(served, tech.finalUrl, { truncated: !!tech.raw.truncated, DOMParserImpl: Parser });
    const content = await analyze(text, { url: URL });
    const onPage = collectFindings({ onpage: content, tech, geo: GEO, now: AT });
    // The list: the same answer through rowFor.
    const row = rowFor(URL, answer, { origin: { robotsTxt: readRobots(ROBOTS), skipRobots: false, spent: 0 }, parse: (h, u) => serverOnpage(h, u, Parser), measure: { titlePx: () => 0, descPx: () => 0 }, at: AT });
    return { content, tech, onPage, row };
  }

  it.each(CASES)("22. %s", async (name, head, body, over, expected) => {
    const text = html(`${body}<h1>Bike repairs</h1>${TEXT}`, `${PAGE_HEAD}${head}`).replace("<html>", '<html lang="en">');
    const { status = 200 } = over;
    const { content, tech, onPage, row } = await bothSides(text, over);
    expect(pick(row.findings), name).toEqual(pick(onPage));
    expect(row.findings.filter((f) => f.id.startsWith("meta-refresh")).map((f) => [f.id, f.severity])[0] || null, name).toEqual(expected);
    // A refresh at 0 s makes the HTML a stub (serverSentThePage): the row is judged as a redirect's (step 26a, seam
    // review F1, tests/url-list-seam-1.1.0.test.js), its verdict still On-page's. One that reloads itself hides the
    // page sent with cookies, which the list never reads: where On-page's answer is Indexable, it says Not checked.
    expect(row.state, name).toBe(status >= 400 ? "error" : over.redirected ? "redirect" : serverSentThePage(tech) ? "ok" : "refresh");
    const onPageVerdict = (({ level, verdict }) => ({ level, verdict }))(computeIndexability(content, tech));
    if (row.state === "ok" || row.state === "refresh") expect(row.indexability, name).toEqual(row.refresh?.self && onPageVerdict.verdict === "Indexable" ? null : onPageVerdict);
  });

  it("22. an instant refresh to another page makes the row's verdict Redirected, as On-page's", () => {
    const text = html(`<h1>Moved</h1>${TEXT}`, `${PAGE_HEAD}${refresh("0; url=/new/")}`).replace("<html>", '<html lang="en">');
    const row = rowFor(URL, { ok: true, status: 200, url: URL, redirected: false, text, headers: { "content-type": "text/html" } },
      { origin: { robotsTxt: readRobots(ROBOTS), skipRobots: false, spent: 0 }, parse: (h, u) => serverOnpage(h, u, Parser), measure: { titlePx: () => 0, descPx: () => 0 }, at: AT });
    expect(row.indexability).toEqual({ level: "warn", verdict: "Redirected" });
    expect(row.findings.find((f) => f.id === "meta-refresh")?.title).toBe("This page redirects at once (meta refresh)");
  });

  // Step 23b (the merge onto main): local-refs also reads the refresh, through the same pageRefresh, and the
  // list runs local-refs. A refresh to a local address is named in the row as in On-page's Fix this first
  // (a row keeps a finding's ID, severity, title and fix; On-page's examples name the place).
  it.each([
    ["a meta refresh", refresh("5; url=http://localhost:3000/new/"), {}, "localhost:3000", "meta refresh: http://localhost:3000/new/"],
    ["the Refresh header", "", { headers: { refresh: "5; url=http://10.0.0.2/new/" } }, "10.0.0.2", "Refresh header: http://10.0.0.2/new/"],
    ["a meta refresh only inside <noscript>", `<noscript>${refresh("0; url=http://localhost/")}</noscript>`, {}, null, null]
  ])("22. a refresh to a local address, %s: local-refs as On-page's", async (name, head, over, host, example) => {
    const text = html(`<h1>Bike repairs</h1>${TEXT}`, `${PAGE_HEAD}${head}`).replace("<html>", '<html lang="en">');
    const { onPage, row } = await bothSides(text, over);
    const local = (list) => list.find((f) => f.id === "local-refs") || null;
    const shown = (f) => f && { severity: f.severity, title: f.title, fix: f.fix };
    expect(shown(local(row.findings)), name).toEqual(shown(local(onPage)));
    expect(local(row.findings)?.title ?? null, name).toBe(host && `The page points at a local address (${host})`);
    expect(local(onPage)?.examples ?? null, name).toEqual(example && [example]);
  });
});

describe("withoutNoscript: removes <noscript>, keeps what only looks like one (M2)", () => {
  it("keeps scripts, styles, titles, textareas, templates and comments that hold the text <noscript>", () => {
    for (const keep of ['<script>var s = "<noscript>";</script>', "<style>/* <noscript> */</style>", "<title>Use <noscript> wisely</title>",
      "<textarea><noscript></textarea>", "<template><noscript><p>x</p></noscript></template>", "<!-- <noscript> -->", "<xmp><noscript></xmp>", "<iframe><noscript></iframe>",
      "<!-- <noscript> --!>", "<noembed><noscript></noembed>", "<noframes><noscript></noframes>", '<meta content="How to use <noscript>">', "<img alt='a <noscript> b'>",
      '<meta content="<script>">', '<a title="x" data-y = "<noscript>">', "<!doctype html>", "<?xml <noscript> ?>", "</3 <noscript> >"]) {
      const page = `<head>${keep}<link rel="canonical" href="/c"></head><body><h1>Title</h1></body>`;
      expect(withoutNoscript(page), keep).toBe(page);
    }
  });

  it("removes each <noscript> with its content, and an unclosed one to the end, as a browser with JavaScript reads it", () => {
    expect(withoutNoscript('<head><noscript><img src="x"></noscript><link rel="canonical" href="/c"></head>')).toBe('<head> <link rel="canonical" href="/c"></head>');
    expect(withoutNoscript("<p>a</p><NOSCRIPT class=x>b</NoScript ><p>c</p>")).toBe("<p>a</p> <p>c</p>");
    expect(withoutNoscript("<p>a</p><noscript><p>never closed")).toBe("<p>a</p> ");
    // <noscripts> is another element.
    expect(withoutNoscript("<noscripts>x</noscripts>")).toBe("<noscripts>x</noscripts>");
  });

  it("a comment ends at its first --> or --!>, so a <noscript> after a --!> is removed, as the browser's parser reads it", () => {
    const page = "<!-- a --!><noscript>b</noscript>c -->";
    expect(withoutNoscript(page)).toBe("<!-- a --!> c -->");
    expect(new JSDOM(page).window.document.querySelectorAll("noscript")).toHaveLength(1);
  });

  it("a <noscript> after a quoted attribute that holds markup is still removed", () => {
    expect(withoutNoscript('<meta content="<script>"><noscript><img src="x"></noscript><link rel="canonical" href="/c">'))
      .toBe('<meta content="<script>"> <link rel="canonical" href="/c">');
    expect(withoutNoscript("<p title='>'>a</p><noscript>b</noscript>c")).toBe("<p title='>'>a</p> c");
  });

  it("is linear: thousands of unclosed openers end at once", () => {
    const hostile = "<script>".repeat(20000) + "<noscript>".repeat(20000);
    expect(withoutNoscript(hostile)).toBe(hostile);
    expect(withoutNoscript("<title>" + "<noscript>".repeat(50000))).toBe("<title>" + "<noscript>".repeat(50000));
    // An attribute value that never closes ends the scan too.
    const open = `<p title="${"<noscript>".repeat(50000)}`;
    expect(withoutNoscript(open)).toBe(open);
  });
});

describe("serverOnpage on a hostile page: headings nested around a lot of text", () => {
  it("reads each heading's text up to a cap, so 200 nested headings don't each copy the whole text", () => {
    const depth = 200;
    const page = `<!doctype html><html><head><title>Nested</title></head><body>${"<h2><div>".repeat(depth)}${"x".repeat(200_000)}${"</div></h2>".repeat(depth)}</body></html>`;
    // The work: how long the texts are that each heading's text is read from.
    const spy = vi.spyOn(Array, "from");
    let read;
    let longest;
    try {
      read = serverOnpage(page, URL, Parser);
      // Read before mockRestore, which clears the calls.
      longest = Math.max(0, ...spy.mock.calls.map(([v]) => (typeof v === "string" ? v.length : 0)));
    } finally {
      spy.mockRestore();
    }
    expect(read.headings).toHaveLength(depth);
    expect(read.headings.every((h) => h.text === "x".repeat(200))).toBe(true);
    expect(longest).toBeLessThanOrEqual(10_000);
  });

  it("stops walking a heading at the caps: after 4,096 characters of text, and after 65,536 characters of source", () => {
    // The work: how many elements inside the heading are looked at (cleanText asks each one whether it is text).
    const visits = (body) => {
      const { window } = new JSDOM("");
      const spy = vi.spyOn(window.Element.prototype, "matches");
      try {
        const read = serverOnpage(`<!doctype html><html><head><title>Parts</title></head><body>${body}</body></html>`, URL, window.DOMParser);
        return [read.headings.map((h) => h.text), spy.mock.calls.length];
      } finally {
        spy.mockRestore();
      }
    };
    // 20,000 short parts: the text cap is reached after about 820 of them ("word" and a space each).
    const [words20k, wordVisits] = visits(`<h2>${"<b>word</b> ".repeat(20_000)}</h2>`);
    expect(words20k[0]).toBe("word ".repeat(40));
    expect(wordVisits).toBeLessThan(1000);
    // 2,000 parts of white space only (100 characters each): the source cap is reached after about 655 of them.
    const [blank, blankVisits] = visits(`<h2>${`<i>${" ".repeat(100)}</i>`.repeat(2000)}Too far</h2>`);
    expect(blank).toEqual([""]);
    expect(blankVisits).toBeLessThan(1000);
    // Below the source cap, white space counts once: text after 60,000 spaces is read, as content.js reads it.
    expect(visits(`<h2>${" ".repeat(60_000)}Far heading</h2>`)[0]).toEqual(["Far heading"]);
    // One text node is cut at the source cap too. The bound, pinned: words after 70,000 spaces are not read
    // (content.js reads them; no real heading has that much white space).
    expect(visits(`<h2>${" ".repeat(70_000)}Too far</h2>`)[0]).toEqual([""]);
  });
});
