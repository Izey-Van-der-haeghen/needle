// Step 17 of 1.1.0, X3: "I've fixed it, check again" reloads the tab past the browser cache and waits until it
// has loaded (lib/popup-messaging.js waitForTabLoad). The reload probe (notes/design-1.1.0/probes/RESULTS.md,
// "X3 reload probe") corrected the spec:
//  - tabs.reload resolves at once, before any event;
//  - onUpdated says "loading" only when the server answers (1.5 to 4 s on slow servers), while tabs.get says
//    "loading" with a pendingUrl within 250 ms. So tabs.get tells "not reloaded" (complete, no pendingUrl)
//    from "on its way" (loading with a pendingUrl); a wait for onUpdated's "loading" would give up on a slow
//    server;
//  - a page's "Leave site?" prompt that the user cancels: no request, no onUpdated, and tabs.get silently
//    returns to "complete". While the prompt is open the page can't be read, so a time limit never ends in
//    an audit.
// tabs is passed in, so this runs without Chrome. Fake timers: no wall-clock limits.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { waitForTabLoad, RELOAD_LIMIT_MS } from "../lib/popup-messaging.js";

const ID = 7;
/**
 * A tab Chrome would report, and the tabs API the function gets. steps: [ms after the reload, change] in order.
 * status: the tab's status before the reload ("loading" while a frame on the page keeps loading).
 */
function fakeTabs(steps = [], { reloadFails = false, status = "complete" } = {}) {
  const listeners = new Set();
  const tab = { id: ID, status, url: "https://e.com/p" };
  const api = {
    reloads: [],
    get: vi.fn(async (id) => { if (id !== ID) throw new Error("No tab with id"); return { ...tab }; }),
    reload: vi.fn(async (id, props) => {
      api.reloads.push([id, props]);
      if (reloadFails) throw new Error("Cannot access contents of the page");
      for (const [ms, change] of steps) setTimeout(() => change(tab, (info) => listeners.forEach((fn) => fn(ID, info, { ...tab }))), ms);
    }),
    onUpdated: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn), _all: listeners }
  };
  return api;
}
// What Chrome does, by the probe: the navigation is pending (tabs.get loading with a pendingUrl), the server
// answers (onUpdated loading, the pendingUrl is gone), the page has loaded (onUpdated complete).
const pending = (ms) => [ms, (t) => Object.assign(t, { status: "loading", pendingUrl: t.url })];
const answered = (ms) => [ms, (t, fire) => { delete t.pendingUrl; fire({ status: "loading" }); }];
const loaded = (ms) => [ms, (t, fire) => { t.status = "complete"; fire({ status: "complete" }); }];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Run the wait and step the clock until it settles or `ms` have passed; resolves to its answer or "pending".
 *  ask: the function that asks the page (READY_STATE), or none. */
async function settle(tabs, ms = RELOAD_LIMIT_MS + 5000, ask = undefined) {
  let out = "pending";
  const p = waitForTabLoad(tabs, ID, ask).then((r) => { out = r; }, (e) => { out = e; });
  for (let t = 0; t < ms && out === "pending"; t += 50) await vi.advanceTimersByTimeAsync(50);
  await p.catch(() => {});
  return out;
}

describe("waitForTabLoad: reload past the cache, then wait for the page", () => {
  it("reloads once, past the browser cache, and resolves complete once the reloaded page has loaded", async () => {
    const tabs = fakeTabs([pending(100), answered(400), loaded(700)]);
    expect(await settle(tabs)).toBe("complete");
    expect(tabs.reloads).toEqual([[ID, { bypassCache: true }]]);
    expect(tabs.onUpdated._all.size).toBe(0);
  });

  it("waits through a slow server: on its way for 4 s (tabs.get) before onUpdated says loading", async () => {
    const tabs = fakeTabs([pending(150), answered(4000), loaded(4600)]);
    expect(await settle(tabs)).toBe("complete");
  });

  it("a reload that never started: not reloaded, after a short wait", async () => {
    const tabs = fakeTabs([]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(200);
    // The probe saw the pending navigation within 250 ms: give it that before deciding.
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(3000);
    expect(out).toBe("not-reloaded");
    expect(tabs.onUpdated._all.size).toBe(0);
  });

  it("a Leave site? prompt that the user cancels: on its way, then back to complete without a load: not reloaded", async () => {
    const tabs = fakeTabs([pending(100), [6000, (t) => { t.status = "complete"; delete t.pendingUrl; }]]);
    expect(await settle(tabs)).toBe("not-reloaded");
  });

  it("still on its way at the time limit (a prompt left open, a page that never finishes): timeout, never complete", async () => {
    const tabs = fakeTabs([pending(100)]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(RELOAD_LIMIT_MS - 500);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(1000);
    expect(out).toBe("timeout");
    expect(RELOAD_LIMIT_MS).toBe(30000);
  });

  it("a reload Chrome refuses rejects, and leaves no listener", async () => {
    const tabs = fakeTabs([], { reloadFails: true });
    const out = await settle(tabs);
    expect(out).toBeInstanceOf(Error);
    expect(tabs.onUpdated._all.size).toBe(0);
  });

  it("a tab that is closed while it reloads rejects", async () => {
    const tabs = fakeTabs([pending(100), [500, () => { tabs.get.mockImplementation(async () => { throw new Error("No tab with id: 7"); }); }]]);
    expect(await settle(tabs)).toBeInstanceOf(Error);
  });

  it("ignores another tab's events: a background tab that loads (loading, then complete) meanwhile", async () => {
    const other = (info) => tabs.onUpdated._all.forEach((fn) => fn(ID + 1, info));
    const tabs = fakeTabs([pending(100), [300, () => { other({ status: "loading" }); other({ status: "complete" }); }]]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(out).toBe("pending");
  });

  it("complete only once the tab is: still pending after the server answered, until the page has loaded", async () => {
    const tabs = fakeTabs([pending(100), answered(400), loaded(700)]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    // Polls at 500 and 750 ms: at 500 tabs.get says loading, without a pendingUrl.
    await vi.advanceTimersByTimeAsync(650);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(100);
    expect(out).toBe("complete");
  });

  it("a reload that is pending only after the first poll (a busy machine) still counts: the 1 s grace", async () => {
    const tabs = fakeTabs([pending(400), answered(900), loaded(1200)]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    // The first poll, at 250 ms, sees the tab complete without a pendingUrl: not yet "not reloaded".
    await vi.advanceTimersByTimeAsync(300);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(1000);
    expect(out).toBe("complete");
  });

  it("a complete event before any loading (the last load's, late) is not this reload's", async () => {
    const tabs = fakeTabs([[50, (t, fire) => fire({ status: "complete" })], pending(100), answered(400), loaded(700)]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(300);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(500);
    expect(out).toBe("complete");
  });

  it("a tab that is complete with a pendingUrl is on its way: never not reloaded", async () => {
    const tabs = fakeTabs([[100, (t) => { t.pendingUrl = t.url; }], [1600, (t, fire) => { delete t.pendingUrl; t.status = "loading"; fire({ status: "loading" }); }], loaded(1900)]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(1500);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(500);
    expect(out).toBe("complete");
  });

  it("a complete event that never comes: the poll sees the tab complete after its loading, and resolves complete", async () => {
    const tabs = fakeTabs([pending(100), answered(400), [700, (t) => { t.status = "complete"; }]]);
    let out = "pending";
    waitForTabLoad(tabs, ID).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(800);
    expect(out).toBe("complete");
    expect(tabs.onUpdated._all.size).toBe(0);
  });
});

// The 1.1.0 browser round, part 3, F2: a page whose load handler starts a frame that never finishes (a widget, a
// long-poll frame) keeps Chrome's tab status "loading", and no "complete" event comes. The wait then asks the page
// itself (READY_STATE, passed in as askPage): a new document, whose token differs from the one read before the
// reload, that says it has loaded ends the wait. The old document can answer "complete" until the reload commits:
// its token is the one read before, so that never ends it.
/** The document in the tab as READY_STATE answers it, and askPage as popup.js passes it in. */
function pageIn() {
  const page = { readyState: "complete", doc: "old" };
  return { page, ask: vi.fn(async () => ({ ...page })) };
}
// The server answered: the new document replaces the old one, still loading; the frame keeps the tab loading.
const committed = (ms, page) => [ms, (t, fire) => { delete t.pendingUrl; t.status = "loading"; Object.assign(page, { doc: "new", readyState: "interactive" }); fire({ status: "loading" }); }];
// The new document has loaded (its load event): Chrome says nothing while the frame loads.
const docLoaded = (ms, page) => [ms, () => { page.readyState = "complete"; }];

describe("waitForTabLoad: a frame keeps the tab loading after the reloaded page has loaded (F2)", () => {
  it("ends complete within one probe interval once the new document says complete, with no complete from Chrome", async () => {
    const { page, ask } = pageIn();
    const tabs = fakeTabs([pending(100), committed(400, page), docLoaded(700, page)], { status: "loading" });
    let out = "pending";
    waitForTabLoad(tabs, ID, ask).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(690);
    expect(out).toBe("pending");
    // The poll every 250 ms asks the page: complete by 700 + 250 ms.
    await vi.advanceTimersByTimeAsync(260);
    expect(out).toBe("complete");
    expect(tabs.onUpdated._all.size).toBe(0);
  });

  it("asks the page for its token before it asks Chrome to reload", async () => {
    const { page, ask } = pageIn();
    const tabs = fakeTabs([pending(100), committed(400, page), docLoaded(700, page)], { status: "loading" });
    waitForTabLoad(tabs, ID, ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(tabs.reload).toHaveBeenCalledTimes(1);
    expect(ask.mock.invocationCallOrder[0]).toBeLessThan(tabs.reload.mock.invocationCallOrder[0]);
    await vi.advanceTimersByTimeAsync(1000);
  });

  it("the old document answering complete before the reload commits never ends it: same token", async () => {
    const { page, ask } = pageIn();
    // A busy machine: the navigation is pending only after 900 ms, and the server answers at 1.5 s. Until then the
    // tab is "loading" without a pendingUrl (the old page's frame), and the old document says complete.
    const tabs = fakeTabs([pending(900), committed(1500, page), docLoaded(1800, page)], { status: "loading" });
    let out = "pending";
    waitForTabLoad(tabs, ID, ask).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(1450);
    expect(out).toBe("pending");
    // The probe did ask the old document while the tab looked loaded: polls at 250, 500 and 750 ms.
    expect(ask.mock.calls.length).toBeGreaterThanOrEqual(4);
    // The new document, still loading, doesn't end it either.
    await vi.advanceTimersByTimeAsync(300);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(300);
    expect(out).toBe("complete");
  });

  it("a page that gave no token before the reload (it couldn't be read): only Chrome's complete ends the wait", async () => {
    const { page } = pageIn();
    let first = true;
    const ask = vi.fn(async () => { if (first) { first = false; return null; } return { ...page }; });
    const tabs = fakeTabs([pending(100), committed(400, page), docLoaded(700, page), loaded(5000)], { status: "loading" });
    let out = "pending";
    waitForTabLoad(tabs, ID, ask).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(4900);
    expect(out).toBe("pending");
    await vi.advanceTimersByTimeAsync(200);
    expect(out).toBe("complete");
  });

  it("a reload that never commits: not reloaded, or timeout, as before, never complete from the old document", async () => {
    // Never started, on a page without a loading frame: not reloaded after the grace.
    const plain = pageIn();
    expect(await settle(fakeTabs([]), RELOAD_LIMIT_MS + 5000, plain.ask)).toBe("not-reloaded");
    // Never started (a Leave site? prompt cancelled) on a page whose frame keeps the tab loading: the old document
    // says complete all along, and the wait ends at its time limit.
    const framed = pageIn();
    const never = fakeTabs([], { status: "loading" });
    let out = "pending";
    waitForTabLoad(never, ID, framed.ask).then((r) => { out = r; });
    await vi.advanceTimersByTimeAsync(RELOAD_LIMIT_MS - 500);
    expect(out).toBe("pending");
    expect(framed.ask.mock.calls.length).toBeGreaterThan(10);
    await vi.advanceTimersByTimeAsync(1000);
    expect(out).toBe("timeout");
    // On its way for good (a prompt left open): timeout.
    const stuck = pageIn();
    expect(await settle(fakeTabs([pending(100)], { status: "loading" }), RELOAD_LIMIT_MS + 5000, stuck.ask)).toBe("timeout");
  });
});
