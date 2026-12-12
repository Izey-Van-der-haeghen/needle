// @vitest-environment jsdom
// Step 18 of 1.1.0, X2 (fix-workflow.md 2.1 and 2.3): the downloaded report's Fix this first names who
// usually fixes each finding and how big the fix is, under its title line, with one legend line that
// calls both Needle's own estimate. Step 2 left the report's two anchors for this (REPORT_PARTS fixInfo
// and fixInfoLegend) empty; here they draw.
import { describe, it, expect } from "vitest";
import { buildHtmlReport } from "../lib/export.js";
import { collectFindings } from "../lib/findings.js";

const NOW = new Date(2026, 11, 12, 12);
const onpage = {
  url: "https://e.com/page", title: "A good title for this page, about forty chars", description: "", canonical: "https://e.com/page", robots: "", lang: "en",
  viewport: "", og: { image: "https://e.com/og.jpg" }, twitter: {}, headings: [{ level: 1, text: "Main" }, { level: 2, text: "Sub" }],
  links: { total: 0, internal: 0, external: 0, nofollow: 0, broken: 0, byContext: {}, details: [] },
  images: Array.from({ length: 4 }, (_, i) => ({ domIndex: i, src: `https://e.com/p${i}.jpg`, alt: "", altMissing: true, displayedWidth: 400, displayedHeight: 300, context: "main" })),
  schema: [], hreflang: [], wordCount: 600, mainContentWordCount: 600, mainContentSelector: "main", textRatio: 20, externalLinkCount: 0, listCount: 0, tableCount: 0
};
const report = (findings) => new DOMParser().parseFromString(buildHtmlReport({ url: onpage.url, onpage, technical: null, geo: null, health: null, verdict: null,
  offpage: null, theme: "light", version: "0.0.0", findings, now: NOW }), "text/html");

describe("the report shows who usually fixes each finding, its size and the legend", () => {
  it("under each finding's title line, in the list's order", () => {
    const findings = collectFindings({ onpage, tech: null, now: NOW });
    const items = [...report(findings).querySelectorAll("#fix-first ol.findings > li")];
    expect(items.map((li) => [li.querySelector("strong").textContent, li.children[1].textContent])).toEqual([
      ["No viewport meta tag", "Usually fixed by a developer · Needs a release"],
      ["No meta description", "Usually fixed by the writer or editor · Quick edit"],
      ["4 images without an alt attribute", "Usually fixed by the writer or editor · Some work"]
    ]);
    expect(items.every((li) => li.children[1].matches("p.muted"))).toBe(true);
  });

  it("one legend line under the heading, which calls it Needle's own estimate", () => {
    const doc = report(collectFindings({ onpage, tech: null, now: NOW }));
    const legend = doc.querySelector("#fix-first h2").nextElementSibling;
    expect(legend.matches("p.muted")).toBe(true);
    expect(legend.textContent).toBe("Who usually fixes each finding, and its rough size, are Needle's own estimate: Quick edit is one field, tag or setting; Some work is several items or a template; Needs a release is a code or server change. When a finding is the same edit on several items, such as images, links, headings or buttons, up to 3 of them count as a quick edit.");
    expect(doc.querySelectorAll("#fix-first p").length - doc.querySelectorAll("#fix-first li p").length).toBe(1);
  });

  it("no legend when there is nothing to fix", () => {
    const doc = report([]);
    expect(doc.querySelector("#fix-first").textContent).not.toMatch(/own estimate/);
  });
});
