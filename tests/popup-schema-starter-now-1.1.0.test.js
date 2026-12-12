// @vitest-environment jsdom
// Step 27d of 1.1.0 (review of seam review 2's reading-1 fix): the Article starter reads "after today" from a
// clock (lib/dates.js afterToday), and Copy builds the starter again at the click. Both use the moment the
// starter was drawn, so a panel left open past midnight copies the block it shows, not another one.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const copied = [];

beforeAll(async () => {
  // Drawn at noon on 12 December 2026: a date two days ahead is after today.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 12, 12));
  await loadPopup({
    onpage: {
      schemaSignals: { ...FX.onpage.schemaSignals, hasArticleTag: true, hasAuthorByline: true, hasPublishDate: true },
      authorByline: "By Sam Rivers", bylineHidden: false,
      visibleDates: [{ i: 0, datetime: "2026-12-14", text: "14 December 2026", role: "unknown", label: "", visible: true, itemprop: false }]
    }
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it("Copy after midnight writes the starter as it was drawn, not one built on the next day's clock", async () => {
  const article = [...document.querySelectorAll("#schema-card details.starter")].find((d) => d.dataset.suggestion === "Article");
  const shown = article.querySelector("pre.code").textContent;
  expect(shown).toContain('"datePublished": "REPLACE: ');
  // The next day, 14 December is only one day ahead: built again now, the date would be filled.
  vi.setSystemTime(new Date(2026, 11, 13, 12));
  $("copy-toast")?.remove();
  article.querySelector("button.copy-btn").click();
  await vi.waitFor(() => expect($("copy-toast")?.classList.contains("visible")).toBe(true));
  expect($("copy-toast").textContent).toBe("Starter copied: fill in the REPLACE values, then test it");
  expect(copied.at(-1)).toBe(shown);
});
