// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its fourth review round), in the toolbar popup. The popup opened on a
// page that is still loading reads it again once it has loaded (tests/popup-fix-tracker-popup-loading-1.1.0.test.js).
// Chrome's "complete" for the tab may never come: a frame that keeps loading after the page has (an ad that
// refreshes, a chat widget) keeps the tab "loading". So the popup also asks the page, every 2 s, whether it has
// loaded, and reads it again once it has: that read is the audit. The audit is never lost to a "complete" that
// doesn't come.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { FX } from "./helpers/fix-tracker.js";
import { openOnLoadingTab } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => { t = await openOnLoadingTab(); });

describe("the page has loaded, but no 'complete' comes for its tab", () => {
  it("the popup learns it from the page and reads it again: that read is the audit", async () => {
    const before = await t.entry(FX.url);
    const n = t.audits();
    // The page has loaded; a frame on it goes on loading, so the tab stays "loading" and Chrome sends no event.
    t.state.loading = false;
    await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 6000 });
    await vi.waitFor(async () => expect((await t.entry(FX.url)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    const after = await t.entry(FX.url);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect((await t.history()).map((h) => h.url)).toEqual([FX.url]);
    expect(t.popup.tab.status).toBe("loading");
  });
});
