// @vitest-environment jsdom
// Step 3 of 1.1.0, P1: no skip button for a list of fewer than 10 items. The plain demo page, without a
// lang attribute: 7 headings, 2 content images, 13 links, and 9 findings, so "Show all" draws only 9.
// The long lists are in tests/skip-lists-1.1.0.test.js.
import { describe, it, expect, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

const $ = (id) => document.getElementById(id);
beforeAll(async () => {
  await loadPopup({ onpage: { lang: "" } });
  await wait(/^Page analysed/);
});

describe("no skip button for fewer than 10 items", () => {
  it("7 headings and 2 content images: none, while the 13 links have one", () => {
    for (const id of ["headings-card", "links-card", "images-card"]) $(id).open = true;
    expect($("h-tree").querySelectorAll(":scope > li")).toHaveLength(7);
    expect($("image-list").querySelectorAll(":scope > li")).toHaveLength(2);
    expect($("skip-h-tree")).toBeNull();
    expect($("skip-image-list")).toBeNull();
    expect(document.querySelectorAll(".skip-list")).toHaveLength(1);
    expect($("skip-link-items").textContent).toBe("Skip past the 13 links");
  });

  it("Fix this first: the top 8 has none, and neither has Show all when it draws 9", () => {
    expect($("findings-slot").querySelectorAll(".finding")).toHaveLength(8);
    expect($("findings-slot").querySelector(".skip-list")).toBeNull();
    expect($("findings-more").textContent).toBe("Show all 9");
    $("findings-more").click();
    expect($("finding-items").querySelectorAll(":scope > li")).toHaveLength(9);
    expect($("findings-slot").querySelector(".skip-list")).toBeNull();
  });
});
