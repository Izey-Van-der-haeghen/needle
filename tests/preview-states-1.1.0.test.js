// @vitest-environment jsdom
// Step 2 of 1.1.0: the preview stub's states for the new views (PLAN 2.7): fx=1, a11y=1, vitals=1,
// starters=1, filter=quick, release=1 and list=1. The full check draws each in a view of its own; a
// misspelt state would draw the plain demo and check nothing new, so the stub refuses a parameter it
// doesn't know.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };

/** Run the stub as serve.js serves it, at popup.html?query; its synchronous requests read the repo's files. */
function runStub(query) {
  history.replaceState(null, "", `/popup.html?${query}`);
  window.XMLHttpRequest = class {
    open(_method, url) { this.url = url; }
    send() {
      const file = FILES[this.url];
      this.status = file ? 200 : 404;
      this.responseText = file ? readFileSync(path.join(ROOT, file), "utf8") : "";
    }
  };
  delete window.chrome;
  (0, eval)(STUB);
  return window.chrome;
}
afterEach(() => { document.body.innerHTML = ""; });

describe("the preview stub's states for the 1.1.0 views", () => {
  // filter=quick is the last test's: its stub waits for the filter button, and a second stub waiting
  // in the same document would press it too.
  it("knows each of the seven states and the existing parameters", () => {
    for (const q of ["fx=1", "a11y=1", "vitals=1", "starters=1", "release=1", "list=1",
      "theme=dark&access=1&panel=1&welcome=1&whatsnew=1&delay=0&tab=ai"]) {
      expect(runStub(q)?.runtime?.id, q).toBe("needle-preview");
    }
  });

  it("refuses a parameter it doesn't know, naming it", () => {
    expect(() => runStub("theme=light&fixes=1")).toThrow(/"fixes"/);
  });

  it("filter=quick presses Fix this first's Quick wins filter once the popup draws it", async () => {
    runStub("filter=quick&delay=0");
    const btn = document.createElement("button");
    btn.id = "filter-findings-quick";
    let pressed = 0;
    btn.addEventListener("click", () => pressed++);
    document.body.append(btn);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toBe(1);
    // Drawn again (a redraw keeps the filter): not pressed a second time.
    const again = btn.cloneNode(true);
    again.addEventListener("click", () => pressed++);
    btn.replaceWith(again);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toBe(1);
  });
});
