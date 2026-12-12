// Step 23b of 1.1.0: the release check and local-refs read the page's refresh too. A live page whose meta
// refresh or Refresh header sends visitors to the staging host, or to a local address, is what the release
// check exists to catch (notes/design-1.1.0/SCHEDULE.md, 12 December 2026, about 04:45: the follow-up found
// while merging step 8). The refresh is read as step 8 reads it, with its parser (lib/technical.js
// parseRefresh and serverRefresh, lib/crawler-view.js metaRefreshChromeRuns): of the valid Refresh header and
// the valid meta refreshes outside <noscript>, the one Chrome runs, the soonest, and at the same delay the
// later one (browser round p2 F1). A javascript: address or an invalid value is no refresh. Review m10 (review/release-technical.md): like the canonical, a refresh is nothing a page links
// on purpose, so it counts for the automatic local-refs, which stays high.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import * as findings from "../lib/findings.js";
import { normaliseImageRules } from "../lib/image-rules.js";
import { analyzeTechnical } from "../lib/technical.js";
import { serverView } from "../lib/crawler-view.js";
import * as R from "../lib/release.js";
import * as V from "../lib/views/release.js";

let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });

const LIVE = "https://www.example.com";
const STAGING = "https://staging.example.com";
const PATH = "/offerte/dakwerken/";
const NOW = new Date(2026, 11, 12, 12);

/** A clean live page as its server sends it, with more in its head or body when given. */
const page = ({ head = "", body = "" } = {}) => `<!doctype html><html lang="en"><head><title>Roof repairs in a day</title>
  <meta name="description" content="Roof repairs in a day, by trained roofers.">
  <link rel="canonical" href="${LIVE}${PATH}">
  ${head}</head><body><h1>Roof repairs</h1><a href="/contact/">Contact</a>${body}</body></html>`;
const refreshTag = (content) => `<meta http-equiv="refresh" content="${content.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}">`;

/** One host's server: the page (with `over`: status, headers, text, url) and an empty robots.txt. */
function host(origin, over = {}) {
  return async (requests) => requests.map((r) => {
    if (r.url === `${origin}/robots.txt`) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\n" };
    const status = over.status ?? 200;
    return { ok: status < 400, status, url: over.url || r.url, redirected: !!over.url, headers: { "content-type": "text/html; charset=utf-8", ...(over.headers || {}) }, text: over.text ?? page() };
  });
}
const side = (origin, over) => R.readReleaseSide(`${origin}${PATH}`, host(origin, over), { Parser });
const leaksOf = async (over, stagingOrigin = STAGING) => R.releaseLeaks(await side(LIVE, over), { stagingOrigin });

describe("readReleaseSide: the refresh a host's answer asks for, read as the Server answer card reads it", () => {
  it.each([
    ["a meta refresh", { text: page({ head: refreshTag(`5; url=${STAGING}/moved/`) }) }, { url: `${STAGING}/moved/`, from: "meta", delay: 5 }],
    ["a relative address, against the page", { text: page({ head: refreshTag("0;URL='/moved/'") }) }, { url: `${LIVE}/moved/`, from: "meta", delay: 0 }],
    ["a relative address, against <base href>", { text: page({ head: `<base href="${STAGING}/">${refreshTag("0; url=moved/")}` }) }, { url: `${STAGING}/moved/`, from: "meta", delay: 0 }],
    ["the Refresh header, when it comes sooner than the meta refresh", { headers: { refresh: `0; url=${STAGING}/h/` }, text: page({ head: refreshTag(`5; url=${LIVE}/m/`) }) }, { url: `${STAGING}/h/`, from: "header", delay: 0 }],
    ["the meta refresh, when it comes sooner than the Refresh header", { headers: { refresh: `9; url=${LIVE}/h/` }, text: page({ head: refreshTag(`2; url=${STAGING}/m/`) }) }, { url: `${STAGING}/m/`, from: "meta", delay: 2 }],
    ["the meta refresh, at the same delay as the Refresh header", { headers: { refresh: `0; url=${LIVE}/h/` }, text: page({ head: refreshTag(`0; url=${STAGING}/m/`) }) }, { url: `${STAGING}/m/`, from: "meta", delay: 0 }],
    ["an invalid Refresh header: the meta refresh counts", { headers: { refresh: `soon; url=${STAGING}/h/` }, text: page({ head: refreshTag(`3; url=${STAGING}/m/`) }) }, { url: `${STAGING}/m/`, from: "meta", delay: 3 }],
    ["a valid meta refresh: an invalid one before it sets nothing", { text: page({ head: refreshTag(`x; url=${STAGING}/bad/`) + refreshTag(`3; url=${STAGING}/good/`) }) }, { url: `${STAGING}/good/`, from: "meta", delay: 3 }],
    ["a reload of the page itself", { text: page({ head: refreshTag("30") }) }, { url: `${LIVE}${PATH}`, from: "meta", delay: 30 }]
  ])("%s", async (_name, over, want) => {
    expect((await side(LIVE, over)).refresh).toEqual(want);
  });

  it.each([
    ["no refresh", {}],
    ["a meta refresh only inside <noscript>: browsers that run JavaScript ignore it", { text: page({ body: `<noscript>${refreshTag(`0; url=${STAGING}/n/`)}</noscript>` }) }],
    ["a meta refresh only inside a <noscript> in <head>", { text: page({ head: `<noscript>${refreshTag(`0; url=${STAGING}/n/`)}</noscript>` }) }],
    ["an invalid meta refresh", { text: page({ head: refreshTag(`soon; url=${STAGING}/bad/`) }) }],
    ["a javascript: target, which browsers don't follow", { text: page({ head: refreshTag("0; url=javascript:location='https://staging.example.com/'") }) }],
    ["a javascript: target in the Refresh header", { headers: { refresh: "0; url=javascript:void(0)" } }],
    ["a target that is no web address", { text: page({ head: refreshTag("0; url=ftp://staging.example.com/x") }) }],
    ["an error page's refresh: its fields are unknown", { status: 404, text: page({ head: refreshTag(`0; url=${STAGING}/moved/`) }) }],
    ["a bot wall's refresh", { text: `<html><head><title>Just a moment...</title>${refreshTag(`0; url=${STAGING}/x/`)}</head><body><script>_cf_chl_opt={}</script></body></html>` }],
    ["a file that isn't HTML", { headers: { "content-type": "application/pdf", refresh: `0; url=${STAGING}/x/` } }]
  ])("none for %s", async (_name, over) => {
    expect((await side(LIVE, over)).refresh).toBeNull();
  });

  it("cuts a hostile target to 300 characters, from the header too", async () => {
    const long = `${STAGING}/${"a".repeat(5000)}`;
    expect([...(await side(LIVE, { text: page({ head: refreshTag(`0; url=${long}`) }) })).refresh.url].length).toBeLessThanOrEqual(300);
    expect([...(await side(LIVE, { headers: { refresh: `0; url=${long}` } })).refresh.url].length).toBeLessThanOrEqual(300);
  });
});

describe("releaseLeaks: a refresh on live that sends visitors to staging or to a local address", () => {
  it.each([
    ["a meta refresh to staging", { text: page({ head: refreshTag(`0; url=${STAGING}${PATH}`) }) }, "Live's meta refresh redirects to staging", `${STAGING}${PATH}`],
    ["a delayed meta refresh to staging", { text: page({ head: refreshTag(`30; url=${STAGING}/new/`) }) }, "Live's meta refresh redirects to staging", `${STAGING}/new/`],
    ["a Refresh header to staging", { headers: { refresh: `0; url=${STAGING}${PATH}` } }, "Live's Refresh header redirects to staging", `${STAGING}${PATH}`],
    ["a meta refresh to http://localhost/", { text: page({ head: refreshTag("0; url=http://localhost/") }) }, "Live's meta refresh redirects to a local address (localhost)", "http://localhost/"],
    ["a Refresh header to a private address", { headers: { refresh: "5; url=http://192.168.1.20:8080/x/" } }, "Live's Refresh header redirects to a local address (192.168.1.20:8080)", "http://192.168.1.20:8080/x/"],
    // Every delay counts, also past the 20 hours (72,000 s) up to which the meta-refresh finding cites WCAG.
    ["a meta refresh to staging after more than 72,000 s", { text: page({ head: refreshTag(`100000; url=${STAGING}/x/`) }) }, "Live's meta refresh redirects to staging", `${STAGING}/x/`],
    ["a Refresh header to localhost after more than 72,000 s", { headers: { refresh: "100000; url=http://localhost/x/" } }, "Live's Refresh header redirects to a local address (localhost)", "http://localhost/x/"],
    // Chrome runs the meta refresh at the same delay as the Refresh header (browser round p2 F1).
    ["a meta refresh to staging, at the same delay as a Refresh header to live", { headers: { refresh: `0; url=${LIVE}/new/` }, text: page({ head: refreshTag(`0; url=${STAGING}/m/`) }) }, "Live's meta refresh redirects to staging", `${STAGING}/m/`]
  ])("%s is a problem on live", async (_name, over, title, value) => {
    expect(await leaksOf(over)).toEqual([{ id: "refresh", title, kind: "bad", values: [value], fix: "Point the refresh at live, or remove it." }]);
  });

  it.each([
    ["only inside <noscript>", { text: page({ body: `<noscript>${refreshTag(`0; url=${STAGING}/n/`)}</noscript>` }) }],
    ["an invalid refresh", { text: page({ head: refreshTag(`0x; url=${STAGING}/bad/`) }) }],
    ["a javascript: target", { text: page({ head: refreshTag(`0; url=javascript:location='${STAGING}/'`) }) }],
    ["an invalid Refresh header with no meta refresh", { headers: { refresh: `soon; url=${STAGING}/h/` } }],
    ["a Refresh header to live, sooner than a meta refresh to staging", { headers: { refresh: `0; url=${LIVE}/new/` }, text: page({ head: refreshTag(`5; url=${STAGING}/m/`) }) }],
    ["a reload of the page itself", { text: page({ head: refreshTag("300") }) }],
    ["a refresh to a #fragment of the page", { text: page({ head: refreshTag("0; url=#top") }) }],
    ["a refresh to another live page", { text: page({ head: refreshTag(`0; url=${LIVE}/new/`) }) }],
    ["a refresh to the staging host on another port, which is another host", { text: page({ head: refreshTag(`0; url=${STAGING}:8443/x/`) }) }]
  ])("none for %s", async (_name, over) => {
    expect(await leaksOf(over)).toEqual([]);
  });

  it("comes right after the canonical, in the order of the list", async () => {
    const text = page({ head: refreshTag(`0; url=${STAGING}/r/`), body: `<a href="${STAGING}/a/">a</a>` }).replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`);
    expect((await leaksOf({ text })).map((l) => l.id)).toEqual(["canonical", "refresh", "links"]);
  });

  it("a local staging host that live's refresh names is named once, as staging", async () => {
    const LOCAL = "http://localhost:3000";
    expect((await leaksOf({ text: page({ head: refreshTag(`0; url=${LOCAL}/x/`) }) }, LOCAL)).map((l) => l.title)).toEqual(["Live's meta refresh redirects to staging"]);
  });

  it("when live redirects to staging, only the redirect counts: the refresh read there is staging's own", async () => {
    expect((await leaksOf({ url: `${STAGING}${PATH}`, text: page({ head: refreshTag(`0; url=${STAGING}/x/`) }) })).map((l) => l.id)).toEqual(["redirect"]);
  });

  it("a live page that is itself local gets no local-address problem from its refresh", async () => {
    const LOCAL = "http://localhost:3000";
    const s = await side(LOCAL, { text: page({ head: refreshTag("0; url=http://192.168.1.5/") }) });
    expect(R.releaseLeaks(s, { stagingOrigin: STAGING })).toEqual([]);
  });

  it("the tab is live: Fix this first gets the refresh as a place of staging-refs", async () => {
    const tabSide = await side(LIVE, { text: page({ head: refreshTag(`5; url=${STAGING}/moved/`) }) });
    const m = R.buildRelease({ tabSide, otherSide: await side(STAGING, { text: page().replaceAll(LIVE, STAGING) }), role: "live" });
    expect(m.verdict).toEqual({ text: "1 problem on live", kind: "bad" });
    expect(m.forFindings).toEqual({ stagingHost: "staging.example.com", refs: [{ place: "meta refresh", value: `${STAGING}/moved/` }] });
    const f = findings.collectFindings({ onpage: onpage(), tech: tech(), imageRules: normaliseImageRules({}), now: NOW, release: m.forFindings }).find((x) => x.id === "staging-refs");
    expect(f.why).toBe("It names staging in: meta refresh. Staging isn't the page you want found, and search engines may follow these.");
    expect(f.examples).toEqual([`meta refresh: ${STAGING}/moved/`]);
  });

  it("the tab is live: the refresh comes right after the canonical among staging-refs' places, before hreflang", async () => {
    const tabSide = await side(LIVE, { text: page({ head: `<link rel="alternate" hreflang="nl" href="${STAGING}/nl/">${refreshTag(`5; url=${STAGING}/moved/`)}` }) });
    const m = R.buildRelease({ tabSide, otherSide: await side(STAGING, { text: page().replaceAll(LIVE, STAGING) }), role: "live" });
    expect(m.forFindings.refs).toEqual([{ place: "meta refresh", value: `${STAGING}/moved/` }, { place: "hreflang", value: `${STAGING}/nl/` }]);
    const f = findings.collectFindings({ onpage: onpage(), tech: tech(), imageRules: normaliseImageRules({}), now: NOW, release: m.forFindings }).find((x) => x.id === "staging-refs");
    expect(f.why).toBe("It names staging in: meta refresh, hreflang. Staging isn't the page you want found, and search engines may follow these.");
    expect(f.examples).toEqual([`meta refresh: ${STAGING}/moved/`, `hreflang: ${STAGING}/nl/`]);
  });

  it("the tab is live and refreshes to staging: the redirect finding stays next to staging-refs", async () => {
    const tabSide = await side(LIVE, { text: page({ head: refreshTag(`0; url=${STAGING}/moved/`) }) });
    const m = R.buildRelease({ tabSide, otherSide: await side(STAGING, { text: page().replaceAll(LIVE, STAGING) }), role: "live" });
    const list = findings.collectFindings({ onpage: onpage(), tech: tech(metaTo(`${STAGING}/moved/`)), imageRules: normaliseImageRules({}), now: NOW, release: m.forFindings });
    expect(list.map((f) => f.id).sort()).toEqual(["meta-refresh", "staging-refs"]);
  });

  it("the tab is staging: live's refresh is listed, and nothing goes to this tab's Fix this first", async () => {
    const otherSide = await side(LIVE, { headers: { refresh: `0; url=${STAGING}${PATH}` } });
    const m = R.buildRelease({ tabSide: await side(STAGING, { text: page().replaceAll(LIVE, STAGING) }), otherSide, role: "staging" });
    expect(m.leaks.map((l) => l.title)).toEqual(["Live's Refresh header redirects to staging"]);
    expect(m.forFindings).toBeNull();
  });
});

// The page in the tab, and its server check as the popup keeps it: raw.view is the server view (step 8).
const URL_ = "https://www.example.com/guide/";
const onpage = (over = {}) => ({ url: URL_, title: "A clear title for this guide, about forty chars", description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: URL_, robots: "", lang: "en", viewport: "width=device-width", headings: [{ level: 1, text: "Main" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "T", image: "https://www.example.com/s.jpg" }, ...over });
const view = (over = {}) => ({ text: "", textCut: false, headings: [], headingCount: 0, linkKeys: [], linkCount: 0, linksCut: false, types: [], typesCut: false, invalidJsonLd: 0, refresh: null, refreshNoscript: null, truncated: false, garbled: false, ...over });
const tech = (over = {}) => ({ status: 200, finalUrl: URL_, redirected: false, headers: {}, robotsTxt: { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap: { ok: true },
  raw: { robots: "", canonical: "", wordCount: 600, challenge: false, view: view() }, ...over });
const metaTo = (url, delay = 0) => ({ raw: { robots: "", canonical: "", wordCount: 600, challenge: false, view: view({ refresh: { delay, url, self: false } }) } });
const run = (over = {}, t = {}) => findings.collectFindings({ onpage: onpage(over), tech: tech(t), imageRules: normaliseImageRules({}), now: NOW });
const localRefs = (over, t) => run(over, t).find((f) => f.id === "local-refs");

describe("local-refs: a public page's refresh to a local address, on every audit", () => {
  it.each([
    ["a meta refresh", metaTo("http://localhost/"), "The page points at a local address (localhost)", "meta refresh: http://localhost/"],
    ["a delayed meta refresh", metaTo("http://10.0.0.2/new/", 30), "The page points at a local address (10.0.0.2)", "meta refresh: http://10.0.0.2/new/"],
    ["the Refresh header", { headers: { refresh: "5; url=http://localhost:3000/new/" } }, "The page points at a local address (localhost:3000)", "Refresh header: http://localhost:3000/new/"],
    ["an invalid Refresh header, then a meta refresh", { headers: { refresh: "soon; url=https://www.example.com/" }, ...metaTo("http://intranet/x/") }, "The page points at a local address (intranet)", "meta refresh: http://intranet/x/"],
    ["a meta refresh sooner than a Refresh header to a public address", { headers: { refresh: "30; url=https://www.example.com/" }, ...metaTo("http://localhost/") }, "The page points at a local address (localhost)", "meta refresh: http://localhost/"],
    // Every delay counts, also past the 20 hours (72,000 s) up to which the meta-refresh finding cites WCAG.
    ["a meta refresh after more than 72,000 s", metaTo("http://localhost/", 100000), "The page points at a local address (localhost)", "meta refresh: http://localhost/"],
    ["a Refresh header after more than 72,000 s", { headers: { refresh: "100000; url=http://localhost/" } }, "The page points at a local address (localhost)", "Refresh header: http://localhost/"]
  ])("high, for %s", (_name, t, title, example) => {
    const f = localRefs({}, t);
    expect(f).toMatchObject({ severity: "high", area: "Indexing", title });
    expect(f.why).toBe(`It names an address on a local network, which no visitor or search engine can reach, in: ${example.split(":")[0]}. This is usually left over from development.`);
    expect(f.examples).toEqual([example]);
  });

  it.each([
    ["a Refresh header to a public address, sooner than a meta refresh to localhost", { headers: { refresh: "0; url=https://www.example.com/new/" }, ...metaTo("http://localhost/", 5) }],
    ["an invalid Refresh header alone", { headers: { refresh: "soon; url=http://localhost/" } }],
    ["a javascript: Refresh header", { headers: { refresh: "0; url=javascript:location='http://localhost/'" } }],
    ["a meta refresh only inside <noscript>", { raw: { robots: "", canonical: "", wordCount: 600, challenge: false, view: view({ refreshNoscript: { delay: 0, url: "http://localhost/", self: false } }) } }],
    ["the refresh of a page the server redirected", { redirected: true, finalUrl: "https://www.example.com/other/", ...metaTo("http://localhost/") }],
    ["the refresh of an error page", { status: 404, ...metaTo("http://localhost/") }],
    ["the refresh of a bot wall", { raw: { robots: "", canonical: "", wordCount: 600, challenge: true, view: view({ refresh: { delay: 0, url: "http://localhost/", self: false } }) } }],
    ["no server check", null]
  ])("none for %s", (_name, t) => {
    const list = findings.collectFindings({ onpage: onpage(), tech: t === null ? null : tech(t), imageRules: normaliseImageRules({}), now: NOW });
    expect(list.map((f) => f.id)).not.toContain("local-refs");
  });

  it("nothing on a page that is itself local", () => {
    expect(localRefs({ url: "http://localhost:3000/guide/", canonical: "http://localhost:3000/guide/" }, { finalUrl: "http://localhost:3000/guide/", ...metaTo("http://192.168.1.5/") })).toBeUndefined();
  });

  it("a local canonical and a local refresh: one finding, the canonical first, canonical-elsewhere folded", () => {
    const list = run({ canonical: "http://localhost:3000/guide/" }, metaTo("http://localhost:3000/new/"));
    const f = list.find((x) => x.id === "local-refs");
    expect(f.examples).toEqual(["canonical: http://localhost:3000/guide/", "meta refresh: http://localhost:3000/new/"]);
    expect(list.map((x) => x.id)).not.toContain("canonical-elsewhere");
  });

  it("a local hreflang and a local refresh: the refresh comes first, and its host is the one the title names", () => {
    const f = localRefs({ hreflang: [{ lang: "nl", href: "http://10.0.0.9/nl/" }] }, metaTo("http://localhost:3000/"));
    expect(f.title).toBe("The page points at a local address (localhost:3000)");
    expect(f.examples).toEqual(["meta refresh: http://localhost:3000/", "hreflang: http://10.0.0.9/nl/"]);
  });

  it("an instant refresh to a local address is also a redirect: meta-refresh stays next to local-refs", () => {
    expect(run({}, metaTo("http://localhost/")).map((f) => f.id).sort()).toEqual(["local-refs", "meta-refresh"]);
  });

  it("from the server HTML as the popup reads it: analyzeTechnical, then the server view", async () => {
    const html = page({ head: refreshTag("5; url=http://localhost:3000/guide/") });
    const fetcher = async (requests) => requests.map((r) => (r.url.endsWith("/robots.txt")
      ? { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\n" }
      : { ok: true, status: 200, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: r.url === URL_ ? html : "" }));
    const t = await analyzeTechnical(URL_, fetcher, { keepHtml: true });
    t.raw.view = serverView(t.html, t.finalUrl, { DOMParserImpl: Parser });
    delete t.html;
    const f = findings.collectFindings({ onpage: onpage(), tech: t, imageRules: normaliseImageRules({}), now: NOW }).find((x) => x.id === "local-refs");
    expect(f?.examples).toEqual(["meta refresh: http://localhost:3000/guide/"]);
  });
});

describe("hostile: a refresh target stays text in the release card, its Markdown and Fix this first", () => {
  const MARK = "data-needle-xss";
  const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
  const injected = (doc) => doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`).length;

  it.each([
    ["a meta refresh", { text: page({ head: refreshTag(`0; url=${STAGING}/?q=${PAYLOAD}|a_b*[c](d)`) }) }],
    ["a Refresh header", { headers: { refresh: `0; url=${STAGING}/?q=${PAYLOAD}|a_b*[c](d)` } }]
  ])("%s to staging with an injection attempt in its address", async (_name, over) => {
    const m = R.buildRelease({ tabSide: await side(LIVE, over), otherSide: await side(STAGING, { text: page().replaceAll(LIVE, STAGING) }), role: "live" });
    expect(m.leaks.map((l) => l.id)).toEqual(["refresh"]);
    const doc = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document;
    expect(injected(doc)).toBe(0);
    const item = [...doc.querySelectorAll("#release-card .finding")].find((li) => li.querySelector(".finding-title").textContent.startsWith("Live's"));
    expect(item.querySelector(".finding-title").textContent).toMatch(/^Live's (meta refresh|Refresh header) redirects to staging$/);
    // The address is shown readable, as text: its escapes decoded, apart from the spaces (displayUrl).
    expect(item.querySelector("li").textContent).toBe(`${STAGING}/?q="'><img%20src=x%20onerror=1%20${MARK}>|a_b*[c](d)`);
    const md = R.buildReleaseMd(m, { date: NOW });
    const problem = md.split("\n").find((l) => l.startsWith("1. "));
    expect(problem).toContain(`"'>&lt;img%20src=x%20onerror=1%20${MARK}>\\|a\\_b\\*\\[c\\](d). Fix: Point the refresh at live, or remove it.`);
    expect(md).not.toMatch(/<img/);
    // Fix this first quotes it as one capped string.
    const f = findings.collectFindings({ onpage: onpage(), tech: tech(), imageRules: normaliseImageRules({}), now: NOW, release: m.forFindings }).find((x) => x.id === "staging-refs");
    expect(f.examples).toHaveLength(1);
    expect(f.examples[0]).toMatch(/^(meta refresh|Refresh header): https:\/\/staging\.example\.com\/\?q=/);
  });

  /** The host a title names between its last "(" and ")". */
  const titleHost = (title) => title.slice(title.lastIndexOf("(") + 1, title.lastIndexOf(")"));

  it("local-refs from a hostile Refresh header: the host and address are cut", () => {
    const f = localRefs({}, { headers: { refresh: `0; url=http://${"a".repeat(150)}.local/${"b".repeat(5000)}?q=${PAYLOAD}` } });
    expect(f.title.startsWith("The page points at a local address (aaa")).toBe(true);
    expect([...titleHost(f.title)]).toHaveLength(100);
    expect(f.examples.every((e) => typeof e === "string" && [...e].length <= 400)).toBe(true);
  });

  it("the release check's local-address problem from a hostile Refresh header: the host is cut", async () => {
    const [leak] = await leaksOf({ headers: { refresh: `0; url=http://${"a".repeat(250)}.local/x/` } });
    expect(leak.title.startsWith("Live's Refresh header redirects to a local address (aaa")).toBe(true);
    expect([...titleHost(leak.title)]).toHaveLength(100);
  });
});

describe("the docs pages of staging-refs and local-refs", () => {
  // GitHub drops a raw tag from Markdown (tools/docs.mjs mdText): "in the <head> element" would read "in the
  // element", and misquote the source. A tag is written as code.
  it.each(["staging-refs", "local-refs"])("%s.md writes every HTML tag as code", (id) => {
    const text = readFileSync(new URL(`../docs/findings/${id}.md`, import.meta.url), "utf8");
    const prose = text.replace(/<!--[\s\S]*?-->/g, "").replace(/`[^`\n]*`/g, "");
    expect(prose.match(/<\/?[a-z][^<>\n]*>/gi)).toBeNull();
  });
});
