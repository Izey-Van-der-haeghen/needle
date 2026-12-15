// @vitest-environment jsdom
// The side panel, as the toolbar popup (tests/popup-reread-checks-moved-1.1.0.test.js): its read once the page has
// loaded waited for a check the reader started, and when the page moved to another address while the check ran, that
// read ran when the check ended, before the panel followed its tab there: the new document was drawn under the old
// address, then read a second time. Now the read that waited asks whether the tab is still on the audit's address,
// and leaves a tab that moved to the panel, which audits the new address once.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { FX, OTHER, $ } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { displayUrl } from "../lib/popup-helpers.js";
import { openOnLoadingTab, pageLoaded, pageMoved, SEEDED } from "./helpers/popup-loading.js";

let release;
const held = new Promise((r) => { release = r; });
const runtime = { CHECK_LINKS: vi.fn(async ({ urls }) => { await held; return { data: urls.map((url) => ({ url, kind: "ok", status: 200 })) }; }) };
/** The extension page's fetch: no network. */
const fetch = vi.fn(async (url) => ({ ok: true, status: 200, url: String(url), redirected: false, body: null, type: "basic",
  headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
  text: async () => "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><h1>x</h1></body></html>" }));
const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();
const TITLE = "Brake repairs | Riverside Bikes";
const onpage = {};

let t;
beforeAll(async () => {
  vi.stubGlobal("fetch", fetch);
  t = await openOnLoadingTab({ doc: "doc-1", onpage, popup: { panel: true, allSites: true, runtime } });
});
afterAll(() => vi.unstubAllGlobals());

it("audits the address the tab moved to once, and never shows its page under the old address", async () => {
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  pageLoaded(t);
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);

  // Every time On-page shows the page the tab moved to, the address it shows it under.
  const shownUnder = [];
  const watch = new MutationObserver(() => {
    if ($("panel-onpage").textContent.includes(TITLE)) shownUnder.push($("current-url").textContent);
  });
  watch.observe($("panel-onpage"), { childList: true, subtree: true, characterData: true });
  // The page sends its tab elsewhere, and the check ends before the panel follows its tab there.
  Object.assign(onpage, { title: TITLE, canonical: OTHER });
  pageMoved(t, OTHER, "doc-2");
  release();

  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
  await t.finished();
  await vi.waitFor(async () => expect((await t.history()).map((h) => [h.url, h.title])).toEqual([[OTHER, TITLE]]), { timeout: 6000 });
  await new Promise((r) => setTimeout(r, 1500));
  watch.disconnect();
  expect(shownUnder.length).toBeGreaterThan(0);
  expect(new Set(shownUnder)).toEqual(new Set([displayUrl(OTHER)]));
  expect(t.audits()).toBe(n + 1);
  expect(await t.entry(FX.url)).toEqual(SEEDED[snapText(FX.url)]);
});
