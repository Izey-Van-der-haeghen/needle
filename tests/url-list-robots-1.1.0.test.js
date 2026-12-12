// Step 25 of 1.1.0 (N5), test 14: a list of 50 pages on one site must not match a hostile robots.txt 50 times
// over. robots.txt is fetched once per origin; matching stops for the rest of that origin's pages after the
// first verdict that came back "too complex", and after ROBOTS_BUDGET_MS of matching in all (review minor 2),
// measured with a clock the test controls. robots-too-complex is then shown once, for the site.
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { JSDOM } from "jsdom";

const robots = vi.hoisted(() => ({ calls: 0, unchecked: false, now: 0, tick: 0 }));
vi.mock("../lib/robots.js", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    isAllowedByRobots: (...args) => {
      robots.calls++;
      // Each verdict takes `tick` ms on the clock the test hands to checkUrlList.
      robots.now += robots.tick;
      return robots.unchecked ? { allowed: null, rule: null, unchecked: true } : real.isAllowedByRobots(...args);
    }
  };
});
const { checkUrlList, ROBOTS_BUDGET_MS } = await import("../lib/url-list.js");
const { serverOnpage } = await import("../lib/parse-competitor.js");
const { AI_BOTS } = await import("../lib/geo.js");
/** Googlebot, Bingbot and every AI bot: the verdicts one page needs. */
const PER_PAGE = 2 + AI_BOTS.length;

const SITE = "https://www.example.com";
let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });
beforeEach(() => { Object.assign(robots, { calls: 0, unchecked: false, now: 0, tick: 0 }); });

const urls = Array.from({ length: 10 }, (_, i) => `${SITE}/p${i}`);
const page = (url) => ({ ok: true, status: 200, url, redirected: false, truncated: false, headers: { "content-type": "text/html" },
  text: `<!doctype html><html lang="en"><head><title>Page ${url}</title></head><body><h1>Hi</h1></body></html>` });
function deps(extra = {}) {
  const asked = [];
  return {
    asked,
    fetchPage: async (url) => page(url),
    fetchRobots: async (origin) => { asked.push(origin); return { ok: true, status: 200, url: `${origin}/robots.txt`, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow: /x\n" }; },
    parse: (html, url) => serverOnpage(html, url, Parser),
    measure: { titlePx: () => 0, descPx: () => 0 },
    at: new Date(2027, 0, 10, 12),
    pause: () => Promise.resolve(),
    inFlight: 1,
    ...extra
  };
}

describe("robots.txt for a list of pages (test 14)", () => {
  it("is fetched once per origin, and every page gets its verdicts while matching is quick", async () => {
    const d = deps();
    const res = await checkUrlList([...urls, "http://www.example.com/p0", "https://example.com/p1"], d);
    expect(d.asked).toEqual([SITE, "http://www.example.com", "https://example.com"]);
    expect(robots.calls).toBe(12 * PER_PAGE);
    expect(res.siteFindings.filter((f) => f.id === "robots-too-complex")).toEqual([]);
  });

  it("matching stops for the origin after the first unchecked verdict; robots-too-complex shows once, for the site", async () => {
    robots.unchecked = true;
    const res = await checkUrlList(urls, deps());
    // The first page's verdicts only.
    expect(robots.calls).toBe(PER_PAGE);
    expect(res.siteFindings.map((f) => `${f.origin} ${f.id}`)).toEqual([`${SITE} robots-too-complex`]);
    expect(res.rows.every((r) => r.findings.every((f) => f.id !== "robots-too-complex"))).toBe(true);
    expect(res.rows.every((r) => r.ai.unchecked)).toBe(true);
  });

  it(`matching stops once it has taken 2,000 ms in all for the origin, even when no verdict ran out of time`, async () => {
    expect(ROBOTS_BUDGET_MS).toBe(2000);
    // Each page's matching takes 900 ms on this clock: after three pages (2,700 ms) no more matching.
    robots.tick = 900 / PER_PAGE;
    const res = await checkUrlList(urls, deps({ clock: () => robots.now }));
    expect(robots.calls).toBe(3 * PER_PAGE);
    expect(res.siteFindings.map((f) => f.id)).toEqual(["robots-too-complex"]);
    expect(res.rows.slice(3).every((r) => r.ai.unchecked)).toBe(true);
    expect(res.rows.slice(0, 3).every((r) => !r.ai.unchecked)).toBe(true);
  });
});
