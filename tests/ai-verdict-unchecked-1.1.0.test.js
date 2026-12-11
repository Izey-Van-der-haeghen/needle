// Step 4 of 1.1.0, C1: when robots.txt is too complex to check in time for the __usage_ai-training group,
// the Gemini row says so (spec 4.1, test 16). A real file that does this only for that group would rest
// on the matching deadline, a wall-clock limit; so lib/robots.js answers as it does when time runs out,
// for that group only, and every other bot is matched as usual.
import { it, expect, vi } from "vitest";

vi.mock("../lib/robots.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, isAllowedByRobots: (text, path, ua, ...rest) => (ua === "__usage_ai-training" ? { allowed: null, rule: null, unchecked: true } : real.isAllowedByRobots(text, path, ua, ...rest)) };
});

const PATH = "/page";

it("Gemini: the training group too complex to check gives unknown, naming the group", async () => {
  const { isAllowedByRobots } = await import("../lib/robots.js");
  const { analyzeAIAccess } = await import("../lib/geo.js");
  const { aiProductVerdicts } = await import("../lib/ai-verdict.js");
  const text = "User-agent: __usage_ai-training\nDisallow: /\n\nUser-agent: *\nAllow: /\n";
  const robotsTxt = { ok: true, status: 200, text, sitemaps: [], pathAllowed: isAllowedByRobots(text, PATH, "googlebot"), bingAllowed: isAllowedByRobots(text, PATH, "bingbot", "msnbot") };
  const tech = { status: 200, finalUrl: "https://e.com/page", redirected: false, headers: {}, robotsTxt, raw: { robots: "", challenge: false } };
  const v = aiProductVerdicts({ onpage: { robots: "" }, tech, aiAccess: analyzeAIAccess(robotsTxt, PATH), path: PATH, now: new Date(2026, 11, 7, 12) });
  const gemini = v.products.find((p) => p.id === "gemini");
  expect(gemini).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: "robots.txt is too complex to check fully for __usage_ai-training." }] });
  // The other rows don't read the group.
  expect(v.products.filter((p) => p.status !== "may").map((p) => p.id)).toEqual(["gemini"]);
});
