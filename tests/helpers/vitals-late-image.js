// The page of the 1.1.0 browser round, part 3, F1 (its c9b rows, Chrome 158): a heading, a 1000×500 hero image
// served 400 ms late, and a paragraph. Chrome recorded the paragraph as the largest element at 20–30 ms; the load
// event ended at 409–415 ms, once the image had arrived; the image's entry, at 420–424 ms, came only after the
// frame that painted it. A reading taken at the load event had only the paragraph. Modelled on those rows for the
// content harness, not recorded: lateImagePage() gives the perf option with the page's clock just after its load,
// and addImage() adds the image's entry, as Chrome does once that frame is on screen.
import { html } from "./content-harness.js";

export const LATE = { textMs: 20, loadEnd: 412, imageMs: 424, readAt: 415 };
const SUPPORTED = ["element", "event", "first-input", "largest-contentful-paint", "layout-shift", "long-animation-frame", "longtask", "mark", "measure", "navigation", "paint", "resource", "visibility-state"];

/** The page's HTML, as the browser round served it. */
export const LATE_HTML = html(`<h1 id="title">Delay 400</h1><img id="hero" class="hero main" src="/hero.png?d=400" width="1000" height="500" alt="Noise" fetchpriority="high">
  <p id="moved" class="under">This page exists to test Needle in a real browser. It has enough words to be read as a page.</p>`, "<title>Delay 400</title>");

/**
 * @param {string} url - the page's address
 * @param {{now?: number, loadEnd?: number, activationStart?: number}} [at] - the page's clock when it is made, when its
 *   load event ended, and when a prerendered page was shown (0: not prerendered)
 * @returns {{perf: Object, addImage: () => void}}
 */
export function lateImagePage(url, { now = LATE.readAt, loadEnd = LATE.loadEnd, activationStart = 0 } = {}) {
  let imageIn = false;
  const built = new WeakMap();
  const entries = (document) => {
    if (!built.has(document)) {
      const lcp = (startTime, size, src, element) => ({ entryType: "largest-contentful-paint", name: "", startTime, renderTime: startTime, loadTime: src ? startTime - 8 : 0, size, id: element.id, url: src, element });
      const text = lcp(LATE.textMs, 9216, "", document.getElementById("moved"));
      const image = lcp(LATE.imageMs, 500000, new URL("/hero.png?d=400", url).href, document.getElementById("hero"));
      built.set(document, { text, image });
    }
    const { text, image } = built.get(document);
    return {
      "largest-contentful-paint": imageIn ? [text, image] : [text],
      "layout-shift": [],
      navigation: [{ entryType: "navigation", name: url, startTime: 0, type: "navigate", activationStart, loadEventEnd: loadEnd }],
      "visibility-state": [{ entryType: "visibility-state", name: "visible", startTime: 0 }]
    };
  };
  return { perf: { supported: SUPPORTED, now, entries }, addImage: () => { imageIn = true; } };
}
