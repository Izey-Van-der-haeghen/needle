// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5), in the side panel: reopening shows the last list of the site from the cache with
// the cached banner, a partial run with the reason it stopped, and Refresh runs it again (test 36). The side
// panel follows the tabs, and a tab switch leaves a running list alone (review: listGen, not auditGen).
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { checkUrlList, parseUrlList } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const HOST = new URL(FX.url).hostname;
const TEXT = `${SITE}/a\n${SITE}/b\n${SITE}/c\n${SITE}/d`;
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const html = (title, url) => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="${title}: book online, with fixed prices and same-day service.">
  <meta name="viewport" content="width=device-width"><meta property="og:image" content="${SITE}/i.png"><link rel="canonical" href="${url}"></head><body><h1>x</h1><p>${words(200)}</p></body></html>`;
const answer = (url, { status = 200, text = "", type = "text/html" } = {}) => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
let hold = null;
async function popupFetch(url) {
  if (url.endsWith("/robots.txt")) return answer(url, { text: "User-agent: *\nDisallow:\n", type: "text/plain" });
  if (hold && url.endsWith("/d")) await hold;
  return answer(url, { text: html(`Page ${url.slice(-1)} of the Riverside bike shop site`, url) });
}
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const $ = (id) => document.getElementById(id);
let opened;

beforeAll(async () => {
  // The last run, two minutes ago: stopped after three refusals in a row.
  const parsed = parseUrlList(TEXT);
  const refused = { ok: false, status: 403, url: "", headers: { "content-type": "text/html" }, text: "" };
  const result = await checkUrlList(parsed.urls, {
    fetchPage: async (u) => ({ ...refused, url: u }), fetchRobots: async (o) => ({ ok: true, status: 200, url: `${o}/robots.txt`, headers: { "content-type": "text/plain" }, text: "" }),
    parse: (h, u) => serverOnpage(h, u, DOMParser), measure: { titlePx: () => 0, descPx: () => 0 }, pause: () => Promise.resolve(), inFlight: 1
  });
  expect(result.stopped).toEqual({ reason: "refused", status: 403 });
  vi.stubGlobal("fetch", popupFetch);
  opened = await loadPopup({
    panel: true,
    allSites: true,
    local: {
      popupState: { activeTab: "compare", compareMode: "list", urlList: { text: TEXT } },
      _cache: { "urllist::riverside-bikes.example": { data: { urls: parsed.urls, host: parsed.host, result }, ts: Date.now() - 2 * 60 * 1000 } }
    },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
});
afterAll(() => vi.unstubAllGlobals());

it("36. reopening shows the last list of this site, with when it was saved and why it stopped; Refresh runs it again", async () => {
  await vi.waitFor(() => expect($("list-card")).not.toBeNull(), { timeout: 3000 });
  expect($("list-urls").value).toBe(TEXT);
  expect($("list-result").querySelector(".cached-banner").textContent).toMatch(/Saved result from 2 min/);
  expect($("list-card").querySelector(".notice strong").textContent)
    .toBe(`Stopped: ${HOST} refused 3 requests in a row (HTTP 403). The site may block automated requests. 3 of 4 pages were checked.`);
  $("list-result").querySelector('[data-refresh="urllist"]').click();
  await vi.waitFor(() => expect($("list-card")?.querySelector(".notice strong")).toBeNull(), { timeout: 5000 });
  expect($("list-result").querySelector(".cached-banner")).toBeNull();
  expect($("list-card").querySelector("p .tag").textContent).toContain("No problems found by these checks on these 4 pages");
});

it("a tab switch in the side panel leaves a running list alone, and its result stays after the switch", async () => {
  let release;
  hold = new Promise((r) => { release = r; });
  $("run-list").click();
  await vi.waitFor(() => expect($("stop-list")).not.toBeNull());
  Object.assign(opened.tab, { url: "chrome://newtab/", title: "New Tab" });
  opened.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 1, windowId: 1 }));
  await vi.waitFor(() => expect($("panel-onpage").textContent).toContain("Open a web page to audit it"), { timeout: 3000 });
  expect($("stop-list")).not.toBeNull();
  release();
  hold = null;
  await vi.waitFor(() => expect($("list-card")).not.toBeNull(), { timeout: 5000 });
  expect($("list-card").querySelector("p .tag").textContent).toContain("on these 4 pages");
  // Back to a web page: the list stays.
  Object.assign(opened.tab, { url: FX.url, title: FX.title });
  opened.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 1, windowId: 1 }));
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  expect($("list-card")).not.toBeNull();
});

it("in the side panel, opening a page from the list leaves the stored tab alone: the panel stays and audits that tab itself", async () => {
  $("tab-compare").click();
  await vi.waitFor(async () => expect((await opened.storage.local.get("popupState")).popupState.activeTab).toBe("compare"));
  const a = $("list-card").querySelector("tbody th a");
  a.addEventListener("click", (e) => e.preventDefault(), { once: true });
  a.click();
  // Longer than the 150 ms the popup waits before it saves.
  await new Promise((r) => setTimeout(r, 400));
  expect((await opened.storage.local.get("popupState")).popupState.activeTab).toBe("compare");
});
