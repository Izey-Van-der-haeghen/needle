// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4) in the side panel: when the panel follows another tab, it draws the saved Google
// results again. A keyboard reader on a Compare box keeps focus on that box (rerender finds it by its id,
// serp-pick-{i}: review correction 15), and the same search keeps its ticks. The search handed to Compare
// lasts through Refresh, and is forgotten for the next page (serp-writers.md 4.3). On a tab that isn't a web
// page there is no "this page": Compare's "Your page" stays, and a pick that is that page is left out.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { said } from "./helpers/announce.js";
import { startNewAudit, settle } from "./helpers/stale.js";

const PAGE = "https://www.riverside-bikes.example/repairs/";
const KEYWORD = "bike repairs riverside";
const result = (position, url, domain) => ({ position, url, domain, title: `Result ${position}`, snippet: "", isFeaturedSnippet: false, rating: null });
const DATA = { keyword: KEYWORD, locationCode: 2056, languageCode: "nl", device: "mobile", aiOverview: null, features: {}, cost: null,
  organic: [result(1, "https://www.rival.example/a", "www.rival.example"), result(2, "https://second.example/b", "second.example"), result(3, "https://third.example/c", "third.example")] };
const FETCH_SERP = vi.fn(() => ({ data: DATA, age: 0 }));
const page = (title) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`;

let opened;
beforeAll(async () => {
  opened = await loadPopup({
    panel: true,
    // This site's Google market, as the SERP tab saved it: the next tab on the site gets the same search.
    local: { dfsLogin: "me@example.com", dfsPassword: "secret",
      popupState: { onboardingDismissed: true, serpMarketByHost: { "www.riverside-bikes.example": { locationCode: 2056, languageCode: "nl" } } } },
    runtime: { FETCH_SERP },
    // Compare reads "You" from the tab, whichever page of the site the panel follows.
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll"
      ? (args?.[0] || []).map((r) => ({ ok: true, status: 200, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: page(`Tab ${r.url}`), truncated: false, ms: 20 })) : undefined }]
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);

describe("the side panel draws the Google results again for the next tab", () => {
  it("keeps keyboard focus and the tick on the Compare box", async () => {
    const { chrome, tab, storage } = opened;
    $("tab-serp").click();
    $("serp-keyword").value = KEYWORD;
    choose("serp-device", "mobile");
    $("run-serp").click();
    await vi.waitFor(() => expect($("serp-pick-1")).not.toBeNull());
    // The worker keeps the search for 30 minutes; the panel reads it back for the next tab.
    await storage.local.set({ _cache: { [`serp::${KEYWORD}|2056|nl|mobile`]: { data: DATA, ts: Date.now() } } });

    const box = $("serp-pick-1");
    box.focus();
    box.click();
    expect(box.checked).toBe(true);
    expect($("serp-pick-status").textContent).toBe("1 of 3 picked");

    // The reader switches to another page of the site.
    Object.assign(tab, { id: 2, url: `${PAGE}brakes/` });
    chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 2, windowId: 1 }));
    await vi.waitFor(() => expect($("current-url").textContent).toBe(`${PAGE}brakes/`), { timeout: 5000 });
    await vi.waitFor(() => expect(box.isConnected).toBe(false), { timeout: 5000 });

    const again = $("serp-pick-1");
    expect(again).not.toBe(box);
    expect(document.activeElement).toBe(again);
    expect(again.checked).toBe(true);
    expect($("serp-pick-status").textContent).toBe("1 of 3 picked");
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
  });
});

describe("the search handed to Compare, in the side panel", () => {
  it("lasts through Refresh, and is forgotten when the panel follows the next page", async () => {
    const { chrome, tab } = opened;
    chrome.permissions.contains = async () => true;
    vi.stubGlobal("fetch", async (url) => ({ ok: true, status: 200, url: String(url), redirected: false, headers: new Headers({ "content-type": "text/html" }), text: async () => page(`Page ${url}`), body: null }));
    const box = $("compare-result");
    const compare = async () => {
      box.innerHTML = "";
      $("run-compare").click();
      await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    };

    // serp-pick-1 is still ticked.
    $("tab-serp").click();
    $("serp-compare").click();
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    expect(box.textContent).toContain("No new search was made.");
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);

    await startNewAudit();
    await settle();
    await compare();
    expect(box.textContent).toContain("No new search was made.");
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);

    $("sr-status").textContent = "";
    Object.assign(tab, { id: 3, url: `${PAGE}chains/` });
    chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 3, windowId: 1 }));
    await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 5000 });
    await settle();
    await compare();
    expect(FETCH_SERP).toHaveBeenCalledTimes(2);
    expect(box.textContent).not.toContain("From your Google search");
  });
});

describe("Compare with this page, on a tab that isn't a web page", () => {
  it("keeps Compare's \"Your page\" as You, and leaves out a pick that is that page", async () => {
    const { chrome, tab } = opened;
    $("sr-status").textContent = "";
    Object.assign(tab, { id: 4, url: "chrome://newtab/", title: "New Tab" });
    chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 4, windowId: 1 }));
    await vi.waitFor(() => expect($("panel-onpage").textContent).toContain("Open a web page to audit it"), { timeout: 5000 });

    // Typed in Compare: the page to compare, since this tab has none.
    $("compare-self").value = "https://second.example/b/?utm_source=news";
    $("compare-self").dispatchEvent(new Event("input", { bubbles: true }));
    $("tab-serp").click();
    $("serp-keyword").value = KEYWORD;
    choose("serp-location", "2056");
    choose("serp-language", "nl");
    choose("serp-device", "mobile");
    $("serp-result").innerHTML = "";
    $("run-serp").click();
    await vi.waitFor(() => expect($("serp-pick-1")).not.toBeNull());
    for (const b of document.querySelectorAll("#serp-result [data-serp-pick]")) if (b.checked !== ["serp-pick-0", "serp-pick-1"].includes(b.id)) b.click();
    const box = $("compare-result");
    box.innerHTML = "";
    $("serp-compare").click();

    expect($("serp-pick-status").textContent).toBe("#2 is this page: left out");
    expect($("compare-self").value).toBe("https://second.example/b/?utm_source=news");
    expect([...document.querySelectorAll(".competitor-url")].map((i) => i.value)).toEqual(["https://www.rival.example/a", "", ""]);
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    const heads = [...box.querySelector(".compare-table thead").querySelectorAll("th")].map((th) => th.textContent);
    expect(heads.slice(1)).toEqual(["Yousecond.example", "Competitor 1rival.example"]);
  });
});

function choose(id, value) {
  $(id).value = value;
  $(id).dispatchEvent(new Event("change", { bubbles: true }));
}
