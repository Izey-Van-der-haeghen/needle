// @vitest-environment jsdom
// Step 17 of 1.1.0: the preview's fx=1 state, which the full check draws in light and dark (dev/check/fullcheck.mjs:
// theme, access=1, panel=1, delay=0 and tab=onpage). axe, IBM, contrast, forced colours, the Tab walk and
// spelling only read what a state draws, so it must draw the whole tracker: the line with its ✓ and ! tags, the
// fold open with Fixed, New, Fewer than before and its notes, the new tag and the (was N) in the list, and the
// check-again button with its hint. The demo page was audited two days before, without an H1 and with one image
// more without alt text. This runs the real stub and the real popup, as serve.js serves them.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const STUB = read("dev/preview/chrome-stub.js");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const QUERY = "theme=light&access=1&panel=1&delay=0&tab=onpage&fx=1";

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
const spoken = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };

it("fx=1 draws the whole tracker once: the line, the open fold, the marks in the list and the check-again button", async () => {
  await loadPreview(QUERY);
  await vi.waitFor(() => expect($("fix-tracker")?.open).toBe(true), { timeout: 4000 });
  const sum = $("fix-tracker-summary");
  expect(spoken(sum)).toMatch(/^Since your audit 2 d ago: 1 fixed, 1 new, \d+ still open$/);
  expect(sum.querySelector(".tag.good .tag-sym")).not.toBeNull();
  expect(sum.querySelector(".tag.warn .tag-sym")).not.toBeNull();
  const sections = [...$("fix-tracker").querySelectorAll("h3")].map((h) => h.textContent);
  expect(sections).toEqual(["Fixed", "New", "Fewer than before"]);
  expect($("fix-tracker").textContent).toContain("“Fixed” means Needle no longer finds it on this page.");
  expect($("findings-slot").querySelector("#finding-items .tag.warn")).not.toBeNull();
  // The same count as the snapshot's "Images without alt" in Changed since your audit: 3 then, 1 now.
  expect($("findings-slot").textContent).toContain("(was 3)");
  expect([...document.querySelectorAll("#changes-slot tr")].map((r) => r.textContent).find((t) => t.startsWith("Images without alt"))).toBe("Images without alt31");
  expect($("fix-check-again").textContent).toBe("I've fixed it, check again");
  expect($("fix-check-hint")).not.toBeNull();

  // The reader closes it, and the card is drawn again: the stub opens nothing a second time.
  $("fix-tracker").open = false;
  const card = $("findings-card");
  await chrome.storage.sync.set({ imgMaxKB: 301 });
  await vi.waitFor(() => expect($("findings-card")).not.toBe(card));
  expect($("fix-tracker").open).toBe(false);
});

it("the stub can reload its tab, as check again needs, and without fx= it seeds nothing", async () => {
  const mine = globalThis.chrome;
  try {
    const plain = runStub("delay=0");
    expect((await plain.storage.local.get("snapshots")).snapshots).toBeUndefined();
    const seen = [];
    plain.tabs.onUpdated.addListener((_id, info) => seen.push(info.status));
    await plain.tabs.reload(1, { bypassCache: true });
    await vi.waitFor(() => expect(seen).toEqual(["loading", "complete"]));
    expect((await plain.tabs.get(1)).status).toBe("complete");
  } finally {
    history.replaceState(null, "", `/popup.html?${QUERY}`);
    globalThis.chrome = window.chrome = mine;
  }
});
