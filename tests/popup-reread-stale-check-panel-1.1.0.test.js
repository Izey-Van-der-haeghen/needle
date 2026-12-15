// @vitest-environment jsdom
// The side panel's read once a page has loaded waits for a check the reader started on the audit on screen
// (tests/popup-reread-checks-panel-1.1.0.test.js). A check started on another tab belongs to an audit that is over:
// its answer is dropped, so the read of the tab on screen must not wait for it. It did: tab B, which had loaded, kept
// its half-loaded read, and History recorded nothing for it, until tab A's link check ended.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, $ } from "./helpers/fix-tracker.js";

const SITE = new URL(FX.url).origin;
const OTHER_TAB = `${SITE}/other/`;
const page = { doc: "doc-A", loading: false };
let release;
const held = new Promise((r) => { release = r; });
/** The extension page's fetch: no network. */
const fetch = vi.fn(async (url) => ({ ok: true, status: 200, url: String(url), redirected: false, body: null, type: "basic",
  headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
  text: async () => "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><h1>x</h1></body></html>" }));

let p;
beforeAll(() => vi.stubGlobal("fetch", fetch));
afterAll(() => vi.unstubAllGlobals());

const reads = (tabId) => p.tabMessages.filter((m) => m.tabId === tabId && m.msg.type === "ANALYZE_ONPAGE").length;
const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();
const recorded = async (url) => ((await p.storage.local.get("history")).history || []).some((h) => h.url === url);

it("reads a tab that has loaded at once while a link check started on another tab still runs", async () => {
  const readyState = () => (page.loading ? "interactive" : "complete");
  p = await loadPopup({ panel: true, allSites: true,
    tabHandlers: {
      ANALYZE_ONPAGE: () => ({ ...FX.onpage, url: p ? p.tab.url : FX.url, doc: page.doc, readyState: readyState() }),
      READY_STATE: () => ({ readyState: readyState(), doc: page.doc })
    },
    runtime: { CHECK_LINKS: async ({ urls }) => { await held; return { data: urls.map((url) => ({ url, kind: "ok", status: 200 })) }; } }
  });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  // The reader switches to tab B, which is still loading.
  Object.assign(page, { doc: "doc-B", loading: true });
  Object.assign(p.tab, { id: 2, url: OTHER_TAB, status: "loading" });
  p.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 2, windowId: 1 }));
  await vi.waitFor(() => expect(reads(2)).toBe(1), { timeout: 3000 });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
  expect(await recorded(OTHER_TAB)).toBe(false);
  // Tab B loads: its read once loaded is its audit, recorded in History.
  page.loading = false;
  p.tab.status = "complete";
  p.chrome.tabs.onUpdated._all.forEach((f) => f(2, { status: "complete" }, { ...p.tab }));
  await vi.waitFor(() => expect(reads(2)).toBe(2), { timeout: 2500 });
  await vi.waitFor(async () => expect(await recorded(OTHER_TAB)).toBe(true), { timeout: 4000 });
  // Tab A's check ends later: tab B isn't read again for it, and shows no link check.
  release();
  await new Promise((r) => setTimeout(r, 2600));
  expect(reads(2)).toBe(2);
  expect(status()).toBe("");
}, 30000);
