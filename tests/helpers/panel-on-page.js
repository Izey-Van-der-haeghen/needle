// A side panel opened with the toolbar button on the page itself, for "I've fixed it, check again" (the 1.1.0 browser
// round on the release candidate, F1). Chrome names a tab's address in onUpdated only when it differs from the last
// one it reported for that tab: here it hasn't named one since the panel began listening, so the first reload's
// "loading" names the page's own address, and the reloads after it come without one (the browser agent's traces).
import { expect, vi } from "vitest";
import { loadPopup } from "./popup-harness.js";
import { settle } from "./stale.js";
import { FX, scripting, seeded, line } from "./fix-tracker.js";

/** The line once the panel has audited the page, compared with the seeded audit of 2 days ago. */
export const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";

/**
 * Open the panel on the demo page and wait for its first audit. The page in the tab says its document's token (content.js
 * gives each document its own) and whether it has loaded; each reload gives it a new document as it commits (Chrome's
 * "loading"), and page.onCommit, if set, can then change what the new one says.
 * @returns {Promise<{popup: Object, page: {doc: string, readyState: string, onCommit: ?function(): void}}>}
 */
export async function panelOnPage() {
  const page = { doc: "doc-1", readyState: "complete", onCommit: null };
  let docs = 1;
  let popup = null;
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 50, scripting, reloadUrl: true,
    local: { snapshots: seeded() },
    tabHandlers: {
      ANALYZE_ONPAGE: () => ({ ...FX.onpage, url: popup?.tab.url || FX.url, readyState: page.readyState, doc: page.doc }),
      READY_STATE: () => ({ readyState: page.readyState, doc: page.doc })
    }
  });
  let reloading = false;
  const reload = popup.chrome.tabs.reload;
  popup.chrome.tabs.reload = (...args) => { reloading = true; return reload(...args); };
  popup.chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (!reloading || info.status !== "loading") return;
    reloading = false;
    page.doc = `doc-${++docs}`;
    if (page.onCommit) page.onCommit();
  });
  await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 6000 });
  await vi.waitFor(() => expect(document.getElementById("export-audit-header").hidden).toBe(false), { timeout: 6000 });
  await settle();
  return { popup, page };
}
