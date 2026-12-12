// @vitest-environment jsdom
// Step 20 of 1.1.0, fix round: the Images card is drawn again when a size measurement finishes and when
// the image settings change while the side panel stays open. Neither changes what Accessibility basics
// shows (its rows read alt texts, not file sizes), so the card isn't drawn again: a reader on one of its
// crosshairs, inside an open list, keeps keyboard focus there and the list stays open. Only "Check again"
// (a new reading of the page) draws the card anew (tests/popup-a11y-recheck-1.1.0.test.js).
import { it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { A11Y_PROBLEMS } from "./fixtures/a11y-1.1.0.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);

// A loaded content image whose file size the browser didn't expose, so the Images card offers "Measure it".
const unknown = { domIndex: 9, src: `${SITE}/img/ride-out.jpg`, alt: "A group ride", altMissing: false, lazy: false, loaded: true, missingDims: false,
  naturalWidth: 1200, naturalHeight: 800, displayedWidth: 600, displayedHeight: 400, format: "jpg", bytes: 0, context: "main",
  isBackground: false, brokenLoad: false, aboveFold: false, lazyAboveFold: false };

let popup;
let release;
const held = new Promise((r) => { release = r; });

beforeAll(async () => {
  popup = await loadPopup({
    allSites: true,
    onpage: { a11y: A11Y_PROBLEMS, images: [...FX.onpage.images, unknown] },
    runtime: { FETCH_IMAGE_SIZES: async ({ urls }) => { await held; return { data: Object.fromEntries(urls.map((u) => [u, 300 * 1024])) }; } }
  });
  await vi.waitFor(() => expect($("a11y-card")).not.toBeNull(), { timeout: 3000 });
  await vi.waitFor(() => expect($("measure-images")).not.toBeNull());
});

/** Open the card's first list and put keyboard focus on its first crosshair. */
function focusFirstCrosshair() {
  const fold = $("a11y-card").querySelector("details.sub");
  fold.open = true;
  const btn = fold.querySelector("button.locate");
  btn.focus();
  expect(document.activeElement).toBe(btn);
  return btn.getAttribute("aria-label");
}
/** Keyboard focus is still on that crosshair, inside an open list of the card. */
function expectFocusKept(label) {
  const el = document.activeElement;
  expect(el.getAttribute("aria-label")).toBe(label);
  expect($("a11y-card").contains(el)).toBe(true);
  expect(el.closest("details.sub").open).toBe(true);
}

it("a size measurement that finishes keeps focus on the card's crosshair and its list open", async () => {
  $("measure-images").click();
  await vi.waitFor(() => expect($("measure-images").textContent).toMatch(/^Measuring/));
  const label = focusFirstCrosshair();
  release();
  // Every size is known: the Images card is drawn again without its "Measure it" line.
  await vi.waitFor(() => expect($("measure-images")).toBeNull());
  expectFocusKept(label);
});

it("a change of the image settings keeps focus on the card's crosshair and its list open", async () => {
  const label = focusFirstCrosshair();
  await popup.chrome.storage.sync.set({ imgMaxKB: 10 });
  // The Images card is drawn again with the new limit.
  await vi.waitFor(() => expect($("images-card").textContent).toContain("Over 10 KB"));
  expectFocusKept(label);
});
