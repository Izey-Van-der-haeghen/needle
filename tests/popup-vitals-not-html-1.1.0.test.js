// @vitest-environment jsdom
// Step 19 of 1.1.0 (N1, speed-a11y.md 1.2, "Not an HTML page: 'Needs an HTML page.'"): on a text file, an
// XML sitemap or an image Needle doesn't audit the page, so the speed card doesn't read it either. It says
// so, and Measure again can't be pressed: it would show a largest element for a file Needle says it
// doesn't audit.
import { it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";

const $ = (id) => document.getElementById(id);

it("a page that isn't HTML: \"Needs an HTML page.\", Measure again can't be pressed, and the page isn't asked", async () => {
  const harness = await loadPopup({ onpage: { contentType: "text/plain" } });
  await vi.waitFor(() => expect($("panel-onpage").textContent).toMatch(/isn't an HTML page/i), { timeout: 3000 });
  await settle();
  expect($("vitals-result").textContent.trim()).toBe("Needs an HTML page.");
  expect($("vitals-measure").disabled).toBe(true);
  $("vitals-measure").click();
  await settle();
  expect(harness.tabMessages.filter((m) => m.msg.type === "GET_VITALS")).toHaveLength(0);
  expect($("vitals-result").querySelector(".row")).toBeNull();
});
