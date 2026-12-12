import { readablePageError, isNoAccess } from "./errors.js";
/**
 * Send a runtime message to the service worker, with one retry after a short
 * backoff in case the worker is still starting. A reply of `{error}` is thrown.
 * @param {Object} msg
 * @param {number} [retries=1]
 * @returns {Promise<any>}
 */
export async function sendWithRetry(msg, retries = 1) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await chrome.runtime.sendMessage(msg);
      if (res !== undefined) {
        if (res && typeof res === "object" && res.error && Object.keys(res).length <= 2) throw new Error(res.error);
        return res;
      }
    } catch (e) {
      // Chrome stopped the worker mid-request. No retry: it may be a paid call that already ran.
      if (/message channel closed|message port closed/i.test(e?.message || "")) throw new Error("Needle's background worker stopped before it answered. Try again.", { cause: e });
      if (i === retries || !/Receiving end|Could not establish/i.test(e?.message || "")) throw e;
    }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error("Needle's background worker did not answer. Try again.");
}

/**
 * Make sure content.js runs in the tab. Needle has no content script on every
 * page: it injects this one only after the user opens the popup (activeTab).
 * content.js guards itself, so injecting it again is harmless.
 * @param {number} tabId
 */
async function ensureContentScript(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
}

/**
 * Send a message to the tab's content script, injecting it first when needed.
 * A reply of `{__error}` means the script ran but failed; that is thrown as is,
 * without re-injecting.
 * @param {number} tabId
 * @param {Object} msg
 * @returns {Promise<any>}
 * @throws {Error} when the page can't be read (chrome:// pages, the Web Store, PDFs...)
 */
export async function safeSendTabMessage(tabId, msg) {
  let res;
  try {
    res = await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    try {
      await ensureContentScript(tabId);
      res = await chrome.tabs.sendMessage(tabId, msg);
    } catch (e2) {
      const err = new Error(readablePageError(e2?.message));
      err.cause = e2;
      // The side panel offers "Allow access" for this case.
      err.noAccess = isNoAccess(e2?.message);
      throw err;
    }
  }
  if (res && typeof res === "object" && res.__error) throw new Error(res.__error);
  return res;
}

/** How long "I've fixed it, check again" (X3) waits for the reloaded page before it gives up. */
export const RELOAD_LIMIT_MS = 30000;

/**
 * Reload a tab past the browser cache and wait until the page has loaded again. As the X3 reload probe saw
 * Chrome: tabs.reload resolves at once; tabs.get says "loading" with a pendingUrl within 250 ms while the
 * request is on its way, and onUpdated says "loading" only when the server answers (seconds later on a slow
 * server). A reload that never started (a "Leave site?" or resend prompt the user cancelled) leaves the tab
 * "complete" without a pendingUrl and sends no event. While a prompt stays open the page can't be read, so the
 * time limit never ends in "loaded".
 * A frame that keeps loading (a widget, a long-poll frame) keeps the tab "loading", and no "complete" comes. So
 * while the tab is loading with no navigation under way, each poll also asks the page (askPage, READY_STATE): a
 * document other than the one before the reload (its token, asked before the reload is) that has loaded ends the
 * wait too. Until the reload commits the old document answers, with the old token: that never ends it.
 * @param {Object} tabs - chrome.tabs (passed in, so it runs without Chrome)
 * @param {number} tabId
 * @param {(() => Promise<{readyState?: string, doc?: string}|null>)|null} [askPage] - asks the page in the tab
 *   (passed in, so it runs without Chrome); without it, or when the page gives no token before the reload, only
 *   Chrome's "complete" ends the wait
 * @param {{limitMs?: number, graceMs?: number, pollMs?: number}} [opts] - graceMs: how long a tab that is
 *   complete without a pendingUrl may still start its reload
 * @returns {Promise<"complete"|"not-reloaded"|"timeout">} rejects when Chrome refuses the reload or the tab is gone
 */
export function waitForTabLoad(tabs, tabId, askPage = null, { limitMs = RELOAD_LIMIT_MS, graceMs = 1000, pollMs = 250 } = {}) {
  return new Promise((resolve, reject) => {
    let sawLoading = false;
    let done = false;
    let poll = null;
    let limit = null;
    // The page's token before the reload: asked first, so the old document answers it.
    const ask = () => { try { return Promise.resolve(askPage()).catch(() => null); } catch { return Promise.resolve(null); } };
    const before = askPage ? ask() : null;
    let asking = false;
    /** Whether a new document in the tab says it has loaded. One question at a time: a read can hang (a prompt). */
    const newPageLoaded = async () => {
      if (!before || asking) return false;
      asking = true;
      try {
        const token = (await before)?.doc;
        if (!token) return false;
        const now = await ask();
        return !!now?.doc && now.doc !== token && now.readyState === "complete";
      } finally {
        asking = false;
      }
    };
    const finish = (settle, value) => {
      if (done) return;
      done = true;
      clearInterval(poll);
      clearTimeout(limit);
      tabs.onUpdated.removeListener(onUpdated);
      settle(value);
    };
    const onUpdated = (id, info) => {
      if (id !== tabId) return;
      if (info?.status === "loading") sawLoading = true;
      else if (info?.status === "complete" && sawLoading) finish(resolve, "complete");
    };
    // The listener goes first: the events may come before reload's promise settles.
    tabs.onUpdated.addListener(onUpdated);
    let reloading;
    try {
      reloading = Promise.resolve(tabs.reload(tabId, { bypassCache: true }));
    } catch (e) {
      reloading = Promise.reject(e);
    }
    reloading.then(() => {
      if (done) return;
      let waited = 0;
      poll = setInterval(async () => {
        waited += pollMs;
        let tab;
        try { tab = await tabs.get(tabId); } catch (e) { finish(reject, e); return; }
        if (done || tab?.pendingUrl) return;
        if (tab?.status === "complete") {
          if (sawLoading) finish(resolve, "complete");
          else if (waited >= graceMs) finish(resolve, "not-reloaded");
        } else if (await newPageLoaded()) {
          finish(resolve, "complete");
        }
      }, pollMs);
      limit = setTimeout(() => finish(resolve, "timeout"), limitMs);
    }, (e) => finish(reject, e));
  });
}
