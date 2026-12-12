// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4), from the review of the built step: the Compare boxes on Google's list as it really
// comes (lib/serp.js keeps the featured snippet in the list, and rank_group restarts for each type, so
// positions repeat, a page can be listed twice, and a position or a domain can be missing), the ticks when the
// results are drawn again, and what "Compare with this page" compares: this tab, with this tab's result left
// out and said on the Compare screen too, a pick that redirects at the position it was picked at.
// The SERP answer comes from a stubbed worker, as from the reader's own DataForSEO login: never a real call.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const KEYWORD = "bike repairs riverside";
const result = (position, url, domain, more = {}) => ({ position, url, domain, title: `Result ${position}`, snippet: "", isFeaturedSnippet: false, rating: null, ...more });
const REDIRECTED = "https://www.rival.example/repairs-new/";
// A featured snippet at #1, and the organic results from #1 again: the snippet's page is listed twice.
// This tab's page is #2 at index 2; one result has no position, one has no domain.
const LIST = [
  result(1, "https://snippet.example/answer", "snippet.example", { isFeaturedSnippet: true }),
  result(1, "https://snippet.example/answer", "snippet.example"),
  result(2, FX.url, "www.riverside-bikes.example"),
  result(3, "https://www.rival.example/repairs/", "www.rival.example"),
  result(null, "https://second.example/b", "second.example"),
  result(6, "https://third.example/c", ""),
  result(7, "https://fourth.example/d", "fourth.example")
];
let organic = LIST;
const FETCH_SERP = vi.fn((m) => ({ data: { ...m.params, aiOverview: null, features: {}, cost: null, organic }, age: 0 }));

const page = (title) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`;
// The rival's page redirects to its new address, as fetch follows it.
const competitorFetch = vi.fn(async (url) => {
  const final = String(url) === "https://www.rival.example/repairs/" ? REDIRECTED : String(url);
  return { ok: true, status: 200, url: final, redirected: final !== String(url), headers: new Headers({ "content-type": "text/html" }), text: async () => page(`Page ${final}`), body: null };
});
const inTab = (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: true, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

let opened;
const copied = [];
beforeAll(async () => {
  vi.stubGlobal("fetch", competitorFetch);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  opened = await loadPopup({
    allSites: true,
    local: { dfsLogin: "me@example.com", dfsPassword: "secret" },
    runtime: { FETCH_SERP },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);
const choose = (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event("change", { bubbles: true })); };
const boxes = () => [...document.querySelectorAll('#serp-result input[type="checkbox"]')];
const nameOf = (box) => box.closest("label").textContent.replace(/\s+/g, " ").trim();
const status = () => $("serp-pick-status").textContent;
const ticked = () => boxes().filter((b) => b.checked).map((b) => b.id);
const off = () => boxes().filter((b) => b.disabled).map((b) => b.id);
const competitorFields = () => [...document.querySelectorAll(".competitor-url")].map((i) => i.value);
const tick = (...ids) => { for (const b of boxes()) if (b.checked !== ids.includes(b.id)) b.click(); };

/** Search Google from the SERP tab; the same keyword, country, language and device is the same search. */
async function search({ keyword = KEYWORD, device = "mobile" } = {}) {
  $("tab-serp").click();
  $("serp-keyword").value = keyword;
  choose("serp-location", "2056");
  choose("serp-language", "nl");
  choose("serp-device", device);
  $("serp-result").innerHTML = "";
  $("run-serp").click();
  await vi.waitFor(() => expect($("serp-result").querySelector(".serp-list")).not.toBeNull());
}

describe("Google's list as it comes: a featured snippet, repeated positions, a missing position or domain", () => {
  it("gives a page listed twice one box, and names each box with the result's own position and site", async () => {
    await search();
    expect(document.querySelectorAll("#serp-result .serp-item")).toHaveLength(7);
    expect(boxes().map((b) => b.id)).toEqual(["serp-pick-0", "serp-pick-2", "serp-pick-3", "serp-pick-4", "serp-pick-5", "serp-pick-6"]);
    expect(boxes().map(nameOf)).toEqual(["Compare #1 snippet.example", "Compare #2 www.riverside-bikes.example", "Compare #3 www.rival.example",
      "Compare #5 second.example", "Compare #6 third.example", "Compare #7 fourth.example"]);
  });

  it("counts the boxes ticked, and stops at three of them", async () => {
    tick("serp-pick-0", "serp-pick-3", "serp-pick-4");
    expect(ticked()).toEqual(["serp-pick-0", "serp-pick-3", "serp-pick-4"]);
    expect(status()).toBe("3 of 3 picked. Untick one to pick another.");
    expect(off()).toEqual(["serp-pick-2", "serp-pick-5", "serp-pick-6"]);
  });
});

describe("the same search drawn again (Search Google again, Refresh, the side panel's next tab)", () => {
  it("keeps three ticks, with the other boxes off and the status saying why", async () => {
    tick("serp-pick-0", "serp-pick-3", "serp-pick-4");
    const before = $("serp-pick-0");
    await search();
    expect($("serp-pick-0")).not.toBe(before);
    expect(ticked()).toEqual(["serp-pick-0", "serp-pick-3", "serp-pick-4"]);
    expect(off()).toEqual(["serp-pick-2", "serp-pick-5", "serp-pick-6"]);
    expect(status()).toBe("3 of 3 picked. Untick one to pick another.");
  });

  it("keeps only the ticks on results it still lists, and counts those", async () => {
    tick("serp-pick-0", "serp-pick-3", "serp-pick-4");
    organic = LIST.filter((o) => o.url !== "https://second.example/b");
    await search();
    organic = LIST;
    expect(ticked()).toEqual(["serp-pick-0", "serp-pick-3"]);
    expect(status()).toBe("2 of 3 picked");
    expect(off()).toEqual([]);
  });
});

describe("another search", () => {
  it("starts with none picked: another keyword, or only another device", async () => {
    await search();
    tick("serp-pick-0", "serp-pick-3");
    await search({ keyword: "bike shop riverside" });
    expect(ticked()).toEqual([]);
    expect(status()).toBe("None picked");

    await search();
    tick("serp-pick-0", "serp-pick-3");
    await search({ device: "desktop" });
    expect(ticked()).toEqual([]);
    expect(status()).toBe("None picked");
  });
});

describe("a search with no result Compare can load", () => {
  it("shows no Compare buttons and no status line", async () => {
    organic = [result(1, "javascript:alert(1)", "evil.example"), result(2, "http://192.168.1.10/", "192.168.1.10")];
    await search({ keyword: "router login" });
    organic = LIST;
    expect(boxes()).toEqual([]);
    expect($("serp-top3")).toBeNull();
    expect($("serp-compare")).toBeNull();
    expect($("serp-pick-status")).toBeNull();
    // "Copy results as table" stays.
    expect($("serp-result").querySelector('[data-copy-fn="serpTsv"]')).not.toBeNull();
  });
});

describe("Compare with this page, when Compare's \"Your page\" was filled earlier", () => {
  it("compares with this tab: the field gives way, this tab's result is left out by its own position, and Compare says so", async () => {
    // Typed in Compare some time ago, and saved: it comes back in every later popup until Clear.
    $("compare-self").value = "https://www.riverside-bikes.example/old-page/";
    $("compare-self").dispatchEvent(new Event("input", { bubbles: true }));
    await search();
    tick("serp-pick-2", "serp-pick-3");
    $("serp-compare").click();

    expect(status()).toBe("#2 is this page: left out");
    expect($("compare-self").value).toBe("");
    expect(competitorFields()).toEqual(["https://www.rival.example/repairs/", "", ""]);
    await vi.waitFor(async () => expect((await opened.storage.local.get("popupState")).popupState.compare?.selfUrl).toBe(""));

    const box = $("compare-result");
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    await wait("Comparison ready");
    // "You" is this tab; the old page is not loaded.
    const heads = [...box.querySelector(".compare-table thead").querySelectorAll("th")].map((th) => th.textContent);
    expect(heads.slice(1)).toEqual(["Youriverside-bikes.example", "Competitor 1rival.example"]);
    expect(competitorFetch.mock.calls.map(([u]) => String(u))).not.toContain("https://www.riverside-bikes.example/old-page/");

    // On the Compare screen too, not only in the SERP tab's status line, which is out of sight now.
    const google = [...box.querySelectorAll(".card")].find((c) => c.querySelector("h2")?.textContent === `Google for "${KEYWORD}"`);
    expect([...google.querySelectorAll("p.muted")].map((p) => p.textContent)).toContain("#2 is this page: left out.");
  });

  it("gives a pick that redirects the position it was picked at, not \"same site\"", async () => {
    const box = $("compare-result");
    const google = [...box.querySelectorAll(".card")].find((c) => c.querySelector("h2")?.textContent === `Google for "${KEYWORD}"`);
    const positions = [...google.querySelectorAll("tr")].find((tr) => tr.querySelector("th")?.textContent === "Google position");
    expect([...positions.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["#2", "#3"]);
    expect(competitorFetch.mock.calls.map(([u]) => String(u))).toContain("https://www.rival.example/repairs/");
  });

  it("names the search the positions come from in Copy Markdown and Copy CSV, as the screen does", async () => {
    const box = $("compare-result");
    box.querySelector('[data-compare-export="copy-md"]').click();
    box.querySelector('[data-compare-export="copy-csv"]').click();
    await vi.waitFor(() => expect(copied).toHaveLength(2));
    expect(copied[0].split("\n").find((l) => l.includes("SERP position"))).toBe(`| SERP position for "${KEYWORD}" (your Google search: Belgium · Dutch · mobile) | #2 | #3 |`);
    expect(copied[1].split("\r\n").find((l) => l.includes("SERP position"))).toBe(`"SERP position for ""${KEYWORD}"" (your Google search: Belgium · Dutch · mobile)",#2,#3`);
  });

  it("no longer says the left-out note once the competitor fields are changed", async () => {
    const box = $("compare-result");
    document.querySelector('.competitor-url[data-idx="1"]').value = "https://fourth.example/d";
    box.innerHTML = "";
    $("run-compare").click();
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    expect(box.textContent).toContain("No new search was made.");
    expect(box.textContent).not.toContain("left out");
  });
});
