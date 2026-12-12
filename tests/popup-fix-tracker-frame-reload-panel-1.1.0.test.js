// @vitest-environment jsdom
// The 1.1.0 browser round, part 3, F2, in the side panel. A page whose load handler starts a frame that never
// finishes keeps Chrome's tab status "loading", and no "complete" event comes. The panel's own wait for its page
// (probeLoad) read the reloaded page once it said it had loaded, but as the panel's own re-read: the check-again
// still waited for Chrome's "complete" and never told its line. Now the check-again's wait asks the page too, and
// the panel's probe leaves the page to it while it waits: the audit that follows is the check's, recorded,
// compared with the audit before the check, and told (focus to its line).
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, scripting, seeded, $, line, listenSaid, unchangedThen } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

const SEEDED = seeded();
let popup;
const page = { doc: "doc-1", readyState: "complete" };
let fixed = false;
const read = () => ({ ...FX.onpage, url: FX.url, readyState: page.readyState, doc: page.doc, ...(fixed ? { title: "Bike repairs in Riverside" } : {}) });
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots[snapText(FX.url)];
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
// Timers the test steps itself, so the panel's probe (every 2 s) and the check's (every 250 ms) come in a known order.
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 50, scripting, reload: "frame",
    local: { snapshots: SEEDED },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: page.readyState, doc: page.doc }) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
  await finished();
  const seededAt = SEEDED[snapText(FX.url)].fx.cur.at;
  await vi.waitFor(async () => expect((await entry()).fx.cur.at).not.toBe(seededAt), { timeout: 4000 });
});
afterEach(() => vi.useRealTimers());

describe("I've fixed it, check again, in the side panel, on a page whose load handler starts a frame that keeps loading", () => {
  it("the audit of the reloaded page is the check's: recorded, compared with the audit before, and its line told", async () => {
    const before = (await entry()).fx.cur;
    const start = audits();
    fixed = true;
    const commit = (tabId, info) => {
      if (info.status !== "loading") return;
      popup.chrome.tabs.onUpdated.removeListener(commit);
      Object.assign(page, { doc: "doc-2", readyState: "interactive" });
      setTimeout(() => { page.readyState = "complete"; }, 300);
    };
    popup.chrome.tabs.onUpdated.addListener(commit);
    const said = listenSaid();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    expect(popup.reloads).toEqual([{ tabId: 1, props: { bypassCache: true } }]);
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit just now: 1 fixed, 1 new, \d+ still open/), { timeout: 8000 });
    await finished();
    expect(audits()).toBe(start + 1);
    expect(popup.tab.status).toBe("loading");
    // Told as the check's: focus to the line, which had been on the button the redraw removed.
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    said.stop();
    expect(said.all.some((t) => /hasn't finished loading/.test(t))).toBe(false);
    const now = await entry();
    expect(now.fx.prev).toEqual(before);
    expect(now.fx.cur.at).toBeGreaterThan(before.at);
    // One audit of the reloaded page, not two.
    await new Promise((r) => setTimeout(r, 2500));
    expect(audits()).toBe(start + 1);
  });

  it("the panel's own probe asks first once the page has loaded: it leaves the page to the check, whose audit it is", async () => {
    const start = audits();
    // The reload commits 30 ms after the press, and the panel's probe asks 2 s after that. The new document loads
    // at 2,010 ms: just after the check's poll at 2,000 ms and just before the panel's probe at 2,030 ms.
    const commit = (tabId, info) => {
      if (info.status !== "loading") return;
      popup.chrome.tabs.onUpdated.removeListener(commit);
      Object.assign(page, { doc: "doc-3", readyState: "interactive" });
      setTimeout(() => { page.readyState = "complete"; }, 1980);
    };
    popup.chrome.tabs.onUpdated.addListener(commit);
    vi.useFakeTimers(FAKE);
    const said = listenSaid();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.advanceTimersByTimeAsync(9000);
    said.stop();
    expect(audits()).toBe(start + 1);
    // Nothing changed since the check before: the check's own audit says so first, and its line gets focus.
    expect(unchangedThen("Since your audit just now: 1 fixed, 1 new, 6 still open").test(line())).toBe(true);
    expect(document.activeElement?.id).toBe("fix-tracker-summary");
    expect(said.all.some((t) => /hasn't finished loading/.test(t))).toBe(false);
  });
});
