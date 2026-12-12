// @vitest-environment jsdom
// Step 8 of 1.1.0, X5 "Meta refresh" (notes/design-1.1.0/crawler-view.md 3, trimmed by its review's "Scope":
// no script-redirect finding), with the review's corrections m7 (the first *valid* refresh), m8 (the Refresh
// header comes first; since the browser round's p2 F1, the one Chrome runs: the sooner, the meta tag at the
// same delay), m9 (F40 for a timed redirect, F41 for a timed reload), m10 (no row for another page's
// refresh) and M1 (a self-refresh at 0 s, PLAN: meta-refresh-reload). Google's redirects page lists the
// Refresh header next to the meta tag ("meta refresh and its HTTP equivalent"; "HTTP refresh (0 seconds)" is
// a permanent redirect), so a refresh counts the same from either. The server HTML is read with the popup's
// DOMParser: jsdom's here. New exports are read through namespace imports, so each test fails on its own on
// a tree without them.
import { describe, it, expect } from "vitest";
import * as technical from "../lib/technical.js";
import * as crawler from "../lib/crawler-view.js";
import * as findingsLib from "../lib/findings.js";
import * as compute from "../lib/popup-compute.js";
import { buildHtmlReport } from "../lib/export.js";
import { hostileReport } from "./helpers/hostile-page.js";
import { readRules, declared } from "./helpers/css-rules.js";

const URL_ = "https://www.example.be/nl/fietsen/";
const OTHER = "https://www.example.be/nl/elders/";
const html = (body, head = "") => `<!DOCTYPE html><html><head><title>Fietsen</title>${head}</head><body>${body}</body></html>`;
const refresh = (content) => `<meta http-equiv="refresh" content="${content}">`;
/** A refresh as the server view keeps it. */
const r = (delay, url = OTHER) => ({ delay, url, self: url === URL_ });
/** The server check of the page: a 200 for this address, with the server view the popup adds. */
const techOf = (over = {}, view = {}) => ({
  status: 200, finalUrl: URL_, redirected: false, headers: {}, robotsTxt: { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true }, bingAllowed: { allowed: true } }, sitemap: { ok: true },
  raw: { robots: "", canonical: "", wordCount: 600, challenge: false, view: { refresh: null, refreshNoscript: null, ...view } }, ...over
});
/** A page that gives no finding of its own. */
const page = (over = {}) => ({
  url: URL_, title: "A clear title for this guide, about forty chars", description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: URL_, robots: "", lang: "nl", viewport: "width=device-width, initial-scale=1", headings: [{ level: 1, text: "Fietsen" }],
  images: [], schema: [], hreflang: [], links: { details: [] }, mainContentWordCount: 600, og: { title: "Fietsen", image: "https://www.example.be/a.jpg" }, ...over
});
const NOW = new Date(2026, 11, 12, 12);
const refreshFindings = (tech, onpage = page()) => {
  const list = findingsLib.collectFindings({ onpage, tech, now: NOW });
  return [...list, ...(list.leftOut || [])].filter((f) => f.id.startsWith("meta-refresh"));
};
const tagWords = (row) => row.tag?.[0];

describe("parseRefresh per the HTML standard's shared declarative refresh steps (the spec's test 28, m7)", () => {
  it.each([
    ["0;url=/nl/elders/", 0, OTHER],
    ["5; URL='https://x.example/'", 5, "https://x.example/"],
    ["3,https://x.example/", 3, "https://x.example/"],
    [' 0.5 ; url = "/nl/elders/" ', 0, OTHER],
    ["300", 300, URL_],
    ["0;url='/nl/elders/'b", 0, OTHER],
    ["0; urlx", 0, `${URL_}urlx`]
  ])("%j: after %d s, to %s", (content, delay, url) => {
    expect(technical.parseRefresh(content, URL_)).toEqual({ delay, url });
  });

  it.each(["abc", "; url=/x", ""])("%j is no refresh", (content) => {
    expect(technical.parseRefresh(content, URL_)).toBeNull();
  });

  it("a javascript: address is no refresh: the steps return before the flag is set", () => {
    for (const content of ["0; url=javascript:alert(1)", "0; JavaScript:void(0)", "5; url='  javascript:x'"]) {
      expect(technical.parseRefresh(content, URL_), content).toBeNull();
    }
  });

  it("a delay too long for a number stays a number: the largest whole number Needle can count", () => {
    expect(technical.parseRefresh(`${"9".repeat(400)}; url=/nl/elders/`, URL_)).toEqual({ delay: Number.MAX_SAFE_INTEGER, url: OTHER });
  });
});

describe("serverView: the first valid meta refresh, and one only inside <noscript> (the spec's test 29, m7)", () => {
  const read = (head, body = "") => crawler.serverView(html(body, head), URL_);

  it("an invalid refresh, a javascript: one included, doesn't stop a later valid one; of two valid ones, the one Chrome runs counts", () => {
    expect(read(refresh("soon") + refresh("0; url=/nl/elders/")).refresh).toEqual(r(0));
    expect(read(refresh("0; url=javascript:alert(1)") + refresh("5; url=/nl/elders/")).refresh).toEqual(r(5));
    expect(read(refresh("0; url=/nl/elders/") + refresh("30")).refresh).toEqual(r(0));
    expect(read(refresh("30") + refresh("0; url=/nl/elders/")).refresh).toEqual(r(0));
  });

  it("keeps a refresh that is only inside <noscript> apart: browsers that run JavaScript ignore it", () => {
    const only = read(`<noscript>${refresh("0; url=/nl/elders/")}</noscript>`);
    expect(only.refresh).toBeNull();
    expect(only.refreshNoscript).toEqual(r(0));
    // With one outside <noscript>, that one counts, and nothing is kept apart.
    const both = read(`<noscript>${refresh("0; url=/nl/elders/")}</noscript>${refresh("10")}`);
    expect(both.refresh).toEqual(r(10, URL_));
    expect(both.refreshNoscript).toBeNull();
    // In the body too, and only a valid one counts there as well.
    expect(read("", `<noscript>${refresh("x")}${refresh("7; url=/nl/elders/")}</noscript>`).refreshNoscript).toEqual(r(7));
    expect(read("").refreshNoscript).toBeNull();
  });

  it("cuts a <noscript> refresh's address at 2,000 characters, as the other one", () => {
    const v = read(`<noscript>${refresh(`5; url=/${"a".repeat(1024 * 1024)}`)}</noscript>`);
    expect(v.refreshNoscript.url).toHaveLength(2000);
    expect(v.refreshNoscript.self).toBe(false);
  });
});

describe("serverRefresh: the Refresh header's address is cut too", () => {
  it("keeps at most 2,000 characters of the header's address, and tells a reload by the whole address", () => {
    const far = technical.serverRefresh(techOf({ headers: { refresh: `5; url=/${"a".repeat(100000)}` } }));
    expect(far.url).toHaveLength(2000);
    expect(far.self).toBe(false);
    expect(technical.serverRefresh(techOf({ headers: { refresh: `0; url=${URL_}?utm_source=${"a".repeat(100000)}` } }))).toMatchObject({ delay: 0, self: true, from: "header" });
    // Another page past the cut: only the whole address shows it isn't this one.
    expect(technical.serverRefresh(techOf({ headers: { refresh: `0; url=${URL_}?utm_source=${"a".repeat(100000)}&id=2` } }))).toMatchObject({ delay: 0, self: false, from: "header" });
  });
});

describe("a refresh to a #fragment of this very address only scrolls: no reload, no redirect", () => {
  // The HTML standard's navigate: with no document resource, a URL that equals the page's apart from a
  // non-null fragment is a fragment navigation ("Navigate to a fragment … Return"), so nothing reloads.
  const read = (head) => crawler.serverView(html("", head), URL_);
  const scrolls = (delay, url = `${URL_}#main`) => ({ delay, url, self: true, scroll: true });

  it("is read as such from the meta tag and from the Refresh header, by the whole address", () => {
    expect(read(refresh("0; url=#main")).refresh).toEqual(scrolls(0));
    expect(read(refresh(`5; url=${URL_}#top`)).refresh).toEqual(scrolls(5, `${URL_}#top`));
    // An empty fragment is still a fragment: the page scrolls to its top.
    expect(read(refresh("0; url=#")).refresh).toEqual(scrolls(0, `${URL_}#`));
    expect(read(`<noscript>${refresh("0; url=#main")}</noscript>`).refreshNoscript).toEqual(scrolls(0));
    expect(technical.serverRefresh(techOf({ headers: { refresh: "0; url=#top" } }))).toEqual({ delay: 0, url: `${URL_}#top`, self: true, scroll: true, from: "header" });
    // Another query is another address for the browser: it loads the page again.
    expect(read(refresh("0; url=?utm_source=x#top")).refresh).toEqual({ delay: 0, url: `${URL_}?utm_source=x#top`, self: true });
    expect(read(refresh("0")).refresh).toEqual({ delay: 0, url: URL_, self: true });
    // The callers pass whole addresses: one that doesn't parse is no scroll.
    expect(technical.onlyScrolls("#main", URL_)).toBe(false);
    expect(technical.onlyScrolls(`${URL_}#a`, "")).toBe(false);
  });

  it("gives no finding and leaves the verdict alone", () => {
    for (const tech of [techOf({}, { refresh: scrolls(0) }), techOf({}, { refresh: scrolls(5) }), techOf({ headers: { refresh: "0; url=#top" } }), techOf({ headers: { refresh: "300; url=#top" } })]) {
      expect(refreshFindings(tech)).toEqual([]);
      expect(compute.computeIndexability(page(), tech)).toMatchObject({ level: "good", verdict: "Indexable" });
    }
  });

  it("is the page the server sent: the crawler card compares it", () => {
    const tech = techOf({}, { refresh: scrolls(0) });
    expect(technical.serverSentThePage(tech)).toBe(true);
    expect(crawler.crawlerVerdict(tech, null, null).reason).toBeUndefined();
    expect(technical.serverSentThePage(techOf({ headers: { refresh: "0; url=#top" } }))).toBe(true);
  });

  it("the row says it scrolls, as information, with the address", () => {
    const [meta] = technical.refreshRows(techOf({}, { refresh: scrolls(0) }));
    expect(meta).toEqual({ label: "Meta refresh", tag: ["scrolls at once", "info"], text: "to", url: `${URL_}#main` });
    const [header] = technical.refreshRows(techOf({ headers: { refresh: "5; url=#top" } }));
    expect(header).toEqual({ label: "Refresh header", tag: ["scrolls after 5 s", "info"], text: "to", url: `${URL_}#top` });
    expect(technical.refreshRows(techOf({}, { refreshNoscript: scrolls(0) }))[0]).toMatchObject({ tag: ["only without JavaScript", "info"], text: "scrolls at once to" });
  });
});

describe("refreshRows: the Server answer's Meta refresh and Refresh header rows (3.1, m8, m10)", () => {
  const rows = (tech) => Object.fromEntries(technical.refreshRows(tech).map((row) => [row.label, row]));

  it("a plain page: Meta refresh none, and no Refresh header row", () => {
    expect(rows(techOf())).toEqual({ "Meta refresh": { label: "Meta refresh", text: "none" } });
  });

  it.each([
    ["to another address at 0 s", r(0), ["redirects at once", "bad"], OTHER],
    ["to another address after 5 s", r(5), ["redirects after 5 s", "warn"], OTHER],
    ["to another address after 80,000 s", r(80000), ["redirects after 80,000 s", "warn"], OTHER],
    ["to itself at 0 s", r(0, URL_), ["reloads at once", "warn"], undefined],
    ["to itself every 300 s", r(300, URL_), ["reloads every 300 s", "warn"], undefined],
    ["to itself every 72,000 s", r(72000, URL_), ["reloads every 72,000 s", "warn"], undefined],
    ["to itself every 80,000 s", r(80000, URL_), ["reloads every 80,000 s", "info"], undefined]
  ])("a meta refresh %s", (_, refreshed, tag, url) => {
    const row = rows(techOf({}, { refresh: refreshed }))["Meta refresh"];
    expect(row.tag).toEqual(tag);
    expect(row.url).toBe(url);
    expect(row.text).toBe(url ? "to" : undefined);
  });

  it("a delay longer than Needle writes out says so", () => {
    expect(tagWords(rows(techOf({}, { refresh: r(Number.MAX_SAFE_INTEGER) }))["Meta refresh"])).toBe("redirects after more than 1,000,000,000 s");
  });

  it("a Refresh header gets its own row, and the row of the one Chrome doesn't run says it is ignored (m8, browser round p2 F1)", () => {
    const both = rows(techOf({ headers: { refresh: "0; url=/nl/elders/" } }, { refresh: r(5, URL_) }));
    expect(both["Refresh header"]).toMatchObject({ tag: ["redirects at once", "bad"], text: "to", url: OTHER });
    expect(both["Meta refresh"]).toEqual({ label: "Meta refresh", text: "ignored: Chrome follows the Refresh header, which comes sooner", muted: true });
    const meta = rows(techOf({ headers: { refresh: "30" } }, { refresh: r(5) }));
    expect(meta["Refresh header"]).toEqual({ label: "Refresh header", text: "ignored: Chrome follows the meta refresh, which comes sooner", muted: true });
    expect(meta["Meta refresh"]).toMatchObject({ tag: ["redirects after 5 s", "warn"], url: OTHER });
    // A meta refresh only inside <noscript> keeps its own row: it runs only without JavaScript.
    expect(rows(techOf({ headers: { refresh: "30" } }, { refreshNoscript: r(0) }))["Meta refresh"]).toMatchObject({ tag: ["only without JavaScript", "info"], text: "redirects at once to" });
    // The header row comes first, as Chrome schedules it first.
    expect(technical.refreshRows(techOf({ headers: { refresh: "30" } })).map((row) => row.label)).toEqual(["Refresh header", "Meta refresh"]);
    expect(rows(techOf({ headers: { refresh: "30" } }))["Meta refresh"].text).toBe("none");
  });

  it("an invalid Refresh header is shown as ignored, and the meta refresh then counts", () => {
    const both = rows(techOf({ headers: { refresh: "soon" } }, { refresh: r(0) }));
    expect(both["Refresh header"]).toEqual({ label: "Refresh header", text: "not valid: browsers ignore it", muted: true });
    expect(both["Meta refresh"].tag).toEqual(["redirects at once", "bad"]);
  });

  it("a refresh only inside <noscript> is shown, never judged", () => {
    const row = rows(techOf({}, { refreshNoscript: r(0) }))["Meta refresh"];
    expect(row).toEqual({ label: "Meta refresh", tag: ["only without JavaScript", "info"], text: "redirects at once to", url: OTHER,
      hint: "Browsers that run JavaScript ignore it; crawlers that don't may follow it." });
    expect(rows(techOf({}, { refreshNoscript: r(300, URL_) }))["Meta refresh"].text).toBe("reloads every 300 s");
  });

  it.each([
    ["a bot wall", techOf({}, {}), { challenge: true }],
    ["a redirect", techOf({ redirected: true, finalUrl: OTHER }), {}],
    ["HTTP 404", techOf({ status: 404 }), {}],
    // A 3xx fetch didn't follow (no Location): not this page either, as for the findings.
    ["HTTP 304", techOf({ status: 304 }), {}]
  ])("%s: not checked, since the server didn't send this page (m10)", (_, tech, raw) => {
    tech.raw = { ...tech.raw, ...raw, view: { refresh: r(0), refreshNoscript: null } };
    tech.headers = { refresh: "0; url=/nl/elders/" };
    expect(technical.refreshRows(tech)).toEqual([{ label: "Meta refresh", text: "not checked: the server didn't send this page", muted: true }]);
  });

  it("no rows without a server answer, and not checked when Needle couldn't read the server HTML", () => {
    expect(technical.refreshRows(null)).toEqual([]);
    expect(technical.refreshRows({ status: 0, headers: {}, raw: null })).toEqual([]);
    const unread = techOf();
    delete unread.raw.view;
    expect(technical.refreshRows(unread)).toEqual([{ label: "Meta refresh", text: "not checked: Needle could not read the server HTML", muted: true }]);
  });
});

describe("the findings: meta-refresh and meta-refresh-reload (the spec's test 33, F40, F41, M1)", () => {
  it("an instant refresh to another address: meta-refresh, high, in Indexing", () => {
    const [f] = refreshFindings(techOf({}, { refresh: r(0) }));
    expect(f).toMatchObject({ id: "meta-refresh", severity: "high", area: "Indexing", title: "This page redirects at once (meta refresh)" });
    expect(f.why).toBe("It sends visitors and crawlers to https://www.example.be/nl/elders/ as soon as it loads. Google treats an instant refresh as a permanent redirect: it shows the target in search results, not this page.");
    expect(f.fix).toBe("If the page has moved, use a server-side 301 redirect: Google reads it most reliably, and suggests a refresh only when the server can't redirect. If it hasn't moved, remove the refresh.");
  });

  it("a delayed one: medium, with WCAG's F40 up to 72,000 s and without it beyond", () => {
    const [five] = refreshFindings(techOf({}, { refresh: r(5) }));
    expect(five).toMatchObject({ id: "meta-refresh", severity: "medium", area: "Indexing", title: "This page redirects after 5 seconds (meta refresh)" });
    expect(five.why).toBe("It sends visitors to https://www.example.be/nl/elders/ after 5 seconds. Google treats a delayed refresh as a temporary redirect: it follows it, but keeps showing this page in search results. WCAG 2.2 counts a timed redirect like this as a failure when visitors can't turn it off (technique F40).");
    expect(five.fix).toBe("If the page has moved, use a server-side 301 redirect. If it hasn't, remove the refresh.");
    expect(refreshFindings(techOf({}, { refresh: r(1) }))[0].title).toBe("This page redirects after 1 second (meta refresh)");
    expect(refreshFindings(techOf({}, { refresh: r(72000) }))[0].why).toMatch(/F40\)\.$/);
    const [far] = refreshFindings(techOf({}, { refresh: r(80000) }));
    expect(far).toMatchObject({ id: "meta-refresh", severity: "medium", title: "This page redirects after 80,000 seconds (meta refresh)" });
    expect(far.why).not.toMatch(/WCAG/);
  });

  it("a timed reload of itself from 1 to 72,000 s: meta-refresh-reload, low, citing F41; beyond that, nothing", () => {
    const [f] = refreshFindings(techOf({}, { refresh: r(300, URL_) }));
    expect(f).toMatchObject({ id: "meta-refresh-reload", severity: "low", area: "Technical", title: "This page reloads itself every 300 seconds (meta refresh)" });
    expect(f.why).toBe("A timed reload can interrupt people who read slowly or use a screen reader. WCAG 2.2 counts it as a failure when visitors can't turn it off (technique F41).");
    expect(f.fix).toBe("Remove the timed reload, or give visitors a way to turn it off.");
    expect(refreshFindings(techOf({}, { refresh: r(72000, URL_) }))).toHaveLength(1);
    expect(refreshFindings(techOf({}, { refresh: r(80000, URL_) }))).toEqual([]);
  });

  it("a reload of itself at 0 s: meta-refresh-reload, low, in Indexing (M1: visitors without cookies may never get past it)", () => {
    const [f] = refreshFindings(techOf({}, { refresh: r(0, URL_) }));
    expect(f).toMatchObject({ id: "meta-refresh-reload", severity: "low", area: "Indexing", title: "This page reloads itself at once (meta refresh)" });
    expect(f.why).toBe("The server sent Needle, which asks without your cookies, a page that reloads itself as soon as it loads. Google says its renderer clears cookies between page loads, so if visitors without cookies always get this page, Google may never get past it.");
    expect(f.fix).toBe("Send the page itself to visitors without cookies. If the reload is there to set a cookie, set it without reloading.");
  });

  it("the Refresh header counts as the meta tag does, when Chrome runs it; WCAG's techniques name the meta tag only", () => {
    const [header] = refreshFindings(techOf({ headers: { refresh: "0; url=/nl/elders/" } }));
    expect(header).toMatchObject({ id: "meta-refresh", severity: "high", title: "This page redirects at once (Refresh header)" });
    const [late] = refreshFindings(techOf({ headers: { refresh: "5; url=/nl/elders/" } }));
    expect(late.title).toBe("This page redirects after 5 seconds (Refresh header)");
    expect(late.why).not.toMatch(/WCAG/);
    const [reload] = refreshFindings(techOf({ headers: { refresh: "300" } }));
    expect(reload).toMatchObject({ id: "meta-refresh-reload", title: "This page reloads itself every 300 seconds (Refresh header)" });
    expect(reload.why).toBe("A timed reload can interrupt people who read slowly or use a screen reader.");
    // One finding: the one Chrome runs, never the other.
    expect(refreshFindings(techOf({ headers: { refresh: "300" } }, { refresh: r(0) })).map((f) => f.title)).toEqual(["This page redirects at once (meta refresh)"]);
    expect(refreshFindings(techOf({ headers: { refresh: "300" } }, { refresh: r(500) })).map((f) => f.title)).toEqual(["This page reloads itself every 300 seconds (Refresh header)"]);
  });

  it("an address is shown readable and cut at 200 characters", () => {
    const long = `https://www.example.be/${"a".repeat(1990)}`;
    const [f] = refreshFindings(techOf({}, { refresh: { delay: 0, url: long, self: false } }));
    expect(f.why).toContain(`to https://www.example.be/${"a".repeat(176)}… as soon`);
    // Punycode and percent escapes are shown as people read them.
    const [idn] = refreshFindings(techOf({}, { refresh: { delay: 5, url: "https://xn--caf-dma.example/men%C3%BC/", self: false } }));
    expect(idn.why).toContain("It sends visitors to https://café.example/menü/ after 5 seconds.");
  });

  it.each([
    ["a bot wall", techOf({}, { refresh: r(0) }), { challenge: true }],
    ["a redirect: the server answered another address", techOf({ redirected: true, finalUrl: OTHER }, { refresh: r(0) }), {}],
    ["HTTP 404", techOf({ status: 404 }, { refresh: r(0) }), {}],
    ["no server answer", techOf({ status: 0 }, { refresh: r(0) }), {}]
  ])("none for %s", (_, tech, raw) => {
    Object.assign(tech.raw, raw);
    expect(refreshFindings(tech)).toEqual([]);
  });

  it("none for a refresh only inside <noscript>, and none without a refresh", () => {
    expect(refreshFindings(techOf({}, { refreshNoscript: r(0) }))).toEqual([]);
    expect(refreshFindings(techOf())).toEqual([]);
  });

  it("stays while the page is noindex: neither is in SEARCH_ONLY", () => {
    const list = findingsLib.collectFindings({ onpage: page({ robots: "noindex" }), tech: techOf({}, { refresh: r(5) }), now: NOW });
    expect(list.map((f) => f.id)).toContain("meta-refresh");
    expect(findingsLib.SEARCH_ONLY.has("meta-refresh")).toBe(false);
    expect(findingsLib.SEARCH_ONLY.has("meta-refresh-reload")).toBe(false);
  });

  it("is added at the Indexing anchor: after the noindex and robots findings, before the canonical ones", () => {
    // All three are medium, so only where each is added decides their order (PLAN 2.4): noindex-bing is
    // added before the anchor, canonical-missing after it.
    const tech = techOf({ headers: { "x-robots-tag": "bingbot: noindex" } }, { refresh: r(5) });
    const ids = findingsLib.collectFindings({ onpage: page({ canonical: "" }), tech, now: NOW }).map((f) => f.id);
    expect(ids.filter((id) => ["noindex-bing", "meta-refresh", "canonical-missing"].includes(id))).toEqual(["noindex-bing", "meta-refresh", "canonical-missing"]);
  });
});

describe("the verdict: an instant refresh to another address is 'Redirected', as an HTTP redirect is (the spec's test 34)", () => {
  const score = (tech) => compute.computeHealthScore(page(), tech).score;

  it("an instant refresh: Redirected, amber, with the issue line, and the score of a redirect", () => {
    const v = compute.computeIndexability(page(), techOf({}, { refresh: r(0) }));
    expect(v.level).toBe("warn");
    expect(v.verdict).toBe("Redirected");
    expect(v.issues).toContainEqual({ msg: "This page redirects at once to https://www.example.be/nl/elders/ (meta refresh)", hint: "Google treats an instant refresh as a permanent redirect and shows the target in search results. If the page has moved, use a server-side 301 redirect." });
    // 0.5 × 25 of 108 checklist points, as for tech.redirected.
    expect(score(techOf({}, { refresh: r(0) }))).toBe(score(techOf({ redirected: true, finalUrl: OTHER, raw: null })));
    expect(score(techOf())).toBeGreaterThan(score(techOf({}, { refresh: r(0) })));
  });

  it("shows the address readable and cut at 200 characters, as the finding does", () => {
    // The verdict's list item doesn't wrap long words: a page string of 2,000 characters would run past the panel.
    const long = compute.computeIndexability(page(), techOf({}, { refresh: { delay: 0, url: `https://www.example.be/${"a".repeat(1990)}`, self: false } }));
    expect(long.issues[0].msg).toBe(`This page redirects at once to https://www.example.be/${"a".repeat(176)}… (meta refresh)`);
    const idn = compute.computeIndexability(page(), techOf({}, { refresh: { delay: 0, url: "https://xn--caf-dma.example/men%C3%BC/", self: false } }));
    expect(idn.issues[0].msg).toBe("This page redirects at once to https://café.example/menü/ (meta refresh)");
  });

  it("the verdict's lines wrap a long word, so even 200 characters of an address stay in a 320 px panel (WCAG 1.4.10)", () => {
    // jsdom has no layout: this checks the rule is there; the browser pass in dev/check/fullcheck.mjs checks what it does.
    expect(declared(readRules("popup.css"), ".verdict-reasons li", "overflow-wrap")).toBe("anywhere");
  });

  it("an instant Refresh header too", () => {
    const v = compute.computeIndexability(page(), techOf({ headers: { refresh: "0; url=/nl/elders/" } }));
    expect(v.verdict).toBe("Redirected");
    expect(v.issues[0].msg).toBe("This page redirects at once to https://www.example.be/nl/elders/ (Refresh header)");
  });

  it.each([
    ["a delayed refresh", { refresh: r(5) }],
    ["a reload of itself at 0 s", { refresh: r(0, URL_) }],
    ["a refresh only inside <noscript>", { refreshNoscript: r(0) }]
  ])("%s leaves the verdict and the score as they are", (_, view) => {
    const v = compute.computeIndexability(page(), techOf({}, view));
    expect(v).toMatchObject({ level: "good", verdict: "Indexable" });
    expect(score(techOf({}, view))).toBe(score(techOf()));
  });

  it("a bot wall's refresh changes nothing", () => {
    const wall = techOf({}, { refresh: r(0) });
    wall.raw.challenge = true;
    expect(compute.computeIndexability(page(), wall).verdict).not.toBe("Redirected");
  });
});

describe("the report: the refresh rows in the server answer, and the Platform section (2.6, the spec's test 36)", () => {
  const MARK = "data-needle-xss";
  const report = (technicalData, onpage = page()) => new DOMParser().parseFromString(buildHtmlReport({
    url: URL_, onpage, technical: technicalData, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: NOW
  }), "text/html");
  const cell = (doc, label) => [...doc.querySelectorAll("#technical th")].find((th) => th.textContent === label)?.nextElementSibling;

  it("draws the Meta refresh and Refresh header rows with the popup's words", () => {
    const doc = report(techOf({ headers: { refresh: "0; url=/nl/elders/" } }, { refresh: r(5, URL_) }));
    expect(cell(doc, "Refresh header").textContent).toBe("✗ redirects at once to https://www.example.be/nl/elders/");
    expect(cell(doc, "Meta refresh").textContent).toBe("ignored: Chrome follows the Refresh header, which comes sooner");
    expect(cell(report(techOf()), "Meta refresh").textContent).toBe("none");
  });

  it("draws a hostile refresh address as text", () => {
    const target = `x:"'><b/${MARK}>`;
    const doc = report(techOf({}, { refresh: { delay: 5, url: target, self: false } }));
    expect(cell(doc, "Meta refresh").textContent).toContain(target);
    expect(doc.querySelectorAll(`[${MARK}]`)).toHaveLength(0);
  });

  it("in the hostile report: the Refresh header row and meta-refresh's why hold the attempt, as text", async () => {
    const doc = await hostileReport();
    const target = `x:"'><b/${MARK}>`;
    expect(cell(doc, "Refresh header").textContent).toBe(`! redirects after 5 s to ${target}`);
    // The report's server view has no meta refresh: the row says none.
    expect(cell(doc, "Meta refresh").textContent).toBe("none");
    expect(doc.getElementById("fix-first").textContent).toContain(`It sends visitors to ${target} after 5 seconds.`);
    expect(doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)).toHaveLength(0);
  });

  it("draws the Platform section last in Technical, with each generator tag as text, and none when absent", () => {
    const tags = ["WordPress 6.7.1", `"'><img src=x onerror=1 ${MARK}>`];
    const doc = report(techOf(), page({ generators: tags }));
    const section = doc.getElementById("platform");
    expect(section.querySelector("h3").textContent).toBe("Platform");
    expect(section.textContent).toContain("As the page names itself in its own tags.");
    expect([...section.querySelectorAll("li")].map((li) => li.textContent)).toEqual(tags);
    expect(doc.querySelectorAll(`[${MARK}], img[src="x"]`)).toHaveLength(0);
    expect(doc.querySelector("#technical").lastElementChild.id).toBe("platform");
    expect(report(techOf(), page()).getElementById("platform").querySelector("td").textContent).toBe("none");
  });
});
