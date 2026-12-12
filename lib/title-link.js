// Title in Google (X10): would Google show this page's <title> as its title link, or text of its own?
// Google's title link guide names the causes for which it may write its own: a half-empty title, an
// obsolete or inaccurate one, micro-boilerplate (the same title on a subset of pages), no clear main
// title, and a title in another language or writing system than the page. It also names duplication of
// the site name, for which Google may leave the site name out of the title link. Needle checks what it
// can read without guessing: a half-empty title (with its own reading: a title that is only the site
// name), the same title on other pages audited on this device, and more than one H1. The site name in
// the title, Google's best practices (brand titles concisely, don't repeat words), the text Google may
// use instead and Microsoft's advice that title, H1 and description agree are information only.
// Nothing here is scored.
// https://developers.google.com/search/docs/appearance/title-link
import { foldText, keyWords, sharedKeyWords, sameKeyWord } from "./terms.js";
import { hasNoSpaces } from "./words.js";
import { siteNameSignals } from "./site-name.js";
import { snapText } from "./changes.js";
import { urlKey, withoutTracking } from "./urls.js";
import { robotsBlocksIndexing } from "./popup-compute.js";
import { readableHost } from "./idn.js";

/** Text is read up to this many code points: a megabyte title costs no more than a long one. */
const READ_MAX = 1000;
/** A quote of page text in a sentence is cut to this many code points. */
const QUOTE_MAX = 80;
/** Pages audited longer ago than this don't count for the same title. */
const SAME_TITLE_DAYS = 90;
const DAY = 24 * 3600 * 1000;
/** The shared words the agreement row names. */
const SHARED_SHOWN = 5;

/** The first `max` code points of a text. */
function head(text, max = READ_MAX) {
  const t = String(text ?? "");
  return t.length <= max ? t : [...t.slice(0, 2 * max)].slice(0, max).join("");
}
/** The last `max` code points of a text. */
function tail(text, max = READ_MAX) {
  const t = String(text ?? "");
  return t.length <= max ? t : [...t.slice(-2 * max)].slice(-max).join("");
}
/** A quote of at most QUOTE_MAX code points: its start with "…" after it, or with end: true its end with "…" before it. */
function quote(text, { end = false } = {}) {
  const points = [...text];
  if (points.length <= QUOTE_MAX) return text;
  return end ? `…${points.slice(-(QUOTE_MAX - 1)).join("")}` : `${points.slice(0, QUOTE_MAX - 1).join("")}…`;
}

// Where sites put the site name: | · • » ~ anywhere, – — and : with a space on one side, a hyphen with
// spaces on both, so e-mail and Saint-Tropez stay whole.
const SEPARATOR = /\s*(?:[|·•»~]|(?<=\s)[–—:]|[–—:](?=\s)|(?<=\s)-(?=\s))\s*/u;
const STARTS_WITH_SEPARATOR = /^(?:[|·•»~–—:]|-(?=\s))/u;
const ENDS_WITH_SEPARATOR = /(?:[|·•»~–—:]|(?<=\s)-)$/u;
// » is also a quote mark: it closes a French quotation that « opened ("Exposition « Magritte »") and
// opens a German one that « closes ("»Faust« – Goethe"). Then it is no separator.
const startsWithSeparator = (t) => STARTS_WITH_SEPARATOR.test(t) && !(t.startsWith("»") && t.includes("«", 1));
const endsWithSeparator = (t) => ENDS_WITH_SEPARATOR.test(t) && !(t.endsWith("»") && t.slice(0, -1).includes("«"));

/**
 * The title split where sites put the site name, from its first 1,000 code points.
 * @param {string} title
 * @returns {string[]} the parts, trimmed, without empty ones
 */
export function titleParts(title) {
  return head(title).split(SEPARATOR).map((p) => p.trim()).filter(Boolean);
}

// The home page: "/", a language folder that is the home page of its language (/nl/, /fr-be/), and the
// names CMSs serve it under, at the root or in a language folder (/index.html, /home, /nl/home.html).
const HOME_PATH = /^\/(?:[a-z]{2}(?:[-_][a-z]{2,4})?(?:\/|$))?(?:(?:index|home|default|start)(?:\.(?:html?|php|aspx?))?\/?)?$/i;
/** Is the address a home page? null when it can't be read. */
function isHomePath(url, base) {
  try {
    return HOME_PATH.test(new URL(url, base).pathname);
  } catch {
    return null;
  }
}
/** A page that isn't a home page, by its address and its canonical; false when either says home, or the address can't be read. */
function isDeeperPage(onpage) {
  const canonical = String(onpage.canonical || "").trim();
  return isHomePath(onpage.url) === false && !(canonical && isHomePath(canonical, onpage.url));
}

/** How often `name` appears in `text` as whole words, ignoring case and accents. */
function occurrences(text, name) {
  const t = foldText(text);
  const n = foldText(name);
  if (!n) return 0;
  const edge = (ch) => !ch || !/[\p{L}\p{N}]/u.test(ch);
  let count = 0;
  for (let i = t.indexOf(n); i !== -1; i = t.indexOf(n, i + n.length)) {
    if (edge(t[i - 1]) && edge(t[i + n.length])) count++;
  }
  return count;
}

const HALF_EMPTY_FIX = "Write the full title: what the page is about first, then the site name once.";

/** The causes Google names that Needle can read, in the order Google lists them. */
function causesOf(title, onpage, names, sameTitle) {
  const causes = [];
  const start = head(title).trim();
  const end = tail(title).trim();
  if (startsWithSeparator(start) || endsWithSeparator(end)) {
    const atStart = startsWithSeparator(start);
    const q = atStart ? quote(start) : quote(end, { end: true });
    causes.push({ id: "half-empty", quote: q, label: "Google: half-empty title", finding: true, fix: HALF_EMPTY_FIX,
      text: `The title ${atStart ? "starts" : "ends"} with a separator ("${q}"), as if part of it is missing.` });
  } else if (isDeeperPage(onpage) && names.some((n) => foldText(n) === foldText(start))) {
    const q = quote(start);
    causes.push({ id: "only-site-name", quote: q, label: "Needle's reading of a half-empty title", finding: true, fix: HALF_EMPTY_FIX,
      text: `On a page that isn't the home page, the title is only the site name ("${q}").` });
  }
  const same = sameTitle?.same?.length || 0;
  if (same >= 2) {
    causes.push({ id: "boilerplate", label: "Google: repeated boilerplate", finding: true, fix: "Give each page its own title that says what is on it.",
      text: `${same} other pages you audited on this site in the last 90 days have exactly this title.` });
  }
  const h1s = new Set((onpage.headings || []).filter((h) => h.level === 1 && !h.hidden).map((h) => foldText(head(h.text))).filter(Boolean));
  if (h1s.size >= 2) {
    causes.push({ id: "no-main-title", label: "Google: no clear main title", finding: false,
      text: `The page has ${h1s.size} H1 headings with different text, so it isn't clear which one is the main title.` });
  }
  return causes;
}

/** Google's best practices the title doesn't follow: information, never a cause. */
function practicesOf(title, names) {
  const practices = [];
  for (const name of names) {
    if ([...name].length < 2) continue;
    const n = occurrences(head(title), name);
    if (n >= 2) {
      const q = quote(name);
      practices.push({ id: "site-name-twice", quote: q, label: "Google best practice: brand your titles concisely",
        text: `The site name "${q}" appears ${n} times in the title.` });
      break;
    }
  }
  const seen = new Set();
  const siteNames = new Set(names.map(foldText));
  for (const part of titleParts(title)) {
    const key = foldText(part);
    if (keyWords(part).length < 2 || siteNames.has(key)) continue;
    if (seen.has(key)) {
      const q = quote(titleParts(title).find((p) => foldText(p) === key));
      practices.push({ id: "repeated-part", quote: q, label: "Google best practice: avoid repeating words", text: `The title repeats "${q}".` });
      break;
    }
    seen.add(key);
  }
  return practices;
}

/** Google's duplication of the site name: information, never a cause. Not when the title holds nothing else. */
function notesOf(title, names) {
  const siteNames = new Set(names.map(foldText));
  if (siteNames.has(foldText(head(title))) || titleParts(title).every((p) => siteNames.has(foldText(p)))) return [];
  const name = names.find((n) => [...n].length >= 2 && occurrences(head(title), n) > 0);
  if (!name) return [];
  const q = quote(name);
  return [{ id: "site-name-dropped", quote: q, label: "Google: duplication of the site name",
    text: `The site name "${q}" is in the title. If it's the site name of a whole domain, Google may leave it out of the title link, as the result already shows it.` }];
}

/** The page's main H1, as Google may read it: the first visible H1 that has text ("" without one). */
const mainH1 = (onpage) => (onpage.headings || []).find((h) => h.level === 1 && !h.hidden && String(h.text || "").trim())?.text || "";

/** Text Google may use instead: the first visible H1 and og:title, when they differ from the title. */
function candidatesOf(title, onpage) {
  const own = foldText(head(title));
  return [["H1", mainH1(onpage)], ["og:title", onpage.og?.title]]
    .map(([label, text]) => [label, head(text).trim()])
    .filter(([, text]) => text && foldText(text) !== own)
    .map(([label, text]) => ({ label, text: quote(text) }));
}

/**
 * Microsoft's advice that the title, H1 and description agree, read as key words they share. The site
 * name doesn't count as a shared word. Text without spaces between words can't be read this way.
 * @param {{title: string, h1: string, description: string, siteNames?: string[]}} texts
 * @returns {{status: "agree"|"different"|"unchecked", shared: string[], reason: string}}
 */
export function topicAgreement({ title, h1, description, siteNames = [] }) {
  const [t, h, d] = [title, h1, description].map((x) => head(x));
  const unchecked = (reason) => ({ status: "unchecked", shared: [], reason });
  if ([t, h, d].some(hasNoSpaces)) return unchecked("text without spaces between words (Japanese, Chinese, Thai…)");
  if (!h.trim()) return unchecked("no H1");
  if (!d.trim()) return unchecked("no description");
  if (!keyWords(t).length) return unchecked("the title has no words to compare");
  const without = siteNames.filter(Boolean);
  const titleWords = keyWords(t, { without });
  if (!titleWords.length) return unchecked("the title has no words besides the site name");
  if (!keyWords(h).length) return unchecked("the H1 has no words to compare");
  if (!keyWords(d).length) return unchecked("the description has no words to compare");
  const h1Words = keyWords(h, { without });
  const shared = [];
  for (const w of sharedKeyWords(titleWords, h1Words)) if (!shared.some((s) => sameKeyWord(s, w))) shared.push(w);
  if (!shared.length) return { status: "different", shared: [], reason: "The H1 shares no words with the title." };
  if (!sharedKeyWords(keyWords(d, { without }), [...titleWords, ...h1Words]).length) {
    return { status: "different", shared: [], reason: "The description shares no words with the title or the H1." };
  }
  // A "word" can be a long run of letters: each is quoted as any page text is.
  return { status: "agree", shared: shared.slice(0, SHARED_SHOWN).map((w) => quote(w)), reason: "" };
}

// A snapshot key longer than snapText keeps ends in "… (N characters, fingerprint)": the address before it is its start only.
const CUT_KEY = /… \(\d+ characters, [0-9a-z]+\)$/;
/** http and https copies of a path are one page. */
const httpsOf = (address) => String(address).replace(/^http:/i, "https:");
/** One key per page: without tracking parameters (Google's click parameters too), the trailing slash or the scheme. "" when it can't be read. */
const pageKey = (address) => httpsOf(urlKey(withoutTracking(address)));

/**
 * Other pages of this site, audited on this device in the last 90 days, with exactly this title. They come
 * from the snapshots "Changed since your audit" keeps (lib/changes.js), read once per audit. Each page counts
 * once, by its newest audit: its campaign, trailing-slash and http spellings are the same page, and so are
 * this page's. A page counts when Google would index it as itself: no error status, not noindex (by meta
 * robots or X-Robots-Tag; a noindex for Bing only doesn't count), and with no canonical to another URL.
 * When this page's own canonical points to another URL, its title is that page's matter: the check is skipped.
 * Shortcut: an address longer than 200 code points is kept cut short, so a page whose cut address starts
 * this page's address is taken for this page.
 * @param {Record<string, {snap?: Object, ts?: number, seen?: number}>} snapshots - as chrome.storage.local keeps them
 * @param {{url: string, title: string, canonical?: string, now: number|Date}} page - url as the snapshots key it (pageId)
 * @returns {{audited: number, same: string[]} | {skipped: "canonical"}}
 */
export function sameTitlePages(snapshots, { url, title, canonical = "", now }) {
  const at = +now;
  const self = pageKey(url);
  if (String(canonical || "").trim()) {
    let own = "";
    try { own = new URL(String(canonical).trim(), url).href; } catch {}
    if (pageKey(own) !== self) return { skipped: "canonical" };
  }
  let host;
  try { host = new URL(url).hostname; } catch { return { audited: 0, same: [] }; }
  const mine = String(title ?? "").trim() ? snapText(title) : null;
  // This page as the snapshots may hold it: its own key, and its spellings a cut address may start.
  const ownKey = snapText(url);
  const spellings = [url, withoutTracking(url), urlKey(withoutTracking(url))].map(httpsOf);
  const pages = new Map();
  for (const [key, entry] of Object.entries(snapshots && typeof snapshots === "object" ? snapshots : {})) {
    const snap = entry?.snap;
    if (!snap || typeof snap !== "object" || key === ownKey) continue;
    const cut = CUT_KEY.exec(key);
    const address = cut ? key.slice(0, cut.index) : key;
    let u;
    try { u = new URL(address); } catch { continue; }
    const page = pageKey(address);
    if (u.hostname !== host || page === self) continue;
    if (cut && spellings.some((s) => s.startsWith(httpsOf(address)))) continue;
    const when = entry.seen || entry.ts;
    if (typeof when !== "number" || at - when > SAME_TITLE_DAYS * DAY) continue;
    if (!pages.has(page) || when > pages.get(page).when) pages.set(page, { key, address, snap, when });
  }
  let audited = 0;
  const same = [];
  for (const { key, address, snap } of pages.values()) {
    if (typeof snap.status === "number" && snap.status >= 400) continue;
    if (robotsBlocksIndexing(String(snap.robots || ""), at) || robotsBlocksIndexing(String(snap.xRobotsTag || ""), at)) continue;
    const own = typeof snap.canonical === "string" ? snap.canonical.trim() : "";
    // A canonical kept cut short is the page's own when it is the same text as its key.
    if (own && own !== key && urlKey(withoutTracking(own), address) !== urlKey(withoutTracking(address))) continue;
    audited++;
    if (mine !== null && snap.title === mine) same.push(key);
  }
  return { audited, same };
}

/**
 * The whole "Title in Google" block: null without a title (title-missing covers that).
 * @param {{onpage: Object, siteName?: {websiteName: string, alternateNames: string[], ogSiteName: string},
 *   sameTitle?: {audited: number, same: string[]} | {skipped: string} | {unchecked: string} | null}} input
 * @returns {null | {rewrite: boolean, causes: Array, practices: Array, notes: Array, siteNameKnown: boolean, candidates: Array,
 *   agreement: Object, sameTitle: Object|null, host: string}} host: as people read it (not punycode)
 */
export function titleRewriteRisk({ onpage, siteName = siteNameSignals(onpage), sameTitle = null }) {
  const title = String(onpage?.title ?? "");
  if (!title.trim()) return null;
  // The site name as the page declares it; alternate names only help tell it apart in the agreement row.
  const names = [...new Set([siteName.websiteName, siteName.ogSiteName].filter(Boolean))];
  const causes = causesOf(title, onpage, names, sameTitle);
  let host = "";
  try { host = readableHost(new URL(onpage.url).hostname); } catch {}
  return {
    rewrite: causes.length > 0,
    causes,
    practices: practicesOf(title, names),
    notes: notesOf(title, names),
    siteNameKnown: names.length > 0,
    candidates: candidatesOf(title, onpage),
    agreement: topicAgreement({ title, h1: mainH1(onpage), description: onpage.description || "", siteNames: [...names, ...siteName.alternateNames] }),
    sameTitle,
    host
  };
}

/** Why Google may replace the title link: the same words in the finding, the block and the docs. */
const WHY = "Google may replace a title link when it finds an issue it documents, such as a half-empty title or the same boilerplate title on several pages.";

// Bidi controls (embeddings, overrides, isolates and marks): an example is one line of Needle's text, with
// no <bdi> around the quote, so a U+202E in the title would show Needle's words after it reversed. Shown
// escaped, as lib/ai-verdict.js shows them in a robots.txt rule.
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/** A cause's sentence with its quote's bidi controls escaped (the block shows the quote in <bdi> instead). */
function quotedSafe(c) {
  if (!c.quote) return c.text;
  return c.text.replace(`"${c.quote}"`, () => `"${c.quote.replace(BIDI_CONTROLS, (ch) => encodeURIComponent(ch))}"`);
}

/**
 * The title-rewrite finding, from the causes that no other finding covers: a half-empty title and repeated
 * boilerplate (no clear main title is h1-multiple's). One finding, each cause with its source as an example.
 * @param {{titleLink?: Object|null}} input - collectFindings' input
 * @returns {Array<Object>}
 */
export function titleLinkFindings({ titleLink }) {
  const causes = (titleLink?.causes || []).filter((c) => c.finding);
  if (!causes.length) return [];
  return [{ id: "title-rewrite", severity: "low", area: "Content", title: "Google may show a different title", why: WHY,
    fix: causes[0].fix, examples: causes.map((c) => `${quotedSafe(c)} (${c.label})`) }];
}
