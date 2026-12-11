// @vitest-environment jsdom
// Step 3 of 1.1.0, P1: the skip button before a list counts what the list draws (fix-workflow.md 4.1:
// "The count is the drawn count"). The Links list stops at 200, so a page with 250 links gets
// "Skip past the 200 links" above "First 200 of 250 links.", never "Skip past the 250 links".
// The image list's cap of 100 is in tests/fix-logic-images-cap.test.js.
import { it, expect } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

// 250 internal links in the main content, each with its own address.
const details = Array.from({ length: 250 }, (_, i) => ({
  index: i, href: `https://www.riverside-bikes.example/bikes/model-${i}/`, text: `Model ${i}`,
  internal: true, external: false, nofollow: false, ugc: false, sponsored: false, broken: false, context: "main"
}));
const links = { internal: 250, external: 0, nofollow: 0, broken: 0, total: 250,
  byContext: { header: 0, nav: 0, breadcrumb: 0, main: 250, sidebar: 0, footer: 0, other: 0 }, details };

it("a page with 250 links: 'Skip past the 200 links', the 200 the list draws", async () => {
  await loadPopup({ onpage: { links } });
  await wait(/^Page analysed/);
  const $ = (id) => document.getElementById(id);
  $("links-card").open = true;
  const note = () => [...$("links-card").querySelectorAll("p.muted")].map((p) => p.textContent.trim()).find((t) => /^First 200/.test(t));

  expect($("link-items").querySelectorAll(":scope > li")).toHaveLength(200);
  expect(note()).toBe("First 200 of 250 links.");
  expect($("skip-link-items")?.textContent).toBe("Skip past the 200 links");

  // A filter that keeps all 250 draws the same 200, and the name stays with them.
  document.querySelector('#links-card [data-filter-group="kind"] [data-filter-val="internal"]').click();
  expect($("link-items").querySelectorAll(":scope > li")).toHaveLength(200);
  expect(note()).toBe("First 200 of 250 links.");
  expect($("skip-link-items")?.textContent).toBe("Skip past the 200 links");
});
