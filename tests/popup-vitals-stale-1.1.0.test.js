// @vitest-environment jsdom
// Step 19 of 1.1.0 (N1, review C9 and C17): a GET_VITALS answer that arrives after the side panel moved to
// another tab, or after Refresh started a new audit, belongs to an audit that is over. It is dropped: not
// drawn, not said, and not kept for the report. On a tab Needle can't audit the card is empty and Measure
// again can't be pressed. The pattern is tests/helpers/stale.js's.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { holdNext, startNewAudit, settle } from "./helpers/stale.js";
import { said } from "./helpers/announce.js";
import { downloadedReport } from "./helpers/ai-prefs-popup.js";

const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);

/** A reading whose largest image is `file`, at `ms`. */
const reading = (file, ms) => ({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
  navPath: "/repairs/", path: "/repairs/", vis: [{ name: "visible", t: 0 }], lcps: [{ t: ms, size: 1, url: `${SITE}/img/${file}`, bytes: 0, el: 0 }],
  shifts: [], shiftCount: 0, els: [{ tag: "img", desc: "img.hero", text: "", imgDomIndex: 1, lazy: false, fetchpriority: "high" }] });
const CURRENT = reading("current.jpg", 900);
const OLD = reading("old-audit.jpg", 4900);

// GET_VITALS and ANALYZE_ONPAGE answer through this object, so a test can hold the next answer (holdNext).
const FX = JSON.parse(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const page = { vitals: () => CURRENT, onpage: () => FX.onpage };
let harness;
const card = () => $("vitals-result").textContent;
/** The Speed & keywords section of a downloaded report as text, a space after every element (a table cell's words stay apart). */
const speedOfReport = (html) => {
  const speed = new DOMParser().parseFromString(html, "text/html").getElementById("offpage");
  speed.querySelectorAll("*").forEach((n) => n.after(" "));
  return speed.textContent.replace(/\s+/g, " ");
};
const drawnCurrent = () => vi.waitFor(() => { if (!card().includes("current.jpg") || $("export-audit-header").hidden) throw new Error("not drawn"); }, { timeout: 3000 });

/** Hold the next GET_VITALS answer, press Measure again, and wait until it was asked. */
async function measureHeld() {
  const held = holdNext(page, "vitals", OLD);
  $("vitals-measure").click();
  await vi.waitFor(() => { if (!held.called()) throw new Error("not asked yet"); });
  return held;
}

describe("an answer for an audit that is over is dropped", () => {
  it("after the side panel moved to another tab", async () => {
    harness = await loadPopup({ panel: true, tabHandlers: { GET_VITALS: () => page.vitals(), ANALYZE_ONPAGE: () => page.onpage() } });
    await drawnCurrent();
    const held = await measureHeld();
    // The reader moves to another tab: its audit reads its own page.
    Object.assign(harness.tab, { id: 2, url: `${SITE}/bikes/` });
    harness.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 2, windowId: 1 }));
    await vi.waitFor(() => { if ($("current-url").textContent !== `${SITE}/bikes/`) throw new Error("not moved"); }, { timeout: 3000 });
    await drawnCurrent();
    $("sr-status").textContent = "";
    held.release();
    await settle();
    expect(card()).not.toContain("old-audit.jpg");
    expect(card()).toContain("current.jpg");
    expect(said()).not.toMatch(/^Core Web Vitals from this visit/);
    expect($("vitals-measure").getAttribute("aria-disabled")).not.toBe("true");
  });

  it("after Refresh started a new audit", async () => {
    const held = await measureHeld();
    await startNewAudit();
    await drawnCurrent();
    held.release();
    await settle();
    expect(card()).not.toContain("old-audit.jpg");
    expect(said()).toMatch(/^Page analysed/);
    expect($("vitals-measure").getAttribute("aria-disabled")).not.toBe("true");
  });

  it("an automatic read held over a Refresh is dropped too", async () => {
    const held = holdNext(page, "vitals", OLD);
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await vi.waitFor(() => { if (!held.called()) throw new Error("not asked yet"); });
    await startNewAudit();
    await drawnCurrent();
    held.release();
    await settle();
    expect(card()).not.toContain("old-audit.jpg");
  });

  it("a failure from the old tab arriving late leaves this tab's reading as it is, and says nothing", async () => {
    await drawnCurrent();
    const held = holdNext(page, "vitals", { __error: "The old tab stopped answering." });
    $("vitals-measure").click();
    await vi.waitFor(() => { if (!held.called()) throw new Error("not asked yet"); });
    Object.assign(harness.tab, { id: 4, url: `${SITE}/contact/` });
    harness.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 4, windowId: 1 }));
    await vi.waitFor(() => { if ($("current-url").textContent !== `${SITE}/contact/`) throw new Error("not moved"); }, { timeout: 3000 });
    await drawnCurrent();
    $("sr-status").textContent = "";
    held.release();
    await settle();
    expect(card()).toContain("current.jpg");
    expect(card()).not.toContain("could not be read");
    expect(said()).not.toMatch(/Core Web Vitals from this visit|could not be read/);
    expect($("vitals-measure").getAttribute("aria-disabled")).not.toBe("true");
  });

  it("the last reading goes with the audit it belonged to: while Refresh reads the page again, the card is empty", async () => {
    await drawnCurrent();
    const reading = holdNext(page, "onpage", FX.onpage);
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await vi.waitFor(() => { if (!reading.called()) throw new Error("the page has not been asked yet"); });
    expect(card()).toBe("");
    reading.release();
    await drawnCurrent();
  });

  it("a new audit starts with an empty card and no status line, and an old answer can't free Measure again while the new read goes on", async () => {
    await drawnCurrent();
    const old = holdNext(page, "vitals", OLD);
    $("vitals-measure").click();
    await vi.waitFor(() => { if (!old.called()) throw new Error("not asked yet"); });
    const fresh = holdNext(page, "vitals", CURRENT);
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await vi.waitFor(() => { if (!fresh.called()) throw new Error("the new audit has not asked yet"); });
    // The last reading is gone with the audit it belonged to; the automatic read draws no loading line.
    expect(card()).toBe("");
    expect($("vitals-result").querySelector('[role="status"]')).toBeNull();
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("true");
    old.release();
    await settle();
    expect(card()).toBe("");
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("true");
    fresh.release();
    await drawnCurrent();
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("false");
  });
});

describe("the report keeps the reading of this tab's audit only", () => {
  it("not an answer that was dropped, nor one from before a failed Measure again", async () => {
    await drawnCurrent();
    const held = holdNext(page, "vitals", OLD);
    $("vitals-measure").click();
    await vi.waitFor(() => { if (!held.called()) throw new Error("not asked yet"); });
    await startNewAudit();
    await drawnCurrent();
    held.release();
    await settle();
    let speed = speedOfReport(await downloadedReport());
    expect(speed).toContain("image current.jpg");
    expect(speed).not.toContain("old-audit.jpg");

    const failing = holdNext(page, "vitals", { __error: "The page stopped answering." });
    $("vitals-measure").click();
    failing.release();
    await vi.waitFor(() => { if (!card().includes("could not be read")) throw new Error("no error drawn"); });
    speed = speedOfReport(await downloadedReport());
    expect(speed).toContain("Not measured before this export.");
    expect(speed).not.toContain("current.jpg");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // The next audit reads the page again.
    await startNewAudit();
    await drawnCurrent();
  });
});

describe("a tab Needle can't audit", () => {
  it("empties the card and Measure again can't be pressed; a web page brings both back", async () => {
    Object.assign(harness.tab, { id: 3, url: "chrome://newtab/" });
    harness.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 3, windowId: 1 }));
    await vi.waitFor(() => { if (!$("panel-onpage").textContent.includes("Open a web page to audit it")) throw new Error("not moved"); }, { timeout: 3000 });
    expect(card()).toBe("");
    expect($("vitals-measure").disabled).toBe(true);

    Object.assign(harness.tab, { id: 1, url: `${SITE}/repairs/` });
    harness.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 1, windowId: 1 }));
    await drawnCurrent();
    expect($("vitals-measure").disabled).toBe(false);
  });
});
