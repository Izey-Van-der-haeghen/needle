// @vitest-environment jsdom
// Step 19 of 1.1.0 (N1, speed-a11y.md tests 37 and 38, review C17): "Core Web Vitals from this visit" keeps
// what the card says. Nothing of a reading is stored or sent: no storage write holds it, no request is made
// and the worker isn't asked, and the next visit to the page asks the page again although its audit comes
// from the cache. A reading never moves the score, the verdict or Fix this first. These would pass without
// the card too, so each check is proven by a mutation: tests/popup-vitals-private-mutation-1.1.0.test.js
// and tests/popup-vitals-score-mutation-1.1.0.test.js break them in a module mock and see them fail.
import { describe, it, expect, afterAll, vi } from "vitest";
import { openPanel, measureAgain, refreshWith, awayAndBack, watchLeaks, expectNothingLeft, expectReadingNotIn, expectSameStored, storedNow, drawnOutcome, expectSameOutcome, asked, drawnLcp, GOOD, POOR } from "./helpers/vitals-popup.js";

afterAll(() => vi.restoreAllMocks());

describe("nothing of a reading is stored or sent", () => {
  it("Measure again stores nothing at all, requests nothing and doesn't ask the worker; an audit stores none of the reading", async () => {
    await openPanel(GOOD);
    // The audit itself stores its cache, its history and the panel's state: the reading is in none of it.
    const stored = await storedNow();
    expect(stored.find((w) => w.area === "local").json).toContain("repairs");
    expectReadingNotIn(stored);

    const again = watchLeaks();
    await measureAgain(POOR);
    expectNothingLeft(again.stop());
    expect(drawnLcp()).toMatch(/^5\.20 s poor/);

    // Refresh audits the page again: its own requests are the server check's, and it stores none of the reading.
    const audit = watchLeaks();
    await refreshWith(GOOD);
    const seen = audit.stop();
    expect(seen.writes.length).toBeGreaterThan(0);
    expectReadingNotIn(seen.writes);
    const afterGood = await storedNow();
    expectReadingNotIn(afterGood);
    // Under any name or shape: an audit with a poor reading stores the same as one with a good reading.
    await refreshWith(POOR);
    expectSameStored(afterGood, await storedNow());
  });

  it("the next visit to the page asks the page again, while its audit comes from the cache", async () => {
    const read = asked("GET_VITALS");
    const analysed = asked("ANALYZE_ONPAGE");
    const watch = watchLeaks();
    await awayAndBack();
    expectReadingNotIn(watch.stop().writes);
    // The other tab's page was read; this page's audit came from the cache, its reading from the page.
    expect(asked("ANALYZE_ONPAGE")).toBe(analysed + 1);
    expect(asked("GET_VITALS")).toBe(read + 2);
  });
});

describe("a reading never moves the score, the verdict or Fix this first", () => {
  it("a good and a poor reading give the same outcome", async () => {
    await refreshWith(GOOD);
    const good = drawnOutcome();
    await refreshWith(POOR);
    const poor = drawnOutcome();
    expect(drawnLcp()).toMatch(/^5\.20 s poor/);
    expectSameOutcome(good, poor);
  });
});
