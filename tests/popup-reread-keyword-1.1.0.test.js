// @vitest-environment jsdom
// Step 27b of 1.1.0, the merge's review. The popup opened on a page that is still loading reads it again once it has
// loaded, and that read redraws On-page. A reader typing in "Check a keyword" meanwhile lost the phrase, and the next
// digit they typed reached the tab shortcuts. Now the re-read waits until they leave the box, and keeps the phrase
// and its check, made again on the loaded page.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { FX, $ } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => { t = await openOnLoadingTab(); });

describe("typing a keyword while the page finishes loading", () => {
  it("the re-read waits while the reader is in the box", async () => {
    const box = $("kw-input");
    box.focus();
    box.value = "brake pads";
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
    const n = t.audits();
    pageLoaded(t);
    // Past the 400 ms after Chrome's "complete" and one round of asking the page (2 s).
    await new Promise((r) => setTimeout(r, 2600));
    expect(t.audits()).toBe(n);
    expect($("kw-input")).toBe(box);
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("brake pads");
  });

  it("leaving the box starts the re-read, which keeps the phrase and checks it on the loaded page", async () => {
    const n = t.audits();
    const before = await t.entry(FX.url);
    $("kw-check").focus();
    await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 3000 });
    await vi.waitFor(async () => expect((await t.entry(FX.url)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await t.finished();
    expect((await t.entry(FX.url)).fx.cur.ids).not.toHaveProperty("h1-missing");
    expect($("kw-input").value).toBe("brake pads");
    await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
  });
});
