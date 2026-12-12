// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5), the review round: reopening restores the site's last list result only when it was for
// the same addresses. Here the saved result is for another list of the same site: nothing is drawn, and nothing
// is requested until "Check pages".
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { parseUrlList } from "../lib/url-list.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const $ = (id) => document.getElementById(id);
const asked = [];

beforeAll(async () => {
  const saved = parseUrlList(`${SITE}/x\n${SITE}/y`);
  const row = (url) => ({ url, finalUrl: url, status: 200, state: "ok", indexability: { level: "good", verdict: "Indexable" }, title: "T", titleChars: 1, description: "", descChars: 0,
    h1s: [], h1Count: 1, canonical: "", robots: "", xRobotsTag: "", hreflang: 0, schemaTypes: [], words: 300, lowText: false, ai: null, findings: [] });
  const result = { rows: saved.urls.map(row), siteFindings: [], stopped: null, checkedAt: Date.now() };
  vi.stubGlobal("fetch", async (url) => { asked.push(String(url)); return new Response("", { status: 404 }); });
  await loadPopup({
    allSites: true,
    local: {
      popupState: { activeTab: "compare", compareMode: "list", urlList: { text: `${SITE}/a\n${SITE}/b` } },
      _cache: { "urllist::riverside-bikes.example": { data: { urls: saved.urls, host: saved.host, result }, ts: Date.now() - 60 * 1000 } }
    },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
});
afterAll(() => vi.unstubAllGlobals());

it("a saved result for other addresses of the site isn't drawn for this list", async () => {
  await vi.waitFor(() => expect($("list-note").textContent).toBe("2 addresses will be checked."), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 200));
  expect($("list-urls").value).toBe(`${SITE}/a\n${SITE}/b`);
  expect($("list-card")).toBeNull();
  expect($("list-result").textContent.trim()).toBe("");
  expect(asked.filter((u) => u.startsWith(SITE))).toEqual([]);
});
