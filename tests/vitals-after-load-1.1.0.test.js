// The 1.1.0 browser round, part 3, F1: the side panel's automatic Core Web Vitals reading can come right at the load
// event, before Chrome reports the largest image. Chrome sends a largest-contentful-paint entry only once the frame
// that painted it is on screen: the image painted 8–12 ms after the load event, so a reading at the load event had
// only the paragraph, and the card said "LCP 0.02 s, good" with the paragraph as the largest element. Now a reading
// asked for within a second of the load waits until that second is over; a page that loaded before then is read at
// once. The page and its timing are the browser round's (tests/helpers/vitals-late-image.js).
import { describe, it, expect, afterEach } from "vitest";
import { loadContentScript } from "./helpers/content-harness.js";
import { LATE, LATE_HTML, lateImagePage } from "./helpers/vitals-late-image.js";
import { summariseVitals } from "../lib/vitals.js";
import { vitalsHtml } from "../lib/views/vitals.js";

const URL_ = "https://www.example.be/p?d=400&i=0";
const opened = [];
async function open(at) {
  const late = lateImagePage(URL_, at);
  const page = await loadContentScript(LATE_HTML, { url: URL_, perf: late.perf });
  opened.push(page);
  return { page, ...late };
}
afterEach(() => { opened.splice(0).forEach((p) => p.window.close()); });
/** The card's text for a GET_VITALS answer, as the popup draws it (in the page's jsdom: this file runs in Node). */
const card = (reply, { document }) => {
  const box = document.createElement("div");
  box.innerHTML = vitalsHtml(summariseVitals(reply));
  return box.textContent.replace(/\s+/g, " ");
};

describe("a reading asked for right after the load event", () => {
  it("waits until a second after the load: the card ends with the image Chrome reports after its paint", async () => {
    const { page, addImage } = await open();
    const asked = page.send({ type: "GET_VITALS" });
    // Chrome reports the image 12 ms later, once the frame that painted it is on screen.
    setTimeout(addImage, 12);
    const reply = await asked;
    const summary = summariseVitals(reply);
    expect(summary.lcp).toMatchObject({ ms: LATE.imageMs, text: "0.42 s", element: { kind: "image", label: "image hero.png", desc: "img#hero.hero.main" } });
    expect(card(reply, page)).toContain("Largest element: image hero.png");
    expect(card(reply, page)).toContain("0.42 s");
    expect(card(reply, page)).not.toMatch(/0\.02 s|This page exists/);
    expect(summary.notes).toEqual([]);
  });

  it("answers within the second after the load, not later", async () => {
    const { page } = await open();
    const t0 = performance.now();
    await page.send({ type: "GET_VITALS" });
    const waited = performance.now() - t0;
    // The clock read 415 ms (3 ms after the load) when the page was made: about 997 ms to wait, less the set-up.
    expect(waited).toBeGreaterThan(800);
    expect(waited).toBeLessThan(1300);
  });
});

describe("a prerendered page, shown after it loaded", () => {
  it("shown just now: waits until a second after it was shown, as it paints for its visitor only then", async () => {
    const { page, addImage } = await open({ now: 3233, loadEnd: 320, activationStart: 3229 });
    const t0 = performance.now();
    const asked = page.send({ type: "GET_VITALS" });
    setTimeout(addImage, 12);
    const reply = await asked;
    expect(performance.now() - t0).toBeGreaterThan(800);
    expect(reply.lcps.map((c) => c.t)).toEqual([LATE.textMs, LATE.imageMs]);
  });

  it("shown more than a second ago: answers in the same turn", async () => {
    const { page } = await open({ now: 4800, loadEnd: 320, activationStart: 3229 });
    let got;
    page.send({ type: "GET_VITALS" }).then((r) => { got = r; });
    await Promise.resolve();
    await Promise.resolve();
    expect(got?.activationStart).toBe(3229);
  });
});

describe("a page that loaded earlier, or hasn't loaded", () => {
  it("loaded more than a second ago: answers in the same turn", async () => {
    const { page } = await open({ now: LATE.loadEnd + 1500 });
    let got;
    page.send({ type: "GET_VITALS" }).then((r) => { got = r; });
    await Promise.resolve();
    await Promise.resolve();
    expect(got?.lcps).toHaveLength(1);
  });

  it("no load event yet (loadEventEnd 0): answers in the same turn, as it stands", async () => {
    const { page } = await open({ now: 300, loadEnd: 0 });
    let got;
    page.send({ type: "GET_VITALS" }).then((r) => { got = r; });
    await Promise.resolve();
    await Promise.resolve();
    expect(got?.lcps.map((c) => c.t)).toEqual([LATE.textMs]);
  });
});
