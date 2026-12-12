// @vitest-environment jsdom
// The popup's hostile visit draws every finding in Fix this first, not only the top 8: boxes/ai-products.js's
// robots.txt group adds a high finding, which pushed "1 heading skips a level" out of the top 8. Its example
// is the only one in the visit that goes through exampleHtml's heading branch (pageText). With that branch
// broken on purpose, tests/popup-hostile-page.test.js's first check (before its refresh) must make an element.
import { it, expect, vi, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, visitEverything, injected } from "./helpers/hostile-page.js";

vi.mock("../lib/popup-helpers.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, exampleHtml: (example, target) => (target?.kind === "heading" ? String(example) : real.exampleHtml(example, target)) };
});

afterAll(() => vi.unstubAllGlobals());

it("draws every finding in the hostile visit, so a heading example drawn as HTML is caught before any refresh", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  await loadPopup(hostileOptions());
  await vi.waitFor(() => expect(document.querySelector("#verdict-slot .health")?.textContent).toMatch(/\d+\/100/), { timeout: 3000 });
  await visitEverything();
  const slot = document.getElementById("findings-slot");
  expect(slot.textContent).toContain("heading skips a level");
  expect(injected().filter((el) => slot.contains(el)).length).toBeGreaterThan(0);
});
