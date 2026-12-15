// @vitest-environment jsdom
// The toolbar popup's read once the page has loaded waits for a check the reader started on it
// (tests/popup-reread-checks-1.1.0.test.js). The read made at once asks whether the tab is still on the audit's
// address, and audits the address it moved to (tests/popup-fix-tracker-popup-loading-moved-1.1.0.test.js). The read
// that waited for the check didn't: when the page moved to another address while the check ran, the popup read the
// new document when the check ended and showed it under the old address, recorded nothing, and never audited the
// address the tab was on. Now that read asks too, and audits the new address.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { FX, OTHER, $, line } from "./helpers/fix-tracker.js";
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
// The page's reads: the page the tab moves to has its own title, and its canonical is its own address.
const onpage = {};

let t;
beforeAll(async () => {
  vi.stubGlobal("fetch", fetch);
  t = await openOnLoadingTab({ doc: "doc-1", onpage, popup: { allSites: true, runtime } });
});
afterAll(() => vi.unstubAllGlobals());

it("audits the address the tab moved to while the read waited for a check", async () => {
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  const before = await t.entry(OTHER);
  pageLoaded(t);
  // Past the 400 ms after Chrome's "complete" and one round of asking the page (2 s): the read waits for the check.
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);

  // The page sends its tab elsewhere before the check ends.
  Object.assign(onpage, { title: "Brake repairs | Riverside Bikes", canonical: OTHER });
  pageMoved(t, OTHER, "doc-2");
  await new Promise((r) => setTimeout(r, 600));
  release();

  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
  await vi.waitFor(async () => expect((await t.entry(OTHER)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
  await t.finished();
  // One read once the check ended: the page the tab is on, under its own address.
  expect(t.audits()).toBe(n + 1);
  expect((await t.history()).map((h) => [h.url, h.title])).toEqual([[OTHER, "Brake repairs | Riverside Bikes"]]);
  expect((await t.entry(OTHER)).fx.prev).toEqual(before.fx.cur);
  expect(await t.entry(FX.url)).toEqual(SEEDED[snapText(FX.url)]);
});
