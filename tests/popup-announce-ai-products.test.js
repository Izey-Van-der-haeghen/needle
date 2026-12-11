// @vitest-environment jsdom
// Step 4 of 1.1.0: with the AI tab on screen, "Can AI products use this page?" announces exactly the
// headline it draws: its title and the counts' words, without the aria-hidden symbols. It never cuts off
// the audit's own sentence ("Page analysed: …") or the noindex note that follows it, and never speaks for
// a page the side panel has left or a tab that is no longer on screen. (tests/popup-announcements.test.js
// is frozen: new announcements get their own file, notes/design-1.1.0/SCHEDULE.md, "Hot-spot files".)
// One side panel follows the active tab through several pages. Timers are fake but move with the clock,
// so the delays take no real time and each announcement has a fixed time.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { AI_PRODUCTS_ANNOUNCE_MS } from "../lib/views/ai-products.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
/** The demo site answers every page under /repairs/ with the demo page; robots.txt and the sitemap as in the fixture. */
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url] || (r.url.startsWith(FX.url) && r.url.endsWith("/") ? FX.pages[FX.url] : null);
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
/** The card's headline as the screen shows it: the title and the counts' words. */
const drawn = (card) => `${card.querySelector("h2").textContent} ${[...card.querySelectorAll(".verdict-counts .tag")].map(word).join(", ")}`;
const SUMMARY = /^Can AI products use this page\?/;
const LEFT_OUT = /^\d+ findings? left out while the page is noindex$/;
const UNREADABLE = Symbol("unreadable");

/** Everything #sr-status said, with the (fake) time it was said. */
const log = [];
let next = {};
let popup;

/** Advance the fake clock in small steps until check() holds. */
async function until(check, what, ms = 10000) {
  for (let t = 0; t < ms; t += 10) {
    if (check()) return;
    await vi.advanceTimersByTimeAsync(10);
  }
  throw new Error(`still waiting for ${what}`);
}
/** The side panel follows the active tab to another page of the site, with these fields of its own. */
function openTab(page, fields) {
  next = fields;
  $("ai-products-card")?.setAttribute("data-old", "");
  Object.assign(popup.tab, { id: popup.tab.id + 1, url: `${FX.url}${page}/` });
  popup.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: popup.tab.id, windowId: 1 }));
  return log.length;
}
const newCard = () => document.querySelector("#ai-products-card:not([data-old])");

beforeAll(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  popup = await loadPopup({
    panel: true,
    activeTab: "ai",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }],
    tabHandlers: { ANALYZE_ONPAGE: () => { if (next === UNREADABLE) throw new Error("Could not establish connection. Receiving end does not exist."); return { ...FX.onpage, ...next }; } }
  });
  new MutationObserver(() => { const t = $("sr-status").textContent; if (t) log.push([Date.now(), t]); })
    .observe($("sr-status"), { childList: true, characterData: true, subtree: true });
});
afterAll(() => vi.useRealTimers());

it("says the card's title and counts, as the screen shows them", async () => {
  await until(() => newCard(), "the card");
  await until(() => log.some(([, t]) => SUMMARY.test(t)), "the card's announcement");
  expect($("panel-ai").hidden).toBe(false);
  // The demo page: every product may use it (GPTBot and CCBot are training crawlers).
  expect(drawn(newCard())).toBe("Can AI products use this page? 10 may use");
  expect(log.filter(([, t]) => SUMMARY.test(t)).map(([, t]) => t)).toEqual([drawn(newCard())]);
});

it("on a noindex page, comes after the audit's sentence and the noindex note, leaving the note its time", async () => {
  const from = openTab("noindex", { robots: "noindex" });
  await until(() => newCard(), "the card");
  await vi.advanceTimersByTimeAsync(AI_PRODUCTS_ANNOUNCE_MS + 1000);
  const said = log.slice(from);
  const kinds = said.map(([, t]) => (/^Page analysed/.test(t) ? "analysed" : LEFT_OUT.test(t) ? "left out" : SUMMARY.test(t) ? "summary" : t));
  expect(kinds).toEqual(["analysed", "left out", "summary"]);
  const [, note, summary] = said;
  expect(summary[1]).toBe(drawn(newCard()));
  expect(summary[1]).toMatch(/kept out/);
  // The note stays in #sr-status for 2 s before the card's sentence replaces it.
  expect(summary[0] - note[0]).toBeGreaterThanOrEqual(2000);
});

it("says nothing for a card the reader has left: the tab is checked when the time comes", async () => {
  const from = openTab("away", { robots: "noindex" });
  await until(() => newCard(), "the card");
  $("tab-onpage").click();
  await vi.advanceTimersByTimeAsync(AI_PRODUCTS_ANNOUNCE_MS + 1000);
  expect(log.slice(from).filter(([, t]) => SUMMARY.test(t))).toEqual([]);
});

it("speaks for a card the reader opens before the time comes", async () => {
  expect($("panel-ai").hidden).toBe(true);
  const from = openTab("back", { robots: "noindex" });
  await until(() => newCard(), "the card");
  $("tab-ai").click();
  await vi.advanceTimersByTimeAsync(AI_PRODUCTS_ANNOUNCE_MS + 1000);
  expect(log.slice(from).filter(([, t]) => SUMMARY.test(t)).map(([, t]) => t)).toEqual([drawn(newCard())]);
});

it("never speaks for a page the side panel has left, even with the AI tab still on screen", async () => {
  openTab("left", { robots: "noindex" });
  await until(() => newCard(), "the card");
  // Within the card's delay, the reader moves to a tab Needle can't read: no new card is drawn.
  const from = openTab("unreadable", UNREADABLE);
  await vi.advanceTimersByTimeAsync(AI_PRODUCTS_ANNOUNCE_MS + 1000);
  expect($("panel-ai").hidden).toBe(false);
  expect($("current-url").textContent).toBe(`${FX.url}unreadable/`);
  expect(log.slice(from).filter(([, t]) => SUMMARY.test(t))).toEqual([]);
});

it("reads Bing's rules on the day the popup is opened (1 February 2027: ai-grounding:disallow keeps the page out of Copilot)", async () => {
  vi.setSystemTime(new Date(2027, 1, 1, 12));
  openTab("grounding", { robots: "bingbot: ai-grounding:disallow" });
  await until(() => newCard(), "the card");
  const copilot = [...newCard().querySelectorAll("ul.verdict-list > li")].find((li) => li.querySelector(".product-name").textContent === "Microsoft Copilot");
  expect(word(copilot.querySelector(".tag"))).toBe("kept out");
  expect(copilot.textContent).toContain("Bingbot ai-grounding:disallow: Bing won't use the page to inform generated answers.");
});
