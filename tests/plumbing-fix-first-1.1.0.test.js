// @vitest-environment jsdom
// Step 2 of 1.1.0, shared plumbing in Fix this first. The card is drawn again whenever a check answers
// (the server check, the AI checks, the link check, a change of the image rules in Settings), and the
// filters, the fix tracker and the per-finding prompts of later steps redraw it on a key press. So:
//   - every control keeps keyboard focus through a redraw (rerender gives focus back by id), and every
//     fold the reader opened stays open (data-fid);
//   - "Show N on page" names its finding by ID, not by its place in the list, which a filter changes.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
// The demo page, noindex (so some findings are left out), with enough findings for "Show all" and three
// findings that each have several places on the page: three photos without an alt attribute, two H1s,
// and two links with an empty href (the last of them comes after the top 8).
const noAlt = FX.onpage.images.find((i) => i.altMissing);
const photo = (n) => ({ ...noAlt, domIndex: 10 + n, src: `https://www.riverside-bikes.example/img/photo-${n}.jpg` });
const h1 = FX.onpage.headings.find((h) => h.level === 1);
const emptyLink = FX.onpage.links.details.find((l) => l.broken);
const onpage = { robots: "noindex", viewport: "", lang: "", images: [...FX.onpage.images, photo(1), photo(2)], og: { ...FX.onpage.og, image: "" },
  headings: [...FX.onpage.headings, { ...h1, text: "Our other workshop" }],
  links: { ...FX.onpage.links, details: [...FX.onpage.links.details, { ...emptyLink, index: 98, text: "More" }] } };

const $ = (id) => document.getElementById(id);
let harness;
beforeAll(async () => {
  harness = await loadPopup({ onpage, tabHandlers: { HIGHLIGHT_ISSUES: ({ items }) => ({ shown: items.length, hidden: 0, missing: 0 }) } });
  await wait(/^Page analysed/);
});

let rules = 300;
/** Draw Fix this first again, as a change of the image rules in Settings does; wait until it is a new card. */
async function redraw() {
  const card = $("findings-card");
  await harness.storage.sync.set({ imgMaxKB: ++rules });
  await vi.waitFor(() => expect($("findings-card")).not.toBe(card));
}

/** Every control a keyboard reaches in Fix this first: summaries of folds, buttons, links. */
const controls = () => [...$("findings-slot").querySelectorAll("summary, button, a[href], [tabindex]:not([tabindex='-1'])")]
  .filter((el) => !el.closest("details:not([open]) > :not(summary)"));
const nameOf = (el) => `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 40)}"`;

describe("Fix this first keeps keyboard focus and open folds through a redraw", () => {
  it("every control keeps focus when the card is drawn again", async () => {
    $("findings-more").click(); // Show all: every finding's controls are in the card
    const lost = [];
    // By id: each redraw replaces every element of the card.
    for (const [id, name] of controls().map((el) => [el.id, nameOf(el)])) {
      if (!id) { lost.push(`${name} has no id`); continue; }
      const el = $(id);
      el.focus();
      expect(document.activeElement, name).toBe(el);
      await redraw();
      if (document.activeElement?.id !== id) lost.push(`${name} → ${document.activeElement?.id || document.activeElement?.tagName}`);
    }
    expect(lost).toEqual([]);
  });

  it("the folds a reader opened by keyboard stay open, focus included", async () => {
    const leftOut = [...$("findings-slot").querySelectorAll("details.sub > summary")].find((s) => /^Show the \d+ left out$/.test(s.textContent));
    const why = $("why-img-alt");
    for (const summary of [leftOut, why]) {
      summary.focus();
      summary.click(); // Enter on a summary opens its fold
      expect(summary.parentElement.open, nameOf(summary)).toBe(true);
    }
    await redraw();
    const again = [...$("findings-slot").querySelectorAll("details.sub > summary")].find((s) => /^Show the \d+ left out$/.test(s.textContent));
    expect(again.parentElement.open).toBe(true);
    expect($("why-img-alt").parentElement.open).toBe(true);
    expect(document.activeElement).toBe($("why-img-alt"));
    // The left-out fold too, with focus on its summary.
    again.focus();
    await redraw();
    const third = [...$("findings-slot").querySelectorAll("details.sub > summary")].find((s) => /^Show the \d+ left out$/.test(s.textContent));
    expect(third.parentElement.open).toBe(true);
    expect(document.activeElement).toBe(third);
  });
});

describe('"Show N on page" names its finding by ID', () => {
  it("carries the finding's ID and marks that finding's elements", async () => {
    const btn = $("show-img-alt");
    expect(btn.textContent).toBe("Show 3 on page");
    expect(btn.dataset.findingShow).toBe("img-alt");
    const sent = harness.tabMessages.length;
    btn.click();
    await vi.waitFor(() => expect(harness.tabMessages.slice(sent).some((m) => m.msg.type === "HIGHLIGHT_ISSUES")).toBe(true));
    const { items } = harness.tabMessages.slice(sent).find((m) => m.msg.type === "HIGHLIGHT_ISSUES").msg;
    expect(items.map((i) => i.target.src)).toEqual([noAlt.src, photo(1).src, photo(2).src]);
    expect(new Set(items.map((i) => i.label))).toEqual(new Set(["images without an alt attribute"]));
  });

  /** Press a "Show N on page" button and resolve to the targets Needle asks the page to mark. */
  async function marked(btn) {
    const sent = harness.tabMessages.length;
    btn.click();
    await vi.waitFor(() => expect(harness.tabMessages.slice(sent).some((m) => m.msg.type === "HIGHLIGHT_ISSUES")).toBe(true));
    return harness.tabMessages.slice(sent).find((m) => m.msg.type === "HIGHLIGHT_ISSUES").msg.items.map((i) => i.target);
  }

  it("marks the elements of the finding pressed, whichever of several it is, after the top 8 too", async () => {
    if ($("findings-more").textContent.startsWith("Show all")) $("findings-more").click();
    const titles = [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id.replace(/^ft-/, ""));
    // Three findings with "Show N on page": img-alt first, then h1-multiple, then link-empty after the top 8.
    const several = [...$("findings-slot").querySelectorAll("[data-finding-show]")].map((b) => b.dataset.findingShow);
    expect(several).toEqual(["img-alt", "h1-multiple", "link-empty"]);
    expect(titles.indexOf("link-empty")).toBeGreaterThanOrEqual(8);
    expect((await marked($("show-h1-multiple"))).map((t) => t.text)).toEqual([h1.text, "Our other workshop"]);
    expect((await marked($("show-link-empty"))).map((t) => [t.kind, t.index])).toEqual([["link", emptyLink.index], ["link", 98]]);
  });

  it("finds it by ID wherever the list draws it, as a filter will (step 18)", async () => {
    // Drawn first, while it is the 9th finding of the whole list.
    const list = $("findings-slot").querySelector("ol.finding-list");
    list.prepend($("show-link-empty").closest("li"));
    expect(list.firstElementChild.contains($("show-link-empty"))).toBe(true);
    expect((await marked($("show-link-empty"))).map((t) => [t.kind, t.index])).toEqual([["link", emptyLink.index], ["link", 98]]);
  });
});
