// The real popup on the demo page with "Core Web Vitals from this visit" (step 19 of 1.1.0, N1), for the
// promises the card makes: nothing of a reading is stored or sent, and a reading never moves the score, the
// verdict or Fix this first. tests/popup-vitals-private-1.1.0.test.js keeps them; the two mutation files
// (…-private-mutation-… and …-score-mutation-…) break each one in a module mock and prove the check fails.
// One popup per test file: popup.js is a module and runs once.
import { vi } from "vitest";
import { loadPopup } from "./popup-harness.js";

const SITE = "https://www.riverside-bikes.example";
/** In every reading below and nowhere else: a write or a request that holds it carries the reading. */
const READING_MARK = "vitals-reading-7f3a";

/**
 * A GET_VITALS answer for the demo page: its hero image the largest element at `ms`, and one shift of `cls`
 * that moved the paragraph under it.
 * @param {number} ms
 * @param {number} cls
 */
function reading(ms, cls) {
  return { v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
    navPath: "/repairs/", path: "/repairs/", vis: [{ name: "visible", t: 0 }],
    lcps: [{ t: ms, size: 79125, url: `${SITE}/img/workshop-hero.jpg?${READING_MARK}`, bytes: 412000, el: 0 }],
    shifts: cls ? [{ t: 600, value: cls, recent: false, src: [1] }] : [], shiftCount: cls ? 1 : 0,
    els: [{ tag: "img", desc: `img.${READING_MARK}`, text: "", imgDomIndex: 1, lazy: true, fetchpriority: "" },
      { tag: "p", desc: `p.${READING_MARK}-moved`, text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" }] };
}
export const GOOD = reading(900, 0.02);
export const POOR = reading(5200, 0.4);

const $ = (id) => document.getElementById(id);
let answer = GOOD;
let harness = null;

/** How many chrome.tabs.sendMessage of this type so far (GET_VITALS, ANALYZE_ONPAGE …). */
export const asked = (type) => harness.tabMessages.filter((m) => m.msg.type === type).length;

/** The LCP row's value as the screen shows it, without the tag's symbol. */
export function drawnLcp() {
  const row = [...$("vitals-result").querySelectorAll(".row")].find((r) => r.querySelector(".k")?.textContent === "Largest Contentful Paint (LCP)");
  if (!row) return "";
  const v = row.querySelector(".v").cloneNode(true);
  v.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return v.textContent.replace(/\s+/g, " ").trim();
}

/** Wait until the audit has finished (the report button is back) and the card shows a reading of `ms`. */
async function drawnWith(ms) {
  const text = `${(ms / 1000).toFixed(2)} s`;
  await vi.waitFor(() => {
    if ($("export-audit-header").hidden) throw new Error("the audit has not finished");
    if (!drawnLcp().startsWith(text)) throw new Error(`the card shows "${drawnLcp()}", not ${text}`);
  }, { timeout: 5000 });
  // The server check's own late redraws (verdict, Fix this first) settle.
  await new Promise((r) => setTimeout(r, 100));
}

/** The card shows a reading (not the loading line, not an error). */
const readingDrawn = () => !!$("vitals-result")?.querySelector(".row") && !$("vitals-result").querySelector(".loading");

/**
 * The server check reads the page (pageFetchAll through chrome.scripting) only once the card shows its
 * reading, as in Chrome, where GET_VITALS is a read in the tab and the server check goes over the network.
 * So the verdict, the score and Fix this first are drawn after the reading, every time: a score that read
 * it would show it.
 */
async function serverCheckAfterReading({ func }) {
  if (func) await vi.waitFor(() => { if (!readingDrawn()) throw new Error("no reading drawn yet"); }, { timeout: 4000 });
  return [{ result: undefined }];
}

/**
 * Open the side panel on the demo page with GET_VITALS answering `first`, and wait until the card is drawn.
 * @param {Object} [first]
 */
export async function openPanel(first = GOOD) {
  answer = first;
  harness = await loadPopup({ panel: true, tabHandlers: { GET_VITALS: () => answer }, scripting: serverCheckAfterReading });
  await drawnWith(first.lcps[0].t);
  return harness;
}

/** Everything chrome.storage holds now, as writes: what the audit stored (its cache, history, state). */
export async function storedNow() {
  const out = [];
  for (const area of ["local", "sync"]) out.push({ area, json: JSON.stringify(await harness.chrome.storage[area].get(null)) });
  return out;
}

/** Press Measure again with GET_VITALS answering `next`, and wait until the card shows it. */
export async function measureAgain(next) {
  answer = next;
  $("vitals-measure").click();
  await drawnWith(next.lcps[0].t);
}

/** Press Refresh in the On-page tab with GET_VITALS answering `next`: a whole new audit. */
export async function refreshWith(next) {
  answer = next;
  $("export-audit-header").hidden = true;
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  await drawnWith(next.lcps[0].t);
}

/**
 * The side panel moves to another tab with a web page, then back to the demo page's tab, as a reader
 * switching tabs does. The demo page's own audit then comes from the 5-minute cache.
 */
export async function awayAndBack() {
  const { chrome, tab } = harness;
  const home = { ...tab };
  const visit = async (to) => {
    Object.assign(tab, to);
    chrome.tabs.onActivated._all.forEach((f) => f({ tabId: to.id, windowId: 1 }));
    await vi.waitFor(() => { if ($("current-url").textContent !== to.url) throw new Error(`not on ${to.url} yet`); }, { timeout: 3000 });
  };
  await visit({ id: 2, url: `${SITE}/bikes/` });
  await drawnWith(answer.lcps[0].t);
  await visit(home);
  await drawnWith(answer.lcps[0].t);
}

/**
 * Watch what leaves the panel from now on: storage writes (local, sync, session), fetch() and messages to
 * the worker. stop() puts the originals back and gives what was seen.
 * @returns {{stop: () => {writes: Array<{area: string, json: string}>, fetches: string[], messages: string[]}}}
 */
export function watchLeaks() {
  const seen = { writes: [], fetches: [], messages: [] };
  const undo = [];
  const wrap = (obj, method, record) => {
    const original = obj[method];
    obj[method] = (...args) => { record(...args); return original.apply(obj, args); };
    undo.push(() => { obj[method] = original; });
  };
  const { storage, runtime } = harness.chrome;
  for (const area of ["local", "sync", "session"]) {
    if (storage[area]?.set) wrap(storage[area], "set", (items) => seen.writes.push({ area, json: JSON.stringify(items) }));
  }
  wrap(runtime, "sendMessage", (msg) => seen.messages.push(String(msg?.type)));
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => { seen.fetches.push(String(input?.url ?? input)); return realFetch ? realFetch(input, init) : Promise.reject(new TypeError("Failed to fetch")); };
  undo.push(() => { globalThis.fetch = realFetch; });
  return { stop: () => { undo.reverse().forEach((f) => f()); return seen; } };
}

/**
 * Throws when anything left the panel: any storage write (Measure again writes nothing at all, so a reading
 * stored under any name or shape is caught), any fetch, any message to the worker.
 * @param {{writes: Array<{area: string, json: string}>, fetches: string[], messages: string[]}} seen
 */
export function expectNothingLeft(seen) {
  if (seen.writes.length) throw new Error(`something was stored: ${seen.writes.map((w) => `${w.area} ${w.json.slice(0, 160)}`).join("; ")}`);
  if (seen.fetches.length) throw new Error(`requests were made: ${seen.fetches.join(", ")}`);
  if (seen.messages.length) throw new Error(`the worker was asked: ${seen.messages.join(", ")}`);
}

/**
 * Throws when stored data holds a reading's own text or names it.
 * @param {Array<{area: string, json: string}>} writes
 */
export function expectReadingNotIn(writes) {
  const stored = writes.filter((w) => w.json.includes(READING_MARK) || /vital/i.test(w.json));
  if (stored.length) throw new Error(`the reading was stored: ${stored.map((w) => `${w.area} ${w.json.slice(0, 160)}`).join("; ")}`);
}

/**
 * Throws when what an audit stored after a good reading and after a poor one differ in more than the times
 * of the audits: an audit stores none of the reading, under any name or shape.
 * @param {Array<{area: string, json: string}>} a - storedNow() after one audit
 * @param {Array<{area: string, json: string}>} b - storedNow() after the next
 */
export function expectSameStored(a, b) {
  // Times in milliseconds since 1970 (13 digits) are the audits' own; the readings hold none.
  const plain = (json) => json.replace(/\b\d{13}\b/g, "<time>");
  for (const { area, json } of a) {
    const x = plain(json);
    const y = plain(b.find((w) => w.area === area)?.json ?? "");
    if (x === y) continue;
    let i = 0;
    while (x[i] === y[i]) i++;
    throw new Error(`${area} storage differs with the reading: …${x.slice(Math.max(0, i - 60), i + 60)}… → …${y.slice(Math.max(0, i - 60), i + 60)}…`);
  }
}

/** What a reading could move: the verdict, the score, and the whole Fix this first card. */
export function drawnOutcome() {
  return {
    verdict: $("verdict-slot").querySelector(".verdict-title")?.textContent ?? "",
    score: $("verdict-slot").querySelector(".health")?.textContent ?? "",
    findings: $("findings-card")?.textContent.replace(/\s+/g, " ").trim() ?? ""
  };
}

/**
 * Throws when two outcomes differ: a reading changed the score, the verdict or Fix this first.
 * @param {ReturnType<typeof drawnOutcome>} a
 * @param {ReturnType<typeof drawnOutcome>} b
 */
export function expectSameOutcome(a, b) {
  for (const k of ["verdict", "score", "findings"]) {
    if (!a[k]) throw new Error(`nothing drawn for the ${k}`);
    if (a[k] !== b[k]) throw new Error(`the ${k} changed with the reading: "${a[k].slice(0, 120)}" → "${b[k].slice(0, 120)}"`);
  }
}
