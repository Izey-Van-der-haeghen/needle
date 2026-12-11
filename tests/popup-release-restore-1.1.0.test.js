// @vitest-environment jsdom
// Step 23 of 1.1.0: the release check's inputs come back after reopening (popupState.compareMode and
// popupState.release, beside popupState.compare: PLAN 2.5), but no result does (it isn't cached). Compare's
// own restore (autoRestoreCompareResult) touches only the competitor mode: it draws #compare-result even
// while the release mode shows, and leaves #release-result alone, also when it finishes after a release run.
// "Compare this link's page" from the right-click menu switches to competitor pages (PLAN 2.7).
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { parseCompetitorHtml } from "../lib/parse-competitor.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const PATH = new URL(FX.url).pathname;
const RIVAL = "https://rival.example/repairs";
const OTHER_LIVE = "https://live.riverside-bikes.example";
const TAB_READ_BYTES = 5 * 1024 * 1024;

const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const answer = (url, status, text, type = "text/html; charset=utf-8") => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
const extensionFetch = vi.fn(async (url) => {
  if (url === `${OTHER_LIVE}${PATH}`) return answer(url, 200, FX.pages[FX.url].text.replaceAll(SITE, OTHER_LIVE));
  if (url === `${OTHER_LIVE}/robots.txt`) return answer(url, 200, "User-agent: *\nDisallow:\n", "text/plain");
  return answer(url, 404, "");
});

const tabReads = [];
let opened;
beforeAll(async () => {
  vi.stubGlobal("fetch", extensionFetch);
  const rival = parseCompetitorHtml("<!doctype html><html lang=\"en\"><head><title>Rival repairs</title></head><body><h1>Rival repairs</h1><p>Words about bikes.</p></body></html>", RIVAL);
  opened = await loadPopup({
    allSites: true,
    local: {
      popupState: {
        onboardingDismissed: true,
        compare: { visibleComps: 1, competitorUrls: [RIVAL, "", ""], selfUrl: "", keyword: "" },
        compareMode: "release",
        release: { role: "staging", host: "live.riverside-bikes.example" }
      },
      _cache: { [`compare::${RIVAL}`]: { data: rival, ts: Date.now() - 2 * 60 * 1000 } }
    },
    scripting: async ({ func, args, files }) => {
      if (files || func?.name !== "pageFetchAll") return [{ result: undefined }];
      const requests = args?.[0] || [];
      // Compare's own read of the tab ("You", 5 MB at most) waits until the test lets it go.
      if (requests.length === 1 && requests[0].maxBytes === TAB_READ_BYTES && requests[0].url === FX.url) await new Promise((go) => tabReads.push(go));
      return [{ result: pageFetchAll(requests) }];
    }
  });
  document.getElementById("tab-compare").click();
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);
const visible = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };
const settle = () => new Promise((r) => setTimeout(r, 300));

describe("reopening Needle in release mode", () => {
  it("shows the release form with what was typed and chosen, and no result", () => {
    expect($("compare-mode-release").checked).toBe(true);
    expect($("compare-mode-competitors").checked).toBe(false);
    expect(visible($("release-host"))).toBe(true);
    expect(visible($("run-compare"))).toBe(false);
    expect($("release-role").value).toBe("staging");
    expect($("release-host-label").textContent).toBe("Live host");
    expect($("release-host").value).toBe("live.riverside-bikes.example");
    expect($("release-result").innerHTML.trim()).toBe("");
    // Compare's inputs came back too, in their own form.
    expect(document.querySelector('.competitor-url[data-idx="0"]').value).toBe(RIVAL);
  });
});

describe("Compare's restore touches only the competitor mode", () => {
  it("a restore that finishes after a release run draws #compare-result and leaves the release result alone", async () => {
    await vi.waitFor(() => expect(tabReads.length).toBe(1), { timeout: 3000 });
    $("run-release").click();
    await vi.waitFor(() => expect($("release-card")).not.toBeNull(), { timeout: 3000 });
    const drawn = $("release-result").innerHTML;
    tabReads.shift()();
    await settle();
    expect($("compare-result").querySelector(".compare-table")).not.toBeNull();
    expect(visible($("compare-result"))).toBe(false);
    expect($("release-result").innerHTML).toBe(drawn);
    expect($("compare-mode-release").checked).toBe(true);
  });
});

describe("'Compare this link's page' from the right-click menu", () => {
  it("switches to competitor pages and fills the first field", async () => {
    const link = "https://rival.example/other/";
    await opened.storage.local.set({ pendingCompare: { url: link, ts: Date.now() } });
    await vi.waitFor(() => expect($("compare-mode-competitors").checked).toBe(true));
    expect(document.querySelector('.competitor-url[data-idx="0"]').value).toBe(link);
    expect(visible($("run-compare"))).toBe(true);
    expect(visible($("release-host"))).toBe(false);
    await vi.waitFor(async () => expect((await opened.storage.local.get("popupState")).popupState.compareMode).toBe("competitors"));
    // The release inputs stay for later.
    expect($("release-host").value).toBe("live.riverside-bikes.example");
  });
});
