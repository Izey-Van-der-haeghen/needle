// Step 19 of 1.1.0 (N1, speed-a11y.md 1.3 and 1.5, its review C1, C2 and C4, probes/RESULTS.md "N1 spike"):
// content.js answers GET_VITALS with what Chrome recorded for the page since it started loading: the largest
// element's candidates, the layout shifts and the page's visibility, read in the isolated world. Every case
// runs on a page measured in Chrome 158 (tests/fixtures/vitals/), whose entries the harness serves as Chrome
// did: takeRecords() right after observe({buffered: true}) holds them all, getEntriesByType holds none of
// the largest-contentful-paint and layout-shift entries, and no callback comes. content.js only reads;
// lib/vitals.js decides (tests/vitals-1.1.0.test.js).
import { describe, it, expect, vi, afterEach } from "vitest";
import { loadContentScript, html } from "./helpers/content-harness.js";
import { MEASURED, ORIGIN, measured, loadMeasured, vitalsOf, perfOf } from "./helpers/vitals-fixtures.js";
import { summariseVitals } from "../lib/vitals.js";

const opened = [];
async function open(name, options) {
  const r = await loadMeasured(name, options);
  opened.push(r.page);
  return r;
}
afterEach(() => { opened.splice(0).forEach((p) => p.window.close()); vi.restoreAllMocks(); });

const el = (reply, i) => reply.els[i];
const last = (a) => a[a.length - 1];
const PAYLOAD = `"'><img src=x onerror=1 data-needle-xss>`;

describe("GET_VITALS reads what Chrome recorded on each measured page", () => {
  it("has the eight measured cases", () => {
    expect(MEASURED).toEqual(["n1-background-tab", "n1-lcp-background", "n1-lcp-image", "n1-lcp-text", "n1-prerender", "n1-shadow", "n1-shift-text-body", "n1-shift-text-inline"]);
  });

  it("an image: every candidate in order, the last one the hero, described by tag, id and its first two classes", async () => {
    const r = await vitalsOf("n1-lcp-image");
    expect(r).toMatchObject({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
      navPath: "/n1/lcp-image.html", path: "/n1/lcp-image.html", vis: [{ name: "visible", t: 0 }], shifts: [], shiftCount: 0 });
    expect(r.lcps.map((c) => [c.t, c.size, c.url])).toEqual([[32, 6400, `${ORIGIN}/n1/thumb.png`], [312, 320000, `${ORIGIN}/n1/hero-1600.png`]]);
    expect(el(r, last(r.lcps).el)).toEqual({ tag: "img", desc: "img#hero.hero.hero-main", text: "", imgDomIndex: 0, lazy: false, fetchpriority: "high" });
    expect(el(r, r.lcps[0].el)).toMatchObject({ desc: "img.thumb", imgDomIndex: 1, fetchpriority: "" });
  });

  it("an image's imgDomIndex is the domIndex ANALYZE_ONPAGE gives that <img>", async () => {
    const { page } = await open("n1-lcp-image");
    const r = await page.send({ type: "GET_VITALS" });
    const onpage = await page.send({ type: "ANALYZE_ONPAGE" });
    for (const c of r.lcps) {
      expect(onpage.images.find((i) => i.src === c.url)?.domIndex, c.url).toBe(el(r, c.el).imgDomIndex);
    }
  });

  it("a text: the element with its words, cut at 80 code points", async () => {
    const r = await vitalsOf("n1-lcp-text");
    const words = measured("n1-lcp-text").reply.lcp[0].element.textContent;
    expect(last(r.lcps)).toMatchObject({ t: 32, url: "" });
    expect(el(r, last(r.lcps).el)).toEqual({ tag: "p", desc: "p#lead.lead.intro", text: `${[...words].slice(0, 79).join("")}…`, imgDomIndex: -1, lazy: false, fetchpriority: "" });
  });

  it("a CSS background: the element that paints it, with the file as the address", async () => {
    const r = await vitalsOf("n1-lcp-background");
    expect(last(r.lcps)).toMatchObject({ t: 312, url: `${ORIGIN}/n1/bg.png` });
    expect(el(r, last(r.lcps).el)).toMatchObject({ tag: "div", desc: "div#banner.hero-bg.banner", imgDomIndex: -1 });
  });

  it("a shift whose source is a Text node is listed under the element that holds it (review C4)", async () => {
    const r = await vitalsOf("n1-shift-text-inline");
    expect(r.shifts).toHaveLength(1);
    expect(r.shifts[0]).toMatchObject({ t: 408.3999999985099, value: 0.004051104488078542, recent: false });
    expect(r.shifts[0].src.map((i) => el(r, i).desc)).toEqual(["div#wrap.wrap.card"]);
  });

  it("a shift whose source is an element is listed under it", async () => {
    const r = await vitalsOf("n1-shift-text-body");
    expect(r.shifts[0].src.map((i) => el(r, i).desc)).toEqual(["p#para.para"]);
  });

  it("inside a shadow root Chrome gives no element: the candidates keep their address and point at nothing", async () => {
    const r = await vitalsOf("n1-shadow");
    expect(r.lcps.map((c) => [c.url, c.el])).toEqual([["", -1], [`${ORIGIN}/n1/hero-1600.png?shadow`, -1]]);
    expect(r.shifts[0].src).toEqual([-1, -1]);
    expect(r.els).toEqual([]);
  });

  it("a prerendered page: its activation time and its visibility, hidden from 0 until it was shown (review C2)", async () => {
    const r = await vitalsOf("n1-prerender");
    expect(r.activationStart).toBe(3228.9000000003725);
    expect(r.vis).toEqual([{ name: "hidden", t: 0 }, { name: "visible", t: 3233.4000000003725 }]);
    expect(r.lcps.map((c) => c.t)).toEqual([3260]);
    expect(r.shifts.map((s) => s.t)).toEqual([3537.5]);
  });

  it("a background tab: hidden from 0, with no candidate and no shift", async () => {
    const r = await vitalsOf("n1-background-tab");
    expect(r).toMatchObject({ vis: [{ name: "hidden", t: 0 }], lcps: [], shifts: [], shiftCount: 0, navPath: "/n1/lcp-image.html" });
  });

  it("answers in plain JSON with no interaction data: no INP in 1.1.0 (review C1)", async () => {
    for (const name of MEASURED) {
      const r = await vitalsOf(name);
      const json = JSON.stringify(r);
      for (const key of ["firstInput", "events", "interactionCount", "inp", "interactionId"]) expect(json, `${name} ${key}`).not.toContain(`"${key}"`);
      expect(Object.keys(r).sort(), name).toEqual(["activationStart", "els", "lcps", "navPath", "navType", "path", "readyState", "shiftCount", "shifts", "supported", "v", "vis"]);
    }
  });
});

describe("one read, as Chrome was measured to answer it", () => {
  it("answers in the same turn: takeRecords() already holds every buffered entry, so nothing waits for a callback", async () => {
    const { page } = await open("n1-lcp-image");
    let got;
    page.send({ type: "GET_VITALS" }).then((r) => { got = r; });
    await Promise.resolve();
    await Promise.resolve();
    expect(got?.lcps).toHaveLength(2);
  });

  it("reads each time it is asked, never from an earlier answer", async () => {
    const { page } = await open("n1-lcp-image");
    const first = await page.send({ type: "GET_VITALS" });
    page.document.getElementById("hero").remove();
    const again = await page.send({ type: "GET_VITALS" });
    expect(el(first, last(first.lcps).el).desc).toBe("img#hero.hero.hero-main");
    // The hero is gone from the page now: Chrome's entry still has its address, but no element to point at.
    expect(last(again.lcps)).toMatchObject({ url: `${ORIGIN}/n1/hero-1600.png`, el: -1 });
    expect(again.els.map((e) => e.desc)).toEqual(["img.thumb"]);
  });

  it("without PerformanceObserver (plain jsdom) it says the measurements aren't there, and throws nothing", async () => {
    const page = await loadContentScript(html("<h1>Plain</h1>"));
    opened.push(page);
    expect(await page.send({ type: "GET_VITALS" })).toEqual({ v: 1, supported: { lcp: false, cls: false } });
  });

  it("an <img> without a loading attribute (Chrome says \"auto\") isn't lazy; loading=\"lazy\" and a lazy-load script's data-src are", async () => {
    const m = measured("n1-lcp-image");
    for (const [attr, lazy] of [["", false], [' loading="lazy"', true], [' data-src="/n1/hero-1600.png"', true], [' loading="eager"', false]]) {
      const page = await loadContentScript(m.html.replace('<img id="hero"', `<img id="hero"${attr}`), { url: m.url, perf: perfOf(m) });
      opened.push(page);
      const r = await page.send({ type: "GET_VITALS" });
      expect(el(r, last(r.lcps).el).lazy, attr || "no attribute").toBe(lazy);
    }
  });

  it("a text's words leave out what is inside <script> and <style>", async () => {
    const m = measured("n1-lcp-text");
    const recorded = perfOf(m);
    const page = await loadContentScript(m.html, { url: m.url, perf: { supported: recorded.supported, now: recorded.now, entries: (doc) => {
      const e = recorded.entries(doc);
      // The recorded node is found first, by what the page held when Chrome measured it; then the page changes it.
      const p = e["largest-contentful-paint"][0].element;
      p.innerHTML = "Fresh <script>window.inlineRan = 1;</script><style>.lead { color: red }</style>quotes";
      return e;
    } } });
    opened.push(page);
    const r = await page.send({ type: "GET_VITALS" });
    expect(el(r, last(r.lcps).el).text).toBe("Fresh quotes");
  });

  it("the first page's path comes from the page that loaded, the current one from the address bar: an app that moved on is told apart", async () => {
    const { page } = await open("n1-lcp-image");
    page.window.history.pushState(null, "", "/second/");
    const r = await page.send({ type: "GET_VITALS" });
    expect(r).toMatchObject({ navPath: "/n1/lcp-image.html", path: "/second/" });
    expect(summariseVitals(r).notes.map((n) => n.id)).toEqual(["softNav"]);
    page.window.history.pushState(null, "", `/${"a".repeat(2000)}`);
    expect([...(await page.send({ type: "GET_VITALS" })).path]).toHaveLength(300);
  });

  it("the first page's path is cut at 300 code points too", async () => {
    const m = measured("n1-lcp-image");
    const page = await loadContentScript(m.html, { url: m.url, perf: { supported: perfOf(m).supported, now: perfOf(m).now, entries: (doc) => {
      const e = perfOf(m).entries(doc);
      return { ...e, navigation: [{ ...e.navigation[0], name: `${ORIGIN}/${"b".repeat(2000)}` }] };
    } } });
    opened.push(page);
    expect([...(await page.send({ type: "GET_VITALS" })).navPath]).toHaveLength(300);
  });

  it("says whether the page was still loading, as it is at the time of the read", async () => {
    const { page } = await open("n1-lcp-image");
    Object.defineProperty(page.document, "readyState", { configurable: true, get: () => "interactive" });
    expect((await page.send({ type: "GET_VITALS" })).readyState).toBe("interactive");
  });

  it("gives the size of the largest element's file from the page's resource timings, 0 when unknown", async () => {
    const { page } = await open("n1-lcp-image", { resourceEntries: [{ name: `${ORIGIN}/n1/hero-1600.png`, initiatorType: "img", encodedBodySize: 912000 }] });
    const r = await page.send({ type: "GET_VITALS" });
    expect(r.lcps.map((c) => c.bytes)).toEqual([0, 912000]);
  });
});

describe("HIGHLIGHT kind vital points at the elements of the last reading", () => {
  it("finds the largest element and a moved element, and scrolls to them", async () => {
    const { page } = await open("n1-lcp-image");
    const r = await page.send({ type: "GET_VITALS" });
    const spy = vi.spyOn(page.window.Element.prototype, "scrollIntoView");
    const target = { kind: "vital", index: last(r.lcps).el, desc: el(r, last(r.lcps).el).desc };
    expect(await page.send({ type: "HIGHLIGHT", target })).toMatchObject({ ok: true });
    expect(spy.mock.contexts[0]).toBe(page.document.getElementById("hero"));

    const moved = await open("n1-shift-text-inline");
    const m = await moved.page.send({ type: "GET_VITALS" });
    const i = m.shifts[0].src[0];
    const spy2 = vi.spyOn(moved.page.window.Element.prototype, "scrollIntoView");
    expect(await moved.page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: i, desc: el(m, i).desc } })).toMatchObject({ ok: true });
    expect(spy2.mock.contexts[0]).toBe(moved.page.document.getElementById("wrap"));
  });

  it("still finds an element whose classes changed after the reading (a carousel's active slide, a lazy-load script's \"loaded\")", async () => {
    const { page } = await open("n1-lcp-image");
    const r = await page.send({ type: "GET_VITALS" });
    const i = last(r.lcps).el;
    page.document.getElementById("hero").classList.add("is-active", "lazyloaded");
    page.document.getElementById("hero").classList.remove("hero");
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: i, desc: el(r, i).desc } })).toMatchObject({ ok: true });
  });

  it("answers ok:false, without throwing, before any reading, for a source without an element, for another element and for one removed since", async () => {
    const { page } = await open("n1-lcp-image");
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: 0, desc: "img#hero.hero.hero-main" } })).toEqual({ ok: false });
    const r = await page.send({ type: "GET_VITALS" });
    const i = last(r.lcps).el;
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: -1 } })).toEqual({ ok: false });
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: 99, desc: "img" } })).toEqual({ ok: false });
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: i, desc: "img.thumb" } })).toEqual({ ok: false });
    page.document.getElementById("hero").remove();
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: i, desc: el(r, i).desc } })).toEqual({ ok: false });
    // Injected again (a no-op, content.js guards itself): still an answer, never a throw.
    page.reinject();
    expect(await page.send({ type: "HIGHLIGHT", target: { kind: "vital", index: i, desc: el(r, i).desc } })).toEqual({ ok: false });
  });
});

/** The measured image page with its entries repeated n times (startTime moved on), the shapes Chrome recorded. */
function crowded(n) {
  const m = measured("n1-prerender");
  const p = perfOf(m);
  return { m, perf: { supported: p.supported, now: p.now, entries: (doc) => {
    const e = p.entries(doc);
    const shift = e["layout-shift"][0];
    const lcp = e["largest-contentful-paint"][0];
    return { ...e,
      "layout-shift": Array.from({ length: n }, (_, k) => ({ ...shift, startTime: shift.startTime + k })),
      "largest-contentful-paint": Array.from({ length: n }, (_, k) => ({ ...lcp, startTime: lcp.startTime + k })) };
  } } };
}

/**
 * The measured prerender page with `n` more paragraphs (p#m0 …) in it, and entries of the shapes Chrome
 * recorded there (each entry's other fields kept): `make(e, p)` gets the recorded entries and p(i), paragraph i.
 */
async function manyElements(n, make) {
  const m = measured("n1-prerender");
  const p = perfOf(m);
  const html = m.html.replace("</body>", `${Array.from({ length: n }, (_, i) => `<p id="m${i}">Paragraph ${i}</p>`).join("")}</body>`);
  const page = await loadContentScript(html, { url: m.url, perf: { supported: p.supported, now: p.now, entries: (doc) => {
    const e = p.entries(doc);
    return { ...e, ...make(e, (i) => doc.getElementById(`m${i}`)) };
  } } });
  opened.push(page);
  return page;
}
const shiftOf = (e, startTime, value, nodes) => ({ ...e["layout-shift"][0], startTime, value, sources: nodes.map((node) => ({ node })) });

describe("every list and every page text is capped", () => {
  it("2,000 shifts and 2,000 candidates come back as 150 each: the first 150 shifts (as Chrome keeps them) and the last 150 candidates (the largest ones)", async () => {
    const { m, perf } = crowded(2000);
    const page = await loadContentScript(m.html, { url: m.url, perf });
    opened.push(page);
    const r = await page.send({ type: "GET_VITALS" });
    const recorded = measured("n1-prerender").reply;
    expect(r.shifts).toHaveLength(150);
    expect(r.shiftCount).toBe(2000);
    expect([r.shifts[0].t, last(r.shifts).t]).toEqual([recorded.layoutShift[0].startTime, recorded.layoutShift[0].startTime + 149]);
    expect(r.lcps).toHaveLength(150);
    expect([r.lcps[0].t, last(r.lcps).t]).toEqual([recorded.lcp[0].startTime + 1850, recorded.lcp[0].startTime + 1999]);
    expect(Math.max(...r.shifts.map((s) => s.src.length))).toBeLessThanOrEqual(5);
    expect(r.els.length).toBeLessThanOrEqual(60);
  });

  it("more than 60 moved elements: the largest shifts' elements get the 60 places, the rest are -2 (in the page, past the limit), never -1, and a shift keeps 5 sources", async () => {
    // 14 small early shifts move 70 paragraphs, 5 each, 1.5 s apart; then one shift of 0.3 moves 7 others.
    const page = await manyElements(77, (e, p) => ({ "layout-shift": [
      ...Array.from({ length: 14 }, (_, k) => shiftOf(e, 100 + k * 1500, 0.001, [0, 1, 2, 3, 4].map((j) => p(k * 5 + j)))),
      shiftOf(e, 30000, 0.3, [70, 71, 72, 73, 74, 75, 76].map(p))
    ] }));
    const r = await page.send({ type: "GET_VITALS" });
    expect(r.els).toHaveLength(60);
    const late = last(r.shifts);
    expect(late.src).toHaveLength(5);
    expect(late.src.map((i) => el(r, i).desc)).toEqual(["p#m70", "p#m71", "p#m72", "p#m73", "p#m74"]);
    const all = r.shifts.flatMap((s) => s.src);
    expect(all).not.toContain(-1);
    expect(all.filter((i) => i === -2).length).toBeGreaterThan(0);
    // What the card then says: the elements behind the score, and that some others aren't named.
    const cls = summariseVitals(r).cls;
    expect(cls.moved.map((x) => x.desc)).toEqual(["p#m70", "p#m71", "p#m72", "p#m73", "p#m74"]);
    expect(cls).toMatchObject({ unnamed: false, unlisted: false });
  });

  // The places go to the session window behind the score first, by the score's own rule (lib/vitals.js
  // clsWindows), not to the largest single shifts: those can lie outside it.
  const animated = (e, p) => Array.from({ length: 60 }, (_, k) => shiftOf(e, 300 + k * 16, 0.004, [p(0), p(1)]));
  const others = (e, p, { start, every, value, recent = false, count = 14 }) =>
    Array.from({ length: count }, (_, k) => ({ ...shiftOf(e, start + k * every, value, [0, 1, 2, 3, 4].map((j) => p(2 + k * 5 + j))), hadRecentInput: recent }));
  const movedOf = async (page) => {
    const r = await page.send({ type: "GET_VITALS" });
    expect(r.els).toHaveLength(60);
    expect(r.shifts.flatMap((s) => s.src)).toContain(-2);
    const { cls } = summariseVitals(r);
    return { value: cls.text, moved: cls.moved.map((x) => x.desc), unlisted: cls.unlisted };
  };

  it("an animation at load in 60 small shifts (0.24 in one window), then 70 elements in larger single shifts while scrolling: the animation's elements are named", async () => {
    const page = await manyElements(72, (e, p) => ({ "layout-shift": [...animated(e, p), ...others(e, p, { start: 5000, every: 2000, value: 0.02 })] }));
    expect(await movedOf(page)).toEqual({ value: "0.24", moved: ["p#m0", "p#m1"], unlisted: false });
  });

  it("70 elements in larger shifts right after input (they don't count): the animation's elements are still named", async () => {
    const page = await manyElements(72, (e, p) => ({ "layout-shift": [...animated(e, p), ...others(e, p, { start: 5000, every: 2000, value: 0.5, recent: true })] }));
    expect(await movedOf(page)).toEqual({ value: "0.24", moved: ["p#m0", "p#m1"], unlisted: false });
  });

  it("70 elements in shifts exactly 1 s apart: each is its own window, as the score counts them, so the animation's elements are still named", async () => {
    // In windows of five (a gap of 1 s still joining them) these would be 0.35 each and take every place.
    const page = await manyElements(72, (e, p) => ({ "layout-shift": [...animated(e, p), ...others(e, p, { start: 5000, every: 1000, value: 0.07 })] }));
    expect(await movedOf(page)).toEqual({ value: "0.24", moved: ["p#m0", "p#m1"], unlisted: false });
  });

  it("105 elements in 21 shifts 0.25 s apart: a window ends before 5 s, as the score counts them, so the animation's elements are still named", async () => {
    // Counted right, the first window holds 20 of them (0.236) and the last is a window of its own. With
    // the shift at 5 s in it (or with no 5 s limit) it would be 0.248 and take every place.
    const page = await manyElements(107, (e, p) => ({ "layout-shift": [...animated(e, p), ...others(e, p, { start: 5000, every: 250, value: 0.0118, count: 21 })] }));
    expect(await movedOf(page)).toEqual({ value: "0.24", moved: ["p#m0", "p#m1"], unlisted: false });
  });

  // Inside that window the places go by each element's share of it, not by the size of single shifts.
  it("an animation and 65 elements in 13 larger single shifts, all in one window: the animation's elements (0.24 each) are named first, not five with 0.01", async () => {
    // The 13 shifts of 0.01 run from 400 ms, 250 ms apart, so they join the animation's window (0.37).
    const page = await manyElements(67, (e, p) => ({ "layout-shift": [...animated(e, p), ...others(e, p, { start: 400, every: 250, value: 0.01, count: 13 })] }));
    expect(await movedOf(page)).toEqual({ value: "0.37", moved: ["p#m0", "p#m1", "p#m2", "p#m3", "p#m4"], unlisted: true });
  });

  it("two elements with the same share of the window and one place left: the one that moved first gets it, as the card lists ties", async () => {
    // 59 candidates for the largest element take 59 places. In one window m59 moves at 100 ms and 300 ms
    // (0.125 each), m60 once at 200 ms (0.25): 0.25 each.
    const page = await manyElements(61, (e, p) => ({
      "largest-contentful-paint": Array.from({ length: 59 }, (_, k) => ({ ...e["largest-contentful-paint"][0], startTime: 3300 + k, url: "", element: p(k) })),
      "layout-shift": [shiftOf(e, 100, 0.125, [p(59)]), shiftOf(e, 200, 0.25, [p(60)]), shiftOf(e, 300, 0.125, [p(59)])]
    }));
    const r = await page.send({ type: "GET_VITALS" });
    expect(r.els).toHaveLength(60);
    const { cls } = summariseVitals(r);
    expect({ value: cls.text, moved: cls.moved.map((x) => [x.desc, x.value]), unlisted: cls.unlisted }).toEqual({ value: "0.50", moved: [["p#m59", 0.25]], unlisted: true });
  });

  it("an element given twice in one shift (as itself and as its text) counts once there, as the card counts it: one place left goes to the larger share", async () => {
    // m59 moves once (0.25) through its Text node and itself; m60 moves once (0.375). Counted twice, m59 would be 0.5.
    const page = await manyElements(61, (e, p) => ({
      "largest-contentful-paint": Array.from({ length: 59 }, (_, k) => ({ ...e["largest-contentful-paint"][0], startTime: 3300 + k, url: "", element: p(k) })),
      "layout-shift": [shiftOf(e, 100, 0.25, [p(59).firstChild, p(59)]), shiftOf(e, 200, 0.375, [p(60)])]
    }));
    const r = await page.send({ type: "GET_VITALS" });
    expect(r.els).toHaveLength(60);
    const { cls } = summariseVitals(r);
    expect({ value: cls.text, moved: cls.moved.map((x) => [x.desc, x.value]), unlisted: cls.unlisted }).toEqual({ value: "0.63", moved: [["p#m60", 0.375]], unlisted: true });
  });

  it("more than 60 candidates for the largest element: the last ones get the places, so the largest element always has one", async () => {
    const page = await manyElements(70, (e, p) => ({ "layout-shift": [], "largest-contentful-paint":
      Array.from({ length: 70 }, (_, k) => ({ ...e["largest-contentful-paint"][0], startTime: 3300 + k, url: "", element: p(k) })) }));
    const r = await page.send({ type: "GET_VITALS" });
    expect(el(r, last(r.lcps).el).desc).toBe("p#m69");
    expect(r.lcps[0].el).toBe(-2);
    expect(r.lcps.map((c) => c.el)).not.toContain(-1);
  });

  it("an element's tag name is cut at 40 code points (a custom element's name has no limit)", async () => {
    const name = `x-${"a".repeat(5000)}`;
    const m = measured("n1-shift-text-body");
    const page = await loadContentScript(m.html.replace("</body>", `<${name} id="long">Moved</${name}></body>`), { url: m.url, perf: { supported: perfOf(m).supported, now: perfOf(m).now, entries: (doc) => {
      const e = perfOf(m).entries(doc);
      return { ...e, "layout-shift": [{ ...e["layout-shift"][0], sources: [{ node: doc.getElementById("long") }] }] };
    } } });
    opened.push(page);
    const r = await page.send({ type: "GET_VITALS" });
    const moved = el(r, r.shifts[0].src[0]);
    expect([...moved.tag].length).toBeLessThanOrEqual(40);
    expect(moved.tag.startsWith("x-aaaa")).toBe(true);
    expect([...moved.desc].length).toBeLessThanOrEqual(80);
  });

  it("visibility changes come back as at most 50", async () => {
    const m = measured("n1-lcp-image");
    const page = await loadContentScript(m.html, { url: m.url, perf: { supported: perfOf(m).supported, now: perfOf(m).now, entries: (doc) => {
      const e = perfOf(m).entries(doc);
      const one = e["visibility-state"][0];
      return { ...e, "visibility-state": Array.from({ length: 80 }, (_, k) => ({ ...one, name: k % 2 ? "hidden" : "visible", startTime: k * 10 })) };
    } } });
    opened.push(page);
    expect((await page.send({ type: "GET_VITALS" })).vis).toHaveLength(50);
  });

  it("a hostile id, class and text come back as plain strings, cut: desc at 80 code points, the text at 80, the address at 500", async () => {
    const m = measured("n1-lcp-text");
    const long = `${PAYLOAD}${"x".repeat(10_000)}`;
    const recorded = perfOf(m);
    const page = await loadContentScript(m.html, { url: m.url, perf: { supported: recorded.supported, now: recorded.now, entries: (doc) => {
      // The recorded nodes are found first, by what the page held when Chrome measured it; then the page changes them.
      const e = recorded.entries(doc);
      const p = e["largest-contentful-paint"][0].element;
      p.id = long;
      p.className = `${PAYLOAD} ${long}`;
      p.textContent = `${PAYLOAD}${"word ".repeat(200_000)}`;
      return { ...e, "largest-contentful-paint": [{ ...measured("n1-lcp-text").reply.lcp[0], element: p },
        { ...measured("n1-lcp-image").reply.lcp[1], element: null, url: `data:image/png;base64,${"A".repeat(1_000_000)}` }] };
    } } });
    opened.push(page);
    const r = await page.send({ type: "GET_VITALS" });
    const text = el(r, r.lcps[0].el);
    expect([...text.desc].length).toBeLessThanOrEqual(80);
    expect(text.desc.startsWith(`p#${PAYLOAD}`)).toBe(true);
    expect([...text.text].length).toBeLessThanOrEqual(80);
    expect(text.text.startsWith(PAYLOAD)).toBe(true);
    expect([...r.lcps[1].url].length).toBeLessThanOrEqual(500);
    expect(r.lcps[1].url.startsWith("data:image/png;base64,AAAA")).toBe(true);
  });

  it("a moved form field is described by tag, id, type and name; what was typed in it is never in the answer", async () => {
    const m = measured("n1-shift-text-body");
    const page = await loadContentScript(m.html.replace('<p id="para"', '<input id="email" type="email" name="email"><p id="para"'), { url: m.url, perf: { supported: perfOf(m).supported, now: perfOf(m).now, entries: (doc) => {
      const e = perfOf(m).entries(doc);
      const field = doc.getElementById("email");
      return { ...e, "layout-shift": [{ ...e["layout-shift"][0], sources: [{ node: field }] }] };
    } } });
    opened.push(page);
    const field = page.document.getElementById("email");
    field.focus();
    field.value = "typed-secret@example.org";
    const r = await page.send({ type: "GET_VITALS" });
    expect(el(r, r.shifts[0].src[0]).desc).toBe("input#email[type=email][name=email]");
    expect(JSON.stringify(r)).not.toContain("typed-secret");
  });
});
