// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-7): the Images card's "Check again" reads the page anew and draws
// Accessibility basics again in place. The card already kept whether it was open; now each row's list the reader
// opened ("Show the 2 links", "Show the 3 images" …) stays open too, as Fix this first keeps its open folds, so a
// reader working through a list keeps their place. A row whose list is gone has no fold to keep.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { a11yCardInnerHtml } from "../lib/views/a11y.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);
// A lazy image that hasn't loaded yet, so the Images card offers "Check again".
const lazy = { domIndex: 3, src: `${SITE}/img/ride-out.jpg`, alt: "A group ride", altMissing: false, lazy: true, loaded: false, missingDims: false,
  naturalWidth: 0, naturalHeight: 0, displayedWidth: 0, displayedHeight: 0, format: "jpg", bytes: 0, context: "main",
  isBackground: false, brokenLoad: false, aboveFold: false, lazyAboveFold: false };
const links = [{ i: 0, tag: "a", desc: "a.promo", href: `${SITE}/promo/`, context: "main" }, { i: 1, tag: "a", desc: "a.icon", href: `${SITE}/shop/`, context: "header" }];
const fields = [{ i: 0, tag: "input", desc: "input[type=email][name=email]", context: "footer" }];
const a11y = (over = {}) => ({ ...FX.onpage.a11y,
  counts: { ...FX.onpage.a11y.counts, linksNoName: 2, fieldsNoLabel: 1, ...over.counts },
  items: { ...FX.onpage.a11y.items, linksNoName: links, fieldsNoLabel: fields, ...over.items } });
const page = { ...FX.onpage, images: [...FX.onpage.images, lazy], a11y: a11y() };
const folds = (root) => Object.fromEntries([...root.querySelectorAll("details.sub")].map((d) => [d.querySelector("summary").textContent.trim(), d.open]));
const parse = (html) => { const el = document.createElement("details"); el.innerHTML = html; return el; };

describe("Accessibility basics drawn again in place", () => {
  it("draws the row folds named as open, by row, and the others closed", () => {
    const shut = folds(parse(a11yCardInnerHtml(page)));
    expect(shut).toMatchObject({ "Show the 2 links": false, "Show the form field": false });
    const kept = folds(parse(a11yCardInnerHtml(page, { open: new Set(["linksNoName"]) })));
    expect(kept).toMatchObject({ "Show the 2 links": true, "Show the form field": false });
    // A row's key is no page text, and an unknown one opens nothing.
    expect(Object.values(folds(parse(a11yCardInnerHtml(page, { open: new Set(['"><b>']) }))))).not.toContain(true);
  });
});

describe("the Images card's Check again", () => {
  it("keeps the row folds the reader opened open, and the card open", async () => {
    let answer = page;
    await loadPopup({ tabHandlers: { ANALYZE_ONPAGE: () => answer } });
    await vi.waitFor(() => expect($("a11y-card")).not.toBeNull(), { timeout: 3000 });
    await vi.waitFor(() => expect($("recheck-images")).not.toBeNull(), { timeout: 3000 });
    $("a11y-card").open = true;
    const linksFold = [...$("a11y-card").querySelectorAll("details.sub")].find((d) => /links/.test(d.querySelector("summary").textContent));
    linksFold.open = true;
    expect(folds($("a11y-card"))).toMatchObject({ "Show the 2 links": true, "Show the form field": false });
    $("recheck-images").click();
    await vi.waitFor(() => expect($("recheck-images").getAttribute("aria-disabled")).toBe("false"), { timeout: 3000 });
    await vi.waitFor(() => expect($("sr-status").textContent).not.toBe(""), { timeout: 3000 });
    expect($("a11y-card").open).toBe(true);
    expect(folds($("a11y-card"))).toMatchObject({ "Show the 2 links": true, "Show the form field": false });

    // The next reading: one link fixed, the field's label added. The links' fold stays open with its new count;
    // the field row has no list any more.
    answer = { ...page, a11y: a11y({ counts: { linksNoName: 1, fieldsNoLabel: 0 }, items: { linksNoName: [links[1]], fieldsNoLabel: [] } }) };
    $("recheck-images").click();
    await vi.waitFor(() => expect(folds($("a11y-card"))).toHaveProperty("Show the link"), { timeout: 3000 });
    expect(folds($("a11y-card"))["Show the link"]).toBe(true);
    expect(folds($("a11y-card"))).not.toHaveProperty("Show the form field");
  });
});
