// @vitest-environment jsdom
// Step 20 of 1.1.0, review round: the Images card's "Check again" reads the page again, and content.js
// then numbers its images and its accessibility items anew. The popup takes the new accessibility answer
// with the new images, so the image link counted once under img-alt (C10) stays counted once, Fix this
// first and the Accessibility basics card agree, and a crosshair names an element of the new reading.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };

// A lazy image that hasn't loaded yet, so the Images card offers "Check again".
const lazy = { domIndex: 3, src: `${SITE}/img/ride-out.jpg`, alt: "A group ride", altMissing: false, lazy: true, loaded: false, missingDims: false,
  naturalWidth: 0, naturalHeight: 0, displayedWidth: 0, displayedHeight: 0, format: "jpg", bytes: 0, context: "main",
  isBackground: false, brokenLoad: false, aboveFold: false, lazyAboveFold: false };
// The photo without alt (IMG_4821.jpg) sits in a link with nothing else: one problem, under img-alt (C10).
const a11yFor = (photo, linkIndex) => ({
  ...FX.onpage.a11y,
  counts: { ...FX.onpage.a11y.counts, linksNoName: 1 },
  items: { ...FX.onpage.a11y.items, linksNoName: [{ i: linkIndex, tag: "a", desc: "a.card", href: `${SITE}/workshop/`, imgs: [photo], context: "main" }] },
  imageLinks: [[photo]]
});
const first = { ...FX.onpage, images: [...FX.onpage.images, lazy], a11y: a11yFor(2, 0) };
// The second reading: a banner image above the others and a nameless link before the card's, so every index moves up by one.
const banner = { ...FX.onpage.images[1], domIndex: 0, src: `${SITE}/img/banner.jpg`, alt: "Spring service week", lazy: false, loaded: true };
const second = {
  ...FX.onpage,
  images: [banner, ...[...FX.onpage.images, lazy].map((i) => ({ ...i, domIndex: i.domIndex + 1 }))],
  a11y: { ...a11yFor(3, 1), counts: { ...FX.onpage.a11y.counts, linksNoName: 2 },
    items: { ...FX.onpage.a11y.items, linksNoName: [{ i: 0, tag: "a", desc: "a.promo", href: `${SITE}/promo/`, context: "main" }, ...a11yFor(3, 1).items.linksNoName] } }
};

let answer = first;
const titles = () => [...document.querySelectorAll("#findings-slot .finding-title")].map((t) => t.textContent);
const linksRow = () => [...$("a11y-card").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === "Links without text");

it("Check again takes the new accessibility answer with the new images: the image link stays under img-alt, and the card follows", async () => {
  const harness = await loadPopup({ tabHandlers: { ANALYZE_ONPAGE: () => answer } });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  if (!$("findings-slot").querySelector(".finding-title")) throw new Error("no findings drawn");
  if ($("findings-more")) $("findings-more").click();
  await vi.waitFor(() => expect(titles()).toContain("1 image without an alt attribute"));
  expect(titles().filter((t) => /without text/.test(t))).toEqual([]);
  expect(words(linksRow().querySelector(".v"))).toBe("none 13 checked");

  answer = second;
  $("recheck-images").click();
  await vi.waitFor(() => expect(words(linksRow().querySelector(".v"))).toBe("1 of 13"));
  // One new nameless link: the photo's link is still counted once, under img-alt.
  expect(titles()).toContain("1 image without an alt attribute");
  expect(titles()).toContain("1 link without text");
  expect(words($("a11y-card").querySelector("summary .tag"))).toBe("2 problems");
  // The card's crosshair names the new reading's element.
  const sent = harness.tabMessages.length;
  $("a11y-card").querySelector('button.locate[aria-label="Show this link on the page: a.promo"]').click();
  await vi.waitFor(() => expect(harness.tabMessages.slice(sent).map((m) => m.msg.type)).toContain("HIGHLIGHT"));
  expect(harness.tabMessages.slice(sent).find((m) => m.msg.type === "HIGHLIGHT").msg.target).toEqual({ kind: "a11y", index: 0, tag: "a", desc: "a.promo" });
});
