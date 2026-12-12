// Step 15 of 1.1.0 (C4): the SERP tab's results go to Compare in one click. lib/serp-picks.js holds the
// rules the popup draws with: which results get a box, "Pick the top 3 other sites", the status line, the
// picks that are the "You" page itself, and Compare's line saying its positions come from that search
// (notes/design-1.1.0/serp-writers.md section 4, with review corrections 12 and 25).
import { describe, it, expect } from "vitest";
import { isPickable, boxIndexes, topOtherPicks, pickStatus, splitPicks, leftOutNote, sameSearch, searchMarket, fromSearchLine, MAX_PICKS } from "../lib/serp-picks.js";

const r = (position, url, domain = new URL(url).hostname) => ({ position, url, domain, title: `Result ${position}` });

describe("which results get a Compare box", () => {
  it("takes http and https addresses on public hosts", () => {
    expect(isPickable(r(1, "https://www.rival.example/a"))).toBe(true);
    expect(isPickable(r(2, "http://shop.example/b"))).toBe(true);
  });

  it("leaves out addresses Compare can't or mustn't load", () => {
    expect(isPickable({ position: 1, url: "javascript:alert(1)", domain: "evil.example" })).toBe(false);
    expect(isPickable({ position: 2, url: "data:text/html,hi", domain: "" })).toBe(false);
    expect(isPickable({ position: 3, url: "http://192.168.1.10/", domain: "192.168.1.10" })).toBe(false);
    expect(isPickable({ position: 4, url: "http://localhost:8080/", domain: "localhost" })).toBe(false);
    expect(isPickable({ position: 5, url: "", domain: "empty.example" })).toBe(false);
    expect(isPickable({ position: 6, domain: "no-url.example" })).toBe(false);
    expect(isPickable(null)).toBe(false);
  });

  it("gives one page one box: Google can list a page twice (a featured snippet, then the same page lower down)", () => {
    // Review of step 15: two boxes for one address made "1 of 3 picked" with two boxes ticked, and filled two
    // competitor fields with the same page. Compared as Compare compares addresses: tracking, slash and #fragment aside.
    const organic = [
      { position: 1, url: "https://dup.example/a", domain: "dup.example", isFeaturedSnippet: true },
      { position: 1, url: "https://dup.example/a", domain: "dup.example" },
      { position: 2, url: "javascript:alert(1)", domain: "evil.example" },
      { position: 3, url: "https://o.example/", domain: "o.example" },
      { position: 4, url: "https://dup.example/a/?utm_source=x#top", domain: "dup.example" },
      { position: 5, url: "https://dup.example/b", domain: "dup.example" }
    ];
    expect([...boxIndexes(organic)]).toEqual([0, 3, 5]);
    expect([...boxIndexes([])]).toEqual([]);
    expect([...boxIndexes(undefined)]).toEqual([]);
    // "Pick the top 3 other sites" ticks boxes only.
    expect(topOtherPicks([{ position: 1, url: "https://dup.example/a", domain: "" }, { position: 1, url: "https://dup.example/a", domain: "other.example" }, r(2, "https://o.example/")], "")).toEqual([0, 2]);
  });
});

describe("Pick the top 3 other sites", () => {
  const organic = [
    r(1, "https://www.rival.example/repairs/"),
    r(2, "https://www.rival.example/service/"),
    r(3, "https://www.riverside-bikes.example/repairs/"),
    { position: 4, url: "javascript:alert(1)", domain: "evil.example" },
    { position: 5, url: "http://192.168.1.10/", domain: "192.168.1.10" },
    r(6, "https://second.example/a"),
    r(7, "https://third.example/b"),
    r(8, "https://fourth.example/c")
  ];

  it("ticks the first results on three other sites: not my domain, one result per site, only results with a box", () => {
    expect(topOtherPicks(organic, "riverside-bikes.example")).toEqual([0, 5, 6]);
  });

  it("reads my domain with or without www, in any case", () => {
    expect(topOtherPicks(organic, "WWW.Riverside-Bikes.example")).toEqual([0, 5, 6]);
    expect(topOtherPicks([r(1, "https://riverside-bikes.example/"), r(2, "https://a.example/")], "www.riverside-bikes.example")).toEqual([1]);
  });

  it("counts www and the bare host as one site", () => {
    expect(topOtherPicks([r(1, "https://www.a.example/x"), r(2, "https://a.example/y"), r(3, "https://b.example/")], "")).toEqual([0, 2]);
  });

  it("takes fewer when there are fewer other sites, and none from an empty list", () => {
    expect(topOtherPicks(organic.slice(0, 3), "riverside-bikes.example")).toEqual([0]);
    expect(topOtherPicks([], "x.example")).toEqual([]);
    expect(topOtherPicks(undefined, "x.example")).toEqual([]);
  });

  it("falls back on the address's host when the result has no domain", () => {
    expect(topOtherPicks([{ position: 1, url: "https://www.riverside-bikes.example/", domain: "" }, { position: 2, url: "https://c.example/", domain: "" }], "riverside-bikes.example")).toEqual([1]);
  });

  it("stops at three", () => {
    expect(MAX_PICKS).toBe(3);
    expect(topOtherPicks(organic, "")).toHaveLength(3);
  });
});

describe("the status line next to the buttons", () => {
  it("says how many of the three are picked, and why the other boxes are off at three", () => {
    expect(pickStatus(0)).toBe("None picked");
    expect(pickStatus(1)).toBe("1 of 3 picked");
    expect(pickStatus(2)).toBe("2 of 3 picked");
    expect(pickStatus(3)).toBe("3 of 3 picked. Untick one to pick another.");
  });
});

describe("a pick that is the You page itself", () => {
  const picks = [{ position: 1, url: "https://www.rival.example/a" }, { position: 4, url: "https://www.riverside-bikes.example/repairs/" }];

  it("is left out, compared as Compare compares addresses (no trailing slash, no tracking, no fragment)", () => {
    expect(splitPicks(picks, "https://www.riverside-bikes.example/repairs")).toEqual({ kept: [picks[0]], leftOut: [picks[1]] });
    expect(splitPicks(picks, "https://www.riverside-bikes.example/repairs/?utm_source=x#top").leftOut).toEqual([picks[1]]);
  });

  it("keeps every pick when none is the You page, or when there is no You address", () => {
    expect(splitPicks(picks, "https://www.riverside-bikes.example/other/")).toEqual({ kept: picks, leftOut: [] });
    expect(splitPicks(picks, "")).toEqual({ kept: picks, leftOut: [] });
  });

  it("names the position it left out", () => {
    expect(leftOutNote([{ position: 4, url: "x" }])).toBe("#4 is this page: left out");
    expect(leftOutNote([])).toBe("");
  });

  it("names both when the page is listed twice (with and without a slash or tracking)", () => {
    const twice = [{ position: 2, url: "https://www.riverside-bikes.example/repairs/" }, { position: 5, url: "https://www.riverside-bikes.example/repairs?utm_source=x" }];
    expect(splitPicks(twice, "https://www.riverside-bikes.example/repairs").leftOut).toEqual(twice);
    expect(leftOutNote(twice)).toBe("#2 and #5 are this page: left out");
  });
});

describe("the same search", () => {
  const a = { keyword: "bike repair", locationCode: 2056, languageCode: "nl", device: "mobile", organic: [] };

  it("is the same keyword, country, language and device", () => {
    expect(sameSearch(a, { ...a, organic: [r(1, "https://x.example/")] })).toBe(true);
    for (const [k, v] of [["keyword", "bike repairs"], ["locationCode", 2528], ["languageCode", "fr"], ["device", "desktop"]]) {
      expect(sameSearch(a, { ...a, [k]: v }), k).toBe(false);
    }
    expect(sameSearch(null, a)).toBe(false);
    expect(sameSearch(a, null)).toBe(false);
  });
});

describe("Compare's line when its Google positions come from the SERP tab's search", () => {
  const now = new Date(2027, 1, 1, 12).getTime();
  const d = { keyword: "fietsherstel", locationCode: 2056, languageCode: "nl", device: "mobile", fetchedAt: now - 12 * 60 * 1000 };

  it("names the search's country, language, device and age, and says no new search was made", () => {
    expect(fromSearchLine(d, now)).toBe("From your Google search: Belgium · Dutch · mobile, 12 min ago. No new search was made.");
    expect(fromSearchLine({ ...d, device: "desktop", fetchedAt: now }, now)).toBe("From your Google search: Belgium · Dutch · desktop, just now. No new search was made.");
  });

  it("names the search alone for the export, where an age would go stale", () => {
    expect(searchMarket(d)).toBe("Belgium · Dutch · mobile");
    expect(searchMarket({ ...d, locationCode: 9999, languageCode: "xx", device: "desktop" })).toBe("9999 · xx · desktop");
  });

  it("shows a code it doesn't know as it is, and leaves out an unknown time", () => {
    expect(fromSearchLine({ ...d, locationCode: 9999, languageCode: "xx" }, now)).toBe("From your Google search: 9999 · xx · mobile, 12 min ago. No new search was made.");
    expect(fromSearchLine({ ...d, fetchedAt: undefined }, now)).toBe("From your Google search: Belgium · Dutch · mobile. No new search was made.");
  });
});
