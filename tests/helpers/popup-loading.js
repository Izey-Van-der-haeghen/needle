// The toolbar popup opened on a tab that is still loading (step 27b of 1.1.0), for the tests named
// popup-fix-tracker-popup-loading-*. Each test file opens one popup: popup.js loads once per file.
import { expect, vi } from "vitest";
import { loadPopup } from "./popup-harness.js";
import { settle } from "./stale.js";
import { FX, OTHER, scripting, seeded, $, line } from "./fix-tracker.js";
import { snapText } from "../../lib/changes.js";
import { cacheKey, pageId } from "../../lib/cache.js";

// The demo page audited 2 days ago, /repairs/brakes/ 3 days ago.
export const SEEDED = { ...seeded(), ...seeded({ url: OTHER, daysAgo: 3 }) };

/**
 * Open the popup on the demo page while it is still loading (its H1 isn't in the document yet, and the document
 * says it hasn't loaded: readyState "interactive"), and wait for its first read to be drawn and settled.
 * @param {Object} [opts]
 * @param {string} [opts.doc] - the document's token, as content.js gives each document (the page's reads and
 *   READY_STATE answer it; a test changes state.doc for a new document); without it the page gives none
 * @param {Object} [opts.onpage] - fields to change in the page's reads
 * @param {Object} [opts.popup] - more loadPopup options (allSites, runtime, scripting, panel …); its tabHandlers
 *   come on top of the page's own
 * @returns {Promise<Object>} the popup (loadPopup's answer), `state` ({loading}: the page reads half-loaded, and says
 *   so, while true; {doc}: its token), and helpers to read what the popup recorded and to fire the tab's onUpdated
 *   events
 */
export async function openOnLoadingTab({ doc, onpage = {}, popup: more = {} } = {}) {
  const state = { loading: true, doc };
  let popup;
  const readyState = () => (state.loading ? "interactive" : "complete");
  const token = () => (state.doc === undefined ? {} : { doc: state.doc });
  const read = () => {
    const page = { ...FX.onpage, ...onpage, url: popup?.tab.url || FX.url, readyState: readyState(), ...token() };
    return state.loading ? { ...page, headings: FX.onpage.headings.filter((h) => h.level !== 1) } : page;
  };
  popup = await loadPopup({
    locks: true, queryDelay: 20, scripting, tab: { status: "loading" },
    local: { snapshots: SEEDED },
    ...more,
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: readyState(), ...token() }), ...more.tabHandlers }
  });
  const t = {
    popup, state,
    audits: () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length,
    entry: async (url) => (await popup.storage.local.get("snapshots")).snapshots[snapText(url)],
    history: async () => (await popup.storage.local.get("history")).history || [],
    cachedRead: async (url) => (await popup.storage.local.get("_cache"))._cache?.[cacheKey("onpage", pageId(url))],
    updated: (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab })),
    finished: () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 })
  };
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
  await t.finished();
  await settle();
  await settle();
  return t;
}

/** The page finishes loading, and Chrome says so. */
export function pageLoaded(t) {
  t.state.loading = false;
  t.popup.tab.status = "complete";
  t.updated({ status: "complete" });
}

/**
 * The page sends its tab to another address (a script or meta-refresh redirect): another document, loaded there.
 * Chrome says the tab is loading at the new address, then complete.
 * @param {Object} t - openOnLoadingTab's answer
 * @param {string} url - the address the tab ends on
 * @param {string} doc - the new document's token
 */
export function pageMoved(t, url, doc) {
  t.popup.tab.url = url;
  t.state.doc = doc;
  t.state.loading = false;
  t.popup.tab.status = "loading";
  t.updated({ status: "loading", url });
  t.popup.tab.status = "complete";
  t.updated({ status: "complete" });
}
