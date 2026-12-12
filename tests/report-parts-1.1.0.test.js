// @vitest-environment jsdom
// Step 2 of 1.1.0: the report's anchors (lib/export.js REPORT_PARTS). Each 1.1.0 feature fills in its own
// part, which the template calls from one line at its place in PLAN 2.6's order, so features never edit
// the same lines of the report. This proves every anchor is wired where the order says, that each part
// gets the report's own helpers, and that each part is empty until its step.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildHtmlReport, REPORT_PARTS } from "../lib/export.js";
import { collectFindings } from "../lib/findings.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const NOW = new Date(2026, 11, 11, 12);
const technical = { status: 200, finalUrl: FX.url, redirected: false, headers: { "content-type": "text/html" }, robotsTxt: { ok: true, sitemaps: [], pathAllowed: { allowed: true } }, sitemap: { ok: true, url: `${new URL(FX.url).origin}/sitemap.xml`, urlCount: 3 } };
const input = () => ({ url: FX.url, onpage: FX.onpage, technical, offpage: { psi: null, psiError: null, dfs: null, dfsError: null }, geo: null, health: null, verdict: null,
  theme: "light", version: "0.0.0", findings: collectFindings({ onpage: FX.onpage, tech: technical, now: NOW }), now: NOW });
const report = (i = input()) => new DOMParser().parseFromString(buildHtmlReport(i), "text/html");

const ORDER = ["fixTracker", "fixInfoLegend", "fixInfo", "titleInGoogleRows", "serpPreviewRows", "a11y", "refreshRows", "missingPageRows", "crawlerView", "sitemapNote", "platform", "thisVisit"];
const saved = { ...REPORT_PARTS };
afterEach(() => Object.assign(REPORT_PARTS, saved));

describe("the report's 1.1.0 anchors (REPORT_PARTS)", () => {
  it("has one part per feature, in PLAN 2.6's order, each empty until its step", () => {
    expect(Object.keys(REPORT_PARTS)).toEqual(ORDER);
    const i = input();
    // Built: X2's owner and size (step 18, tests/export-owner-1.1.0.test.js), X5's refresh rows and N4's
    // Platform section (step 8, tests/meta-refresh-1.1.0.test.js), N2's Accessibility basics section (step 20,
    // tests/views-a11y-1.1.0.test.js), N1's This visit (step 19, tests/views-vitals-1.1.0.test.js), X19's
    // missing-page row (step 12, tests/views-missing-page-1.1.0.test.js), which stays empty until the check ran,
    // as here. A part whose feature draws from the page alone has rows on every page; its own tests cover it
    // (serpPreviewRows: tests/site-name-preview-1.1.0.test.js).
    const BUILT = ["fixInfoLegend", "fixInfo", "a11y", "refreshRows", "platform", "serpPreviewRows", "thisVisit", "missingPageRows"];
    for (const k of ORDER.filter((p) => !BUILT.includes(p))) expect(REPORT_PARTS[k](i, {}, i.findings[0]), k).toEqual(/Rows$/.test(k) ? [] : "");
  });

  it("calls each part once per report (fixInfo once per finding) with the report's input, and puts it at its place", () => {
    const calls = {};
    const html = (k) => (i, h, f) => {
      calls[k] = (calls[k] || 0) + 1;
      expect(i.url).toBe(FX.url);
      expect(Object.keys(h)).toEqual(["esc", "tag", "kvTable"]);
      return `<p data-part="${k}">${k}${f ? `:${f.id}` : ""}</p>`;
    };
    for (const k of ORDER) REPORT_PARTS[k] = /Rows$/.test(k) ? (i) => { calls[k] = (calls[k] || 0) + 1; expect(i.url).toBe(FX.url); return [[`row ${k}`, `<span data-part="${k}">${k}</span>`]]; } : html(k);
    // X18's words follow the sitemap row's status, in that row.
    REPORT_PARTS.sitemapNote = () => { calls.sitemapNote = (calls.sitemapNote || 0) + 1; return ' <span data-part="sitemapNote">(compressed)</span>'; };
    // Accessibility basics is a section of its own.
    REPORT_PARTS.a11y = () => { calls.a11y = (calls.a11y || 0) + 1; return '<section id="a11y"><h2>Accessibility basics</h2><p data-part="a11y">a11y</p></section>'; };
    const i = input();
    const doc = report(i);
    const where = (k) => doc.querySelector(`[data-part="${k}"]`);
    const sectionOf = (k) => where(k)?.closest("section")?.id;

    expect(calls).toEqual({ ...Object.fromEntries(ORDER.map((k) => [k, 1])), fixInfo: i.findings.length });
    // Fix this first: the tracker and the legend under the heading, and who fixes it under each finding's title.
    expect(sectionOf("fixTracker")).toBe("fix-first");
    expect(sectionOf("fixInfoLegend")).toBe("fix-first");
    const items = doc.querySelectorAll("#fix-first ol.findings > li");
    expect([...items].map((li) => li.querySelector('[data-part="fixInfo"]')?.textContent)).toEqual(i.findings.map((f) => `fixInfo:${f.id}`));
    expect(items[0].children[1].dataset.part).toBe("fixInfo");
    // On-page: Title in Google's row, then the preview's (site name, favicon address), in the meta table
    // under the Title and Description rows (serp-writers.md: rows, so the report loads no new image).
    const metaTable = doc.querySelector("#meta table");
    expect(where("titleInGoogleRows").closest("table")).toBe(metaTable);
    expect(where("serpPreviewRows").closest("table")).toBe(metaTable);
    expect([...metaTable.querySelectorAll("th")].map((th) => th.textContent).slice(0, 4))
      .toEqual(["Title", "Description", "row titleInGoogleRows", "row serpPreviewRows"]);
    // Accessibility basics: its own section after On-page, before AI and Technical, in the contents too.
    const ids = [...doc.querySelectorAll("main > section")].map((s) => s.id);
    expect(ids.indexOf("a11y")).toBe(ids.indexOf("social") + 1);
    expect([...doc.querySelectorAll("nav.toc a")].map((a) => a.getAttribute("href"))).toContain("#a11y");
    // Technical: the server answer's rows, then Crawler view, the sitemap rows, and Platform last.
    expect(sectionOf("refreshRows")).toBe("technical");
    expect(sectionOf("missingPageRows")).toBe("technical");
    expect(where("refreshRows").closest("table")).toBe(where("missingPageRows").closest("table"));
    expect(sectionOf("crawlerView")).toBe("technical");
    const sitemapRow = where("sitemapNote").closest("tr");
    expect(sitemapRow.closest("table").previousElementSibling.textContent).toBe("Sitemap");
    expect(sitemapRow.querySelector("td").textContent).toBe("✓ valid (compressed)");
    const technicalParts = [...doc.querySelectorAll("#technical [data-part]")].map((el) => el.dataset.part);
    expect(technicalParts).toEqual(["refreshRows", "missingPageRows", "crawlerView", "sitemapNote", "platform"]);
    // Speed: This visit first.
    expect(doc.querySelector("#offpage h2").nextElementSibling.dataset.part).toBe("thisVisit");
    // In the document's order, as PLAN 2.6 lists them.
    const order = [...doc.querySelectorAll("[data-part]")].map((el) => el.dataset.part).filter((k, n, a) => a.indexOf(k) === n);
    expect(order).toEqual(ORDER);
  });

  it("gives each part the report's own helpers, so a part in its feature's module draws as the report does", () => {
    const PAYLOAD = `"'><img src=x onerror=1 data-needle-xss>`;
    REPORT_PARTS.platform = (i, { esc, tag, kvTable }) => `<div data-part="platform">${kvTable([["Generator", `${tag("found", "good")} ${esc(PAYLOAD)}`]])}</div>`;
    const doc = report();
    const cell = doc.querySelector('[data-part="platform"] td');
    // The status word and its symbol, marked up like the report's own robots.txt row (not the popup's tag()).
    const robotsStatus = [...doc.querySelectorAll("#technical th")].find((th) => th.textContent === "Status").nextElementSibling;
    expect(robotsStatus.innerHTML).toBe('<span class="tag good"><span aria-hidden="true">✓</span> found</span>');
    expect(cell.querySelector(".tag").outerHTML).toBe(robotsStatus.innerHTML);
    expect(cell.textContent).toBe(`✓ found ${PAYLOAD}`);
    expect(doc.querySelectorAll("[data-needle-xss]")).toHaveLength(0);
  });
});
