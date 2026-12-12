// Step 26c of 1.1.0, seam review 1's F6 (notes/design-1.1.0/seam-review-1/report.md, probe p8-local-sitemap-twice.mjs).
// A public page whose robots.txt names its sitemap on a local address (localhost, 192.168.x.x) got two
// findings for one cause: local-refs (step 23: "The page points at a local address", which names the robots.txt
// Sitemap line) and sitemap (step 0's guard: "No valid sitemap found", with the fix "Publish /sitemap.xml and
// list it in robots.txt.", which is wrong: it is listed, at a local address). Now:
//  - when local-refs names the Sitemap line and that local address is the sitemap's only failure, Fix this
//    first shows local-refs alone, as it takes the place of canonical-elsewhere (lib/findings.js foldsCanonical);
//  - lib/technical.js readSitemaps reports a sitemap on the web that fails before a local one, so a local
//    line next to a sitemap that fails for another reason gives both findings, each with its own example;
//  - without local-refs, the sitemap finding stays, with a fix that says what is wrong: replace the local
//    address, or stop the redirect to one.
// The URL list (sitemap is in URL_LIST_EXCLUDED; it names a local Sitemap line once per site, run here on two
// pages) and the release check's own list are unchanged.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeTechnical, readRobots, readSitemaps } from "../lib/technical.js";
import { collectFindings } from "../lib/findings.js";
import { refFindings, releaseLeaks } from "../lib/release.js";
import { URL_LIST_EXCLUDED, checkUrlList } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { JSDOM } from "jsdom";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://www.example.com";
const PAGE = `${ORIGIN}/page`;
const LOCAL = "http://localhost:8080/sitemap.xml";
const LAN = "http://192.168.1.20/sitemap.xml";
const OWN = `${ORIGIN}/sitemap.xml`;
const LOCAL_REASON = "on a local network, which search engines can't reach";
const NOW = new Date(2026, 11, 12, 12);
const URLSET = `<?xml version="1.0"?><urlset><url><loc>${PAGE}</loc></url></urlset>`;
const ALLOWED = { allowed: true, rule: null };

/** A page that gives no finding of its own. */
const page = (over = {}) => ({
  url: PAGE, title: "A page title that is long enough for Google", description: "d".repeat(130), canonical: PAGE, lang: "en", viewport: "width=device-width",
  og: { image: `${ORIGIN}/i.png` }, headings: [{ level: 1, text: "Page" }], images: [], links: { details: [] }, schema: [], hreflang: [], wordCount: 400, mainContentWordCount: 400, ...over
});
/**
 * The site's server: the page, robots.txt with these lines, and `answers` by address (a string is a 200 with
 * that text; an object is the whole answer). Anything else answers 404. asked: every address requested.
 */
function site(lines, answers = {}, { pageUrl = PAGE } = {}) {
  const origin = new URL(pageUrl).origin;
  const asked = [];
  const fetcher = async (requests) => requests.map((r) => {
    asked.push(r.url);
    if (r.url === pageUrl) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/html" }, text: "<!doctype html><title>Page</title><p>x</p>" };
    if (r.url === `${origin}/robots.txt`) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: `User-agent: *\nDisallow:\n${lines.map((l) => `Sitemap: ${l}\n`).join("")}` };
    const a = answers[r.url];
    if (a === undefined) return { ok: false, status: 404, url: r.url, headers: {}, text: "" };
    return typeof a === "string" ? { ok: true, status: 200, url: r.url, headers: { "content-type": "application/xml" }, text: a } : { url: r.url, headers: {}, text: "", ...a };
  });
  return { fetcher, asked };
}
/** The findings Fix this first shows for the page, with this server check. */
const findingsOf = (tech, onpage = page()) => collectFindings({ onpage, tech, now: NOW });
const ids = (list) => list.map((f) => f.id);
const byId = (list, id) => list.find((f) => f.id === id);

describe("F6: a local Sitemap line that local-refs names is one finding, local-refs (the seam probe's page)", () => {
  it("robots.txt lists only a local sitemap: local-refs names the line, and the sitemap finding is left out", async () => {
    const { fetcher, asked } = site([LOCAL]);
    const tech = await analyzeTechnical(PAGE, fetcher);
    // The server check still says what it found: the sitemap is on a local network (the Technical card's row).
    expect(tech.sitemap).toEqual({ ok: false, status: 0, url: LOCAL, reason: LOCAL_REASON });
    expect(asked).not.toContain(LOCAL);
    const list = findingsOf(tech);
    expect(ids(list)).toEqual(["local-refs"]);
    expect(byId(list, "local-refs")).toMatchObject({ title: "The page points at a local address (localhost:8080)", examples: ["robots.txt Sitemap line: http://localhost:8080/sitemap.xml"] });
  });

  it("two local lines, or a private address: still one finding", async () => {
    for (const lines of [[LOCAL, LAN], [LAN], ["http://intranet/sitemap.xml"], ["https://nas.local:5001/sitemap.xml", LOCAL]]) {
      const tech = await analyzeTechnical(PAGE, site(lines).fetcher);
      expect(ids(findingsOf(tech)), lines.join(" ")).toEqual(["local-refs"]);
    }
  });

  it("another sitemap that Needle can't check from here is no failure: the local line is still the only one", async () => {
    // On another site, without access to websites (the tab can't read it): no sign of a problem.
    const other = await analyzeTechnical(PAGE, site([LOCAL, "https://cdn.example.net/sitemap.xml"], { "https://cdn.example.net/sitemap.xml": { ok: false, status: 0, error: "Failed to fetch" } }).fetcher);
    expect(other.sitemap).toMatchObject({ url: LOCAL, reason: LOCAL_REASON, needsAccess: true, accessHost: "cdn.example.net" });
    expect(ids(findingsOf(other))).toEqual(["local-refs"]);
    // Listed, but it refused the check (403): not known to fail.
    const refused = await analyzeTechnical(PAGE, site([LOCAL, OWN], { [OWN]: { ok: false, status: 403 } }).fetcher);
    expect(refused.sitemap).toMatchObject({ url: LOCAL, reason: LOCAL_REASON });
    expect(ids(findingsOf(refused))).toEqual(["local-refs"]);
  });

  it("a site whose address was left on localhost (canonical, og:url and the Sitemap line): one finding, local-refs, also when the line isn't its first place", async () => {
    const tech = await analyzeTechnical(PAGE, site([LOCAL]).fetcher);
    const list = findingsOf(tech, page({ canonical: "http://localhost:8080/page", og: { image: `${ORIGIN}/i.png`, url: "http://localhost:8080/page" } }));
    // Neither "No valid sitemap found" nor "The canonical points to another URL": one cause, one finding.
    expect(ids(list)).toEqual(["local-refs"]);
    expect(byId(list, "local-refs").examples).toEqual(["canonical: http://localhost:8080/page", "og:url: http://localhost:8080/page", `robots.txt Sitemap line: ${LOCAL}`]);
  });

  it("a local line next to a sitemap that works: no sitemap finding, as before", async () => {
    const tech = await analyzeTechnical(PAGE, site([LOCAL, OWN], { [OWN]: URLSET }).fetcher);
    expect(tech.sitemap).toMatchObject({ ok: true, url: OWN });
    expect(ids(findingsOf(tech))).toEqual(["local-refs"]);
  });

  it("refFindings says so, as it says foldsCanonical; a staging canonical still folds canonical-elsewhere as before", () => {
    const tech = { status: 200, finalUrl: PAGE, headers: {}, robotsTxt: { ok: true, sitemaps: [LOCAL] }, sitemap: { ok: false, status: 0, url: LOCAL, reason: LOCAL_REASON } };
    expect(refFindings({ onpage: page(), tech })).toMatchObject({ foldsCanonical: false, foldsSitemap: true });
    // Not for a sitemap that fails on the web, nor without a local line.
    expect(refFindings({ onpage: page(), tech: { ...tech, sitemap: { ok: false, status: 404, url: OWN, reason: "HTTP 404" } } }).foldsSitemap).toBe(false);
    expect(refFindings({ onpage: page(), tech: { ...tech, robotsTxt: { ok: true, sitemaps: [] } } }).foldsSitemap).toBe(false);
    const staging = refFindings({ onpage: page({ canonical: "https://staging.example.com/page" }), tech, release: { stagingHost: "staging.example.com", refs: [{ place: "canonical", value: "https://staging.example.com/page" }] } });
    expect(staging).toMatchObject({ foldsCanonical: true, foldsSitemap: true });
    expect(ids(staging.findings)).toEqual(["staging-refs", "local-refs"]);
  });

  it("the URL list is unchanged: run on two pages of a site whose robots.txt has two local Sitemap lines, it names them once, for the site, and has no sitemap finding", async () => {
    expect(URL_LIST_EXCLUDED.sitemap).toBe("The sitemap is the site's, not a page's, and the list doesn't read it.");
    const Parser = new JSDOM("").window.DOMParser;
    const urls = [PAGE, `${ORIGIN}/b`];
    const res = await checkUrlList(urls, {
      fetchPage: async (url) => ({ ok: true, status: 200, url, redirected: false, truncated: false, headers: { "content-type": "text/html" },
        text: `<!doctype html><html lang="en"><head><title>A page title that is long enough for Google</title><link rel="canonical" href="${url}"></head><body><h1>Page</h1><p>x</p></body></html>` }),
      fetchRobots: async (origin) => ({ ok: true, status: 200, url: `${origin}/robots.txt`, headers: { "content-type": "text/plain" }, text: `User-agent: *\nDisallow:\nSitemap: ${LOCAL}\nSitemap: ${LAN}\n` }),
      parse: (html, url) => serverOnpage(html, url, Parser), measure: { titlePx: () => 0, descPx: () => 0 }, at: NOW, pause: () => Promise.resolve(), inFlight: 1
    });
    expect(res.rows.map((r) => r.state)).toEqual(["ok", "ok"]);
    expect(res.siteFindings.map((f) => [f.origin, f.id, f.title])).toEqual([[ORIGIN, "local-refs", "robots.txt names a local address as its sitemap (localhost:8080)"]]);
    const rowIds = res.rows.flatMap((r) => r.findings.map((f) => f.id));
    expect(rowIds.filter((id) => ["local-refs", "sitemap"].includes(id))).toEqual([]);
  });

  it("the release check is unchanged: it lists a local Sitemap line on live", () => {
    const live = { status: 200, url: PAGE, robotsSitemaps: [LOCAL], hreflang: [], refs: {} };
    expect(releaseLeaks(live, { stagingOrigin: "https://staging.example.com" }).map((l) => [l.id, l.title, l.values])).toEqual([
      ["sitemap-line", "Live's robots.txt lists a sitemap on a local address (localhost:8080)", [LOCAL]]
    ]);
  });
});

describe("F6: a local Sitemap line next to a sitemap that fails for another reason: two findings, each about its own cause", () => {
  it("readSitemaps reports the sitemap on the web that fails, not the local one, in either order of the lines", async () => {
    for (const lines of [[LOCAL, OWN], [OWN, LOCAL]]) {
      const { fetcher, asked } = site(lines);
      const robotsTxt = readRobots((await fetcher([{ url: `${ORIGIN}/robots.txt` }]))[0]);
      expect(await readSitemaps(PAGE, robotsTxt, fetcher), lines.join(" ")).toEqual({ ok: false, status: 404, url: OWN, reason: "HTTP 404" });
      expect(asked).not.toContain(LOCAL);
    }
  });

  it("Fix this first: local-refs names the local line, and the sitemap finding's example is the other sitemap, never the local one", async () => {
    const tech = await analyzeTechnical(PAGE, site([LOCAL, OWN]).fetcher);
    const list = findingsOf(tech);
    expect(ids(list)).toEqual(["local-refs", "sitemap"]);
    const sitemap = byId(list, "sitemap");
    expect(sitemap).toMatchObject({ title: "No valid sitemap found", fix: "Publish /sitemap.xml and list it in robots.txt.", examples: [`${OWN}: HTTP 404`] });
    expect(JSON.stringify(sitemap)).not.toMatch(/localhost|local network/);
  });

  it("the other sitemap serves a web page: its own fix, and its own example", async () => {
    const tech = await analyzeTechnical(PAGE, site([LOCAL, OWN], { [OWN]: { ok: true, status: 200, headers: { "content-type": "text/html" }, text: "<!doctype html><title>Home</title>" } }).fetcher);
    const sitemap = byId(findingsOf(tech), "sitemap");
    expect(sitemap).toMatchObject({ fix: "Make the sitemap address serve the sitemap itself (XML, RSS, Atom or a text list of URLs), not a web page.", examples: [`${OWN}: not a sitemap (HTML, empty or another kind of file)`] });
    expect(ids(findingsOf(tech))).toEqual(["local-refs", "sitemap"]);
  });

  it("the other sitemap redirects into the local network: two findings, and the sitemap finding says to stop the redirect", async () => {
    const tech = await analyzeTechnical(PAGE, site([LOCAL, OWN], { [OWN]: { ok: true, status: 200, url: LAN, redirected: true, headers: { "content-type": "application/xml" }, text: URLSET } }).fetcher);
    expect(tech.sitemap).toEqual({ ok: false, status: 0, url: OWN, reason: "redirects to a local network, which search engines can't reach" });
    const list = findingsOf(tech);
    expect(ids(list)).toEqual(["local-refs", "sitemap"]);
    expect(byId(list, "sitemap")).toMatchObject({ fix: "Make the sitemap address serve the sitemap on the live site, not redirect to a local address.", examples: [`${OWN}: redirects to a local network, which search engines can't reach`] });
  });
});

describe("F6: without local-refs, the sitemap finding stays, with a fix that is true", () => {
  it("the sitemap's address redirects into the local network (robots.txt's line is public, so local-refs doesn't name it)", async () => {
    const tech = await analyzeTechnical(PAGE, site([OWN], { [OWN]: { ok: true, status: 200, url: LOCAL, redirected: true, headers: { "content-type": "application/xml" }, text: URLSET } }).fetcher);
    const list = findingsOf(tech);
    expect(ids(list)).toEqual(["sitemap"]);
    expect(byId(list, "sitemap")).toMatchObject({ fix: "Make the sitemap address serve the sitemap on the live site, not redirect to a local address." });
  });

  it("a local line past the first 100 that local-refs reads: the sitemap finding names it, with the fix to replace it", async () => {
    // 100 public lines that refuse the check (not known to fail), then a local one.
    const lines = [...Array.from({ length: 100 }, (_, i) => `${ORIGIN}/s${i}.xml`), LAN];
    const refused = Object.fromEntries(lines.slice(0, 100).map((l) => [l, { ok: false, status: 403 }]));
    const tech = await analyzeTechnical(PAGE, site(lines, refused).fetcher);
    expect(tech.sitemap).toMatchObject({ url: LAN, reason: LOCAL_REASON });
    const list = findingsOf(tech);
    expect(ids(list)).toEqual(["sitemap"]);
    expect(byId(list, "sitemap")).toMatchObject({ fix: "Replace the local Sitemap address in robots.txt with the live sitemap's address.", examples: [`${LAN}: ${LOCAL_REASON}`] });
  });

  it("local-refs raised for another place (a local canonical) and a local line past the first 100: the sitemap finding still names the line", async () => {
    const lines = [...Array.from({ length: 100 }, (_, i) => `${ORIGIN}/s${i}.xml`), LAN];
    const refused = Object.fromEntries(lines.slice(0, 100).map((l) => [l, { ok: false, status: 403 }]));
    const tech = await analyzeTechnical(PAGE, site(lines, refused).fetcher);
    const list = findingsOf(tech, page({ canonical: "http://localhost:8080/page" }));
    expect(ids(list)).toEqual(["local-refs", "sitemap"]);
    // local-refs names the canonical only, so the line is the sitemap finding's to name.
    expect(byId(list, "local-refs").examples).toEqual(["canonical: http://localhost:8080/page"]);
    expect(byId(list, "sitemap")).toMatchObject({ fix: "Replace the local Sitemap address in robots.txt with the live sitemap's address.", examples: [`${LAN}: ${LOCAL_REASON}`] });
  });

  it("a stored server check whose robots.txt lines aren't known: the same true fix", () => {
    const tech = { status: 200, finalUrl: PAGE, headers: {}, robotsTxt: { ok: true, sitemaps: [], pathAllowed: ALLOWED, bingAllowed: ALLOWED }, sitemap: { ok: false, status: 0, url: LAN, reason: LOCAL_REASON } };
    expect(byId(findingsOf(tech), "sitemap")).toMatchObject({ fix: "Replace the local Sitemap address in robots.txt with the live sitemap's address.", examples: [`${LAN}: ${LOCAL_REASON}`] });
  });

  it("on a page that is itself local, Needle reads the local sitemap and local-refs isn't raised: a sitemap that fails is the sitemap finding, as before", async () => {
    const LOCAL_PAGE = "http://192.168.1.5/p";
    const { fetcher, asked } = site([LAN], {}, { pageUrl: LOCAL_PAGE });
    const tech = await analyzeTechnical(LOCAL_PAGE, fetcher);
    expect(asked).toContain(LAN);
    const list = findingsOf(tech, page({ url: LOCAL_PAGE, canonical: LOCAL_PAGE, og: { image: "http://192.168.1.5/i.png" } }));
    expect(ids(list).filter((id) => ["local-refs", "sitemap"].includes(id))).toEqual(["sitemap"]);
    expect(byId(list, "sitemap")).toMatchObject({ fix: "Publish /sitemap.xml and list it in robots.txt.", examples: [`${LAN}: HTTP 404`] });
  });

  it("the docs quote both new fixes, from the triggers", () => {
    const fixes = TRIGGERS.sitemap.map((t) => byId(collectFindings(t.input), "sitemap")?.fix);
    expect(fixes).toContain("Replace the local Sitemap address in robots.txt with the live sitemap's address.");
    expect(fixes).toContain("Make the sitemap address serve the sitemap on the live site, not redirect to a local address.");
    const doc = readFileSync(path.join(ROOT, "docs/findings/sitemap.md"), "utf8");
    expect(doc).toContain("**Fix:** Replace the local Sitemap address in robots.txt with the live sitemap's address.");
    expect(doc).toContain("**Fix:** Make the sitemap address serve the sitemap on the live site, not redirect to a local address.");
  });
});

describe("F6 docs: each page says when local-refs takes the place of the sitemap finding", () => {
  const when = (id) => readFileSync(path.join(ROOT, `docs/findings/${id}.md`), "utf8").split("## When Needle shows it")[1].split("\n## ")[0];

  it("sitemap.md: a local Sitemap line that is the only problem is named by local-refs instead; a redirect into the local network counts", () => {
    const text = when("sitemap");
    expect(text).toContain("[The page points at a local address](local-refs.md)");
    expect(text).toContain("one cause, one finding");
    expect(text).toContain("redirects to one");
  });

  it("local-refs.md: it takes the place of \"No valid sitemap found\" too", () => {
    const text = when("local-refs");
    expect(text).toContain('[No valid sitemap found](sitemap.md)');
  });

  it("sitemap.md's How to fix it gives each local case the finding's own fix: list the live address, or remove the redirect", () => {
    const fix = readFileSync(path.join(ROOT, "docs/findings/sitemap.md"), "utf8").split("## How to fix it")[1].split("\n## ")[0];
    const bullets = fix.split("\n").filter((l) => l.startsWith("- "));
    // A local Sitemap: line: list the live address instead. Its address redirects to a local one: the listed
    // address is already the live one, so listing it "instead" changes nothing; the redirect has to go.
    expect(bullets).toContain("- If the `Sitemap:` line names a local address, list the live sitemap's address instead.");
    expect(bullets).toContain("- If the sitemap's address redirects to a local address, remove that redirect, so the address serves the sitemap on the live site.");
    expect(bullets.filter((b) => /redirects to (one|a local)/.test(b) && /list the live/.test(b))).toEqual([]);
  });
});
