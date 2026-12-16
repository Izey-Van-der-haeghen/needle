// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F1 (P1). Chrome names the tab's address in a "loading" event when
// it hasn't reported that tab's address before. The reload of a page the side panel was opened on with the toolbar
// button (no navigation since the panel began listening) comes as {status: "loading", url: <the same address>}; only
// the reloads after it come as {status: "loading"} alone, as every reload does once the panel has followed a
// navigation to the page. The panel took only a "loading" without an address for a reload, so the first "I've fixed
// it, check again" in a panel opened on the page itself never audited, and "Reloading the page to check it again…"
// stayed. A "loading" at the address on screen is a reload too now. The panel here is opened on the page itself.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, OTHER, scripting, seeded, $, line, unchangedThen } from "./helpers/fix-tracker.js";

const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
const TIMEOUT_NOTE = "The page hasn't finished loading. When it has, press Refresh.";
// The page in the tab: its document's token (content.js gives each document its own) and whether it has loaded.
// Each reload gives it a new document as it commits (Chrome's "loading"); onCommit can change what the new one says.
const page = { doc: "doc-1", readyState: "complete" };
let docs = 1;
let onCommit = null;
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
const busyShown = () => !!$("fix-check-busy");
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
// Timers the tests step themselves, for the check's 30 s limit.
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };

beforeAll(async () => {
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
    if (onCommit) onCommit();
  });
  await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 6000 });
  await finished();
  await settle();
});
// Each test starts from a loaded page, and a reload that names the address, as the first one in such a panel does.
afterEach(async () => {
  vi.useRealTimers();
  onCommit = null;
  page.readyState = "complete";
  popup.setReload("load");
  popup.setReloadUrl(true);
  await settle();
});

describe("I've fixed it, check again, in a side panel opened on the page itself", () => {
  it("the first press: its reload says loading at the same address, then complete; the reloaded page is audited once, and focus goes to its line", async () => {
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    expect(popup.reloads).toHaveLength(1);
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    expect(line()).toMatch(unchangedThen(SENTENCE));
    expect(busyShown()).toBe(false);
    await finished();
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s): one audit, not two.
    await quiet(2600);
    expect(audits()).toBe(before + 1);
  });

  it("a later press, its reload saying loading with no address: audited once too", async () => {
    popup.setReloadUrl(false);
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    expect(line()).toMatch(unchangedThen(SENTENCE));
    await finished();
    await quiet(2600);
    expect(audits()).toBe(before + 1);
  });

  it("the reload at the same address while a frame keeps the tab loading: the audit follows once the page says it has loaded", async () => {
    popup.setReload("frame");
    onCommit = () => {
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

  it("while the reader types in Check a keyword, the audit of the reloaded page waits until they leave the box, then runs once", async () => {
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

  it("the reload at the same address whose page never finishes loading: the note after 30 s, and no audit until then", async () => {
    popup.setReload("frame");
    onCommit = () => { page.readyState = "interactive"; };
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

  it("the reload at the same address whose page then moves on while the reader types: the old address isn't read, the new one is", async () => {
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
