// @vitest-environment jsdom
// Step 21 of 1.1.0 in the real popup (X14, the spec's test 27): the demo page as an article whose shown date
// is 2 days or more from its structured data's. The AI tab's "Dates on this page" sits under the Trust
// signals rows, open, with the dates by source in a table with a caption and scope headers; Fix this first
// lists dates-conflict (low, Structured data) with a crosshair that sends the date's target to the page.
// The dates are in the past on any clock this runs on, so no rule depends on today.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const ARTICLE = { type: "Article", raw: { "@context": "https://schema.org", "@type": "Article", headline: "Puncture repairs", datePublished: "2026-10-30", dateModified: "2026-11-20T10:00:00+01:00" } };
const TARGET = { kind: "date", index: 1, datetime: "2026-11-03T09:00:00+01:00" };
let harness;

beforeAll(async () => {
  harness = await loadPopup({
    panel: true,
    activeTab: "ai",
    onpage: {
      og: { ...FX.onpage.og, type: "article" },
      schema: [...FX.onpage.schema, ARTICLE],
      visibleDates: [{ i: 1, datetime: TARGET.datetime, text: "3 November 2026", role: "published", label: "Posted", visible: true }],
      metaDates: { published: "", modified: "" }
    },
    tabHandlers: { HIGHLIGHT: () => ({ ok: true }) }
  });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  await vi.waitFor(() => expect($("dates-block")).not.toBeNull(), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

describe("the AI tab's 'Dates on this page'", () => {
  it("sits under the Trust signals rows, before 'Easy to quote', open with its problem count", () => {
    const block = $("dates-block");
    const heads = [...$("panel-ai").querySelectorAll("h3")];
    const trust = heads.find((h) => h.textContent === "Trust signals (E-E-A-T)");
    const quote = heads.find((h) => h.textContent === "Easy to quote");
    expect(trust.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.compareDocumentPosition(quote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // After the Modified date row, the last trust signal row before it.
    expect(block.previousElementSibling.querySelector(".k")?.textContent).toBeTruthy();
    expect(block.tagName).toBe("DETAILS");
    expect(block.open).toBe(true);
    expect(word(block.querySelector("summary"))).toBe("Dates on this page 1 problem");
  });

  it("draws the dates in a table with a caption and scope headers, the page's own words as text", () => {
    const table = $("dates-block").querySelector("table.data-table");
    expect(table.querySelector("caption").textContent).toBe("Published and modified dates, by where Needle found them");
    expect([...table.querySelectorAll("th")].map((th) => th.getAttribute("scope"))).toEqual(["col", "col", "col", "row", "row", "row"]);
    const rows = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()));
    expect(rows).toEqual([
      ["Shown on the page", "3 November 2026 2026-11-03", "—"],
      ["Structured data", "2026-10-30", "2026-11-20"],
      ["Meta tags (article:)", "—", "—"]
    ]);
    expect(word($("dates-block").querySelector("li"))).toBe("differs Shown on the page: 2026-11-03. Structured data: published 2026-10-30, modified 2026-11-20.");
  });
});

describe("dates-conflict in Fix this first", () => {
  const item = () => document.querySelector('#findings-slot details[data-fid="dates-conflict"]')?.closest("li.finding");

  it("is a low Structured data finding whose crosshair sends the date's target to the page", async () => {
    if (!item()) $("findings-more")?.click();
    await vi.waitFor(() => expect(item()).toBeTruthy());
    const li = item();
    expect(li.querySelector(".finding-title").textContent).toBe("1 problem with the page's dates");
    expect(word(li.querySelector(".finding-head .tag"))).toBe("Low");
    expect(li.querySelector("summary").textContent).toContain("Why and how · Structured data");
    const locate = li.querySelector("button.locate");
    expect(JSON.parse(locate.dataset.highlight)).toEqual(TARGET);
    const before = harness.tabMessages.length;
    locate.click();
    await vi.waitFor(() => expect(harness.tabMessages.slice(before).map((m) => m.msg)).toContainEqual({ type: "HIGHLIGHT", target: TARGET }));
  });
});
