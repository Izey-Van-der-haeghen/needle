// @vitest-environment jsdom
// Step 15 of 1.1.0 (C4): the preview stub's serp=1 state, so the preview and the full check draw the SERP
// tab's results with their Compare boxes (the 24 px targets, the status line, light and dark). It stands for
// the reader's own DataForSEO login: Search Google gets a made-up answer on .example hosts, and nothing is
// sent. Without serp=1 the preview still answers as the extension does without a login.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));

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

const PARAMS = { keyword: "bike repairs riverside", locationCode: 2826, languageCode: "en", device: "mobile" };

describe("the preview stub's serp=1 state", () => {
  it("opens the SERP tab with a keyword and a login saved, answers Search Google with made-up results, and presses Search, then Pick the top 3, once each", async () => {
    // Without serp=1: as the extension without a login, and no login saved.
    const plain = runStub("delay=0");
    expect(await plain.runtime.sendMessage({ type: "FETCH_SERP", params: PARAMS })).toEqual({ error: "Add your DataForSEO login in Settings first." });
    expect(await plain.storage.local.get(["dfsLogin", "dfsPassword"])).toEqual({});

    const chrome = runStub("serp=1&delay=0");
    const { popupState, dfsLogin, dfsPassword } = await chrome.storage.local.get(["popupState", "dfsLogin", "dfsPassword"]);
    expect(popupState).toMatchObject({ activeTab: "serp", serp: { "serp-keyword": PARAMS.keyword } });
    expect([dfsLogin, dfsPassword].every((v) => typeof v === "string" && v)).toBe(true);

    const { data } = await chrome.runtime.sendMessage({ type: "FETCH_SERP", params: PARAMS });
    // The search it was asked for comes back, with fetchSerp's fields.
    expect(data).toMatchObject(PARAMS);
    expect(data.organic.map((o) => o.position)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // The demo page ranks, and every other result is on a made-up .example host.
    expect(data.organic.find((o) => o.url === FX.url)?.position).toBe(2);
    expect(data.organic.every((o) => /^https:\/\/[^/]+\.example\//.test(o.url) && o.domain === new URL(o.url).hostname && o.title && o.snippet)).toBe(true);
    expect(data.cost).toBeNull();

    // Search Google is pressed once the audit has drawn the page; then "Pick the top 3 other sites", once.
    // Presses are counted on the document, so a button drawn again counts too (cloneNode copies no listener).
    const pressed = { search: 0, top3: 0 };
    const KEYS = { "run-serp": "search", "serp-top3": "top3" };
    const count = (e) => { if (KEYS[e.target.id]) pressed[KEYS[e.target.id]]++; };
    document.addEventListener("click", count);
    const button = (id) => { const b = document.createElement("button"); b.id = id; document.body.append(b); return b; };
    button("run-serp");
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toEqual({ search: 0, top3: 0 });
    const slot = document.createElement("div");
    slot.id = "verdict-slot";
    document.body.append(slot);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toEqual({ search: 1, top3: 0 });
    button("serp-top3");
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toEqual({ search: 1, top3: 1 });
    // Drawn again (each press redraws the results): not pressed again.
    document.getElementById("serp-top3").replaceWith(document.getElementById("serp-top3").cloneNode(true));
    document.getElementById("run-serp").replaceWith(document.getElementById("run-serp").cloneNode(true));
    slot.replaceWith(slot.cloneNode(true));
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toEqual({ search: 1, top3: 1 });
    document.removeEventListener("click", count);
  });
});
