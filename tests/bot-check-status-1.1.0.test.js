// A bot check, a 429 or a 503 on Needle's server check (final check of 1.1.0, R1-1 and R1-EDGE-1). Needle reads
// the status from a second request made without cookies (lib/page-fetch.js), so a site behind Cloudflare's
// challenge, DataDome and the like can send Needle a bot check while the tab shows the page; a 429 asks Needle to
// slow down; and some bot checks answer 503. Google treats 429 and 5xx as temporary: "For Google Search, already
// indexed URLs are preserved in the index, but eventually dropped" (How HTTP status codes affect Google's
// crawlers). So none of them makes the verdict "Not indexable" with "Fix the server error", a critical finding or
// every AI product "kept out": Needle says the server turned its check away and what that does and doesn't mean.
// A plain 404, 410 or 500 stays an error.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { rawSnapshot } from "../lib/technical.js";
import { computeIndexability, computeHealthScore } from "../lib/popup-compute.js";
import { collectFindings } from "../lib/findings.js";
import { isAllowedByRobots } from "../lib/robots.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { aiProductVerdicts } from "../lib/ai-verdict.js";

const URL_ = "https://e.com/page";
const PATH = "/page";
const NOW = new Date(2026, 11, 15, 12);
const CLOUDFLARE = '<!DOCTYPE html><html><head><title>Just a moment...</title><meta name="robots" content="noindex,nofollow"></head><body><script>window._cf_chl_opt = {cvId: "3"};</script></body></html>';
const DATADOME = '<html><head><title>e.com</title></head><body><iframe src="https://geo.captcha-delivery.com/captcha/?initialCid=x"></iframe></body></html>';
const ERROR_PAGE = "<html><head><title>Not found</title></head><body><h1>Not found</h1></body></html>";
const ROBOTS = "User-agent: *\nAllow: /\n";

const page = (over = {}) => ({
  url: URL_, title: "A good title for this page, about forty chars", description: "A description long enough to pass the length check without any trouble at all here.",
  canonical: URL_, robots: "", lang: "en", viewport: "width=device-width", headings: [{ level: 1, text: "Main" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "T", image: "https://e.com/og.jpg" }, ...over
});
/** The server check's result as analyzeTechnical leaves it, for a page that answered `status` with `html`. */
const techFor = (status, html) => ({ status, finalUrl: URL_, redirected: false, fetchError: null, headers: {},
  robotsTxt: { ok: true, status: 200, text: ROBOTS, sitemaps: [], pathAllowed: isAllowedByRobots(ROBOTS, PATH, "googlebot"), bingAllowed: isAllowedByRobots(ROBOTS, PATH, "bingbot", "msnbot") },
  sitemap: { ok: true }, raw: rawSnapshot(html, URL_) });
const ai = (tech, onpage = page()) => aiProductVerdicts({ onpage, tech, aiAccess: analyzeAIAccess(tech.robotsTxt, PATH), path: PATH, now: NOW });
const httpError = (tech, onpage = page()) => collectFindings({ onpage, tech, now: NOW }).find((f) => f.id === "http-error");

const WALLS = [["a Cloudflare challenge", 403, CLOUDFLARE], ["a Cloudflare challenge", 503, CLOUDFLARE], ["a DataDome captcha", 403, DATADOME]];

describe("a bot check sent instead of the page", () => {
  it.each(WALLS)("%s at HTTP %i: the verdict is Not verified (amber), and says the server sent Needle a bot check, not that the server is broken", (_, status, html) => {
    const tech = techFor(status, html);
    expect(tech.raw.challenge).toBe(true);
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["warn", "Not verified"]);
    expect(v.issues[0]).toEqual({
      msg: `The server sent Needle a bot check (HTTP ${status}) instead of the page`,
      hint: "Needle's check sends no cookies and isn't a page visit, so the server may treat it differently from your tab. This doesn't show what crawlers get: they may be let through or shown the check too. URL Inspection in Google Search Console shows what Googlebot gets."
    });
    // Needle can't know what other visitors get: bot checks judge more than cookies (fix-up round 1).
    expect(v.issues[0].hint).not.toMatch(/what visitors without cookies get/);
    expect(JSON.stringify(v.issues)).not.toMatch(/Fix the server error|Indexable pages must answer 200/);
    // Indexability counts half, as for any amber verdict, not nothing.
    expect(computeHealthScore(page(), tech).checks.find((c) => c.label === "Indexability").score).toBe(0.5);
  });

  it.each(WALLS)("%s at HTTP %i: Fix this first has a medium http-error that says so, not a critical one", (_, status, html) => {
    const f = httpError(techFor(status, html));
    expect(f).toMatchObject({
      severity: "medium",
      title: `The server sent Needle a bot check (HTTP ${status})`,
      why: "Needle checks without cookies and got a bot check instead of the page, so the status, redirects and headers aren't the page's. Crawlers may be let through or shown the check too.",
      fix: "URL Inspection in Google Search Console shows what Googlebot gets. If crawlers get the bot check too, let search engine crawlers through in the bot protection's settings."
    });
    expect(collectFindings({ onpage: page(), tech: techFor(status, html), now: NOW }).filter((x) => x.severity === "critical")).toEqual([]);
  });

  it.each(WALLS)("%s at HTTP %i: no AI product is kept out by it; each says Needle doesn't know", (_, status, html) => {
    const v = ai(techFor(status, html));
    const reason = `The server sent Needle a bot check (HTTP ${status}) instead of the page, so Needle doesn't know what AI crawlers get.`;
    expect(v.counts.out).toBe(0);
    for (const p of v.products) {
      expect(p.status, p.id).toBe("unknown");
      expect(p.reasons.map((r) => r.text), p.id).toContain(reason);
    }
  });

  it("a noindex in the tab's own robots meta tag still keeps Google out", () => {
    const v = ai(techFor(403, CLOUDFLARE), page({ robots: "noindex" }));
    expect(v.products.find((p) => p.id === "google").status).toBe("out");
    expect(computeIndexability(page({ robots: "noindex" }), techFor(403, CLOUDFLARE)).verdict).toBe("Not indexable");
  });
});

describe("HTTP 429 and 503 without a bot check", () => {
  it("429: the server asked Needle to slow down; Not verified, a medium finding, and Google's own words on 429", () => {
    const tech = techFor(429, "<html><body>Too many requests</body></html>");
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["warn", "Not verified"]);
    expect(v.issues[0].msg).toBe("The server asked Needle to slow down (HTTP 429)");
    expect(v.issues[0].hint).toBe("So the status, redirects and headers aren't verified. Check again in a minute. Google treats 429 as a server error: it crawls more slowly and keeps pages it has already indexed, but drops them if the error lasts.");
    expect(httpError(tech)).toMatchObject({ severity: "medium", title: "The server asked Needle to slow down (HTTP 429)" });
    const products = ai(tech).products;
    expect(products.every((p) => p.status === "unknown")).toBe(true);
    expect(products[0].reasons.map((r) => r.text)).toContain("The server asked Needle to slow down (HTTP 429), so Needle doesn't know what AI crawlers get.");
  });

  it("503: unavailable for now; Not verified, a medium finding that says servers and some bot checks answer it", () => {
    const tech = techFor(503, "<html><head><title>Maintenance</title></head><body>Back soon</body></html>");
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["warn", "Not verified"]);
    expect(v.issues[0].msg).toBe("The server answered Needle's check with HTTP 503 (unavailable for now)");
    expect(v.issues[0].hint).toBe("Servers answer 503 when they are down for a while, and some bot checks answer it too. Check again in a few minutes. Google crawls more slowly and keeps pages it has already indexed, but drops them if the error lasts.");
    expect(httpError(tech)).toMatchObject({ severity: "medium", title: "The server answered Needle's check with HTTP 503 (unavailable for now)" });
    expect(ai(tech).products.every((p) => p.status === "unknown")).toBe(true);
  });
});

describe("a plain HTTP error stays an error", () => {
  it.each([404, 410, 500])("HTTP %i without a bot check: Not indexable, a critical http-error, every AI product kept out", (status) => {
    const tech = techFor(status, ERROR_PAGE);
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["bad", "Not indexable"]);
    expect(v.issues[0]).toEqual({ msg: `HTTP ${status} response`, hint: "Indexable pages must answer 200. Fix the server error or the broken URL." });
    expect(httpError(tech)).toMatchObject({ severity: "critical", title: `The page answers HTTP ${status}` });
    expect(ai(tech).counts.out).toBe(10);
  });
});

// "Access denied" is also the title of the 403 page of Drupal and other systems, which a site sends to visitors who
// aren't logged in, crawlers included (fix-up round 1 of the final check): only a wall that names its vendor counts as a bot check. The
// Akamai page is as Akamai sends it, with its reference in HTML entities.
const DRUPAL_403 = '<!DOCTYPE html><html lang="en" dir="ltr"><head><meta charset="utf-8" /><meta name="Generator" content="Drupal 10 (https://www.drupal.org)" /><title>Access denied | Example</title></head><body><main><h1>Access denied</h1><div>You are not authorized to access this page.</div></main></body></html>';
const AKAMAI = '<HTML><HEAD>\n<TITLE>Access Denied</TITLE>\n</HEAD><BODY>\n<H1>Access Denied</H1>\n \nYou don\'t have permission to access "http&#58;&#47;&#47;e&#46;com&#47;page" on this server.<P>\nReference&#32;&#35;18&#46;1234\n<P>https&#58;&#47;&#47;errors&#46;edgesuite&#46;net&#47;18&#46;1234</P>\n</BODY>\n</HTML>';
const CLOUDFLARE_1020 = '<!DOCTYPE html><html><head><title>Access denied | e.com used Cloudflare to restrict access</title></head><body><h1>Error 1020</h1></body></html>';

describe("a site's own Access denied page is no bot check", () => {
  it.each([403, 401])("Drupal's Access denied page at HTTP %i: Not indexable, a critical http-error, every AI product kept out", (status) => {
    const tech = techFor(status, DRUPAL_403);
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["bad", "Not indexable"]);
    expect(v.issues[0].msg).toBe(`HTTP ${status} response`);
    expect(httpError(tech)).toMatchObject({ severity: "critical", title: `The page answers HTTP ${status}` });
    expect(ai(tech).counts.out).toBe(10);
  });

  it.each([["Akamai's Access Denied page, with its reference", AKAMAI], ["Cloudflare's Access denied page (error 1020)", CLOUDFLARE_1020]])("%s is a bot check: Not verified", (_, html) => {
    const tech = techFor(403, html);
    expect([computeIndexability(page(), tech).verdict, httpError(tech).severity, ai(tech).counts.unknown]).toEqual(["Not verified", "medium", 10]);
  });
});

describe("docs/scores.md says which answers make the verdict Not verified", () => {
  const lines = readFileSync(new URL("../docs/scores.md", import.meta.url), "utf8").split("\n");
  it("the warning line names a bot check, 429 and 503 on Needle's check as Not verified", () => {
    const line = lines.find((l) => l.includes('"Not verified"'));
    expect(line).toMatch(/bot check/);
    expect(line).toMatch(/429/);
    expect(line).toMatch(/503/);
  });
  it("the Not indexable line no longer says any HTTP error makes it", () => {
    const line = lines.find((l) => l.includes('"Not indexable"') && l.startsWith("- "));
    expect(line).not.toMatch(/\(an HTTP error,/);
  });
});

// The turned-away answer's redirect and headers are the bot check's or the error's, not the page's: as the
// reasons say, they aren't verified, so they don't decide the verdict, Fix this first or the AI card (fix-up
// round 1 of the final check).
describe("the redirect and headers of a turned-away answer don't count", () => {
  const ANSWERS = [["a Cloudflare challenge", 403, CLOUDFLARE], ["a 429", 429, "<html>Too many</html>"], ["a 503", 503, "<html>Back soon</html>"]];

  it.each(ANSWERS)("%s reached through a redirect: the verdict stays Not verified, and Fix this first has no redirect finding", (_, status, html) => {
    const tech = { ...techFor(status, html), finalUrl: "https://e.com/page/", redirected: true };
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["warn", "Not verified"]);
    expect(v.issues.map((i) => i.msg).join(" | ")).not.toMatch(/redirects to/);
    const ids = collectFindings({ onpage: page(), tech, now: NOW }).map((f) => f.id);
    expect(ids).toContain("http-error");
    expect(ids).not.toContain("redirect");
  });

  it.each(ANSWERS)("%s with X-Robots-Tag: noindex: not Not indexable, no noindex-header finding, and Google isn't kept out by it", (_, status, html) => {
    const tech = { ...techFor(status, html), headers: { "x-robots-tag": "noindex, nofollow" } };
    const v = computeIndexability(page(), tech);
    expect([v.level, v.verdict]).toEqual(["warn", "Not verified"]);
    const ids = collectFindings({ onpage: page(), tech, now: NOW }).map((f) => f.id);
    expect(ids).not.toContain("noindex-header");
    const a = ai(tech);
    expect(a.counts.out).toBe(0);
    expect(a.pageNotes.join(" ")).not.toMatch(/noindex keeps this page out/);
  });

  it("a plain 404 with X-Robots-Tag: noindex still has its noindex-header finding", () => {
    const tech = { ...techFor(404, ERROR_PAGE), headers: { "x-robots-tag": "noindex" } };
    expect(collectFindings({ onpage: page(), tech, now: NOW }).map((f) => f.id)).toContain("noindex-header");
  });
});
