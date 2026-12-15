// X1 "What crawlers without JavaScript get" (notes/design-1.1.0/crawler-view.md 2, trimmed by its review's
// "Scope"): the server HTML read as a crawler that doesn't run JavaScript reads it, against the page in the
// tab. Pure functions; the DOM only through the DOMParser they are given (the popup's). A DOMParser document
// is inert: no script runs, nothing loads. Its base URL is the popup's own address, so every link is
// resolved here against the page's address, never read from a.href.
import { flattenJsonLd, bareType } from "./schema-validator.js";
import { withoutTracking } from "./urls.js";
import { parseRefresh, samePage, onlyScrolls, serverRefresh, refreshChromeRuns, REFRESH_URL_MAX } from "./technical.js";
import { checkTurnedAway } from "./popup-compute.js";

/** Text kept of the server HTML, in characters (code points). */
export const SERVER_TEXT_MAX = 20000;
/** Headings kept; with more in the server HTML, only their number is compared. */
export const SERVER_HEADINGS_MAX = 100;
/** Distinct link addresses kept, as fingerprints; with more, links aren't compared. */
export const SERVER_LINK_KEYS_MAX = 2000;
/** Links read at most. */
const SERVER_LINKS_READ_MAX = 10000;
const HEADING_TEXT_MAX = 200;
/** Different JSON-LD types kept, each with its number of nodes; with more, types aren't compared. */
const TYPES_MAX = 50;
const TYPE_MAX = 100;
const JSONLD_MAX_DEPTH = 64;
const HTML_NS = "http://www.w3.org/1999/xhtml";
/** U+FFFD, what a decoder writes for bytes it can't read. */
const FFFD = "\uFFFD";

/**
 * What the server HTML has when JavaScript doesn't run: no page string longer than its cap, no link address.
 * @typedef {Object} ServerView
 * @property {string} text - the body's text in blocks, one per line; at most SERVER_TEXT_MAX characters
 * @property {boolean} textCut - there was more text
 * @property {Array<{level: number, text: string}>} headings - the first SERVER_HEADINGS_MAX, each cut at 200 characters
 * @property {number} headingCount - all h1-h6 outside <noscript>
 * @property {string[]} linkKeys - fingerprints of each distinct link address (lib/crawler-view.js linkKey); at most 2,000
 * @property {number} linkCount - <a href> that don't start with "#" (stops past 10,000)
 * @property {boolean} linksCut - more than 2,000 addresses or 10,000 links: links aren't compared
 * @property {Array<{name: string, count: number}>} types - each JSON-LD @type, bare and cut at 100 characters, with
 *   the number of nodes that have it; at most 50 types
 * @property {boolean} typesCut - more than 50 different types: types aren't compared
 * @property {number} invalidJsonLd - JSON-LD blocks that don't parse
 * @property {{delay: number, url: string, self: boolean, scroll?: true}|null} refresh - the meta refresh Chrome runs
 *   (metaRefreshChromeRuns); url cut at 2,000 characters, self (and scroll: only to a #fragment of this page) read
 *   from the whole address
 * @property {{delay: number, url: string, self: boolean, scroll?: true}|null} refreshNoscript - without one outside <noscript>,
 *   the one inside that a browser without JavaScript runs: browsers that run JavaScript ignore it, crawlers that
 *   don't may follow it
 * @property {boolean} truncated - the server HTML was longer than Needle reads
 * @property {boolean} garbled - a heading or a link address holds U+FFFD, the parts that are compared: a character
 *   set Needle couldn't read (in the body text alone it may be the page's own character)
 * @property {number} [parseMs] - how long the popup took to read it
 */

// Read as content.js reads the page in the tab (cleanText, headingAlt, the schema list), so the same HTML
// gives the same lists on both sides (tests/crawler-view-content-1.1.0.test.js).
const SKIPPED = new Set(["script", "style", "template", "title", "svg", "iframe", "object"]);
const BLOCKS = new Set(["address", "article", "aside", "blockquote", "dd", "details", "dialog", "div", "dl", "dt", "fieldset",
  "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p",
  "pre", "section", "summary", "table", "tr", "td", "th", "ul"]);
const SPACES = /[\t\n\f\r ]+/g;
const asciiLower = (s) => String(s).replace(/[A-Z]/g, (c) => c.toLowerCase());
/** At most n characters (code points) of s, slicing first so a huge string is never split whole. */
const codePoints = (s, n) => Array.from(String(s ?? "").slice(0, 2 * n)).slice(0, n).join("");

/** A 32-bit FNV-1a fingerprint in base 36: it tells addresses apart, and keeps no page string. */
function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** A link address's key: without #fragment and tracking parameters (m4), fingerprinted. */
const linkKey = (href) => fnv(withoutTracking(String(href ?? "")));

/** The type names of one JSON-LD node's @type, as the tab lists them ("A, B" for an array), bare and cut. */
function typeNames(type) {
  return String(type ?? "").split(", ").map((t) => codePoints(bareType(t.slice(0, 4 * TYPE_MAX)), TYPE_MAX))
    .filter((t) => t && t !== "Unknown" && t !== "Invalid JSON");
}
const nodeType = (item) => (item["@type"] ? (Array.isArray(item["@type"]) ? item["@type"].join(", ") : item["@type"]) : "Unknown");

/** Nested deeper than content.js reads: the tab lists such a block as invalid. */
function nestedTooDeep(value) {
  const stack = value && typeof value === "object" ? [[value, 1]] : [];
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (depth > JSONLD_MAX_DEPTH) return true;
    for (const v of Object.values(node)) if (v && typeof v === "object") stack.push([v, depth + 1]);
  }
  return false;
}

const HEADING_SKIP = "script, style, noscript, template, title, [hidden]:not([hidden='until-found' i])";

/**
 * A heading's text as content.js's cleanText reads it, else its text alternative (headingAlt). Its text
 * nodes are read in place, in order, until there is enough: a heading can hold the whole page (headings
 * nested in headings), and a copy of each one grew with the square of the page.
 */
function headingText(h) {
  let text = "";
  const add = (s) => {
    let t = s.replace(SPACES, " ");
    if (!text) t = t.trimStart();
    else if (t[0] === " " && text.endsWith(" ")) t = t.slice(1);
    text += t;
  };
  const enough = () => text.length >= 4 * HEADING_TEXT_MAX;
  let node = h.firstChild;
  while (node && !enough()) {
    let inside = false;
    if (node.nodeType === 3) {
      for (let i = 0; i < node.data.length && !enough(); i += 4096) add(node.data.slice(i, i + 4096));
    } else if (node.nodeType === 1 && !node.matches(HEADING_SKIP)) {
      if (node.localName === "br") add(" ");
      else inside = !!node.firstChild;
    }
    if (inside) { node = node.firstChild; continue; }
    while (node !== h && !node.nextSibling) node = node.parentNode;
    node = node === h ? null : node.nextSibling;
  }
  text = text.trim();
  if (text) return codePoints(text, HEADING_TEXT_MAX);
  const label = h.getAttribute("aria-label")?.trim();
  if (label) return codePoints(label, HEADING_TEXT_MAX);
  for (const el of h.querySelectorAll('img[alt], svg[aria-label], [role="img"][aria-label], svg > title')) {
    const t = (el.matches("svg > title") ? el.textContent : el.getAttribute(el.matches("img") ? "alt" : "aria-label"))?.trim();
    if (t) return codePoints(t, HEADING_TEXT_MAX);
  }
  return "";
}

/** The body's text in blocks: a line break around each block element and at <br>. No recursion. */
function blockText(body) {
  if (!body) return { text: "", cut: false };
  const out = [];
  let room = 2 * SERVER_TEXT_MAX;
  let stopped = false;
  const stack = [[body, false]];
  while (stack.length) {
    if (room <= 0) { stopped = true; break; }
    const [node, closing] = stack.pop();
    if (closing) { out.push("\n"); continue; }
    if (node.nodeType === 3) {
      const t = node.data.slice(0, room).replace(SPACES, " ");
      out.push(t);
      room -= t.length;
      continue;
    }
    if (node.nodeType !== 1) continue;
    const name = node.localName;
    if (SKIPPED.has(name)) continue;
    if (name === "br") { out.push("\n"); continue; }
    if (BLOCKS.has(name)) { out.push("\n"); stack.push([node, true]); }
    for (let c = node.lastChild; c; c = c.previousSibling) stack.push([c, false]);
  }
  const lines = out.join("").split("\n").map((l) => l.replace(/^ +| +$/g, "")).filter(Boolean).join("\n");
  const text = codePoints(lines, SERVER_TEXT_MAX);
  return { text, cut: stopped || text.length < lines.length };
}

/**
 * The address the server HTML's addresses resolve against: the first <base href> anywhere, as in the tab (m3),
 * else the page's own.
 * @param {Document} doc - a DOMParser document
 * @param {string} finalUrl
 * @returns {string}
 */
export function serverBase(doc, finalUrl) {
  const baseHref = doc.querySelector("base[href]")?.getAttribute("href");
  if (baseHref != null) try { return new URL(baseHref, finalUrl).href; } catch {}
  return finalUrl;
}

/** Each <meta http-equiv="refresh"> among these, parsed against its base; null for one that sets nothing (m7). */
function* metaRefreshes(metas, finalUrl, base) {
  for (const m of metas) {
    if (m.namespaceURI !== HTML_NS || asciiLower(m.getAttribute("http-equiv")) !== "refresh") continue;
    const content = m.getAttribute("content");
    yield content ? parseRefresh(content, finalUrl, typeof base === "function" ? base(m) : base) : null;
  }
}

/**
 * The meta refresh Chrome runs among these <meta> elements, in document order (lib/technical.js
 * refreshChromeRuns): the soonest valid one, and at the same delay the later one. An invalid one, or one to a
 * javascript: address, sets nothing (m7). Its address is cut at REFRESH_URL_MAX; self (and scroll: only to a
 * #fragment of the page) are read from the whole address. The server view reads it here, and so do the list
 * of pages (lib/parse-competitor.js serverOnpage), the release check and the home check, so a page gets the
 * same refresh, and the same finding, in each.
 * @param {Iterable<Element>} metas
 * @param {string} finalUrl - the page's address
 * @param {string|((meta: Element) => string)} base - serverBase's, or the base each tag resolves against
 * @returns {{delay: number, url: string, self: boolean, scroll?: true}|null}
 */
export function metaRefreshChromeRuns(metas, finalUrl, base) {
  const r = refreshChromeRuns(metaRefreshes(metas, finalUrl, base));
  return r && { delay: r.delay, url: codePoints(r.url, REFRESH_URL_MAX), self: samePage(r.url, finalUrl), ...(onlyScrolls(r.url, finalUrl) ? { scroll: true } : {}) };
}

/**
 * The server HTML as a crawler that doesn't run JavaScript reads it. Built once per server check, in the
 * popup (which has a DOMParser), and saved with it.
 * @param {string} html - the HTML the server sent
 * @param {string} finalUrl - its address, after redirects
 * @param {{truncated?: boolean, DOMParserImpl?: typeof DOMParser|null}} [opts] - truncated: the HTML was cut
 *   at Needle's limit (raw.truncated)
 * @returns {ServerView|null} null without a DOMParser, or when it fails
 */
export function serverView(html, finalUrl, { truncated = false, DOMParserImpl = globalThis.DOMParser } = {}) {
  if (typeof DOMParserImpl !== "function") return null;
  try {
    const doc = new DOMParserImpl().parseFromString(String(html ?? ""), "text/html");
    // Scripting is off in a DOMParser document, so <noscript> holds elements; a browser with JavaScript
    // ignores them, and so does content.js. The first <base href> anywhere is the base, as in the tab (m3).
    // Their refresh tags are kept apart first, for the row that shows them.
    const noscriptRefreshes = [...doc.querySelectorAll("noscript meta[http-equiv]")];
    doc.querySelectorAll("noscript").forEach((n) => n.remove());
    const base = serverBase(doc, finalUrl);
    const refresh = metaRefreshChromeRuns(doc.querySelectorAll("meta[http-equiv]"), finalUrl, base);
    const refreshNoscript = refresh ? null : metaRefreshChromeRuns(noscriptRefreshes, finalUrl, base);

    const { text, cut: textCut } = blockText(doc.body);

    const all = doc.querySelectorAll("h1, h2, h3, h4, h5, h6");
    const headings = [];
    for (let i = 0; i < all.length && i < SERVER_HEADINGS_MAX; i++) headings.push({ level: Number(all[i].localName[1]), text: headingText(all[i]) });

    const keys = new Set();
    let hrefGarbled = false;
    let linkCount = 0;
    let linksCut = false;
    for (const a of doc.querySelectorAll("a[href]")) {
      const raw = a.getAttribute("href") || "";
      if (raw.trim().startsWith("#")) continue;
      hrefGarbled ||= raw.includes(FFFD);
      if (++linkCount > SERVER_LINKS_READ_MAX) { linksCut = true; break; }
      let href = raw;
      try { href = new URL(raw, base).href; } catch {}
      const key = linkKey(href);
      if (keys.has(key)) continue;
      if (keys.size >= SERVER_LINK_KEYS_MAX) { linksCut = true; continue; }
      keys.add(key);
    }

    // Counted per type, so a page with many nodes of a few types compares exactly (a Product per tile).
    const types = new Map();
    let typesCut = false;
    let invalidJsonLd = 0;
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      const json = (s.textContent || "").trim();
      if (!json) continue;
      let nodes;
      try {
        const parsed = JSON.parse(json);
        if (nestedTooDeep(parsed)) throw new Error("too deep");
        nodes = flattenJsonLd(parsed);
      } catch { invalidJsonLd++; continue; }
      for (const item of nodes) {
        for (const t of typeNames(nodeType(item))) {
          if (types.has(t)) types.set(t, types.get(t) + 1);
          else if (types.size < TYPES_MAX) types.set(t, 1);
          else typesCut = true;
        }
      }
    }

    const garbled = hrefGarbled || headings.some((h) => h.text.includes(FFFD));
    return { text, textCut, headings, headingCount: all.length, linkKeys: [...keys], linkCount, linksCut,
      types: [...types].map(([name, count]) => ({ name, count })), typesCut, invalidJsonLd, refresh, refreshNoscript, truncated: !!truncated, garbled };
  } catch {
    return null;
  }
}

/**
 * Text as a key for matching: NFKC, lower case, only letters and digits. So it ignores differences such as
 * spacing between inline tags, punctuation, soft hyphens and zero-width characters (none is a letter or digit).
 * @param {string} s
 * @returns {string}
 */
export function textKey(s) {
  return String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * The server's words over the words after JavaScript, or null without words after JavaScript.
 * @param {{wordCount: number}} raw
 * @param {{wordCount: number}|null} rendered
 * @returns {number|null}
 */
export function jsShare(raw, rendered) {
  const after = rendered?.wordCount || 0;
  return after > 0 ? (raw?.wordCount || 0) / after : null;
}

const CUT = "not compared: the server HTML is longer than the 3 MB Needle reads";
const GARBLED = "not compared: Needle couldn't read the server HTML's character set";
const MANY_HEADINGS = "This page has more than 100 headings in the server HTML; Needle compares their number only.";
const MANY_ADDRESSES = "not compared: more than 2,000 link addresses";
const MANY_LINKS = "not compared: more than 10,000 links";
const MANY_TYPES = "not compared: more than 50 different JSON-LD types";

/**
 * Headings of the tab that the server HTML hasn't: first by level and text key as multisets, then a
 * leftover heading pairs with a leftover server heading of its level whose key contains its key. The tab
 * leaves out parts it doesn't draw (display:none), so its text can be part of the server's (M3).
 */
function addedHeadings(server, tab) {
  const byKey = new Map();
  const serverLeft = server.map((h) => ({ level: h.level, key: textKey(h.text), used: false }));
  for (const s of serverLeft) {
    const k = `${s.level}|${s.key}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(s);
  }
  const left = [];
  tab.forEach((h, index) => {
    const key = textKey(h.text);
    const match = byKey.get(`${h.level}|${key}`)?.find((s) => !s.used);
    if (match) match.used = true;
    else left.push({ index, level: h.level, text: h.text ?? "", key });
  });
  return left.filter((h) => {
    if (!h.key) return true;
    const pair = serverLeft.find((s) => !s.used && s.level === h.level && s.key.includes(h.key));
    if (pair) pair.used = true;
    return !pair;
  }).map(({ index, level, text }) => ({ index, level, text }));
}

/** How many times each name is in a list. */
function countsOf(list) {
  const counts = new Map();
  for (const x of list) counts.set(x, (counts.get(x) || 0) + 1);
  return counts;
}

/** a minus b, as multisets, in a's order; b as counts. */
function minus(a, b) {
  const left = new Map(b);
  return a.filter((x) => {
    const n = left.get(x) || 0;
    if (n) left.set(x, n - 1);
    return !n;
  });
}

/**
 * What the page in the tab has that the server HTML hasn't, per kind, or why a kind isn't compared.
 * @param {ServerView|null} view
 * @param {{title?: string, headings?: Array, links?: {details?: Array}, schema?: Array}|null} onpage - content.js's read of the tab
 * @returns {{headings: {comparable: boolean, reason?: string, added: Array<{index: number, level: number, text: string}>},
 *            links: {comparable: boolean, reason?: string, added: Array<{index: number, href: string, text: string, internal: boolean}>},
 *            types: {comparable: boolean, reason?: string, added: string[], removed: string[]}}|null}
 */
export function jsOnlyParts(view, onpage) {
  if (!view || !onpage) return null;
  const tabHeadings = onpage.headings || [];
  // U+FFFD in a server heading or link address and not in the tab's: a character set Needle couldn't read,
  // so accented headings and addresses differ (m2).
  const tabGarbled = [onpage.title, ...tabHeadings.map((h) => h.text)].some((t) => String(t ?? "").includes(FFFD))
    || (onpage.links?.details || []).some((l) => /%EF%BF%BD/i.test(String(l.href ?? "")));
  const garbled = view.garbled && !tabGarbled ? GARBLED : null;
  const cut = view.truncated ? CUT : null;
  const notCompared = (reason, more = {}) => ({ comparable: false, reason, added: [], ...more });

  const headingsWhy = cut || garbled || (view.headingCount > SERVER_HEADINGS_MAX ? MANY_HEADINGS : null);
  const headings = headingsWhy ? notCompared(headingsWhy) : { comparable: true, added: addedHeadings(view.headings, tabHeadings) };

  const linksWhy = cut || garbled || (view.linksCut ? (view.linkCount > SERVER_LINKS_READ_MAX ? MANY_LINKS : MANY_ADDRESSES) : null);
  let links;
  if (linksWhy) links = notCompared(linksWhy);
  else {
    const keys = new Set(view.linkKeys);
    // WordPress's toolbar is shown to a logged-in owner: its links are WordPress's, not the site's.
    links = { comparable: true, added: (onpage.links?.details || []).filter((l) => !l.toolbar && !keys.has(linkKey(l.href)))
      .map((l) => ({ index: l.index, href: l.href, text: l.text || "", internal: !!l.internal })) };
  }

  const tabTypes = (onpage.schema || []).flatMap((s) => typeNames(s.type));
  const typesWhy = cut || (view.typesCut ? MANY_TYPES : null);
  let types;
  if (typesWhy) types = notCompared(typesWhy, { removed: [] });
  else {
    const tabCounts = countsOf(tabTypes);
    types = { comparable: true, added: minus(tabTypes, view.types.map((t) => [t.name, t.count])),
      removed: view.types.flatMap((t) => Array(Math.max(0, t.count - (tabCounts.get(t.name) || 0))).fill(t.name)) };
  }
  return { headings, links, types };
}

/**
 * At most 5 type names, then "and N more": for a tag, a finding's why.
 * @param {string[]} types
 * @returns {string}
 */
export function typeList(types) {
  const names = [...new Set(types)];
  const shown = names.slice(0, 5);
  return names.length > 5 ? `${shown.join(", ")} and ${names.length - 5} more` : shown.join(", ");
}

/** The overlay marks at most this many elements (content.js highlightIssues). */
export const CRAWLER_SHOW_MAX = 200;

/**
 * The places "Show N on page" marks: the headings or links only after JavaScript, at most CRAWLER_SHOW_MAX.
 * @param {ReturnType<typeof jsOnlyParts>} parts
 * @param {"headings"|"links"} kind
 * @returns {Array<{kind: string, index: number}>}
 */
export function crawlerTargets(parts, kind) {
  const p = parts?.[kind];
  if (!p?.comparable) return [];
  return p.added.slice(0, CRAWLER_SHOW_MAX).map((x) => (kind === "headings"
    ? { kind: "heading", index: x.index, level: x.level, text: x.text }
    : { kind: "link", index: x.index, href: x.href }));
}

const NOT_COMPARED = (reason, sentence) => ({ compared: false, reason, sentence, label: "not compared", kind: "neutral", share: null });

/**
 * The card's one tag, or why there is nothing to compare. The tag reads the word share and the JSON-LD
 * types only (M5): consent banners and chat widgets add headings and links on most sites.
 * 70% is the js-content threshold; 90% is Needle's own and only picks good or info.
 * @param {Object} tech - analyzeTechnical's result
 * @param {{wordCount: number}|null} rendered - the page after JavaScript (GET_RENDERED)
 * @param {ReturnType<typeof jsOnlyParts>} parts
 * @returns {{compared: boolean, reason?: "challenge"|"redirect"|"status"|"refresh", sentence?: string, label: string,
 *            kind: "good"|"info"|"warn"|"neutral", share: number|null}}
 */
export function crawlerVerdict(tech, rendered, parts) {
  const status = tech?.status || 0;
  if (tech?.raw?.challenge) return NOT_COMPARED("challenge", "The server sent a bot check instead of this page, so there is nothing to compare. Crawlers may be shown it too.");
  // A 429 or 503 reached through a redirect: that redirect is part of the answer, not the page's (checkTurnedAway).
  if (tech?.redirected && !checkTurnedAway(tech)) return NOT_COMPARED("redirect", "This address redirects, so the server sent another page. Open the final address to compare.");
  if (status < 200 || status >= 300) {
    return NOT_COMPARED("status", status >= 400 ? `The server answered HTTP ${status}, so it sent an error page. There is nothing to compare.` : `The server answered HTTP ${status}, so there is nothing to compare.`);
  }
  const refresh = serverRefresh(tech);
  if (refresh?.delay === 0 && !refresh.scroll) return NOT_COMPARED("refresh", `The server sent a page that moves on at once (${refresh.from === "header" ? "Refresh header" : "meta refresh"}), so there is nothing to compare.`);
  const share = jsShare(tech.raw, rendered);
  if (share === null) return { compared: true, label: "no text to compare", kind: "neutral", share: null };
  if (share < 0.7) return { compared: true, label: "much of the text needs JavaScript", kind: "warn", share };
  if (share < 0.9 || parts?.types?.added?.length) return { compared: true, label: "partly built by JavaScript", kind: "info", share };
  return { compared: true, label: "mostly in the server HTML", kind: "good", share };
}

/**
 * Everything the card and the report draw: the verdict, the counts, and the lists when they compare.
 * @param {{tech: Object, rendered: Object|null, onpage: Object|null}} input
 */
export function crawlerModel({ tech, rendered, onpage }) {
  const view = tech?.raw?.view || null;
  const parts = jsOnlyParts(view, onpage);
  const verdict = crawlerVerdict(tech, rendered, parts);
  return { raw: tech?.raw || {}, rendered: rendered || {}, view, hasPage: !!onpage, verdict, parts: verdict.compared ? parts : null };
}
