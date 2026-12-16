// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F1 (P1). Chrome names a tab's address in onUpdated only when it
// differs from the last one it reported for that tab. In a side panel opened with the toolbar button on the page itself
// Chrome hasn't named one yet, so the first reload comes as {status: "loading", url: <the same address>}, and only the
// reloads after it as {status: "loading"} alone, as every reload does once the panel has followed a navigation to the
// page. The panel took only a "loading" without an address for a reload, so the first "I've fixed it, check again" in
// such a panel never audited, and "Reloading the page to check it again…" stayed. The first address Chrome names for a
// tab is a reload when it is the address on screen; the later presses here check that the reloads after it are still
// read. The first press with a frame that keeps the tab loading: popup-fix-tracker-panel-reload-url-frame-1.1.0.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { settle } from "./helpers/stale.js";
import { OTHER, $, line, unchangedThen } from "./helpers/fix-tracker.js";
import { panelOnPage, SENTENCE } from "./helpers/panel-on-page.js";

const TIMEOUT_NOTE = "The page hasn't finished loading. When it has, press Refresh.";
let popup;
let page;
// The "loading" events of the tab, as the panel got them.
const loadings = [];
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
const busyShown = () => !!$("fix-check-busy");
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
// Timers the tests step themselves, for the check's 30 s limit.
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };

beforeAll(async () => {
  ({ popup, page } = await panelOnPage());
  popup.chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === "loading") loadings.push(info); });
});
// Each test starts from a loaded page.
afterEach(async () => {
  vi.useRealTimers();
  page.onCommit = null;
  page.readyState = "complete";
  popup.setReload("load");
  await settle();
});

describe("I've fixed it, check again, in a side panel opened on the page itself", () => {
  it("the first press: its reload says loading at the same address, then complete; the reloaded page is audited once, and focus goes to its line", async () => {
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    expect(popup.reloads).toHaveLength(1);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    expect(loadings).toEqual([{ status: "loading", url: popup.tab.url }]);
    expect(line()).toMatch(unchangedThen(SENTENCE));
    expect(busyShown()).toBe(false);
    await finished();
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s): one audit, not two.
    await quiet(2600);
    expect(audits()).toBe(before + 1);
  });

  it("a later press, its reload saying loading with no address: audited once too", async () => {
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    expect(loadings.at(-1)).toEqual({ status: "loading" });
    expect(line()).toMatch(unchangedThen(SENTENCE));
    await finished();
    await quiet(2600);
    expect(audits()).toBe(before + 1);
  });

  it("a later press while a frame keeps the tab loading: the audit follows once the page says it has loaded", async () => {
    popup.setReload("frame");
    page.onCommit = () => {
      page.readyState = "interactive";
      setTimeout(() => { page.readyState = "complete"; }, 300);
    };
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 8000 });
    expect(line()).toMatch(unchangedThen(SENTENCE));
    expect(popup.tab.status).toBe("loading");
    await finished();
    await quiet(2600);
    expect(audits()).toBe(before + 1);
    expect($("findings-slot").textContent).not.toContain(TIMEOUT_NOTE);
  });

  it("a later press while the reader types in Check a keyword: the audit of the reloaded page waits until they leave the box, then runs once", async () => {
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    const box = $("kw-input");
    box.focus();
    box.value = "brake pads";
    expect(document.hasFocus()).toBe(true);
    // The reload has loaded, and past the panel's 400 ms and a round of asking the page: the read waits.
    await vi.waitFor(() => expect(popup.tab.status).toBe("complete"), { timeout: 3000 });
    await quiet(2600);
    expect(audits()).toBe(before);
    expect(document.activeElement).toBe(box);
    $("kw-check").focus();
    await vi.waitFor(() => expect(audits()).toBe(before + 1), { timeout: 3000 });
    await finished();
    await vi.waitFor(() => expect(line()).toMatch(unchangedThen(SENTENCE)), { timeout: 6000 });
    expect($("kw-input").value).toBe("brake pads");
    await quiet(2600);
    expect(audits()).toBe(before + 1);
    $("kw-input").value = "";
  });

  it("a reload that never loads (it stays pending): after 30 s the note says so, the busy line goes, and nothing is audited", async () => {
    popup.setReload("stuck");
    const before = audits();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(busyShown()).toBe(true);
    await vi.advanceTimersByTimeAsync(30000);
    expect($("findings-slot").textContent).toContain(TIMEOUT_NOTE);
    expect(busyShown()).toBe(false);
    expect($("fix-check-again").getAttribute("aria-disabled")).not.toBe("true");
    expect(audits()).toBe(before);
  });

  it("a later press whose page never finishes loading: the note after 30 s, and no audit until then", async () => {
    popup.setReload("frame");
    page.onCommit = () => { page.readyState = "interactive"; };
    const before = audits();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(busyShown()).toBe(true);
    await vi.advanceTimersByTimeAsync(30000);
    expect($("findings-slot").textContent).toContain(TIMEOUT_NOTE);
    expect(busyShown()).toBe(false);
    expect(audits()).toBe(before);
    vi.useRealTimers();
    // The page and its frame load after all: the panel reads the page as it reads any reloaded page once it has loaded.
    page.readyState = "complete";
    popup.setReload("load");
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(before + 1), { timeout: 4000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(before + 1);
  });

  it("a later press whose page then moves on while the reader types: the old address isn't read, the new one is", async () => {
    const before = audits();
    $("fix-check-again").click();
    const box = $("kw-input");
    box.focus();
    await vi.waitFor(() => expect(popup.tab.status).toBe("complete"), { timeout: 3000 });
    await quiet(600);
    expect(audits()).toBe(before);
    // A script sends the reloaded page on to another address; the reader leaves the box before the panel follows it.
    Object.assign(popup.tab, { url: OTHER, status: "loading" });
    updated({ status: "loading", url: OTHER });
    $("kw-check").focus();
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(() => expect($("current-url").textContent).toContain("/repairs/brakes/"), { timeout: 3000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(before + 1);
  });
});
