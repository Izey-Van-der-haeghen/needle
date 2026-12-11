// @vitest-environment jsdom
// The mutation that proves tests/popup-ai-prefs-1.1.0.test.js can fail (PLAN step 5, ai-verdict test 36):
// here lib/geo.js is changed so the AI score takes 10 points off when a Content-Signal line says
// ai-train=no, as a careless change could. Then the popup draws another score with the preferences than
// without them, and the information-only comparison must fail. Nothing in Needle is changed: the mutation
// lives only in this file's module mock.
import { it, expect, vi, afterAll } from "vitest";
import { openWithPrefs, refreshWithout, drawnOutcome, expectInfoOnly } from "./helpers/ai-prefs-popup.js";

vi.doMock("../lib/geo.js", async (importOriginal) => {
  const geo = await importOriginal();
  const { readUsagePrefs } = await import("../lib/ai-prefs.js");
  return {
    ...geo,
    analyzeAIAccess: (robotsTxt, path) => ({ ...geo.analyzeAIAccess(robotsTxt, path), prefsForMutation: readUsagePrefs(robotsTxt, path) }),
    aiReadinessScore: (aiAccess, ...rest) => {
      const score = geo.aiReadinessScore(aiAccess, ...rest);
      return aiAccess.prefsForMutation?.signals.some((s) => s.values["ai-train"] === "no") ? { ...score, score: score.score - 10 } : score;
    }
  };
});
afterAll(() => { vi.doUnmock("../lib/geo.js"); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("scoring the preferences changes the drawn AI score, and the information-only check catches it", async () => {
  await openWithPrefs();
  const withPrefs = drawnOutcome();
  await refreshWithout();
  const without = drawnOutcome();
  expect(withPrefs.score).not.toBe(without.score);
  expect(() => expectInfoOnly(withPrefs, without)).toThrow();
});
