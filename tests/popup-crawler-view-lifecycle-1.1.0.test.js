// @vitest-environment jsdom
// Step 7 of 1.1.0: when the popup reads the server HTML for "What crawlers without JavaScript get", in the
// real popup with the demo page.
//  - It reads it once the On-page tab is drawn and the browser had a frame to show it (afterPaint), so the
//    parse never holds up the first paint.
//  - An audit that a newer one replaced while it waited for that frame (Refresh, or the side panel moving
//    to another tab) stops there: it draws nothing over the newer audit's Technical tab.
//  - A server HTML cut at the 3 MB Needle reads is compared for words only (the crawler-view review's m1).
//  - The AI tab's product rows are drawn again when the page after JavaScript arrives only if that changes a
//    verdict, so a screen reader doesn't hear the same summary twice.
// Frames are the test's: requestAnimationFrame is stubbed, so each step is ordered without a clock.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// What happened, in order: a frame asked for (and whether the On-page tab showed the page then), a parse.
const log = [];
// A test may take a frame instead of letting it run: it returns true when it did.
let takeFrame = null;
vi.stubGlobal("requestAnimationFrame", (f) => {
  log.push(`frame (On-page drawn: ${!!document.querySelector("#panel-onpage #findings-slot")})`);
  if (!takeFrame?.(f)) setTimeout(f, 0);
  return log.length;
});
const RealDOMParser = globalThis.DOMParser;
vi.stubGlobal("DOMParser", class LoggedDOMParser extends RealDOMParser {
  parseFromString(...args) {
    log.push("parse");
    return super.parseFromString(...args);
  }
});

// The server check can be held: its page fetches wait until release(). With cut, the page's own HTML is
// as long as Needle reads (3 MB), so the fetch says it was cut.
let hold = false;
let cut = false;
const held = [];
const release = () => { hold = false; held.splice(0).forEach((go) => go()); };
const answer = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: cut && r.url === FX.url, ms: 40 };
});
const pageFetchAll = (requests) => (hold ? new Promise((resolve) => held.push(() => resolve(answer(requests)))) : answer(requests));

// The page after JavaScript answers once every AI check is in, and says which AI products card it saw.
let cardWhenRendered = null;
const whenAuditDone = () => new Promise((resolve) => {
  const wait = () => ($("export-audit-header") && !$("export-audit-header").hidden && $("ai-products-card") ? resolve() : setTimeout(wait, 10));
  wait();
});

const clickRefresh = () => {
  const b = document.createElement("button");
  b.dataset.refresh = "onpage";
  document.body.append(b);
  b.click();
  b.remove();
};

beforeAll(async () => {
  await loadPopup({
    allSites: true, activeTab: "technical",
    tabHandlers: { GET_RENDERED: async () => { await whenAuditDone(); cardWhenRendered = $("ai-products-card"); return FX.rendered; } },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? await pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 10000 });
});
afterAll(() => { vi.unstubAllGlobals(); });

describe("reading the server HTML for the crawler card", () => {
  it("waits for a frame after the On-page tab is drawn, then parses once", () => {
    expect(log).toEqual(["frame (On-page drawn: true)", "parse"]);
  });

  it("draws the AI products card again only when the page after JavaScript changes a verdict", () => {
    // The demo page's server HTML holds most of its words: no product changes, so the card stays as it was.
    expect(cardWhenRendered).not.toBeNull();
    expect($("ai-products-card")).toBe(cardWhenRendered);
  });

  it("an audit replaced while it waited for its frame draws nothing over the newer one", async () => {
    let firstFrame = null;
    takeFrame = (f) => {
      // The first Refresh's server check is in and waits for its frame: a second Refresh starts now,
      // and its server check is held.
      takeFrame = null;
      firstFrame = f;
      hold = true;
      setTimeout(clickRefresh, 0);
      return true;
    };
    clickRefresh();
    await vi.waitFor(() => expect(held.length).toBeGreaterThan(0), { timeout: 10000 });
    expect(firstFrame).not.toBeNull();
    firstFrame();
    await tick();
    await tick();
    // The first audit stopped after its frame: the Technical tab still waits for the second.
    expect($("panel-technical").textContent).toContain("Checking the server");
    expect($("rendering-slot")).toBeNull();
    release();
    await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 10000 });
  });

  it("a server HTML cut at the 3 MB Needle reads: the lists say so, and nothing past the cut is listed (m1)", async () => {
    cut = true;
    const card = $("crawler-card");
    clickRefresh();
    await vi.waitFor(() => expect($("crawler-card")).not.toBe(card), { timeout: 10000 });
    await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 10000 });
    const lines = [...$("crawler-card").querySelectorAll(".cv-lines .row .v")].map((v) => v.textContent);
    expect(lines).toEqual(Array(3).fill("not compared: the server HTML is longer than the 3 MB Needle reads"));
    for (const id of ["cv-headings", "cv-links", "cv-types"]) expect($(id), id).toBeNull();
    cut = false;
  });
});
