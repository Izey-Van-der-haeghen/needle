// Step 19 of 1.1.0 (N1, speed-a11y.md 1.4 and 1.5 with its review): lib/vitals.js turns content.js's
// GET_VITALS answer into what the "Core Web Vitals from this visit" card, its announcement and the report
// say. The measured cases come from pages Chrome 158 recorded (tests/fixtures/vitals/), read by the real
// content.js; the window and threshold rules are checked on small inputs of GET_VITALS's own shape.
// No INP (review C1), no back/forward note (C3), no shift-dims hint (C12).
import { describe, it, expect } from "vitest";
import { summariseVitals, lcpFromCandidates, clsWindows, vitalsHints, vitalsAnnouncement } from "../lib/vitals.js";
import { vitalStatus } from "../lib/labels.js";
import { vitalsOf, ORIGIN } from "./helpers/vitals-fixtures.js";

/** A GET_VITALS answer of the shape content.js sends, for the rules below. */
const reply = (more = {}) => ({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
  navPath: "/p/", path: "/p/", vis: [{ name: "visible", t: 0 }], lcps: [], shifts: [], shiftCount: 0, els: [], ...more });
const img = (more = {}) => ({ tag: "img", desc: "img#hero.hero", text: "", imgDomIndex: 0, lazy: false, fetchpriority: "", ...more });
const lcpAt = (t, more = {}) => reply({ lcps: [{ t, size: 320000, url: "https://n1.example.be/img/hero.jpg", bytes: 0, el: 0 }], els: [img()], ...more });
const shift = (t, value, src = [], recent = false) => ({ t, value, recent, src });

describe("the measured pages, as the card reads them", () => {
  it("an image: LCP 0.31 s, good, named by its file, pointing at the <img>; nothing moved", async () => {
    const s = summariseVitals(await vitalsOf("n1-lcp-image"));
    expect(s.state).toBe("ok");
    expect(s.lcp).toMatchObject({ ms: 312, text: "0.31 s", status: ["good", "good"], why: "" });
    expect(s.lcp.element).toMatchObject({ kind: "image", label: "image hero-1600.png", desc: "img#hero.hero.hero-main", inside: false, url: `${ORIGIN}/n1/hero-1600.png` });
    expect(s.lcp.element.index).toBeGreaterThanOrEqual(0);
    expect(s.cls).toMatchObject({ value: 0, text: "0.00", status: ["good", "good"], moved: [], unnamed: false, unlisted: false, nothing: true });
    expect(s.notes).toEqual([]);
  });

  it("a text: its words in quotes", async () => {
    const s = summariseVitals(await vitalsOf("n1-lcp-text"));
    expect(s.lcp).toMatchObject({ ms: 32, text: "0.03 s" });
    expect(s.lcp.element.kind).toBe("text");
    expect(s.lcp.element.label).toMatch(/^text "Free quotes from local contractors for your renovation, .*…"$/);
  });

  it("a CSS background: the element that paints it", async () => {
    const s = summariseVitals(await vitalsOf("n1-lcp-background"));
    expect(s.lcp.element).toMatchObject({ kind: "background", label: "background image of div#banner.hero-bg.banner" });
  });

  it("inside a shadow root: an image keeps its file and a value, but Needle can't point at it; the moved elements are counted, not named (review C4)", async () => {
    const s = summariseVitals(await vitalsOf("n1-shadow"));
    expect(s.lcp).toMatchObject({ ms: 320, status: ["good", "good"] });
    expect(s.lcp.element).toMatchObject({ kind: "image", index: -1, inside: true, label: "image hero-1600.png (inside a component, or gone from the page)" });
    expect(s.cls).toMatchObject({ value: 0.07, text: "0.07", moved: [], unnamed: true, unlisted: false, nothing: false });
  });

  it("text inside a shadow root gets its own words", () => {
    const s = summariseVitals(reply({ lcps: [{ t: 20, size: 4536, url: "", bytes: 0, el: -1 }] }));
    expect(s.lcp.element).toMatchObject({ kind: "text", index: -1, inside: true, label: "text (inside a component, or gone from the page)" });
  });

  it("a shift from a Text node names the element that holds it", async () => {
    const s = summariseVitals(await vitalsOf("n1-shift-text-inline"));
    expect(s.cls.moved.map((m) => m.desc)).toEqual(["div#wrap.wrap.card"]);
    expect(s.cls).toMatchObject({ value: 0, text: "0.00", nothing: false });
  });

  it("a prerendered page: LCP counts from when it was shown, and it isn't taken for a background load (review C2)", async () => {
    const s = summariseVitals(await vitalsOf("n1-prerender"));
    // 3260 ms after the start, 3228.9 ms after which it was shown: 31 ms.
    expect(s.lcp).toMatchObject({ ms: 31, why: "", text: "0.03 s" });
    expect(s.notes.map((n) => n.id)).toEqual([]);
    expect(s.cls).toMatchObject({ value: 0.04 });
  });

  it("a background tab: LCP not measured, with the note, and not \"none\"", async () => {
    const s = summariseVitals(await vitalsOf("n1-background-tab"));
    expect(s.lcp).toMatchObject({ ms: null, why: "background", text: null, status: ["not measured", "neutral"], element: null });
    expect(s.notes.map((n) => n.id)).toEqual(["background"]);
    expect(s.notes[0].text).toBe("This page was in a background tab while it loaded, so LCP can't be measured (Google's tools leave it out too). Reload the page in this tab to measure it.");
  });
});

describe("lcpFromCandidates", () => {
  const cand = (t) => ({ t, size: 1, url: "", bytes: 0, el: -1 });
  it("the last candidate before the page was first hidden counts", () => {
    const r = lcpFromCandidates([cand(300), cand(900), cand(2500)], { vis: [{ name: "visible", t: 0 }, { name: "hidden", t: 1200 }], activationStart: 0 });
    expect(r).toMatchObject({ ms: 900, why: "" });
  });
  it("hidden from the start: background, no value, checked before \"none\"", () => {
    expect(lcpFromCandidates([], { vis: [{ name: "hidden", t: 0 }], activationStart: 0 })).toMatchObject({ ms: null, why: "background" });
    expect(lcpFromCandidates([cand(300)], { vis: [{ name: "hidden", t: 0 }, { name: "visible", t: 200 }], activationStart: 0 })).toMatchObject({ ms: null, why: "background" });
    expect(lcpFromCandidates([cand(300)], { vis: [{ name: "visible", t: 0 }, { name: "hidden", t: 100 }], activationStart: 0 })).toMatchObject({ ms: null, why: "background" });
  });
  it("prerendered: hidden before activationStart doesn't count; activationStart is subtracted, never below 0", () => {
    const vis = [{ name: "hidden", t: 0 }, { name: "visible", t: 800 }];
    expect(lcpFromCandidates([cand(1200)], { vis, activationStart: 800 })).toMatchObject({ ms: 400, why: "" });
    expect(lcpFromCandidates([cand(500)], { vis, activationStart: 800 })).toMatchObject({ ms: 0, why: "" });
    // Hidden again after it was shown: that counts.
    expect(lcpFromCandidates([cand(1200)], { vis: [...vis, { name: "hidden", t: 1000 }], activationStart: 800 })).toMatchObject({ ms: null, why: "background" });
  });
  it("the first time the page was hidden counts, not a later one (web-vitals' firstHiddenTime)", () => {
    const vis = [{ name: "visible", t: 0 }, { name: "hidden", t: 1200 }, { name: "visible", t: 1500 }, { name: "hidden", t: 3000 }];
    expect(lcpFromCandidates([cand(300), cand(2000)], { vis, activationStart: 0 })).toMatchObject({ ms: 300, why: "" });
  });
  it("a candidate at the very moment the page was hidden doesn't count", () => {
    const vis = [{ name: "visible", t: 0 }, { name: "hidden", t: 1200 }];
    expect(lcpFromCandidates([cand(300), cand(1200)], { vis, activationStart: 0 })).toMatchObject({ ms: 300 });
    expect(lcpFromCandidates([cand(1200)], { vis, activationStart: 0 })).toMatchObject({ ms: null, why: "background" });
  });
  it("no candidate on a page that was never hidden: none", () => {
    expect(lcpFromCandidates([], { vis: [{ name: "visible", t: 0 }], activationStart: 0 })).toMatchObject({ ms: null, why: "none" });
    expect(summariseVitals(reply()).lcp).toMatchObject({ ms: null, why: "none", status: ["not measured", "neutral"] });
  });
});

describe("clsWindows: session windows as web.dev defines them", () => {
  it("shifts 0.3 s apart add up in one window", () => {
    expect(clsWindows([shift(1000, 0.05), shift(1300, 0.05)]).value).toBeCloseTo(0.1, 10);
  });
  it("a gap of 1 s or more starts a new window, and the largest window wins", () => {
    expect(clsWindows([shift(1000, 0.05), shift(1999, 0.05)]).value).toBeCloseTo(0.1, 10);
    expect(clsWindows([shift(1000, 0.05), shift(2000, 0.05)]).value).toBeCloseTo(0.05, 10);
    expect(clsWindows([shift(1000, 0.05), shift(1300, 0.05), shift(2400, 0.2)]).value).toBeCloseTo(0.2, 10);
  });
  it("a window ends 5 s after its first shift", () => {
    const every900 = Array.from({ length: 8 }, (_, i) => shift(i * 900, 0.01));
    // 0 … 4500 is one window (6 shifts); 5400 starts the next.
    expect(clsWindows(every900).value).toBeCloseTo(0.06, 10);
  });
  it("a shift exactly 5 s after the window's first starts a new window (\"a maximum of 5 seconds\", as web-vitals counts it)", () => {
    const upTo5000 = [0, 900, 1800, 2700, 3600, 4500].map((t) => shift(t, 0.01));
    expect(clsWindows([...upTo5000, shift(4999, 0.01)]).value).toBeCloseTo(0.07, 10);
    expect(clsWindows([...upTo5000, shift(5000, 0.01)]).value).toBeCloseTo(0.06, 10);
  });
  it("shifts given out of order are put in time order first", () => {
    expect(clsWindows([shift(3000, 0.05), shift(1000, 0.05), shift(1500, 0.05)]).value).toBeCloseTo(0.1, 10);
  });
  it("two windows of the same size: the first one's elements are named", () => {
    expect(clsWindows([shift(0, 0.05, [1]), shift(3000, 0.05, [2])]).moved.map((m) => m.index)).toEqual([1]);
  });
  it("an element listed twice in one shift (a Text node and the element that holds it) counts once for that shift", () => {
    const w = clsWindows([shift(0, 0.05, [1, 1]), shift(300, 0.06, [2])]);
    expect(w.moved).toEqual([{ index: 2, value: 0.06 }, { index: 1, value: 0.05 }]);
    expect(w.movedTotal).toBe(2);
  });
  it("shifts right after a click or key press (hadRecentInput) are left out", () => {
    const w = clsWindows([shift(1000, 0.3, [0], true), shift(1200, 0.01, [1])]);
    expect(w.value).toBeCloseTo(0.01, 10);
    expect(w.moved.map((m) => m.index)).toEqual([1]);
    expect(clsWindows([shift(1000, 0.3, [0], true)])).toMatchObject({ value: 0, recentOnly: true, moved: [] });
  });
  it("names the largest window's elements, largest share first, at most 5, and notes sources without an element", () => {
    const w = clsWindows([shift(100, 0.05, [9]), shift(5000, 0.02, [0, 1]), shift(5200, 0.05, [1, 2, 3, 4, 5]), shift(5300, 0.01, [6, -1])]);
    expect(w.value).toBeCloseTo(0.08, 10);
    // Element 9 moved in the smaller, earlier window. Ties keep the order they moved in.
    expect(w.moved.map((m) => m.index)).toEqual([1, 2, 3, 4, 5]);
    expect(w.movedTotal).toBe(7);
    expect(w).toMatchObject({ unnamed: true, unlisted: false });
    expect(clsWindows([shift(100, 0.05, [9])])).toMatchObject({ unnamed: false, unlisted: false });
  });
  it("a source without an element can't be counted as elements: one component that moved in three shifts is not three elements", () => {
    // Chrome gives no node for an element inside a shadow root, in every shift it moves in (review C4).
    const w = clsWindows([shift(500, 0.05, [-1]), shift(700, 0.05, [-1]), shift(900, 0.05, [-1])]);
    expect(w).toMatchObject({ moved: [], movedTotal: 0, unnamed: true, unlisted: false });
    expect(w.value).toBeCloseTo(0.15, 10);
  });
  it("an element over Needle's limit (-2) is in the page: it is noted as not named, never as inside a component", () => {
    const w = clsWindows([shift(500, 0.05, [0, -2]), shift(700, 0.04, [-2, 1])]);
    expect(w).toMatchObject({ movedTotal: 2, unnamed: false, unlisted: true });
    expect(w.moved.map((m) => m.index)).toEqual([0, 1]);
  });
  it("skips values that aren't numbers", () => {
    expect(clsWindows([shift(100, null), shift("x", 0.1), shift(200, -1), shift(300, 0.02)]).value).toBeCloseTo(0.02, 10);
  });
});

describe("vitalStatus: Google's limits, the same words as the trend card", () => {
  it.each([
    ["lcp", 2500, "good"], ["lcp", 2501, "needs work"], ["lcp", 4000, "needs work"], ["lcp", 4001, "poor"],
    ["cls", 0.1, "good"], ["cls", 0.11, "needs work"], ["cls", 0.25, "needs work"], ["cls", 0.26, "poor"],
    ["inp", 200, "good"], ["inp", 201, "needs work"], ["inp", 500, "needs work"], ["inp", 501, "poor"]
  ])("%s %s is %s", (key, v, word) => {
    expect(vitalStatus(key, v)[0]).toBe(word);
    expect(vitalStatus(key, v)[1]).toBe({ good: "good", "needs work": "warn", poor: "bad" }[word]);
  });
  it("a value that isn't a number is not measured", () => {
    for (const v of [null, undefined, NaN, Infinity, "300"]) expect(vitalStatus("lcp", v)).toEqual(["not measured", "neutral"]);
  });
  it("the card's number and its word always agree: LCP to the millisecond, CLS to two decimals, as Chrome UX Report gives them", () => {
    expect(summariseVitals(lcpAt(2500.4)).lcp).toMatchObject({ ms: 2500, text: "2.50 s", status: ["good", "good"] });
    expect(summariseVitals(lcpAt(2501)).lcp).toMatchObject({ ms: 2501, text: "2.501 s", status: ["needs work", "warn"] });
    expect(summariseVitals(lcpAt(1840)).lcp.text).toBe("1.84 s");
    expect(summariseVitals(reply({ shifts: [shift(100, 0.104)] })).cls).toMatchObject({ value: 0.1, text: "0.10", status: ["good", "good"] });
    expect(summariseVitals(reply({ shifts: [shift(100, 0.106)] })).cls).toMatchObject({ value: 0.11, text: "0.11", status: ["needs work", "warn"] });
  });
});

describe("the notes above the rows", () => {
  const ids = (r) => summariseVitals(r).notes.map((n) => n.id);
  it("still loading, opened inside the site's app, more than 150 shifts", () => {
    expect(ids(reply({ readyState: "interactive" }))).toEqual(["loading"]);
    expect(ids(reply({ navPath: "/first/", path: "/second/" }))).toEqual(["softNav"]);
    expect(summariseVitals(reply({ navPath: "/first/", path: "/second/" })).notes[0].text)
      .toBe("This page opened inside the site's app without a full page load. LCP is from the first page loaded in this tab (/first/); shifts count everything since then.");
    expect(ids(reply({ shiftCount: 150 }))).toEqual(["shiftsCapped"]);
    expect(ids(reply({ shiftCount: 149 }))).toEqual([]);
  });
  it("no back/forward note: navType back_forward is a fresh load from history (review C3)", () => {
    expect(ids(reply({ navType: "back_forward" }))).toEqual([]);
  });
  it("numbers that aren't give \"not measured\", never \"NaN s\"", () => {
    for (const t of [null, -5, "300", Infinity, NaN]) {
      const s = summariseVitals(lcpAt(t));
      expect(s.lcp.text, String(t)).toBe(null);
      expect(s.lcp.status, String(t)).toEqual(["not measured", "neutral"]);
      expect(vitalsAnnouncement(s)).not.toMatch(/NaN|Infinity|undefined/);
    }
    expect(summariseVitals(reply({ activationStart: "x", vis: "x", lcps: "x", shifts: "x", els: "x" })).state).toBe("ok");
  });
  it("an answer that isn't GET_VITALS's is invalid; a browser without the measurements is unsupported", () => {
    for (const r of [undefined, null, "x", {}, { v: 2, supported: { lcp: true, cls: true } }, { v: 1 }]) expect(summariseVitals(r).state, JSON.stringify(r)).toBe("invalid");
    expect(summariseVitals({ v: 1, supported: { lcp: false, cls: false } }).state).toBe("unsupported");
  });
});

describe("the hints under the largest element (hints only, never findings)", () => {
  const hints = (r, maxKB = 100) => vitalsHints(summariseVitals(r), { maxKB }).map((h) => h.id);
  const slow = (el, more) => lcpAt(4200, { els: [img(el)], ...more });
  it("a lazy-loaded largest image: loading=\"lazy\" or a lazy-load script (review C12)", () => {
    expect(hints(lcpAt(1000, { els: [img({ lazy: true })] }))).toEqual(["lcp-lazy"]);
    expect(vitalsHints(summariseVitals(lcpAt(1000, { els: [img({ lazy: true })] })), { maxKB: 100 })[0].text)
      .toBe("It's lazy-loaded (loading=\"lazy\" or a lazy-load script), so Chrome starts loading it late. Load this image normally.");
    expect(hints(lcpAt(1000))).toEqual([]);
  });
  it("a largest image over the Settings limit, with its size", () => {
    const r = reply({ lcps: [{ t: 1000, size: 1, url: "https://n1.example.be/hero.jpg", bytes: 912000, el: 0 }], els: [img()] });
    expect(vitalsHints(summariseVitals(r), { maxKB: 200 })).toEqual([{ id: "lcp-heavy", text: "It's 890.6 KB, over your 200 KB limit (Settings)." }]);
    expect(hints(r, 1000)).toEqual([]);
  });
  it("fetchpriority only when LCP isn't good and the <img> hasn't fetchpriority=\"high\"", () => {
    expect(hints(slow())).toEqual(["lcp-priority"]);
    expect(hints(slow({ fetchpriority: "high" }))).toEqual([]);
    expect(hints(lcpAt(2400))).toEqual([]);
  });
  it("a CSS background only when LCP isn't good", () => {
    const bg = (t) => reply({ lcps: [{ t, size: 1, url: "https://n1.example.be/bg.png", bytes: 0, el: 0 }], els: [{ tag: "div", desc: "div.hero", text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" }] });
    expect(hints(bg(4200))).toEqual(["lcp-background"]);
    expect(hints(bg(2000))).toEqual([]);
  });
  it("lcp-heavy: over maxKB × 1,024 bytes, as Settings and the image findings count a KB; a CSS background too", () => {
    const at = (bytes, el = img()) => reply({ lcps: [{ t: 1000, size: 1, url: "https://n1.example.be/hero.jpg", bytes, el: 0 }], els: [el] });
    expect(hints(at(100 * 1024), 100)).toEqual([]);
    expect(hints(at(100 * 1024 + 1), 100)).toEqual(["lcp-heavy"]);
    // 101,000 bytes is over 100 × 1,000 but not over 100 × 1,024.
    expect(hints(at(101000), 100)).toEqual([]);
    const bg = { tag: "div", desc: "div.hero", text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" };
    expect(vitalsHints(summariseVitals(at(912000, bg)), { maxKB: 200 })).toEqual([{ id: "lcp-heavy", text: "It's 890.6 KB, over your 200 KB limit (Settings)." }]);
  });
  it("a text gets no image hints, and an image inside a component only the size", () => {
    expect(hints(reply({ lcps: [{ t: 5000, size: 1, url: "", bytes: 0, el: 0 }], els: [{ tag: "p", desc: "p", text: "Hi", imgDomIndex: -1, lazy: true, fetchpriority: "" }] }))).toEqual([]);
    expect(hints(reply({ lcps: [{ t: 5000, size: 1, url: "https://n1.example.be/x.jpg", bytes: 500000, el: -1 }] }))).toEqual(["lcp-heavy"]);
  });
});

describe("what the largest element is called", () => {
  const label = (url, el) => summariseVitals(reply({ lcps: [{ t: 900, size: 1, url, bytes: 0, el: el ? 0 : -1 }], els: el ? [el] : [] })).lcp.element;
  const tagged = (tag, desc = tag) => ({ tag, desc, text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" });
  it("a video by its file, an SVG <image> as an image, a CSS background by the element that paints it", () => {
    expect(label("https://n1.example.be/media/clip.mp4", tagged("video", "video#intro"))).toMatchObject({ kind: "video", label: "video clip.mp4" });
    expect(label("https://n1.example.be/img/map.png", tagged("image"))).toMatchObject({ kind: "image", label: "image map.png" });
    expect(label("https://n1.example.be/img/bg.png", tagged("section", "section.hero"))).toMatchObject({ kind: "background", label: "background image of section.hero" });
  });
  it("an image in the page itself (a data: address) is an inline image, never its base64", () => {
    expect(label(`data:image/png;base64,${"A".repeat(400)}`, tagged("img"))).toMatchObject({ kind: "image", label: "inline image" });
  });
  it("a file name is cut at 80 characters", () => {
    const long = `${"a".repeat(300)}.jpg`;
    const { label: l } = label(`https://n1.example.be/img/${long}`, tagged("img"));
    expect([...l.slice("image ".length)]).toHaveLength(80);
    expect(l.endsWith("…")).toBe(true);
  });
  it("an element past Needle's limit of 60 (-2) is named by its address, without claiming it is inside a component", () => {
    const e = summariseVitals(reply({ lcps: [{ t: 900, size: 1, url: "https://n1.example.be/img/hero.jpg", bytes: 0, el: -2 }] })).lcp.element;
    expect(e).toMatchObject({ kind: "image", label: "image hero.jpg", inside: false, index: -1 });
  });
});

describe("the sentence after Measure again", () => {
  it("says LCP and CLS with their words, and nothing about INP", async () => {
    expect(vitalsAnnouncement(summariseVitals(await vitalsOf("n1-lcp-image")))).toBe("Core Web Vitals from this visit: LCP 0.31 s, good; CLS 0.00, good.");
    expect(vitalsAnnouncement(summariseVitals(await vitalsOf("n1-background-tab")))).toBe("Core Web Vitals from this visit: LCP not measured; CLS 0.00, good.");
  });
});
