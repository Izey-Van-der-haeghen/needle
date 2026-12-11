// Step 5 of 1.1.0, X9: when robots.txt is too complex to check in time for the __usage_ai-training group,
// the usage preferences say "not checked" and never "no rule in the group matches this page". A real file
// that does this only for that group would rest on the matching deadline, a wall-clock limit; so
// lib/robots.js answers as it does when time runs out, for that group only (as
// tests/ai-verdict-unchecked-1.1.0.test.js does for the Gemini row).
import { it, expect, vi } from "vitest";

vi.mock("../lib/robots.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, isAllowedByRobots: (text, path, ua, ...rest) => (ua === "__usage_ai-training" ? { allowed: null, rule: null, unchecked: true } : real.isAllowedByRobots(text, path, ua, ...rest)) };
});

it("the training group too complex to check: not checked, in the model and in the words", async () => {
  const { readUsagePrefs, usagePrefsText } = await import("../lib/ai-prefs.js");
  const p = readUsagePrefs({ ok: true, status: 200, text: "User-agent: __usage_ai-training\nDisallow: /\n\nUser-agent: *\nAllow: /\n" }, "/page");
  expect(p.training).toEqual({ stated: true, allowed: null, rule: null, unchecked: true });
  const t = usagePrefsText(p);
  expect(t.training).toMatchObject({ value: "not checked: robots.txt is too complex to check fully for __usage_ai-training", rule: null });
  expect(t.empty).toBe(null);
});
