// @vitest-environment jsdom
// Step 19 of 1.1.0 (N1): the preview stub answers GET_VITALS, so the preview and the full check never show
// the card's error (speed-a11y.md 1.4, Dev). The plain demo gets a good reading of the demo page; vitals=1
// draws the card's fuller view, read by the real lib/vitals.js and lib/views/vitals.js: a slow, lazy, heavy
// hero with all three of its hints, the elements that moved, and the note for Chrome's 150 kept shifts.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summariseVitals, vitalsHints } from "../lib/vitals.js";
import { vitalsHtml } from "../lib/views/vitals.js";
import { DEFAULT_IMAGE_RULES } from "../lib/image-rules.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const FX = JSON.parse(readFileSync(path.join(ROOT, FILES["/__preview/fixtures/riverside.json"]), "utf8"));

/**
 * Run the stub as serve.js serves it, at popup.html?query, and ask it what content.js would answer.
 * @param {string} query
 * @param {string} [fixture] - the demo page's fixture as text, when not the one on disk
 */
async function vitalsIn(query, fixture) {
  history.replaceState(null, "", `/popup.html?${query}`);
  window.XMLHttpRequest = class {
    open(_method, url) { this.url = url; }
    send() {
      const file = FILES[this.url];
      this.status = file ? 200 : 404;
      this.responseText = !file ? "" : fixture && file === FILES["/__preview/fixtures/riverside.json"] ? fixture : readFileSync(path.join(ROOT, file), "utf8");
    }
  };
  delete window.chrome;
  (0, eval)(STUB);
  return window.chrome.tabs.sendMessage(1, { type: "GET_VITALS" });
}
const hero = FX.onpage.images.find((i) => i.src.endsWith("/workshop-hero.jpg"));
const RAW = readFileSync(path.join(ROOT, FILES["/__preview/fixtures/riverside.json"]), "utf8");
/** The fixture as the full check serves it: every image address points at one local icon (dev/check/fullcheck.mjs). */
const LOCAL_ICON = "/icons/icon128.png";
const withLocalImages = (json) => json.replace(/https?:\/\/[^"\s,]+?\.(?:jpe?g|png|webp|gif|avif|svg)\b/gi, LOCAL_ICON);

describe("the preview stub's GET_VITALS", () => {
  it("the plain demo: a good reading, the demo page's hero the largest element, nothing moved", async () => {
    const s = summariseVitals(await vitalsIn("delay=0"));
    expect(s.state).toBe("ok");
    expect(s.lcp.status).toEqual(["good", "good"]);
    expect(s.lcp.element).toMatchObject({ kind: "image", label: "image workshop-hero.jpg", url: hero.src });
    expect(s.cls).toMatchObject({ status: ["good", "good"], nothing: true });
    expect(s.notes).toEqual([]);
  });

  it("vitals=1: LCP needs work with the lazy, heavy and priority hints, three moved elements and the 150-shift note", async () => {
    const reply = await vitalsIn("vitals=1&delay=0");
    const s = summariseVitals(reply);
    expect(s.lcp.status).toEqual(["needs work", "warn"]);
    expect(s.lcp.element.label).toBe("image workshop-hero.jpg");
    // The hero as the demo page has it: loading="lazy", its file's size from the fixture, its place among the images.
    expect(reply.els[s.lcp.element.index]).toMatchObject({ imgDomIndex: hero.domIndex, lazy: hero.lazy });
    expect(reply.lcps.at(-1).bytes).toBe(hero.bytes);
    expect(vitalsHints(s, { maxKB: DEFAULT_IMAGE_RULES.maxKB }).map((h) => h.id)).toEqual(["lcp-lazy", "lcp-heavy", "lcp-priority"]);
    expect(s.cls.status).toEqual(["needs work", "warn"]);
    expect(s.cls.moved).toHaveLength(3);
    expect(s.notes.map((n) => n.id)).toEqual(["shiftsCapped"]);
    const box = document.createElement("div");
    box.innerHTML = vitalsHtml(s, { maxKB: DEFAULT_IMAGE_RULES.maxKB });
    expect(box.querySelectorAll("button.locate")).toHaveLength(4);
  });

  it("as the full check serves the fixture, with every image at one local address: still a reading, in the plain demo and in vitals=1", async () => {
    const local = withLocalImages(RAW);
    expect(JSON.parse(local).onpage.images.map((i) => i.src)).toEqual(FX.onpage.images.map(() => LOCAL_ICON));
    const plain = summariseVitals(await vitalsIn("delay=0", local));
    expect(plain.state).toBe("ok");
    expect(plain.lcp.element).toMatchObject({ kind: "image", url: LOCAL_ICON });
    const slow = await vitalsIn("vitals=1&delay=0", local);
    const s = summariseVitals(slow);
    expect(s.lcp.status).toEqual(["needs work", "warn"]);
    expect(slow.els[s.lcp.element.index]).toMatchObject({ imgDomIndex: hero.domIndex, lazy: true });
    expect(vitalsHints(s, { maxKB: DEFAULT_IMAGE_RULES.maxKB }).map((h) => h.id)).toEqual(["lcp-lazy", "lcp-heavy", "lcp-priority"]);
  });

  it("a page without images: the heading is the largest element", async () => {
    const fx = JSON.parse(RAW);
    fx.onpage.images = [];
    const s = summariseVitals(await vitalsIn("vitals=1&delay=0", JSON.stringify(fx)));
    expect(s.state).toBe("ok");
    expect(s.lcp.element).toMatchObject({ kind: "text", label: `text "${FX.onpage.headings.find((h) => h.level === 1).text}"` });
  });

  it("a fixture with its own reading (dev/check/fixtures/worst.json's worst case) is answered as it is", async () => {
    const fx = JSON.parse(RAW);
    fx.vitals = { v: 1, supported: { lcp: true, cls: true }, readyState: "interactive", navType: "navigate", activationStart: 0, navPath: "/first/", path: "/now/",
      vis: [{ name: "visible", t: 0 }], lcps: [], shifts: [], shiftCount: 0, els: [] };
    expect(await vitalsIn("delay=0", JSON.stringify(fx))).toEqual(fx.vitals);
    expect(await vitalsIn("vitals=1&delay=0", JSON.stringify(fx))).toEqual(fx.vitals);
  });
});
