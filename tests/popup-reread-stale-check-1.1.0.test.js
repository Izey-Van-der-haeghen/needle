// @vitest-environment jsdom
// The toolbar popup's read once the page has loaded waits for a check the reader started on the audit on screen, so
// its answer stays (tests/popup-reread-checks-1.1.0.test.js). A check started before Refresh belongs to an audit that
// is over: its answer is dropped whatever happens, so the read once loaded must not wait for it. It did: the
// half-loaded read stayed on screen, and History recorded nothing, until that check ended (up to minutes for a big
// link check).
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { $ } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

let held = null;
const runtime = {
  CHECK_LINKS: vi.fn(async ({ urls }) => {
    if (held) await held.promise;
    return { data: urls.map((url) => ({ url, kind: "ok", status: 200 })) };
  })
};
/** The extension page's fetch: no network. */
const fetch = vi.fn(async (url) => ({ ok: true, status: 200, url: String(url), redirected: false, body: null, type: "basic",
  headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
  text: async () => "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><h1>x</h1></body></html>" }));

let t;
beforeAll(async () => {
  vi.stubGlobal("fetch", fetch);
  t = await openOnLoadingTab({ doc: "doc-1", popup: { allSites: true, runtime } });
});
afterAll(() => vi.unstubAllGlobals());

const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();

it("reads the loaded page at once when the only check still running was started before Refresh", async () => {
  let release;
  held = { promise: new Promise((r) => { release = r; }) };
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  // Refresh while the page is still loading: a new audit, still half-loaded, and the link check's answer is stale.
  const n0 = t.audits();
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  await vi.waitFor(() => expect(t.audits()).toBe(n0 + 1));
  await t.finished();
  const n = t.audits();
  const recordedAt = (await t.history())[0]?.ts;
  pageLoaded(t);
  // Within the 400 ms after Chrome's "complete" and one round of asking the page (2 s), as without a check running.
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 2500 });
  await t.finished();
  await vi.waitFor(async () => expect((await t.history())[0]?.ts).not.toBe(recordedAt), { timeout: 4000 });
  // The stale check ends later: its answer is dropped, and nothing is read again for it.
  held = null;
  release();
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n + 1);
  expect(status()).toBe("");
  expect($("check-broken").textContent).toBe("Check if links work");
});
