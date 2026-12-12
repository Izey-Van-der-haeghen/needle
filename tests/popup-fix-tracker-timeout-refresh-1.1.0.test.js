// @vitest-environment jsdom
// The 1.1.0 browser round, part 3, F2, its open question, in the toolbar popup: when "I've fixed it, check again"
// ends with "The page hasn't finished loading. When it has, press Refresh.", does that Refresh compare with the audit
// before the check? The page here really hasn't loaded in 30 s (its document stays "interactive", and a frame keeps
// the tab loading). Once it has, Refresh audits it, records it and compares it with the audit before the check.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, scripting, seeded, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { RELOAD_LIMIT_MS } from "../lib/popup-messaging.js";

const SEEDED = seeded();
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
let popup;
const page = { doc: "doc-1", readyState: "complete" };
let fixed = false;
const read = () => ({ ...FX.onpage, url: FX.url, readyState: page.readyState, doc: page.doc, ...(fixed ? { title: "Bike repairs in Riverside" } : {}) });
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots[snapText(FX.url)];

beforeAll(async () => {
  popup = await loadPopup({
    locks: true, queryDelay: 20, scripting, reload: "frame", tab: { status: "loading" },
    local: { snapshots: SEEDED },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: page.readyState, doc: page.doc }) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
  const seededAt = SEEDED[snapText(FX.url)].fx.cur.at;
  await vi.waitFor(async () => expect((await entry()).fx.cur.at).not.toBe(seededAt), { timeout: 4000 });
});
afterEach(() => vi.useRealTimers());

describe("check-again on a page that doesn't finish loading in 30 s, then Refresh once it has", () => {
  it("says the page hasn't finished loading, runs no audit, and the Refresh after compares with the audit before the check", async () => {
    const before = (await entry()).fx.cur;
    fixed = true;
    const commit = (tabId, info) => {
      if (info.status !== "loading") return;
      popup.chrome.tabs.onUpdated.removeListener(commit);
      Object.assign(page, { doc: "doc-2", readyState: "interactive" });
    };
    popup.chrome.tabs.onUpdated.addListener(commit);
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    await vi.advanceTimersByTimeAsync(RELOAD_LIMIT_MS + 1000);
    expect($("findings-slot").textContent).toContain("The page hasn't finished loading. When it has, press Refresh.");
    expect(audits()).toBe(1);
    expect((await entry()).fx.cur).toEqual(before);
    // The page has loaded now (its frame still loads): the reader presses Refresh.
    page.readyState = "complete";
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await vi.advanceTimersByTimeAsync(6000);
    expect(audits()).toBe(2);
    expect(line()).toMatch(/^Since your audit just now: 1 fixed, 1 new, \d+ still open/);
    const now = await entry();
    expect(now.fx.prev).toEqual(before);
    expect(now.fx.cur.at).toBeGreaterThan(before.at);
  });
});
