// @vitest-environment jsdom
// Step 24 of 1.1.0 (X16, review M5): the preview stub's starters=1 state, so the preview and the full check
// draw the JSON-LD starters: the demo page without its BreadcrumbList block, as an article with a visible
// trail and byline, gives a BreadcrumbList starter that is ready and an Article starter with a value to fill
// in. Once the popup has drawn the Structured data card, the stub opens it and each starter, the way a reader
// would, so axe, the Tab walk, dark mode and forced colours reach the tags, the block, the lists and Copy.
import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suggestMissingSchemas } from "../lib/schema-validator.js";
import { buildStarters, checkStarter, starterStatus } from "../lib/schema-starter.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));

/** Run the stub as the preview does; fixture, when given, is the text it gets as the demo fixture. */
function runStub(query, fixture = null) {
  history.replaceState(null, "", `/popup.html?${query}`);
  window.XMLHttpRequest = class {
    open(_method, url) { this.url = url; }
    send() {
      const file = FILES[this.url];
      this.status = file ? 200 : 404;
      this.responseText = fixture && this.url === "/__preview/fixtures/riverside.json" ? fixture : file ? readFileSync(path.join(ROOT, file), "utf8") : "";
    }
  };
  delete window.chrome;
  (0, eval)(STUB);
  return window.chrome;
}
afterEach(() => { document.body.innerHTML = ""; });

describe("the preview stub's starters=1 state", () => {
  it("answers with an article page whose starters are one ready and one to fill in", async () => {
    const chrome = runStub("starters=1&delay=0");
    const onpage = await chrome.tabs.sendMessage(1, { type: "ANALYZE_ONPAGE" });
    const shown = suggestMissingSchemas(onpage).flatMap((s) => buildStarters(s, onpage)).map((s) => [s.type, starterStatus(s, checkStarter(s)).kind]);
    expect(shown).toEqual([["BreadcrumbList", "good"], ["Article", "warn"]]);
    // Only this state's page changes: the demo page and the screenshots keep the BreadcrumbList block.
    expect(FX.onpage.schema.some((s) => s.type === "BreadcrumbList")).toBe(true);
    const plain = runStub("delay=0");
    expect(suggestMissingSchemas(await plain.tabs.sendMessage(1, { type: "ANALYZE_ONPAGE" }))).toEqual([]);
  });

  it("keeps a fixture's own trail and byline, and leaves out a BreadcrumbList inside another block (the full check's worst case)", async () => {
    const origin = new globalThis.URL(FX.url).origin;
    const trail = Array.from({ length: 12 }, (_, i) => ({ text: `${"ש".repeat(60)}${"ALongCrumbWithoutSpaces".repeat(2)}`.slice(0, 99) + i, href: `${origin}/${i}/` }));
    const worst = structuredClone(FX);
    worst.onpage.schema = [...FX.onpage.schema.filter((s) => s.type !== "BreadcrumbList"),
      { type: "WebPage", raw: { "@context": "https://schema.org", "@type": "WebPage", breadcrumb: { "@type": "BreadcrumbList", itemListElement: [] } } }];
    Object.assign(worst.onpage, { breadcrumbTrail: trail, authorByline: "By <img src=x onerror=1> Jane Doe" });
    const chrome = runStub("starters=1&delay=0", JSON.stringify(worst));
    const onpage = await chrome.tabs.sendMessage(1, { type: "ANALYZE_ONPAGE" });
    expect(onpage.breadcrumbTrail).toEqual(trail);
    expect(onpage.authorByline).toBe("By <img src=x onerror=1> Jane Doe");
    expect(suggestMissingSchemas(onpage).flatMap((s) => buildStarters(s, onpage)).map((s) => s.type)).toEqual(["BreadcrumbList", "Article"]);
  });

  it("opens the Structured data card and each starter once they are drawn", async () => {
    runStub("starters=1&delay=0");
    document.body.innerHTML = '<details class="card" id="schema-card"><div id="schema-starters"><details class="sub starter"><summary>Starter</summary></details><details class="sub starter"><summary>Starter</summary></details></div></details>';
    await vi.waitFor(() => expect([...document.querySelectorAll("#schema-card, #schema-card details.starter")].map((d) => d.open)).toEqual([true, true, true]));
  });
});
