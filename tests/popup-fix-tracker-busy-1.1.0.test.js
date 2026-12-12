// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-6), in the side panel. "I've fixed it, check again" is busy while it waits
// for its reload (up to 30 s): that busy state belongs to the press and its audit, not to the panel. On another tab
// the button works at once; a Refresh ends the wait's hold on the button too; and a wait that ends after a newer
// press never makes that newer press look done. chrome.tabs.reload is "stuck" here: the reload stays on its way.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, OTHER, scripting, seeded, $ } from "./helpers/fix-tracker.js";

const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
const BUSY = "Reloading the page to check it again…";
const TIMEOUT = "The page hasn't finished loading. When it has, press Refresh.";
const busy = () => $("fix-check-again")?.getAttribute("aria-disabled") === "true";
let popup;
/** The audit on screen has finished: the report button is back. */
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });

beforeAll(async () => {
  popup = await loadPopup({ panel: true, scripting, local: { snapshots: seeded() } });
  await vi.waitFor(() => expect($("fix-check-again")).not.toBeNull(), { timeout: 5000 });
  await finished();
});
afterEach(() => vi.useRealTimers());

describe("check-again's busy state belongs to its own press", () => {
  it("on another tab the button works at once, and the first tab's wait ending leaves the new press busy", async () => {
    vi.useFakeTimers(FAKE);
    popup.setReload("stuck");
    // Tab 1's reload is on its way for good (a slow server): tabs.get(1) says loading, with a pendingUrl.
    const realGet = popup.chrome.tabs.get;
    popup.chrome.tabs.get = async (id) => (id === 1 ? { id: 1, windowId: 1, url: FX.url, status: "loading", pendingUrl: FX.url, active: false } : realGet(id));
    const first = Date.now();
    $("fix-check-again").click();
    expect(popup.reloads.map((r) => r.tabId)).toEqual([1]);
    expect(busy()).toBe(true);
    // The reader switches the panel to tab 2, another page.
    Object.assign(popup.tab, { id: 2, url: OTHER, status: "complete" });
    delete popup.tab.pendingUrl;
    popup.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 2, windowId: 1 }));
    await vi.advanceTimersByTimeAsync(500);
    await vi.waitFor(() => expect($("current-url").textContent).toContain("/repairs/brakes/"), { timeout: 4000 });
    await finished();
    expect(busy()).toBe(false);
    expect($("fix-check-busy")).toBeNull();
    $("fix-check-again").click();
    expect(popup.reloads.map((r) => r.tabId)).toEqual([1, 2]);
    expect(busy()).toBe(true);
    // Tab 1's wait reaches its 30 s limit first: tab 2's press is still waiting, and says so.
    await vi.advanceTimersByTimeAsync(first + 30000 + 100 - Date.now());
    expect(busy()).toBe(true);
    expect($("fix-check-busy")?.textContent).toBe(BUSY);
    expect($("fix-check-note")).toBeNull();
    // Then tab 2's own wait ends: its note, and the button works again.
    await vi.advanceTimersByTimeAsync(30000);
    expect($("fix-check-note")?.textContent).toBe(TIMEOUT);
    expect(busy()).toBe(false);
    popup.chrome.tabs.get = realGet;
  });

  it("a Refresh while it waits frees the button at once, and the old wait ending leaves a newer press busy", async () => {
    vi.useFakeTimers(FAKE);
    popup.setReload("stuck");
    const first = Date.now();
    $("fix-check-again").click();
    expect(busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await finished();
    expect(busy()).toBe(false);
    expect($("fix-check-busy")).toBeNull();
    const reloads = popup.reloads.length;
    $("fix-check-again").click();
    expect(popup.reloads.length).toBe(reloads + 1);
    expect(busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(first + 30000 + 100 - Date.now());
    expect(busy()).toBe(true);
    expect($("fix-check-busy")?.textContent).toBe(BUSY);
    await vi.advanceTimersByTimeAsync(30000);
    expect($("fix-check-note")?.textContent).toBe(TIMEOUT);
    expect(busy()).toBe(false);
    popup.setReload("load");
  });
});
