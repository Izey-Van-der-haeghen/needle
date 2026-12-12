// The site name a page declares: Google reads it from WebSite structured data (name, alternateName) and
// og:site_name, among other places. Title in Google (lib/title-link.js) needs it to tell a title that is
// only the site name, or names it twice. Needle never guesses it from the host.
// The Google preview (X11) shows it with the page's favicon: siteModel() is what the preview, the "Site
// name and favicon" fold and the report's rows show (lib/views/serp-preview.js). Google reads both from the
// home page ("Add a <link> tag to the header of your home page"; "The WebSite structured data must be on
// the home page of the site", checked 7 December 2026), so a deeper page's own are only this page's.
import { bareType } from "./schema-validator.js";
import { readableHost } from "./idn.js";
import { isSafeHttpUrl } from "./url-safety.js";

/** What a page can put in a name: 200 code points each, 10 alternate names. */
const NAME_MAX = 200;
const ALTERNATES_MAX = 10;

/** A name as text: trimmed and cut to NAME_MAX code points; "" for anything that isn't a string. */
function nameText(v) {
  if (typeof v !== "string") return "";
  const t = v.trim();
  // NAME_MAX code points fit in twice as many UTF-16 units, so a megabyte name is never spread whole.
  return [...t.slice(0, 2 * NAME_MAX)].slice(0, NAME_MAX).join("").trim();
}

/**
 * The site name signals of a page.
 * @param {{schema?: Array<{raw?: Object}>, og?: {siteName?: string}}} onpage
 * @returns {{websiteName: string, alternateNames: string[], ogSiteName: string}}
 */
export function siteNameSignals(onpage) {
  let websiteName = "";
  const alternates = new Set();
  for (const item of onpage?.schema || []) {
    const raw = item?.raw;
    if (!raw || typeof raw !== "object") continue;
    if (![].concat(raw["@type"] ?? []).some((t) => bareType(t) === "WebSite")) continue;
    websiteName ||= nameText(raw.name);
    for (const alt of [].concat(raw.alternateName ?? [])) {
      if (alternates.size >= ALTERNATES_MAX) break;
      const a = nameText(alt);
      if (a) alternates.add(a);
    }
  }
  return { websiteName, alternateNames: [...alternates], ogSiteName: nameText(onpage?.og?.siteName) };
}

/**
 * The name the preview shows: WebSite structured data first, then og:site_name; without either, the host,
 * which Google "may" show instead.
 * @param {{websiteName: string, ogSiteName: string}} signals - siteNameSignals()
 * @param {string} host - as people read it
 * @returns {{name: string, source: "website"|"og"|"host"}}
 */
export function displaySiteName(signals, host) {
  if (signals.websiteName) return { name: signals.websiteName, source: "website" };
  if (signals.ogSiteName) return { name: signals.ogSiteName, source: "og" };
  return { name: host, source: "host" };
}

/** Is this the home page, the root of its host, where Google reads the site name and favicon? */
export function isHomePage(url) {
  try { return new URL(url).pathname === "/"; } catch { return false; }
}

const relTokens = (icon) => String(icon.rel || "").split(" ");
/** A declared square size of 48 px or more ("192x192"; "any" is no size). */
const squareFrom48 = (icon) => String(icon.sizes || "").toLowerCase().split(/\s+/).some((s) => {
  const m = s.match(/^(\d+)x(\d+)$/);
  return !!m && m[1] === m[2] && Number(m[1]) >= 48;
});

/**
 * The favicon the preview shows of those a page declares (content.js icons): those in <head> when there
 * are any, then a square declared size of 48 px or more (Google recommends larger than 48×48), then the
 * first rel icon, then the first apple-touch-icon.
 * @param {Array<{rel: string, href: string, sizes?: string, inHead?: boolean}>} icons
 * @returns {Object|null}
 */
export function pickFavicon(icons) {
  const all = (Array.isArray(icons) ? icons : []).filter((i) => i && typeof i.href === "string" && i.href);
  const inHead = all.filter((i) => i.inHead);
  const pool = inHead.length ? inHead : all;
  return pool.find(squareFrom48) || pool.find((i) => relTokens(i).includes("icon")) || pool[0] || null;
}

/**
 * Whether the popup may load the favicon, and why not: "load"; "data" (no file Google can fetch, also when
 * cut: an inline PNG is often over 500 characters); "cut" (content.js cut the address, so it isn't the
 * page's); "not-web" (javascript: and other schemes); "local" (a local-network address on a public page:
 * mayLoad, the image rule of lib/export.js, says no).
 */
function faviconLoad(icon, mayLoad) {
  if (/^data:/i.test(icon.href)) return "data";
  if (icon.hrefCut) return "cut";
  if (!isSafeHttpUrl(icon.href)) return "not-web";
  return mayLoad(icon.href) ? "load" : "local";
}

/**
 * This page's site name and favicon as the preview, the fold under "Title in Google" and the report show
 * them. Information only: nothing here is a finding or moves a score.
 * @param {{onpage: Object|null, mayLoad?: (src: string) => boolean, failed?: boolean}} input - onpage:
 *   content.js's page; mayLoad: may the popup load this image (lib/export.js mayLoadPageImage for the page);
 *   failed: the favicon didn't show in the popup (a muted note, never a finding: the popup isn't Googlebot-Image)
 * @returns {null | {url: string, home: boolean, host: string, name: string, nameSource: "website"|"og"|"host",
 *   icon: null | {href: string, inHead: boolean, load: "load"|"cut"|"data"|"not-web"|"local"}, failed: boolean}}
 */
export function siteModel({ onpage, mayLoad = () => false, failed = false }) {
  if (!onpage) return null;
  let host = "";
  try { host = readableHost(new URL(onpage.url).hostname.replace(/^www\./, "")); } catch { /* no address: no host */ }
  const { name, source } = displaySiteName(siteNameSignals(onpage), host);
  const picked = pickFavicon(onpage.icons);
  const icon = picked && { href: picked.href, inHead: picked.inHead !== false, load: faviconLoad(picked, mayLoad) };
  return { url: String(onpage.url || ""), home: isHomePage(onpage.url), host, name, nameSource: source, icon, failed: !!failed && icon?.load === "load" };
}
