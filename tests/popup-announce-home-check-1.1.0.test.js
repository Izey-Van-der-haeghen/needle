// @vitest-environment jsdom
// Step 11 of 1.1.0, X11 step b: "Check the home page" says one sentence in #sr-status when it is done, and
// it is the headline the screen shows under the button: "Home page checked: …", or the error notice's
// title. While it runs, the result area is a status that says what it does. Nothing else in the fold
// speaks over it. (tests/popup-announcements.test.js is frozen: new announcements get their own file.)
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, shown, wait } from "./helpers/announce.js";
import { startNewAudit, settle } from "./helpers/stale.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const HOME = `${SITE}/`;
const $ = (id) => document.getElementById(id);

const HOME_PAGE = `<!doctype html><html lang="en"><head><title>Riverside Bikes</title><meta property="og:site_name" content="Riverside Bikes">
  <link rel="icon" href="/favicon.png" type="image/png" sizes="32x32"></head><body><h1>Riverside Bikes</h1></body></html>`;
let site = {};
let held = null;
const pageFetchAll = (requests) => Promise.all((requests || []).map(async (r) => {
  if (held && r.url === HOME) await held.promise;
  const p = site[r.url] || FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: r.body === false ? "" : p.text, truncated: false };
}));

// jsdom loads no image: the favicon measures 32×32 as Chrome would draw it.
class FakeImage {
  set src(v) { this._src = v; setTimeout(() => { this.naturalWidth = 32; this.naturalHeight = 32; this.onload?.(); }, 0); }
  get src() { return this._src; }
}

const log = [];
beforeAll(async () => {
  vi.stubGlobal("Image", FakeImage);
  site = { [HOME]: { status: 200, headers: { "content-type": "text/html" }, text: HOME_PAGE }, [`${SITE}/favicon.png`]: { status: 200, headers: { "content-type": "image/png" }, text: "" } };
  await loadPopup({ scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? await pageFetchAll(args?.[0]) : undefined }] });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  new MutationObserver(() => log.push(said())).observe($("sr-status"), { childList: true, characterData: true, subtree: true });
});
afterAll(() => vi.unstubAllGlobals());

it("while it runs, the result area is a status that says what it does", async () => {
  let release;
  held = { promise: new Promise((r) => { release = r; }) };
  $("site-block").open = true;
  $("home-check").click();
  await vi.waitFor(() => expect($("home-check-result").querySelector('.loading[role="status"]')?.textContent).toBe("Reading the home page…"));
  release();
  held = null;
  await wait(/^Home page checked/);
});

it("says the headline the screen shows, once, and nothing after it", async () => {
  await startNewAudit();
  log.length = 0;
  $("site-block").open = true;
  $("home-check").click();
  const text = await wait("Home page checked: no problems found");
  expect(shown($("home-check-result"))).toBe(text);
  await settle();
  await settle();
  expect(said()).toBe(text);
  expect(log.filter(Boolean)).toEqual([text]);
});

it("an error says the notice's title, which the screen shows with why", async () => {
  site[HOME] = { status: 503, headers: { "content-type": "text/html" }, text: "" };
  await startNewAudit();
  $("site-block").open = true;
  $("home-check").click();
  const text = await wait("Needle could not read the home page");
  expect(shown($("home-check-result"))).toBe(text);
  expect($("home-check-result").querySelector(".notice div").textContent).toBe("It answered HTTP 503.");
});
