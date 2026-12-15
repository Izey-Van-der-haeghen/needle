// @vitest-environment jsdom
// A bot check, 429 or 503 on Needle's cookieless check (checkTurnedAway): its redirect and X-Robots-Tag are that
// answer's, not the page's (final check of 1.1.0, second review: DIFF-1, TC-2, SEAM-1). The verdict, Fix this first
// and the AI card already left them out (pageRobotsHeader), but the Technical tab and the report still read the raw
// header: under "! 429 asked Needle to slow down" they showed a red noindex, "this URL redirects" as a warning,
// nosnippet among the page's snippet controls and "Microsoft Copilot: left out of answers", while the AI card said
// Needle doesn't know what Copilot gets. Every view now follows the same rule: the redirect and header show as
// that answer's, as information with a note that says they aren't verified, and nothing counts them as the page's.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { rawSnapshot } from "../lib/technical.js";
import { buildHtmlReport } from "../lib/export.js";
import { homeFromPage, homeIssues, homeHeadline } from "../lib/site-name.js";
import { snapshotOf, recordSnapshot, runOf, skipLine } from "../lib/changes.js";
import { crawlerVerdict } from "../lib/crawler-view.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const CLOUDFLARE = '<!DOCTYPE html><html><head><title>Just a moment...</title><meta name="robots" content="noindex,nofollow"></head><body><script>window._cf_chl_opt = {cvId: "3"};</script></body></html>';
const XRT = "noindex, noarchive, nosnippet";
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const kinds = (el) => [...el.querySelectorAll(".tag")].map((t) => [...t.classList].filter((k) => k !== "tag").join(" "));

describe("the report's server answer, when the server turned Needle's check away", () => {
  const ONPAGE = { url: FX.url, robots: "", headings: [], images: [], links: { details: [] }, schema: [], hreflang: [], og: {}, twitter: {} };
  // The Copilot row's words depend on the day (Bing reads noarchive until 1 March 2027): the report is made on a
  // fixed day before that, so these tests don't start failing, or passing without the fix, after it.
  const NOW = new Date(2026, 11, 15, 12);
  const report = (technical, onpage = ONPAGE) => new DOMParser().parseFromString(buildHtmlReport({ url: FX.url, onpage,
    technical: { finalUrl: FX.url, redirected: false, headers: {}, robotsTxt: null, sitemap: null, ...technical }, geo: null, health: null, verdict: null,
    theme: "light", version: "1.1.0", offpage: null, now: NOW }), "text/html");
  const cell = (doc, label) => [...doc.querySelectorAll("#technical tr")].find((tr) => tr.querySelector("th")?.textContent === label)?.querySelector("td") || null;

  it("a bot check with X-Robots-Tag noarchive, nosnippet: the header shows as that answer's, and no Copilot row reads it", () => {
    const doc = report({ status: 403, headers: { "x-robots-tag": "noarchive, nosnippet" }, raw: rawSnapshot(CLOUDFLARE, FX.url) });
    const xrt = cell(doc, "X-Robots-Tag");
    expect(xrt.textContent).toContain("noarchive, nosnippet");
    expect(xrt.querySelector(".muted").textContent).toBe("not verified: bot check, not the page");
    expect(cell(doc, "Microsoft Copilot")).toBeNull();
    expect(doc.querySelector("#technical").textContent).not.toMatch(/left out of answers/);
  });

  it("a 429 reached through a redirect: Redirects is information with the note, not a warning", () => {
    const doc = report({ status: 429, finalUrl: `${FX.url}busy/`, redirected: true, headers: { "x-robots-tag": XRT }, raw: rawSnapshot("<html>Too many</html>", `${FX.url}busy/`) });
    const redirects = cell(doc, "Redirects");
    expect(kinds(redirects)).toEqual(["info"]);
    expect(word(redirects.querySelector(".tag"))).toBe("this URL redirects");
    expect(redirects.querySelector(".muted").textContent).toBe("not verified: asked Needle to slow down");
    expect(cell(doc, "X-Robots-Tag").querySelector(".muted").textContent).toBe("not verified: asked Needle to slow down");
  });

  // The Final URL is where that answer's redirect ended: shown as it came, with the same note as Redirects.
  it("a 429 reached through a redirect: the Final URL carries the note too; without a redirect, or on a page, it doesn't", () => {
    const busy = cell(report({ status: 429, finalUrl: `${FX.url}busy/`, redirected: true, headers: {}, raw: rawSnapshot("<html>Too many</html>", `${FX.url}busy/`) }), "Final URL");
    expect(busy.querySelector(".code").textContent).toMatch(/busy\/$/);
    expect(busy.querySelector(".muted")?.textContent).toBe("not verified: asked Needle to slow down");
    expect(cell(report({ status: 503, headers: {}, raw: rawSnapshot("<html>Back soon</html>", FX.url) }), "Final URL").querySelector(".muted")).toBeNull();
    expect(cell(report({ status: 200, finalUrl: `${FX.url}new/`, redirected: true, headers: {}, raw: rawSnapshot("<html></html>", `${FX.url}new/`) }), "Final URL").querySelector(".muted")).toBeNull();
  });

  it("the page's own robots meta tag still gives the Copilot row", () => {
    const doc = report({ status: 503, headers: { "x-robots-tag": "nosnippet" }, raw: rawSnapshot("<html>Back soon</html>", FX.url) }, { ...ONPAGE, robots: "noarchive" });
    expect(cell(doc, "Microsoft Copilot").textContent).toMatch(/left out of answers/);
  });

  it("a page that answered 200 or a plain 404 keeps its header and redirect as the page's, without the note", () => {
    const ok = report({ status: 200, finalUrl: `${FX.url}new/`, redirected: true, headers: { "x-robots-tag": "noarchive" }, raw: rawSnapshot("<html></html>", `${FX.url}new/`) });
    expect(kinds(cell(ok, "Redirects"))).toEqual(["warn"]);
    expect(cell(ok, "X-Robots-Tag").textContent).toBe("noarchive");
    expect(cell(ok, "Microsoft Copilot").textContent).toMatch(/left out of answers/);
    const missing = report({ status: 404, headers: { "x-robots-tag": "noindex" }, raw: rawSnapshot("<html><title>Not found</title></html>", FX.url) });
    expect(cell(missing, "X-Robots-Tag").textContent).toBe("noindex");
  });
});

describe("the Technical tab, when the server asks Needle to slow down through a redirect, with an X-Robots-Tag", () => {
  const BUSY = `${FX.url}busy/`;
  const pageFetchAll = (requests) => (requests || []).map((r) => {
    if (r.url === FX.url) return { ok: false, status: 429, url: BUSY, redirected: true, headers: { "content-type": "text/html", "x-robots-tag": XRT }, text: "<html><title>Busy</title><body>Too many requests</body></html>", truncated: false, ms: 40 };
    const p = FX.pages[r.url];
    if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
    return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
  });
  const card = (title) => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === title);
  const cardRow = (title, label) => [...card(title).querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label)?.querySelector(".v") || null;

  beforeAll(async () => {
    await loadPopup({
      activeTab: "technical",
      scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
    });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  });
  afterAll(() => { vi.restoreAllMocks(); });

  it("the verdict says Not verified, and the AI card says Needle doesn't know what Copilot gets", () => {
    expect($("verdict-slot").querySelector(".verdict-title").textContent).toBe("Not verified");
    expect($("panel-ai").textContent).toMatch(/Microsoft Copilot[^]*The server asked Needle to slow down \(HTTP 429\), so Needle doesn't know what AI crawlers get/);
  });

  it("Redirects and X-Robots-Tag are information with the note, not a warning or a red noindex", () => {
    const redirects = cardRow("Server answer", "Redirects");
    expect(kinds(redirects)).toEqual(["info"]);
    expect(word(redirects.querySelector(".tag"))).toBe("this URL redirects");
    expect(redirects.querySelector(".muted").textContent).toBe("not verified: asked Needle to slow down");
    const xrt = cardRow("Server answer", "X-Robots-Tag");
    expect(kinds(xrt)).toEqual(["info"]);
    expect(word(xrt.querySelector(".tag"))).toBe(XRT);
    expect(xrt.querySelector(".muted").textContent).toBe("not verified: asked Needle to slow down");
  });

  it("the Final URL, where that answer's redirect ended, carries the same note", () => {
    const end = cardRow("Server answer", "Final URL");
    expect(end.querySelector(".mono").textContent).toMatch(/busy\/$/);
    expect(end.querySelector(".muted")?.textContent).toBe("not verified: asked Needle to slow down");
  });

  it("Snippet and AI controls read only the robots meta tag: no nosnippet, no Copilot row, and a line that says why", () => {
    expect(cardRow("Snippet and AI controls", "Directives").textContent).toBe("none in the robots meta tag");
    expect(cardRow("Snippet and AI controls", "Microsoft Copilot")).toBeNull();
    expect(card("Snippet and AI controls").textContent).not.toMatch(/left out of answers/);
    expect([...card("Snippet and AI controls").querySelectorAll(".tag")].map(word)).not.toContain("nosnippet");
    expect([...card("Snippet and AI controls").querySelectorAll(".hint")].map((h) => h.textContent))
      .toContain("Only the robots meta tag is read here: Needle's check didn't get the page, so its X-Robots-Tag header isn't verified.");
  });
});

// On the home page itself, the home page check reads the server check's X-Robots-Tag: a noindex there drops the
// site name and favicon findings and says "it is set to noindex". A turned-away answer's header isn't the home
// page's, so it doesn't count there either.
describe("the home page check on the home page itself", () => {
  const HOME = "https://www.riverside-bikes.example/";
  const onpage = { url: HOME, robots: "", icons: [], schema: [], og: {} };
  const tech = (status, html, headers) => ({ status, finalUrl: HOME, redirected: false, headers, raw: rawSnapshot(html, HOME) });

  it.each([["a bot check", 403, CLOUDFLARE], ["a 429", 429, "<html>Too many</html>"], ["a 503", 503, "<html>Back soon</html>"]])("%s with X-Robots-Tag noindex: the home page isn't called noindex", (_, status, html) => {
    const home = homeFromPage(onpage, tech(status, html, { "x-robots-tag": "noindex" }));
    expect(home.xRobotsTag).toBe("");
    const issues = homeIssues(home, { pageUrl: HOME });
    expect(issues.noindex).toBe(false);
    expect(homeHeadline(issues).text).not.toMatch(/noindex/);
  });

  it("a home page that answered 200 with X-Robots-Tag noindex still is", () => {
    const home = homeFromPage(onpage, tech(200, "<html></html>", { "x-robots-tag": "noindex" }));
    expect(homeIssues(home, { pageUrl: HOME }).noindex).toBe(true);
  });
});

// "Changed since your audit" keeps the X-Robots-Tag of each audit. A turned-away answer's header isn't the page's: it
// used to read as the page's header added ("(empty) → noindex, noarchive"), and as removed on the next normal audit.
// It is now no change either way, and the next audit is compared with the last header Needle could verify.
describe("Changed since your audit, when one audit's check was turned away", () => {
  const onpage = { title: "T", description: "D", headings: [], robots: "", lang: "en", schema: [], hreflang: [], images: [], mainContentWordCount: 600 };
  const ok = (xrt) => ({ status: 200, headers: xrt ? { "x-robots-tag": xrt } : {}, raw: rawSnapshot("<html></html>", FX.url) });
  const busy = (xrt) => ({ status: 429, headers: { "x-robots-tag": xrt }, raw: rawSnapshot("<html>Too many</html>", FX.url) });
  /** The changes each audit shows, in order. */
  const audits = (...techs) => {
    let store = {};
    return techs.map((t, i) => {
      const r = recordSnapshot(store, FX.url, snapshotOf(onpage, t, 80), 1000 * (i + 1));
      store = r.store;
      return r.changes.map((c) => `${c.label}: ${c.before ?? ""} → ${c.after ?? ""}`);
    });
  };

  it("a turned-away answer's header isn't recorded as the page's", () => {
    expect(snapshotOf(onpage, busy("noindex")).xRobotsTag).toBeNull();
    expect(snapshotOf(onpage, ok("noindex")).xRobotsTag).toBe("noindex");
  });

  it("its header is no change, when it comes or after it; the status is", () => {
    const [, during, after] = audits(ok(""), busy("noindex, noarchive"), ok(""));
    expect(during).toEqual(["HTTP status: 200 → 429"]);
    expect(after).toEqual(["HTTP status: 429 → 200"]);
  });

  it("a change in the page's own header across it still shows, from the last header Needle could verify", () => {
    const [, , after] = audits(ok("noindex"), busy("noarchive"), ok(""));
    expect(after).toEqual(["HTTP status: 429 → 200", "X-Robots-Tag: noindex → "]);
  });

  it("after a first audit that was turned away, the next one shows no header change", () => {
    const [, next] = audits(busy("noindex"), ok("noarchive"));
    expect(next).toEqual(["HTTP status: 429 → 200"]);
  });
});

// A 429 or 503 reached through a redirect: the verdict and Fix this first don't call the redirect the page's, as
// it is part of that answer. Fix this first's "Not compared" line and "What crawlers without JavaScript get" said
// "this URL redirected to another page" and "Open the final address to compare". They now give the status, as for
// the same answer without a redirect.
describe("a turned-away answer reached through a redirect isn't called a redirect of the page", () => {
  const END = `${FX.url}busy/`;
  const tech = (status, html, redirected = true) => ({ status, finalUrl: redirected ? END : FX.url, redirected, headers: {}, raw: rawSnapshot(html, redirected ? END : FX.url) });
  const line = (t) => skipLine(runOf([], { at: 1, tech: t }).skip);

  it("the fix tracker's line gives the status, as it does without the redirect", () => {
    expect(line(tech(429, "<html>Too many</html>"))).toBe("Not compared with your last audit: the page answered HTTP 429 this time.");
    expect(line(tech(503, "<html>Back soon</html>"))).toBe(line(tech(503, "<html>Back soon</html>", false)));
    expect(line(tech(403, CLOUDFLARE))).toBe("Not compared with your last audit: the server sent a bot check instead of the page.");
  });

  it("a redirect that ends on a page, or on a plain error, is still a redirect there", () => {
    expect(line(tech(200, "<html></html>"))).toBe("Not compared with your last audit: this URL redirected to another page.");
    expect(line(tech(404, "<html><title>Not found</title></html>"))).toBe("Not compared with your last audit: this URL redirected to another page.");
  });

  it("What crawlers without JavaScript get says the server's answer, not that this address redirects", () => {
    expect(crawlerVerdict(tech(503, "<html>Back soon</html>"), null, null)).toMatchObject({ reason: "status", sentence: "The server answered HTTP 503, so it sent an error page. There is nothing to compare." });
    expect(crawlerVerdict(tech(429, "<html>Too many</html>"), null, null).reason).toBe("status");
    expect(crawlerVerdict(tech(200, "<html></html>"), null, null).reason).toBe("redirect");
    expect(crawlerVerdict(tech(404, "<html></html>"), null, null).reason).toBe("redirect");
  });
});
