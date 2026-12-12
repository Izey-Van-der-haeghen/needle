import { countWords } from "./words.js";
import { flattenJsonLd, bareType, MAX_SCHEMA_DEPTH } from "./schema-validator.js";
import { serverIndexingTags, withoutNoscript, extractWordCount } from "./technical.js";
import { serverBase, metaRefreshChromeRuns } from "./crawler-view.js";

/**
 * Parse a competitor page's HTML with DOMParser. Runs in the popup, and in
 * unit tests through jsdom.
 *
 * @param {string} html
 * @param {string} baseUrl
 * @param {typeof DOMParser} [DOMParserImpl] - optional injectable parser for tests
 * @returns {Object} structured snapshot of the page
 */
export function parseCompetitorHtml(html, baseUrl, DOMParserImpl) {
  const Parser = DOMParserImpl || (typeof DOMParser !== "undefined" ? DOMParser : null);
  if (!Parser) throw new Error("DOMParser unavailable in this context");
  const doc = new Parser().parseFromString(html, "text/html");
  // DOMParser parses with scripting off, so <noscript> fallbacks (lazy-load twins,
  // tracking pixels) become elements; a browser with JavaScript ignores them.
  doc.querySelectorAll("noscript").forEach(n => n.remove());

  const title = (doc.title || "").trim();
  const description = doc.querySelector('meta[name="description" i]')?.getAttribute("content")?.trim() || "";
  // As the server check reads them (and as content.js does): robots first, then googlebot and Bing's tags.
  const { robots, canonical } = serverIndexingTags(html, baseUrl);
  // As content.js reads it: a lang of only spaces names no language.
  const lang = (doc.documentElement.getAttribute("lang") || "").trim();

  const h1Nodes = Array.from(doc.querySelectorAll("h1"));
  // Read H1s the way content.js does: no hidden parts, and a logo heading by its text alternative.
  const alt = (h) => h.getAttribute("aria-label")?.trim() || Array.from(h.querySelectorAll('img[alt], svg[aria-label], [role="img"][aria-label], svg > title'), (el) => (el.matches("svg > title") ? el.textContent : el.getAttribute(el.matches("img") ? "alt" : "aria-label"))?.trim()).find(Boolean) || "";
  const alts = h1Nodes.map(alt);
  doc.querySelectorAll("h1 style, h1 title, h1 script, h1 [hidden]:not([hidden='until-found' i])").forEach(n => n.remove());
  doc.querySelectorAll("h1 br").forEach(br => br.replaceWith(" "));
  const h1s = h1Nodes.map((h, i) => (h.textContent || "").replace(/[ \t\n\f\r]+/g, " ").trim() || alts[i]).filter(Boolean);
  const h2Count = doc.querySelectorAll("h2").length;
  const h3Count = doc.querySelectorAll("h3").length;

  const links = doc.querySelectorAll("a[href]").length;
  const imgEls = doc.querySelectorAll("img");
  const images = imgEls.length;
  // Same rule as the current page: an image without an alt attribute (empty alt is decorative, so fine).
  const imagesWithAlt = Array.from(imgEls).filter(i => i.hasAttribute("alt")).length;

  // The same nodes content.js reads from each block (flattenJsonLd), so both columns compare alike.
  const schemaTypes = new Set();
  doc.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
    const text = (s.textContent || "").trim();
    if (!text) return;
    try {
      flattenJsonLd(JSON.parse(text)).forEach(it => {
        // "https://schema.org/Product" and "Product" are the same type on two sites.
        [].concat(it["@type"] || []).forEach(x => { if (typeof x === "string" && bareType(x)) schemaTypes.add(bareType(x)); });
      });
    } catch {}
  });

  doc.querySelectorAll("script, style, noscript").forEach(n => n.remove());
  const text = (doc.body?.textContent || "").replace(/\s+/g, " ").trim();
  const wordCount = countWords(text);

  return {
    url: baseUrl,
    title,
    description,
    canonical,
    robots,
    lang,
    h1s,
    h1Count: h1s.length,
    h2Count,
    h3Count,
    links,
    images,
    imagesWithoutAlt: images - imagesWithAlt,
    schemaTypes: [...schemaTypes],
    wordCount
  };
}

/**
 * The JSON-LD of a parsed document as content.js reads it: each block's nodes (flattenJsonLd) as
 * {type, raw}, and a block that can't be read, or is nested deeper than MAX_SCHEMA_DEPTH, as
 * {type: "Invalid JSON", raw: {error, text}}. The depth is measured with a stack, so a hostile block
 * can't overflow it. A port of content.js's reader (it can't import): change both together.
 * @param {Document} doc
 * @returns {Array<{type: string, raw: Object}>}
 */
function jsonLdBlocks(doc) {
  const nestedTooDeep = (value) => {
    const stack = value && typeof value === "object" ? [[value, 1]] : [];
    while (stack.length) {
      const [node, depth] = stack.pop();
      if (depth > MAX_SCHEMA_DEPTH) return true;
      for (const v of Object.values(node)) if (v && typeof v === "object") stack.push([v, depth + 1]);
    }
    return false;
  };
  return Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).flatMap((s) => {
    const text = (s.textContent || "").trim();
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      if (nestedTooDeep(parsed)) throw new Error(`Nested more than ${MAX_SCHEMA_DEPTH} levels deep`);
      return flattenJsonLd(parsed).map((item) => ({
        type: item["@type"] ? (Array.isArray(item["@type"]) ? item["@type"].join(", ") : item["@type"]) : "Unknown",
        raw: item
      }));
    } catch (e) {
      return [{ type: "Invalid JSON", raw: { error: e.message, text: (s.textContent || "").slice(0, 200) } }];
    }
  });
}

/** What content.js's cleanText removes from a heading before reading its text. */
const NOT_HEADING_TEXT = "script, style, noscript, template, title, [data-needle-inserted], [hidden]:not([hidden='until-found' i])";
/** A heading's text is read up to here, a run of white space as one character (it is cut to 200 characters). */
const HEADING_READ_MAX = 4096;
/** And at most this much of a heading's source text is looked at, white space included. */
const HEADING_SCAN_MAX = 65536;
/** ASCII white space, which content.js's cleanText collapses (a no-break space stays). */
const WHITE_SPACE = /[ \t\n\f\r]+/g;

/**
 * What the rules for one page read, from the HTML the server sends, in the shape of content.js's
 * analyzeOnpage (only the fields those rules read). The list of pages in Compare (lib/url-list.js)
 * runs collectFindings on it; tests/url-list-parity-1.1.0.test.js holds both readers to the same answers.
 *  - <noscript> is removed before parsing (withoutNoscript): DOMParser parses with scripting off, and a
 *    <noscript><img> in <head> would end the head early.
 *  - Addresses resolve against an http(s) <base href>, else the page: never doc.baseURI, which in the
 *    popup is the extension's own address.
 *  - The canonical is the first one in the parsed <head> (review M1): an element not allowed in <head>
 *    ends it, so a canonical after it counts as outside.
 *  - A heading is hidden by [hidden], or by an inline display:none or visibility:hidden on it or an
 *    ancestor (review M3); never by aria-hidden, as in content.js. Stylesheets aren't applied: a heading
 *    hidden by one counts as shown (divergence D1, pinned by test 24).
 *  - Images and links stay empty and the main text unmeasured: those rules need the page drawn.
 *  - refresh is the server view's meta refresh (lib/crawler-view.js metaRefreshChromeRuns), which On-page's server
 *    check keeps in tech.raw.view: lib/url-list.js rowFor puts it there, for meta-refresh and meta-refresh-reload.
 * Nothing in a DOMParser document loads (probe U1), so a hostile page can't make the popup fetch.
 * @param {string} html
 * @param {string} url - the page's final address
 * @param {typeof DOMParser} [DOMParserImpl] - an injectable parser for tests
 * @returns {Object}
 */
export function serverOnpage(html, url, DOMParserImpl) {
  const Parser = DOMParserImpl || (typeof DOMParser !== "undefined" ? DOMParser : null);
  if (!Parser) throw new Error("DOMParser unavailable in this context");
  const source = String(html || "");
  const doc = new Parser().parseFromString(withoutNoscript(source), "text/html");
  const $$ = (sel) => Array.from(doc.querySelectorAll(sel));

  let base = url;
  const baseHref = doc.querySelector("base[href]")?.getAttribute("href");
  if (baseHref) {
    try {
      const b = new URL(baseHref, url);
      if (b.protocol === "http:" || b.protocol === "https:") base = b.href;
    } catch { /* an unreadable <base href> is ignored, as browsers do */ }
  }
  const resolve = (raw) => { try { return new URL(raw, base).href; } catch { return raw || ""; } };

  const getMeta = (name) => {
    const el = doc.querySelector(`meta[name="${name}" i]`) || doc.querySelector(`meta[property="${name}"]`);
    return (el?.getAttribute("content") || "").replace(/[ \t\n\f\r]+/g, " ").trim();
  };
  // content.js's cleanText, headingAlt and isHidden, without computed style. cleanText reads the same text
  // (without the elements content.js removes, a <br> as a space) by walking the heading instead of copying
  // it. It collapses white space as it goes and stops after HEADING_READ_MAX characters of that text, or
  // HEADING_SCAN_MAX of source: a heading's text is cut to 200 characters, and a hostile page can nest
  // hundreds of headings around megabytes of text. Indented markup before the words (a pretty-printed SVG,
  // nested spans) counts once; words after more than 65,536 characters of white space are not read.
  const cleanText = (el) => {
    let t = "";
    let scanned = 0;
    const add = (raw) => {
      const s = raw.replace(WHITE_SPACE, " ");
      t += (t.endsWith(" ") && s.startsWith(" ") ? s.slice(1) : s).slice(0, HEADING_READ_MAX - t.length);
    };
    const walk = (node) => {
      for (let c = node.firstChild; c && t.length < HEADING_READ_MAX && scanned < HEADING_SCAN_MAX; c = c.nextSibling) {
        if (c.nodeType === 3) {
          const raw = c.data.slice(0, HEADING_SCAN_MAX - scanned);
          scanned += raw.length;
          add(raw);
        } else if (c.nodeType === 1 && !c.matches(NOT_HEADING_TEXT)) {
          if (c.localName === "br") add(" ");
          else walk(c);
        }
      }
    };
    walk(el);
    return t.trim();
  };
  const headingAlt = (h) => {
    const label = h.getAttribute("aria-label")?.trim();
    if (label) return label;
    for (const el of h.querySelectorAll('img[alt], svg[aria-label], [role="img"][aria-label], svg > title')) {
      const t = (el.matches("svg > title") ? el.textContent : el.getAttribute(el.matches("img") ? "alt" : "aria-label"))?.trim();
      if (t) return t;
    }
    return "";
  };
  const isHidden = (el) => {
    if (el.closest("[hidden]")) return true;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.style && (n.style.display === "none" || n.style.visibility === "hidden")) return true;
    }
    return false;
  };
  const headings = $$("h1, h2, h3, h4, h5, h6").map((h) => ({
    level: parseInt(h.tagName.slice(1), 10),
    text: Array.from(cleanText(h) || headingAlt(h)).slice(0, 200).join(""),
    hidden: isHidden(h)
  }));

  const hreflangEls = $$('link[rel~="alternate"][hreflang]');
  const canonicalEls = $$('link[rel~="canonical"]');
  const headCanonical = canonicalEls.find((l) => l.closest("head"));

  // http: resources on an https: page, as content.js's findMixedContent.
  const mixedContent = [];
  if (/^https:/i.test(url)) {
    const sel = "img[src], script[src], iframe[src], video[src], audio[src], source[src], link[rel~='stylesheet'][href], embed[src], object[data]";
    for (const el of doc.querySelectorAll(sel)) {
      const raw = el.getAttribute("src") || el.getAttribute("href") || el.getAttribute("data") || "";
      if (/^http:\/\//i.test(raw.trim()) || (raw && !/^[a-z]+:/i.test(raw) && base.startsWith("http:"))) {
        mixedContent.push({ tag: el.tagName.toLowerCase(), url: resolve(raw) });
        if (mixedContent.length >= 20) break;
      }
    }
  }

  return {
    url,
    contentType: "text/html",
    title: doc.title || "",
    description: getMeta("description"),
    descriptionOutsideHead: !!doc.querySelector('meta[name="description" i]') && !doc.querySelector('head meta[name="description" i]'),
    canonical: headCanonical?.getAttribute("href") ? resolve(headCanonical.getAttribute("href")) : "",
    canonicalOutsideHead: canonicalEls.some((l) => !l.closest("head")),
    canonicalDistinct: new Set(canonicalEls.filter((l) => l.closest("head")).map((l) => resolve(l.getAttribute("href") || "").split("#")[0])).size,
    // As content.js reads them: robots, then googlebot, then bingbot and msnbot under their own names.
    robots: [
      ...$$('meta[name="robots" i]').map((m) => m.getAttribute("content")?.trim()),
      ...$$('meta[name="googlebot" i]').map((m) => m.getAttribute("content")?.trim()).filter(Boolean).map((c) => `googlebot: ${c}`),
      ...$$('meta[name="bingbot" i], meta[name="msnbot" i]').map((m) => [m.getAttribute("name").toLowerCase(), m.getAttribute("content")?.trim()])
        .filter(([, c]) => c).map(([n, c]) => `${n}: ${c}`)
    ].filter(Boolean).join(", "),
    lang: (doc.documentElement.getAttribute("lang") || "").trim(),
    viewport: getMeta("viewport"),
    og: {
      title: getMeta("og:title"),
      description: getMeta("og:description"),
      image: getMeta("og:image") ? resolve(getMeta("og:image")) : "",
      type: getMeta("og:type"),
      url: getMeta("og:url"),
      siteName: getMeta("og:site_name")
    },
    headings,
    hreflang: hreflangEls.filter((l) => l.closest("head")).map((l) => ({ lang: l.getAttribute("hreflang"), href: l.getAttribute("href") })),
    hreflangOutsideHead: hreflangEls.filter((l) => !l.closest("head")).length,
    schema: jsonLdBlocks(doc),
    microdataTypes: [],
    wordCount: extractWordCount(source),
    mainContentWordCount: null,
    mixedContent,
    links: { details: [] },
    images: [],
    refresh: metaRefreshChromeRuns(doc.querySelectorAll("meta[http-equiv]"), url, serverBase(doc, url))
  };
}
