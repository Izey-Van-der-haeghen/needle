// Step 26a of 1.1.0: seam review 1 of main (5088d8f), F1 and F2. The list of pages in Compare against the
// single-page audit.
// F1: an answer whose HTML moves on at once (a refresh at 0 s to another address, or back to itself: a
// cookie bounce) is a stub, not the page (lib/technical.js serverSentThePage, the crawler-view review's M1).
// On-page never judges a stub's content: the tab holds the page the browser moved on to, or, for a cookie
// bounce, the page the server sends with cookies. So a list row of a stub is judged as a redirect row is: the
// server's answer (TECH_ONLY_RULES), its refresh and local-refs, and it never joins the duplicate groups. With no
// HTTP redirect, the answer's X-Robots-Tag header and robots.txt's verdicts for AI bots are this address's, so
// those rules run too (review 26a). A stub that reloads itself never says Indexable: the list can't see that page.
// A refresh after a delay, or one that only scrolls, leaves the page in place: it is judged as a page.
// F2: an address and its tracking spellings (?utm_source=…, ?gclid=…) are one page, as Title in Google
// (lib/title-link.js sameTitlePages) counts them: the list keeps one spelling (the one without tracking
// parameters when it was typed) and says why it skipped the others.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { analyze } from "./helpers/content-harness.js";
import { MARK } from "./helpers/hostile-page.js";
import { parseUrlList, listNote, rowFor, rowCells, crossPageIssues, checkUrlList, listSummary, listVerdict, URL_LIST_RULES, SITE_LEVEL_RULES,
  TECH_ONLY_RULES, STUB_RULES } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { readRobots, analyzeTechnical } from "../lib/technical.js";
import { serverView } from "../lib/crawler-view.js";
import { computeIndexability } from "../lib/popup-compute.js";
import { collectFindings } from "../lib/findings.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { sameTitlePages } from "../lib/title-link.js";
import { snapText } from "../lib/changes.js";
import { urlListHtml } from "../lib/views/url-list.js";
import { buildUrlListCsv, buildUrlListMd } from "../lib/compare-export.js";

const SITE = "https://www.example.com";
const PAGE = `${SITE}/old-page/`;
const AT = new Date(2027, 0, 10, 12);
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });

const meta = (content) => `<meta http-equiv="refresh" content="${content}">`;
/**
 * A typical "moved" stub, with every content problem the list could find: no viewport, language, description,
 * canonical or og:image, and a short title. 80 words, so the text rules would judge it.
 */
const stub = (head = "", body = "") => `<!doctype html><html><head><title>Moved</title>${head}</head><body><h1>This page has moved</h1><p>${words(80)}</p>${body}</body></html>`;
/** What these six rules say about the stub when it is judged as a page. */
const CONTENT_IDS = ["canonical-missing", "desc-missing", "lang", "og-image", "title-short", "viewport"];
/** The page a browser shows: the target it moved on to, or for a cookie bounce the page sent with cookies. Nothing to flag. */
const realPage = (canonical = PAGE, title = "Bike repairs and servicing in Riverside today") => `<!doctype html><html lang="en"><head><title>${title}</title>` +
  '<meta name="viewport" content="width=device-width"><meta name="description" content="A description of this page that is long enough to be shown whole in Google results today.">' +
  `${canonical ? `<link rel="canonical" href="${canonical}">` : ""}<meta property="og:image" content="/i.png"></head><body><h1>Bike repairs</h1><p>${words(200)}</p></body></html>`;

const answer = (url, text, { status = 200, headers = {}, redirected = false, finalUrl = url } = {}) => ({
  ok: status < 400, status, url: finalUrl, redirected, text, truncated: false, ms: 5, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const robotsAnswer = (text) => answer(`${SITE}/robots.txt`, text, { headers: { "content-type": "text/plain" } });
const ALLOW_ALL = "User-agent: *\nDisallow:\n";
const parse = (h, u) => serverOnpage(h, u, Parser);
const ctx = (robots = ALLOW_ALL, at = AT) => ({ origin: { robotsTxt: readRobots(robotsAnswer(robots)), skipRobots: false, spent: 0 }, parse, measure: { titlePx: () => 0, descPx: () => 0 }, at });
const ids = (list) => list.map((f) => f.id).filter((id) => URL_LIST_RULES.has(id) && !SITE_LEVEL_RULES.has(id)).sort();

/**
 * One address read both ways. On-page: the server check (analyzeTechnical, then the popup's server view of the
 * HTML it kept) with the page the browser shows in the tab (`shown`). The list: the same answer through rowFor.
 */
async function bothSides(text, { headers = {}, robots = ALLOW_ALL, shown = text, at = AT } = {}) {
  const page = answer(PAGE, text, { headers });
  const fetcher = async (requests) => requests.map((r) => (r.url === PAGE ? page : r.url.endsWith("/robots.txt") ? robotsAnswer(robots) : answer(r.url, "", { status: 404 })));
  const tech = await analyzeTechnical(PAGE, fetcher, { keepHtml: true });
  const served = tech.html;
  delete tech.html;
  tech.raw.view = serverView(served, tech.finalUrl, { truncated: !!tech.raw.truncated, DOMParserImpl: Parser });
  const geo = { aiAccess: analyzeAIAccess({ text: robots }, new URL(PAGE).pathname) };
  const content = await analyze(shown, { url: PAGE });
  const onPage = collectFindings({ onpage: content, tech, geo, now: at });
  const row = rowFor(PAGE, page, ctx(robots, at));
  return { onPage, row, tech, content };
}

describe("F1: a list row of a stub (a refresh at 0 s) is judged as On-page judges that address", () => {
  // [name, the stub's head, its answer's headers, robots.txt, the IDs On-page and the list give]
  const STUBS = [
    ["a meta refresh at once to another page", meta("0; url=https://www.example.com/new-page/"), {}, ALLOW_ALL, ["meta-refresh"]],
    ["a meta refresh at once back to itself (a cookie bounce)", meta("0"), {}, ALLOW_ALL, ["meta-refresh-reload"]],
    ["a cookie bounce through a campaign spelling of itself", meta(`0; url=${PAGE}?utm_source=x`), {}, ALLOW_ALL, ["meta-refresh-reload"]],
    ["the Refresh header at once, with no meta refresh", "", { refresh: "0; url=/new-page/" }, ALLOW_ALL, ["meta-refresh"]],
    ["an invalid Refresh header, then a meta refresh at once", meta("0; url=/new-page/"), { refresh: "soon" }, ALLOW_ALL, ["meta-refresh"]],
    ["a meta refresh at once, and robots.txt blocks Bingbot", meta("0; url=/new-page/"), {}, "User-agent: bingbot\nDisallow: /old-page/\n", ["meta-refresh", "robots-blocked-bing"]],
    ["a meta refresh at once to a local address, the stub's canonical local too", `${meta("0; url=http://localhost:3000/new/")}<link rel="canonical" href="http://127.0.0.1/old/">`, {}, ALLOW_ALL, ["local-refs", "meta-refresh"]],
    // The stub is this address's own answer, with no HTTP redirect: its headers and robots.txt's verdicts are this
    // address's, which crawlers without cookies get (review 26a, P2). A redirect row's headers are the target's.
    ["a cookie bounce, and the X-Robots-Tag header says noindex", meta("0"), { "x-robots-tag": "noindex" }, ALLOW_ALL, ["meta-refresh-reload", "noindex-header"]],
    ["a meta refresh at once to another page, and the X-Robots-Tag header says noindex to Bing", meta("0; url=/new-page/"), { "x-robots-tag": "bingbot: noindex" }, ALLOW_ALL, ["meta-refresh", "noindex-bing"]],
    ["a cookie bounce, and the X-Robots-Tag header says nosnippet and noarchive", meta("0"), { "x-robots-tag": "nosnippet, noarchive" }, ALLOW_ALL, ["copilot-noarchive", "meta-refresh-reload", "nosnippet"]],
    ["a cookie bounce, and the X-Robots-Tag header says nocache", meta("0"), { "x-robots-tag": "nocache" }, ALLOW_ALL, ["copilot-nocache", "meta-refresh-reload"]],
    ["a meta refresh at once to another page, and the X-Robots-Tag header says ai-grounding:disallow to Bingbot", meta("0; url=/new-page/"), { "x-robots-tag": "bingbot: ai-grounding:disallow" }, ALLOW_ALL, ["copilot-grounding", "meta-refresh"]],
    ["a cookie bounce, and robots.txt blocks OAI-SearchBot and Google-Extended", meta("0"), {}, "User-agent: OAI-SearchBot\nUser-agent: Google-Extended\nDisallow: /\n", ["ai-blocked", "ai-google-extended", "meta-refresh-reload"]]
  ];

  it.each(STUBS)("%s: the same findings as On-page, none of the stub's content", async (name, head, headers, robots, expected) => {
    const text = stub(head);
    // Not vacuous: judged as a page, the stub's content gives all six (but canonical-missing when it has one).
    const asPage = ids(collectFindings({ onpage: parse(text, PAGE), tech: null, now: AT }));
    expect(asPage, name).toEqual(expect.arrayContaining(CONTENT_IDS.filter((id) => id !== "canonical-missing" || !head.includes('rel="canonical"'))));
    const { onPage, row } = await bothSides(text, { headers, robots, shown: realPage() });
    expect(ids(row.findings), name).toEqual(ids(onPage));
    expect(ids(row.findings), name).toEqual(expected);
    // Each finding as On-page words it (a row keeps the ID, severity, title and fix).
    const shownAs = (f) => ({ id: f.id, severity: f.severity, title: f.title, fix: f.fix });
    const sorted = (list) => list.filter((f) => expected.includes(f.id)).map(shownAs).sort((a, b) => a.id.localeCompare(b.id));
    expect(sorted(row.findings), name).toEqual(sorted(onPage));
    expect(row.state, name).toBe("refresh");
    // Nothing of the stub's HTML is kept as the page's: its title, H1, words and canonical.
    expect([row.title, row.description, row.h1s, row.h1Count, row.canonical, row.robots, row.words, row.lowText], name).toEqual(["", "", [], 0, "", "", null, false]);
    // Its answer's own: the X-Robots-Tag header, and robots.txt for the AI answer bots, as a page row keeps them.
    expect([row.xRobotsTag, row.ai?.blocked], name).toEqual([headers["x-robots-tag"] || "", robots.includes("OAI-SearchBot") ? ["OAI-SearchBot"] : []]);
  });

  it("after 1 March 2027, a stub's noarchive header is the Copilot rule Bing no longer reads, as On-page says", async () => {
    const { onPage, row } = await bothSides(stub(meta("0")), { headers: { "x-robots-tag": "noarchive" }, shown: realPage(), at: new Date(2027, 2, 2, 12) });
    expect(ids(row.findings)).toEqual(ids(onPage));
    expect(ids(row.findings)).toEqual(["copilot-legacy", "meta-refresh-reload"]);
  });

  it("the local address named is the refresh's, as On-page's, not the stub's canonical", async () => {
    const { onPage, row } = await bothSides(stub(STUBS[6][1]), { shown: realPage() });
    const local = (list) => list.find((f) => f.id === "local-refs");
    expect(local(row.findings).title).toBe("The page points at a local address (localhost:3000)");
    expect(local(row.findings).title).toBe(local(onPage).title);
  });

  // A refresh after a delay leaves the page in place (Google: a temporary redirect), and one that only scrolls
  // or sits in <noscript> moves nothing: the browser shows this HTML, so On-page judges its content too.
  const PAGES = [
    ["a meta refresh after 5 seconds", meta("5; url=/new-page/"), {}, ["meta-refresh"]],
    ["the Refresh header after 10 seconds", "", { refresh: "10; url=/new-page/" }, ["meta-refresh"]],
    ["a meta refresh at once to a #fragment of the page", meta("0; url=#top"), {}, []],
    ["a meta refresh at once inside <noscript>", `<noscript>${meta("0; url=/no-js/")}</noscript>`, {}, []]
  ];

  it.each(PAGES)("%s: still judged as a page, as On-page does", async (name, head, headers, refreshIds) => {
    const { onPage, row } = await bothSides(stub(head), { headers });
    expect(row.state, name).toBe("ok");
    expect(ids(row.findings), name).toEqual(ids(onPage));
    expect(ids(row.findings), name).toEqual([...CONTENT_IDS, ...refreshIds].sort());
    expect(row.title, name).toBe("Moved");
  });

  it("the row's verdict is the server answer's, as On-page's: a noindex in the stub's HTML is the stub's", async () => {
    const verdictOf = async (text, opts) => {
      const { row, tech, content } = await bothSides(text, { shown: realPage(), ...opts });
      const { level, verdict } = computeIndexability(content, tech);
      expect(row.indexability).toEqual({ level, verdict });
      return row.indexability;
    };
    expect(await verdictOf(stub(STUBS[0][1]))).toEqual({ level: "warn", verdict: "Redirected" });
    expect(await verdictOf(stub(`${STUBS[0][1]}<meta name="robots" content="noindex">`))).toEqual({ level: "warn", verdict: "Redirected" });
    // The X-Robots-Tag header is the server's answer: it counts, as for a redirect row.
    expect(await verdictOf(stub(STUBS[1][1]), { headers: { "x-robots-tag": "noindex" } })).toEqual({ level: "bad", verdict: "Not indexable" });
  });

  it("a stub's own answer counts as On-page's: its X-Robots-Tag and robots.txt for AI bots; a redirect's or an error page's headers don't", async () => {
    // A cookie bounce sends crawlers, which keep no cookies, this answer: its header and robots.txt's verdicts are
    // this address's, as On-page says. Fetch follows an HTTP redirect, so a redirect row's headers are the target's.
    const robots = "User-agent: OAI-SearchBot\nDisallow: /\n";
    const { onPage, row } = await bothSides(stub(STUBS[1][1]), { headers: { "x-robots-tag": "noindex" }, robots, shown: realPage() });
    expect(ids(row.findings)).toEqual(ids(onPage));
    expect(ids(row.findings)).toEqual(["ai-blocked", "meta-refresh-reload", "noindex-header"]);
    expect([row.indexability.verdict, row.xRobotsTag, row.ai.blocked, row.ai.unchecked]).toEqual(["Not indexable", "noindex", ["OAI-SearchBot"], false]);
    // An HTTP redirect and an error page with the same headers, a local canonical in the Link header too: only
    // the answer's own rules, never local-refs or the X-Robots-Tag ones (the header still sets the verdict).
    const headers = { "x-robots-tag": "noindex", link: '<http://localhost:3000/x>; rel="canonical"' };
    const moved = rowFor(PAGE, answer(PAGE, realPage(`${SITE}/new-page/`), { redirected: true, finalUrl: `${SITE}/new-page/`, headers }), ctx(robots));
    expect([moved.state, ids(moved.findings), moved.indexability.verdict, moved.ai, moved.xRobotsTag]).toEqual(["redirect", ["redirect"], "Not indexable", null, ""]);
    const missing = rowFor(PAGE, answer(PAGE, stub(meta("0")), { status: 404, headers }), ctx(robots));
    expect([missing.state, ids(missing.findings), missing.ai]).toEqual(["error", ["http-error"], null]);
    // Not vacuous: the same stub as a 200 answer gets local-refs from that Link header.
    expect(ids(rowFor(PAGE, answer(PAGE, stub(meta("0")), { headers }), ctx(robots)).findings)).toContain("local-refs");
  });

  it("a cookie bounce with X-Robots-Tag noindex counts in the verdict and under Across pages", async () => {
    const urls = [`${SITE}/bounce`, `${SITE}/a`];
    const pages = { [urls[0]]: answer(urls[0], stub(meta("0")), { headers: { "x-robots-tag": "noindex" } }), [urls[1]]: answer(urls[1], realPage(urls[1])) };
    const res = await checkUrlList(urls, { fetchPage: async (u) => pages[u], fetchRobots: async () => robotsAnswer(ALLOW_ALL), parse, measure: { titlePx: () => 0, descPx: () => 0 }, at: AT, pause: () => Promise.resolve() });
    const cross = crossPageIssues(res.rows);
    expect(res.rows.map((r) => r.state)).toEqual(["refresh", "ok"]);
    expect(listVerdict(res, cross).text).toBe("1 of 2 pages has a critical or high problem");
    expect(listSummary(res, cross).lines.filter((l) => l.id === "noindex-header").map((l) => [l.count, l.urls])).toEqual([[1, [urls[0]]]]);
    expect(rowCells(res.rows[0], cross).problems).toEqual(["2 · Critical", "bad"]);
  });

  it("a stub that reloads itself is Not checked under Indexable unless its answer decides it: the list never sees the page sent with cookies", async () => {
    const cell = (row) => rowCells(row, crossPageIssues([row])).indexable;
    const noindex = '<meta name="robots" content="noindex">';
    // A cookie bounce; one whose stub says noindex; one whose page sent with cookies says noindex (On-page: Not indexable).
    const plain = await bothSides(stub(meta("0")), { shown: realPage() });
    const stubNoindex = await bothSides(stub(`${meta("0")}${noindex}`), { shown: realPage() });
    const pageNoindex = await bothSides(stub(meta("0")), { shown: realPage().replace("</head>", `${noindex}</head>`) });
    expect(computeIndexability(pageNoindex.content, pageNoindex.tech).verdict).toBe("Not indexable");
    // robots.txt answers 503: a page row says Indexable with a warning; the stub's still says Not checked.
    const busy = { ...ctx(), origin: { robotsTxt: readRobots(answer(`${SITE}/robots.txt`, "", { status: 503, headers: { "content-type": "text/plain" } })), skipRobots: false, spent: 0 } };
    expect(cell(rowFor(PAGE, answer(PAGE, realPage()), busy))).toEqual(["Indexable", "warn"]);
    for (const row of [plain.row, stubNoindex.row, pageNoindex.row, rowFor(PAGE, answer(PAGE, stub(meta("0"))), busy)]) {
      expect(row.state).toBe("refresh");
      expect(row.indexability).toBeNull();
      expect(cell(row)).toEqual(["Not checked", "info"]);
    }
    // What the answer itself says still decides it: the X-Robots-Tag header, robots.txt for Googlebot.
    expect(cell(rowFor(PAGE, answer(PAGE, stub(meta("0")), { headers: { "x-robots-tag": "noindex" } }), ctx()))).toEqual(["Not indexable", "bad"]);
    expect(cell(rowFor(PAGE, answer(PAGE, stub(meta("0"))), ctx("User-agent: *\nDisallow: /old-page/\n")))).toEqual(["Blocked from crawling", "bad"]);
    // A stub that moves on to another address is Redirected, as On-page says.
    expect(cell(rowFor(PAGE, answer(PAGE, stub(meta("0; url=/new-page/"))), ctx()))).toEqual(["Redirected", "warn"]);
  });
});

describe("F1: a stub row in the matrix, the duplicate groups and the exports", () => {
  const cells = (row) => rowCells(row, crossPageIssues([row]));

  it("the Status cell says where it goes, and the stub's title, description and H1 are not checked", () => {
    const moved = rowFor(PAGE, answer(PAGE, stub(meta("0; url=/new-page/"))), ctx());
    expect(cells(moved)).toEqual({
      status: ["Redirects at once to /new-page/ (meta refresh)", "warn"],
      indexable: ["Redirected", "warn"],
      title: ["Not checked", "info"], description: ["Not checked", "info"], h1: ["Not checked", "info"],
      problems: ["1 · High", "bad"]
    });
    const bounce = rowFor(PAGE, answer(PAGE, stub(meta("0"))), ctx());
    expect(cells(bounce).status).toEqual(["Reloads at once (meta refresh)", "warn"]);
    expect(cells(bounce).problems).toEqual(["1 · Low", "neutral"]);
    const header = rowFor(PAGE, answer(PAGE, stub(), { headers: { refresh: "0; url=https://shop.example.net/x" } }), ctx());
    expect(cells(header).status).toEqual(["Redirects at once to shop.example.net/x (Refresh header)", "warn"]);
    // An address with no host (mailto:, tel:, about:, data:) is shown whole, as On-page names it.
    for (const to of ["mailto:hello@example.com", "tel:+3212345678", "about:blank", "data:text/html,hi"]) {
      expect(cells(rowFor(PAGE, answer(PAGE, stub(meta(`0; url=${to}`))), ctx())).status, to).toEqual([`Redirects at once to ${to} (meta refresh)`, "warn"]);
    }
  });

  it("stubs never join the duplicate groups or the pages with little text", async () => {
    const urls = [`${SITE}/a`, `${SITE}/b`, `${SITE}/c`];
    // Two stubs with the same title and description as the page /c: one with 80 words, one with little text.
    const moved = (to, text) => `<!doctype html><html><head><title>Bike repairs and servicing in Riverside today</title>${meta(`0; url=${to}`)}` +
      `<meta name="description" content="A description of this page that is long enough to be shown whole in Google results today."></head><body><p>${text}</p></body></html>`;
    const pages = { [urls[0]]: answer(urls[0], moved("/x/", words(80))), [urls[1]]: answer(urls[1], moved("/y/", "Moved.")), [urls[2]]: answer(urls[2], realPage(urls[2])) };
    const res = await checkUrlList(urls, { fetchPage: async (u) => pages[u], fetchRobots: async () => robotsAnswer(ALLOW_ALL), parse, measure: { titlePx: () => 0, descPx: () => 0 }, at: AT, pause: () => Promise.resolve() });
    expect(res.rows.map((r) => r.state)).toEqual(["refresh", "refresh", "ok"]);
    const cross = crossPageIssues(res.rows);
    expect([cross.dupTitles, cross.dupDescs, cross.lowText]).toEqual([[], [], []]);
    // The two stubs' refreshes are one line across pages.
    expect(listSummary(res, cross).lines.map((l) => [l.id, l.count])).toEqual([["meta-refresh", 2]]);
  });

  it("the view and the exports name the target, never the stub's own texts, and a hostile target stays text", () => {
    const hostile = `"'><img src=x onerror=1 ${MARK}>`;
    const text = stub(`${meta(`0; url=/new/?q=${hostile.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}${"z".repeat(3000)}`)}<meta name="description" content="Stub description">`);
    const row = rowFor(PAGE, answer(PAGE, text), ctx());
    const result = { rows: [row], siteFindings: [], stopped: null, checkedAt: AT.getTime() };
    const box = new JSDOM("").window.document.createElement("div");
    box.innerHTML = urlListHtml(result, { host: "www.example.com" });
    expect([...box.querySelectorAll(`[${MARK}], img, [onerror]`)]).toEqual([]);
    expect(box.textContent).toContain("Redirects at once to /new/?q=");
    // The target is clipped in the cell.
    const status = rowCells(row, crossPageIssues([row])).status[0];
    expect([...status].length).toBeLessThanOrEqual(160);
    for (const out of [box.textContent, buildUrlListCsv(result), buildUrlListMd(result, { host: "www.example.com" })]) {
      expect(out).not.toContain("Stub description");
      expect(out).not.toContain("This page has moved");
    }
  });

  it("a stub's hostile X-Robots-Tag header is capped, and stays text in the view and a neutral cell in the CSV", () => {
    const xrt = `=HYPERLINK("http://evil.example/")<img src=x onerror=1 ${MARK}>, noindex, ${"z".repeat(3000)}`;
    const row = rowFor(PAGE, answer(PAGE, stub(meta("0")), { headers: { "x-robots-tag": xrt } }), ctx());
    expect(row.findings.map((f) => f.id)).toContain("noindex-header");
    expect([...row.xRobotsTag].length).toBeLessThanOrEqual(500);
    for (const f of row.findings) expect([...f.title].length + [...f.fix].length).toBeLessThanOrEqual(600);
    const result = { rows: [row], siteFindings: [], stopped: null, checkedAt: AT.getTime() };
    const box = new JSDOM("").window.document.createElement("div");
    box.innerHTML = urlListHtml(result, { host: "www.example.com" });
    expect([...box.querySelectorAll(`[${MARK}], img, [onerror]`)]).toEqual([]);
    const csv = buildUrlListCsv(result);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example/"")`);
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });
});

describe("F2: an address and its tracking spellings are one page", () => {
  const P1 = `${SITE}/repairs`;
  const CAMPAIGN = `${P1}?utm_source=newsletter&utm_medium=email`;

  it("parseUrlList keeps one spelling of each page, as typed, and counts the others as duplicates", () => {
    const r = parseUrlList([P1, CAMPAIGN, `${P1}?gclid=abc#top`, `${P1}?page=2&utm_source=x`, `${SITE}/other`].join("\n"));
    // ?page=2 is another page: only tracking parameters go.
    expect(r.urls).toEqual([P1, `${P1}?page=2&utm_source=x`, `${SITE}/other`]);
    expect(r.skipped).toMatchObject({ duplicate: 2, tracking: 2 });
    expect(listNote(r)).toEqual(["3 addresses will be checked.", "2 duplicates were skipped.",
      "They differ from other addresses in the list only in tracking parameters, such as utm_source."]);
    // One of each kind.
    const mixed = parseUrlList([P1, `${P1}#top`, `${P1}?fbclid=1`].join("\n"));
    expect(mixed.skipped).toMatchObject({ duplicate: 2, tracking: 1 });
    expect(listNote(mixed).slice(1)).toEqual(["2 duplicates were skipped.", "1 of them differs from another address in the list only in tracking parameters, such as utm_source."]);
    const one = parseUrlList(`${P1}\n${CAMPAIGN}`);
    expect(listNote(one).slice(1)).toEqual(["1 duplicate was skipped.", "It differs from another address in the list only in tracking parameters, such as utm_source."]);
    // A campaign spelling typed twice: each skipped line differs from the kept address only in tracking parameters.
    const twice = parseUrlList([P1, CAMPAIGN, CAMPAIGN].join("\n"));
    expect([twice.urls, twice.skipped.duplicate, twice.skipped.tracking]).toEqual([[P1], 2, 2]);
    expect(listNote(twice).slice(1)).toEqual(["2 duplicates were skipped.", "They differ from other addresses in the list only in tracking parameters, such as utm_source."]);
    // Exact duplicates alone keep their note; a trailing slash is still another address (Google treats it as one).
    expect(listNote(parseUrlList(`${P1}\n${P1}#x`)).slice(1)).toEqual(["1 duplicate was skipped."]);
    expect(parseUrlList(`${P1}\n${P1}/`).urls).toEqual([P1, `${P1}/`]);
  });

  it("the spelling without tracking parameters is kept when it was typed, in the place of the first spelling", () => {
    // Pasted from an analytics export: the campaign spelling first. A site that redirects campaign spellings to the
    // clean address would leave that page unjudged, and the clean address is what Google indexes.
    const first = parseUrlList([CAMPAIGN, `${SITE}/other`, P1].join("\n"));
    expect(first.urls).toEqual([P1, `${SITE}/other`]);
    expect(first.skipped).toMatchObject({ duplicate: 1, tracking: 1 });
    expect(listNote(first).slice(1)).toEqual(["1 duplicate was skipped.", "It differs from another address in the list only in tracking parameters, such as utm_source."]);
    // The campaign spelling before and after the page: both skipped, both only in tracking parameters.
    const around = parseUrlList([CAMPAIGN, P1, CAMPAIGN, `${P1}#top`].join("\n"));
    expect([around.urls, around.skipped.duplicate, around.skipped.tracking]).toEqual([[P1], 3, 2]);
    // Only tracking spellings typed: the first is kept, as typed, never rewritten.
    expect(parseUrlList([CAMPAIGN, `${P1}?gclid=1`].join("\n")).urls).toEqual([CAMPAIGN]);
    // The kept campaign spelling typed again is an exact duplicate, not a tracking one.
    const again = parseUrlList([CAMPAIGN, CAMPAIGN].join("\n"));
    expect([again.urls, again.skipped.duplicate, again.skipped.tracking]).toEqual([[CAMPAIGN], 1, 0]);
    expect(listNote(again).slice(1)).toEqual(["1 duplicate was skipped."]);
    // Two spellings without tracking parameters (escapes in another case): the first stays.
    expect(parseUrlList(`${SITE}/caf%c3%a9\n${SITE}/caf%C3%A9`).urls).toEqual([`${SITE}/caf%c3%a9`]);
  });

  it("a campaign spelling whose canonical is the address without tracking parameters is its own canonical", () => {
    const row = (url, canonical) => ({ url, finalUrl: url, status: 200, state: "ok", lowText: false, indexability: { level: "good" },
      canonical, title: "Same title", description: "Same description", findings: [] });
    const c = crossPageIssues([row(CAMPAIGN, P1), row(`${SITE}/servicing`, `${SITE}/servicing`)]);
    expect(c.dupTitles.map((g) => g.urls)).toEqual([[CAMPAIGN, `${SITE}/servicing`]]);
  });

  /**
   * Title in Google and the list on the same typed addresses: for each page the list keeps, how many other pages
   * share its title. Title in Google reads the others as audits saved in this browser (lib/changes.js snapshots).
   */
  const TITLE = "Bike repairs and servicing in Riverside today";
  const DAY = 24 * 3600 * 1000;
  function bothCounts(typed) {
    const kept = parseUrlList(typed.map((t) => t.url).join("\n")).urls;
    const rows = kept.map((u) => rowFor(u, answer(u, realPage(typed.find((t) => t.url === u).canonical || "", TITLE)), ctx()));
    const cross = crossPageIssues(rows);
    const list = rows.map((r) => Math.max(0, (cross.dupTitles.find((g) => g.urls.includes(r.url))?.urls.length || 1) - 1));
    const now = AT.getTime();
    const titleLink = kept.map((u) => {
      const own = typed.find((t) => t.url === u);
      const others = typed.filter((t) => t.url !== u);
      const snapshots = Object.fromEntries(others.map((t) => [snapText(t.url), { snap: { v: 3, title: snapText(TITLE), status: 200, robots: "", xRobotsTag: "", canonical: t.canonical || "" }, ts: now - DAY }]));
      const r = sameTitlePages(snapshots, { url: u, title: TITLE, canonical: own.canonical || "", now });
      return r.same.length;
    });
    return { kept, list, titleLink };
  }

  it.each([
    ["a page and its campaign spelling, no canonical", [{ url: P1 }, { url: CAMPAIGN }], [0]],
    ["the campaign spelling first, then the page, and another page with the same title", [{ url: CAMPAIGN }, { url: P1 }, { url: `${SITE}/servicing` }], [1, 1]],
    ["only the campaign spelling, its canonical the clean address, and another page with the same title",
      [{ url: CAMPAIGN, canonical: P1 }, { url: `${SITE}/servicing`, canonical: `${SITE}/servicing` }], [1, 1]],
    ["the page, its canonical a campaign spelling of itself, and another page with the same title",
      [{ url: P1, canonical: CAMPAIGN }, { url: `${SITE}/servicing`, canonical: `${SITE}/servicing` }], [1, 1]],
    ["Google's click spellings (gclid, srsltid) of one page", [{ url: `${P1}?gclid=1` }, { url: `${P1}?srsltid=2` }, { url: P1, canonical: P1 }], [0]]
  ])("Title in Google and the list agree: %s", (name, typed, expected) => {
    const { list, titleLink } = bothCounts(typed);
    expect(list, name).toEqual(titleLink);
    expect(list, name).toEqual(expected);
  });

  // Known divergences, pinned until Izey decides whether these spellings are one page. Title in Google (pageKey) takes
  // a trailing slash and http or https as spellings of one page, and compares only pages on the same host name, so
  // www and the bare domain are never compared. The list keeps each spelling as a page of its own (for it, www and
  // the bare domain, http and https are one host), so it counts the same title on two pages.
  it.each([
    ["www and the bare domain", [{ url: `${SITE}/a` }, { url: "https://example.com/a" }]],
    ["a trailing slash", [{ url: `${SITE}/a` }, { url: `${SITE}/a/` }]],
    ["http and https", [{ url: `${SITE}/a` }, { url: "http://www.example.com/a" }]]
  ])("known divergence, pinned: %s, two pages in the list, none in Title in Google", (name, typed) => {
    expect(bothCounts(typed), name).toMatchObject({ list: [1, 1], titleLink: [0, 0] });
  });
});

describe("F1 and F2 in docs/url-list.md, which tools/docs.mjs builds from lib/url-list.js (step 22)", () => {
  const text = () => readFileSync(new URL("../docs/url-list.md", import.meta.url), "utf8").replace(/\s+/g, " ");
  const rules = () => readFileSync(new URL("../docs/url-list.md", import.meta.url), "utf8").match(/<!-- generated:list-rules[\s\S]*?<!-- \/generated -->/)[0];
  const line = (id) => rules().split("\n").find((l) => l.includes(`(findings/${id}.md)`));
  const AT_ONCE = "also on a page that moves on at once";

  it("marks the rules a stub row runs besides the redirect's, and only those", () => {
    const stubOnly = [...URL_LIST_RULES].filter((id) => STUB_RULES.has(id) && !TECH_ONLY_RULES.has(id) && !SITE_LEVEL_RULES.has(id)).sort();
    // The refresh's own rules, local-refs, and the answer's X-Robots-Tag and robots.txt verdicts for AI bots.
    expect(stubOnly).toEqual(["ai-blocked", "ai-google-extended", "copilot-grounding", "copilot-legacy", "copilot-noarchive", "copilot-nocache",
      "local-refs", "meta-refresh", "meta-refresh-reload", "noindex-bing", "noindex-header", "nosnippet"]);
    for (const id of URL_LIST_RULES) expect(line(id).includes(AT_ONCE), id).toBe(stubOnly.includes(id));
    // Every rule a stub row runs is in the list's rules: none is left unexplained.
    for (const id of STUB_RULES) expect(URL_LIST_RULES.has(id), id).toBe(true);
  });

  it("says what a stub row is, and that tracking spellings of one address are one page", () => {
    expect(text()).toContain("A page that moves on at once, with a meta refresh or Refresh header at 0 seconds (also one that reloads itself), sent a stub, not the page: its row says where it goes, only the server's answer, the refresh and local addresses are checked");
    expect(text()).toContain("it never counts among duplicate titles or descriptions. A refresh after a delay leaves the page to judge.");
    expect(text()).toContain("Addresses that differ only in tracking parameters (utm_ and click parameters such as gclid or fbclid) are one page: the address without them is checked when you typed it, otherwise the first one typed, and the others are skipped as duplicates.");
    // As parseUrlList does.
    expect(parseUrlList(`${SITE}/a?gclid=1\n${SITE}/a?utm_source=x\n${SITE}/a`).urls).toEqual([`${SITE}/a`]);
    expect(parseUrlList(`${SITE}/a?gclid=1\n${SITE}/a?fbclid=2`).urls).toEqual([`${SITE}/a?gclid=1`]);
  });
});
