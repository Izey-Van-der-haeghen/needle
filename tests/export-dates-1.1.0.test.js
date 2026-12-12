// @vitest-environment jsdom
// Step 21 of 1.1.0 (X14) in the downloaded report: the AI section gives the trust signals, then the dates
// table (PLAN 2.6), drawn with the report's own helpers. The hostile page's dates (tests/helpers/boxes/dates.js,
// whose onpage fields reach the report too) come out as text.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildHtmlReport } from "../lib/export.js";
import { analyzeEEAT, analyzeCitability } from "../lib/geo.js";
import { collectFindings } from "../lib/findings.js";
import { hostileReport, MARK } from "./helpers/hostile-page.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const NOW = new Date(2026, 11, 12, 12);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const ARTICLE = { type: "Article", raw: { "@type": "Article", headline: "Puncture repairs", datePublished: "2026-10-30", dateModified: "2026-11-20" } };
const onpage = { ...FX.onpage, og: { ...FX.onpage.og, type: "article" }, schema: [...FX.onpage.schema, ARTICLE],
  visibleDates: [{ i: 0, datetime: "2026-11-03", text: "3 November 2026", role: "published", label: "", visible: true }], metaDates: { published: "", modified: "" } };
const report = (page) => {
  const geo = { aiAccess: { bots: [] }, eeat: analyzeEEAT(page), citability: analyzeCitability(page), llmsTxt: null, score: { score: 50, level: "warn" }, robotsKnown: true };
  const html = buildHtmlReport({ url: FX.url, onpage: page, technical: null, offpage: null, geo, health: null, verdict: null, theme: "light", version: "0.0.0",
    findings: collectFindings({ onpage: page, tech: null, geo, now: NOW }), now: NOW });
  return new DOMParser().parseFromString(html, "text/html");
};

describe("the report's dates table", () => {
  it("follows the trust signals in the AI section, before 'Easy to quote'", () => {
    const doc = report(onpage);
    const dates = doc.getElementById("dates");
    expect(dates?.closest("section")?.id).toBe("ai");
    const heads = [...doc.querySelectorAll("#ai h3")].map((h) => h.textContent);
    expect(heads.slice(heads.indexOf("Trust signals (E-E-A-T)"), heads.indexOf("Trust signals (E-E-A-T)") + 3)).toEqual(["Trust signals (E-E-A-T)", "Dates on this page", "Easy to quote"]);
    expect(word(dates.querySelector(".tag"))).toBe("1 problem");
    expect(doc.getElementById(dates.querySelector("table").getAttribute("aria-labelledby"))?.textContent).toBe("Dates on this page");
    expect([...dates.querySelectorAll("li")].map(word)).toEqual(["differs Shown on the page: 2026-11-03. Structured data: published 2026-10-30, modified 2026-11-20."]);
    // And Fix this first, from the same now.
    expect([...doc.querySelectorAll("#fix-first li")].some((li) => li.textContent.includes("1 problem with the page's dates"))).toBe(true);
  });

  it("is left out on a page that is no article and shows no date, as in the popup", () => {
    expect(report({ ...FX.onpage }).getElementById("dates")).toBeNull();
  });

  it("draws the hostile page's dates as text", async () => {
    const doc = await hostileReport();
    const dates = doc.getElementById("dates");
    expect(dates).not.toBeNull();
    expect(dates.textContent).toContain(MARK);
    expect([...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)]).toEqual([]);
  });
});
