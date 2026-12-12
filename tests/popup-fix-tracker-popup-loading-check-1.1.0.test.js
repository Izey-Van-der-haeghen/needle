// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its third review round), in the toolbar popup. The popup opened on a tab
// that is still loading reads it again once it has loaded (tests/popup-fix-tracker-popup-loading-1.1.0.test.js). When
// the reader presses "I've fixed it, check again" before that, the check's reload replaces the wait: its audit, once
// the reloaded page has loaded, is the page's one audit, recorded once and compared with the real earlier audit.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { settle } from "./helpers/stale.js";
import { FX, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { openOnLoadingTab, SEEDED } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => { t = await openOnLoadingTab(); });

describe("a check-again pressed in the popup before its page has loaded", () => {
  it("is the page's one audit once the reloaded page has loaded, recorded once", async () => {
    const before = await t.entry(FX.url);
    const n = t.audits();
    t.state.loading = false;
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(t.popup.reloads.length).toBe(1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await t.entry(FX.url)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 8000 });
    await t.finished();
    // The check's own audit: it gives focus to the line, as every check-again does.
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    expect(line()).toMatch(/2 d ago/);
    await new Promise((r) => setTimeout(r, 900));
    await settle();
    expect(t.audits()).toBe(n + 1);
    const after = await t.entry(FX.url);
    // Compared with the audit of 2 days ago: the half-loaded read before the check was never recorded.
    expect(after.fx.prev).toEqual(SEEDED[snapText(FX.url)].fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect((await t.history()).map((h) => h.url)).toEqual([FX.url]);
  });
});
