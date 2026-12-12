// Step 15 of 1.1.0 (C4), review: after "Compare with this page", Compare's Google positions come from the SERP
// tab's search, which may be another country, language or device than Compare's own desktop search. The
// screen says which ("From your Google search: Belgium · Dutch · mobile, …"); Copy and Download say it too,
// in the position row's name, so a pasted table doesn't pass a mobile search in Belgium off as Compare's own.
import { describe, it, expect } from "vitest";
import { buildCompareCsv, buildCompareMd } from "../lib/compare-export.js";

const page = (url, title) => ({ url, title, description: "", canonical: "", robots: "", lang: "nl", h1s: [title], h1Count: 1, h2Count: 0, h3Count: 0, wordCount: 10, links: 1, images: 0, imagesWithoutAlt: 0, schemaTypes: [] });
const sources = [
  { isMe: true, label: "You", serpPosition: 3, data: page("https://www.riverside-bikes.example/repairs/", "Repairs") },
  { isMe: false, label: "Competitor 1", serpPosition: 1, data: page("https://www.rival.example/repairs/", "Rival") }
];
const serpData = { organic: [] };
const KEYWORD = "bike repairs riverside";
const positionRow = (lines) => lines.find((l) => l.includes("SERP position"));

describe("the export's position row, when the positions come from the SERP tab's search", () => {
  it("names that search in Markdown and CSV, without an age that would go stale in a pasted table", () => {
    const md = buildCompareMd(sources, serpData, KEYWORD, { search: "Belgium · Dutch · mobile" }).split("\n");
    expect(positionRow(md)).toBe('| SERP position for "bike repairs riverside" (your Google search: Belgium · Dutch · mobile) | #3 | #1 |');
    const csv = buildCompareCsv(sources, serpData, KEYWORD, { search: "Belgium · Dutch · mobile" }).split("\r\n");
    expect(positionRow(csv)).toBe('"SERP position for ""bike repairs riverside"" (your Google search: Belgium · Dutch · mobile)",#3,#1');
    const excel = buildCompareCsv(sources, serpData, KEYWORD, { forExcel: true, separator: ";", search: "Belgium · Dutch · mobile" }).split("\r\n");
    expect(positionRow(excel)).toBe('"SERP position for ""bike repairs riverside"" (your Google search: Belgium · Dutch · mobile)";#3;#1');
  });

  it("stays as it was for Compare's own search", () => {
    expect(positionRow(buildCompareMd(sources, serpData, KEYWORD).split("\n"))).toBe('| SERP position for "bike repairs riverside" | #3 | #1 |');
    expect(positionRow(buildCompareCsv(sources, serpData, KEYWORD).split("\r\n"))).toBe('"SERP position for ""bike repairs riverside""",#3,#1');
  });

  it("keeps a search name with Markdown or a formula in it as text", () => {
    const md = buildCompareMd(sources, serpData, KEYWORD, { search: "<img src=x> | 9999 · xx" }).split("\n");
    expect(positionRow(md)).toBe('| SERP position for "bike repairs riverside" (your Google search: &lt;img src=x> \\| 9999 · xx) | #3 | #1 |');
  });
});
