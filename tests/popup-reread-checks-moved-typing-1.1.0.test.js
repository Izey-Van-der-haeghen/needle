// @vitest-environment jsdom
// As tests/popup-reread-checks-moved-1.1.0.test.js, while the reader types in "Check a keyword": the read that waited
// for a check also waits until they leave the box (tests/popup-reread-checks-typing-1.1.0.test.js). When the page had
// moved to another address meanwhile, leaving the box read the new document under the old address. Now it audits the
// address the tab is on.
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
const onpage = {};

let t;
beforeAll(async () => {
  vi.stubGlobal("fetch", fetch);
  t = await openOnLoadingTab({ doc: "doc-1", onpage, popup: { allSites: true, runtime } });
});
afterAll(() => vi.unstubAllGlobals());

it("audits the address the tab moved to once the reader leaves the keyword box", async () => {
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  pageLoaded(t);
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);

  const box = $("kw-input");
  box.focus();
  box.value = "brake pads";
  box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
  release();
  await vi.waitFor(() => expect(status()).toMatch(/^\d+ links checked: \d+ work$/));
  // The page sends its tab elsewhere while the reader is still in the box: nothing is read under them.
  Object.assign(onpage, { title: "Brake repairs | Riverside Bikes", canonical: OTHER });
  pageMoved(t, OTHER, "doc-2");
  await new Promise((r) => setTimeout(r, 1000));
  expect(t.audits()).toBe(n);
  expect(document.activeElement).toBe(box);

  $("kw-check").focus();
  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
  await t.finished();
  await vi.waitFor(async () => expect((await t.history()).map((h) => [h.url, h.title])).toEqual([[OTHER, "Brake repairs | Riverside Bikes"]]), { timeout: 6000 });
  expect(t.audits()).toBe(n + 1);
  expect(await t.entry(FX.url)).toEqual(SEEDED[snapText(FX.url)]);
});
