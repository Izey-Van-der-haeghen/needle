// @vitest-environment jsdom
// Step 23 of 1.1.0: the side panel follows the tab. The release check's result and its staging-refs belong
// to the page they were made for, so another tab clears them, also a tab that isn't a web page (no audit
// runs there, so only startForTab clears them).
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const PATH = new URL(FX.url).pathname;
const STAGING = "https://staging.riverside-bikes.example";
// Live links to staging once: a leak, and staging-refs in Fix this first.
const LIVE_PAGE = FX.pages[FX.url].text.replace("</main>", `<p><a href="${STAGING}/contact/">Contact us</a></p></main>`);
const served = { ...FX.pages, [FX.url]: { ...FX.pages[FX.url], text: LIVE_PAGE } };
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = served[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const answer = (url, status, text, type = "text/html; charset=utf-8") => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
const extensionFetch = async (url) => {
  if (url === `${STAGING}${PATH}`) return answer(url, 200, FX.pages[FX.url].text.replaceAll(SITE, STAGING));
  if (url === `${STAGING}/robots.txt`) return answer(url, 200, "User-agent: *\nDisallow:\n", "text/plain");
  return answer(url, 404, "");
};

const $ = (id) => document.getElementById(id);
const findingIds = () => [...document.querySelectorAll("#findings-slot .finding-title")].map((t) => t.id.replace(/^ft-/, ""));
let opened;

beforeAll(async () => {
  vi.stubGlobal("fetch", extensionFetch);
  opened = await loadPopup({
    panel: true,
    allSites: true,
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  $("tab-compare").click();
  $("compare-mode-release").click();
  $("release-host").value = "staging.riverside-bikes.example";
  $("release-host").dispatchEvent(new Event("input", { bubbles: true }));
});
afterAll(() => vi.unstubAllGlobals());

it("switching to a tab that isn't a web page clears the release result and its finding", async () => {
  $("run-release").click();
  await vi.waitFor(() => expect($("release-card")).not.toBeNull(), { timeout: 3000 });
  await vi.waitFor(() => expect(findingIds()).toContain("staging-refs"));

  Object.assign(opened.tab, { url: "chrome://newtab/", title: "New Tab" });
  opened.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 1, windowId: 1 }));
  await vi.waitFor(() => expect($("panel-onpage").textContent).toContain("Open a web page to audit it"), { timeout: 3000 });
  expect($("release-card")).toBeNull();
  expect($("release-result").innerHTML.trim()).toBe("");
  expect(findingIds()).not.toContain("staging-refs");
});
