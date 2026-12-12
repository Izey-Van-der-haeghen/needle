// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4): what a screen reader hears when "Compare with this page" sends the picked Google
// results to Compare. The SERP tab's status line goes out of sight with its tab, so the sentence says it all:
// how many results Compare loads (the competitor fields it filled) and which pick was this page itself. Then
// the comparison says its own result, once, and shows the left-out note too, for a sighted reader.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const result = (position, url, domain) => ({ position, url, domain, title: `Result ${position}`, snippet: "", isFeaturedSnippet: false, rating: null });
const ORGANIC = [result(1, "https://www.rival.example/a", "www.rival.example"), result(2, FX.url, "www.riverside-bikes.example"), result(3, "https://second.example/b", "second.example")];
const FETCH_SERP = vi.fn((m) => ({ data: { ...m.params, aiOverview: null, features: {}, cost: null, organic: ORGANIC }, age: 0 }));
const page = (title) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`;
const inTab = (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: true, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
// Compare reads "You" from the tab: held until the test has heard the handoff's sentence.
let release = null;
let held = null;

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url) => ({ ok: true, status: 200, url: String(url), redirected: false, headers: new Headers({ "content-type": "text/html" }), text: async () => page(`Page ${url}`), body: null }));
  await loadPopup({
    allSites: true,
    local: { dfsLogin: "me@example.com", dfsPassword: "secret" },
    runtime: { FETCH_SERP },
    scripting: async ({ func, args, files }) => {
      if (func?.name === "pageFetchAll" && held) await held;
      return [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }];
    }
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  document.getElementById("tab-serp").click();
  document.getElementById("serp-keyword").value = "bike repairs riverside";
  document.getElementById("run-serp").click();
  await wait("Search results ready");
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);
const filled = () => [...document.querySelectorAll(".competitor-url")].filter((i) => i.value).length;
const visible = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };

/** Tick these boxes only, press "Compare with this page", and return every sentence heard until Compare is done. */
async function handOff(ids) {
  $("tab-serp").click();
  document.querySelectorAll("#serp-result [data-serp-pick]").forEach((b) => { if (b.checked !== ids.includes(b.id)) b.click(); });
  held = new Promise((r) => { release = r; });
  const heard = [];
  const watch = new MutationObserver(() => { if (said()) heard.push(said()); });
  watch.observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  $("serp-compare").click();
  await wait(/^Comparing/);
  const during = { said: said(), filled: filled(), status: $("serp-pick-status").textContent };
  held = null;
  release();
  await wait("Comparison ready");
  await new Promise((r) => setTimeout(r, 100));
  watch.disconnect();
  // What the Compare tab shows of the handoff, now that the SERP tab and its status line are out of sight.
  const lines = [...$("compare-result").querySelectorAll("p.muted")].map((p) => p.textContent);
  return { ...during, heard, onCompare: lines.filter((t) => t.includes("left out")), compareShown: visible($("compare-result")), serpShown: visible($("serp-pick-status")) };
}

describe("Compare with this page, as a screen reader hears it", () => {
  it("says how many results Compare loads, as many as the fields it filled, then the comparison's result once", async () => {
    const run = await handOff(["serp-pick-0", "serp-pick-2"]);
    expect(run.said).toBe("Comparing 2 results with this page");
    expect(run.filled).toBe(2);
    expect(run.onCompare).toEqual([]);
    expect(run.heard).toEqual(["Comparing 2 results with this page", "Comparison ready"]);
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
  });

  it("says which pick was this page, as the SERP tab's status line and then the Compare tab show it", async () => {
    const run = await handOff(["serp-pick-0", "serp-pick-1"]);
    expect(run.said).toBe("Comparing 1 result with this page. #2 is this page: left out");
    expect(run.filled).toBe(1);
    expect(run.status).toBe("#2 is this page: left out");
    // A sighted reader sees it in Compare, where the sentence was said: the SERP tab's line is hidden by then.
    expect([run.compareShown, run.serpShown]).toEqual([true, false]);
    expect(run.onCompare).toEqual(["#2 is this page: left out."]);
    expect(run.said.endsWith(run.onCompare[0].replace(/\.$/, ""))).toBe(true);
    expect(run.heard).toEqual([run.said, "Comparison ready"]);
  });
});
