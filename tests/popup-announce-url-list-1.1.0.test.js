// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5): a list of pages says one sentence when its result is drawn, the headline the screen
// shows: the verdict line, or the notice that says why the run stopped (review minor 9). The loading line is
// already a status region, so the start isn't announced a second time. (tests/popup-announcements.test.js is
// frozen: new announcements get their own file.)
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { shown } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const SHELL = '<!doctype html><html lang="en"><head><title>App</title><meta name="viewport" content="width=device-width"></head><body><div id="root"></div></body></html>';
const answer = (url, { status = 200, text = "", type = "text/html" } = {}) => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
const server = {};
async function popupFetch(url) {
  if (url.endsWith("/robots.txt")) return answer(url, { text: "User-agent: *\nDisallow:\n", type: "text/plain" });
  return answer(url, server[url] || { status: 404 });
}
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const $ = (id) => document.getElementById(id);
const log = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", popupFetch);
  await loadPopup({
    allSites: true,
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  new MutationObserver(() => { const t = $("sr-status").textContent; if (t) log.push(t); })
    .observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  $("tab-compare").click();
  $("compare-mode-list").click();
});
afterAll(() => vi.unstubAllGlobals());

async function runAndListen(lines) {
  const from = log.length;
  $("list-urls").value = lines.join("\n");
  $("list-urls").dispatchEvent(new Event("input", { bubbles: true }));
  $("list-card")?.setAttribute("data-old", "");
  $("run-list").click();
  await vi.waitFor(() => expect(document.querySelector("#list-card:not([data-old])")).not.toBeNull(), { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 300));
  return log.slice(from);
}

it("says the verdict line once, as the screen shows it", async () => {
  server[`${SITE}/gone`] = { status: 404 };
  server[`${SITE}/gone2`] = { status: 410 };
  const said = await runAndListen([`${SITE}/gone`, `${SITE}/gone2`]);
  expect(shown($("list-result"))).toBe("2 of 2 pages have a critical or high problem");
  expect(said).toEqual([shown($("list-result"))]);
});

it("pages built with JavaScript: says the explicit verdict the screen shows", async () => {
  for (const p of ["/s1", "/s2", "/s3"]) server[`${SITE}${p}`] = { text: SHELL };
  const said = await runAndListen([`${SITE}/s1`, `${SITE}/s2`, `${SITE}/s3`]);
  expect(shown($("list-result"))).toBe("Most of these pages have little text in the server HTML, so this check can't judge them");
  expect(said).toEqual([shown($("list-result"))]);
});

it("a run that stopped says why, as the notice above the verdict shows it", async () => {
  server[`${SITE}/busy`] = { status: 503 };
  const said = await runAndListen([`${SITE}/busy`, `${SITE}/gone`]);
  expect(shown($("list-result"))).toMatch(/^Stopped: www\.riverside-bikes\.example answered 503 \(busy or down\)\./);
  expect(said).toEqual([shown($("list-result"))]);
});
