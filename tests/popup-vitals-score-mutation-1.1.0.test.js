// @vitest-environment jsdom
// The mutation that proves the "a reading never moves the score" check of tests/popup-vitals-private-1.1.0.test.js
// can fail (PLAN step 19, review C17 test 34): here the score takes 10 points off when the last reading's LCP
// is poor, as a careless change could (lib/vitals.js passes its summary on, lib/popup-compute.js reads it).
// The drawn outcome then differs between a good and a poor reading, and the check must throw. Nothing in
// Needle is changed: the mutation lives only in this file's module mocks.
import { it, expect, vi, afterAll } from "vitest";
import { openPanel, refreshWith, drawnOutcome, expectSameOutcome, GOOD, POOR } from "./helpers/vitals-popup.js";

const last = { summary: null };
vi.doMock("../lib/vitals.js", async (importOriginal) => {
  const vitals = await importOriginal();
  return { ...vitals, summariseVitals: (reply) => (last.summary = vitals.summariseVitals(reply)) };
});
vi.doMock("../lib/popup-compute.js", async (importOriginal) => {
  const compute = await importOriginal();
  return {
    ...compute,
    computeHealthScore: (...args) => {
      const health = compute.computeHealthScore(...args);
      return last.summary?.lcp?.status?.[0] === "poor" ? { ...health, score: health.score - 10 } : health;
    }
  };
});
afterAll(() => { vi.doUnmock("../lib/vitals.js"); vi.doUnmock("../lib/popup-compute.js"); vi.restoreAllMocks(); });

it("a score that reads the reading draws another outcome for a poor one, and the check catches it", async () => {
  await openPanel(GOOD);
  await refreshWith(GOOD);
  const good = drawnOutcome();
  await refreshWith(POOR);
  const poor = drawnOutcome();
  expect(poor.score).not.toBe(good.score);
  expect(() => expectSameOutcome(good, poor)).toThrow(/^the score changed with the reading/);
});
