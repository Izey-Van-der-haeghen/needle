// @vitest-environment jsdom
// Step 17 of 1.1.0, X3, in the real popup: "I've fixed it, check again" under Fix this first. It reloads the tab
// with bypassCache, waits until the page has loaded again, audits it, and gives focus to the tracker's line
// (focus or an announcement, never both). The X3 reload probe's corrections: chrome.tabs.reload resolves at
// once, so the wait reads chrome.tabs.get; a reload that never started (a prompt the user cancelled) says so
// and runs no audit; a page that doesn't finish loading never gets "checked as it is now" (PLAN 1, X3 row).
// The first audit of the page has nothing to compare with: no line, no placeholder. A check-again that finds
// nothing moved says so: "No change since your audit just now", never the stored comparison alone.
import { describe, it, expect, vi, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle, startNewAudit } from "./helpers/stale.js";
import { FX, scripting, $, line, listenSaid } from "./helpers/fix-tracker.js";

const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const busy = () => $("fix-check-again")?.getAttribute("aria-disabled") === "true";
const NEVER = "The page wasn't reloaded. Reload it yourself, then press Refresh.";
// Timers the tests step themselves: the tell waits 2.5 s (FIX_TELL_MS), and "nothing is said" needs that long.
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
let popup;
// The page after JavaScript of the first audit, held until released.
let release;
let rendered = new Promise((r) => { release = r; });
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots?.[popup.tab.url];

afterEach(() => { vi.useRealTimers(); popup?.setReload("load"); });

describe("the first audit of a page", () => {
  it("shows no line and no placeholder, records the findings, and offers the check-again button under the list", async () => {
    popup = await loadPopup({ scripting, tabHandlers: { GET_RENDERED: () => (rendered ? rendered.then(() => FX.rendered) : FX.rendered) } });
    // The snapshot is written as soon as the server check is in; the findings wait for the page after
    // JavaScript. Meanwhile no placeholder: there is no audit to compare with.
    await vi.waitFor(async () => expect((await entry())?.snap).toBeTruthy(), { timeout: 3000 });
    await settle();
    expect((await entry()).fx).toBeUndefined();
    expect($("findings-slot").textContent).not.toContain("Comparing with your last audit");
    rendered = null;
    release();
    await vi.waitFor(async () => expect((await entry())?.fx?.cur).toBeTruthy(), { timeout: 3000 });
    await settle();
    expect($("fix-tracker")).toBeNull();
    expect($("findings-slot").textContent).not.toContain("Comparing with your last audit");
    const btn = $("fix-check-again");
    expect(btn.textContent).toBe("I've fixed it, check again");
    expect($(btn.getAttribute("aria-describedby")).textContent).toMatch(/^Reloads the page and audits it again/);
  });
});

describe("I've fixed it, check again", () => {
  it("reloads the tab once, bypassing the cache, audits it once the page has loaded, and gives focus to the line", async () => {
    const before = audits();
    const said = listenSaid();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").focus();
    $("fix-check-again").click();
    expect(popup.reloads).toEqual([{ tabId: 1, props: { bypassCache: true } }]);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    expect(audits()).toBe(before + 1);
    expect(line()).toMatch(/^No change since your audit (just now|1 min ago): \d+ still open$/);
    await vi.advanceTimersByTimeAsync(3000);
    said.stop();
    // Focus reads the line: it is not announced as well.
    expect(said.all).not.toContain(line());
    expect(said.all.some((t) => t.startsWith("Reloading the page"))).toBe(true);
  });

  it("a second press while it waits does nothing: one reload, one audit", async () => {
    const reloads = popup.reloads.length;
    const before = audits();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(line()).toMatch(/^No change since your audit/), { timeout: 6000 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(popup.reloads.length).toBe(reloads + 1);
    expect(audits()).toBe(before + 1);
  });

  it("a reload that never started (a prompt the user cancelled): says so, runs no audit, and the button works again", async () => {
    popup.setReload("never");
    const before = audits();
    const said = listenSaid();
    $("fix-check-again").click();
    await vi.waitFor(() => expect($("fix-check-note")?.textContent).toBe(NEVER), { timeout: 4000 });
    await settle();
    said.stop();
    expect(said.all).toContain(NEVER);
    expect(audits()).toBe(before);
    expect(busy()).toBe(false);
  });

  it("then a Refresh is only a Refresh: focus stays and the line isn't said, as after any Refresh", async () => {
    expect($("fix-check-note")?.textContent).toBe(NEVER);
    popup.setReload("load");
    vi.useFakeTimers(FAKE);
    $("panel-onpage").focus();
    const said = listenSaid();
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(/^No change since your audit/), { timeout: 3000 });
    await vi.advanceTimersByTimeAsync(5000);
    said.stop();
    expect(document.activeElement).toBe($("panel-onpage"));
    expect(said.all.filter((t) => t.startsWith("No change since"))).toEqual([]);
  });

  it("a tab Chrome won't reload: says Needle couldn't and what to do instead, and runs no audit", async () => {
    popup.setReload("fail");
    const before = audits();
    $("fix-check-again").click();
    // As when the page wasn't reloaded: the reader reloads it and presses Refresh (step 27b). Checks the press left
    // unfinished wait for that Refresh too.
    await vi.waitFor(() => expect($("fix-check-note")?.textContent).toBe("Needle couldn't reload the tab. Reload it yourself, then press Refresh."), { timeout: 3000 });
    expect(audits()).toBe(before);
    expect(busy()).toBe(false);
  });

  it("Refresh while it waits: the new audit wins, nothing is said of the old reload or of the line, and the button works again", async () => {
    popup.setReload("never");
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    $("panel-onpage").focus();
    await startNewAudit();
    const said = listenSaid();
    await vi.waitFor(() => expect(busy()).toBe(false), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^No change since your audit/), { timeout: 3000 });
    await vi.advanceTimersByTimeAsync(5000);
    said.stop();
    expect($("fix-check-note")).toBeNull();
    expect(said.all.filter((t) => /reload/i.test(t))).toEqual([]);
    // That audit was Refresh's, not the check's: focus stays where Refresh put it, and the line isn't said.
    expect(document.activeElement).toBe($("panel-onpage"));
    expect(said.all.filter((t) => t.startsWith("No change since"))).toEqual([]);
  });

  it("a page that doesn't finish loading (a beforeunload prompt, a slow server): no audit, and says to press Refresh later", async () => {
    popup.setReload("stuck");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const before = audits();
    $("fix-check-again").click();
    await vi.advanceTimersByTimeAsync(20000);
    expect($("fix-check-note")).toBeNull();
    expect(busy()).toBe(true);
    await vi.advanceTimersByTimeAsync(15000);
    expect($("fix-check-note")?.textContent).toBe("The page hasn't finished loading. When it has, press Refresh.");
    expect(audits()).toBe(before);
    expect(busy()).toBe(false);
  });
});
