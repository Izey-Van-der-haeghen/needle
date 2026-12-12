// @vitest-environment jsdom
// Step 20 of 1.1.0: the preview's a11y=1 state, which the full check draws in light and dark
// (dev/check/fullcheck.mjs: theme, access=1, panel=1, delay=0 and tab=onpage). axe, IBM, contrast, forced
// colours, the Tab walk and spelling only read what a state draws, so it must draw the whole card: open,
// every row with a problem, every list open with its crosshairs, a list long enough for its skip button,
// every kind of note and the tool links. The demo page itself keeps zero counts (C14), so only this state's
// page changes. This runs the real stub and the real popup, as serve.js serves them.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collectFindings } from "../lib/findings.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const STUB = read("dev/preview/chrome-stub.js");
const FX = JSON.parse(read("dev/preview/fixtures/riverside.json"));
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const QUERY = "theme=light&access=1&panel=1&delay=0&tab=onpage&a11y=1";

/** Run the stub as serve.js serves it, at popup.html?query; its synchronous requests read the repo's files. */
function runStub(query) {
  history.replaceState(null, "", `/popup.html?${query}`);
  window.XMLHttpRequest = class {
    open(_method, url) { this.url = url; }
    send() {
      const file = FILES[this.url];
      this.status = file ? 200 : 404;
      this.responseText = file ? read(file) : "";
    }
  };
  delete window.chrome;
  (0, eval)(STUB);
  globalThis.chrome = window.chrome;
  return window.chrome;
}

/** popup.html with the stub first in <head>, then theme-boot.js and popup.js, as the full check's page has them. */
async function loadPreview(query) {
  const inner = read("popup.html").replace(/^[\s\S]*?<html[^>]*>/i, "").replace(/<\/html>[\s\S]*$/i, "").replace(/<script[\s\S]*?<\/script>/gi, "");
  document.documentElement.innerHTML = inner;
  globalThis.matchMedia = window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  window.scrollTo = window.scrollBy = () => {};
  HTMLCanvasElement.prototype.getContext = () => ({ font: "", measureText: (t) => ({ width: String(t).length * 8 }) });
  runStub(query);
  (0, eval)(read("theme-boot.js"));
  await import(pathToFileURL(path.join(ROOT, "popup.js")).href);
}

const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };

it("a11y=1 draws the whole card: open, every row with a problem, every list open, a skip button, the notes and the tool links", async () => {
  await loadPreview(QUERY);
  await vi.waitFor(() => expect($("a11y-card")?.open).toBe(true), { timeout: 3000 });
  const card = $("a11y-card");
  await vi.waitFor(() => expect([...card.querySelectorAll("details.sub")].every((d) => d.open)).toBe(true), { timeout: 3000 });
  expect(words(card.querySelector("summary .tag"))).toMatch(/^\d+ problems$/);
  const warn = [...card.querySelectorAll(".row")].filter((r) => r.querySelector(".v .tag.warn")).map((r) => r.querySelector(".k").textContent);
  expect(warn).toEqual(["Form fields without a label", "Links without text", "Buttons without a name", "Images without an alt attribute",
    "Alt texts that don't describe the image", "Positive tabindex", "ARIA references to missing IDs"]);
  // Each row with a list (all but the images without alt and the language) has its fold, open, with crosshairs.
  expect(card.querySelectorAll("details.sub")).toHaveLength(6);
  // 20 of the 24 fields, 1 link (the photo's link is counted under images), 2 buttons, 1 tabindex, 1 reference, 2 alt texts.
  expect(card.querySelectorAll("details.sub button.locate")).toHaveLength(27);
  expect(card.querySelector("button.skip-list")).not.toBeNull();
  expect(card.textContent).toContain("…and 4 more.");
  const text = words(card);
  expect(text).toContain("The same alt text on 3 different images");
  expect(text).toContain('starts with "image of" or "photo of"');
  expect(text).toContain("wasn't checked: it contains custom elements");
  expect(text).toContain("Very large page");
  expect(text).toContain("counted once, under Images without an alt attribute");
  expect(card.querySelectorAll('a[target="_blank"]')).toHaveLength(3);
  // The state's page gives all six findings.
  const onpage = await chrome.tabs.sendMessage(1, { type: "ANALYZE_ONPAGE" });
  const ids = collectFindings({ onpage, tech: null }).map((f) => f.id);
  expect(ids).toEqual(expect.arrayContaining(["a11y-field-label", "a11y-link-name", "a11y-button-name", "a11y-tabindex", "a11y-aria-ref", "img-alt-quality"]));
});

it("without a11y=, the stub's page is the demo page as it is, with zero accessibility counts, so Fix this first doesn't change", async () => {
  const mine = globalThis.chrome;
  try {
    const plain = runStub("delay=0");
    const onpage = await plain.tabs.sendMessage(1, { type: "ANALYZE_ONPAGE" });
    expect(onpage).toEqual(FX.onpage);
    expect(Object.values(onpage.a11y.counts).every((n) => n === 0)).toBe(true);
  } finally {
    history.replaceState(null, "", `/popup.html?${QUERY}`);
    globalThis.chrome = window.chrome = mine;
  }
});
