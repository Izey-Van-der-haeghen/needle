// @vitest-environment jsdom
// Step 19 of 1.1.0 (N1, review C9): what a screen reader hears from "Core Web Vitals from this visit". The
// read on every open and every audit says nothing, an error included: it would talk over "Page analysed",
// even with the Speed tab hidden. Measure again says one sentence, the values and words the rows show; its
// error says the error's title. (tests/popup-announcements.test.js is frozen: tests/helpers/announce.js.)
import { describe, it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";
import { startNewAudit, settle } from "./helpers/stale.js";

const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const valueOf = (label) => words([...$("vitals-result").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label).querySelector(".v"));

const reading = (ms, cls) => ({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
  navPath: "/repairs/", path: "/repairs/", vis: [{ name: "visible", t: 0 }],
  lcps: [{ t: ms, size: 79125, url: `${SITE}/img/workshop-hero.jpg`, bytes: 0, el: 0 }],
  shifts: cls ? [{ t: 600, value: cls, recent: false, src: [0] }] : [], shiftCount: cls ? 1 : 0,
  els: [{ tag: "img", desc: "img", text: "", imgDomIndex: 1, lazy: false, fetchpriority: "high" }] });

let answer = () => reading(1840, 0.04);
/** Every sentence #sr-status says from now on. */
function listen() {
  const heard = [];
  const watch = new MutationObserver(() => { if (said()) heard.push(said()); });
  watch.observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  return { heard, stop: () => { watch.disconnect(); return heard; } };
}

describe("the automatic read says nothing", () => {
  it("on open and on Refresh, and when the page can't answer", async () => {
    await loadPopup({ tabHandlers: { GET_VITALS: () => answer() } });
    await vi.waitFor(() => expect($("vitals-result").querySelector(".row")).not.toBeNull(), { timeout: 3000 });
    let l = listen();
    await startNewAudit();
    await settle();
    expect($("vitals-result").querySelector(".row")).not.toBeNull();
    expect(l.stop().filter((t) => /Core Web Vitals from this visit|speed measurements/i.test(t))).toEqual([]);

    answer = () => ({ __error: "The page stopped answering." });
    l = listen();
    await startNewAudit();
    await vi.waitFor(() => expect($("vitals-result").querySelector(".notice-bad")).not.toBeNull());
    await settle();
    expect(l.stop().filter((t) => /Core Web Vitals from this visit|speed measurements/i.test(t))).toEqual([]);
    expect(said()).toMatch(/^Page analysed/);
  });
});

describe("Measure again says what the rows show, once", () => {
  it("the summary: LCP and CLS with their words", async () => {
    answer = () => reading(4200, 0.18);
    const l = listen();
    $("vitals-measure").click();
    const sentence = await wait(/^Core Web Vitals from this visit:/);
    await settle();
    expect(sentence).toBe("Core Web Vitals from this visit: LCP 4.20 s, poor; CLS 0.18, needs work.");
    expect(valueOf("Largest Contentful Paint (LCP)")).toMatch(/^4\.20 s poor/);
    expect(valueOf("Cumulative Layout Shift (CLS)")).toMatch(/^0\.18 needs work/);
    expect(l.stop().filter((t) => t === sentence)).toHaveLength(1);
  });

  it("its error: the error's title", async () => {
    answer = () => ({ __error: "The page stopped answering." });
    $("vitals-measure").click();
    await wait("Core Web Vitals from this visit could not be read");
    expect($("vitals-result").querySelector(".notice-bad strong").textContent).toBe(said());
  });
});
