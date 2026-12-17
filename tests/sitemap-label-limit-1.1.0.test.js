// @vitest-environment jsdom
// Browser recheck of deb492a (17 December 2026), R-D-1 (P3, also in 1.0.3): a hostile robots.txt whose one Sitemap
// line is a full address of about 480 KB. "Sitemaps listed" cuts it at 2,048 characters, but the Sitemap card, the
// report's Sitemap table and Fix this first's example named the whole path or address, 1.1 million characters. They
// name it as the card names a line that isn't a full address: cut at 200 characters with "…" (lib/technical.js
// sitemapLabel). An ordinary sitemap keeps its whole path.
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { analyzeTechnical, sitemapLabel } from "../lib/technical.js";
import { collectFindings } from "../lib/findings.js";
import { buildHtmlReport } from "../lib/export.js";

const ORIGIN = "https://shop.example";
const PAGE = `${ORIGIN}/page`;
const NOW = new Date(2026, 11, 17, 12);
const HUGE = `${ORIGIN}/${"ab\u{E0041}".repeat(80000)}`;
const page = () => ({
  url: PAGE, title: "A page title that is long enough for Google", description: "d".repeat(130), canonical: PAGE, lang: "en", viewport: "width=device-width",
  og: { image: `${ORIGIN}/i.png` }, headings: [{ level: 1, text: "Page" }], images: [], links: { details: [] }, schema: [], hreflang: [], wordCount: 400, mainContentWordCount: 400
});

/** The server check of PAGE on a site whose robots.txt names `line` as its sitemap; the sitemap answers `answer`. */
async function techWith(line, answer) {
  return analyzeTechnical(PAGE, async (requests) => requests.map((r) => {
    if (r.url === PAGE) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/html" }, text: "<!doctype html><title>Page</title><p>x</p>" };
    if (r.url === `${ORIGIN}/robots.txt`) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: `User-agent: *\nDisallow:\n\nSitemap: ${line}\n` };
    return { url: r.url, headers: {}, text: "", ok: false, status: 404, ...answer(r.url) };
  }));
}

describe("sitemapLabel", () => {
  it("names an ordinary sitemap by its whole path", () => {
    expect(sitemapLabel({ url: `${ORIGIN}/sitemap_index.xml` })).toBe("/sitemap_index.xml");
    expect(sitemapLabel({ url: `${ORIGIN}/${"s".repeat(150)}.xml` })).toBe(`/${"s".repeat(150)}.xml`);
  });

  it("names a robots.txt line as written, and no sitemap as /sitemap.xml", () => {
    expect(sitemapLabel({ line: "/sitemap.xml" })).toBe("/sitemap.xml");
    expect(sitemapLabel({ url: "not an address" })).toBe("/sitemap.xml");
    expect(sitemapLabel({})).toBe("/sitemap.xml");
    expect(sitemapLabel(null)).toBe("/sitemap.xml");
  });

  it("cuts a path longer than 200 characters with …", () => {
    const shown = sitemapLabel({ url: HUGE });
    expect([...shown].length).toBe(200);
    expect(shown.endsWith("…")).toBe(true);
    expect(shown.startsWith("/ab%F3%A0%81%81")).toBe(true);
  });
});

describe("a hostile robots.txt with one huge Sitemap address", () => {
  it("Fix this first's example and the report's Sitemap table name it cut", async () => {
    const tech = await techWith(HUGE, () => ({ status: 431 }));
    expect(tech.sitemap.url.length).toBeGreaterThan(400000);
    const finding = collectFindings({ onpage: page(), tech, now: NOW }).find((f) => f.id === "sitemap");
    expect(finding).toBeTruthy();
    expect(finding.examples).toHaveLength(1);
    expect(finding.examples[0].length).toBeLessThan(300);
    expect(finding.examples[0]).toMatch(/^https:\/\/shop\.example\/ab.*…: /u);

    const html = buildHtmlReport({ url: PAGE, onpage: page(), technical: tech, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null });
    const doc = new JSDOM(html).window.document;
    const h3 = [...doc.querySelectorAll("h3")].find((h) => h.textContent === "Sitemap");
    const key = h3.nextElementSibling.querySelector("th, td");
    expect([...key.textContent].length).toBe(200);
    expect(html.length).toBeLessThan(200000);
  });

  it("the report names a huge sitemap host cut at 80 characters, as the card does", async () => {
    // Review of the R-D-1 fix: the length can sit in the host instead of the path.
    const host = `${"a".repeat(60)}.${"b".repeat(60)}.example`;
    const technical = { status: 200, finalUrl: PAGE, redirected: false, fetchError: null, headers: {}, raw: null,
      sitemap: { ok: false, status: 431, url: `https://${host}/sitemap.xml`, host, reason: "HTTP 431" },
      robotsTxt: { ok: true, status: 200, text: "", sitemaps: [`https://${host}/sitemap.xml`], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } } };
    const doc = new JSDOM(buildHtmlReport({ url: PAGE, onpage: page(), technical, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null })).window.document;
    const h3 = [...doc.querySelectorAll("h3")].find((h) => h.textContent === "Sitemap");
    const on = h3.nextElementSibling.querySelector(".muted").textContent;
    expect(on).toBe(`on ${host.slice(0, 79)}…`);
  });

  it("the report lists every Sitemap line, as the Technical tab's note says", () => {
    const lines = Array.from({ length: 12 }, (_, i) => `${ORIGIN}/sitemap-${i + 1}.xml`);
    const technical = { status: 200, finalUrl: PAGE, redirected: false, fetchError: null, headers: {}, raw: null, sitemap: null,
      robotsTxt: { ok: true, status: 200, text: "", sitemaps: lines, pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } } };
    const doc = new JSDOM(buildHtmlReport({ url: PAGE, onpage: page(), technical, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null })).window.document;
    const h3 = [...doc.querySelectorAll("h3")].find((h) => h.textContent === "robots.txt");
    expect([...h3.nextElementSibling.nextElementSibling.querySelectorAll("li")].map((li) => li.textContent)).toEqual(lines);
  });

  it("an ordinary sitemap that fails keeps its whole address in the example", async () => {
    const tech = await techWith(`${ORIGIN}/sitemap.xml`, () => ({ status: 404 }));
    const finding = collectFindings({ onpage: page(), tech, now: NOW }).find((f) => f.id === "sitemap");
    expect(finding.examples[0]).toMatch(new RegExp(`^${ORIGIN.replace(/\./g, "\\.")}/sitemap\\.xml: `));
  });
});
