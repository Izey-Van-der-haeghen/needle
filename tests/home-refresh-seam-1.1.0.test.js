// @vitest-environment jsdom
// Step 26c of 1.1.0, seam review 1's F4 (notes/design-1.1.0/seam-review-1/report.md, probe p4-home-refresh.mjs).
// "Check the home page" (step 11) read a home page's refresh with its own lenient pattern, and took the first
// <meta http-equiv="refresh"> whatever it held. So a javascript: target, an invalid value such as
// "5abc; url=/nl/" and a reload to the page itself with ?utm_ counted as "the home page redirects", and
// "Home page: no favicon" went missing. Now it reads a refresh as the Server answer card does (steps 8 and
// 23b): lib/technical.js parseRefresh (the HTML standard's shared declarative refresh steps), with the card's
// choice of refresh, and a reload (the same page without #fragment and tracking parameters: samePage) is no
// redirect. Since the browser round's p2 F1 that choice is the refresh Chrome runs (lib/crawler-view.js
// metaRefreshChromeRuns, lib/technical.js serverRefresh): the soonest, and at the same delay the later one.
// The home check keeps its own rule that a <base href> after the meta tag doesn't count yet (step 11's tests
// pin it).
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as sn from "../lib/site-name.js";
import * as technical from "../lib/technical.js";
import { serverView } from "../lib/crawler-view.js";
import { siteBlockHtml } from "../lib/views/serp-preview.js";
import { collectFindings } from "../lib/findings.js";
import { normaliseImageRules } from "../lib/image-rules.js";
import { LOCAL_NOT_LOADED } from "../lib/export.js";

const SITE = "https://www.example.be";
const HOME = `${SITE}/`;
const DEEP = `${SITE}/blog/post/`;
const NOW = new Date(2026, 11, 12, 12);
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
/** An attribute value as a page writes it. */
const attr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const refreshTag = (content) => `<meta http-equiv="refresh" content="${attr(content)}">`;
/** A home page with no favicon link, and two site names that differ (the site-name finding). */
const homeHtml = (head = "") => `<!doctype html><html lang="nl"><head><title>Riverside</title>
  <meta property="og:site_name" content="Riverside Shop">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Riverside Bikes"}</script>
  ${head}</head><body><h1>Riverside</h1></body></html>`;
const ALLOW_ALL = { ok: true, status: 200, text: "User-agent: *\nDisallow:\n", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } };
const cleanPage = { url: DEEP, title: "A clear title for this guide, about forty chars", description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: DEEP, robots: "", lang: "nl", viewport: "width=device-width, initial-scale=1", headings: [{ level: 1, text: "Main topic" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "A clear title", image: `${SITE}/share.jpg` } };
const cleanTech = { status: 200, finalUrl: DEEP, redirected: false, headers: {}, robotsTxt: ALLOW_ALL, sitemap: { ok: true } };
/** The findings of the home page check on a clean deeper page: their IDs and titles. */
const homeFindingsOf = (homeSignals) => collectFindings({ onpage: cleanPage, tech: cleanTech, imageRules: normaliseImageRules({}), now: NOW, homeSignals })
  .filter((f) => ["favicon", "site-name"].includes(f.id)).map((f) => `${f.id}: ${f.title}`);
const read = (head, headers = {}, url = HOME) => sn.parseHomeSignals(homeHtml(head), url, { headers: { "content-type": "text/html", ...headers } });
/** A tab fetcher that answers the home page with this HTML and these headers. */
const homeFetcher = (head, headers = {}) => vi.fn(async (requests) => requests.map((r) => (r.url === HOME
  ? { ok: true, status: 200, url: HOME, redirected: false, headers: { "content-type": "text/html; charset=utf-8", ...headers }, text: homeHtml(head), truncated: false }
  : { ok: false, status: 404, url: r.url, headers: {}, text: "" })));

/** What the same home page gives without any refresh: the reference every misread refresh must match. */
const WITHOUT = homeFindingsOf({ ...read(""), checked: true });

describe("F4: a javascript: target, an invalid value or a reload to itself is no redirect for the home check", () => {
  // The probe's three cases, and the same values sent as a Refresh header.
  const NOT_A_REDIRECT = [
    ["a javascript: address", "0; url=javascript:void(0)"],
    ["a javascript: address without url=", "0; JavaScript:void(0)"],
    ["an invalid value (letters after the delay)", "5abc; url=/nl/"],
    ["an invalid value (no delay)", "; url=/nl/"],
    ["a campaign link to itself (a reload)", "600; url=/?utm_source=refresh"],
    ["a campaign link to itself, written whole", `0; url=${HOME}?gclid=abc#top`]
  ];

  it("the reference: without a refresh, the home page gives 'Home page: no favicon' and the site-name finding", () => {
    expect(WITHOUT).toEqual(["favicon: Home page: no favicon", "site-name: Home page: the site name differs between WebSite data and og:site_name"]);
  });

  it.each(NOT_A_REDIRECT)("%s, in a meta tag (%j): no refresh, and the findings are as without one", (_, content) => {
    const home = read(refreshTag(content));
    expect(home.refresh).toBeNull();
    const issues = sn.homeIssues(home, { pageUrl: DEEP, robotsTxt: ALLOW_ALL, now: NOW });
    expect(issues.causes.map((c) => c.id)).toEqual(["missing"]);
    expect(issues.notes.join(" ")).not.toContain("redirects");
    expect(homeFindingsOf({ ...home, checked: true })).toEqual(WITHOUT);
  });

  it.each(NOT_A_REDIRECT)("%s, as the Refresh header (%j): no refresh, and the findings are as without one", (_, content) => {
    const home = read("", { refresh: content });
    expect(home.refresh).toBeNull();
    expect(homeFindingsOf({ ...home, checked: true })).toEqual(WITHOUT);
  });

  it("as read by the button: readHomePage, then the fold's rows say nothing of a redirect", async () => {
    for (const [, content] of NOT_A_REDIRECT) {
      const home = await sn.readHomePage(homeFetcher(refreshTag(content)), DEEP);
      expect(home.refresh, content).toBeNull();
      const model = sn.siteModel({ onpage: cleanPage, home: { ...home, checked: true }, robotsTxt: ALLOW_ALL, mayLoad: () => true, now: NOW });
      const text = new DOMParser().parseFromString(`<body>${siteBlockHtml(model, { localNote: LOCAL_NOT_LOADED, check: { state: "done" } })}</body>`, "text/html").body.textContent;
      expect(text, content).not.toContain("redirects");
      // The favicon row's word: the cause "Home page: no favicon" is back.
      expect(text, content).toContain("missing");
    }
  });
});

describe("F4: a valid refresh counts, the one Chrome runs (as the Server answer card reads it)", () => {
  it("an invalid or javascript: meta refresh doesn't hide a later valid one", () => {
    expect(read(refreshTag("soon") + refreshTag("0; url=/nl/")).refresh).toEqual({ to: `${SITE}/nl/`, by: "meta refresh" });
    expect(read(refreshTag("0; url=javascript:void(0)") + refreshTag("5; url=/fr/")).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    expect(read(refreshTag("5abc; url=/nl/") + refreshTag("0; url=/fr/")).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    // A meta tag without content, or with an empty one, sets nothing either.
    expect(read('<meta http-equiv="refresh"><meta http-equiv="refresh" content="">' + refreshTag("0; url=/nl/")).refresh).toEqual({ to: `${SITE}/nl/`, by: "meta refresh" });
  });

  it("of two valid meta refreshes, the sooner one counts, and at the same delay the later one, also when the other only reloads", () => {
    expect(read(refreshTag("0; url=/nl/") + refreshTag("0; url=/fr/")).refresh.to).toBe(`${SITE}/fr/`);
    expect(read(refreshTag("300") + refreshTag("0; url=/fr/")).refresh.to).toBe(`${SITE}/fr/`);
    expect(read(refreshTag("0; url=/fr/") + refreshTag("300")).refresh.to).toBe(`${SITE}/fr/`);
    expect(read(refreshTag("0; url=/fr/") + refreshTag("0")).refresh).toBeNull();
    expect(read(refreshTag("0; url=/fr/") + refreshTag("600; url=/?utm_source=x")).refresh.to).toBe(`${SITE}/fr/`);
  });

  it("of a valid Refresh header and a meta refresh, the sooner one counts, and at the same delay the meta tag, also when the other only reloads", () => {
    expect(read(refreshTag("0; url=/fr/"), { refresh: "0; url=/nl/" }).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    expect(read(refreshTag("5; url=/fr/"), { refresh: "0; url=/nl/" }).refresh).toEqual({ to: `${SITE}/nl/`, by: "Refresh header" });
    expect(read(refreshTag("0; url=/fr/"), { refresh: "300" }).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    expect(read(refreshTag("300; url=/fr/"), { refresh: "0" }).refresh).toBeNull();
    expect(read(refreshTag("5; url=/fr/"), { refresh: "0; url=/?utm_medium=x" }).refresh).toBeNull();
    // An invalid header sets nothing: the meta tag counts.
    expect(read(refreshTag("0; url=/fr/"), { refresh: "5abc; url=/nl/" }).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
    expect(read(refreshTag("0; url=/fr/"), { refresh: "0; url=javascript:x" }).refresh).toEqual({ to: `${SITE}/fr/`, by: "meta refresh" });
  });

  it("a refresh only inside <noscript> doesn't count: Chrome runs scripts", () => {
    expect(read(`<noscript>${refreshTag("0; url=/nl/")}</noscript>`).refresh).toBeNull();
    expect(read(`<noscript>${refreshTag("0; url=/nl/")}</noscript>${refreshTag("0; url=/fr/")}`).refresh.to).toBe(`${SITE}/fr/`);
  });

  it("a meta refresh's target, from the page, is capped and stays text in the fold", () => {
    const home = read(refreshTag(`0; url=/nl/?q=${PAYLOAD}${"n".repeat(900)}`));
    expect([...home.refresh.to]).toHaveLength(500);
    const model = sn.siteModel({ onpage: cleanPage, home: { ...home, checked: true }, robotsTxt: ALLOW_ALL, mayLoad: () => true, now: NOW });
    const body = new DOMParser().parseFromString(`<body>${siteBlockHtml(model, { localNote: LOCAL_NOT_LOADED, check: { state: "done" } })}</body>`, "text/html").body;
    expect(body.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)).toHaveLength(0);
    expect(body.textContent).toContain("redirects to");
  });
});

// ----- The differential: the home check against the Server answer card -----

const STEP8_PAGE = "https://www.example.be/nl/fietsen/";
const LIVE = "https://www.example.com";
const STAGING = "https://staging.example.com";
/**
 * Every refresh value written as a string in the tests of step 8 (tests/meta-refresh-1.1.0.test.js,
 * crawler-view-findings-1.1.0, popup-refresh-1.1.0) and step 23b (tests/release-refresh-1.1.0.test.js,
 * popup-release-refresh-1.1.0), as of step 26c, with the probe's three and other schemes than http and https.
 * Values that name step 8's page or the release check's hosts keep them. Refreshes those tests give already
 * parsed ({delay, url, self}) aren't values a page sends, so they aren't here.
 */
const VALUES = [
  // step 8: parseRefresh
  "0;url=/nl/elders/", "5; URL='https://x.example/'", "3,https://x.example/", ' 0.5 ; url = "/nl/elders/" ', "300", "0;url='/nl/elders/'b", "0; urlx",
  "abc", "; url=/x", "", "0; url=javascript:alert(1)", "0; JavaScript:void(0)", "5; url='  javascript:x'", `${"9".repeat(400)}; url=/nl/elders/`,
  // step 8: serverView, serverRefresh, the rows and the findings
  "soon", "0; url=/nl/elders/", "5; url=/nl/elders/", "30", "10", "x", "7; url=/nl/elders/", "0",
  "0; url=#main", `5; url=${STEP8_PAGE}#top`, "0; url=#", "0; url=#top", "300; url=#top", "5; url=#top", "0; url=?utm_source=x#top",
  `5; url=/${"a".repeat(100000)}`, `0; url=${STEP8_PAGE}?utm_source=${"a".repeat(100000)}`, `0; url=${STEP8_PAGE}?utm_source=${"a".repeat(100000)}&id=2`,
  "5; url=/booking/",
  // step 23b: the release check and local-refs
  "0; url=https://www.example.com/new/", "0; url=javascript:location='http://localhost/'", "0; url=javascript:void(0)",
  "100000; url=http://localhost/", "100000; url=http://localhost/x/", "5; url=http://192.168.1.20:8080/x/", "5; url=http://localhost:3000/new/",
  "soon; url=http://localhost/", "soon; url=https://www.example.com/", `0; url=${LIVE}/new/`, `0; url=${STAGING}/offerte/dakwerken/`,
  `0; url=${STAGING}/?q=${PAYLOAD}|a_b*[c](d)`, `0; url=${STAGING}/h/`, `0; url=${STAGING}/x/`, `soon; url=${STAGING}/h/`, `0; url=${STAGING}/${"a".repeat(5000)}`,
  `0; url=http://${"a".repeat(150)}.local/${"b".repeat(5000)}?q=${PAYLOAD}`, `0; url=http://${"a".repeat(250)}.local/x/`,
  `5; url=https://staging.riverside-bikes.example/moved/?q=${PAYLOAD}`,
  // step 23b: the release check's own tests (tests/release-refresh-1.1.0.test.js)
  `5; url=${STAGING}/moved/`, "0;URL='/moved/'", "0; url=moved/", `0; url=${LIVE}/m/`, `3; url=${STAGING}/m/`, `x; url=${STAGING}/bad/`, `3; url=${STAGING}/good/`,
  `0; url=${STAGING}/n/`, `soon; url=${STAGING}/bad/`, "0; url=javascript:location='https://staging.example.com/'", "0; url=ftp://staging.example.com/x",
  `0; url=${STAGING}/moved/`, `30; url=${STAGING}/new/`, "0; url=http://localhost/", `100000; url=${STAGING}/x/`, `0x; url=${STAGING}/bad/`,
  `0; url=${STAGING}:8443/x/`, `0; url=${STAGING}/r/`, "0; url=http://localhost:3000/x/", "0; url=http://192.168.1.5/", "5; url=http://localhost:3000/guide/",
  // step 8's capping test: a target of 1 MiB
  `5; url=/${"a".repeat(1024 * 1024)}`,
  // the seam probe, and other schemes than http and https
  "5abc; url=/nl/", "600; url=/?utm_source=refresh", "0; url=blob:https://www.example.com/1", "0; url=file:///etc/hosts", "0; url=chrome://settings/", "0; url=data:text/html,x"
];
/** The pages they are read on: a home page, step 8's page and the release check's live page. */
const PAGES = [HOME, STEP8_PAGE, `${LIVE}/`, `${LIVE}/offerte/dakwerken/`];

/**
 * The Server answer card's reading of the same answer (lib/technical.js refreshRows over the server view):
 * whether a row says it redirects, by which, and to where. The home check keeps 500 characters of the address.
 */
function cardReading(html, url, headers) {
  const tech = { status: 200, finalUrl: url, redirected: false, headers, raw: { robots: "", canonical: "", wordCount: 10, view: serverView(html, url) } };
  const row = technical.refreshRows(tech).find((r) => r.tag?.[0].startsWith("redirects"));
  return row ? { to: [...row.url].slice(0, 500).join(""), by: row.label === "Refresh header" ? "Refresh header" : "meta refresh" } : null;
}

describe("F4 differential: for every refresh value in the step 8 and 23b tests, the home check reads a redirect exactly when the Server answer card does", () => {
  it(`${VALUES.length} values, in a meta tag and as the Refresh header, on ${PAGES.length} pages`, () => {
    const disagree = [];
    let redirects = 0;
    for (const url of PAGES) {
      for (const value of VALUES) {
        for (const [where, head, headers] of [["meta", refreshTag(value), {}], ["header", "", { refresh: value }]]) {
          const html = homeHtml(head);
          const card = cardReading(html, url, headers);
          const home = sn.parseHomeSignals(html, url, { headers }).refresh;
          if (card) redirects++;
          if (JSON.stringify(home) !== JSON.stringify(card)) disagree.push(`${where} ${JSON.stringify(value.slice(0, 80))} on ${url}: home ${JSON.stringify(home)?.slice(0, 120)}, card ${JSON.stringify(card)?.slice(0, 120)}`);
        }
      }
    }
    expect(disagree).toEqual([]);
    // Both kinds are in the set: the agreement isn't two readings that never redirect.
    expect(redirects).toBeGreaterThan(50);
  });

  it("pairs: an invalid or javascript: one before a valid one, two valid ones, and a header with a meta tag", () => {
    const pairs = [["soon", "0; url=/nl/elders/"], ["0; url=javascript:alert(1)", "5; url=/nl/elders/"], ["0; url=/nl/elders/", "30"], ["30", "0; url=/nl/elders/"],
      ["5abc; url=/nl/", "0; url=/fr/"], ["600; url=/?utm_source=refresh", "0; url=/fr/"], ["0; url=#top", "0; url=/fr/"]];
    const disagree = [];
    for (const url of PAGES) {
      for (const [a, b] of pairs) {
        for (const [head, headers] of [[refreshTag(a) + refreshTag(b), {}], [refreshTag(b), { refresh: a }], [`<noscript>${refreshTag(b)}</noscript>${refreshTag(a)}`, {}]]) {
          const html = homeHtml(head);
          const card = cardReading(html, url, headers);
          const home = sn.parseHomeSignals(html, url, { headers }).refresh;
          if (JSON.stringify(home) !== JSON.stringify(card)) disagree.push(`${JSON.stringify([a, b, headers])} on ${url}: home ${JSON.stringify(home)}, card ${JSON.stringify(card)}`);
        }
      }
    }
    expect(disagree).toEqual([]);
  });

  it("with a <base href> before the meta tag, both resolve against it", () => {
    const disagree = [];
    for (const value of ["0; url=start", "300; url=./", "5; url=/", "0; url=?utm_source=x", "0; url=../"]) {
      const html = homeHtml(`<base href="/nl/">${refreshTag(value)}`);
      const card = cardReading(html, HOME, {});
      const home = sn.parseHomeSignals(html, HOME).refresh;
      if (JSON.stringify(home) !== JSON.stringify(card)) disagree.push(`${value}: home ${JSON.stringify(home)}, card ${JSON.stringify(card)}`);
    }
    expect(disagree).toEqual([]);
  });

  it("with a <base href>, the Refresh header still resolves against the page's own address, for both: it runs before any <base> exists", () => {
    const disagree = [];
    for (const value of ["0; url=start", "300; url=./", "5; url=/", "0; url=?utm_source=x", "0; url=../", "0; url=nl/"]) {
      for (const head of [`<base href="/nl/">`, `<base href="/nl/">${refreshTag("0; url=/fr/")}`]) {
        const html = homeHtml(head);
        const card = cardReading(html, HOME, { refresh: value });
        const home = sn.parseHomeSignals(html, HOME, { headers: { refresh: value } }).refresh;
        if (JSON.stringify(home) !== JSON.stringify(card)) disagree.push(`${value} with ${head}: home ${JSON.stringify(home)}, card ${JSON.stringify(card)}`);
      }
    }
    expect(disagree).toEqual([]);
    // Pinned, so the two can't drift together: not /nl/start.
    expect(sn.parseHomeSignals(homeHtml(`<base href="/nl/">`), HOME, { headers: { refresh: "0; url=start" } }).refresh).toEqual({ to: `${SITE}/start`, by: "Refresh header" });
  });
});

describe("F4 docs: the favicon page says which refreshes count as a redirect", () => {
  it("favicon.md: read as the Server answer card reads it; a reload, an invalid one and a javascript: one are no redirect", () => {
    // A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const when = readFileSync(path.join(root, "docs/findings/favicon.md"), "utf8").split("## When Needle shows it")[1].split("\n## ")[0];
    for (const said of ["as the Server answer card in the Technical tab does", "the valid `<meta http-equiv=\"refresh\">` tags, the one Chrome follows (the soonest, and at the same delay the later one)",
      "only reloads the home page", "an invalid one and one to a `javascript:` address are no redirect"]) expect(when, said).toContain(said);
    // The one difference the page must not hide: the home check doesn't count a <base href> after the meta
    // tag, the card (serverView, the first <base href> anywhere) does (step 8 follow-up).
    expect(when).toContain("except that a `<base href>` after the tag doesn't count for its address");
  });

  it("…and the difference it names is real: a <base href> after the meta tag counts for the card, not for the home check", () => {
    const html = homeHtml(`${refreshTag("0; url=start")}<base href="/nl/">`);
    expect(sn.parseHomeSignals(html, HOME).refresh).toEqual({ to: `${SITE}/start`, by: "meta refresh" });
    expect(cardReading(html, HOME, {})).toEqual({ to: `${SITE}/nl/start`, by: "meta refresh" });
  });
});

describe("merged after step 24: the home check reads its refresh this way, and a starter's REPLACE: name as no name", () => {
  /** A home page whose WebSite name is still a JSON-LD starter's placeholder, with og:site_name and this head. */
  const starterHome = (head = "") => `<!doctype html><html lang="nl"><head><title>Riverside</title>
    <meta property="og:site_name" content="Riverside Shop">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"REPLACE: the site's name, as the page shows it","url":"${HOME}"}</script>
    ${head}</head><body><h1>Riverside</h1></body></html>`;
  const readStarter = (head) => sn.parseHomeSignals(starterHome(head), HOME, { headers: { "content-type": "text/html" } });

  it("a refresh to another page and a placeholder name: the home page redirects, and only og:site_name names the site", () => {
    const s = readStarter(refreshTag("0; url=/nl/"));
    expect(s.refresh).toEqual({ to: `${SITE}/nl/`, by: "meta refresh" });
    expect(s.names.websiteName).toBe("");
    // No site-name finding (one name only), and no favicon finding (the home page moves on; Needle doesn't follow it).
    expect(homeFindingsOf({ ...s, checked: true })).toEqual([]);
  });

  it("an invalid refresh and a placeholder name: no redirect, so the missing favicon is a finding; still no site-name", () => {
    const s = readStarter(refreshTag("5abc; url=/nl/"));
    expect(s.refresh).toBeNull();
    expect(homeFindingsOf({ ...s, checked: true })).toEqual(["favicon: Home page: no favicon"]);
  });
});
