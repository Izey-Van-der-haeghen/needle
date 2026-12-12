// @vitest-environment jsdom
// The 1.1.0 real-browser round, part 2, F1 (notes/design-1.1.0/browser-round/p2.md): which refresh wins.
// Chrome schedules every valid refresh in order, the Refresh header when the document is created and then
// each <meta http-equiv="refresh"> as the parser reaches it, and keeps a refresh already scheduled only when
// it is strictly sooner (Chromium, third_party/blink/renderer/core/loader/http_refresh_scheduler.cc,
// HttpRefreshScheduler::Schedule: "if (refresh_ && refresh_->delay < delay) return;"). So the soonest runs,
// and at the same delay the later one: a meta tag wins a tie with the header, and a later meta tag a tie with
// an earlier one. The round measured it in Chrome 158: "Refresh: 40" next to a meta refresh at 7 s went to
// the meta's target after 7 s. Needle followed the HTML standard's "first wins", so it judged the header.
// Each case runs through every reader: the Server answer card's rows, the findings and the verdict, the home
// check, the release check and the list of pages.
import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import * as technical from "../lib/technical.js";
import * as crawler from "../lib/crawler-view.js";
import * as sn from "../lib/site-name.js";
import * as R from "../lib/release.js";
import { collectFindings } from "../lib/findings.js";
import { computeIndexability } from "../lib/popup-compute.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { rowFor, rowCells } from "../lib/url-list.js";
import { readRobots } from "../lib/technical.js";

let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });

const SITE = "https://www.example.be";
const PAGE = `${SITE}/nl/fietsen/`;
const B = `${SITE}/b/`;
const C = `${SITE}/c/`;
const tag = (content) => `<meta http-equiv="refresh" content="${content}">`;
const html = (head = "", body = "") => `<!doctype html><html lang="nl"><head><title>Fietsen</title>${head}</head><body><h1>Fietsen</h1><p>Tekst.</p>${body}</body></html>`;
/** The server check of PAGE with this Refresh header and this HTML, with the server view the popup adds. */
const techOf = (header, head, body = "") => ({
  status: 200, finalUrl: PAGE, redirected: false, headers: header ? { refresh: header } : {},
  robotsTxt: { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true }, bingAllowed: { allowed: true } }, sitemap: { ok: true },
  raw: { robots: "", canonical: "", wordCount: 600, challenge: false, view: crawler.serverView(html(head, body), PAGE) }
});
const rowsOf = (tech) => Object.fromEntries(technical.refreshRows(tech).map((r) => [r.label, r]));
const onpage = { url: PAGE, title: "A clear title for this guide, about forty chars", description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: PAGE, robots: "", lang: "nl", viewport: "width=device-width, initial-scale=1", headings: [{ level: 1, text: "Fietsen" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "Fietsen", image: `${SITE}/a.jpg` } };
const refreshFinding = (tech) => {
  const list = collectFindings({ onpage, tech, now: new Date(2026, 11, 12, 12) });
  return [...list, ...(list.leftOut || [])].filter((f) => f.id.startsWith("meta-refresh"));
};

/** [name, Refresh header, meta tags in document order, the refresh Chrome runs]. */
const CASES = [
  ["header 40 s, meta 7 s: the meta, which comes sooner", "40; url=/b/", [tag("7; url=/c/")], { from: "meta", delay: 7, url: C }],
  ["header 5 s, meta 7 s: the header, which comes sooner", "5; url=/b/", [tag("7; url=/c/")], { from: "header", delay: 5, url: B }],
  ["header 7 s, meta 7 s: at the same delay, the meta, scheduled later", "7; url=/b/", [tag("7; url=/c/")], { from: "meta", delay: 7, url: C }],
  ["two metas, 10 s then 3 s: the second, which comes sooner", "", [tag("10; url=/b/"), tag("3; url=/c/")], { from: "meta", delay: 3, url: C }],
  ["two metas at the same delay: the later one", "", [tag("3; url=/b/"), tag("3; url=/c/")], { from: "meta", delay: 3, url: C }]
];

describe("F1: the refresh Needle judges is the one Chrome runs: the soonest, and at the same delay the later one", () => {
  it.each(CASES)("serverRefresh: %s", (_name, header, metas, want) => {
    expect(technical.serverRefresh(techOf(header, metas.join("")))).toMatchObject(want);
  });

  it("an invalid header or meta, or one to a javascript: address, schedules nothing and replaces nothing", () => {
    expect(technical.serverRefresh(techOf("1; url=javascript:void(0)", tag("9; url=/c/")))).toMatchObject({ from: "meta", delay: 9, url: C });
    expect(technical.serverRefresh(techOf("9; url=/b/", tag("soon; url=/c/") + tag("0; url=javascript:x")))).toMatchObject({ from: "header", delay: 9, url: B });
    expect(crawler.serverView(html(tag("5; url=/b/") + tag("x") + tag("0; url=javascript:x")), PAGE).refresh).toMatchObject({ delay: 5, url: B });
  });

  it("the Server answer card: the refresh Chrome runs gets the value, the other is muted with its reason", () => {
    const later = rowsOf(techOf("40; url=/b/", tag("7; url=/c/")));
    expect(later["Refresh header"]).toEqual({ label: "Refresh header", text: "ignored: Chrome follows the meta refresh, which comes sooner", muted: true });
    expect(later["Meta refresh"]).toEqual({ label: "Meta refresh", tag: ["redirects after 7 s", "warn"], text: "to", url: C });

    const sooner = rowsOf(techOf("5; url=/b/", tag("7; url=/c/")));
    expect(sooner["Refresh header"]).toEqual({ label: "Refresh header", tag: ["redirects after 5 s", "warn"], text: "to", url: B });
    expect(sooner["Meta refresh"]).toEqual({ label: "Meta refresh", text: "ignored: Chrome follows the Refresh header, which comes sooner", muted: true });

    const tie = rowsOf(techOf("7; url=/b/", tag("7; url=/c/")));
    expect(tie["Refresh header"]).toEqual({ label: "Refresh header", text: "ignored: at the same delay, Chrome follows the meta refresh", muted: true });
    expect(tie["Meta refresh"]).toEqual({ label: "Meta refresh", tag: ["redirects after 7 s", "warn"], text: "to", url: C });

    // The header row stays first: Chrome schedules the header before any meta tag.
    expect(technical.refreshRows(techOf("40; url=/b/", tag("7; url=/c/"))).map((r) => r.label)).toEqual(["Refresh header", "Meta refresh"]);
    for (const [, , metas] of CASES.slice(3)) expect(rowsOf(techOf("", metas.join("")))["Meta refresh"]).toEqual({ label: "Meta refresh", tag: ["redirects after 3 s", "warn"], text: "to", url: C });
  });

  it("a header next to a meta refresh only inside <noscript>: the noscript row is shown as always, with no claim of which wins", () => {
    const rows = rowsOf(techOf("30; url=/b/", "", `<noscript>${tag("0; url=/c/")}</noscript>`));
    expect(rows["Refresh header"]).toEqual({ label: "Refresh header", tag: ["redirects after 30 s", "warn"], text: "to", url: B });
    expect(rows["Meta refresh"]).toEqual({ label: "Meta refresh", tag: ["only without JavaScript", "info"], text: "redirects at once to", url: C,
      hint: "Browsers that run JavaScript ignore it; crawlers that don't may follow it." });
    expect(refreshFinding(techOf("30; url=/b/", "", `<noscript>${tag("0; url=/c/")}</noscript>`)).map((f) => f.title)).toEqual(["This page redirects after 30 seconds (Refresh header)"]);
  });

  it("the findings follow the refresh Chrome runs: its delay, its target and where it is", () => {
    const [later] = refreshFinding(techOf("40; url=/b/", tag("7; url=/c/")));
    expect(later).toMatchObject({ id: "meta-refresh", severity: "medium", title: "This page redirects after 7 seconds (meta refresh)" });
    expect(later.why).toContain(`It sends visitors to ${C} after 7 seconds.`);
    expect(refreshFinding(techOf("5; url=/b/", tag("7; url=/c/"))).map((f) => f.title)).toEqual(["This page redirects after 5 seconds (Refresh header)"]);
    expect(refreshFinding(techOf("7; url=/b/", tag("7; url=/c/"))).map((f) => f.title)).toEqual(["This page redirects after 7 seconds (meta refresh)"]);
    // A header that reloads at once next to a meta that redirects at once: the meta wins the tie, so the
    // redirect is judged, not the reload.
    expect(refreshFinding(techOf("0", tag("0; url=/c/"))).map((f) => f.id)).toEqual(["meta-refresh"]);
    // A meta reload every 300 s loses to a header redirect at 5 s: one finding, the header's.
    expect(refreshFinding(techOf("5; url=/b/", tag("300"))).map((f) => f.title)).toEqual(["This page redirects after 5 seconds (Refresh header)"]);
  });

  it("the verdict: a header at 40 s next to a meta at 0 s redirects at once (Redirected), and so does a header at 0 s next to a meta at 40 s", () => {
    const meta = computeIndexability(onpage, techOf("40; url=/b/", tag("0; url=/c/")));
    expect(meta.verdict).toBe("Redirected");
    expect(meta.issues[0].msg).toBe(`This page redirects at once to ${C} (meta refresh)`);
    expect(refreshFinding(techOf("40; url=/b/", tag("0; url=/c/")))).toMatchObject([{ id: "meta-refresh", severity: "high", title: "This page redirects at once (meta refresh)" }]);
    const header = computeIndexability(onpage, techOf("0; url=/b/", tag("40; url=/c/")));
    expect(header.verdict).toBe("Redirected");
    expect(header.issues[0].msg).toBe(`This page redirects at once to ${B} (Refresh header)`);
    // A delayed meta that loses to nothing: the page was sent, the crawler card compares it.
    expect(technical.serverSentThePage(techOf("40; url=/b/", tag("7; url=/c/")))).toBe(true);
    expect(technical.serverSentThePage(techOf("40; url=/b/", tag("0; url=/c/")))).toBe(false);
  });
});

describe("F1 through the home check (Check the home page)", () => {
  const HOME = `${SITE}/`;
  const home = (header, metas) => sn.parseHomeSignals(html(metas.join("")), HOME, { headers: header ? { refresh: header } : {} }).refresh;

  it.each(CASES)("%s", (_name, header, metas, want) => {
    expect(home(header, metas)).toEqual({ to: want.url, by: want.from === "header" ? "Refresh header" : "meta refresh" });
  });

  it("a sooner reload of the home page is no redirect, whichever is sooner", () => {
    // The header reloads at 5 s, before the meta's redirect at 7 s: Chrome reloads, so no redirect.
    expect(home("5", [tag("7; url=/c/")])).toBeNull();
    // The meta reloads at 0 s, before the header's redirect at 40 s.
    expect(home("40; url=/b/", [tag("0; url=/")])).toBeNull();
  });

  it("each meta tag keeps its own base: a <base href> after a tag doesn't count for it", () => {
    const head = `${tag("9; url=a")}<base href="/nl/">${tag("3; url=b")}`;
    expect(sn.parseHomeSignals(html(head), HOME).refresh).toEqual({ to: `${SITE}/nl/b`, by: "meta refresh" });
    const first = `${tag("3; url=a")}<base href="/nl/">${tag("9; url=b")}`;
    expect(sn.parseHomeSignals(html(first), HOME).refresh).toEqual({ to: `${SITE}/a`, by: "meta refresh" });
  });
});

describe("F1 through the release check", () => {
  const LIVE = "https://www.example.com";
  const PATH = "/offerte/";
  const host = (header, text) => async (requests) => requests.map((r) => (r.url.endsWith("/robots.txt")
    ? { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\n" }
    : { ok: true, status: 200, url: r.url, redirected: false, headers: { "content-type": "text/html; charset=utf-8", ...(header ? { refresh: header } : {}) }, text }));

  it.each(CASES)("%s", async (_name, header, metas, want) => {
    const side = await R.readReleaseSide(`${LIVE}${PATH}`, host(header, html(metas.join(""))), { Parser });
    const at = (u) => u.replace(SITE, LIVE);
    expect(side.refresh).toEqual({ url: at(want.url), from: want.from, delay: want.delay });
  });
});

describe("F1 through the list of pages", () => {
  const ROBOTS = { ok: true, status: 200, url: `${SITE}/robots.txt`, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\n" };
  const ctx = { origin: { robotsTxt: readRobots(ROBOTS), skipRobots: false, spent: 0 }, parse: (h, u) => serverOnpage(h, u, Parser), measure: {}, at: new Date(2026, 11, 12, 12) };
  const answer = (header, text) => ({ ok: true, status: 200, url: PAGE, redirected: false, headers: { "content-type": "text/html", ...(header ? { refresh: header } : {}) }, text, truncated: false, ms: 1 });

  it.each(CASES.filter(([, header]) => !header))("the parsed page's meta refresh: %s", (_name, _header, metas, want) => {
    expect(serverOnpage(html(metas.join("")), PAGE, Parser).refresh).toMatchObject({ delay: want.delay, url: want.url });
  });

  it("a header at 40 s next to a meta at 0 s: the row moves on at once, by the meta refresh", () => {
    const row = rowFor(PAGE, answer("40; url=/b/", html(tag("0; url=/c/"))), ctx);
    expect(row.state).toBe("refresh");
    expect(row.refresh).toEqual({ url: C, self: false, from: "meta" });
    expect(rowCells(row, { dupTitles: [], dupDescs: [], lowText: [], notLoaded: [] }).status).toEqual(["Redirects at once to /c/ (meta refresh)", "warn"]);
    // The header at 0 s next to a meta at 40 s: by the header.
    expect(rowFor(PAGE, answer("0; url=/b/", html(tag("40; url=/c/"))), ctx).refresh).toEqual({ url: B, self: false, from: "header" });
  });
});
