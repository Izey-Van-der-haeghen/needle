// @vitest-environment jsdom
// Step 19 of 1.1.0 (N1, speed-a11y.md 1.2 with its review; tests 34, 36 and 40): "Core Web Vitals from this
// visit" in the real popup. The card is the first in Speed & keywords and reads the page once the On-page
// tab shows it: LCP and CLS, each with its word and symbol (the trend card's words), the largest element and
// what moved, each with a crosshair. Measure again reads the page again and keeps focus on the button; when
// the page can't answer, the card says so and Measure again still works.
import { describe, it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { downloadedReport } from "./helpers/ai-prefs-popup.js";

const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const rowOf = (label) => [...$("vitals-result").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label);
const LCP = "Largest Contentful Paint (LCP)";
const CLS = "Cumulative Layout Shift (CLS)";

/** A reading of the demo page: the hero at `ms`, and the paragraph under it moved by `cls`. */
const reading = (ms, cls) => ({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
  navPath: "/repairs/", path: "/repairs/", vis: [{ name: "visible", t: 0 }],
  lcps: [{ t: ms, size: 79125, url: `${SITE}/img/workshop-hero.jpg`, bytes: 412000, el: 0 }],
  shifts: cls ? [{ t: 600, value: cls, recent: false, src: [1] }] : [], shiftCount: cls ? 1 : 0,
  els: [{ tag: "img", desc: "img", text: "", imgDomIndex: 1, lazy: true, fetchpriority: "" }, { tag: "p", desc: "p.intro", text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" }] });

let answer = () => reading(1840, 0.04);
let harness;
const asked = () => harness.tabMessages.filter((m) => m.msg.type === "GET_VITALS").length;
const drawn = (text) => vi.waitFor(() => { if (!words(rowOf(LCP)?.querySelector(".v") || document.createElement("i")).startsWith(text)) throw new Error(`not ${text}`); }, { timeout: 3000 });

describe("the card, first in Speed & keywords, read once the page is", () => {
  it("draws LCP and CLS with word and symbol, the largest element and what moved, after one GET_VITALS", async () => {
    harness = await loadPopup({ tabHandlers: { GET_VITALS: () => answer() } });
    const first = $("panel-offpage").querySelector(".card");
    expect(first.querySelector("h2").textContent).toBe("Core Web Vitals from this visit");
    expect(first.contains($("vitals-measure"))).toBe(true);
    expect($("vitals-measure").textContent).toBe("Measure again");
    await drawn("1.84 s good");
    expect(asked()).toBe(1);
    expect(rowOf(LCP).querySelector(".tag.good").textContent).toBe("✓good");
    expect(words(rowOf(LCP).querySelector(".v"))).toMatch(/^1\.84 s good Largest element: image workshop-hero\.jpg/);
    expect(words(rowOf(CLS).querySelector(".v"))).toMatch(/^0\.04 good Moved most: 1 element p\.intro$/);
    expect(first.textContent).not.toMatch(/\bINP\b|Interaction to Next Paint/);
  });

  it("a crosshair shows the element on the page: HIGHLIGHT with the reading's element", async () => {
    const sent = harness.tabMessages.length;
    rowOf(CLS).querySelector("li button.locate").click();
    await vi.waitFor(() => expect(harness.tabMessages.slice(sent).map((m) => m.msg)).toContainEqual({ type: "HIGHLIGHT", target: { kind: "vital", index: 1, desc: "p.intro" } }));
    const lcp = rowOf(LCP).querySelector("button.locate");
    expect(lcp.getAttribute("aria-label")).toBe("Show the largest element on the page");
    lcp.click();
    await vi.waitFor(() => expect(harness.tabMessages.slice(sent).map((m) => m.msg)).toContainEqual({ type: "HIGHLIGHT", target: { kind: "vital", index: 0, desc: "img" } }));
  });
});

describe("Measure again", () => {
  it("asks the page again, keeps focus on the button and draws the new reading", async () => {
    answer = () => reading(4200, 0.3);
    const before = asked();
    $("vitals-measure").focus();
    $("vitals-measure").click();
    await drawn("4.20 s poor");
    expect(asked()).toBe(before + 1);
    expect(document.activeElement).toBe($("vitals-measure"));
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("false");
    expect(rowOf(LCP).querySelector(".tag.bad").textContent).toBe("✗poor");
    expect(rowOf(CLS).querySelector(".tag.bad").textContent).toBe("✗poor");
  });

  it("when the page can't answer, the card says so; Measure again then works", async () => {
    answer = () => ({ __error: "Cannot read properties of null (reading 'startTime')" });
    $("vitals-measure").click();
    await vi.waitFor(() => expect($("vitals-result").querySelector(".notice-bad strong")?.textContent).toBe("Core Web Vitals from this visit could not be read"));
    expect($("vitals-result").querySelector(".notice-bad").textContent).toContain("Cannot read properties of null");
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("false");
    answer = () => reading(900, 0);
    $("vitals-measure").click();
    await drawn("0.90 s good");
    expect($("vitals-result").querySelector(".notice-bad")).toBeNull();
  });

  it("an answer that isn't a reading (an old content script) is an error too, never an empty card", async () => {
    answer = () => undefined;
    $("vitals-measure").click();
    await vi.waitFor(() => expect($("vitals-result").querySelector(".notice-bad strong")?.textContent).toBe("Core Web Vitals from this visit could not be read"));
  });
});

describe("the same words and limits as the trend card", () => {
  it("2.6 s and 0.26 read the same in both cards, and an INP of 200 ms is good (renderCrux now takes its words from vitalStatus)", async () => {
    answer = () => reading(2600, 0.26);
    $("vitals-measure").click();
    await drawn("2.60 s needs work");
    expect(rowOf(LCP).querySelector(".tag.warn").textContent).toBe("!needs work");
    expect(words(rowOf(CLS).querySelector(".tag"))).toBe("poor");

    await harness.storage.local.set({ psiKey: "test-key" });
    const runtime = harness.chrome.runtime;
    const original = runtime.sendMessage;
    runtime.sendMessage = (m) => (m?.type === "RUN_CRUX"
      ? Promise.resolve({ data: { scope: "page", weeks: ["2026-11-01", "2026-11-08"], lcp: [2500, 2600], inp: [250, 200], cls: [0.1, 0.26] }, age: 0 })
      : original(m));
    try {
      $("run-crux").click();
      await vi.waitFor(() => expect($("crux-result").querySelectorAll(".crux-row")).toHaveLength(3));
    } finally {
      runtime.sendMessage = original;
    }
    const tags = [...$("crux-result").querySelectorAll(".crux-row .tag")].map((t) => [t.className, words(t)]);
    expect(tags).toEqual([["tag warn", "needs work"], ["tag good", "good"], ["tag bad", "poor"]]);
  });
});

describe("Measure again against double clicks (review C9)", () => {
  it("is busy while it reads: a second click asks nothing more, and it is free again once the reading is drawn", async () => {
    let release;
    answer = () => new Promise((resolve) => { release = () => resolve(reading(3000, 0.05)); });
    const before = asked();
    $("vitals-measure").click();
    await vi.waitFor(() => expect(asked()).toBe(before + 1));
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("true");
    $("vitals-measure").click();
    await settle();
    expect(asked()).toBe(before + 1);
    release();
    await drawn("3.00 s needs work");
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("false");
    expect(asked()).toBe(before + 1);
  });
});

describe("the image size limit from Settings", () => {
  const heavy = () => [...rowOf(LCP).querySelectorAll(".hint")].map((h) => h.textContent).find((t) => t.startsWith("It's 402.3 KB"));
  it("the card follows it, also when it changes while the side panel stays open", async () => {
    answer = () => reading(1840, 0.04);
    $("vitals-measure").click();
    await drawn("1.84 s good");
    expect(heavy()).toBe("It's 402.3 KB, over your 100 KB limit (Settings).");
    await harness.storage.sync.set({ imgMaxKB: 500 });
    await vi.waitFor(() => expect(heavy()).toBeUndefined());
    await harness.storage.sync.set({ imgMaxKB: 300 });
    await vi.waitFor(() => expect(heavy()).toBe("It's 402.3 KB, over your 300 KB limit (Settings)."));
  });
});

describe("the report", () => {
  /** The Speed & keywords section of a downloaded report as text, a space after every element (a table cell's words stay apart). */
  const speedOf = (html) => {
    const speed = new DOMParser().parseFromString(html, "text/html").getElementById("offpage");
    speed.querySelectorAll("*").forEach((n) => n.after(" "));
    return speed.textContent.replace(/\s+/g, " ");
  };
  it("has the card's rows and the time of the reading, not of the export", async () => {
    answer = () => reading(5200, 0.4);
    const now = vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 7, 14, 5).getTime());
    $("vitals-measure").click();
    await drawn("5.20 s poor");
    now.mockRestore();
    const speed = speedOf(await downloadedReport());
    expect(speed).toContain("Largest Contentful Paint (LCP) 5.20 s");
    expect(speed).toContain("Largest element: image workshop-hero.jpg");
    expect(speed).toContain("It's 402.3 KB, over your 300 KB limit (Settings).");
    expect(speed).toContain("Cumulative Layout Shift (CLS) 0.40");
    expect(speed).toContain("Measured by Chrome on 7 December 2026 at 14:05: this visit, on this device, not the real-user data Google uses.");
  });

  it("after a Measure again that failed, the report has no reading", async () => {
    answer = () => ({ __error: "The page stopped answering." });
    $("vitals-measure").click();
    await vi.waitFor(() => expect($("vitals-result").querySelector(".notice-bad")).not.toBeNull());
    const speed = speedOf(await downloadedReport());
    expect(speed).toContain("Not measured before this export.");
    expect(speed).not.toContain("5.20 s");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});
