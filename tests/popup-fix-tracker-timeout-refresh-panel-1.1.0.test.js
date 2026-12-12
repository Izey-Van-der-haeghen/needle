// @vitest-environment jsdom
// The 1.1.0 browser round, part 3, F2, its open question, in the side panel: when "I've fixed it, check again" ends
// with "The page hasn't finished loading. When it has, press Refresh.", is the page compared with the audit before
// the check once it has loaded? The page here really hasn't loaded in 30 s (its document stays "interactive", and a
// frame keeps the tab loading). The panel reads it again itself once it says it has loaded (probeLoad), records it
// and compares it with the audit before the check; a Refresh isn't even needed.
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
    panel: true, locks: true, queryDelay: 50, scripting, reload: "frame",
    local: { snapshots: SEEDED },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: page.readyState, doc: page.doc }) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
  const seededAt = SEEDED[snapText(FX.url)].fx.cur.at;
  await vi.waitFor(async () => expect((await entry()).fx.cur.at).not.toBe(seededAt), { timeout: 4000 });
});
afterEach(() => vi.useRealTimers());

describe("check-again in the side panel on a page that doesn't finish loading in 30 s", () => {
  it("says the page hasn't finished loading, then audits it once it has, compared with the audit before the check", async () => {
    const before = (await entry()).fx.cur;
    const start = audits();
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
    expect(audits()).toBe(start);
    expect((await entry()).fx.cur).toEqual(before);
    // The page has loaded now (its frame still loads).
    page.readyState = "complete";
    await vi.advanceTimersByTimeAsync(8000);
    expect(audits()).toBe(start + 1);
    expect(line()).toMatch(/^Since your audit just now: 1 fixed, 1 new, \d+ still open/);
    const now = await entry();
    expect(now.fx.prev).toEqual(before);
    expect(now.fx.cur.at).toBeGreaterThan(before.at);
  });
});
