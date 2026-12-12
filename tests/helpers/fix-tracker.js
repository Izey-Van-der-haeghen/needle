// The fix tracker (step 17 of 1.1.0, X3) in the real popup: the demo page with a server that answers, and
// an earlier audit of it stored as lib/changes.js keeps one. For tests/popup-*fix-tracker*-1.1.0.test.js.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { snapText, FX_INPUTS } from "../../lib/changes.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
export const DAY = 24 * 3600 * 1000;
// The checks that ran and the files that were read (robots.txt, the sitemap), as the demo server gives them.
const ALL = ["page", "rendered", "ai", ...FX_INPUTS];

/** Another page of the demo site, served as the demo page is. */
export const OTHER = new URL("/repairs/brakes/", FX.url).href;
/** What the server answers: the demo pages, or `status` for the page itself (a 503 while it is down); with
 *  `down`, the server check gets no answer at all (no "Changed since your audit", no record). */
export const server = { status: 0, down: false };
const answer = (r) => {
  const p = FX.pages[r.url === OTHER ? FX.url : r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  const status = r.url === FX.url && server.status ? server.status : p.status;
  return { ok: status < 400, status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
};
/** chrome.scripting.executeScript for loadPopup: the server check gets the demo server. */
export const scripting = async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" && !server.down ? (args?.[0] || []).map(answer) : undefined }];

/** The demo page's snapshot, as the last audit two days ago left it: it had no H1 then. */
const SNAP = {
  v: 3, title: snapText(FX.onpage.title), description: snapText(FX.onpage.description), h1: "", canonical: snapText(FX.onpage.canonical),
  robots: "", lang: "en-GB", status: 200, xRobotsTag: "", schemaTypes: "BikeStore, BreadcrumbList, Service", hreflangCount: 3,
  headingCount: 6, wordCount: 148, imagesWithoutAlt: 3, score: 70
};
/** Its findings then: no H1 and 3 images without alt; the link with an empty href wasn't there yet. */
const BEFORE = { "h1-missing": 1, "img-alt": 3, "title-long": 1, "desc-long": 1, "img-lazy-top": 1, "heading-skips": 1, "thin": 1 };

/**
 * The snapshots store with the demo page's last audit, `daysAgo` days ago.
 * @param {{daysAgo?: number, ids?: Object, url?: string, fx?: *}} [opts] - fx: replace the whole record (junk)
 */
export function seeded({ daysAgo = 2, ids = BEFORE, url = FX.url, fx } = {}) {
  const at = Date.now() - daysAgo * DAY;
  const record = fx !== undefined ? fx : { v: 1, cur: { at, nv: "1.1.0", cfg: "seed", ran: ALL, ids }, prev: null };
  return { [snapText(url)]: { snap: { ...SNAP }, ts: at, prev: null, prevTs: null, fx: record } };
}

export const $ = (id) => document.getElementById(id);
/** Text as a screen reader gets it: aria-hidden parts left out, spaces joined. */
export const spoken = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
/** The line after a Refresh or a check-again that moved nothing: it says so before the comparison. */
export const unchangedThen = (sentence) => new RegExp(`^No change since your audit (just now|\\d+ min ago)\\. ${sentence.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
/** The tracker's line as it is read, or "" while there is none. */
export const line = () => ($("fix-tracker-summary") ? spoken($("fix-tracker-summary")) : "");
/** Whether a snapshots read or write names the store. */
export const namesSnapshots = (k) => k == null || k === "snapshots" || (Array.isArray(k) && k.includes("snapshots")) || (typeof k === "object" && !Array.isArray(k) && "snapshots" in k);

/** Everything #sr-status says from now on, in order. */
export function listenSaid() {
  const all = [];
  const box = $("sr-status");
  const obs = new MutationObserver(() => { if (box.textContent) all.push(box.textContent); });
  obs.observe(box, { childList: true, characterData: true, subtree: true });
  return { all, stop: () => obs.disconnect() };
}
