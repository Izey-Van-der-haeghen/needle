// Final check of 1.1.0, GAP-3: which keywords DataForSEO bills at 5 times the price, and the cost text Needle
// shows for them before the search (the popup's wiring: tests/popup-serp-operator-cost-1.1.0.test.js).
// DataForSEO's documentation of the keyword field (serp/google/organic/live/advanced, checked 15 December 2026)
// names 16 operators: allinanchor:, allintext:, allintitle:, allinurl:, cache:, define:, definition:, filetype:,
// id:, inanchor:, info:, intext:, intitle:, inurl:, link: and site:, and says "the charge per task will be
// multiplied by 5". Its pricing page says "x5 base price per operator used" and, in its FAQ, "multiplied by 5 if
// the keyword contains a search operator": with two or more, Needle says "at least".
// The Help Center article that page links to ("Rules and limitations of keyword and keywords fields in DataForSEO
// APIs", updated 10.08.2026, checked 15 December 2026) adds, right after the same list: "However, you can use the
// '-site:' parameter with no extra charge." So -site:, which leaves a site out, counts as no operator.
import { describe, it, expect } from "vitest";
import { searchOperatorCount, serpCostText } from "../lib/serp.js";
import { DFS_COST } from "../lib/offpage.js";

describe("searchOperatorCount", () => {
  it.each([
    ["site:example.com", 1], ["bike intitle:repair", 1], ["Site:x.example", 1],
    ['"bike repair" filetype:pdf', 1], ["(site:a.example OR site:b.example)", 2], ["define:seo", 1], ["definition:seo", 1],
    ["allinanchor:x", 1], ["allintext:x", 1], ["allintitle:x", 1], ["allinurl:x", 1], ["cache:x.example", 1], ["id:x", 1],
    ["inanchor:x", 1], ["info:x.example", 1], ["intext:x", 1], ["inurl:x", 1], ["link:x.example", 1], ["site: example.com", 1]
  ])("%s holds %i", (keyword, n) => expect(searchOperatorCount(keyword)).toBe(n));

  // A colon inside a word is no operator: Google reads an operator only at the start of a search term.
  it.each(["bike repair", "website: tips", "https://x.example", "covid: symptoms", "android: tips", "paid:", "ratio 16:9", "", undefined])(
    "%s holds none", (keyword) => expect(searchOperatorCount(keyword)).toBe(0));
});

describe("-site: costs nothing extra", () => {
  it.each([
    ["-site:pinterest.com bikes", 0], ["bike -site:pinterest.com -site:etsy.com", 0], ['"bike repair" -site:pinterest.com', 0],
    ["(-site:a.example)", 0], ["-Site:x.example", 0], ["site:a.example -site:b.a.example", 1],
    ["-intitle:bike repair", 1], ["bike -inurl:forum -site:x.example", 1], ["(site:a.example OR site:b.example) -site:c.example", 2]
  ])("%s holds %i", (keyword, n) => expect(searchOperatorCount(keyword)).toBe(n));

  it("a keyword that only leaves sites out costs the base price", () => {
    expect(serpCostText("-site:pinterest.com bike", "per search")).toBe("about $0.004 per search");
    expect(serpCostText("bike -site:pinterest.com -site:etsy.com", "per search")).toBe("about $0.004 per search");
    expect(serpCostText("site:a.example -site:b.a.example", "per search")).toBe("about $0.02 per search: a search operator costs 5 times as much");
  });
});

describe("serpCostText", () => {
  it("a plain keyword costs the base price, DFS_COST.serp (Live mode, depth 20: two SERPs at $0.002)", () => {
    expect(DFS_COST.serp).toBe(0.004);
    expect(serpCostText("bike repair")).toBe("about $0.004");
    expect(serpCostText("bike repair", "per search")).toBe("about $0.004 per search");
    expect(serpCostText("")).toBe("about $0.004");
  });

  it("one operator: 5 times the price, and why", () => {
    expect(serpCostText("site:example.com")).toBe("about $0.02: a search operator costs 5 times as much");
    expect(serpCostText("site:example.com", "per search")).toBe("about $0.02 per search: a search operator costs 5 times as much");
  });

  it("two or more: at least that, as DataForSEO's pricing page may bill each one", () => {
    expect(serpCostText("intitle:bike inurl:repair", "per search")).toBe("at least $0.02 per search: search operators cost 5 times as much or more");
  });
});
