// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4), without access to websites: "Compare with this page" fills Compare and asks for
// access before it loads the picked pages. After "Allow", Compare runs again, still with the search the SERP
// tab made: one paid DataForSEO search in all (notes/design-1.1.0/serp-writers.md 4.4, test 6).
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const KEYWORD = "bike repairs riverside";
const result = (position, url, domain) => ({ position, url, domain, title: `Result ${position}`, snippet: "", isFeaturedSnippet: false, rating: null });
const ORGANIC = [result(1, "https://www.rival.example/repairs/", "www.rival.example"), result(2, FX.url, "www.riverside-bikes.example"), result(3, "https://second.example/a", "second.example")];
const FETCH_SERP = vi.fn((m) => ({ data: { ...m.params, aiOverview: null, features: {}, cost: null, organic: ORGANIC }, age: 0 }));
const page = (title) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`;
const competitorFetch = vi.fn(async (url) => ({ ok: true, status: 200, url: String(url), redirected: false, headers: new Headers({ "content-type": "text/html" }), text: async () => page(`Page ${url}`), body: null }));
const inTab = (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: true, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

let chrome;
beforeAll(async () => {
  vi.stubGlobal("fetch", competitorFetch);
  ({ chrome } = await loadPopup({
    allSites: false,
    local: { dfsLogin: "me@example.com", dfsPassword: "secret" },
    runtime: { FETCH_SERP },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  }));
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);

describe("Compare with this page, before access to websites is allowed", () => {
  it("asks for access first, then compares after Allow without a second search", async () => {
    $("tab-serp").click();
    $("serp-keyword").value = KEYWORD;
    $("run-serp").click();
    await vi.waitFor(() => expect($("serp-top3")).not.toBeNull());
    $("serp-top3").click();
    $("serp-compare").click();

    // Compare is filled and open, and asks before loading anyone's page.
    expect($("tab-compare").getAttribute("aria-selected")).toBe("true");
    expect([...document.querySelectorAll(".competitor-url")].map((i) => i.value)).toEqual(["https://www.rival.example/repairs/", "https://second.example/a", ""]);
    const box = $("compare-result");
    await vi.waitFor(() => expect(box.querySelector('[data-grant="all-sites"]')).not.toBeNull());
    await vi.waitFor(() => expect(said()).toBe("Needle needs your permission for this"));
    expect(box.querySelector('[data-grant="all-sites"]').dataset.retry).toBe("run-compare");
    expect(competitorFetch).not.toHaveBeenCalled();

    // The reader allows it: Compare runs again by itself, on the search in hand.
    chrome.permissions.request = async () => true;
    chrome.permissions.contains = async () => true;
    box.querySelector('[data-grant="all-sites"]').click();
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    expect(document.activeElement.id).toBe("run-compare");
    expect(competitorFetch).toHaveBeenCalledTimes(2);
    expect(box.textContent).toContain("No new search was made.");
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
  });
});
