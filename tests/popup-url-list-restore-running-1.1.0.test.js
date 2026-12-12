// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5), the review round: reopening restores the site's last list result, but not over a run
// the reader started before the saved result came back from storage. The saved result's read is held until
// "Check pages" was pressed; then it is let go, and the running card stays until the new result replaces it.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { parseUrlList } from "../lib/url-list.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const TEXT = `${SITE}/a\n${SITE}/b`;
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const $ = (id) => document.getElementById(id);
let releaseCache;
let releasePages;
const pagesHeld = new Promise((r) => { releasePages = r; });

beforeAll(async () => {
  const saved = parseUrlList(TEXT);
  const row = (url) => ({ url, finalUrl: url, status: 200, state: "ok", indexability: { level: "good", verdict: "Indexable" }, title: "Saved title", titleChars: 11,
    description: "", descChars: 0, h1s: [], h1Count: 1, canonical: "", robots: "", xRobotsTag: "", hreflang: 0, schemaTypes: [], words: 300, lowText: false, ai: null, findings: [] });
  const result = { rows: saved.urls.map(row), siteFindings: [], stopped: null, checkedAt: Date.now() };
  vi.stubGlobal("fetch", async (url) => {
    if (String(url).endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow:\n", { headers: { "content-type": "text/plain" } });
    await pagesHeld;
    return new Response(`<!doctype html><html lang="en"><head><title>Fresh title</title></head><body><h1>x</h1></body></html>`, { headers: { "content-type": "text/html" } });
  });
  const loading = loadPopup({
    allSites: true,
    local: {
      popupState: { activeTab: "compare", compareMode: "list", urlList: { text: TEXT } },
      _cache: { "urllist::riverside-bikes.example": { data: { urls: saved.urls, host: saved.host, result }, ts: Date.now() - 60 * 1000 } }
    },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  // loadPopup has set up chrome before popup.js runs: hold the saved list result's read, and only that one.
  const local = globalThis.chrome.storage.local;
  const get = local.get;
  local.get = (keys) => {
    if (keys === "_cache" && new Error().stack.includes("restoreUrlList")) {
      return new Promise((resolve) => { releaseCache = () => resolve(get(keys)); });
    }
    return get(keys);
  };
  await loading;
});
afterAll(() => vi.unstubAllGlobals());

it("a saved result that comes back after Check pages was pressed isn't drawn over the run", async () => {
  await vi.waitFor(() => expect(typeof releaseCache).toBe("function"), { timeout: 3000 });
  expect($("list-urls").value).toBe(TEXT);
  $("run-list").click();
  await vi.waitFor(() => expect($("list-progress")).not.toBeNull());
  releaseCache();
  await new Promise((r) => setTimeout(r, 100));
  expect($("list-card")).toBeNull();
  expect($("list-progress")).not.toBeNull();
  releasePages();
  await vi.waitFor(() => expect($("list-card")).not.toBeNull());
  // The new result: the pages' server HTML has a few words, so their texts aren't judged; no "Saved result" banner.
  expect($("list-result").textContent).toContain("Not judged");
  expect($("list-result").querySelector(".cached-banner")).toBeNull();
});
