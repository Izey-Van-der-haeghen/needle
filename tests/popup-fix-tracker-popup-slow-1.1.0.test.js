// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its fourth review round), in the toolbar popup. The popup opened on a
// page that is still loading (its read says so: readyState "interactive"; here its H1 isn't in the document yet)
// records no read of it until the page itself has loaded, however long that takes. A Refresh 10 s on, while the page
// still loads, is drawn but not recorded. Before, reads were provisional for 10 s at most, so that Refresh became
// "your audit", and the read once the page had loaded said "Since your audit just now: 1 fixed" for an H1 that was
// never missing.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { settle, startNewAudit } from "./helpers/stale.js";
import { FX, line, unchangedThen } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => {
  // Time runs as it does, and the test can move it on by 10 s.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"], shouldAdvanceTime: true });
  t = await openOnLoadingTab();
});
afterAll(() => vi.useRealTimers());

describe("a page that is still loading 10 s after the toolbar popup opened on it", () => {
  it("a Refresh then is drawn, but not recorded: no snapshot, no findings, no History entry, no saved read", async () => {
    const before = await t.entry(FX.url);
    await vi.advanceTimersByTimeAsync(10500);
    const n = t.audits();
    await startNewAudit();
    expect(t.audits()).toBe(n + 1);
    await settle();
    await settle();
    expect(await t.entry(FX.url)).toEqual(before);
    expect(await t.history()).toEqual([]);
    expect(await t.cachedRead(FX.url)).toBeUndefined();
  });

  it("the read once the page has loaded is the audit: compared with the real earlier audit, no 'just now'", async () => {
    const before = await t.entry(FX.url);
    pageLoaded(t);
    await vi.waitFor(async () => expect((await t.entry(FX.url)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
    const after = await t.entry(FX.url);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect((await t.history()).map((h) => h.url)).toEqual([FX.url]);
    // The reader's Refresh after it: nothing moved since that audit.
    await t.finished();
    const compared = line();
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(unchangedThen(compared)), { timeout: 6000 });
  });
});
