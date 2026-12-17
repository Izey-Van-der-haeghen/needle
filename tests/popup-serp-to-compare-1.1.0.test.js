// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4) in the real popup: tick up to 3 Google results in the SERP tab and compare them with
// this page. Compare opens in its competitor mode (from the release check too), with the picks and the keyword
// filled in, and takes its Google positions from the search already made: one paid DataForSEO search, not two
// (notes/design-1.1.0/serp-writers.md section 4; review corrections 12, 15 and 25: the search keeps its time,
// the boxes have ids, and no compare.serpMarket is stored or read).
// The SERP answer comes from a stubbed worker, as from the reader's own DataForSEO login: never a real call.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const KEYWORD = "bike repairs riverside";
const AGE = 12 * 60 * 1000;
const result = (position, url, domain, title) => ({ position, url, domain, title, snippet: `About ${title}`, isFeaturedSnippet: false, rating: null });
// Eight results: two on one rival site, this tab's own page, two without a loadable address, three more sites.
const ORGANIC = [
  result(1, "https://www.rival.example/repairs/", "www.rival.example", "Rival repairs"),
  result(2, "https://www.rival.example/service/", "www.rival.example", "Rival service"),
  result(3, FX.url, "www.riverside-bikes.example", "Riverside Bikes"),
  result(4, "javascript:alert(1)", "evil.example", "Script result"),
  result(5, "http://192.168.1.10/", "192.168.1.10", "A router"),
  result(6, "https://second.example/a", "second.example", "Second site"),
  result(7, "https://third.example/b", "third.example", "Third site"),
  result(8, "https://fourth.example/c", "fourth.example", "Fourth site")
];
// The worker answers with the search it was asked for (as fetchSerp does), saved 12 minutes ago.
const FETCH_SERP = vi.fn((m) => ({ data: { ...m.params, aiOverview: { present: false, references: [] }, features: {}, cost: null, organic: ORGANIC }, age: AGE }));

const page = (title) => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="About ${title}"></head><body><h1>${title}</h1><p>Words about bikes.</p></body></html>`;
const fetched = [];
const competitorFetch = vi.fn(async (url) => {
  fetched.push(String(url));
  return { ok: true, status: 200, url: String(url), redirected: false, headers: new Headers({ "content-type": "text/html" }), text: async () => page(`Page ${url}`), body: null };
});
const inTab = (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: true, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

let holdTab = null;
let opened;
beforeAll(async () => {
  vi.stubGlobal("fetch", competitorFetch);
  opened = await loadPopup({
    allSites: true,
    // Compare was left on the release check: the handoff must bring back its competitor mode.
    local: { dfsLogin: "me@example.com", dfsPassword: "secret", popupState: { onboardingDismissed: true, compareMode: "release" } },
    runtime: { FETCH_SERP },
    // Compare reads "You" from the tab on every run (never from the cache): a test may hold that read.
    scripting: async ({ func, args, files }) => {
      if (func?.name === "pageFetchAll" && holdTab) await holdTab;
      return [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }];
    }
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);
const visible = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };
const choose = (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event("change", { bubbles: true })); };
const boxes = () => [...document.querySelectorAll('#serp-result input[type="checkbox"]')];
const nameOf = (box) => box.closest("label").textContent.replace(/\s+/g, " ").trim();
const status = () => $("serp-pick-status").textContent;
const competitorFields = () => [...document.querySelectorAll(".competitor-url")].map((i) => i.value);
const savedState = async () => (await opened.storage.local.get("popupState")).popupState;

async function search() {
  $("tab-serp").click();
  $("serp-keyword").value = KEYWORD;
  choose("serp-location", "2056");
  choose("serp-language", "nl");
  choose("serp-device", "mobile");
  $("serp-result").innerHTML = "";
  $("run-serp").click();
  await vi.waitFor(() => expect($("serp-result").querySelector(".serp-list")).not.toBeNull());
}
/** Untick every box, the way a reader would. */
function untickAll() {
  for (const b of boxes()) if (b.checked) b.click();
}

describe("a Compare box on each result Compare can load", () => {
  it("names each box after its result, and gives none to a script address or a local-network address", async () => {
    await search();
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
    const items = [...document.querySelectorAll("#serp-result .serp-item")];
    expect(items).toHaveLength(8);
    const named = items.map((li) => { const b = li.querySelector('input[type="checkbox"]'); return b ? nameOf(b) : null; });
    expect(named).toEqual(["Compare #1 www.rival.example", "Compare #2 www.rival.example", "Compare #3 www.riverside-bikes.example", null, null,
      "Compare #6 second.example", "Compare #7 third.example", "Compare #8 fourth.example"]);
    // A stable id per result, so a redraw keeps keyboard focus on it (review correction 15).
    expect(boxes().map((b) => b.id)).toEqual(["serp-pick-0", "serp-pick-1", "serp-pick-2", "serp-pick-5", "serp-pick-6", "serp-pick-7"]);
    // The box sits in its result's head, inside its label (the label is the target).
    expect(boxes().every((b) => b.closest(".serp-head") && b.closest("label.serp-pick"))).toBe(true);
    expect(boxes().some((b) => b.checked || b.disabled)).toBe(false);

    const top3 = $("serp-top3");
    const compare = $("serp-compare");
    expect(top3.textContent).toBe("Pick the top 3 other sites");
    expect(compare.textContent).toBe("Compare with this page");
    expect([top3.type, compare.type]).toEqual(["button", "button"]);
    expect(compare.getAttribute("aria-describedby")).toBe("serp-pick-status");
    expect($("serp-pick-status").getAttribute("role")).toBe("status");
    expect(status()).toBe("None picked");
    // Next to "Copy results as table".
    expect(top3.parentElement.querySelector('[data-copy-fn="serpTsv"]')).not.toBeNull();
  });
});

describe("three picks at most", () => {
  it("turns the other boxes off at three and says why, and turns them on again when one is unticked", async () => {
    untickAll();
    const [a, b, , c, d] = boxes();
    a.click();
    expect(status()).toBe("1 of 3 picked");
    b.click();
    expect(status()).toBe("2 of 3 picked");
    c.click();
    expect(status()).toBe("3 of 3 picked. Untick one to pick another.");
    expect(boxes().filter((x) => x.disabled).map((x) => x.id)).toEqual(["serp-pick-2", "serp-pick-6", "serp-pick-7"]);
    d.click(); // off: nothing happens
    expect(d.checked).toBe(false);
    b.click();
    expect(status()).toBe("2 of 3 picked");
    expect(boxes().some((x) => x.disabled)).toBe(false);
  });
});

describe("Pick the top 3 other sites", () => {
  it("ticks the first results on three other sites and unticks the rest: never my domain, one result per site", async () => {
    untickAll();
    boxes()[2].click(); // this tab's own result
    $("serp-top3").click();
    expect(boxes().filter((x) => x.checked).map((x) => x.id)).toEqual(["serp-pick-0", "serp-pick-5", "serp-pick-6"]);
    expect(status()).toBe("3 of 3 picked. Untick one to pick another.");
  });
});

describe("Compare with this page, with nothing picked", () => {
  it("only says what to do: Compare doesn't open and its fields stay as they are", async () => {
    untickAll();
    const before = competitorFields();
    $("serp-compare").click();
    expect(status()).toBe("Pick 1 to 3 results first");
    expect($("tab-serp").getAttribute("aria-selected")).toBe("true");
    expect(competitorFields()).toEqual(before);
    expect($("compare-keyword").value).toBe("");
    expect(fetched).toEqual([]);
  });
});

describe("Compare with this page", () => {
  it("fills Compare's competitor mode and keyword, opens it on Compare, and compares without a second search", async () => {
    expect($("compare-mode-release").checked).toBe(true);
    $("serp-top3").click();
    $("serp-compare").click();

    // Compare, on its competitor pages, with the picks in order and the search's keyword.
    expect($("tab-compare").getAttribute("aria-selected")).toBe("true");
    expect($("compare-mode-competitors").checked).toBe(true);
    expect(visible($("compare-self"))).toBe(true);
    expect(visible($("release-host"))).toBe(false);
    expect(competitorFields()).toEqual(["https://www.rival.example/repairs/", "https://second.example/a", "https://third.example/b"]);
    expect([...document.querySelectorAll(".comp-slot")].map(visible)).toEqual([true, true, true]);
    expect($("compare-keyword").value).toBe(KEYWORD);
    expect(document.activeElement.id).toBe("run-compare");

    const box = $("compare-result");
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    await vi.waitFor(() => expect(said()).toBe("Comparison ready"));
    // The positions are the search's own: #3 for this tab, #1, #6 and #7 for the picks.
    const google = [...box.querySelectorAll(".card")].find((c) => c.querySelector("h2")?.textContent === `Google for "${KEYWORD}"`);
    const positions = [...google.querySelectorAll("tr")].find((tr) => tr.querySelector("th")?.textContent === "Google position");
    expect([...positions.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["#3", "#1", "#6", "#7"]);
    // Which search, from when, and that no new one was made.
    expect([...google.querySelectorAll("p.muted")].map((p) => p.textContent)).toContain("From your Google search: Belgium · Dutch · mobile, 12 min ago. No new search was made.");
    // One paid search in the whole test: the SERP tab's own.
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
    expect(fetched.sort()).toEqual(["https://second.example/a", "https://third.example/b", "https://www.rival.example/repairs/"]);

    // Saved as the reader left it, and no market of the search kept for later runs (review correction 25).
    await vi.waitFor(async () => expect((await savedState()).compare?.keyword).toBe(KEYWORD));
    const state = await savedState();
    expect(state.compare).toMatchObject({ competitorUrls: competitorFields(), keyword: KEYWORD, visibleComps: 3 });
    expect(state.compareMode).toBe("competitors");
    expect(state.compare).not.toHaveProperty("serpMarket");
    expect(state).not.toHaveProperty("serpMarket");
  });
});

describe("a later Compare run", () => {
  it("uses the handed search again for the same keyword, and the usual market, desktop, once the keyword changes", async () => {
    const box = $("compare-result");
    box.innerHTML = "";
    $("run-compare").click();
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
    expect(box.textContent).toContain("No new search was made.");

    $("compare-keyword").value = "bike repairs";
    $("compare-keyword").dispatchEvent(new Event("input", { bubbles: true }));
    box.innerHTML = "";
    $("run-compare").click();
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull());
    expect(FETCH_SERP).toHaveBeenCalledTimes(2);
    // Compare's own market for this page (as Speed & keywords shows it), on desktop: not the SERP tab's.
    expect(FETCH_SERP.mock.calls[1][0].params).toEqual({ keyword: "bike repairs", locationCode: Number($("offpage-location").value), languageCode: $("offpage-language").value, device: "desktop" });
    expect(FETCH_SERP.mock.calls[1][0].params.locationCode).not.toBe(2056);
    expect(box.textContent).not.toContain("From your Google search");
  });
});

describe("a pick that is this page", () => {
  it("is left out with a note, and the others are compared", async () => {
    $("tab-serp").click();
    untickAll();
    boxes()[0].click();
    boxes()[2].click(); // #3 is this tab's page
    $("serp-compare").click();
    expect(status()).toBe("#3 is this page: left out");
    expect(competitorFields()).toEqual(["https://www.rival.example/repairs/", "", ""]);
    expect([...document.querySelectorAll(".comp-slot")].map(visible)).toEqual([true, false, false]);
    await vi.waitFor(() => expect($("compare-result").querySelector(".compare-table")).not.toBeNull());
    expect(FETCH_SERP).toHaveBeenCalledTimes(2);
  });

  it("is not compared with itself: picked alone, nothing moves", async () => {
    $("tab-serp").click();
    untickAll();
    boxes()[2].click();
    const before = competitorFields();
    $("serp-compare").click();
    expect(status()).toBe("#3 is this page: left out. Pick another result.");
    expect($("tab-serp").getAttribute("aria-selected")).toBe("true");
    expect(competitorFields()).toEqual(before);
  });
});

describe("while a comparison is running", () => {
  it("says so in the status line instead of filling fields that the running comparison doesn't use", async () => {
    let release;
    holdTab = new Promise((r) => { release = r; });
    $("tab-compare").click();
    $("compare-result").innerHTML = "";
    $("run-compare").click();
    await vi.waitFor(() => expect($("compare-result").textContent).toMatch(/Loading/));
    $("tab-serp").click();
    untickAll();
    $("serp-top3").click();
    const before = competitorFields();
    $("serp-compare").click();
    expect(status()).toBe("A comparison is still running. Try again when it's done.");
    expect($("tab-serp").getAttribute("aria-selected")).toBe("true");
    expect(competitorFields()).toEqual(before);
    holdTab = null;
    release();
    await vi.waitFor(() => expect($("compare-result").querySelector(".compare-table")).not.toBeNull());
  });
});

describe("Clear in Compare", () => {
  it("forgets the handed search: a run with the same keyword asks DataForSEO again", async () => {
    $("serp-compare").click();
    await vi.waitFor(() => expect($("compare-result").querySelector(".compare-table")).not.toBeNull());
    const calls = FETCH_SERP.mock.calls.length;
    $("clear-compare").click();
    document.querySelector('.competitor-url[data-idx="0"]').value = "https://www.rival.example/repairs/";
    $("compare-keyword").value = KEYWORD;
    $("compare-result").innerHTML = "";
    $("run-compare").click();
    // Wait for the new run itself: under load (CI, 17 December 2026) an earlier draw could put a table back first, and
    // the count was read before this run asked DataForSEO.
    await vi.waitFor(() => expect(FETCH_SERP).toHaveBeenCalledTimes(calls + 1));
    await vi.waitFor(() => {
      expect($("compare-result").querySelector(".compare-table")).not.toBeNull();
      expect($("compare-result").textContent).not.toContain("From your Google search");
    });
    expect(FETCH_SERP).toHaveBeenCalledTimes(calls + 1);
  });
});
