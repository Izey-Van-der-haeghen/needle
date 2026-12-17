// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F-1 (P3, as the merged review's R-5). The Technical tab's
// "Sitemaps listed" and the report's list drew each robots.txt Sitemap line with its hidden characters as they are, so
// a U+202E turned the address around on screen, and a zero-width space hid in it. They are drawn as the Sitemap card
// draws such a line now: hidden characters shown escaped, as in an address. "Show robots.txt" still shows the file as
// it is. Browser recheck of 16 December 2026, R-ST-1: these lists cut a valid address longer than 200 characters with
// "…", as the Sitemap card's sentence does, so the report had the full address nowhere. The lists show a line whole
// up to 2,048 characters (lib/technical.js listedLine); the card's sentence is cut at 200 (lineAsWritten).
import { describe, it, expect, vi } from "vitest";
import { JSDOM } from "jsdom";
import { buildHtmlReport } from "../lib/export.js";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX } from "./helpers/fix-tracker.js";

const SITE = new URL(FX.url).origin;
// A line with a right-to-left override, one with a zero-width space, and one too long to show whole.
const LONG = `${SITE}/${"s".repeat(300)}.xml`;
const LINES = ["/site‮map.xml", `${SITE}/a​b.xml`, LONG];
const SHOWN = ["/site%E2%80%AEmap.xml", `${SITE}/a%E2%80%8Bb.xml`, LONG];
const ROBOTS = `User-agent: *\nDisallow:\n\n${LINES.map((l) => `Sitemap: ${l}`).join("\n")}\n`;
const HIDDEN = /[\p{Cc}\p{Cf}]/u;

describe("robots.txt Sitemap lines with hidden characters", () => {
  it("the report's list shows them escaped, and a long one whole", () => {
    const page = { url: FX.url, title: "A title", description: "", canonical: FX.url, robots: "", lang: "en", headings: [], images: [], schema: [], hreflang: [], links: { details: [] }, og: {} };
    const technical = { status: 200, finalUrl: FX.url, redirected: false, fetchError: null, headers: {}, raw: null, sitemap: null,
      robotsTxt: { ok: true, status: 200, text: ROBOTS, sitemaps: LINES, pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } } };
    const doc = new JSDOM(buildHtmlReport({ url: FX.url, onpage: page, technical, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null })).window.document;
    const h3 = [...doc.querySelectorAll("h3")].find((h) => h.textContent === "robots.txt");
    const list = h3.nextElementSibling.nextElementSibling;
    expect(list.tagName).toBe("UL");
    const items = [...list.querySelectorAll("li")].map((li) => li.textContent);
    expect(items).toEqual(SHOWN);
    expect(items.some((t) => HIDDEN.test(t))).toBe(false);
  });

  it("the Technical tab's Sitemaps listed shows them escaped; Show robots.txt shows the file as it is", async () => {
    const pages = { ...FX.pages, [`${SITE}/robots.txt`]: { status: 200, headers: { "content-type": "text/plain" }, text: ROBOTS } };
    const inTab = (requests) => requests.map((r) => {
      const p = pages[r.url];
      return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
        : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
    });
    await loadPopup({
      activeTab: "technical",
      scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
    });
    const card = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "robots.txt");
    await vi.waitFor(() => expect(card()?.querySelector("ul.plain-list.mono")).toBeTruthy(), { timeout: 5000 });
    const items = [...card().querySelectorAll("ul.plain-list.mono li")].map((li) => li.textContent);
    expect(items).toEqual(SHOWN);
    expect(items.some((t) => HIDDEN.test(t))).toBe(false);
    expect(card().querySelector("pre.code").textContent).toContain("Sitemap: /site‮map.xml");
    // Three lines: all listed, so no "…and N more" (tests/popup-sitemaps-listed-more-1.1.0.test.js).
    expect(card().querySelector("ul.plain-list.mono").nextElementSibling?.tagName).not.toBe("P");
  });
});
