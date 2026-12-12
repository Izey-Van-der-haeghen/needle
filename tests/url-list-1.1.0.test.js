// Step 25 of 1.1.0 (N5, the M version): many pages of one site, in Compare. lib/url-list.js reads a pasted
// list (one host, at most 50 addresses), fetches each page's server HTML three at a time, stops on HTTP 429
// or 503 and after three refusals, and runs the existing rules that need nothing else on each page. These
// tests run the logic with fake fetchers: no network and no browser. Spec: notes/design-1.1.0/url-list.md
// sections 3 to 6 and 12 (tests 1 to 4 and 10 to 20), with review/url-list.md's corrections.
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import {
  parseUrlList, listNote, listInputError, checkUrlList, rowFor, crossPageIssues, listSummary, listVerdict, stopNotice,
  URL_LIST_RULES, URL_LIST_EXCLUDED, TECH_ONLY_RULES, SITE_LEVEL_RULES, NEEDS_RENDERED_TEXT, LIST_MAX, LOW_TEXT_WORDS, ROBOTS_BUDGET_MS
} from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { fetchPageText } from "../lib/fetch-helper.js";
import { urlListHtml } from "../lib/views/url-list.js";
import { buildUrlListMd } from "../lib/compare-export.js";
import { FINDING_IDS, collectFindings } from "../lib/findings.js";
import { readRobots } from "../lib/technical.js";
import { AI_BOTS, keepsOutOfAnswers } from "../lib/geo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.example.com";
let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });
afterEach(() => vi.unstubAllGlobals());

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
/** A page with everything the rules want: one title, description, canonical, viewport, lang, og:image and H1. */
const goodHead = (p, { title = `Bike repairs and servicing for ${p} riders`, desc = `Book a bike repair for ${p} online. Fixed prices, same-day service and a free safety check with every visit.` } = {}) =>
  `<title>${title}</title><meta name="description" content="${desc}"><meta name="viewport" content="width=device-width">` +
  `<link rel="canonical" href="${SITE}${p}"><meta property="og:image" content="${SITE}/i.png">`;
const doc = (head, body, lang = "en") => `<!doctype html><html lang="${lang}"><head>${head}</head><body>${body}</body></html>`;
const goodPage = (p, opts) => doc(goodHead(p, opts), `<h1>Heading for ${p}</h1><h2>More</h2><p>${words(300)}</p>`);
/** A FetchResult (lib/page-fetch.js's shape), as fetchPageText gives it. */
const answer = (url, text, { status = 200, headers = {}, redirected = false, finalUrl = url, state } = {}) => ({
  ok: status >= 200 && status < 300, status, url: finalUrl, redirected, text, truncated: false, ms: 5,
  headers: { "content-type": "text/html; charset=utf-8", ...headers }, ...(state && { state })
});
const ROBOTS_OK = answer(`${SITE}/robots.txt`, "User-agent: *\nDisallow: /private/\n", { headers: { "content-type": "text/plain" } });
const parse = (html, url) => serverOnpage(html, url, Parser);
const measure = { titlePx: () => 0, descPx: () => 0 };
const AT = new Date(2027, 0, 10, 12);
/** deps for checkUrlList: pages by URL (a FetchResult, a function of the signal, or a promise). */
function deps(pages, extra = {}) {
  const requested = [];
  return {
    requested,
    fetchPage: async (url, signal) => {
      requested.push(url);
      const p = pages[url];
      const r = typeof p === "function" ? await p(signal) : await p;
      return r || answer(url, "", { status: 404 });
    },
    fetchRobots: async (origin) => { requested.push(`${origin}/robots.txt`); return extra.robots?.[origin] ?? ROBOTS_OK; },
    parse, measure, at: AT, pause: () => Promise.resolve(),
    ...extra
  };
}
const ids = (row) => row.findings.map((f) => f.id).sort();
const ctxFor = (robotsAnswer = ROBOTS_OK) => ({ origin: { robotsTxt: readRobots(robotsAnswer), skipRobots: false, spent: 0 }, parse, measure, at: AT });

describe("parseUrlList: the pasted list (tests 1 to 4)", () => {
  it("1. keeps http(s) addresses and /paths, resolves paths against the list's first address, and counts each skipped kind", () => {
    const r = parseUrlList([
      `${SITE}/a`, "/b", "  /c?x=1  ", "", "not a url", "example.com/d", "ftp://www.example.com/e", "//www.example.com/f",
      `${SITE}/${"x".repeat(2100)}`
    ].join("\n"));
    expect(r.urls).toEqual([`${SITE}/a`, `${SITE}/b`, `${SITE}/c?x=1`]);
    expect(r.host).toBe("www.example.com");
    // Empty lines are not counted; a line over 2,000 characters is "not a web address".
    expect(r.skipped).toMatchObject({ notUrl: 5, otherHost: 0, local: 0, duplicate: 0, overCap: 0, noBase: 0 });
  });

  it("1. a /path line over 2,000 characters is no web address either; a kept address loses its fragment", () => {
    const r = parseUrlList([`${SITE}/a`, `/${"p".repeat(2100)}`, `${SITE}/x#top`, `${SITE}/x`].join("\n"));
    expect(r.urls).toEqual([`${SITE}/a`, `${SITE}/x`]);
    expect(r.skipped).toMatchObject({ notUrl: 1, duplicate: 1 });
  });

  it("1. a local first address is no base for paths: they resolve against the tab", () => {
    const r = parseUrlList("http://localhost/a\n/b", { tabUrl: `${SITE}/here` });
    expect(r.urls).toEqual([`${SITE}/b`]);
    expect(r.skipped.local).toBe(1);
  });

  it("1. paths resolve against the tab when the list has no full address; without one they are counted apart", () => {
    expect(parseUrlList("/a\n/b", { tabUrl: `${SITE}/here` }).urls).toEqual([`${SITE}/a`, `${SITE}/b`]);
    const none = parseUrlList("/a\n/b", { tabUrl: "chrome://newtab/" });
    expect(none.urls).toEqual([]);
    expect(none.skipped.noBase).toBe(2);
    expect(listInputError("/a\n/b", none)?.title).toBe("Add one full address first.");
  });

  it("2. keeps one host: www and the bare domain, http and https are variants; another host or a subdomain is skipped and counted", () => {
    const r = parseUrlList([`${SITE}/a`, "http://example.com/b", "https://example.com/c", "https://shop.example.com/d", "https://other.example/e"].join("\n"));
    expect(r.urls).toEqual([`${SITE}/a`, "http://example.com/b", "https://example.com/c"]);
    expect(r.skipped.otherHost).toBe(2);
    expect(listNote(r)).toContain("2 addresses on other hosts were skipped. One host at a time: www.example.com.");
  });

  it("2. another port is another host: skipped and counted; a list on one port keeps it (review minor 5)", () => {
    const r = parseUrlList([`${SITE}/a`, "https://www.example.com:8000/p", "https://www.example.com:443/b", "http://example.com:80/c"].join("\n"));
    expect(r.urls).toEqual([`${SITE}/a`, `${SITE}/b`, "http://example.com/c"]);
    expect(r.skipped.otherHost).toBe(1);
    const ports = parseUrlList(["https://www.example.com:8000/p", "https://example.com:8000/q", "http://www.example.com:8000/r", `${SITE}/s`].join("\n"));
    expect(ports.urls).toEqual(["https://www.example.com:8000/p", "https://example.com:8000/q", "http://www.example.com:8000/r"]);
    expect([ports.host, ports.key, ports.skipped.otherHost]).toEqual(["www.example.com:8000", "example.com:8000", 1]);
    expect(listNote(ports)).toContain("1 address on another host was skipped. One host at a time: www.example.com:8000.");
  });

  it("2. a path that the URL parser reads as another host (a backslash is a slash) is skipped as such; one it can't read is no web address", () => {
    const r = parseUrlList([`${SITE}/a`, "/\\evil.example/x", "/\\[::"].join("\n"));
    expect(r.urls).toEqual([`${SITE}/a`]);
    expect(r.skipped).toMatchObject({ otherHost: 1, notUrl: 1 });
  });

  it("3. never keeps local, javascript:, data: or file: addresses, unless the tab itself is local", () => {
    const text = ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "http://localhost/a", "http://192.168.1.10/b", "http://intranet/c"].join("\n");
    const r = parseUrlList(text);
    expect(r.urls).toEqual([]);
    expect(r.skipped.notUrl).toBe(3);
    expect(r.skipped.local).toBe(3);
    expect(listNote(r)).toContain("3 addresses on your local network were skipped.");
    expect(parseUrlList("http://localhost/a\nhttp://localhost/b", { allowLocal: true }).urls).toEqual(["http://localhost/a", "http://localhost/b"]);
  });

  it("4. caps at 50 and removes duplicates by exact URL: the fragment is dropped, the query kept", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `${SITE}/p${i}`);
    const r = parseUrlList([...lines, `${SITE}/p1#top`, `${SITE}/p1`, `${SITE}/p1?x=1`].join("\n"));
    expect(r.urls).toHaveLength(LIST_MAX);
    expect(r.urls[0]).toBe(`${SITE}/p0`);
    expect(r.total).toBe(61);
    expect(r.skipped.duplicate).toBe(2);
    expect(r.skipped.overCap).toBe(11);
    expect(listNote(r)).toEqual(["Only the first 50 of 61 addresses will be checked.", "2 duplicates were skipped."]);
    expect(listNote(parseUrlList(`${SITE}/a`))).toEqual(["1 address will be checked."]);
  });

  it("reads at most 200,000 characters of a paste, and says when nothing is usable", () => {
    const r = parseUrlList(`${SITE}/a\n${"x".repeat(250_000)}\n${SITE}/b`);
    expect(r.urls).toEqual([`${SITE}/a`]);
    expect(listInputError("", parseUrlList(""))).toEqual({ title: "Add at least one web address." });
    expect(listInputError("hello", parseUrlList("hello"))).toEqual({ title: "None of these lines is a web address.", detail: "Use full addresses like https://example.com/page, or paths like /page." });
  });
});

describe("checkUrlList: politeness (tests 10 to 13)", () => {
  const urls = Array.from({ length: 10 }, (_, i) => `${SITE}/p${i}`);

  it("10. never has more than 3 requests in flight, robots.txt included, and asks robots.txt once per origin", async () => {
    let inFlight = 0;
    let most = 0;
    const slow = (url) => async () => {
      inFlight++; most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 2));
      inFlight--;
      return answer(url, goodPage(new URL(url).pathname));
    };
    const d = deps(Object.fromEntries(urls.map((u) => [u, slow(u)])), {
      fetchRobots: async (origin) => { inFlight++; most = Math.max(most, inFlight); await new Promise((r) => setTimeout(r, 2)); inFlight--; d.requested.push(`${origin}/robots.txt`); return ROBOTS_OK; }
    });
    const res = await checkUrlList(urls, d);
    expect(most).toBe(3);
    expect(res.rows.map((r) => r.state)).toEqual(urls.map(() => "ok"));
    expect(d.requested.filter((u) => u.endsWith("robots.txt"))).toEqual([`${SITE}/robots.txt`]);
    expect(res.stopped).toBeNull();
  });

  it("10. robots.txt counts towards the 3: four origins (http and https, www and the bare domain) still never have 4 requests in flight", async () => {
    let now = 0;
    let most = 0;
    const slow = async (v) => { now++; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 2)); now--; return v; };
    const four = [`${SITE}/a`, "http://www.example.com/b", "https://example.com/c", "http://example.com/d"];
    const d = deps({}, {
      fetchPage: (u) => slow(answer(u, goodPage(new URL(u).pathname))),
      fetchRobots: (o) => slow(answer(`${o}/robots.txt`, "User-agent: *\nDisallow:\n", { headers: { "content-type": "text/plain" } }))
    });
    const res = await checkUrlList(four, d);
    expect(most).toBe(3);
    expect(res.rows.map((r) => r.state)).toEqual(["ok", "ok", "ok", "ok"]);
  });

  it("10. the pause after each page is taken once per page done, so the popup can draw in between", async () => {
    let pauses = 0;
    const pages = Object.fromEntries(urls.slice(0, 5).map((u) => [u, answer(u, goodPage(new URL(u).pathname))]));
    await checkUrlList(urls.slice(0, 5), deps(pages, { pause: async () => { pauses++; } }));
    expect(pauses).toBe(5);
  });

  it("10. a fetch that throws is that page's failure: its row says so and the run goes on", async () => {
    const pages = { [urls[0]]: () => { throw new TypeError("Failed to fetch"); }, [urls[1]]: answer(urls[1], goodPage("/p1")) };
    const res = await checkUrlList(urls.slice(0, 2), deps(pages));
    expect(res.rows.map((r) => r.state)).toEqual(["failed", "ok"]);
    expect(res.stopped).toBeNull();
  });

  it("10. Stop while robots.txt loads: no other origin's robots.txt is asked for", async () => {
    const ctrl = new AbortController();
    const asked = [];
    const res = await checkUrlList([`${SITE}/a`, "http://www.example.com/b"], deps({}, {
      signal: ctrl.signal, inFlight: 1,
      fetchRobots: async (o) => { asked.push(o); ctrl.abort(); return ROBOTS_OK; }
    }));
    expect(asked).toEqual([SITE]);
    expect(res.stopped).toEqual({ reason: "user" });
    expect(res.rows.every((r) => r.state === "not-checked")).toBe(true);
  });

  it("11. stops at once on 429 and on 503, aborts the requests in flight and returns the Retry-After seconds", async () => {
    for (const [status, reason] of [[429, "rate-limit"], [503, "busy"]]) {
      const aborted = [];
      const hang = (url) => (signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => { aborted.push(url); resolve({ ok: false, status: 0, url, error: "Stopped", state: "aborted" }); });
      });
      // Every other page waits until it is aborted, so the stop is what ends the run.
      const pages = Object.fromEntries(urls.map((u) => [u, hang(u)]));
      pages[urls[0]] = answer(urls[0], goodPage("/p0"));
      pages[urls[2]] = answer(urls[2], "", { status, headers: { "retry-after": "120" } });
      const d = deps(pages);
      const res = await checkUrlList(urls, d);
      expect(res.stopped).toEqual({ reason, status, retryAfter: 120 });
      expect(aborted).toContain(urls[1]);
      expect(res.rows[1].state).toBe("not-checked");
      expect(res.rows[2].state).toBe(reason);
      // Nothing after the stop was asked for.
      expect(d.requested).not.toContain(urls[9]);
      expect(res.rows.slice(5).every((r) => r.state === "not-checked")).toBe(true);
    }
  });

  it("11. a Retry-After that is a date, or over an hour, is not passed on", async () => {
    const one = [urls[0]];
    for (const value of ["Wed, 21 Oct 2026 07:28:00 GMT", "7200", "-5", "1.5"]) {
      const res = await checkUrlList(one, deps({ [urls[0]]: answer(urls[0], "", { status: 429, headers: { "retry-after": value } }) }));
      expect(res.stopped).toEqual({ reason: "rate-limit", status: 429 });
    }
  });

  it("12. stops after 3 refusals, timeouts or bot checks in a row; an ordinary answer in between resets the count", async () => {
    const wall = doc("<title>Just a moment...</title>", "<script>window._cf_chl_opt={}</script>");
    const refusals = {
      [urls[0]]: answer(urls[0], "", { status: 403 }),
      [urls[1]]: { ok: false, status: 0, url: urls[1], error: "Timed out", state: "timeout" },
      [urls[2]]: answer(urls[2], goodPage("/p2")),
      [urls[3]]: answer(urls[3], wall, { status: 200 }),
      [urls[4]]: answer(urls[4], "", { status: 401 }),
      [urls[5]]: answer(urls[5], "", { status: 999 })
    };
    // One at a time, so "in a row" is the list's order.
    const res = await checkUrlList(urls, deps(refusals, { inFlight: 1 }));
    expect(res.rows.slice(0, 6).map((r) => r.state)).toEqual(["refused", "timeout", "ok", "bot-check", "refused", "refused"]);
    // A bot check, a 401 and a 999: no one status to name.
    expect(res.stopped).toEqual({ reason: "refused" });
    expect(res.rows.slice(6).every((r) => r.state === "not-checked")).toBe(true);
  });

  it("12. three timeouts in a row stop the run too; three of the same refusal name its status", async () => {
    const timeouts = Object.fromEntries(urls.map((u) => [u, { ok: false, status: 0, url: u, error: "Timed out", state: "timeout" }]));
    const res = await checkUrlList(urls.slice(0, 5), deps(timeouts, { inFlight: 1 }));
    expect(res.stopped).toEqual({ reason: "refused" });
    expect(res.rows.slice(3).every((r) => r.state === "not-checked")).toBe(true);
    const forbidden = Object.fromEntries(urls.map((u) => [u, answer(u, "", { status: 403 })]));
    expect((await checkUrlList(urls.slice(0, 5), deps(forbidden, { inFlight: 1 }))).stopped).toEqual({ reason: "refused", status: 403 });
    // Two timeouts, then a 403: the notice doesn't blame HTTP 403 for all three.
    const mixed = { ...timeouts, [urls[2]]: answer(urls[2], "", { status: 403 }) };
    const res3 = await checkUrlList(urls.slice(0, 5), deps(mixed, { inFlight: 1 }));
    expect(res3.stopped).toEqual({ reason: "refused" });
    expect(stopNotice(res3, "www.example.com")).toMatch(/^Stopped: www\.example\.com didn't let Needle in 3 times in a row/);
  });

  it("13. stops on abort: the rows done stay, the rows not reached are not-checked", async () => {
    const ctrl = new AbortController();
    const pages = Object.fromEntries(urls.map((u, i) => [u, async () => {
      if (i === 3) ctrl.abort();
      return answer(u, goodPage(`/p${i}`));
    }]));
    const res = await checkUrlList(urls, deps(pages, { signal: ctrl.signal, inFlight: 1 }));
    expect(res.stopped).toEqual({ reason: "user" });
    expect(res.rows.slice(0, 3).map((r) => r.state)).toEqual(["ok", "ok", "ok"]);
    expect(res.rows.slice(3).every((r) => r.state === "not-checked")).toBe(true);
    expect(stopNotice(res, "www.example.com")).toBe("Stopped. 3 of 10 pages were checked.");
  });

  it("reports progress after each page", async () => {
    const seen = [];
    await checkUrlList(urls.slice(0, 4), deps(Object.fromEntries(urls.map((u) => [u, answer(u, goodPage("/x"))])), { onProgress: (done, total) => seen.push(`${done}/${total}`) }));
    expect(seen).toEqual(["1/4", "2/4", "3/4", "4/4"]);
  });

  it("the stop sentences name the host, the status and the pages checked", () => {
    const rows = (n, total) => Array.from({ length: total }, (_, i) => ({ state: i < n ? "ok" : "not-checked" }));
    expect(stopNotice({ rows: rows(12, 25), stopped: { reason: "rate-limit", status: 429, retryAfter: 60 } }, "example.com"))
      .toBe("Stopped: example.com asked Needle to slow down (HTTP 429). 12 of 25 pages were checked. Try again later. The site asks to wait 60 seconds.");
    expect(stopNotice({ rows: rows(12, 25), stopped: { reason: "busy", status: 503 } }, "example.com"))
      .toBe("Stopped: example.com answered 503 (busy or down). 12 of 25 pages were checked. Try again later.");
    expect(stopNotice({ rows: rows(4, 25), stopped: { reason: "refused", status: 403 } }, "example.com"))
      .toBe("Stopped: example.com refused 3 requests in a row (HTTP 403). The site may block automated requests. 4 of 25 pages were checked.");
    expect(stopNotice({ rows: rows(4, 25), stopped: { reason: "refused" } }, "example.com"))
      .toBe("Stopped: example.com didn't let Needle in 3 times in a row (no answer in time, or a bot check). The site may block automated requests. 4 of 25 pages were checked.");
    expect(stopNotice({ rows: rows(25, 25), stopped: null }, "example.com")).toBe("");
  });
});

describe("rowFor: one page becomes a row (tests 15 to 17)", () => {
  it("15. a redirect runs only TECH_ONLY_RULES and keeps the final URL; another site, not-HTML and bot-check rows have no rules", () => {
    const url = `${SITE}/old`;
    const redir = rowFor(url, answer(url, doc("", "<p>x</p>"), { redirected: true, finalUrl: `${SITE}/new/` }), ctxFor());
    expect(redir.state).toBe("redirect");
    expect(redir.finalUrl).toBe(`${SITE}/new/`);
    expect(ids(redir)).toEqual(["redirect"]);
    expect(redir.findings.every((f) => TECH_ONLY_RULES.has(f.id))).toBe(true);
    expect(redir.indexability.verdict).toBe("Redirected");

    const other = rowFor(url, { ok: true, status: 200, url: "https://elsewhere.example/x", redirected: true, headers: {}, text: "", state: "other-site" }, ctxFor());
    expect([other.state, other.finalUrl, other.findings]).toEqual(["other-site", "https://elsewhere.example/x", []]);
    const pdf = rowFor(url, answer(url, "%PDF-1.4", { headers: { "content-type": "application/pdf" } }), ctxFor());
    expect([pdf.state, pdf.findings]).toEqual(["not-html", []]);
    const wall = rowFor(url, answer(url, doc("<title>Just a moment...</title>", "")), ctxFor());
    expect([wall.state, wall.findings]).toEqual(["bot-check", []]);
    const local = rowFor(url, { ok: false, status: 302, url: "http://127.0.0.1/admin", redirected: true, headers: {}, text: "", state: "local-redirect" }, ctxFor());
    expect([local.state, local.findings]).toEqual(["local-redirect", []]);
  });

  it("15. a UTF-8 page saved with a byte order mark keeps its head: no desc-body or canonical-body when the header or meta says iso-8859-1", async () => {
    const url = `${SITE}/bom`;
    const html = doc(`<meta charset="iso-8859-1">${goodHead("/bom")}`, `<h1>Heading for /bom</h1><h2>More</h2><p>${words(300)}</p>`);
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(html)]);
    for (const type of ["text/html; charset=iso-8859-1", "text/html"]) {
      vi.stubGlobal("fetch", async () => {
        const r = new Response(bytes, { status: 200, headers: { "content-type": type } });
        Object.defineProperty(r, "url", { value: url });
        return r;
      });
      const row = rowFor(url, await fetchPageText(url), ctxFor());
      expect([row.state, ids(row)], type).toEqual(["ok", []]);
    }
  });

  it("15. an error page runs only TECH_ONLY_RULES", () => {
    const url = `${SITE}/gone`;
    const row = rowFor(url, answer(url, doc("<title>Not found</title>", `<h1>Oops</h1>`), { status: 404 }), ctxFor());
    expect(row.state).toBe("error");
    expect(ids(row)).toEqual(["http-error"]);
    expect(row.indexability.level).toBe("bad");
  });

  it("16. drops every ID outside URL_LIST_RULES, even when the rule fires (injected geo, images, links, thin)", () => {
    const url = `${SITE}/thin`;
    const html = doc(goodHead("/thin"), `<h1>Short</h1><p>${words(60)}</p><a href="">empty</a><img src="/a.jpg">`);
    const geo = { eeat: [{ ok: false }, { ok: false }, { ok: false }], aiAccess: { bots: [], cloudflareManaged: false } };
    const parseWithMore = (h, u) => ({ ...parse(h, u), images: [{ src: `${SITE}/a.jpg`, alt: "", altMissing: true, brokenLoad: true, domIndex: 0, width: 400, height: 300, naturalWidth: 400 }],
      links: { details: [{ index: 0, href: "", broken: true, text: "empty" }] }, mainContentWordCount: 60 });
    const row = rowFor(url, answer(url, html), { ...ctxFor(), parse: parseWithMore, geo });
    for (const id of ["img-alt", "img-broken", "link-empty", "thin", "eeat"]) expect(ids(row)).not.toContain(id);
    expect(row.findings.every((f) => URL_LIST_RULES.has(f.id))).toBe(true);
    // The same page through collectFindings directly does fire them: the allow-list is what drops them.
    const all = collectFindings({ onpage: parseWithMore(html, url), geo, tech: { status: 200, finalUrl: url, headers: {} }, now: AT }).map((f) => f.id);
    expect(all).toEqual(expect.arrayContaining(["img-alt", "img-broken", "link-empty", "thin", "eeat"]));
  });

  it("17. a page with little text in its server HTML doesn't judge title, description, headings, canonical or og:image", () => {
    const url = `${SITE}/app`;
    const shell = doc('<meta name="viewport" content="width=device-width">', '<div id="root"></div><script src="/app.js"></script>');
    const row = rowFor(url, answer(url, shell), ctxFor());
    expect(row.lowText).toBe(true);
    expect(row.words).toBeLessThan(LOW_TEXT_WORDS);
    for (const id of ["h1-missing", "title-missing", "desc-missing", "canonical-missing", "og-image"]) expect(ids(row)).not.toContain(id);
    expect([...NEEDS_RENDERED_TEXT].sort()).toEqual(["canonical-missing", "desc-long", "desc-missing", "desc-short", "h1-missing", "h1-multiple",
      "heading-skips", "og-image", "title-long", "title-missing", "title-short"]);
    // With enough text the same page is judged.
    const full = rowFor(url, answer(url, doc('<meta name="viewport" content="width=device-width">', `<p>${words(300)}</p>`)), ctxFor());
    expect(ids(full)).toEqual(expect.arrayContaining(["h1-missing", "title-missing", "desc-missing", "canonical-missing", "og-image"]));
  });

  it("keeps page texts short: titles, H1s, canonicals and findings are clipped, structured data types capped", () => {
    const url = `${SITE}/long`;
    const types = Array.from({ length: 30 }, (_, i) => `{"@context":"https://schema.org","@type":"Type${i}${"x".repeat(150)}"}`);
    const html = doc(`${goodHead("/long", { title: "T".repeat(5000) })}${types.map((t) => `<script type="application/ld+json">${t}</script>`).join("")}`,
      `<h1>${"H".repeat(5000)}</h1><h1>two</h1><h1>three</h1><h1>four</h1><p>${words(300)}</p>`);
    const row = rowFor(url, answer(url, html), ctxFor());
    expect([...row.title].length).toBeLessThanOrEqual(300);
    expect(row.titleChars).toBe(5000);
    expect(row.h1s).toHaveLength(3);
    expect(row.h1Count).toBe(4);
    expect(row.h1s.every((h) => [...h].length <= 200)).toBe(true);
    expect(row.schemaTypes).toHaveLength(20);
    expect(row.schemaTypes.every((t) => [...t].length <= 100)).toBe(true);
    expect(row.findings.every((f) => [...f.title].length <= 300 && [...f.fix].length <= 300)).toBe(true);
  });

  it("counts the AI answer bots robots.txt allows for the page, as keepsOutOfAnswers selects them", () => {
    const url = `${SITE}/a`;
    const robots = answer(`${SITE}/robots.txt`, "User-agent: PerplexityBot\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
    const row = rowFor(url, answer(url, goodPage("/a")), ctxFor(robots));
    const answerBots = AI_BOTS.filter(keepsOutOfAnswers).length;
    expect(row.ai).toMatchObject({ allowed: answerBots - 1, total: answerBots, blocked: ["PerplexityBot"], unchecked: false });
    expect(ids(row)).toContain("ai-blocked");
  });

  it("15. an RSS feed, an XML sitemap or an SVG is no page: Not HTML, no rules (as On-page's isHtmlDocument)", () => {
    const url = `${SITE}/feed/`;
    for (const type of ["application/rss+xml; charset=UTF-8", "application/xml", "text/xml", "image/svg+xml", "application/atom+xml"]) {
      const row = rowFor(url, answer(url, `<?xml version="1.0"?><rss><channel><title>Feed</title></channel></rss>`, { headers: { "content-type": type } }), ctxFor());
      expect([row.state, row.findings], type).toEqual(["not-html", []]);
    }
    // XHTML and a page without a Content-Type are read.
    for (const type of ["application/xhtml+xml", ""]) expect(rowFor(url, answer(url, goodPage("/feed/"), { headers: { "content-type": type } }), ctxFor()).state, type).toBe("ok");
  });

  it("15. a 404 or 500 that looks like a bot check is an error page, not a bot check", () => {
    const url = `${SITE}/x`;
    const wall = doc("<title>Just a moment...</title>", "<script>window._cf_chl_opt={}</script>");
    expect(rowFor(url, answer(url, wall, { status: 404 }), ctxFor()).state).toBe("error");
    expect(rowFor(url, answer(url, wall, { status: 500 }), ctxFor()).state).toBe("error");
  });

  it("16. counts only the H1s that aren't hidden, as the H1 cell and the export show them", () => {
    const url = `${SITE}/h`;
    const row = rowFor(url, answer(url, doc(goodHead("/h"), `<div hidden><h1>Hidden</h1></div><h1>Shown</h1><p>${words(300)}</p>`)), ctxFor());
    expect([row.h1Count, row.h1s]).toEqual([1, ["Shown"]]);
  });

  it("16. matches robots.txt on the path with its query, as On-page does", () => {
    const url = `${SITE}/shop?sort=price`;
    const robots = answer(`${SITE}/robots.txt`, "User-agent: *\nDisallow: /*?sort=\n", { headers: { "content-type": "text/plain" } });
    expect(ids(rowFor(url, answer(url, goodPage("/shop?sort=price")), ctxFor(robots)))).toContain("robots-blocked");
    expect(ids(rowFor(`${SITE}/shop`, answer(`${SITE}/shop`, goodPage("/shop")), ctxFor(robots)))).not.toContain("robots-blocked");
  });

  it("16. judges the title and description by their pixel width when it is measured", () => {
    const url = `${SITE}/px`;
    // 40 characters: fine by characters, too wide at 700 px.
    const html = goodPage("/px", { title: "A title of exactly forty characters, ok." });
    expect(ids(rowFor(url, answer(url, html), ctxFor()))).not.toContain("title-long");
    expect(ids(rowFor(url, answer(url, html), { ...ctxFor(), measure: { titlePx: () => 700, descPx: () => 0 } }))).toContain("title-long");
    expect(ids(rowFor(url, answer(url, html), { ...ctxFor(), measure: { titlePx: () => 0, descPx: () => 1200 } }))).toContain("desc-long");
  });

  it("17. fewer than 50 words is little text: 49 words is, 50 isn't", () => {
    const url = `${SITE}/w`;
    const at = (n) => rowFor(url, answer(url, doc(goodHead("/w"), `<h1>${words(1)}</h1><p>${words(n - 1)}</p>`)), ctxFor());
    expect([at(49).words, at(49).lowText]).toEqual([49, true]);
    expect([at(50).words, at(50).lowText]).toEqual([50, false]);
  });

  it("keeps every page text short: description, canonical, final URL and X-Robots-Tag are clipped too", () => {
    const url = `${SITE}/long`;
    const longUrl = `${SITE}/${"c".repeat(5000)}`;
    const html = doc(`<title>A title that is long enough here</title><meta name="description" content="${"D".repeat(5000)}"><link rel="canonical" href="${longUrl}">`, `<h1>x</h1><p>${words(300)}</p>`);
    const row = rowFor(url, answer(url, html, { headers: { "x-robots-tag": "x".repeat(5000) } }), ctxFor());
    expect([...row.description].length).toBeLessThanOrEqual(500);
    expect(row.descChars).toBe(5000);
    expect([...row.canonical].length).toBeLessThanOrEqual(2000);
    expect([...row.xRobotsTag].length).toBeLessThanOrEqual(500);
    const moved = rowFor(url, answer(url, goodPage("/long"), { redirected: true, finalUrl: longUrl }), ctxFor());
    expect([...moved.finalUrl].length).toBeLessThanOrEqual(2000);
  });
});

describe("crossPageIssues (test 18)", () => {
  const row = (p, over = {}) => ({ url: `${SITE}${p}`, finalUrl: `${SITE}${p}`, status: 200, state: "ok", lowText: false,
    indexability: { level: "good" }, canonical: `${SITE}${p}`, title: "Same Title", description: "Same description here", findings: [], ...over });

  it("18. groups duplicates after NFC, whitespace and case; counts only 200, HTML, not-bad, self-canonical pages", () => {
    const rows = [
      row("/a"), row("/b", { title: "  same   title " }), row("/c", { title: "SAME TITLE" }),
      row("/d", { canonical: `${SITE}/a` }), // canonicalised to another page
      row("/e", { indexability: { level: "bad" } }), // noindex or blocked
      row("/f", { status: 404, state: "error" }),
      row("/g", { lowText: true }), // a shell built with JavaScript
      row("/h", { canonical: "" }), // no canonical: still counted
      row("/i", { title: "Café", description: "" }), row("/j", { title: "Café", description: "" }), // NFC
      row("/k", { title: "İstanbul tours" }), row("/l", { title: "i̇stanbul tours" }), // İ lower-cases to i + U+0307
      row("/m", { title: "Istanbul tours", description: "Other" })
    ];
    const c = crossPageIssues(rows);
    expect(c.dupTitles.map((g) => [g.text, g.urls.map((u) => new URL(u).pathname)])).toEqual([
      ["Same Title", ["/a", "/b", "/c", "/h"]], ["Café", ["/i", "/j"]], ["İstanbul tours", ["/k", "/l"]]
    ]);
    // An empty description is no duplicate: desc-missing covers it.
    expect(c.dupDescs.map((g) => g.urls.length)).toEqual([6]);
    expect(c.lowText).toEqual([`${SITE}/g`]);
    expect(c.notLoaded).toEqual([]);
  });

  it("lists pages that didn't load, with their state, in the view and the Markdown as information", () => {
    const rows = [row("/a"), row("/b", { status: 0, state: "timeout" }), row("/c", { state: "not-checked", status: 0 })];
    const c = crossPageIssues(rows);
    expect(c.notLoaded).toEqual([{ url: `${SITE}/b`, state: "timeout" }]);
    const result = { rows, siteFindings: [], stopped: null, checkedAt: AT.getTime() };
    const html = urlListHtml(result, { host: "www.example.com" });
    expect(html).toMatch(/<span class="tag info">Information<\/span> Didn't load <span class="muted">· 1 page<\/span>/);
    expect(buildUrlListMd(result)).toContain("- **Didn't load** (not checked): /b");
  });

  it("clips the shared text to 120 characters", () => {
    const t = "Z".repeat(500);
    const c = crossPageIssues([row("/a", { title: t }), row("/b", { title: t })]);
    expect([...c.dupTitles[0].text].length).toBeLessThanOrEqual(120);
  });
});

describe("site-level findings (test 19)", () => {
  it("19. appear once per origin, from the origin's own robots.txt, and never in a row, also when the first row is an error", async () => {
    const urls = [`${SITE}/gone`, `${SITE}/a`, `${SITE}/b`, "https://example.com/c"];
    const cloudflare = answer(`${SITE}/robots.txt`, "# BEGIN Cloudflare Managed content\nUser-agent: GPTBot\nDisallow: /\n# END Cloudflare Managed Content\nSitemap: http://localhost:8080/sitemap.xml\n", { headers: { "content-type": "text/plain" } });
    const res = await checkUrlList(urls, deps({
      [urls[0]]: answer(urls[0], "", { status: 404 }),
      [urls[1]]: answer(urls[1], goodPage("/a")),
      [urls[2]]: answer(urls[2], goodPage("/b")),
      [urls[3]]: { ok: false, status: 0, url: urls[3], error: "Could not connect", state: "failed" }
    }, { robots: { [SITE]: cloudflare, "https://example.com": answer("https://example.com/robots.txt", "", { status: 503 }) } }));
    for (const r of res.rows) for (const f of r.findings) expect(SITE_LEVEL_RULES.has(f.id), `${r.url} ${f.id}`).toBe(false);
    const site = res.siteFindings.map((f) => `${f.origin} ${f.id}`).sort();
    expect(site).toEqual(["https://example.com robots-unreachable", `${SITE} ai-cloudflare`, `${SITE} local-refs`]);
    // The local Sitemap line is the site's, so no row repeats it.
    expect(res.rows.flatMap((r) => r.findings).some((f) => f.id === "local-refs")).toBe(false);
    // The same when the origin's first row is a bot wall.
    const wall = doc("<title>Just a moment...</title>", "<script>window._cf_chl_opt={}</script>");
    const res2 = await checkUrlList([`${SITE}/wall`, `${SITE}/a`], deps({ [`${SITE}/wall`]: answer(`${SITE}/wall`, wall), [`${SITE}/a`]: answer(`${SITE}/a`, goodPage("/a")) },
      { robots: { [SITE]: cloudflare } }));
    expect(res2.rows[0].state).toBe("bot-check");
    expect(res2.siteFindings.map((f) => f.id).sort()).toEqual(["ai-cloudflare", "local-refs"]);
  });

  it("19. an error or a redirect on a site whose robots.txt answered 503 doesn't repeat robots-unreachable in its row", async () => {
    const gone = `${SITE}/gone`;
    const moved = `${SITE}/moved`;
    const res = await checkUrlList([gone, moved], deps({
      [gone]: answer(gone, "", { status: 404 }),
      [moved]: answer(moved, goodPage("/new"), { redirected: true, finalUrl: `${SITE}/new` })
    }, { robots: { [SITE]: answer(`${SITE}/robots.txt`, "", { status: 503 }) } }));
    expect(res.rows.map((r) => [r.state, ids(r)])).toEqual([["error", ["http-error"]], ["redirect", ["redirect"]]]);
    expect(res.siteFindings.map((f) => f.id)).toEqual(["robots-unreachable"]);
  });

  it("19. a Sitemap line no URL parser reads never stops the run: the rows and the site findings stay", async () => {
    const urls = [`${SITE}/a`, `${SITE}/b`];
    const robots = answer(`${SITE}/robots.txt`, ["User-agent: *", "Disallow:", "Sitemap: http://", "Sitemap: https://%DOMAIN%/sitemap.xml",
      "Sitemap: https://www.example.com:99999/sitemap.xml", "Sitemap: http://[bad", "Sitemap: https://", "Sitemap: http://localhost:8080/sitemap.xml"].join("\n"),
    { headers: { "content-type": "text/plain" } });
    const res = await checkUrlList(urls, deps({ [urls[0]]: answer(urls[0], goodPage("/a")), [urls[1]]: answer(urls[1], goodPage("/b")) }, { robots: { [SITE]: robots } }));
    expect(res.rows.map((r) => r.state)).toEqual(["ok", "ok"]);
    // The readable local line still counts.
    expect(res.siteFindings.map((f) => f.id)).toEqual(["local-refs"]);
  });

  it("19. the site findings come worst first: a local Sitemap line (high) before robots.txt too complex to check (low)", async () => {
    const urls = [`${SITE}/a`, `${SITE}/b`, `${SITE}/c`];
    const robots = answer(`${SITE}/robots.txt`, "User-agent: *\nDisallow: /private/\nSitemap: http://localhost:8080/sitemap.xml\n", { headers: { "content-type": "text/plain" } });
    // A clock where each match takes the whole budget: the pages after the first aren't matched, so the site gets robots-too-complex.
    let t = 0;
    const res = await checkUrlList(urls, deps(Object.fromEntries(urls.map((u) => [u, answer(u, goodPage(new URL(u).pathname))])),
      { robots: { [SITE]: robots }, clock: () => (t += ROBOTS_BUDGET_MS) }));
    expect(res.siteFindings.map((f) => [f.id, f.severity])).toEqual([["local-refs", "high"], ["robots-too-complex", "low"]]);
  });

  it("19. a local tab's own local Sitemap line isn't flagged", async () => {
    const local = "http://localhost:8080";
    const robots = answer(`${local}/robots.txt`, "User-agent: *\nDisallow:\nSitemap: http://localhost:8080/sitemap.xml\n", { headers: { "content-type": "text/plain" } });
    const res = await checkUrlList([`${local}/a`], deps({ [`${local}/a`]: answer(`${local}/a`, goodPage("/a")) }, { robots: { [local]: robots } }));
    expect(res.siteFindings).toEqual([]);
  });
});

describe("the rule list stays honest (test 20)", () => {
  it("20. every finding ID in lib/findings.js is in exactly one of URL_LIST_RULES and URL_LIST_EXCLUDED, each exclusion with its reason", () => {
    const excluded = Object.keys(URL_LIST_EXCLUDED);
    const both = FINDING_IDS.filter((id) => URL_LIST_RULES.has(id) && excluded.includes(id));
    const neither = FINDING_IDS.filter((id) => !URL_LIST_RULES.has(id) && !excluded.includes(id));
    expect(both, "in both lists").toEqual([]);
    // A later step that adds a finding ID fails here: put it in URL_LIST_RULES (lib/url-list.js) if it needs
    // only the server HTML, its headers and robots.txt; else in URL_LIST_EXCLUDED with the reason.
    expect(neither, "a finding ID lib/url-list.js doesn't place: add it to URL_LIST_RULES or URL_LIST_EXCLUDED").toEqual([]);
    for (const id of [...URL_LIST_RULES, ...excluded]) expect(FINDING_IDS, id).toContain(id);
    for (const [id, why] of Object.entries(URL_LIST_EXCLUDED)) expect(why, id).toMatch(/^[A-Z].{10,}\.$/);
    for (const id of ["img-lead", "staging-refs", "h1-hidden", "thin", "eeat", "schema-suggest", "not-verified", "sitemap"]) expect(excluded).toContain(id);
    for (const id of ["robots-blocked-bing", "noindex-bing", "copilot-grounding", "copilot-legacy", "local-refs"]) expect(URL_LIST_RULES.has(id), id).toBe(true);
    // Step 8's meta refresh needs only the server HTML and its Refresh header (tests/url-list-parity-1.1.0.test.js).
    for (const id of ["meta-refresh", "meta-refresh-reload"]) expect(URL_LIST_RULES.has(id), id).toBe(true);
    for (const set of [TECH_ONLY_RULES, SITE_LEVEL_RULES, NEEDS_RENDERED_TEXT]) for (const id of set) expect(URL_LIST_RULES.has(id), id).toBe(true);
  });

  it("20. the IDs read from the source of lib/findings.js are the registry's, so the registry is the whole list", () => {
    const src = readFileSync(path.join(ROOT, "lib/findings.js"), "utf8");
    const written = new Set([...src.matchAll(/(?:id: |group\()"([a-z0-9-]+)"/g)].map((m) => m[1]));
    for (const id of written) expect(FINDING_IDS, id).toContain(id);
  });
});

describe("the verdict and the summary across pages", () => {
  const results = async (pages) => checkUrlList(Object.keys(pages), deps(pages));

  it("says what these checks found, never that the pages are fine", async () => {
    const good = await results({ [`${SITE}/a`]: answer(`${SITE}/a`, goodPage("/a")), [`${SITE}/b`]: answer(`${SITE}/b`, goodPage("/b", { title: "Another good title for page b readers" })) });
    expect(listVerdict(good)).toEqual({ kind: "good", text: "No problems found by these checks on these 2 pages" });
    const bad = await results({ [`${SITE}/a`]: answer(`${SITE}/a`, goodPage("/a")), [`${SITE}/b`]: answer(`${SITE}/b`, "", { status: 404 }) });
    expect(listVerdict(bad)).toEqual({ kind: "bad", text: "1 of 2 pages has a critical or high problem" });
    const small = await results({ [`${SITE}/a`]: answer(`${SITE}/a`, goodPage("/a")), [`${SITE}/b`]: answer(`${SITE}/b`, goodPage("/b", { title: "Short" })) });
    expect(listVerdict(small)).toEqual({ kind: "warn", text: "No critical or high problems; 1 of 2 pages has smaller ones" });
  });

  it("an SPA shell on every page: no false ✗, an explicit verdict that the check can't judge them, and no duplicate groups (M4)", async () => {
    const shell = doc('<title>App</title><meta name="description" content="The app"><meta name="viewport" content="width=device-width">', '<div id="root"></div><script src="/app.js"></script>');
    const pages = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`${SITE}/p${i}`, answer(`${SITE}/p${i}`, shell)]));
    const res = await results(pages);
    expect(listVerdict(res)).toEqual({ kind: "warn", text: "Most of these pages have little text in the server HTML, so this check can't judge them",
      note: "They are probably built with JavaScript, which Google runs later. Open a page for its full audit." });
    const cross = crossPageIssues(res.rows);
    expect([cross.dupTitles, cross.dupDescs]).toEqual([[], []]);
    expect(cross.lowText).toHaveLength(6);
    // A real problem the server HTML shows is still a ✗: a noindex shell.
    const noindex = shell.replace("<title>", '<meta name="robots" content="noindex"><title>');
    const res2 = await results(Object.fromEntries(Object.keys(pages).map((u) => [u, answer(u, noindex)])));
    expect(listVerdict(res2).kind).toBe("bad");
  });

  it("nothing answered: says so", async () => {
    const res = await results({ [`${SITE}/a`]: { ok: false, status: 0, url: `${SITE}/a`, error: "Failed to fetch", state: "failed" } });
    expect(listVerdict(res)).toEqual({ kind: "bad", text: "None of the pages answered", note: "Check your connection, or open one of them to see what happens." });
  });

  it("the summary sorts by severity, then pages, then label, adds the duplicate groups, and keeps site findings apart", async () => {
    const pages = {
      [`${SITE}/a`]: answer(`${SITE}/a`, goodPage("/a").replace("<h1>Heading for /a</h1>", "")),
      [`${SITE}/b`]: answer(`${SITE}/b`, goodPage("/b").replace("<h1>Heading for /b</h1>", "")),
      [`${SITE}/c`]: answer(`${SITE}/c`, goodPage("/c", { title: "Bike repairs and servicing for /a riders" }))
    };
    const res = await results(pages);
    const sum = listSummary(res);
    expect(sum.lines.map((l) => [l.id, l.severity, l.count])).toEqual([["h1-missing", "high", 2], ["dup-title", "medium", 1]]);
    expect(sum.lines[0].label).toBe("No H1 heading");
    expect(sum.lines[1]).toMatchObject({ label: "Same title on several pages", groups: [{ text: "Bike repairs and servicing for /a riders" }] });
  });
});
