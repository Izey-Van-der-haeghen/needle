/**
 * SERP results to Compare (1.1.0, C4): tick up to 3 Google results in the SERP tab and compare them with this
 * page. Compare then takes its Google positions from the search already made, so the reader pays for one
 * DataForSEO search, not two. The popup draws the boxes and the status line with these rules.
 */
import { isSafeHttpUrl, isLocalUrl } from "./url-safety.js";
import { urlKey, withoutTracking } from "./urls.js";
import { LOCATIONS, LANGUAGES } from "./serp.js";
import { formatAge } from "./cache.js";

/** Compare has three competitor fields. */
export const MAX_PICKS = 3;

const site = (domain) => String(domain || "").toLowerCase().replace(/^www\./, "");
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ""; } };
/** An address as Compare compares pages: no #fragment, no trailing slash, no campaign tracking. */
const pageKey = (url) => urlKey(withoutTracking(url)) || String(url || "");

/**
 * A result Compare can load: an http(s) address that is not on a local network (Compare never fetches those).
 * @param {{url?: string}} result
 */
export function isPickable(result) {
  const url = result?.url;
  return isSafeHttpUrl(url) && !isLocalUrl(url);
}

/**
 * The results that get a Compare box: those Compare can load, and only the first of each page, compared as
 * Compare compares addresses. Google can list one page twice (a featured snippet, and the same page among the
 * results), and one box per page keeps the count and the three-pick cap the same as the boxes ticked.
 * @param {Array<{url: string}>} organic
 * @returns {Set<number>} indexes into organic
 */
export function boxIndexes(organic) {
  const pages = new Set();
  const boxed = new Set();
  (organic || []).forEach((o, i) => {
    if (!isPickable(o) || pages.has(pageKey(o.url))) return;
    pages.add(pageKey(o.url));
    boxed.add(i);
  });
  return boxed;
}

/**
 * "Pick the top 3 other sites": the first results with a box, one per site, none on my domain.
 * @param {Array<{url: string, domain?: string}>} organic
 * @param {string} myDomain - the SERP tab's "Find my site" (or this tab's host)
 * @returns {number[]} indexes into organic
 */
export function topOtherPicks(organic, myDomain, max = MAX_PICKS) {
  const me = site(myDomain);
  const boxed = boxIndexes(organic);
  const seen = new Set();
  const picks = [];
  (organic || []).forEach((o, i) => {
    if (picks.length >= max || !boxed.has(i)) return;
    const s = site(o.domain) || site(hostOf(o.url));
    if ((me && s === me) || seen.has(s)) return;
    seen.add(s);
    picks.push(i);
  });
  return picks;
}

/** The status line next to "Compare with this page". At three, it says why the other boxes are off. */
export function pickStatus(n) {
  if (!n) return "None picked";
  if (n >= MAX_PICKS) return `${MAX_PICKS} of ${MAX_PICKS} picked. Untick one to pick another.`;
  return `${n} of ${MAX_PICKS} picked`;
}

/**
 * The picks Compare loads, and those that are the "You" page itself (it would be compared with itself).
 * @template {{url: string}} P
 * @param {P[]} picks
 * @param {string} youUrl - Compare's "Your page", or this tab when that field is empty
 * @returns {{kept: P[], leftOut: P[]}}
 */
export function splitPicks(picks, youUrl) {
  const you = youUrl ? pageKey(youUrl) : "";
  const kept = [];
  const leftOut = [];
  for (const p of picks) (you && pageKey(p.url) === you ? leftOut : kept).push(p);
  return { kept, leftOut };
}

/** "#4 is this page: left out", or "" when no pick was left out. */
export function leftOutNote(leftOut) {
  if (!leftOut?.length) return "";
  return `${leftOut.map((p) => `#${p.position}`).join(" and ")} ${leftOut.length === 1 ? "is" : "are"} this page: left out`;
}

/** Two answers to the same search: keyword, country, language and device. */
export function sameSearch(a, b) {
  return !!a && !!b && ["keyword", "locationCode", "languageCode", "device"].every((k) => a[k] === b[k]);
}

/**
 * A search's country, language and device: "Belgium · Dutch · mobile". A code it doesn't know shows as it is.
 * @param {{locationCode: number, languageCode: string, device: string}} search
 * @returns {string} plain text
 */
export function searchMarket(search) {
  const country = LOCATIONS.find((l) => l.code === search.locationCode)?.name ?? search.locationCode;
  const language = LANGUAGES.find((l) => l.code === search.languageCode)?.name ?? search.languageCode;
  return `${country} · ${language} · ${search.device}`;
}

/**
 * The line under Compare's "Google for …" card when its positions come from the SERP tab's search.
 * @param {{locationCode: number, languageCode: string, device: string, fetchedAt?: number}} search
 * @param {number} [now]
 * @returns {string} plain text
 */
export function fromSearchLine(search, now = Date.now()) {
  const when = Number.isFinite(search.fetchedAt) ? `, ${formatAge(now - search.fetchedAt)}` : "";
  return `From your Google search: ${searchMarket(search)}${when}. No new search was made.`;
}
