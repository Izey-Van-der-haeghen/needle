// @vitest-environment jsdom
// Step 18 of 1.1.0: the preview's filter=quick state, which the full check draws in light and dark
// (dev/check/fullcheck.mjs: theme, access=1, panel=1, delay=0 and tab=onpage). axe, IBM, contrast, forced
// colours, the Tab walk and spelling only read what a state draws, so it must draw all of X2's filter view:
// Quick wins pressed with its hint, "Hidden by this filter" with its tags and "Show all findings", "Show
// all" on with the list's skip button, each finding's owner and size line in an open "Why and how", and
// the Links card open (PLAN step 18: "the preview with a filter pressed, "Show all" on and the Links card
// open"). The demo page alone has 5 quick wins and nothing high, so the state's page has more findings.
// This runs the real stub and the real popup, as serve.js serves them.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const STUB = read("dev/preview/chrome-stub.js");
const FX = JSON.parse(read("dev/preview/fixtures/riverside.json"));
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const QUERY = "theme=light&access=1&panel=1&delay=0&tab=onpage&filter=quick";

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
const folds = () => [...document.querySelectorAll("#finding-items details.sub")];

it("filter=quick draws the whole filter view once: Quick wins, what it hides, Show all with its skip button, each owner line, the Links card", async () => {
  await loadPreview(QUERY);
  await vi.waitFor(() => expect($("filter-findings-quick")?.getAttribute("aria-pressed")).toBe("true"), { timeout: 3000 });
  await vi.waitFor(() => expect($("links-card")?.open).toBe(true), { timeout: 3000 });

  const n = Number($("filter-findings-quick").textContent.match(/^Quick wins (\d+)$/)[1]);
  expect(n).toBeGreaterThanOrEqual(10);
  expect($("findings-filter-hint").textContent).toMatch(/^Findings that usually take a quick edit/);
  // What the filter hides, as tags with word and symbol, and the button that brings it back.
  const note = $("findings-filter-note");
  expect(note.textContent).toMatch(/^Hidden by this filter: .*high\. Show all findings$/);
  expect(note.querySelector(".tag .tag-sym")).not.toBeNull();
  expect($("findings-unfilter")).not.toBeNull();
  // "Show all" pressed: the whole filtered list, with its skip button.
  expect($("findings-more").textContent).toBe("Show the top 8");
  expect($("finding-items").children).toHaveLength(n);
  expect($("skip-finding-items").textContent).toBe(`Skip past the ${n} findings`);
  // Every "Why and how" open, each starting with who usually fixes it and its size.
  expect(folds()).toHaveLength(n);
  expect(folds().every((d) => d.open)).toBe(true);
  expect(folds().map((d) => d.querySelector("summary + p.muted")?.textContent)).toEqual(Array(n).fill(expect.stringMatching(/^Usually .* · Quick edit$/)));
  expect($("toggle-issues").textContent).toBe("Show all on page");

  // The reader closes one, and the card is drawn again: the stub presses nothing a second time.
  folds()[0].open = false;
  const card = $("findings-card");
  await chrome.storage.sync.set({ imgMaxKB: 301 });
  await vi.waitFor(() => expect($("findings-card")).not.toBe(card));
  expect($("filter-findings-quick").getAttribute("aria-pressed")).toBe("true");
  expect($("findings-more").textContent).toBe("Show the top 8");
  expect(folds()[0].open).toBe(false);
  expect(folds().slice(1).every((d) => d.open)).toBe(true);
});

it("without filter=, the stub's page is the demo page as it is, so the screenshots don't change", async () => {
  const mine = globalThis.chrome;
  try {
    const plain = runStub("delay=0");
    expect(await plain.tabs.sendMessage(1, { type: "ANALYZE_ONPAGE" })).toEqual(FX.onpage);
  } finally {
    history.replaceState(null, "", `/popup.html?${QUERY}`);
    globalThis.chrome = window.chrome = mine;
  }
});
