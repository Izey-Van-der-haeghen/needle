// @vitest-environment jsdom
// Step 17 of 1.1.0, X3: what a screen reader hears after "I've fixed it, check again". With focus on a control
// that is still there (the reader moved on), focus stays put and the tracker's line is said, word for word as
// the line reads, after "Page analysed" (never cutting it off). With focus lost to the redraw, focus goes to the
// line and nothing is said (focus or an announcement, never both). The notes of a reload that didn't happen
// are said as shown (tests/helpers/announce.js).
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";
import { scripting, seeded, $, line, listenSaid } from "./helpers/fix-tracker.js";

const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
// The line after a check-again that moved nothing: it says so first.
const AGAIN = `No change since your audit just now. ${SENTENCE}`;
let popup;
beforeAll(async () => {
  popup = await loadPopup({ scripting, local: { snapshots: seeded() } });
});
const ready = () => vi.waitFor(() => expect([SENTENCE, AGAIN]).toContain(line()), { timeout: 3000 });
// The tell waits FIX_TELL_MS (2.5 s) after the record: these tests step the clock themselves.
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
afterEach(() => vi.useRealTimers());
/** Everything #sr-status says from now on, with the (fake) time it was said. */
function listenTimed() {
  const all = [];
  const box = $("sr-status");
  const obs = new MutationObserver(() => { if (box.textContent) all.push([box.textContent, Date.now()]); });
  obs.observe(box, { childList: true, characterData: true, subtree: true });
  return { all, stop: () => obs.disconnect() };
}

describe("the line after check again", () => {
  it("focus elsewhere: said word for word as the line reads, 2.5 s after Page analysed, and focus stays", async () => {
    await ready();
    vi.useFakeTimers(FAKE);
    const log = listenTimed();
    $("fix-check-again").click();
    $("tab-technical").focus();
    await wait(AGAIN, { timeout: 6000 });
    log.stop();
    expect(said()).toBe(line());
    expect(document.activeElement).toBe($("tab-technical"));
    const order = log.all.filter(([t]) => t === AGAIN || t.startsWith("Page analysed"));
    expect(order.at(-1)[0]).toBe(AGAIN);
    // "Page analysed" is heard whole first: the line comes FIX_TELL_MS (2.5 s) later at the least.
    const analysed = order.findLast(([t]) => t.startsWith("Page analysed"));
    expect(analysed).toBeTruthy();
    expect(order.at(-1)[1] - analysed[1]).toBeGreaterThanOrEqual(2500);
  });

  it("focus lost to the redraw: focus goes to the line, and it isn't said", async () => {
    await ready();
    $("tab-onpage").click();
    vi.useFakeTimers(FAKE);
    const log = listenSaid();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    await vi.advanceTimersByTimeAsync(1000);
    log.stop();
    expect(log.all.filter((t) => t.includes(SENTENCE))).toEqual([]);
  });

  it("Fix this first closed before the line is told: focus can't go into it, so the line is said", async () => {
    await ready();
    $("tab-onpage").click();
    vi.useFakeTimers(FAKE);
    const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    // The reloaded page's audit has recorded (it draws the card open); the reader closes it before the tell.
    await vi.waitFor(() => { expect(audits()).toBe(before + 1); expect(line()).toBe(AGAIN); }, { timeout: 6000 });
    $("findings-card").open = false;
    await wait(AGAIN, { timeout: 4000 });
    expect(document.activeElement?.id).not.toBe("fix-tracker-summary");
    $("findings-card").open = true;
  });

  it("a reload that didn't happen: its note is said as shown", async () => {
    await ready();
    popup.setReload("never");
    $("fix-check-again").click();
    const text = await wait("The page wasn't reloaded. Reload it yourself, then press Refresh.", { timeout: 4000 });
    expect($("fix-check-note").textContent).toBe(text);
    popup.setReload("load");
  });
});
