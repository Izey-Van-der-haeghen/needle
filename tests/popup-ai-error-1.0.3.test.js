// @vitest-environment jsdom
// Review of 7 December 2026: a JSON-LD author url Needle didn't foresee made analyzeEEAT throw, and
// the AI tab stayed on "Checking AI search access…". That input is handled now (tests/trust-signals-
// review-1.0.3.test.js); this test is the safety net for the next one: whatever an analyser throws,
// the AI tab says the checks failed and offers Try again.
import { it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";

vi.mock("../lib/geo.js", async (importOriginal) => ({
  ...(await importOriginal()),
  analyzeCitability: () => { throw new Error("test: an analyser threw"); }
}));

it("says the AI checks failed, with Try again, when an analyser throws", async () => {
  await loadPopup();
  const panel = () => document.getElementById("panel-ai");
  await vi.waitFor(() => expect(panel().textContent).toMatch(/The AI checks failed on this page/), { timeout: 3000 });
  expect(panel().textContent).not.toMatch(/Checking AI search access/);
  expect(panel().querySelector('[data-refresh="onpage"]')?.textContent).toBe("Try again");
});
