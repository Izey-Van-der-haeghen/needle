// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its third review round), in the toolbar popup. The popup opened on a tab
// that is still loading reads it again once it has loaded (tests/popup-fix-tracker-popup-loading-1.1.0.test.js). When
// that load ended on another address (a redirect, say), the popup audits the page the tab ended on, as it does when a
// check-again's reload ends elsewhere. The half-loaded read of the first address is never recorded.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { FX, OTHER, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { displayUrl } from "../lib/popup-helpers.js";
import { openOnLoadingTab, pageLoaded, SEEDED } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => { t = await openOnLoadingTab(); });

describe("the toolbar popup opened on a tab whose load ends on another address", () => {
  it("audits the address the tab ended on, and records only that audit", async () => {
    const before = await t.entry(OTHER);
    const n = t.audits();
    t.popup.tab.url = OTHER;
    pageLoaded(t);
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
    await vi.waitFor(async () => expect((await t.entry(OTHER)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    await t.finished();
    expect(t.audits()).toBe(n + 1);
    expect((await t.entry(OTHER)).fx.prev).toEqual(before.fx.cur);
    expect((await t.history()).map((h) => h.url)).toEqual([OTHER]);
    expect(await t.entry(FX.url)).toEqual(SEEDED[snapText(FX.url)]);
  });
});
