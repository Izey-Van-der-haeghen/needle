// @vitest-environment jsdom
// Step 17 of 1.1.0, X3, in the side panel. The panel already audits a tab again when it reloads (followTabs),
// so "I've fixed it, check again" only reloads it: one audit, not two. A switch to another tab and back replays
// the cached audit, and the line stays the same (fix-workflow review, blocker 1). A check-again whose tab the
// reader left gives no focus and says nothing, on the other tab or back on its own. Only the audit of the
// reloaded page tells its line: not a record from before the reload, nor a Refresh after the check gave up.
// chrome.tabs.query answers after 50 ms, as a round trip in Chrome does, and Web Locks are a stand-in.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, OTHER, scripting, seeded, $, line, listenSaid, unchangedThen } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
// Timers the tests step themselves: the tell waits 2.5 s (FIX_TELL_MS), and "nothing is said" needs that long.
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
// The next answer of the page after JavaScript, held until released; the ones after it answer at once.
let nextRendered = null;
function holdNextRendered() {
  let release;
  const gate = new Promise((r) => { release = r; });
  nextRendered = gate;
  return async () => { release(); await gate; };
}
let popup;
beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 50, scripting,
    local: { snapshots: { ...seeded(), ...seeded({ url: OTHER, daysAgo: 3 }) } },
    tabHandlers: { GET_RENDERED: () => { const gate = nextRendered; nextRendered = null; return gate ? gate.then(() => FX.rendered) : FX.rendered; } }
  });
});
afterEach(() => vi.useRealTimers());
// The line, as the first audit shows it or as an audit that moved nothing does ("No change since … just now.").
const ready = () => vi.waitFor(() => expect(line() === SENTENCE || unchangedThen(SENTENCE).test(line())).toBe(true), { timeout: 4000 });
const placeholder = () => $("findings-slot").textContent.includes("Comparing with your last audit…");
const refresh = () => document.querySelector("#panel-onpage [data-refresh='onpage']").click();
/** The side panel follows the active tab to `url` (tab 1 is the demo page). */
function switchTo(id, url) {
  Object.assign(popup.tab, { id, url });
  popup.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: id, windowId: 1 }));
}
/** Resolves when chrome.tabs.onUpdated next says the tab has loaded (under fake timers too: it steps them). */
function loaded() {
  let done = false;
  const f = (tabId, info) => { if (info.status === "complete") { popup.chrome.tabs.onUpdated.removeListener(f); done = true; } };
  popup.chrome.tabs.onUpdated.addListener(f);
  return vi.waitFor(() => expect(done).toBe(true), { timeout: 3000 });
}

describe("I've fixed it, check again, in the side panel", () => {
  it("only reloads: the panel's own reload handling audits once, and focus goes to the line", async () => {
    await ready();
    const before = audits();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").focus();
    $("fix-check-again").click();
    expect(popup.reloads).toEqual([{ tabId: 1, props: { bypassCache: true } }]);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(audits()).toBe(before + 1);
    expect(line()).toBe(`No change since your audit just now. ${SENTENCE}`);
  });

  it("a record from before the reload says nothing: the reloaded page's audit tells its line, once", async () => {
    await ready();
    vi.useFakeTimers(FAKE);
    const release = holdNextRendered();
    refresh();
    await vi.waitFor(() => expect(placeholder()).toBe(true), { timeout: 3000 });
    $("tab-technical").focus();
    const said = listenSaid();
    const reload = loaded();
    $("fix-check-again").click();
    await reload;
    expect(placeholder()).toBe(true);
    // The audit from before the reload records now, before the panel audits the reloaded page.
    await release();
    await vi.waitFor(() => expect(said.all.filter((t) => t.includes(SENTENCE))).toHaveLength(1), { timeout: 6000 });
    await vi.advanceTimersByTimeAsync(5000);
    said.stop();
    expect(said.all.filter((t) => t.includes(SENTENCE))).toEqual([`No change since your audit just now. ${SENTENCE}`]);
    expect(document.activeElement).toBe($("tab-technical"));
  });

  it("a reloaded tab the panel doesn't audit (still loading when it looks): after 90 s a Refresh is only a Refresh", async () => {
    await ready();
    vi.useFakeTimers(FAKE);
    const before = audits();
    // The reload completes, then the tab is loading again (a redirect to the same address, which Chrome reports with
    // its own "loading" event) and doesn't finish: the panel doesn't read it.
    const again = (tabId, info) => {
      if (info.status !== "complete") return;
      popup.chrome.tabs.onUpdated.removeListener(again);
      popup.tab.status = "loading";
      setTimeout(() => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, { status: "loading" }, { ...popup.tab })), 5);
    };
    popup.chrome.tabs.onUpdated.addListener(again);
    $("fix-check-again").click();
    await vi.advanceTimersByTimeAsync(3000);
    expect(audits()).toBe(before);
    expect($("fix-check-again").getAttribute("aria-disabled")).toBe("false");
    await vi.advanceTimersByTimeAsync(90000);
    popup.tab.status = "complete";
    $("tab-technical").focus();
    const said = listenSaid();
    refresh();
    await vi.waitFor(() => expect(audits()).toBe(before + 1), { timeout: 3000 });
    await ready();
    await vi.advanceTimersByTimeAsync(5000);
    said.stop();
    expect(said.all.filter((t) => t.includes(SENTENCE))).toEqual([]);
    expect(document.activeElement).toBe($("tab-technical"));
  });
});

describe("another tab and back", () => {
  it("replays the cached audit with the same comparison (blocker 1); the check-again's No change was its own", async () => {
    await ready();
    switchTo(2, OTHER);
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago:/), { timeout: 4000 });
    switchTo(1, FX.url);
    await ready();
    await settle();
    expect(line()).toBe(SENTENCE);
  });

  it("another tab while this one's record waits: its line is drawn at once, and the record that waited does nothing", async () => {
    await ready();
    const key = snapText(FX.url);
    const release = holdNextRendered();
    refresh();
    await vi.waitFor(() => expect(placeholder()).toBe(true), { timeout: 3000 });
    const kept = (await popup.storage.local.get("snapshots")).snapshots[key].fx;
    switchTo(2, OTHER);
    // The lock isn't held while a record waits: the other tab's card and line come at once.
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago:/), { timeout: 3000 });
    expect(popup.heldLocks()).toEqual([]);
    await release();
    await settle();
    await settle();
    expect(line()).toMatch(/^Since your audit 3 d ago:/);
    expect((await popup.storage.local.get("snapshots")).snapshots[key].fx).toEqual(kept);
    switchTo(1, FX.url);
    await ready();
  });

  it("a check-again whose tab the reader left: no focus and nothing said, on the other tab or back on its own", async () => {
    await ready();
    const said = listenSaid();
    const reload = loaded();
    $("fix-check-again").click();
    await reload;
    vi.useFakeTimers(FAKE);
    switchTo(2, OTHER);
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago:/), { timeout: 4000 });
    const other = line();
    await vi.advanceTimersByTimeAsync(5000);
    expect(document.activeElement?.id).not.toBe("fix-tracker-summary");
    switchTo(1, FX.url);
    await ready();
    await vi.advanceTimersByTimeAsync(5000);
    said.stop();
    expect(document.activeElement?.id).not.toBe("fix-tracker-summary");
    expect(said.all).not.toContain(other);
    expect(said.all.filter((t) => t.includes(SENTENCE))).toEqual([]);
  });
});
