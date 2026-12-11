// @vitest-environment jsdom
// Step 3 of 1.1.0, P1 (fix-workflow.md section 4, with review item 16): before each list of 10 or more
// items (links, images, headings, and Fix this first after "Show all"), a button that moves keyboard focus
// to the first control after the list. W3C technique G123's test steps: the link is visible when it has
// keyboard focus, and activating it moves focus to the content right after the block. It goes beyond
// WCAG 2.4.1 (that criterion covers blocks repeated across pages), so it is never called a WCAG fix.
//
// The demo page here has 13 links, 12 headings, 12 content images and more than 10 findings. The short
// lists of the plain demo are in tests/skip-lists-short-1.1.0.test.js; the button's markup, the focus
// rule and the CSS in tests/skip-lists-lib-1.1.0.test.js.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const noAlt = FX.onpage.images.find((i) => i.altMissing);
const photo = (n) => ({ ...noAlt, domIndex: 10 + n, src: `https://www.riverside-bikes.example/img/workshop-${n}.jpg` });
const moreHeadings = ["Opening hours", "Where to find us", "Parking", "By train", "Contact"].map((text, i) => ({ level: i % 2 ? 3 : 2, text, hidden: false }));
// 12 content images (11 without an alt attribute, 1 over 100 KB), 12 headings (two H1s), the demo's 13
// links, and no viewport, lang or share image: more than 10 findings.
const onpage = { viewport: "", lang: "", og: { ...FX.onpage.og, image: "" },
  images: [...FX.onpage.images, ...Array.from({ length: 10 }, (_, n) => photo(n + 1))],
  headings: [...FX.onpage.headings, { level: 1, text: "Our other workshop", hidden: false }, ...moreHeadings.slice(0, 4)] };

const $ = (id) => document.getElementById(id);
let harness, linkCheck;
const runtime = { CHECK_LINKS: vi.fn(() => new Promise((resolve) => { linkCheck = resolve; })) };
beforeAll(async () => {
  harness = await loadPopup({ onpage, runtime, allSites: true });
  await wait(/^Page analysed/);
});

const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex]";
/** The Tab order as a reader meets it, worked out here on its own: document order, without what Tab can't reach. */
function tabStops() {
  const shown = (el) => {
    for (let d = el.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])")) {
      if (!(el.localName === "summary" && el.parentElement === d)) return false;
    }
    return true;
  };
  return [...document.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest("[hidden], [inert]") && !el.disabled
    && !(el.hasAttribute("tabindex") && Number(el.getAttribute("tabindex")) < 0) && shown(el));
}
/** Tab: focus the next stop after the focused element. */
function pressTab() {
  const stops = tabStops();
  const next = stops[stops.indexOf(document.activeElement) + 1];
  next.focus();
  return next;
}
/** A list's skip button: the last Tab stop before the list's first item, by the order above. */
function stopBefore(list) {
  const stops = tabStops();
  const first = stops.findIndex((el) => list.contains(el));
  expect(first, `a Tab stop inside #${list.id}`).toBeGreaterThan(0);
  return stops[first - 1];
}
const summaryOf = (cardId) => $(cardId).querySelector(":scope > summary");
const press = (cardSel, group, value) => document.querySelector(`${cardSel} [data-filter-group="${group}"] [data-filter-val="${value}"]`).click();

describe("a list of 10 or more links starts with a skip button (G123)", () => {
  it("'Skip past the 13 links' is the last Tab stop before the list, and its name says what it skips", () => {
    $("links-card").open = true;
    const btn = stopBefore($("link-items"));
    expect(btn.id).toBe("skip-link-items");
    expect(btn.textContent).toBe("Skip past the 13 links");
    expect(btn.dataset.skipList).toBe("link-items");
    expect($("link-items").querySelectorAll(":scope > li")).toHaveLength(13);
  });

  it("activating it moves focus to the first control after the list: the Content images summary", () => {
    $("skip-link-items").focus();
    $("skip-link-items").click();
    expect(document.activeElement).toBe(summaryOf("images-card"));
  });

  it("Enter and Space activate it: a native button, and Needle's own keys leave both alone", () => {
    const btn = $("skip-link-items");
    expect(btn.localName).toBe("button");
    expect(btn.type).toBe("button");
    expect(btn.disabled).toBe(false);
    // A button acts on Enter (keydown) and Space (keyup) unless a listener cancels the key.
    btn.focus();
    for (const [type, key] of [["keydown", "Enter"], ["keydown", " "], ["keyup", " "]]) {
      const ev = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
      btn.dispatchEvent(ev);
      expect(ev.defaultPrevented, `${type} ${JSON.stringify(key)}`).toBe(false);
    }
    expect(document.activeElement).toBe(btn);
    btn.click(); // what the browser does for that Enter or Space
    expect(document.activeElement).toBe(summaryOf("images-card"));
  });

  it("keeps keyboard focus when the link check draws the list again", async () => {
    $("check-broken").click();
    await vi.waitFor(() => expect(runtime.CHECK_LINKS).toHaveBeenCalledTimes(1));
    $("skip-link-items").focus();
    const urls = runtime.CHECK_LINKS.mock.calls[0][0].urls;
    const before = $("link-items");
    linkCheck({ data: urls.map((url) => ({ url, kind: "ok", status: 200 })) });
    await wait(/links? checked/);
    expect($("link-items")).not.toBe(before);
    expect(document.activeElement).toBe($("skip-link-items"));
  });
});

describe("headings, images and Show all findings get one too, with their own count and target", () => {
  it("headings: 'Skip past the 12 headings', then the Links summary", () => {
    $("headings-card").open = true;
    const btn = stopBefore($("h-tree"));
    expect(btn.id).toBe("skip-h-tree");
    expect(btn.textContent).toBe("Skip past the 12 headings");
    btn.focus();
    btn.click();
    expect(document.activeElement).toBe(summaryOf("links-card"));
  });

  it("images: 'Skip past the 12 images', then the Structured data summary", () => {
    $("images-card").open = true;
    const btn = stopBefore($("image-list"));
    expect(btn.id).toBe("skip-image-list");
    expect(btn.textContent).toBe("Skip past the 12 images");
    btn.focus();
    btn.click();
    expect(document.activeElement).toBe(summaryOf("schema-card"));
  });

  it("Fix this first: only Show all draws it (a filter keeps the top 8), and it leads to 'Show the top 8'", async () => {
    const more = $("findings-more");
    const all = Number(more.textContent.match(/^Show all (\d+)$/)?.[1]);
    expect(all).toBeGreaterThanOrEqual(10);
    expect($("findings-slot").querySelectorAll(".finding")).toHaveLength(8);
    expect($("skip-finding-items")).toBeNull();
    more.focus();
    more.click();
    const btn = $("skip-finding-items");
    expect(btn?.textContent).toBe(`Skip past the ${all} findings`);
    expect(stopBefore($("finding-items"))).toBe(btn);
    expect($("finding-items").querySelectorAll(":scope > li")).toHaveLength(all);
    // Show all keeps focus on its button through the redraw.
    expect(document.activeElement).toBe($("findings-more"));
    btn.focus();
    btn.click();
    expect(document.activeElement).toBe($("findings-more"));
    expect($("findings-more").textContent).toBe("Show the top 8");
  });

  it("Fix this first keeps focus on it through a redraw, and drops it with the top 8", async () => {
    const btn = $("skip-finding-items");
    btn.focus();
    const card = $("findings-card");
    await harnessRedraw();
    expect($("findings-card")).not.toBe(card);
    expect(document.activeElement).toBe($("skip-finding-items"));
    $("findings-more").click(); // Show the top 8
    expect($("skip-finding-items")).toBeNull();
  });
});

describe("a filter change keeps the count in the name current", () => {
  it("links: Internal 10 has one, External 2 has none, All has the 13 again", () => {
    press("#links-card", "kind", "internal");
    expect($("skip-link-items")?.textContent).toBe("Skip past the 10 links");
    press("#links-card", "kind", "external");
    expect($("link-items").querySelectorAll(":scope > li")).toHaveLength(2);
    expect($("skip-link-items")).toBeNull();
    press("#links-card", "kind", "all");
    expect($("skip-link-items")?.textContent).toBe("Skip past the 13 links");
  });

  it("images: No alt 11 has one, Over 100 KB 1 has none, All has the 12 again", () => {
    press("#images-card", "kind", "no-alt");
    expect($("skip-image-list")?.textContent).toBe("Skip past the 11 images");
    press("#images-card", "kind", "oversized");
    expect($("image-list").querySelectorAll(":scope > li")).toHaveLength(1);
    expect($("skip-image-list")).toBeNull();
    press("#images-card", "kind", "all");
    expect($("skip-image-list")?.textContent).toBe("Skip past the 12 images");
  });
});

describe("the keyboard path, by Tab and Enter", () => {
  it("from the last link filter, Tab reaches the skip button and Enter lands past the 13 links", () => {
    const filters = [...$("links-card").querySelectorAll(".filter-btn")];
    filters.at(-1).focus();
    expect(pressTab()).toBe($("skip-link-items"));
    document.activeElement.click(); // Enter on a button
    expect(document.activeElement).toBe(summaryOf("images-card"));
    // Shift+Tab from there would go back into the list; Tab goes on into the images card.
    expect(pressTab().closest("#images-card")).toBeTruthy();
  });

  it("when nothing focusable follows the list, focus goes to the tab panel", () => {
    // The cards after the images list, made unreachable: the list is then the panel's last block.
    const after = [...$("panel-onpage").querySelectorAll("details.card")].filter((c) => c.compareDocumentPosition($("images-card")) & Node.DOCUMENT_POSITION_PRECEDING);
    expect(after.length).toBeGreaterThan(0);
    after.forEach((c) => c.setAttribute("inert", ""));
    const rest = [...$("images-card").querySelectorAll(".card-body > *")].filter((el) => el.compareDocumentPosition($("image-list")) & Node.DOCUMENT_POSITION_PRECEDING);
    rest.forEach((el) => el.setAttribute("inert", ""));
    try {
      $("skip-image-list").focus();
      $("skip-image-list").click();
      expect(document.activeElement).toBe($("panel-onpage"));
    } finally {
      [...after, ...rest].forEach((el) => el.removeAttribute("inert"));
    }
  });
});

let rules = 300;
/** Draw Fix this first again, as a change of the image rules in Settings does. */
async function harnessRedraw() {
  const card = $("findings-card");
  await harness.storage.sync.set({ imgMaxKB: ++rules });
  await vi.waitFor(() => expect($("findings-card")).not.toBe(card));
}
