// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4): Google results can carry anything in their titles, domains and addresses. The Compare
// boxes' labels and Compare's "From your Google search" line show such text as text, and the status line next
// to the boxes stays plain text. Read by id, not only through the hostile page's "Not vacuous" check: panel-onpage holds the attempt
// without these blocks (review of serp-writers.md, "Tests to add").
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, injected, MARK } from "./helpers/hostile-page.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const result = (position, url, domain) => ({ position, url, domain: `${PAYLOAD}${domain}`, title: `${PAYLOAD}Result`, snippet: `${PAYLOAD}About`, isFeaturedSnippet: false, rating: null });
// The third result is this tab's own page. Positions are numbers (lib/serp.js), so the status line holds
// only Needle's words and numbers: it must stay plain text.
const ORGANIC = [result(1, "https://www.rival.example/", "www.rival.example"), result(2, "https://second.example/a", "second.example"), result(3, FX.url, "www.riverside-bikes.example")];
const FETCH_SERP = vi.fn((m) => ({ data: { ...m.params, languageCode: `${PAYLOAD}nl`, device: `${PAYLOAD}mobile`, aiOverview: null, features: {}, cost: null, organic: ORGANIC } }));

beforeAll(async () => {
  vi.stubGlobal("fetch", hostileFetch);
  const options = hostileOptions();
  await loadPopup({ ...options, local: { ...options.local, dfsLogin: "me@example.com", dfsPassword: "secret" }, runtime: { FETCH_SERP } });
  await vi.waitFor(() => expect(document.querySelector("#verdict-slot .health")?.textContent).toMatch(/\d+\/100/), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);
const elements = () => injected().map((el) => el.outerHTML.slice(0, 120));

describe("hostile Google results in the SERP tab and in Compare", () => {
  it("show the attempt as text in each box's label, in the status line and in Compare's search line", async () => {
    $("tab-serp").click();
    const country = $("serp-location").selectedOptions[0].textContent;
    $("serp-keyword").value = "bike repair";
    $("run-serp").click();
    await vi.waitFor(() => expect($("serp-pick-2")).not.toBeNull());
    expect(elements()).toEqual([]);
    for (const id of ["serp-pick-0", "serp-pick-1", "serp-pick-2"]) {
      const label = $(id).closest("label");
      expect(label.textContent, id).toContain(MARK);
      expect(label.querySelectorAll("*").length, id).toBe(2); // the box and its hidden words, nothing more
    }

    $("serp-pick-0").click();
    $("serp-pick-2").click();
    $("serp-compare").click();
    expect($("serp-pick-status").textContent).toBe("#3 is this page: left out");
    expect($("serp-pick-status").children).toHaveLength(0);

    const box = $("compare-result");
    await vi.waitFor(() => expect(box.querySelector(".compare-table")).not.toBeNull(), { timeout: 3000 });
    const line = [...box.querySelectorAll("p.muted")].find((p) => p.textContent.startsWith("From your Google search"));
    expect(line?.textContent).toBe(`From your Google search: ${country} · ${PAYLOAD}nl · ${PAYLOAD}mobile, just now. No new search was made.`);
    expect(line.children).toHaveLength(0);
    expect(elements()).toEqual([]);
    expect(FETCH_SERP).toHaveBeenCalledTimes(1);
  });
});
