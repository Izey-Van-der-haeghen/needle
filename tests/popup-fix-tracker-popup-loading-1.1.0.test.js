// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its third review round), in the toolbar popup. The reader can open the
// popup on a tab that is still loading (a page whose H1 a script adds later, say). The popup stays open while its
// tab loads, so it does as the side panel does: it draws that read with its comparison, but records nothing (no
// snapshot, no findings, no History entry, no saved read), and reads the page again once Chrome says the tab has
// loaded. That read is the audit. Else the half-loaded read would be "your audit", and the next Refresh would say
// "Since your audit just now: 1 fixed" for an H1 that was never missing.
// The popup doesn't follow its tab otherwise: once the page has loaded, a reload in the tab starts no audit.
// Three more cases, each in a popup of its own: tests/popup-fix-tracker-popup-loading-moved-1.1.0.test.js,
// tests/popup-fix-tracker-popup-loading-check-1.1.0.test.js and tests/popup-fix-tracker-popup-loading-nonweb-1.1.0.test.js.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { settle, startNewAudit } from "./helpers/stale.js";
import { FX, $, line, unchangedThen } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { openOnLoadingTab, pageLoaded, SEEDED } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => { t = await openOnLoadingTab(); });

describe("the toolbar popup opened on a tab that is still loading", () => {
  it("draws its read with the comparison, but records nothing: no snapshot, no findings, no History entry, no saved read", async () => {
    expect(line()).toMatch(/^Since your audit 2 d ago: /);
    expect(await t.entry(FX.url)).toEqual(SEEDED[snapText(FX.url)]);
    expect(await t.history()).toEqual([]);
    expect(await t.cachedRead(FX.url)).toBeUndefined();
  });

  it("reads the page again once it has loaded: that read is the audit, and a Refresh after it says no change", async () => {
    const before = await t.entry(FX.url);
    const n = t.audits();
    pageLoaded(t);
    await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await t.entry(FX.url)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
    const after = await t.entry(FX.url);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect((await t.history())[0]?.url).toBe(FX.url);
    // The reader's Refresh compares with that audit: nothing moved since it, so no "Since your audit just now: 1 fixed".
    const compared = line();
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(unchangedThen(compared)), { timeout: 6000 });
    expect((await t.entry(FX.url)).fx).toEqual(after.fx);
  });

  it("starts no audit of its own for a reload in the tab once the page has loaded", async () => {
    await t.finished();
    await settle();
    const n = t.audits();
    const recorded = await t.entry(FX.url);
    t.popup.tab.status = "loading";
    t.updated({ status: "loading" });
    await new Promise((r) => setTimeout(r, 30));
    t.popup.tab.status = "complete";
    t.updated({ status: "complete" });
    await new Promise((r) => setTimeout(r, 900));
    await settle();
    expect(t.audits()).toBe(n);
    expect(await t.entry(FX.url)).toEqual(recorded);
    expect($("export-audit-header").hidden).toBe(false);
  });
});
