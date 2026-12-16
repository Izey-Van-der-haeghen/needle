// Loads the real popup.html, theme-boot.js and popup.js into the jsdom of a test file
// (// @vitest-environment jsdom), with a chrome stub adapted from dev/preview/chrome-stub.js
// and the demo fixture. No network. One popup per test file: popup.js is a module and runs once.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Paths, not URL objects: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");

/**
 * @param {Object} [opts]
 * @param {boolean} [opts.panel] - behave as the side panel
 * @param {string|null} [opts.activeTab] - a tab saved from an earlier visit ("technical", "ai" …)
 * @param {Object} [opts.local] - more chrome.storage.local data
 * @param {Object} [opts.sync] - more chrome.storage.sync data
 * @param {Object} [opts.onpage] - fields to change in the demo page's ANALYZE_ONPAGE answer
 * @param {string} [opts.unreadable] - a Chrome error text, to act as a tab Needle can't read (no internet, the Web Store …)
 * @param {Object<string, Function>} [opts.tabHandlers] - more answers to chrome.tabs.sendMessage, by msg.type:
 *   (msg) => answer, or a promise; a throw or a rejected promise makes sendMessage reject
 * @param {Object<string, Function>} [opts.runtime] - answers to chrome.runtime.sendMessage (the worker), by msg.type;
 *   other types get {error: "test: TYPE"}
 * @param {Function} [opts.scripting] - replaces chrome.scripting.executeScript (the server check runs through it)
 * @param {boolean} [opts.allSites] - access to websites is granted (permissions.contains answers true)
 * @param {boolean} [opts.deferChanges] - hold chrome.storage.local.onChanged until deliverChanges(), the way a
 *   change from another view can arrive after this view's own write
 * @param {"load"|"frame"|"never"|"stuck"|"fail"} [opts.reload] - what chrome.tabs.reload does, as Chrome did in the X3
 *   reload probe: "load" (default): the navigation is pending (tabs.get says loading, with a pendingUrl), then onUpdated
 *   says loading, then complete; "frame": as "load", but a frame on the reloaded page keeps loading, so the tab stays
 *   loading and no complete comes (the 1.1.0 browser round, part 3, F2); "never": nothing happens (a prompt the user
 *   cancelled); "stuck": pending for good; "fail": it rejects. setReload(mode) changes it and puts the tab back to
 *   complete.
 * @param {boolean} [opts.reloadUrl] - the reload's "loading" event names the tab's address ({status, url}), as Chrome's
 *   does when it hasn't reported that tab's address before: the first reload of a page the side panel was opened on
 *   with the toolbar button. Without it (default) the event has no url, as Chrome's once it has reported the address
 *   (after the panel followed a navigation there). setReloadUrl(on) changes it.
 * @param {boolean} [opts.locks] - a navigator.locks stand-in: one holder per name, the others wait in order, as
 *   Web Locks do (without it, withStoreLock just runs). heldLocks() names the locks held now.
 * @param {number} [opts.queryDelay] - ms before chrome.tabs.query answers: in Chrome it is a round trip, not a
 *   microtask
 * @param {Object} [opts.tab] - fields of the active tab at the start, such as {status: "loading"}: a tab that is
 *   still loading when the popup or side panel opens
 * @returns {Promise<{markedBeforePopupJs: boolean, storage: Object, chrome: Object, tab: Object, tabMessages: Object[],
 *   deliverChanges: () => Promise<void>, reloads: Object[], setReload: (mode: string) => void,
 *   setReloadUrl: (on: boolean) => void}>} whether theme-boot.js
 *   marked the side panel; the stubbed chrome.storage (to read what the popup saved) and the whole stub (its
 *   onUpdated/onActivated listeners are in `_all`); the active tab, which a test may change (tabs.query and tabs.get
 *   answer with it); every chrome.tabs.sendMessage message, in order; a function that delivers the held onChanged
 *   events; every chrome.tabs.reload call ({tabId, props}); and the reload mode's setter, and
 *   reloadUrl's
 */
export async function loadPopup({ panel = false, activeTab = null, local = {}, sync = {}, onpage = {}, unreadable = "",
  tabHandlers: moreTabHandlers = {}, runtime = {}, scripting = null, allSites = false, deferChanges = false, reload = "load",
  reloadUrl = false, locks = false, queryDelay = 0, tab: startTab = {} } = {}) {
  history.replaceState(null, "", "/popup.html");
  const inner = read("popup.html").replace(/^[\s\S]*?<html[^>]*>/i, "").replace(/<\/html>[\s\S]*$/i, "").replace(/<script[\s\S]*?<\/script>/gi, "");
  document.documentElement.innerHTML = inner;
  globalThis.matchMedia = window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  // jsdom has no scrolling; Refresh keeps the reader's scroll position with these.
  window.scrollTo = window.scrollBy = () => {};
  // jsdom has no canvas; Needle measures snippet widths with one.
  HTMLCanvasElement.prototype.getContext = () => ({ font: "", measureText: (t) => ({ width: String(t).length * 8 }) });

  const FX = JSON.parse(read("dev/preview/fixtures/riverside.json"));
  const MANIFEST = JSON.parse(read("manifest.json"));
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  // A moment later, like a message to another context; fn may return a promise.
  const later = (fn) => new Promise((res) => setTimeout(res, 0)).then(fn).then(clone);
  const listeners = () => { const s = new Set(); return { addListener: (f) => s.add(f), removeListener: (f) => s.delete(f), hasListener: (f) => s.has(f), _all: s }; };
  // Like Chrome, a write tells the area's and the global onChanged listeners, a moment later.
  const anyChange = listeners();
  const held = [];
  const area = (seed, areaName) => {
    const data = clone(seed) || {};
    const own = listeners();
    const tell = (changes) => {
      if (!Object.keys(changes).length) return;
      const deliver = () => { own._all.forEach((f) => f(clone(changes))); anyChange._all.forEach((f) => f(clone(changes), areaName)); };
      if (deferChanges && areaName === "local") held.push(deliver);
      else setTimeout(deliver, 0);
    };
    const pick = (keys) => {
      if (keys == null) return clone(data);
      if (typeof keys === "string") keys = [keys];
      if (Array.isArray(keys)) return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, clone(data[k])]));
      return Object.fromEntries(Object.entries(keys).map(([k, d]) => [k, k in data ? clone(data[k]) : d]));
    };
    return { get: async (k) => pick(k),
      set: async (o) => { const ch = {}; for (const [k, v] of Object.entries(clone(o))) { ch[k] = { oldValue: clone(data[k]), newValue: v }; data[k] = v; } tell(ch); },
      remove: async (ks) => { const ch = {}; [].concat(ks).forEach((k) => { if (k in data) { ch[k] = { oldValue: data[k] }; delete data[k]; } }); tell(ch); },
      clear: async () => {}, setAccessLevel: async () => {}, onChanged: own };
  };
  const TAB = { id: 1, windowId: 1, url: FX.url, title: FX.title, active: true, status: "complete", ...startTab };
  // GET_VITALS (step 19): a good reading of the demo page, its hero image the largest element, nothing moved.
  const vitals = () => ({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
    navPath: new URL(FX.url).pathname, path: new URL(FX.url).pathname, vis: [{ name: "visible", t: 0 }],
    lcps: [{ t: 1840, size: 79125, url: new URL("/img/workshop-hero.jpg", FX.url).href, bytes: 412000, el: 0 }], shifts: [], shiftCount: 0,
    els: [{ tag: "img", desc: "img", text: "", imgDomIndex: 1, lazy: true, fetchpriority: "" }] });
  const tabHandlers = { ANALYZE_ONPAGE: () => ({ ...FX.onpage, ...onpage }), GET_RENDERED: () => FX.rendered, GET_MAIN_TEXT: () => FX.main, GET_VITALS: vitals, ...moreTabHandlers };
  const tabMessages = [];
  // chrome.tabs.reload, as the X3 reload probe saw it: it resolves at once, before any event.
  const onUpdated = listeners();
  const reloads = [];
  let reloadMode = reload;
  let namesUrl = reloadUrl;
  const fireUpdated = (info) => onUpdated._all.forEach((f) => f(TAB.id, info, clone(TAB)));
  const tabsReload = async (tabId, props) => {
    reloads.push({ tabId, props: clone(props) });
    if (reloadMode === "fail") throw new Error("Cannot access contents of the page.");
    if (reloadMode === "never") return;
    setTimeout(() => {
      Object.assign(TAB, { status: "loading", pendingUrl: TAB.url });
      if (reloadMode === "stuck") return;
      setTimeout(() => {
        delete TAB.pendingUrl;
        fireUpdated(namesUrl ? { status: "loading", url: TAB.url } : { status: "loading" });
        if (reloadMode === "frame") return;
        setTimeout(() => { TAB.status = "complete"; fireUpdated({ status: "complete" }); }, 20);
      }, 20);
    }, 10);
  };
  const setReload = (mode) => { reloadMode = mode; TAB.status = "complete"; delete TAB.pendingUrl; };
  const setReloadUrl = (on) => { namesUrl = on; };
  // Web Locks: each name has one holder; a request waits for the ones before it.
  const lockQueues = new Map();
  const lockHolders = new Set();
  if (locks) {
    Object.defineProperty(navigator, "locks", { configurable: true, value: { request: (name, fn) => {
      const run = (lockQueues.get(name) || Promise.resolve()).then(async () => { lockHolders.add(name); try { return await fn(); } finally { lockHolders.delete(name); } });
      lockQueues.set(name, run.catch(() => {}));
      return run;
    } } });
  }
  const heldLocks = () => [...lockHolders];
  globalThis.chrome = window.chrome = {
    runtime: { id: "test", getURL: (p) => `${location.origin}/${p}`, getManifest: () => clone(MANIFEST), openOptionsPage() {},
      sendMessage: (m) => later(() => (runtime[m?.type] || (() => ({ error: "test: " + m?.type })))(clone(m))), onMessage: listeners(), onInstalled: listeners(), onStartup: listeners() },
    tabs: { query: async () => { if (queryDelay) await new Promise((r) => setTimeout(r, queryDelay)); return [clone(TAB)]; }, get: async () => clone(TAB),
      sendMessage: (tabId, m) => {
        tabMessages.push({ tabId, msg: clone(m) });
        return unreadable ? Promise.reject(new Error("Could not establish connection. Receiving end does not exist.")) : later(() => (tabHandlers[m?.type] || (() => undefined))(clone(m)));
      },
      create: async () => ({ id: 2 }), update: async () => clone(TAB), reload: tabsReload, onActivated: listeners(), onUpdated },
    windows: { getCurrent: async () => ({ id: 1 }) },
    scripting: { executeScript: (d) => (scripting ? scripting(d) : unreadable ? Promise.reject(new Error(unreadable)) : later(() => [{ result: undefined }])) },
    storage: { local: area({ popupState: { onboardingDismissed: true, ...(activeTab ? { activeTab } : {}) }, ...local }, "local"), sync: area({ theme: "light", ...sync }, "sync"), onChanged: anyChange },
    permissions: { contains: async () => allSites, request: async () => allSites, remove: async () => true, onAdded: listeners(), onRemoved: listeners() },
    extension: { getViews: ({ type } = {}) => (type === "popup" && !panel ? [window] : []) },
    commands: { getAll: async () => [] },
    i18n: { getMessage: () => "", getUILanguage: () => "en" },
    action: { setPopup: async () => {}, openPopup: async () => {} },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    contextMenus: { create() {}, removeAll: (cb) => cb && cb(), onClicked: listeners() }
  };
  (0, eval)(read("theme-boot.js"));
  const markedBeforePopupJs = document.documentElement.classList.contains("side-panel");
  await import(pathToFileURL(path.join(ROOT, "popup.js")).href);
  // Wait until the On-page tab shows something (an audit, a notice or an error), at most 3 s.
  for (let t = 0; t < 300 && !document.querySelector("#panel-onpage > *:not(.loading)"); t++) await new Promise((r) => setTimeout(r, 10));
  const deliverChanges = async () => { held.splice(0).forEach((f) => f()); await new Promise((r) => setTimeout(r, 0)); };
  return { markedBeforePopupJs, storage: globalThis.chrome.storage, chrome: globalThis.chrome, tab: TAB, tabMessages, deliverChanges, reloads, setReload, setReloadUrl, heldLocks };
}
