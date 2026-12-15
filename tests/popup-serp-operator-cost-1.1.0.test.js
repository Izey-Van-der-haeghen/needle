// @vitest-environment jsdom
// Final check of 1.1.0, GAP-3: the price shown before a Google search. DataForSEO bills a keyword with a search
// operator, such as site: or intitle:, at 5 times the price (its documentation of the keyword field of
// serp/google/organic/live/advanced, and its pricing page: Live mode $0.002 per SERP, depth 20 is two SERPs, "x5
// base price per operator used"; checked 15 December 2026). Needle said "about $0.004" for every keyword and
// showed the real cost only after the charge. Now the SERP tab and Compare's keyword say the price of the keyword
// as typed (or restored, or handed over from the SERP tab), and Settings says what an operator costs. -site:
// costs nothing extra (DataForSEO's Help Center: "you can use the '-site:' parameter with no extra charge").
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const $ = (id) => document.getElementById(id);
/** The cost next to "Search Google". */
const serpCost = () => $("run-serp").parentElement.querySelector(".cost").textContent.trim();
const compareCost = () => $("compare-keyword").closest("label").querySelector("[data-serp-cost]").textContent.trim();
const type = (id, text) => { $(id).value = text; $(id).dispatchEvent(new Event("input", { bubbles: true })); };

describe("the cost before a Google search", () => {
  beforeAll(async () => {
    await loadPopup({ local: { popupState: { serp: { "serp-keyword": "site:example.com bikes" }, compare: { keyword: "" } } } });
  });

  it("a keyword restored with a search operator shows 5 times the price at once", () => {
    expect(serpCost()).toBe("about $0.02 per search: a search operator costs 5 times as much");
    expect(compareCost()).toBe("about $0.004");
  });

  it("follows the keyword as it is typed, in the SERP tab", () => {
    type("serp-keyword", "bike repair");
    expect(serpCost()).toBe("about $0.004 per search");
    type("serp-keyword", "intitle:bike repair");
    expect(serpCost()).toBe("about $0.02 per search: a search operator costs 5 times as much");
    type("serp-keyword", "site:a.example OR site:b.example");
    expect(serpCost()).toBe("at least $0.02 per search: search operators cost 5 times as much or more");
  });

  it("and for Compare's keyword", () => {
    type("compare-keyword", "intitle:bike -site:pinterest.com");
    expect(compareCost()).toBe("about $0.02: a search operator costs 5 times as much");
    type("compare-keyword", "bike -site:pinterest.com");
    expect(compareCost()).toBe("about $0.004");
    type("compare-keyword", "bike shop");
    expect(compareCost()).toBe("about $0.004");
  });

  it("Clear in Compare puts the plain price back", () => {
    type("compare-keyword", "inurl:repair");
    $("clear-compare").click();
    expect(compareCost()).toBe("about $0.004");
  });

  it("Settings says what a search operator costs", () => {
    const options = readFileSync(path.join(ROOT, "options.html"), "utf8");
    expect(options).toMatch(/a Google search about \$0\.004 \(5 times as much with a search operator such as site:\)/);
  });
});
