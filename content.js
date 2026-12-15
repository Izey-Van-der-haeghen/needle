// Needle content script. Injected on demand (chrome.scripting, after the user
// opens the popup on this tab), never on every page. Injecting it twice into
// the same page is harmless: the guard below makes the second run a no-op.
(() => {
  if (globalThis.__needleContentLoaded) return;
  globalThis.__needleContentLoaded = true;
  // This document's own token: a reload gives a new document (and a new script), the page's own History API calls
  // keep this one. A view that sees the tab "loading" with no new address asks it, to tell the two apart.
  const DOC = Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join("");

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    try {
      switch (msg?.type) {
        case "ANALYZE_ONPAGE": sendResponse(analyzeOnpage()); break;
        case "GET_RENDERED": sendResponse(getRenderedSnapshot()); break;
        case "HIGHLIGHT": sendResponse(highlightElement(msg.target)); break;
        case "HIGHLIGHT_LINKS": sendResponse(highlightLinks(msg.filter || {})); break;
        case "UNHIGHLIGHT_LINKS": sendResponse(unhighlightLinks()); break;
        case "HIGHLIGHT_HEADINGS": sendResponse(highlightHeadings()); break;
        case "UNHIGHLIGHT_HEADINGS": sendResponse(unhighlightHeadings()); break;
        case "GET_MAIN_TEXT": sendResponse(getMainText()); break;
        case "HIGHLIGHT_ISSUES": sendResponse(highlightIssues(msg.items || [])); break;
        case "UNHIGHLIGHT_ISSUES": sendResponse(unhighlightIssues()); break;
        case "GET_VITALS": {
          // Right after the load, the read waits until the frames after it are in (vitalsSettleMs).
          const wait = vitalsSettleMs();
          if (!wait) { sendResponse(readVitals()); break; }
          setTimeout(() => {
            try { sendResponse(readVitals()); } catch (e) { sendResponse({ __error: String(e?.message || e) }); }
          }, wait);
          return true;
        }
        // Whether the page itself has loaded, for a view that waits for it (frames don't count).
        case "READY_STATE": sendResponse({ readyState: document.readyState, doc: DOC }); break;
        default: return false;
      }
    } catch (e) {
      // A reply (instead of a thrown error) tells the popup the script is alive,
      // so it shows the real problem instead of re-injecting.
      sendResponse({ __error: String(e?.message || e) });
    }
    return false;
  });

  // Page-content detection for schema suggestions (data, not UI text).
  const ADDRESS_RE = new RegExp([
    String.raw`,\s*(?:[A-Z]{1,2}-)?\d{4,5}\s+\p{Lu}[\p{L}-]+`,
    String.raw`\d+[a-zA-Z]?[ \t]*\n\s*(?:[A-Z]{1,2}-)?\d{4,5}\s+\p{Lu}[\p{L}-]+`,
    String.raw`\b[A-Z]{1,2}-\d{4,5}\s+\p{Lu}[\p{L}-]+`,
    String.raw`,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\b`
  ].join("|"), "u");
  const DAY_OR_OPEN = "open|opening|openingsuren|openingstijden|geopend|gesloten|closed|geöffnet|ouvert|fermé|horaires|" +
    "monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|" +
    "maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|ma|di|wo|do|vr|za|zo|" +
    "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag";
  const TIME = String.raw`\d{1,2}(?:[:.hu]\d{2}|[hu]|\s*(?:am|pm))`;
  const OPENING_HOURS_RE = new RegExp(String.raw`\b(?:${DAY_OR_OPEN})\b[^\n]{0,40}?${TIME}\s*(?:-|–|—|to|tot|à|bis|until)\s*${TIME}`, "i");

  const pageLinks = [];
  const pageImages = [];
  const a11yEls = []; // the elements behind the a11y items (N2), by their `i`, with their descriptor as read: {el, desc}
  let a11yRebuilt = false; // the list was built again during this request (HIGHLIGHT or HIGHLIGHT_ISSUES)
  const vitalEls = []; // the elements of the last GET_VITALS reading with their descriptions then, for HIGHLIGHT kind "vital"
  const highlighted = new WeakMap(); // element -> its own outline, while a HIGHLIGHT is showing
  let lastLinkFilter = null; // last HIGHLIGHT_LINKS filter, so GET_RENDERED can put the overlay back

  // Overlay colours. Kept in sync with the link legend in popup.css.
  const CONTEXT_COLORS = {
    header: { bg: "#3B6FD4", fg: "#FFFFFF", letter: "H" },
    nav: { bg: "#7A4FC9", fg: "#FFFFFF", letter: "N" },
    breadcrumb: { bg: "#C2387F", fg: "#FFFFFF", letter: "B" },
    main: { bg: "#FF6A55", fg: "#141312", letter: "M" },
    sidebar: { bg: "#E0A31B", fg: "#141312", letter: "S" },
    footer: { bg: "#2F7D5B", fg: "#FFFFFF", letter: "F" },
    other: { bg: "#5F5A55", fg: "#FFFFFF", letter: "O" }
  };

  /**
   * The text a reader sees. textContent alone returns <noscript> fallback markup,
   * SVG <title> and our own labels, glues words at <br> and keeps newlines. The
   * copy goes into an inert document because cloneNode makes Chrome fetch lazy images.
   * shortcut: sibling blocks (<div>A</div><div>B</div>) still run together.
   */
  function cleanText(el) {
    if (!el) return "";
    const c = document.implementation.createHTMLDocument("").importNode(el, true);
    c.querySelectorAll("script, style, noscript, template, title, [data-needle-inserted], [hidden]:not([hidden='until-found' i])").forEach(n => n.remove());
    c.querySelectorAll("br").forEach(br => br.replaceWith(" "));
    return (c.textContent || "").replace(/[ \t\n\f\r]+/g, " ").trim(); // ASCII whitespace only: no-break spaces stay
  }

  // Words in any language: a copy of countWords in lib/words.js (keep the two the same). Japanese,
  // Chinese, Thai, Lao, Khmer and Myanmar have no spaces between words.
  const NO_SPACES = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]/u;
  let wordSegmenter = null;
  function countWords(text) {
    if (!text || !text.trim()) return 0;
    if (!NO_SPACES.test(text) || typeof Intl.Segmenter !== "function") return text.trim().split(/\s+/).length;
    wordSegmenter = wordSegmenter || new Intl.Segmenter(undefined, { granularity: "word" });
    let n = 0;
    for (const s of wordSegmenter.segment(text)) if (s.isWordLike) n++;
    return n;
  }

  /**
   * The text of a heading as the page shows it: parts that have no box on screen are left out,
   * such as a custom element's text that its shadow DOM never shows (web.dev's tooltip inside its
   * H1). Source text, not innerText, so CSS uppercase doesn't change it. A hidden heading, or a
   * browser without checkVisibility (jsdom), gets the cleaned text instead.
   */
  function headingText(h) {
    let text = "";
    // Only a heading that is drawn itself: inside a closed <details> every part reports no box.
    if (!isHidden(h) && typeof h.checkVisibility === "function" && h.checkVisibility()) {
      const walk = (node) => {
        for (const c of node.childNodes) {
          if (c.nodeType === 3) text += c.data;
          else if (c.nodeType === 1) {
            if (c.matches("script, style, noscript, template, title, [data-needle-inserted]")) continue;
            if (c.tagName === "BR") { text += " "; continue; }
            if (!c.checkVisibility() && getComputedStyle(c).display !== "contents") continue;
            walk(c);
          }
        }
      };
      walk(h);
      text = text.replace(/[ \t\n\f\r]+/g, " ").trim();
    } else text = cleanText(h);
    return Array.from(text || headingAlt(h)).slice(0, 200).join("");
  }

  /** The text alternative of a heading without text: aria-label, an image's alt or an SVG title. */
  function headingAlt(h) {
    const label = h.getAttribute("aria-label")?.trim();
    if (label) return label;
    for (const el of h.querySelectorAll('img[alt], svg[aria-label], [role="img"][aria-label], svg > title')) {
      const t = (el.matches("svg > title") ? el.textContent : el.getAttribute(el.matches("img") ? "alt" : "aria-label"))?.trim();
      if (t) return t;
    }
    return "";
  }

  /**
   * Hidden from readers: hidden attribute, display:none, visibility:hidden, or inside one.
   * Not aria-hidden: that hides text from screen readers only, and some dialog libraries put it on
   * the whole page while a cookie wall is open. The text is still on screen and indexed.
   */
  function isHidden(el) {
    if (el.closest("[hidden]")) return true;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden") return true;
    }
    return false;
  }

  /**
   * Visible text plus the text inside closed <details>: innerText skips it, but
   * search engines index it (FAQ answers are often in closed <details>).
   */
  function readableText(el) {
    if (!el) return "";
    let text = el.innerText || "";
    el.querySelectorAll("details:not([open])").forEach((det) => {
      const body = [...det.childNodes].filter((n) => !(n.nodeType === 1 && n.tagName === "SUMMARY")).map((n) => n.textContent || "").join(" ");
      if (body.trim()) text += " " + body;
    });
    return text;
  }

  function resolveUrl(raw) {
    try { return new URL(raw, document.baseURI).href; } catch { return raw || ""; }
  }

  /** Page text cut to n code points, never inside a character (n code points fit in 2n UTF-16 units). */
  const cutText = (s, n) => Array.from(String(s).slice(0, 2 * n)).slice(0, n).join("");
  const ICON_RELS = new Set(["icon", "apple-touch-icon", "apple-touch-icon-precomposed"]);

  /**
   * The favicons the page declares: rel icon (also "shortcut icon", which Google still reads),
   * apple-touch-icon and apple-touch-icon-precomposed, not mask-icon or manifest. In page order, at most
   * 10. Page text, so cut: the address at 500 code points (hrefCut says so, and the popup never loads a
   * cut address), rel, sizes and type at 60. An empty href is the page itself, not an icon.
   */
  function declaredIcons() {
    const out = [];
    for (const link of document.querySelectorAll("link[rel][href]")) {
      if (out.length >= 10) break;
      const rel = link.getAttribute("rel").toLowerCase().split(/[\t\n\f\r ]+/).filter(Boolean);
      if (!rel.some((t) => ICON_RELS.has(t))) continue;
      const raw = link.getAttribute("href");
      if (!raw.trim()) continue;
      const full = resolveUrl(raw);
      const href = cutText(full, 500);
      out.push({
        rel: cutText(rel.join(" "), 60),
        href,
        sizes: cutText(link.getAttribute("sizes") || "", 60),
        type: cutText(link.getAttribute("type") || "", 60),
        inHead: !!link.closest("head"),
        hrefCut: href.length < full.length
      });
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Heading overlay
  // ---------------------------------------------------------------------------

  function ensureHeadingStylesheet() {
    if (document.getElementById("needle-heading-style")) return;
    const style = document.createElement("style");
    style.id = "needle-heading-style";
    style.textContent = `
      /* A white, coral and ink ring stands out on light, dark and coloured pages alike. */
      .needle-h-outline {
        outline: 3px solid #FF6A55 !important;
        outline-offset: 3px !important;
        box-shadow: 0 0 0 3px #FFFFFF, 0 0 0 9px #141312 !important;
      }
      .needle-h-label, .needle-skip-warn {
        display: inline-block !important;
        font: 700 13px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
        letter-spacing: 0 !important;
        text-transform: none !important;
        text-shadow: none !important;
        text-decoration: none !important;
        padding: 2px 7px !important;
        vertical-align: middle !important;
        border-radius: 2px !important;
        box-shadow: 0 0 0 2px #FFFFFF !important;
        -webkit-text-fill-color: currentColor !important;
      }
      .needle-h-label { background: #141312 !important; color: #FFFFFF !important; border-left: 4px solid #FF6A55 !important; margin-right: 10px !important; }
      .needle-skip-warn { background: #FF6A55 !important; color: #141312 !important; margin-left: 10px !important; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function highlightHeadings() {
    unhighlightHeadings();
    ensureHeadingStylesheet();
    const all = document.querySelectorAll("h1,h2,h3,h4,h5,h6");
    let prevLevel = 0;
    all.forEach(h => {
      const level = parseInt(h.tagName.slice(1), 10);
      const skipped = prevLevel > 0 && level > prevLevel + 1;
      const from = prevLevel;
      prevLevel = level;

      h.classList.add("needle-h-outline");
      const label = document.createElement("span");
      label.className = "needle-h-label";
      label.textContent = `H${level}`;
      label.dataset.needleInserted = "label";
      h.insertBefore(label, h.firstChild);

      if (skipped) {
        const warn = document.createElement("span");
        warn.className = "needle-skip-warn";
        warn.textContent = `skips from H${from}`;
        warn.dataset.needleInserted = "warn";
        h.appendChild(warn);
      }
    });
    return { ok: true, count: all.length };
  }

  function unhighlightHeadings() {
    document.querySelectorAll('[data-needle-inserted="label"], [data-needle-inserted="warn"]').forEach(el => el.remove());
    document.querySelectorAll(".needle-h-outline").forEach(h => {
      h.classList.remove("needle-h-outline");
      if (!h.classList.length) h.removeAttribute("class");
    });
    document.getElementById("needle-heading-style")?.remove();
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // Where on the page an element sits (header, nav, main, ...)
  // ---------------------------------------------------------------------------

  const NAV_TOKENS = new Set([
    "menu", "navbar", "navigation", "navmenu", "topnav", "topbar",
    "menubar", "menulist", "menumain", "menuprimary", "menusecondary"
  ]);
  const HEADER_TOKENS = new Set(["masthead", "topheader", "pageheader", "siteheader", "appbar"]);
  const FOOTER_TOKENS = new Set(["colophon", "pagefooter", "sitefooter"]);
  const SIDEBAR_WHOLE = new Set(["secondary", "widget-area"]);
  const SIDEBAR_PART = /(sidebar|sidenav|side-nav|side-bar)/;
  const SIDEBAR_NOT = /(toggle|btn|button|trigger)/;

  const NAV_COMPOUND = /(menu-wrapper|main-nav|primary-nav|secondary-nav|site-nav|main-menu|primary-menu|secondary-menu|site-menu|nav-bar|nav-menu|navigation-wrapper|navbar-nav|nav-primary|nav-main|nav-secondary|nav-collapse|navbar-collapse|elementor-nav-menu|primary-menu-container|secondary-menu-container|page-navigation|main-navigation|primary-navigation|secondary-navigation|nav-list|nav-links|menucontainer|v-app-bar|v-navigation-drawer)/;
  const HEADER_FIXED = /(site-header|main-header|page-header|global-header|app-header|header-wrapper|header-container|header-content|wp-header|toolbar-wrapper|sticky-header|fixed-header|topbar-wrapper)/;
  const FOOTER_FIXED = /(site-footer|main-footer|page-footer|global-footer|app-footer|footer-wrapper|footer-container|footer-content|wp-footer|sticky-footer|fixed-footer|copyright-bar)/;
  // Generic suffixes (`acme-header`, `shop-footer`) catch site-specific theme prefixes.
  const HEADER_SUFFIX = /[a-z]+-header\b/;
  const FOOTER_SUFFIX = /[a-z]+-footer\b/;

  /**
   * Classify by class and id tokens.
   * @param {string} clsRaw
   * @param {string} idRaw
   * @param {boolean} insideMain - inside the main content, generic -header/-footer
   *   suffixes are ignored (a card header is not the page header).
   */
  function classifyByHints(clsRaw, idRaw, insideMain = false) {
    const combined = `${clsRaw || ""} ${idRaw || ""}`.toLowerCase();
    if (!combined.trim()) return null;
    if (HEADER_FIXED.test(combined) || (!insideMain && HEADER_SUFFIX.test(combined))) return "header";
    if (FOOTER_FIXED.test(combined) || (!insideMain && FOOTER_SUFFIX.test(combined))) return "footer";
    if (NAV_COMPOUND.test(combined)) return "nav";
    const words = combined.split(/\s+/).filter(Boolean);
    const tokens = new Set(words.flatMap(w => w.split(/[_-]+/)).filter(Boolean));
    for (const t of HEADER_TOKENS) if (tokens.has(t)) return "header";
    for (const t of FOOTER_TOKENS) if (tokens.has(t)) return "footer";
    for (const t of NAV_TOKENS) if (tokens.has(t)) return "nav";
    if (words.some(w => SIDEBAR_WHOLE.has(w) || (SIDEBAR_PART.test(w) && !SIDEBAR_NOT.test(w)))) return "sidebar";
    return null;
  }

  // Attributes, not n.id/n.className: a form control named "id" or "className" shadows those properties.
  const attrOf = (n, name) => (n.getAttribute ? n.getAttribute(name) || "" : "");

  let docHeightCache = 0;
  function classifyByPosition(el) {
    if (!docHeightCache) {
      docHeightCache = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);
    }
    if (docHeightCache <= 0) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    // Something as large as a content photo is not page chrome, wherever it sits.
    if (rect.width >= 300 && rect.height >= 200) return null;
    const absoluteTop = rect.top + window.scrollY;
    if (absoluteTop < Math.min(250, docHeightCache * 0.12)) return "header";
    if (absoluteTop > docHeightCache - Math.min(400, docHeightCache * 0.15)) return "footer";
    return null;
  }

  // A breadcrumb's selectors, in the order breadcrumbTrail tries them (X16, docs-schema review minor 14): a
  // nav labelled as one, then the BreadcrumbList microdata, then a class or an id. isWrapper looks for any
  // of them (BREADCRUMB_SEL); detectSchemaSignals' hasBreadcrumb is the trail itself (seam review 2, reading-3).
  const BREADCRUMB_TIERS = [
    'nav[aria-label*="breadcrumb" i], nav[aria-label*="brood" i], nav[aria-label*="kruimel" i], [role="navigation"][aria-label*="breadcrumb" i]',
    '[itemtype*="BreadcrumbList" i], [itemprop="breadcrumb"]',
    '#breadcrumb, #breadcrumbs, [id*="breadcrumb" i], .breadcrumb, .breadcrumbs, [class*="breadcrumb" i], [class*="kruimel" i], [class*="brotkrumen" i]'
  ];
  const BREADCRUMB_SEL = BREADCRUMB_TIERS.join(", ");
  // A page wrapper named after the breadcrumb ("has-breadcrumbs") holds these; a trail never does: landmarks,
  // and the ids and classes themes give their header and footer. An H1 is no sign: many themes put the page
  // title and the trail in one "breadcrumb-area". A menu (a nav that isn't the breadcrumb) is one too (isWrapper).
  const PAGE_PARTS = 'main, header, footer, article, [role="main"], [role="banner"], [role="contentinfo"], #header, #footer, #masthead, #colophon, .site-header, .site-footer';
  // One character that separates crumbs, trimmed from both ends of a crumb's text (trimCrumb): white space,
  // › » ‹ « > / \ | · • ‣ ⁄ : ~, dashes, and arrows, triangles and ornamental angle brackets (→ ❯ ▸ ⟩ 〉).
  // What may belong to a name stays: a plus, a trade mark, a bracket, a currency sign.
  const CRUMB_SEP_CHAR = /[\s›»‹«>/\\|·•‣⁄\u2215:~\-–—\u2190-\u21ff\u2768-\u2775\u2794-\u27bf\u27e8-\u27eb\u27f0-\u27ff\u2900-\u297f\u2b00-\u2bff\u25b2-\u25c5\u2329\u232a\u3008\u3009]/u;
  // What shows no text of the page: code, hidden parts, controls, drawings, and an icon font's ligature
  // ("chevron_right"). Parts of a crumb that are no part of its name are these and a sub-menu of sibling pages
  // (CRUMB_SKIP). CSS-hidden parts are left out too (crumbSkips).
  const NO_TEXT = 'script, style, noscript, template, title, [data-needle-inserted], [hidden]:not([hidden="until-found" i]), button, input, select, textarea, svg, [class*="material-icons"], [class*="material-symbols"]';
  const CRUMB_SKIP = `${NO_TEXT}, ul, ol`;
  // A trail shows little beside its crumbs: a prefix ("You are here:"), separators, the page's H1. More text
  // than this outside them is the page's own (isWrapper). Nor does it have many parts beside them (separators,
  // metadata): an element with more nodes than this outside its crumbs is a page part, and the walk stops there.
  const OUTSIDE_TEXT_MAX = 60;
  const OUTSIDE_NODES_MAX = 200;
  // The last crumb marked as the current page ends the trail (crumbsIn): aria-current, or one of these class names on
  // its list item or that item's child. A list item whose class names an aside ("wy-breadcrumbs-aside", Sphinx's
  // "View page source") is no crumb either.
  const CURRENT_CLASS = /^(active|current|last|trail-end)$/i;
  const ASIDE_CLASS = /(^|[-_])aside([-_]|$)/i;
  // Text for screen readers only ("(current)"): read only when a crumb shows nothing else, such as a home icon.
  const SR_ONLY = ".sr-only, .visually-hidden, .visuallyhidden, .screen-reader-text, .element-invisible, .show-for-sr";
  // The elements a current crumb written after the last link may be in (WooCommerce's bare text, Rank Math's
  // and Yoast's spans). Anything else, a button or a block, ends the trail.
  const CRUMB_INLINE = /^(span|a|b|strong|em|i|small|mark|bdi|bdo|abbr|cite|time|br|svg|img)$/;
  // Elements that show nothing, such as the meta after each crumb in Breadcrumb NavXT and Genesis: skipped there.
  const CRUMB_UNSHOWN = /^(meta|link|script|style|template|noscript)$/;

  /**
   * Is el, named after the breadcrumb, a page wrapper rather than a trail? It holds a page part (PAGE_PARTS);
   * it shows a link beside the list items it takes as crumbs (a logo, a call to action), or more than
   * OUTSIDE_TEXT_MAX characters of text outside its crumbs (an H1 excepted): the page's own; it holds a menu
   * (a nav that neither is nor holds an element named after the breadcrumb, with anything shown beside it); or
   * it holds a breadcrumb of its own that gives no trail (its call to action or social links are no crumbs), or
   * one that is hidden, unless el is a nav labelled as a breadcrumb (BREADCRUMB_TIERS[0]: a hidden back link
   * there is no sign). A crumb's own parts don't count: a list item and what is inside one, and inline
   * elements such as span.breadcrumb-item. parts and crumbs are crumbParts and crumbsIn, kept for the run
   * (breadcrumbTrail), so an element nested in several roots is read once.
   */
  function isWrapper(el, parts, crumbs) {
    if (el.querySelector(PAGE_PARTS)) return true;
    const own = parts(el);
    if (own && showsOutside(el, new Set(own.items || [...own.links, ...own.after]), OUTSIDE_TEXT_MAX, true)) return true;
    const inCrumb = (n) => n.localName === "li" || el.contains(n.parentElement.closest("li"));
    const named = (n) => n.matches(BREADCRUMB_SEL) || isBreadcrumbNode(n);
    if ([...el.querySelectorAll('nav, [role="navigation"]')].slice(0, 50).some((n) => !inCrumb(n) && !named(n) && !n.querySelector(BREADCRUMB_SEL) && showsOutside(el, new Set([n]), 0))) return true;
    const labelled = el.matches(BREADCRUMB_TIERS[0]);
    return [...el.querySelectorAll(BREADCRUMB_SEL)].slice(0, 50).some((n) => {
      if (inCrumb(n) || CRUMB_INLINE.test(n.localName) || !n.querySelector("a[href]")) return false;
      if (isHidden(n)) return !labelled;
      const count = crumbs(n).length;
      return count < 2 || count > 12;
    });
  }

  /**
   * Does root show a link, or more than max characters of text, outside the nodes in skip? White space and
   * separators don't count, nor what shows no text (NO_TEXT, text for screen readers only, CSS-hidden parts);
   * with h1, nor the H1 (many themes put the page title and the trail in one "breadcrumb-area"). More than
   * OUTSIDE_NODES_MAX nodes outside skip is a sign too. It stops at the first sign, so a page wrapper is walked
   * only up to its first link, line of text or OUTSIDE_NODES_MAX nodes.
   */
  function showsOutside(root, skip, max, h1 = false) {
    let chars = 0;
    let nodes = 0;
    const accept = (n) => {
      if (++nodes > OUTSIDE_NODES_MAX) return NodeFilter.FILTER_ACCEPT; // The loop stops at it.
      const passed = skip.has(n) || (n.nodeType === 1 && ((h1 && n.localName === "h1") || crumbSkips(n, false, NO_TEXT)));
      return passed ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: accept });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (nodes > OUTSIDE_NODES_MAX) return true;
      if (n.nodeType === 1) {
        if (n.localName === "a" && n.hasAttribute("href")) return true;
        continue;
      }
      for (const c of n.data) if (!CRUMB_SEP_CHAR.test(c) && ++chars > max) return true;
    }
    return false;
  }

  /**
   * X16 (step 24): the breadcrumb trail a reader sees, for the BreadcrumbList starter. In BREADCRUMB_TIERS'
   * order, the first element that is shown, holds a link and 2 to 12 crumbs, and holds no other such element
   * (a page wrapper named after the breadcrumb holds the real one). A list item is never a trail, nor is
   * an element inside a list item of another (li.breadcrumb-item, a crumb's own wrapper), nor a page wrapper
   * (isWrapper). More than 12 crumbs is a menu: no trail.
   * @returns {Array<{text: string, href: string, cut?: true}>}
   */
  function breadcrumbTrail() {
    const kept = (read) => { const seen = new Map(); return (el) => { if (!seen.has(el)) seen.set(el, read(el)); return seen.get(el); }; };
    const parts = kept(crumbParts);
    const crumbs = kept((el) => crumbsIn(parts(el)));
    const wrapper = kept((el) => isWrapper(el, parts, crumbs));
    for (const sel of BREADCRUMB_TIERS) {
      const roots = [...document.querySelectorAll(sel)].slice(0, 50)
        .filter((el) => el !== document.body && el !== document.documentElement && el.localName !== "li" && el.querySelector("a[href]")
          && !isHidden(el) && !wrapper(el));
      const own = roots.filter((el) => !roots.some((other) => other !== el && other.contains(el) && other.contains(el.parentElement.closest("li"))));
      const trails = own.map((el) => [el, crumbs(el)]).filter(([, t]) => t.length >= 2 && t.length <= 12);
      const inner = trails.find(([el]) => !trails.some(([other]) => other !== el && el.contains(other)));
      if (inner) return inner[1];
    }
    return [];
  }

  /** A crumb's text without the separators at its ends. It looks at each character at most once. */
  function trimCrumb(text) {
    let start = 0;
    let end = text.length;
    while (start < end && CRUMB_SEP_CHAR.test(text[start])) start++;
    while (end > start && CRUMB_SEP_CHAR.test(text[end - 1])) end--;
    return text.slice(start, end);
  }

  /** Is el no part of a crumb's name: one of sel (CRUMB_SKIP), text for screen readers only (unless sr), or hidden with CSS? */
  function crumbSkips(el, sr, sel = CRUMB_SKIP) {
    if (el.matches(sel) || (!sr && el.matches(SR_ONLY))) return true;
    const cs = getComputedStyle(el);
    return cs.display === "none" || cs.visibility === "hidden";
  }

  /** The text of a crumb's nodes as readers see it, with one space between words; with sr, also text for screen readers. */
  function crumbText(nodes, sr = false) {
    let text = "";
    const accept = (n) => (n.nodeType === 3 || n.localName === "br" ? NodeFilter.FILTER_ACCEPT : crumbSkips(n, sr) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP);
    for (const node of nodes) {
      if (node.nodeType === 3) text += node.data;
      else if (node.nodeType !== 1) continue;
      else if (node.localName === "br") text += " ";
      else if (!crumbSkips(node, sr)) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: accept });
        for (let n = walker.nextNode(); n; n = walker.nextNode()) text += n.nodeType === 3 ? n.data : " ";
      }
    }
    return text.replace(/[ \t\n\f\r]+/g, " ").trim();
  }

  /**
   * The nodes after the last link that hold the current crumb: up to the first element that is no inline
   * text. An element that shows nothing (CRUMB_UNSHOWN) is passed over.
   */
  function nodesAfter(last, root) {
    const nodes = [];
    for (let n = last; n && n !== root; n = n.parentNode) {
      for (let s = n.nextSibling; s; s = s.nextSibling) {
        if (s.nodeType === 1 && CRUMB_UNSHOWN.test(s.localName)) continue;
        if (s.nodeType === 1 && !CRUMB_INLINE.test(s.localName)) return nodes;
        nodes.push(s);
      }
    }
    return nodes;
  }

  /**
   * The parts of a breadcrumb element that hold its crumbs: its list items when it has any (the outermost ones:
   * a crumb's sub-menu is no crumb); otherwise its links, and the nodes after the last shown one (WooCommerce,
   * Rank Math and Yoast write the current crumb as bare text or a span without aria-current). Null when there
   * are more than 40: no breadcrumb.
   * @returns {{items: Element[]} | {links: Element[], shown: Element[], after: Node[]} | null}
   */
  function crumbParts(root) {
    const items = [...root.querySelectorAll("li")].filter((li) => !root.contains(li.parentElement.closest("li")));
    if (items.length) return items.length > 40 ? null : { items };
    const links = [...root.querySelectorAll("a[href]")];
    if (links.length > 40) return null;
    const shown = links.filter((a) => !isHidden(a));
    return { links, shown, after: shown.length ? nodesAfter(shown.at(-1), root) : [] };
  }

  /** Is li marked as the current page: CURRENT_CLASS on it or its child, or aria-current (not "false") on it or in it, outside a sub-menu? */
  function isCurrentCrumb(li) {
    const marked = (n) => [...n.classList].some((c) => CURRENT_CLASS.test(c));
    const current = (n) => n.hasAttribute("aria-current") && !["", "false"].includes(n.getAttribute("aria-current").trim().toLowerCase());
    return marked(li) || [...li.children].some(marked)
      || [li, ...li.querySelectorAll("[aria-current]")].some((n) => current(n) && (n === li || !li.contains(n.parentElement.closest("ul, ol"))));
  }

  /**
   * The crumbs in a breadcrumb element, from its parts (crumbParts). In a list, the last crumb marked as
   * current ends the trail (isCurrentCrumb) and an aside is no crumb (ASIDE_CLASS). Text before the first link ("You
   * are here:") is no crumb. A crumb's name is the text readers see (crumbText), else its link's aria-label,
   * image alt or title, else its text for screen readers, without separators at its ends. Hidden and empty
   * crumbs are skipped, and one that repeats the crumb before it. Text is capped at 100 characters (cut:
   * true); an address is the link's own, resolved, and only http(s) up to 2,000 characters.
   */
  function crumbsIn(own) {
    if (!own) return [];
    const label = (nodes, a) => trimCrumb(crumbText(nodes))
      || [a?.getAttribute("aria-label"), a?.querySelector("img[alt]")?.getAttribute("alt"), a?.getAttribute("title")].map((v) => trimCrumb(v?.trim() || "")).find(Boolean)
      || trimCrumb(crumbText(nodes, true));
    const parts = [];
    if (own.items) {
      // The last crumb marked as current ends it: a parent crumb can hold a mark too (a dropdown's
      // aria-current, aria-current="true" on the section, an active toggle, Joomla's empty first li.active).
      const lastCurrent = own.items.findLastIndex(isCurrentCrumb);
      for (const li of lastCurrent >= 0 ? own.items.slice(0, lastCurrent + 1) : own.items) {
        if (!isHidden(li) && ![...li.classList].some((c) => ASIDE_CLASS.test(c))) {
          // The crumb's own link, not one in its sub-menu.
          const a = [...li.querySelectorAll("a[href]")].find((x) => !li.contains(x.parentElement.closest("ul, ol")));
          parts.push([label([li], a), a]);
        }
      }
    } else {
      for (const a of own.shown) parts.push([label([a], a), a]);
      if (own.shown.length) parts.push([trimCrumb(crumbText(own.after)), null]);
    }
    const out = [];
    for (const [text, a] of parts) {
      const chars = Array.from(text);
      if (!chars.length) continue;
      const href = a && /^https?:$/i.test(a.protocol) && a.href.length <= 2000 ? a.href : "";
      const crumb = { text: chars.slice(0, 100).join(""), href };
      if (chars.length > 100) crumb.cut = true;
      const before = out.at(-1);
      if (before && before.text === crumb.text && before.href === crumb.href) continue;
      out.push(crumb);
    }
    return out;
  }

  // Breadcrumb hints in several languages (class/id tokens, aria-label, schema).
  const BREADCRUMB_HINT = /\b(breadcrumb|breadcrumbs|crumbs|kruimel|kruimelpad|fil-?d-?ariane|brotkrumen)\b/;
  const BREADCRUMB_ARIA = /breadcrumb|kruimel|brood|fil[\s-]?d.ariane|brotkrumen/i;

  function isBreadcrumbNode(n) {
    if (!n || !n.getAttribute) return false;
    const cls = attrOf(n, "class").toLowerCase();
    const id = attrOf(n, "id").toLowerCase();
    if (BREADCRUMB_HINT.test(cls) || BREADCRUMB_HINT.test(id)) return true;
    const aria = attrOf(n, "aria-label");
    if (aria && BREADCRUMB_ARIA.test(aria)) return true;
    if (attrOf(n, "itemtype").toLowerCase().includes("breadcrumblist")) return true;
    if (attrOf(n, "itemprop").toLowerCase() === "breadcrumb") return true;
    return false;
  }

  function categorizeElement(el) {
    let n = el;
    while (n && n !== document.body && n !== document.documentElement) {
      const tag = n.tagName?.toLowerCase();
      const role = attrOf(n, "role");
      if (isBreadcrumbNode(n)) return "breadcrumb";
      if (tag === "nav" || role === "navigation") return "nav";
      if (tag === "header" || role === "banner") return "header";
      if (tag === "footer" || role === "contentinfo") return "footer";
      if (tag === "aside" || role === "complementary") return "sidebar";
      const hint = classifyByHints(attrOf(n, "class"), attrOf(n, "id"));
      if (hint) return hint;
      if (tag === "main" || tag === "article" || role === "main") return "main";
      n = n.parentElement;
    }
    return classifyByPosition(el) || "other";
  }

  const MAIN_SELECTORS = ["[role='main']", "#main", "#content", "#main-content", "#primary",
    ".main-content", ".post-content", ".entry-content", ".article-body", ".page-content"];

  /**
   * The page's main content: <main> (or [role=main]) when it holds at least half the words of the
   * largest candidate, so an outer wrapper doesn't win; else the largest of <main>, the page's
   * <article>s together, and the common ids and classes.
   * @returns {{selector: string, text: string, count: number, els: Element[]}|null}
   */
  function mainContent() {
    const candidates = [];
    const add = (selector, els) => {
      const text = els.map(e => readableText(e).trim()).filter(Boolean).join(" ");
      if (text) candidates.push({ selector, text, count: countWords(text), els });
    };
    const main = document.querySelector("main");
    if (main) add("main", [main]);
    // Outermost articles only: comments or cards nested in a post are inside it already, and counting
    // them again doubled their words, lists and readability weight.
    const articles = Array.from(document.querySelectorAll("article")).filter(a => !a.parentElement?.closest("article"));
    if (articles.length) add(articles.length === 1 ? "article" : `article × ${articles.length}`, articles);
    MAIN_SELECTORS.forEach(sel => { const e = document.querySelector(sel); if (e) add(sel, [e]); });
    candidates.sort((a, b) => b.count - a.count);
    const largest = candidates[0];
    const semantic = candidates.find(c => c.selector === "main" || c.selector === "[role='main']");
    return (semantic && largest && semantic.count >= largest.count / 2 ? semantic : largest) || null;
  }

  /** The main-content block an element sits in, if any. */
  const mainBoxOf = (main, el) => main?.els.find(m => m.contains(el)) || null;

  /**
   * Inside the main boundary everything is "main" unless it sits in a nested
   * nav, sidebar or breadcrumb. <header>/<footer> inside main are section
   * headers, not the page's (HTML-AAM scopes them to their section).
   */
  function categorizeWithMain(el, mainBoundaryEl) {
    if (mainBoundaryEl && mainBoundaryEl.contains(el)) {
      let n = el;
      while (n && n !== mainBoundaryEl) {
        const tag = n.tagName?.toLowerCase();
        const role = attrOf(n, "role");
        if (isBreadcrumbNode(n)) return "breadcrumb";
        if (tag === "nav" || role === "navigation") return "nav";
        if (role === "banner") return "header";
        if (role === "contentinfo") return "footer";
        if (tag === "aside" || role === "complementary") return "sidebar";
        const hint = classifyByHints(attrOf(n, "class"), attrOf(n, "id"), true);
        if (hint) return hint;
        n = n.parentElement;
      }
      return "main";
    }
    return categorizeElement(el);
  }

  // ---------------------------------------------------------------------------
  // Links
  // ---------------------------------------------------------------------------

  /** Every <a href> except same-page anchors (#top, #section). Empty hrefs are kept. */
  function collectLinks() {
    return Array.from(document.querySelectorAll("a[href]")).filter(a => !(a.getAttribute("href") || "").trim().startsWith("#"));
  }

  function linkKind(a) {
    const raw = a.getAttribute("href") || "";
    let u = null;
    try { u = new URL(raw, document.baseURI); } catch {}
    const isHttp = !!u && /^https?:$/.test(u.protocol);
    // www.example.be and example.be are one site; a trailing dot names the same host.
    const site = (h) => h.replace(/\.$/, "").replace(/^www\./, "");
    const internal = isHttp && site(u.hostname) === site(location.hostname);
    return { u, isHttp, internal, external: isHttp && !internal, raw };
  }

  // Attributes where lazy-loading plugins keep the real image URL (the src shows a placeholder).
  const LAZY_SRC_ATTRS = ["data-lazy-src", "data-src", "data-original", "data-defer-src", "data-echo", "data-lazy-original"];

  // Split a srcset as the HTML spec does: a URL is a run of non-space characters (it may hold
  // commas, as in w_800,c_fill), trailing commas end it, and its descriptor runs to the next comma.
  // So "a.jpg 800w,b.jpg 1600w" (no space after the comma) is two candidates. Returns [{u, d}].
  function parseSrcset(set) {
    const out = [];
    let i = 0;
    while (i < set.length) {
      while (i < set.length && /[\s,]/.test(set[i])) i++;
      if (i >= set.length) break;
      let j = i;
      while (j < set.length && !/\s/.test(set[j])) j++;
      let url = set.slice(i, j);
      let desc = "";
      if (/,$/.test(url)) url = url.replace(/,+$/, "");
      else {
        const k = set.indexOf(",", j);
        desc = set.slice(j, k < 0 ? set.length : k).trim();
        j = k < 0 ? set.length : k + 1;
      }
      out.push({ u: url, d: desc.split(/\s+/)[0] || "" });
      i = j;
    }
    return out;
  }

  /** The URLs an <img> names besides src: lazy-load attributes and all srcset candidates. */
  function declaredImageUrls(img) {
    const urls = new Set();
    const fromSrcset = (v) => parseSrcset(v || "").forEach(({ u }) => { if (u) urls.add(resolveUrl(u)); });
    for (const attr of LAZY_SRC_ATTRS) {
      const v = img.getAttribute(attr);
      if (v && !v.startsWith("data:")) urls.add(resolveUrl(v));
    }
    fromSrcset(img.getAttribute("srcset"));
    fromSrcset(img.getAttribute("data-srcset"));
    img.closest("picture")?.querySelectorAll("source").forEach((src) => { fromSrcset(src.getAttribute("srcset")); fromSrcset(src.getAttribute("data-srcset")); });
    return urls;
  }

  /** Every URL an <img> may show: src, the chosen srcset variant, all srcset candidates and lazy-load attributes. */
  function imageUrls(img) {
    const urls = declaredImageUrls(img);
    [img.currentSrc, img.src].filter(Boolean).forEach((u) => urls.add(u));
    return urls;
  }

  // Vector images: a .svg path, a query value "svg" (?format=svg), or a data:image/svg+xml URL.
  // Same rule as isSvgSource in lib/image-rules.js (this injected script can't import it).
  function isSvgSource(src) {
    const s = String(src || "");
    if (/^data:image\/svg\+xml[;,]/i.test(s)) return true;
    try {
      const u = new URL(s);
      if (/\.svgz?$/i.test(u.pathname)) return true;
      return [...u.searchParams.values()].some((v) => /^(svg|image\/svg\+xml)$/i.test(v));
    } catch {
      return /\.svgz?(?:[?#]|$)/i.test(s);
    }
  }

  // Elements that paint a CSS background image, by image URL. Built at most once
  // per highlight request: getComputedStyle on 1,500 elements for every missing
  // image would freeze the page.
  let bgIndex = null;
  function backgroundImageOwner(src) {
    if (!bgIndex) {
      bgIndex = new Map();
      const cands = document.querySelectorAll("div, section, header, footer, aside, article, main, span, a, button, li, figure");
      for (let i = 0; i < Math.min(cands.length, 1500); i++) {
        const bg = getComputedStyle(cands[i]).backgroundImage;
        if (!bg || bg === "none") continue;
        for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
          const u = resolveUrl(m[1]);
          if (bgIndex.has(u)) continue;
          // A 0×0 box paints nothing a reader sees; the analysis skips those too.
          const r = cands[i].getBoundingClientRect();
          if (r.width || r.height) bgIndex.set(u, cands[i]);
        }
      }
    }
    return bgIndex.get(src) || null;
  }

  // ---------------------------------------------------------------------------
  // Dates the page shows (X14), one reading for the date checks and the JSON-LD starters (X16)
  // ---------------------------------------------------------------------------

  /** Every element that carries a date: the reading and the crosshair count in this one list. */
  const DATE_SEL = 'time[datetime], [itemprop~="datePublished"][content], [itemprop~="dateModified"][content]';
  /** Text cut to n code points, with its spaces collapsed, so a huge value is never copied whole. */
  const capPageText = (s, n) => Array.from(String(s ?? "").slice(0, 4 * n).replace(/[\t\n\f\r ]+/g, " ").trim()).slice(0, n).join("");
  /** A date element's machine-readable value, as written: datetime on <time>, else content (≤ 60). */
  const dateValue = (el) => capPageText(el.matches("time[datetime]") ? el.getAttribute("datetime") : el.getAttribute("content"), 60);
  // Words that say which date a reader sees, as written before it: "Updated", "Last update", "Modified on",
  // "Laatst bijgewerkt op", "Gewijzigd op", "Mis à jour le", "Modifié le", "Geändert am", "Gepubliceerd:".
  // The role comes from the first group that matches. A date whose label isn't listed here has no role,
  // and is compared with every date: an update label missing here would make a page that agrees conflict.
  const MODIFIED_WORDS = String.raw`(?:(?:last|laatste)\s+|date\s+)?(?:updated?|modified|revised|edited)|(?:laatst\s+)?bijgewerkt|gewijzigd|aangepast|ge[uü]pdatet|geactualiseerd|(?:laatste\s+)?wijziging|(?:derni[eè]re\s+)?(?:mise?\s+[aà]\s+jour|modification)|modifi[eé]e?|actualis[eé]e?|(?:zuletzt\s+)?(?:aktualisiert|ge[aä]ndert)|(?:letzte\s+)?[aä]nderung`;
  const PUBLISHED_WORDS = String.raw`publish(?:ed)?|posted|gepubliceerd|geplaatst|publi[eé]|ver[oö]ffentlicht`;
  const DATE_LABEL_RE = new RegExp(String.raw`(?:^|[\s·|,;:–—(\[-])((${MODIFIED_WORDS})|(${PUBLISHED_WORDS}))(?:\s+(?:on|op|le|am|the))?\s*:?\s*$`, "iu");
  const OWN_LABEL_RE = new RegExp(String.raw`^((${MODIFIED_WORDS})|(${PUBLISHED_WORDS}))(?=[\s:]|$)`, "iu");
  const MODIFIED_HINT = /updat|modif/i;
  const PUBLISHED_HINT = /publish|posted|entry-date|post-date|created/i;
  // Dates that aren't the article's: menus, sidebars, footers, comments and other posts (WordPress's Query Loop
  // and Latest Posts block). Tables, lists and grids of other posts or events: inOtherEntries.
  const NOT_THE_ARTICLE = 'nav, [role="navigation"], aside, [role="complementary"], footer, [role="contentinfo"], .wp-block-query, .wp-block-post-template, .wp-block-latest-posts';
  /**
   * The items of a list or a grid: other posts or events when two or more of them show words of their own and a date
   * of one kind, or three or more show only a date of one kind (inOtherEntries).
   */
  const ENTRY_ITEM = "li, article";

  /** The words just before a date, within its line: the text of its previous siblings, or its wrapper's. */
  function dateLabel(el) {
    let text = "";
    for (let n = el, up = 0; n && up < 3 && !text.trim(); n = n.parentElement, up++) {
      if (n !== el && n.matches("p, div, li, td, th, dd, header, article, section, main, body")) break;
      for (let s = n.previousSibling; s && text.length < 120; s = s.previousSibling) text = (s.textContent || "") + text;
    }
    const m = text.slice(-120).replace(/[\t\n\f\r ]+/g, " ").match(DATE_LABEL_RE);
    return m ? { label: capPageText(m[0].replace(/^[^\p{L}]+/u, ""), 40), role: m[2] ? "modified" : "published" } : { label: "", role: "" };
  }

  /**
   * A date's role, "published", "modified" or "unknown": from its itemprop, its pubdate, its own class, the label
   * before it, its own words, else its wrapper's class. label: the words before it that gave the role.
   * @param {Element} el - an element of DATE_SEL
   * @param {boolean} visible - false for a <meta> or <link>, which has no words
   */
  function dateRole(el, visible) {
    const props = (el.getAttribute("itemprop") || "").split(/\s+/);
    const text = visible ? capPageText(cleanText(el), 60) : "";
    const { label, role: labelRole } = visible ? dateLabel(el) : { label: "", role: "" };
    const own = `${el.getAttribute("class") || ""} ${el.id || ""}`;
    const ownText = text.match(OWN_LABEL_RE);
    const parentHint = [el.parentElement, el.parentElement?.parentElement].map((p) => (p ? `${p.getAttribute("class") || ""} ${p.id || ""}` : "")).join(" ");
    const role = props.includes("datePublished") || el.hasAttribute("pubdate") ? "published"
      : props.includes("dateModified") ? "modified"
      : PUBLISHED_HINT.test(own) ? "published" : MODIFIED_HINT.test(own) ? "modified"
      : labelRole || (ownText ? (ownText[2] ? "modified" : "published") : "")
      || (PUBLISHED_HINT.test(parentHint) ? "published" : MODIFIED_HINT.test(parentHint) ? "modified" : "unknown");
    return { role, label, text, props };
  }

  /** A byline shows at most this many lines that are only a date: the published and the updated date. */
  const BYLINE_ONLY_DATES = 2;
  /**
   * Text that isn't an item's own words: its dates, an icon's title, the word an icon font draws its icon from
   * (hidden from screen readers), and a script.
   */
  const NOT_OWN_WORDS = `${DATE_SEL}, svg, script, style, noscript, [aria-hidden="true"]`;
  /**
   * Whether a list item shows a letter outside its dates: the title or the name that an item of other posts or
   * events has, and a line of the page's byline ("1 May 2023", an icon and a date, a date and "10:00") doesn't.
   * Reads the item only, without its dates, and stops at the first such text.
   */
  function hasOwnWords(item) {
    const skip = (n) => (n.nodeType !== 1 ? NodeFilter.FILTER_ACCEPT : n.matches(NOT_OWN_WORDS) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP);
    const walk = document.createTreeWalker(item, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: skip });
    for (let t = walk.nextNode(); t; t = walk.nextNode()) if (/\p{L}/u.test(t.data)) return true;
    return false;
  }

  /**
   * Whether a date belongs to other posts or events, not to the page (final check R2G-D1):
   * - a table without the page's h1 (an events table, a product's release date; a table that lays out the whole
   *   page holds the h1);
   * - an item of a list or a grid, an li or an article without an h1, of which two or more items of its list show a
   *   date and words of their own (hasOwnWords: a title, a name), each date of the same kind (each a published
   *   date, or each a date without a label), by the first date in each (a list of latest posts, an events list, a
   *   grid of post cards). A byline list keeps its dates: "Published" and "Updated" are two kinds, and an item that
   *   shows only its date is a line of the byline (merged review DIFF-2), up to BYLINE_ONLY_DATES of them: more
   *   items that show only a date of one kind are other dates too (the sessions of a course). The item that holds
   *   the page's h1 is the page's own.
   * @param {Element} el
   * @param {{lists: Map<Element, Object<string, boolean>>, holdsH1: Set<Element>|null}} seen - per read: each list
   *   is asked once, and the elements around the page's h1s are found once (a search of each item for an h1 made
   *   the work grow with dates times items)
   */
  function inOtherEntries(el, seen) {
    if (!seen.holdsH1) {
      seen.holdsH1 = new Set();
      for (const h of document.querySelectorAll("h1")) {
        for (let n = h.parentElement; n && !seen.holdsH1.has(n); n = n.parentElement) seen.holdsH1.add(n);
      }
    }
    const table = el.closest("table");
    if (table && !seen.holdsH1.has(table)) return true;
    for (let item = el.closest(ENTRY_ITEM); item?.parentElement; item = item.parentElement.closest(ENTRY_ITEM)) {
      if (seen.holdsH1.has(item)) return false;
      const list = item.parentElement;
      const key = item.localName;
      let byKind = seen.lists.get(list);
      if (!byKind) seen.lists.set(list, (byKind = {}));
      if (!Object.hasOwn(byKind, key)) {
        const withWords = [];
        const onlyDates = [];
        for (const c of list.children) {
          if (c.localName !== key) continue;
          const d = c.querySelector(DATE_SEL);
          if (d) (hasOwnWords(c) ? withWords : onlyDates).push(dateRole(d, !d.matches("meta, link")).role);
        }
        const oneKind = (roles, min) => roles.length >= min && roles.every((r) => r === roles[0]);
        byKind[key] = oneKind(withWords, 2) || oneKind(onlyDates, BYLINE_ONLY_DATES + 1);
      }
      if (byKind[key]) return true;
    }
    return false;
  }

  /**
   * Whether a date sits in the site's own header (a banner), not in an article's or a section's header.
   * A header outside them that holds an h1 is the post's own (a hero, or a theme without main or article),
   * unless main or article has an h1 too: then it is a site header with an h1 logo.
   * @param {() => boolean} contentHasH1 - whether main or article holds an h1, asked once per read
   */
  function inBanner(el, contentHasH1) {
    const h = el.closest('header, [role="banner"]');
    if (!h) return false;
    if (h.getAttribute("role") === "banner") return true;
    if (h.parentElement?.closest('article, aside, main, nav, section, [role="main"], [role="article"]')) return false;
    return !h.querySelector("h1") || contentHasH1();
  }

  /**
   * The dates an article shows at its top (X14), and the microdata dates readers never see: up to 3 of
   * each, as {i, datetime, text, role, label, visible, itemprop}. i is the element's place in DATE_SEL's
   * list, for the crosshair; itemprop: the element is itself a microdata datePublished or dateModified.
   * Left out: hidden dates, those in the site's header, menus, sidebars, footers, comments, WordPress's Query
   * Loop and Latest Posts block, tables, lists and grids of other posts or events (inOtherEntries), and those in or
   * after the main content's first paragraph of 20 or more words (related posts).
   * A <time> whose datetime doesn't start with a year is a duration or a time of day ("PT5M", "09:30").
   * A <meta> or <link> has no box: visible false, text "".
   * @param {{els: Element[]}|null} main - mainContent()
   * @param {string} inComments - the selector of comments (analyzeOnpage's IN_COMMENTS)
   */
  function readVisibleDates(main, inComments) {
    const firstLong = (main?.els || []).flatMap((m) => [...m.querySelectorAll("p")]).find((p) => countWords(cleanText(p)) >= 20) || null;
    const out = [];
    let shown = 0;
    let unseen = 0;
    let contentH1;
    const contentHasH1 = () => (contentH1 ??= !!document.querySelector('main h1, article h1, [role="main"] h1, [role="article"] h1'));
    const seen = { lists: new Map(), holdsH1: null };
    const all = document.querySelectorAll(DATE_SEL);
    for (let i = 0; i < all.length && (shown < 3 || unseen < 3); i++) {
      const el = all[i];
      const visible = !el.matches("meta, link");
      if (visible ? shown >= 3 : unseen >= 3) continue;
      if (el.closest(NOT_THE_ARTICLE) || el.closest(inComments) || inBanner(el, contentHasH1) || inOtherEntries(el, seen)) continue;
      if (firstLong && (firstLong.contains(el) || firstLong.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (visible && isHidden(el)) continue;
      const datetime = dateValue(el);
      const props = (el.getAttribute("itemprop") || "").split(/\s+/);
      const itemprop = props.includes("datePublished") || props.includes("dateModified");
      if (!datetime || (!itemprop && !/^\d{4}/.test(datetime))) continue;
      const { role, label, text } = dateRole(el, visible);
      out.push({ i, datetime, text, role, label, visible, itemprop });
      if (visible) shown++;
      else unseen++;
    }
    return out;
  }

  function findElement(target) {
    if (target?.kind === "heading") {
      // A consent banner or a re-render can add a heading above it, and the popup may show a saved
      // read: check it is the same heading (level and text), else look for it by those.
      const all = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"));
      const same = (h) => (target.level == null || h.tagName === `H${target.level}`) && (target.text == null || headingText(h) === target.text);
      const el = all[target.index];
      if (el && same(el)) return el;
      return target.text == null && target.level == null ? el || null : all.find(same) || null;
    }
    if (target?.kind === "image") {
      // The popup may show a saved result: refill the index from the page, then check it is the same image.
      if (!pageImages.length) document.querySelectorAll("img").forEach((img, i) => { pageImages[i] = img; });
      let el = typeof target.index === "number" ? pageImages[target.index] || null : null;
      if (el && (!document.contains(el) || (target.src && !imageUrls(el).has(target.src)))) el = null;
      if (!el && target.src) el = Array.from(document.querySelectorAll("img")).find((img) => imageUrls(img).has(target.src)) || null;
      // A CSS background image: find the element that paints it.
      if (!el && target.src) el = backgroundImageOwner(target.src);
      return el;
    }
    if (target?.kind === "vital") {
      // Only the last reading's elements, still in the page, and only when the reading described it the same
      // way: after a newer reading an index could stand for another element (after a reinjection, for none).
      // Classes changed since the reading (a carousel's active slide) don't matter.
      const v = Number.isInteger(target.index) ? vitalEls[target.index] || null : null;
      return v && v.el.isConnected && (target.desc == null || v.desc === target.desc) ? v.el : null;
    }
    if (target?.kind === "date") {
      // The same list visibleDates counts in: check it is the same date, else look for it by its value.
      const all = Array.from(document.querySelectorAll(DATE_SEL));
      const same = (el) => target.datetime == null || dateValue(el) === target.datetime;
      const el = typeof target.index === "number" ? all[target.index] : null;
      if (el && same(el)) return el;
      return target.datetime == null ? null : all.find(same) || null;
    }
    if (target?.kind === "link") {
      if (!pageLinks.length) collectLinks().forEach((a, i) => { pageLinks[i] = a; });
      let el = pageLinks[target.index] || null;
      const hrefOf = (a) => linkKind(a).u?.href || a.getAttribute("href") || "";
      if (el && (!document.contains(el) || (target.href && hrefOf(el) !== target.href))) el = null;
      if (!el && target.href) el = collectLinks().find((a) => hrefOf(a) === target.href) || null;
      return el;
    }
    if (target?.kind === "a11y") {
      // A saved result, or a page changed since: build the list again, at most once per request (a
      // request's targets are all looked up before its microtasks run). The element counts only if it is
      // the same kind of element with the descriptor it had when the list was read, so a list filled by a
      // later read never shows another element, and a class the page adds later (an open menu) doesn't lose it.
      const at = () => (typeof target.index === "number" ? a11yEls[target.index] : null);
      let entry = at();
      if ((!entry || !document.contains(entry.el)) && !a11yRebuilt) {
        a11yRebuilt = true;
        queueMicrotask(() => { a11yRebuilt = false; });
        collectA11y();
        entry = at();
      }
      if (!entry || !document.contains(entry.el) || entry.el.localName !== target.tag || (target.desc != null && entry.desc !== target.desc)) return null;
      return entry.el;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Accessibility basics (N2): common problems a script can spot
  // ---------------------------------------------------------------------------

  // Counts are exact up to these caps; each check lists at most A11Y_ITEMS elements.
  const A11Y_CAP = { fields: 2000, links: 5000, buttons: 2000, tabindex: 2000, aria: 2000 };
  const A11Y_ITEMS = 100;
  // Icon fonts draw from the Private Use Areas; zero-width characters and a soft hyphen draw nothing.
  const NO_NAME_CHARS = /[\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}\u{200B}-\u{200D}\u{2060}\u{FEFF}\u{AD}]/gu;
  const hasNameText = (s) => /\S/.test(String(s ?? "").slice(0, 2000).replace(NO_NAME_CHARS, ""));
  /**
   * At most n code points of a page string, whitespace collapsed; "…" where cut. Control and format
   * characters (direction marks, zero-width ones) become CSS escapes ("\202e "), so they can't turn a
   * line around or hide in a descriptor, and the descriptor still reads as a selector.
   */
  const a11yCut = (s, n) => {
    const c = Array.from(String(s ?? "").slice(0, 4 * n).replace(/\s+/g, " ").trim()
      .replace(/[\p{Cc}\p{Cf}]/gu, (ch) => `\\${ch.codePointAt(0).toString(16)} `).trim());
    return c.length > n ? `${c.slice(0, n - 1).join("")}…` : c.join("");
  };
  // Field types a placeholder names (HTML-AAM): text-like inputs; an unknown type is a text field.
  const PLACEHOLDER_TYPES = new Set(["text", "search", "url", "tel", "email", "password", "number"]);
  const BUTTON_INPUTS = new Set(["button", "submit", "reset", "image"]);
  const firstRole = (el) => (el.getAttribute("role") || "").trim().split(/\s+/)[0].toLowerCase();

  /** The first 20 ids of an IDREF list, read without splitting the whole attribute. */
  function idrefs(el, attr) {
    const s = el.getAttribute(attr) || "";
    const out = [];
    const re = /[^\t\n\f\r ]+/g;
    for (let m; out.length < 20 && (m = re.exec(s));) out.push(m[0]);
    return out;
  }

  /**
   * A short, CSS-like descriptor: the tag, then #id or the first two classes, then an input's type (when
   * it has one) and a field's name, then a role. At most 80 characters. The crosshair compares it to find the same element again.
   */
  function describeEl(el) {
    let d = el.localName;
    const id = attrOf(el, "id").slice(0, 200).trim();
    if (id) d += `#${id}`;
    else d += attrOf(el, "class").slice(0, 400).trim().split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join("");
    if (el.localName === "input" && el.hasAttribute("type")) d += `[type=${el.type}]`;
    const name = attrOf(el, "name").slice(0, 200).trim();
    if (name && /^(input|select|textarea)$/.test(el.localName)) d += `[name=${name}]`;
    const role = firstRole(el).slice(0, 40);
    if (role && el.localName !== "button") d += `[role=${role}]`;
    return a11yCut(d, 80);
  }

  /**
   * What a node's own subtree says as a name, for links, buttons, labels and aria-labelledby targets:
   * text (not in aria-hidden, script, style, noscript or template; an svg's <title> is text too), an
   * image's alt or title, a descendant's title, aria-label or aria-labelledby. Private Use Area glyphs are
   * no name. "custom": nothing found, but a custom element or a shadow root may hold one. Also returns the
   * elements walked (at most 50), for their generated content, and, for a link or button with only images,
   * the images without an alt attribute.
   */
  function contentName(root, refText) {
    const els = [];
    const imgs = [];
    let custom = root.localName.includes("-") || !!root.shadowRoot;
    let other = false; // something besides images without alt
    const stack = [...root.childNodes].reverse();
    let seen = 0;
    while (stack.length) {
      const n = stack.pop();
      // A link or button with this much inside has a name somewhere; reading on would only cost time.
      if (++seen > 2000) return { named: true };
      if (n.nodeType === 3) { if (hasNameText(n.data)) return { named: true }; continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (tag === "script" || tag === "style" || tag === "noscript" || tag === "template") continue;
      if ((n.getAttribute("aria-hidden") || "").trim().toLowerCase() === "true") continue;
      if (hasNameText(n.getAttribute("aria-label")) || idrefs(n, "aria-labelledby").some(refText)) return { named: true };
      if (tag === "img") {
        if (hasNameText(n.getAttribute("alt")) || hasNameText(n.getAttribute("title"))) return { named: true };
        if (n.hasAttribute("alt")) other = true;
        else imgs.push(n);
        continue;
      }
      if (hasNameText(n.getAttribute("title"))) return { named: true };
      if (tag.includes("-") || n.shadowRoot) custom = true;
      if (els.length < 50) els.push(n);
      for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push(n.childNodes[i]);
    }
    return { named: false, custom, els, imgs: !other ? imgs : [] };
  }

  /**
   * Generated content (::before, ::after) of the element and its descendants: "name" when it holds text,
   * "" when there is none or only icon-font glyphs. attr() and counter() can't be read here: a name.
   */
  function pseudoName(els) {
    for (const el of els) {
      for (const which of ["::before", "::after"]) {
        let c;
        try { c = String(getComputedStyle(el, which).content || ""); } catch { continue; }
        if (!c || c === "none" || c === "normal") continue;
        // Too long to judge cheaply (the patterns below would take seconds): when in doubt, a name.
        if (c.length > 4000) return true;
        if (/\b(attr|counters?)\(/i.test(c)) return true;
        // Strings only; url(…) is an image, and its alt text follows a "/" as another string.
        const rest = c.replace(/url\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^)]*)\)/gi, "");
        for (const m of rest.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)) {
          const text = (m[1] ?? m[2]).replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_, hex, ch) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff) || 0xfffd) : ch));
          if (hasNameText(text)) return true;
        }
      }
    }
    return false;
  }

  /** Out of reach of a screen reader: hidden, aria-hidden, inert or Needle's own. */
  function a11yHidden(el) {
    if (el.closest('[aria-hidden="true" i], [inert], [data-needle-inserted]')) return true;
    return typeof el.checkVisibility === "function" ? !el.checkVisibility({ visibilityProperty: true }) : isHidden(el);
  }

  /**
   * N2's checks: form fields without a label, links without text, buttons without a name, positive
   * tabindex, and aria-labelledby or aria-describedby naming an id that isn't on the page. Fills a11yEls.
   * Never reads a field's value or state.
   * @param {(el: Element) => string} [categorize] - where an item sits; left out when only a11yEls is needed
   * @param {Element[]} [images] - the page's <img> elements by index (pageImages), for image-only links and buttons
   */
  function collectA11y(categorize = null, images = null) {
    a11yEls.length = 0;
    const checked = { fields: 0, links: 0, buttons: 0, tabindex: 0, aria: 0 };
    const counts = { fieldsNoLabel: 0, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0, ariaMissingRefs: 0, notChecked: 0 };
    const items = { fieldsNoLabel: [], linksNoName: [], buttonsNoName: [], positiveTabindex: [], ariaMissingRefs: [] };
    const capped = { fields: false, links: false, buttons: false, tabindex: false, aria: false };
    const imageLinks = [];
    const imageButtons = [];
    const imgIndex = images ? new Map(images.map((img, i) => [img, i])) : null;
    // The images inside a nameless link or button (their indexes in `images`, at most 5): their alt text would be its name.
    const imagesOf = (c) => (imgIndex && c.imgs.length ? c.imgs.map((img) => imgIndex.get(img)).filter((i) => i != null).slice(0, 5) : []);
    const textOf = new Map();
    // An aria-labelledby target with text gives a name, hidden or not (accname 2B), and so does an
    // aria-label or an image's alt on it or inside it. Followed one step only, as accname does.
    const refText = (id) => {
      const t = document.getElementById(id);
      if (!t) return false;
      if (!textOf.has(t)) textOf.set(t, hasNameText(t.textContent) || hasNameText(t.getAttribute("aria-label")) || hasNameText(t.getAttribute("alt")) || contentName(t, () => false).named);
      return textOf.get(t);
    };
    const own = (el) => !el.closest("[data-needle-inserted]");
    const scan = (selector, cap, kind) => {
      const all = document.querySelectorAll(selector);
      const out = [];
      for (const el of all) {
        if (!own(el)) continue;
        if (out.length === cap) { capped[kind] = true; break; }
        out.push(el);
      }
      return out;
    };
    const add = (key, el, extra = {}) => {
      counts[key]++;
      if (items[key].length >= A11Y_ITEMS) return;
      const desc = describeEl(el);
      a11yEls.push({ el, desc });
      const it = { i: a11yEls.length - 1, tag: el.localName, desc, ...extra };
      if (categorize) it.context = categorize(el);
      items[key].push(it);
    };
    const labelled = (el) => hasNameText(el.getAttribute("aria-label")) || idrefs(el, "aria-labelledby").some(refText) || hasNameText(el.getAttribute("title"));
    // A <label> is named by its content, as a link is: text, an image's alt, an aria-label inside it (HTML-AAM).
    const byLabels = (el) => [...(el.labels || [])].some((l) => {
      if (hasNameText(l.textContent)) return true;
      const c = contentName(l, refText);
      return c.named || c.custom || pseudoName([l, ...c.els]); // a custom element inside: can't tell, so named
    });
    const each = (list, fn) => list.forEach((el) => { try { fn(el); } catch { counts.notChecked++; } });

    // Form fields.
    const fields = scan("input, select, textarea", A11Y_CAP.fields, "fields").filter((el) => el.localName !== "input" || !(el.type === "hidden" || BUTTON_INPUTS.has(el.type)));
    checked.fields = fields.length;
    each(fields, (el) => {
      if (labelled(el) || byLabels(el)) return;
      const textLike = el.localName === "textarea" || (el.localName === "input" && PLACEHOLDER_TYPES.has(el.type));
      if (textLike && (hasNameText(el.getAttribute("placeholder")) || hasNameText(el.getAttribute("aria-placeholder")))) return;
      if (!a11yHidden(el)) add("fieldsNoLabel", el);
    });

    // Elements named by their content, links and buttons alike: text, generated content, custom elements.
    const nameless = (el) => {
      const c = contentName(el, refText);
      if (c.named || pseudoName([el, ...c.els])) return null;
      return c;
    };

    // Links ("#" links too). A link with role=button is a button.
    const links = scan("a[href]", A11Y_CAP.links, "links").filter((a) => firstRole(a) !== "button");
    checked.links = links.length;
    each(links, (a) => {
      if (labelled(a)) return;
      const c = nameless(a);
      if (!c || a11yHidden(a)) return;
      if (c.custom) { counts.notChecked++; return; }
      const raw = a.getAttribute("href") || "";
      let href;
      try { href = new URL(raw, document.baseURI).href; } catch { href = raw; }
      const imgs = imagesOf(c);
      if (imgs.length) imageLinks.push(imgs);
      add("linksNoName", a, { href: a11yCut(href, 300), ...(imgs.length ? { imgs } : {}) });
    });

    // Buttons: <button>, button-like inputs, and anything whose role is button.
    const buttons = scan('button, input[type="button" i], input[type="submit" i], input[type="reset" i], input[type="image" i], [role~="button" i]', A11Y_CAP.buttons, "buttons")
      .filter((el) => el.localName === "button" || el.localName === "input" || firstRole(el) === "button");
    checked.buttons = buttons.length;
    each(buttons, (el) => {
      if (el.localName === "input") {
        // Submit and reset have default names; an image button is named by its alt.
        if (el.type === "submit" || el.type === "reset" || labelled(el) || byLabels(el)) return;
        if (el.type === "image" ? hasNameText(el.getAttribute("alt")) : hasNameText(el.getAttribute("value"))) return;
        if (!a11yHidden(el)) add("buttonsNoName", el, el.type === "image" ? { image: true } : {});
        return;
      }
      if (labelled(el) || (el.localName === "button" && byLabels(el))) return;
      const c = nameless(el);
      if (!c || a11yHidden(el)) return;
      if (c.custom) { counts.notChecked++; return; }
      // An image button: lib/a11y.js counts it under img-alt when its images are content images without alt.
      const imgs = imagesOf(c);
      if (imgs.length) imageButtons.push(imgs);
      add("buttonsNoName", el, imgs.length ? { imgs } : {});
    });

    // Positive tabindex: aria-hidden leaves an element in the keyboard order, so only what can't be focused is skipped.
    const tabbed = scan("[tabindex]", A11Y_CAP.tabindex, "tabindex");
    checked.tabindex = tabbed.length;
    each(tabbed, (el) => {
      const raw = el.getAttribute("tabindex") || "";
      if (!(parseInt(raw, 10) > 0) || el.closest("[inert]")) return;
      if (typeof el.checkVisibility === "function" ? !el.checkVisibility({ visibilityProperty: true }) : isHidden(el)) return;
      add("positiveTabindex", el, { value: a11yCut(raw, 20) });
    });

    // ARIA references to ids that aren't on the page: one per element and attribute.
    const refs = scan("[aria-labelledby], [aria-describedby]", A11Y_CAP.aria, "aria");
    each(refs, (el) => {
      for (const attr of ["aria-labelledby", "aria-describedby"]) {
        if (!el.hasAttribute(attr)) continue;
        checked.aria++;
        const missing = [...new Set(idrefs(el, attr).filter((id) => !document.getElementById(id)))];
        if (missing.length && !a11yHidden(el)) add("ariaMissingRefs", el, { attr, ids: missing.slice(0, 5).map((id) => a11yCut(id, 40)) });
      }
    });

    return { v: 1, checked, counts, items, imageLinks, imageButtons, capped };
  }

  /**
   * A ring drawn over the element in its own layer, so it stays visible when the
   * element sits in a box that clips its outline (cards with overflow: hidden).
   */
  function showLocator(el) {
    document.querySelectorAll('[data-needle-inserted="locator"]').forEach((n) => n.remove());
    const r = el.getBoundingClientRect();
    const box = document.createElement("div");
    box.dataset.needleInserted = "locator";
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = [
      "position:absolute", "pointer-events:none", "z-index:2147483647", "box-sizing:border-box",
      `left:${r.left + window.scrollX - 6}px`, `top:${r.top + window.scrollY - 6}px`,
      `width:${r.width + 12}px`, `height:${r.height + 12}px`,
      "border:3px solid #FF6A55", "box-shadow:0 0 0 3px #FFFFFF, 0 0 0 6px #141312, inset 0 0 0 3px #FFFFFF",
      "border-radius:4px"
    ].join(";");
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2500);
  }

  const ISSUE_COLORS = { critical: "#A8241C", high: "#A8241C", medium: "#7A4A00", low: "#141312" };

  /**
   * Mark every problem on the page at once: a ring around each element and a
   * label with what is wrong. Items: [{target, label, severity}].
   */
  function highlightIssues(items) {
    unhighlightIssues();
    bgIndex = null;
    const byEl = new Map();
    let hidden = 0;
    let missing = 0;
    for (const it of items.slice(0, 200)) {
      const el = findElement(it.target);
      if (!el) { missing++; continue; }
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) { hidden++; continue; }
      if (!byEl.has(el)) byEl.set(el, []);
      byEl.get(el).push(it);
    }
    for (const [el, list] of byEl) {
      const r = el.getBoundingClientRect();
      const left = r.left + window.scrollX;
      const top = r.top + window.scrollY;
      const worst = list.map((i) => i.severity).sort((a, b) => ["critical", "high", "medium", "low"].indexOf(a) - ["critical", "high", "medium", "low"].indexOf(b))[0];
      const box = document.createElement("div");
      box.dataset.needleInserted = "issue";
      box.setAttribute("aria-hidden", "true");
      box.style.cssText = [
        "position:absolute", "pointer-events:none", "z-index:2147483646", "box-sizing:border-box",
        `left:${left - 4}px`, `top:${top - 4}px`, `width:${r.width + 8}px`, `height:${r.height + 8}px`,
        "border:3px solid #FF6A55", "box-shadow:0 0 0 2px #FFFFFF, 0 0 0 4px #141312", "border-radius:3px"
      ].join(";");
      const label = document.createElement("div");
      label.dataset.needleInserted = "issue";
      label.setAttribute("aria-hidden", "true");
      label.textContent = list.map((i) => i.label).join(" · ");
      label.style.cssText = [
        "position:absolute", "pointer-events:none", "z-index:2147483647",
        `left:${Math.max(0, left - 4)}px`, `top:${Math.max(0, top - 26)}px`, "max-width:420px",
        `background:${ISSUE_COLORS[worst] || "#141312"}`, "color:#FFFFFF", "font:700 12px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
        "padding:3px 7px", "border-radius:2px", "box-shadow:0 0 0 2px #FFFFFF", "white-space:nowrap", "overflow:hidden", "text-overflow:ellipsis",
        "letter-spacing:0", "text-transform:none"
      ].join(";");
      document.body.append(box, label);
    }
    return { ok: true, shown: byEl.size, hidden, missing };
  }

  function unhighlightIssues() {
    document.querySelectorAll('[data-needle-inserted="issue"]').forEach((n) => n.remove());
    return { ok: true };
  }

  function highlightElement(target) {
    bgIndex = null;
    const el = findElement(target);
    if (!el) return { ok: false };
    const rect = el.getBoundingClientRect();
    const hidden = rect.width === 0 && rect.height === 0;

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    if (!hidden && document.body) showLocator(el);
    // Keep the element's own outline from before the first highlight, even when
    // it is highlighted again within 2.5 s.
    let saved = highlighted.get(el);
    if (saved) clearTimeout(saved.timer);
    else {
      saved = { outline: el.style.outline, outlineOffset: el.style.outlineOffset, hadStyle: el.hasAttribute("style") };
      highlighted.set(el, saved);
    }
    el.style.outline = "3px solid #FF6A55";
    el.style.outlineOffset = "3px";
    saved.timer = setTimeout(() => {
      el.style.outline = saved.outline;
      el.style.outlineOffset = saved.outlineOffset;
      // Leave no empty style="" behind on elements that had none.
      if (!saved.hadStyle && !el.getAttribute("style")) el.removeAttribute("style");
      highlighted.delete(el);
    }, 2500);
    return hidden ? { ok: true, hidden: true } : { ok: true };
  }

  // ---------------------------------------------------------------------------
  // Speed measurements from this visit (GET_VITALS, N1)
  // ---------------------------------------------------------------------------

  // What Chrome recorded for this page since it started loading: the largest element's candidates, the
  // layout shifts and the page's visibility. Read in this isolated world, synchronously: right after
  // observe({type, buffered: true}), takeRecords() holds every buffered entry, and no callback comes
  // (measured in Chrome 158, notes/design-1.1.0/probes/RESULTS.md "N1 spike"). Nothing is changed in the
  // page and nothing is kept but the elements, for the crosshairs. Only copies: lib/vitals.js decides.
  // Every list and every text is capped; elements are described by tag, id, classes and, for a form
  // field, its type and name: never its value or its HTML.
  const VITALS_MAX = { lcps: 150, shifts: 150, src: 5, els: 60, vis: 50, desc: 80, text: 80, url: 500, path: 300, tag: 40 };
  // Chrome records a largest-contentful-paint entry only once the frame that painted the element is on screen. An
  // image that ends the load is painted in a frame after the load event: in the 1.1.0 browser round (part 3, F1) its
  // entry came 8–12 ms after the load, and a read at the load event had only the text before it. A read asked for
  // within this long after the load waits until then; a page that loaded earlier is read at once. A prerendered page
  // paints for its visitor only once it is shown (activationStart), so that counts as its load here.
  const VITALS_SETTLE_MS = 1000;

  /** How long GET_VITALS waits before it reads: 0, unless the page's load event ended (or a prerendered page was
   *  shown) less than VITALS_SETTLE_MS ago. A page still loading is read at once: the card says it was loading. */
  function vitalsSettleMs() {
    if (document.readyState !== "complete") return 0;
    let nav;
    try { nav = performance.getEntriesByType("navigation")[0]; } catch { nav = null; }
    const at = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
    const end = at(nav?.loadEventEnd);
    if (!end) return 0;
    const left = Math.max(end, at(nav?.activationStart)) + VITALS_SETTLE_MS - performance.now();
    return left > 0 ? Math.ceil(Math.min(left, VITALS_SETTLE_MS)) : 0;
  }

  /** At most n code points; text cuts end in "…". */
  function capText(s, n, more = "") {
    const str = String(s ?? "");
    // A code point is at most two UTF-16 units: this slice holds more than n of them whenever str does.
    const a = Array.from(str.slice(0, n * 2 + 2));
    return a.length > n ? `${a.slice(0, n - more.length).join("")}${more}` : str;
  }

  /** "img#hero.hero.hero-main", "input#email[type=email][name=email]". */
  function describeVitalEl(el) {
    const tag = el.localName || String(el.nodeName || "").toLowerCase();
    const classes = Array.from(el.classList || []).slice(0, 2).map((c) => `.${c}`).join("");
    const field = tag === "input" ? ["type", "name"].map((a) => (el.hasAttribute(a) ? `[${a}=${el.getAttribute(a)}]` : "")).join("") : "";
    return capText(`${tag}${el.id ? `#${el.id}` : ""}${classes}${field}`, VITALS_MAX.desc);
  }

  /** The words of a text element, without scripts and styles, spaces folded; enough for 80 code points. */
  function vitalText(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest("script,style,noscript,template") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    let out = "";
    for (let n = walker.nextNode(); n && out.length < 1000; n = walker.nextNode()) out += n.data.slice(0, 1000);
    return capText(out.replace(/\s+/g, " ").trim(), VITALS_MAX.text, "…");
  }

  function readVitals() {
    const PO = typeof PerformanceObserver === "function" ? PerformanceObserver : null;
    const types = PO && Array.isArray(PO.supportedEntryTypes) ? PO.supportedEntryTypes : [];
    const supported = { lcp: types.includes("largest-contentful-paint"), cls: types.includes("layout-shift") };
    if (!supported.lcp && !supported.cls) return { v: 1, supported };
    const take = (type) => {
      if (!types.includes(type)) return [];
      const observer = new PO(() => {});
      try {
        observer.observe({ type, buffered: true });
        return Array.from(observer.takeRecords());
      } catch {
        return [];
      } finally {
        observer.disconnect();
      }
    };
    const byType = (type) => { try { return Array.from(performance.getEntriesByType(type)); } catch { return []; } };
    const finite = (n) => (typeof n === "number" && Number.isFinite(n) ? n : 0);

    vitalEls.length = 0;
    const index = new Map();
    const imgs = Array.from(document.querySelectorAll("img"));
    const lazyAttrs = [...LAZY_SRC_ATTRS, "data-srcset"];
    const els = [];
    // A Text node (a shift's source can be one) stands for the element that holds it (review C4). -1: Chrome
    // gave no element Needle can point at (inside a shadow root, or gone from the page); -2: an element in the
    // page past the 60 Needle describes.
    const elementOf = (node) => {
      const el = node?.nodeType === 3 ? node.parentElement : node;
      return el && el.nodeType === 1 && el.isConnected ? el : null;
    };
    const register = (node, withText) => {
      const el = elementOf(node);
      if (!el) return -1;
      if (index.has(el)) return index.get(el);
      if (els.length >= VITALS_MAX.els) return -2;
      const isImg = el.localName === "img";
      const desc = describeVitalEl(el);
      els.push({
        tag: capText(el.localName || "", VITALS_MAX.tag),
        desc,
        text: withText ? vitalText(el) : "",
        imgDomIndex: isImg ? imgs.indexOf(el) : -1,
        lazy: isImg && (el.loading === "lazy" || lazyAttrs.some((a) => el.hasAttribute(a))),
        fetchpriority: capText((el.getAttribute("fetchpriority") || "").toLowerCase(), 20)
      });
      vitalEls.push({ el, desc });
      index.set(el, els.length - 1);
      return els.length - 1;
    };

    const sizes = new Map(byType("resource").map((r) => [r.name, finite(r.encodedBodySize)]));
    // The last candidates are the ones that count; the largest element (the last) is registered first.
    const candidates = take("largest-contentful-paint").slice(-VITALS_MAX.lcps);
    const elOf = new Map();
    for (let i = candidates.length - 1; i >= 0; i--) {
      const c = candidates[i];
      elOf.set(c, register(c.element, !c.url));
    }
    const lcps = candidates.map((c) => ({ t: finite(c.startTime), size: finite(c.size), url: capText(c.url || "", VITALS_MAX.url), bytes: c.url ? sizes.get(c.url) || 0 : 0, el: elOf.get(c) }));
    const allShifts = take("layout-shift");
    const kept = allShifts.slice(0, VITALS_MAX.shifts);
    // The places left go to the elements behind the score first. The shifts are grouped in session windows by
    // the score's own rule (lib/vitals.js clsWindows: a shift right after input doesn't count; a window goes
    // on while the gap is under 1 s and the whole under 5 s). The worst window's elements come first, by
    // their share of it, counted as clsWindows counts them (a Text node as its element, each element once
    // per shift, summed in time order; ties in the order they first moved). Then the other windows, largest
    // first, each by its largest shift, then the shifts no window counts. So the elements the card lists as
    // moved most are the ones it would list with no limit. (sort is stable: of two equal windows the first
    // comes first, the one clsWindows picks.)
    const at = (s) => finite(s.startTime);
    const byValue = (a, b) => finite(b.value) - finite(a.value);
    const windows = [];
    for (const s of [...kept].sort((a, b) => at(a) - at(b))) {
      if (s.hadRecentInput || finite(s.value) < 0) continue;
      const w = windows[windows.length - 1];
      if (w && at(s) - w.last < 1000 && at(s) - w.first < 5000) {
        w.last = at(s);
        w.value += finite(s.value);
        w.shifts.push(s);
      } else {
        windows.push({ first: at(s), last: at(s), value: finite(s.value), shifts: [s] });
      }
    }
    windows.sort((a, b) => b.value - a.value);
    const share = new Map();
    for (const s of windows[0]?.shifts || []) {
      const seen = new Set();
      for (const a of Array.from(s.sources || []).slice(0, VITALS_MAX.src)) {
        const el = elementOf(a?.node);
        if (!el || seen.has(el)) continue;
        seen.add(el);
        share.set(el, (share.get(el) || 0) + finite(s.value));
      }
    }
    for (const [el] of [...share].sort((a, b) => b[1] - a[1])) register(el, false);
    const counted = windows.flatMap((w) => w.shifts.sort(byValue));
    const inWindow = new Set(counted);
    const uncounted = kept.filter((x) => !inWindow.has(x)).sort(byValue);
    const srcOf = new Map();
    for (const s of [...counted, ...uncounted]) {
      srcOf.set(s, Array.from(s.sources || []).slice(0, VITALS_MAX.src).map((a) => register(a?.node, false)));
    }
    const shifts = kept.map((s) => ({ t: finite(s.startTime), value: finite(s.value), recent: !!s.hadRecentInput, src: srcOf.get(s) }));
    const nav = byType("navigation")[0];
    const pathOf = (u) => { try { return new URL(u, location.href).pathname; } catch { return ""; } };
    return {
      v: 1, supported,
      readyState: document.readyState,
      navType: capText(nav?.type || "", 20),
      activationStart: finite(nav?.activationStart),
      navPath: capText(nav?.name ? pathOf(nav.name) : "", VITALS_MAX.path),
      path: capText(location.pathname, VITALS_MAX.path),
      vis: byType("visibility-state").slice(0, VITALS_MAX.vis).map((e) => ({ name: e.name === "hidden" ? "hidden" : "visible", t: finite(e.startTime) })),
      lcps, shifts, shiftCount: allShifts.length, els
    };
  }

  // ---------------------------------------------------------------------------
  // On-page analysis
  // ---------------------------------------------------------------------------

  function analyzeOnpage() {
    // Whether the page itself had loaded when it was read: a read made before then is drawn, not recorded. Chrome's
    // tab status can't tell, as it also counts frames that are still loading.
    const readyState = document.readyState;
    // Analyse the page as served; the popup turns its overlay buttons off after this.
    unhighlightHeadings();
    unhighlightLinks();
    unhighlightIssues();
    docHeightCache = 0;
    const $$ = (sel) => Array.from(document.querySelectorAll(sel));

    const getMeta = (name) => {
      const el = document.querySelector(`meta[name="${name}" i]`) ||
                 document.querySelector(`meta[property="${name}"]`);
      // Templates often wrap the value in newlines and indents; Google shows it with single spaces.
      return (el?.getAttribute("content") || "").replace(/[ \t\n\f\r]+/g, " ").trim();
    };

    const headings = $$("h1, h2, h3, h4, h5, h6").map(h => ({
      level: parseInt(h.tagName.slice(1), 10),
      text: headingText(h),
      hidden: isHidden(h)
    }));

    const main = mainContent();
    const categorize = (el) => categorizeWithMain(el, mainBoxOf(main, el));
    // The author's byline, and the author boxes themes put under an article. A commenter's name
    // (Genesis marks it itemprop="author" too) is not the byline.
    const IN_COMMENTS = '[itemprop="comment"], .comment, .comments, #comments, .comment-list, .commentlist, .comments-section, #substack-comments, ol.notes li.note';
    // WordPress block themes write the byline as .wp-block-post-author-name (no rel, no .author). In a
    // query loop (a blog index, "More posts") it is another post's.
    const bylineEl = [...(document.body?.querySelectorAll('a[rel~="author"], .author, .byline, [itemprop="author"]:not(meta):not(link), .wp-block-post-author-name, .wp-block-post-author__name') || [])]
      .find((e) => !e.closest(IN_COMMENTS) && !e.closest(".wp-block-query, .wp-block-post-template")) || null;
    const AUTHOR_BIO = '.author-bio, .author-description, .author__bio, .author__description, .author-box, .about-author, .author-info, .post-author-bio, .entry-author-bio, .saboxplugin-desc, [itemprop="author"] [itemprop="description"], .wp-block-post-author__bio, .wp-block-post-author-biography, .elementor-author-box__bio';

    pageLinks.length = 0;
    const linkDetails = collectLinks().map((a, i) => {
      const k = linkKind(a);
      const rels = (a.getAttribute("rel") || "").toLowerCase().split(/\s+/);
      // Google reads an image link's alt, else the title attribute, as its anchor text.
      const text = (cleanText(a) || a.querySelector('img[alt]:not([alt=""])')?.getAttribute("alt")?.trim() || a.getAttribute("title")?.trim() || "");
      const shortText = Array.from(text).slice(0, 100).join("");
      pageLinks[i] = a;
      return {
        index: i,
        href: k.u ? k.u.href : k.raw,
        text: shortText,
        internal: k.internal,
        external: k.external,
        nofollow: rels.includes("nofollow"),
        ugc: rels.includes("ugc"),
        sponsored: rels.includes("sponsored"),
        author: rels.includes("author"),
        me: rels.includes("me"),
        // In the comments (or Tumblr's notes): the commenters' links, not the article's sources. A
        // "Notes" section of endnotes (Quarto, R Markdown) is the article's own.
        comment: !!a.closest(IN_COMMENTS),
        // A link around a picture (Blogger and Substack link every image to its file).
        // A lightbox may add hidden or overlay text ("Afbeelding vergroten"); an icon is usually an svg, so not that.
        image: !!a.querySelector('img, picture, [role="img"]') || (!cleanText(a) && !!a.querySelector("svg")),
        // WordPress's toolbar, shown to a logged-in owner: its links are WordPress's, not the site's.
        toolbar: !!a.closest("#wpadminbar"),
        broken: !k.raw.trim(),
        context: categorize(a)
      };
    });

    const internal = linkDetails.filter(l => l.internal).length;
    const external = linkDetails.filter(l => l.external).length;
    // Sources the text cites: external links in the main content, not the footer or social icons.
    const externalInMain = linkDetails.filter(l => l.external && l.context === "main").length;
    const nofollow = linkDetails.filter(l => l.nofollow).length;
    const broken = linkDetails.filter(l => l.broken).length;

    const byContext = { header: 0, nav: 0, breadcrumb: 0, main: 0, sidebar: 0, footer: 0, other: 0 };
    linkDetails.forEach(l => { byContext[l.context]++; });

    // File sizes from the Performance API. encodedBodySize is the file size;
    // transferSize is ~300 bytes for any 304 revalidation, so it is not used.
    // 0 = unknown, and the popup asks the server instead.
    const resourceMap = {};
    performance.getEntriesByType("resource").forEach(r => {
      if (r.initiatorType === "img" || r.initiatorType === "image" || r.initiatorType === "css" ||
          /\.(jpe?g|png|gif|webp|avif|svg|bmp)(\?|$)/i.test(r.name)) {
        resourceMap[r.name] = { encodedBodySize: r.encodedBodySize };
      }
    });

    const bgImageEls = [];
    const seenBg = new Set();
    const bgCandidates = document.querySelectorAll("div, section, header, footer, aside, article, main, span, a, button, li, figure");
    const scanLen = Math.min(bgCandidates.length, 1500);
    for (let i = 0; i < scanLen; i++) {
      const el = bgCandidates[i];
      const box = el.getBoundingClientRect();
      if (!box.width && !box.height) continue; // display:none or empty: not shown
      try {
        const bg = getComputedStyle(el).backgroundImage;
        if (!bg || bg === "none" || !bg.includes("url(")) continue;
        for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
          const u = m[1];
          if (!u || u.startsWith("data:")) continue;
          const src = resolveUrl(u);
          if (seenBg.has(src)) continue;
          seenBg.add(src);
          bgImageEls.push({ el, src });
        }
      } catch {}
    }

    const bgImages = bgImageEls.map(({ el, src }) => {
      const ext = (src.match(/\.([a-z0-9]+)(?:\?|$)/i)?.[1] || "").toLowerCase();
      const bytes = resourceMap[src]?.encodedBodySize || 0;
      const rect = el.getBoundingClientRect();
      return {
        src,
        alt: "",
        altMissing: false,
        naturalWidth: 0,
        naturalHeight: 0,
        displayedWidth: Math.round(rect.width),
        displayedHeight: Math.round(rect.height),
        lazy: false,
        format: ext || "unknown",
        bytes,
        oversized: bytes > 100 * 1024,
        downscaled: false,
        brokenLoad: false,
        context: categorize(el),
        isBackground: true
      };
    });

    const viewportH = window.innerHeight || 800;

    // Lazy-loading plugins put the real URL in a data-* attribute and show a placeholder.
    const LAZY_ATTRS = [...LAZY_SRC_ATTRS, "data-srcset"];
    const realImageSrc = (img) => {
      for (const attr of LAZY_ATTRS) {
        const v = img.getAttribute(attr);
        if (v && !v.startsWith("data:")) {
          return resolveUrl(attr === "data-srcset" ? parseSrcset(v)[0]?.u || "" : v);
        }
      }
      return img.currentSrc || img.src || "";
    };

    // The srcset candidates of an <img> and its <picture> sources: [{url, w, x}].
    // <source media> that doesn't apply now is another crop (art direction), not a size of this image.
    const srcsetCandidates = (img) => [img.getAttribute("srcset"), ...[...(img.closest("picture")?.querySelectorAll("source") || [])]
      .filter((s) => { const m = s.getAttribute("media"); try { return !m || window.matchMedia(m).matches; } catch { return true; } })
      .map((s) => s.getAttribute("srcset"))]
      .filter(Boolean)
      // set: which srcset the candidate came from (the img's own, or a <source>).
      .flatMap((set, i) => parseSrcset(set).map(({ u, d }) => ({ url: u ? resolveUrl(u) : "", w: parseInt(d.match(/^(\d+)w$/)?.[1], 10) || 0, x: parseFloat(d.match(/^([\d.]+)x$/)?.[1]) || 0, set: i })))
      .filter((c) => c.url);
    // The pixel width of the file the browser actually loaded. With a srcset, naturalWidth is
    // already divided by the candidate's density, so the descriptor tells the real width.
    const loadedFileWidth = (img, cands) => {
      const n = img.naturalWidth || 0;
      const c = img.currentSrc ? cands.find((k) => k.url === img.currentSrc) : null;
      if (c?.w) return c.w;
      if (c?.x) return Math.round(n * c.x);
      return n;
    };

    pageImages.length = 0;
    const imgEls = $$("img").map((img, idx) => {
      pageImages[idx] = img;
      const rawSrc = img.currentSrc || img.src || "";
      const lazyResolved = realImageSrc(img);
      const isPlaceholder = rawSrc.startsWith("data:") || /transparent\.gif|placeholder/i.test(rawSrc);
      // A lazy-load script keeps its data-* attributes after it has run (lazysizes keeps data-srcset):
      // when the browser shows a URL from the image's srcset or data-* attributes, that file is the image.
      const swappedIn = !isPlaceholder && declaredImageUrls(img).has(rawSrc);
      const src = isPlaceholder ? lazyResolved : swappedIn ? rawSrc : (lazyResolved || rawSrc);
      const r = resourceMap[src] || resourceMap[rawSrc];
      const ext = (src.match(/\.([a-z0-9]+)(?:\?|$)/i)?.[1] || "").toLowerCase();
      const isDataUrl = src.startsWith("data:");
      // Vector images never look blurry, and their pixel size says nothing about the file.
      const isSvg = isSvgSource(src);
      const bytes = r?.encodedBodySize || 0;
      const rect = img.getBoundingClientRect();
      const isLazy = img.loading === "lazy" || LAZY_ATTRS.some(a => img.hasAttribute(a));
      // Above the fold = in the first viewport of the page, whatever the current scroll.
      const top = rect.top + window.scrollY;
      const aboveFold = top < viewportH && rect.bottom + window.scrollY > 0 && rect.width > 0 && rect.height > 0;

      // The file the browser loaded (the srcset candidate for this screen), not the width
      // attribute, which describes the layout. The attributes only stand in before loading.
      const attrW = parseInt(img.getAttribute("width"), 10) || 0;
      const attrH = parseInt(img.getAttribute("height"), 10) || 0;
      const cands = srcsetCandidates(img);
      // Not loaded yet (lazy): without a srcset the attributes usually give the file's size;
      // with one, the file depends on the screen, so it isn't judged until it loads.
      // A lazy-load placeholder (a 1×1 data: GIF while the real file waits in data-src) is not the image.
      const loaded = img.naturalWidth > 0 && !(rawSrc.startsWith("data:") && src !== rawSrc);
      const fileW = loaded ? loadedFileWidth(img, cands) : (cands.length ? 0 : attrW);
      const fileH = loaded ? Math.round(img.naturalHeight * fileW / img.naturalWidth) : (cands.length ? 0 : attrH);
      const naturalW = fileW || attrW;
      const naturalH = fileH || attrH;
      // The largest file the page offers (Google may pick it for large previews).
      const largestWidth = Math.max(naturalW, ...cands.map((c) => c.w));
      // Larger than even a 2x (retina) screen needs for the box it fills.
      const needed = (img.width || 0) * Math.max(2, window.devicePixelRatio || 1);
      // With a srcset the browser picks the smallest file that covers the box at this screen's
      // density (640w for a 300 px box on a 2x screen). That choice is only a problem when a smaller
      // candidate would have covered the box too, or when the page offers nothing near the size.
      const shownPx = (img.width || 0) * (window.devicePixelRatio || 1);
      // Only the srcset the browser picked from: a <source> for another screen (art direction)
      // and the img's own srcset next to a matching <source> are other crops, not smaller sizes of this file.
      const picked = img.currentSrc ? cands.find((c) => c.url === img.currentSrc) : null;
      const widths = cands.filter((c) => !picked || c.set === picked.set).map((c) => c.w).filter(Boolean);
      const smallerWouldDo = widths.some((w) => w < fileW && w >= shownPx);
      // A lazy image below the fold that hasn't loaded yet: the Images note says its size can't be
      // checked, so it gets no verdict from its attributes either.
      const waiting = isLazy && !loaded && !aboveFold;
      const downscaled = !waiting && !isSvg && fileW > 0 && img.width > 0 && fileW > needed &&
        (!widths.length || smallerWouldDo || fileW > needed * 1.5);

      // A lazy image still waiting reports complete=false, so complete with no pixels means it failed, lazy or not.
      const brokenLoad = img.complete && !!src && !isDataUrl && img.naturalWidth === 0 && img.naturalHeight === 0 &&
        !(isLazy && (img.currentSrc || img.src || "").startsWith("data:"));
      // Without width and height attributes the browser can't reserve space, so the layout shifts (CLS).
      // CSS can reserve it too: an aspect-ratio, or a width and height in the inline style.
      // (A stylesheet's width and height can't be told from the computed size, so only inline counts.)
      const cssReservesSpace = () => {
        try {
          const ar = getComputedStyle(img).aspectRatio;
          if (ar && ar !== "auto") return true;
        } catch {}
        const { width, height } = img.style;
        return !!width && !!height && width !== "auto" && height !== "auto";
      };
      const missingDims = !(img.hasAttribute("width") && img.hasAttribute("height")) && !img.closest("picture")?.querySelector("source[width][height]") && !cssReservesSpace();
      return {
        domIndex: idx,
        missingDims,
        src,
        alt: img.getAttribute("alt") || "",
        altMissing: !img.hasAttribute("alt"),
        naturalWidth: naturalW,
        naturalHeight: naturalH,
        displayedWidth: img.width || attrW,
        displayedHeight: img.height || attrH,
        lazy: isLazy,
        format: isSvg ? "svg" : isDataUrl ? "data-url" : (ext || "unknown"),
        bytes,
        oversized: bytes > 100 * 1024,
        largestWidth,
        downscaled,
        // A lazy image that hasn't loaded yet can't be judged on how large it is shown.
        loaded,
        // The file the browser loaded is smaller than the box it fills: it looks blurry.
        // fileW is the file's real width; naturalWidth is divided by the density that srcset and sizes imply.
        upscaled: loaded && !isSvg && img.width > fileW * 1.05,
        aboveFold,
        lazyAboveFold: isLazy && aboveFold,
        brokenLoad,
        context: categorize(img),
        isBackground: false
      };
    });

    // N2: names, positive tabindex and ARIA references, after the images (an image-only link names them).
    const a11y = collectA11y(categorize, pageImages);

    const seenSrcs = new Set(imgEls.map(i => i.src));
    const images = [...imgEls, ...bgImages.filter(b => !seenSrcs.has(b.src))];
    const imagesByContext = { header: 0, nav: 0, breadcrumb: 0, main: 0, sidebar: 0, footer: 0, other: 0 };
    images.forEach(i => { imagesByContext[i.context] = (imagesByContext[i.context] || 0) + 1; });

    // The nodes of one JSON-LD block: a top-level array, "@graph" as an array or as one node, or an
    // array of such documents; a node keeps the @context around it. null and {} give no node.
    // Copy of flattenJsonLd in lib/schema-validator.js (this script can't import): change both together.
    const flattenJsonLd = (parsed, context, depth = 0) => {
      // Nested arrays and @graph past 64 levels are a hostile page, not structured data.
      if (depth > 64) return [];
      if (Array.isArray(parsed)) return parsed.flatMap((p) => flattenJsonLd(p, context, depth + 1));
      if (!parsed || typeof parsed !== "object" || !Object.keys(parsed).length) return [];
      if (parsed["@graph"] !== undefined) return flattenJsonLd([].concat(parsed["@graph"]), parsed["@context"] ?? context, depth + 1);
      return [context && !parsed["@context"] ? { "@context": context, ...parsed } : parsed];
    };
    // A block nested deeper than this is reported as unreadable instead of passed on. Thousands of
    // levels overflowed the popup's recursive readers, and its pretty-printed JSON grows with the
    // square of the depth. Real markup stays far below it. Measured with a stack, not recursion.
    const JSONLD_MAX_DEPTH = 64;
    const nestedTooDeep = (value) => {
      const stack = value && typeof value === "object" ? [[value, 1]] : [];
      while (stack.length) {
        const [node, depth] = stack.pop();
        if (depth > JSONLD_MAX_DEPTH) return true;
        for (const v of Object.values(node)) if (v && typeof v === "object") stack.push([v, depth + 1]);
      }
      return false;
    };
    const schema = $$('script[type="application/ld+json"]').map(s => {
      const text = (s.textContent || "").trim();
      if (!text) return []; // an empty block holds no structured data
      try {
        const parsed = JSON.parse(text);
        if (nestedTooDeep(parsed)) throw new Error(`Nested more than ${JSONLD_MAX_DEPTH} levels deep`);
        return flattenJsonLd(parsed).map(item => ({
          type: item["@type"] ? (Array.isArray(item["@type"]) ? item["@type"].join(", ") : item["@type"]) : "Unknown",
          raw: item
        }));
      } catch (e) {
        return [{ type: "Invalid JSON", raw: { error: e.message, text: (s.textContent || "").slice(0, 200) } }];
      }
    }).flat();

    // hreflang: only <head> links count for Google; body ones are flagged.
    const hreflangEls = $$('link[rel~="alternate"][hreflang]');
    const hreflang = hreflangEls.filter(l => l.closest("head")).map(l => ({
      lang: l.getAttribute("hreflang"),
      href: l.getAttribute("href")
    }));
    const hreflangOutsideHead = hreflangEls.filter(l => !l.closest("head")).length;

    // Canonical: the first one in <head> counts; several or body-placed ones are problems.
    const canonicalEls = $$('link[rel~="canonical"]');
    const headCanonical = canonicalEls.find(l => l.closest("head"));
    // Resolved against <base href>, as a crawler does.
    const canonical = headCanonical?.getAttribute("href") ? resolveUrl(headCanonical.getAttribute("href")) : "";
    const canonicalOutsideHead = canonicalEls.some(l => !l.closest("head"));
    // Google reads canonicals in <head> only (a <body> one is flagged on its own) and ignores #fragments.
    const canonicalDistinct = new Set(canonicalEls.filter(l => l.closest("head")).map(l => resolveUrl(l.getAttribute("href") || "").split("#")[0])).size;

    const microdataTypes = (() => {
      const found = new Set();
      document.querySelectorAll("[itemtype]").forEach(el => {
        (el.getAttribute("itemtype") || "").split(/\s+/).forEach(t => {
          const name = t.split("/").pop().trim();
          if (name) found.add(name);
        });
      });
      document.querySelectorAll("[typeof]").forEach(el => {
        (el.getAttribute("typeof") || "").trim().split(/\s+/).forEach(t => {
          const name = t.replace(/^schema:/i, "").split("/").pop();
          if (name) found.add(name);
        });
      });
      return [...found].sort();
    })();

    const bodyText = readableText(document.body).trim();
    const wordCount = countWords(bodyText);
    const htmlLen = document.documentElement.outerHTML.length;
    const textRatio = htmlLen ? Math.round((bodyText.length / htmlLen) * 100) : 0;
    const trail = breadcrumbTrail();

    return {
      url: location.href,
      readyState,
      doc: DOC,
      // text/plain, XML or an image opened in a tab: the popup shows "not an HTML page" instead of an audit.
      contentType: document.contentType || "",
      title: document.title || "",
      // Every generator tag the page names itself with (N4's Platform card), in order: at most 10, each
      // with its spaces collapsed and cut at 100 characters (code points), so a huge one is never copied whole.
      generators: $$('meta[name="generator" i]')
        .map(m => Array.from((m.getAttribute("content") || "").slice(0, 400).replace(/[\t\n\f\r ]+/g, " ").trim()).slice(0, 100).join(""))
        .filter(Boolean).slice(0, 10),
      description: getMeta("description"),
      // An element not allowed in <head> (img, div, iframe) ends it early; search engines ignore metadata after it.
      descriptionOutsideHead: !!document.querySelector('meta[name="description" i]') && !document.querySelector('head meta[name="description" i]'),
      keywords: getMeta("keywords"),
      canonical,
      canonicalOutsideHead,
      canonicalDistinct,
      // Google honours robots metas anywhere in the document, for robots and googlebot. Bing's two tags
      // keep their own name: Bing documents ai-grounding and ai-training for Bingbot only.
      robots: [
        ...$$('meta[name="robots" i]').map(m => m.getAttribute("content")?.trim()),
        ...$$('meta[name="googlebot" i]').map(m => m.getAttribute("content")?.trim()).filter(Boolean).map(c => `googlebot: ${c}`),
        ...$$('meta[name="bingbot" i], meta[name="msnbot" i]').map(m => [m.getAttribute("name").toLowerCase(), m.getAttribute("content")?.trim()])
          .filter(([, c]) => c).map(([n, c]) => `${n}: ${c}`)
      ].filter(Boolean).join(", "),
      // A lang of only spaces names no language (the lang finding and Accessibility basics agree).
      lang: (document.documentElement.getAttribute("lang") || "").trim(),
      viewport: getMeta("viewport"),
      publisherMeta: getMeta("publisher"),
      og: {
        title: getMeta("og:title"),
        description: getMeta("og:description"),
        image: getMeta("og:image") ? resolveUrl(getMeta("og:image")) : "",
        imageWidth: parseInt(getMeta("og:image:width"), 10) || 0,
        imageHeight: parseInt(getMeta("og:image:height"), 10) || 0,
        type: getMeta("og:type"),
        url: getMeta("og:url"),
        siteName: getMeta("og:site_name")
      },
      icons: declaredIcons(),
      twitter: {
        card: getMeta("twitter:card"),
        title: getMeta("twitter:title"),
        description: getMeta("twitter:description"),
        image: getMeta("twitter:image") ? resolveUrl(getMeta("twitter:image")) : "",
        site: getMeta("twitter:site")
      },
      headings,
      links: { internal, external, nofollow, broken, total: linkDetails.length, byContext, details: linkDetails },
      images,
      imagesByContext,
      // N2 Accessibility basics: counts exact up to the scan caps, at most 100 items per check, every string capped.
      a11y,
      // An AMP page, or a page with an AMP version: Discover may show large images without max-image-preview.
      amp: document.documentElement.hasAttribute("amp") || document.documentElement.hasAttribute("\u26a1") || !!document.querySelector('link[rel~="amphtml" i]'),
      schema,
      microdataTypes,
      hreflang,
      hreflangOutsideHead,
      wordCount,
      mainContentWordCount: main?.count ?? null,
      mainContentSelector: main?.selector || null,
      textRatio,
      authorMeta: document.querySelector('meta[name="author" i]')?.getAttribute("content") || "",
      authorByline: cleanText(bylineEl).slice(0, 100),
      // X16: a byline hidden with CSS still has text (cleanText removes [hidden] only); the starter skips it.
      bylineHidden: !!bylineEl && isHidden(bylineEl),
      breadcrumbTrail: trail,
      // Where the byline may lead: rel=author links outside the comments, the byline itself when it
      // is a link (or sits in one that holds only its name, not a whole post card), then the links in
      // it. lib/trust-links.js picks the author page among them. At most 8.
      authorLinks: (() => {
        const out = [];
        const add = (a) => {
          if (!a || out.some((c) => c.el === a)) return;
          const rels = (a.getAttribute("rel") || "").toLowerCase().split(/\s+/);
          let href;
          try { href = new URL(a.getAttribute("href") || "", document.baseURI).href.slice(0, 500); } catch { return; }
          out.push({ el: a, href, text: cleanText(a).slice(0, 100), ugc: rels.includes("ugc"), author: rels.includes("author") });
        };
        for (const a of document.body?.querySelectorAll('a[rel~="author"][href]') || []) if (!a.closest(IN_COMMENTS)) add(a);
        if (bylineEl) {
          const around = bylineEl.matches("a[href]") ? bylineEl : bylineEl.closest("a[href]");
          if (around && cleanText(around) === cleanText(bylineEl)) add(around);
          for (const a of bylineEl.querySelectorAll("a[href]")) add(a);
        }
        return out.slice(0, 8).map(({ href, text, ugc, author }) => ({ href, text, ugc, author }));
      })(),
      // Same-page links to a section that exists ("#over", "About"): on a one-page site they stand
      // for the About and contact pages. At most 50, each text cut to 100 characters.
      sectionLinks: (() => {
        const out = [];
        // "#over", and "/#over" or "https://site/#over" on the page itself (a one-page menu that also
        // works from the privacy page), also when the address bar carries ?fbclid= or no final slash.
        const TRACKING = /^(utm_[a-z_]+|gclid|gbraid|wbraid|dclid|fbclid|msclkid|yclid|twclid|ttclid|li_fat_id|igshid|mc_cid|mc_eid|_ga|_gl|_hsenc|_hsmi|mkt_tok)$/i;
        const pageOf = (href) => {
          const u = new URL(href);
          for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
          const q = u.searchParams.toString();
          return `${u.origin}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
        };
        const here = pageOf(location.href);
        // From the site's menu (a one-page site's), not a table of contents: Easy TOC and Rank Math put
        // theirs in a <nav> too, inside the article or under a "toc" class.
        const TOC = /(^|[-_\s])(toc|ez-toc|lwptoc|table-of-contents|tableofcontents|inhoudsopgave|sommaire|inhaltsverzeichnis|indice)([-_\s]|$)/i;
        const inSiteMenu = (a) => {
          if (!a.closest('nav, header, [role="navigation"], [role="banner"]') || a.closest("article")) return false;
          for (let n = a; n && n !== document.body; n = n.parentElement) if (TOC.test(`${attrOf(n, "class")} ${attrOf(n, "id")}`)) return false;
          return true;
        };
        for (const a of document.querySelectorAll('a[href*="#"]')) {
          const raw = a.getAttribute("href") || "";
          if (!raw.startsWith("#")) {
            try { if (pageOf(new URL(raw, document.baseURI).href) !== here) continue; } catch { continue; }
          }
          let id = raw.slice(raw.indexOf("#") + 1);
          try { id = decodeURIComponent(id); } catch { /* keep it as written */ }
          if (!id || !document.getElementById(id)) continue;
          out.push({ id: id.slice(0, 100), text: cleanText(a).slice(0, 100), menu: inSiteMenu(a) });
          if (out.length >= 50) break;
        }
        return out;
      })(),
      // A short visible bio of the author (an author box under the article); at least 40 characters,
      // so a box that only repeats the name doesn't count.
      authorBio: (() => {
        const el = [...(document.body?.querySelectorAll(AUTHOR_BIO) || [])].find((e) => !isHidden(e) && cleanText(e).length >= 40);
        return el ? cleanText(el).length : 0;
      })(),
      publishedMeta: document.querySelector('meta[property="article:published_time"]')?.getAttribute("content")
        || document.querySelector('time[datetime][pubdate], time[datetime][itemprop="datePublished"]')?.getAttribute("datetime") || "",
      modifiedMeta: document.querySelector('meta[property="article:modified_time"]')?.getAttribute("content")
        || document.querySelector('time[datetime][itemprop="dateModified"]')?.getAttribute("datetime") || "",
      // X14 and X16: the dates the page shows at the top of its content, and its article: meta tags alone.
      visibleDates: readVisibleDates(main, IN_COMMENTS),
      metaDates: {
        published: capPageText(document.querySelector('meta[property="article:published_time"]')?.getAttribute("content"), 60),
        modified: capPageText(document.querySelector('meta[property="article:modified_time"]')?.getAttribute("content"), 60)
      },
      externalLinkCount: externalInMain,
      listCount: (main ? main.els : [document.body || document.documentElement]).flatMap(m => [...m.querySelectorAll("ul, ol")])
        .filter(l => !l.closest("nav, [role=navigation], header, footer, aside")).length,
      tableCount: document.querySelectorAll("table").length,
      // Text marked data-nosnippet is kept out of Google snippets and AI Overviews. Google reads it
      // on span, div and section only; on other elements it does nothing.
      dataNosnippetCount: document.querySelectorAll("span[data-nosnippet], div[data-nosnippet], section[data-nosnippet]").length,
      dataNosnippetIgnored: document.querySelectorAll("[data-nosnippet]:not(span, div, section)").length,
      mixedContent: findMixedContent(),
      schemaSignals: detectSchemaSignals(trail)
    };
  }

  /** http: resources on an https: page (browsers block or warn about them). */
  function findMixedContent() {
    if (location.protocol !== "https:") return [];
    const out = [];
    const sel = "img[src], script[src], iframe[src], video[src], audio[src], source[src], link[rel~='stylesheet'][href], embed[src], object[data]";
    for (const el of document.querySelectorAll(sel)) {
      const raw = el.getAttribute("src") || el.getAttribute("href") || el.getAttribute("data") || "";
      if (/^http:\/\//i.test(raw.trim()) || (raw && !/^[a-z]+:/i.test(raw) && document.baseURI.startsWith("http:"))) {
        out.push({ tag: el.tagName.toLowerCase(), url: resolveUrl(raw) });
        if (out.length >= 20) break;
      }
    }
    return out;
  }

  /** @param {Array<Object>} trail - breadcrumbTrail(): the breadcrumb trail readers see, or [] */
  function detectSchemaSignals(trail) {
    const bodyText = (document.body?.innerText || "").slice(0, 50000);

    // "Breadcrumb navigation visible on page" (suggestMissingSchemas) only when readers see a trail: the one
    // the BreadcrumbList starter is filled from. Not a page wrapper named after it ("has-breadcrumbs"), a
    // trail hidden at this width (Google: "Don't mark up content that is not visible") or one back link.
    const hasBreadcrumb = trail.length >= 2;

    // A video someone can watch. A background video (autoplay and muted, or looping, without
    // controls; Vimeo's background mode) is decoration, not a watch page's video.
    const hasVideoEmbed = !!document.querySelector(
      'video[controls], video:not([autoplay]):not([loop]), video:not([muted]):not([loop]), ' +
      'iframe[src*="youtube.com" i], iframe[src*="youtu.be" i], iframe[src*="vimeo.com" i]:not([src*="background=1" i]), iframe[src*="wistia" i]'
    );

    const hasArticleTag = document.querySelectorAll("article").length > 0;
    const faqQuestionCount = Array.from(document.querySelectorAll("h2, h3, h4")).filter(h => /[?？؟]$/.test(cleanText(h))).length;

    // A number before the sign is tried from the start of its run of digits, dots and commas only:
    // from every digit, a long run of digits (a page of pi) took seconds. Same answers as before.
    const hasPricing = /(?:€|\$|£)\s*\d|(?<![\d.,])[.,]*\d[\d.,]*\s*(?:€|\$|£)|\d[.,]\d{2}\s*(?:eur|usd|gbp)\b/i.test(bodyText);

    // Page-content detection in several languages (data, not UI text).
    const cartKeywords = /\b(add to cart|add to basket|in cart|in winkelwagen|toevoegen aan|ajouter au panier|in den warenkorb|comprar|aggiungi|voeg toe)\b/i;
    const hasCartButton = cartKeywords.test(bodyText) || !!document.querySelector('[data-add-to-cart], .add-to-cart, .btn-cart, button[name*="cart" i]');

    const hasRating = /\b\d(?:[.,]\d)?\s*\/\s*5\b|⭐⭐|★★/i.test(bodyText) ||
                      !!document.querySelector('[class*="rating" i], [itemprop="ratingValue"]');

    // A postal code before a capitalised place name, in an address-like position:
    // after a comma ("Kerkstraat 12, 2000 Antwerpen", "12 rue X, 75001 Paris"), on the
    // line after a house number, with a country prefix ("B-2000"), or a US state + ZIP.
    // Not a year or a count before a word ("In 2026 kiezen", "1500 Kunden").
    const hasAddress = !!document.querySelector('address, [itemtype*="PostalAddress" i]') ||
                       ADDRESS_RE.test(bodyText.slice(0, 5000));

    // At least nine digits; not a date or a date range (14.10.2026 - 20.11.2026), not a big number (1.000.000.000).
    const phoneLike = (bodyText.slice(0, 5000).match(/\+?\(?\d[\d\s()./-]{7,}\d/g) || [])
      .filter((m) => (m.match(/\d/g) || []).length >= 9 &&
        !/\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}/.test(m) &&
        !/^\d{1,2}[./-]\d{1,2}[./-]\d{2}$/.test(m.trim()) &&
        !/^\d{1,3}(?:[.,]\d{3}){2,}$/.test(m.trim()));
    const hasPhone = !!document.querySelector('a[href^="tel:"]') || phoneLike.length > 0;

    // A day or "open" word followed closely by a time range: "Ma-vr 9:00 - 17:00", "van 9u tot 17u".
    const hasOpeningHours = OPENING_HOURS_RE.test(bodyText);

    const hasAuthorByline = !!document.querySelector('[rel="author"], .author, .byline, [itemprop="author"], .post-author, .article-author');
    const hasPublishDate = !!document.querySelector('time[datetime], [itemprop="datePublished"], meta[property="article:published_time"]');

    const isHomepage = location.pathname === "/" || location.pathname === "" ||
                       /^\/[a-z]{2}(-[a-z]{2})?\/?$/i.test(location.pathname);

    const ingredientHints = !!document.querySelector('[itemprop="recipeIngredient"], [class*="ingredient" i]');
    const stepsListed = !!document.querySelector('[class*="step" i] ol, [itemprop="recipeInstructions"]') ||
                        (document.querySelectorAll("ol > li").length >= 3 && /\b(step|stap|étape|schritt|paso|passo)\b/i.test(bodyText.slice(0, 5000)));

    return {
      hasBreadcrumb, hasVideoEmbed, hasArticleTag, faqQuestionCount, hasPricing, hasCartButton,
      hasRating, hasAddress, hasPhone, hasOpeningHours, hasAuthorByline, hasPublishDate,
      isHomepage, ingredientHints, stepsListed
    };
  }

  // ---------------------------------------------------------------------------
  // Link overlay
  // ---------------------------------------------------------------------------

  function ensureLinkStylesheet() {
    if (document.getElementById("needle-link-style")) return;
    const style = document.createElement("style");
    style.id = "needle-link-style";
    const rules = Object.entries(CONTEXT_COLORS).map(([ctx, c]) => `
      .needle-link-hl.needle-ctx-${ctx} { text-decoration-color: ${c.bg} !important; }
      .needle-link-tag.needle-ctx-${ctx} { background: ${c.bg} !important; color: ${c.fg} !important; }`).join("");
    style.textContent = `
      .needle-link-hl {
        text-decoration-line: underline !important;
        text-decoration-thickness: 3px !important;
        text-underline-offset: 3px !important;
      }
      .needle-link-tag {
        box-shadow: 0 0 0 1px #FFFFFF !important;
        -webkit-text-fill-color: currentColor !important;
        display: inline-block !important;
        font: 700 10px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace !important;
        padding: 0 3px !important;
        margin-right: 3px !important;
        vertical-align: middle !important;
        text-decoration: none !important;
        letter-spacing: 0 !important;
        text-transform: none !important;
        border-radius: 0 !important;
      }${rules}
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function highlightLinks(filter) {
    unhighlightLinks();
    lastLinkFilter = filter;
    ensureLinkStylesheet();
    const main = mainContent();
    // All reads first, then all writes, so the page lays out once.
    const matches = [];
    for (const a of collectLinks()) {
      const k = linkKind(a);
      if (filter.internal === "internal" && !k.internal) continue;
      if (filter.internal === "external" && !k.external) continue;
      const ctx = categorizeWithMain(a, mainBoxOf(main, a));
      if (filter.contexts && filter.contexts.length && !filter.contexts.includes(ctx)) continue;
      if (filter.nofollowOnly && !(a.getAttribute("rel") || "").toLowerCase().split(/\s+/).includes("nofollow")) continue;
      if (filter.brokenOnly && k.raw.trim()) continue;
      if (Array.isArray(filter.hrefs) && !filter.hrefs.includes(k.u ? k.u.href : k.raw)) continue;
      matches.push({ a, ctx });
    }
    for (const { a, ctx } of matches) {
      a.classList.add("needle-link-hl", `needle-ctx-${ctx}`);
      const tag = document.createElement("span");
      tag.className = `needle-link-tag needle-ctx-${ctx}`;
      tag.textContent = CONTEXT_COLORS[ctx]?.letter || "?";
      tag.title = ctx;
      tag.dataset.needleInserted = "link-tag";
      a.insertBefore(tag, a.firstChild);
    }
    return { ok: true, matched: matches.length };
  }

  function unhighlightLinks() {
    document.querySelectorAll('[data-needle-inserted="link-tag"]').forEach(el => el.remove());
    document.querySelectorAll("a.needle-link-hl").forEach(a => {
      a.classList.remove("needle-link-hl", ...Object.keys(CONTEXT_COLORS).map(c => `needle-ctx-${c}`));
      if (!a.classList.length) a.removeAttribute("class");
    });
    document.getElementById("needle-link-style")?.remove();
    return { ok: true };
  }

  /**
   * Measure the page as served: take Needle's own marks off (heading labels, link
   * tags, issue rings and labels, the locator), run fn, then put back what was on.
   */
  function withoutMarks(fn) {
    const headingsOn = !!document.querySelector('[data-needle-inserted="label"]');
    const linkFilter = document.querySelector('[data-needle-inserted="link-tag"]') ? lastLinkFilter : null;
    const floating = [...document.querySelectorAll('[data-needle-inserted="issue"], [data-needle-inserted="locator"]')];
    unhighlightHeadings();
    unhighlightLinks();
    floating.forEach((n) => n.remove());
    try {
      return fn();
    } finally {
      if (headingsOn) highlightHeadings();
      if (linkFilter) highlightLinks(linkFilter);
      if (document.body) floating.forEach((n) => document.body.appendChild(n));
    }
  }

  /** The main content's visible text, for readability and word frequency. Not cached. */
  function getMainText() {
    return withoutMarks(() => {
      const main = mainContent();
      return { text: (main ? main.text : readableText(document.body)).slice(0, 200000), lang: (document.documentElement.getAttribute("lang") || "").trim() };
    });
  }

  // ---------------------------------------------------------------------------
  // Rendered snapshot, compared with the raw HTML in the Technical tab
  // ---------------------------------------------------------------------------

  // Keep the word count in sync with extractWordCount in lib/technical.js (and its helpers
  // withoutHidden and withoutElements). Linear in the length of the HTML: outerHTML has no size
  // limit, and the text of <xmp> or <iframe> can hold thousands of unclosed "<!--" or "<script".
  function htmlWordCount(html) {
    // Comments and these elements, left to right, each ending where the browser ends it: a comment
    // at "-->" or "--!>" ("<!-->" is empty), an element at "</name" and a space, "/" or ">", then
    // the next ">"; "<svg …/>" ends itself. Any other one the browser doesn't see ending runs to
    // the end, except an <svg>.
    function withoutHidden(s) {
      const open = /<!--|<(script|style|template|noscript|svg)(?=[\t\n\f\r />])/gi;
      const ends = new Map(["script", "style", "template", "noscript", "svg"].map((n) => [n, new RegExp("</" + n + "(?=[\\t\\n\\f\\r />])", "gi")]));
      let out = "";
      let from = 0;
      // The next "-->" and "--!>" found so far (-1: none), so no stretch is searched twice.
      let dash = 0;
      let bang = 0;
      for (let m; (m = open.exec(s));) {
        out += s.slice(from, m.index) + " ";
        let end = -1;
        const name = m[1] ? m[1].toLowerCase() : "";
        if (!name) {
          if (dash >= 0 && dash < m.index + 2) dash = s.indexOf("-->", m.index + 2);
          if (bang >= 0 && bang < m.index + 4) bang = s.indexOf("--!>", m.index + 4);
          end = Math.min(dash < 0 ? Infinity : dash + 3, bang < 0 ? Infinity : bang + 4);
          if (end === Infinity) end = -1;
        } else {
          const gt = name === "svg" ? s.indexOf(">", open.lastIndex) : -1;
          const close = ends.get(name);
          if (gt >= 0 && (s[gt - 1] === "/" || !close)) end = gt + 1;
          else if (close) {
            close.lastIndex = open.lastIndex;
            if (close.exec(s)) {
              const tagEnd = s.indexOf(">", close.lastIndex);
              if (tagEnd >= 0) end = tagEnd + 1;
            } else if (gt >= 0) {
              // An <svg> that is never closed ends at the next of many HTML tags: only its tag goes.
              ends.delete(name);
              end = gt + 1;
            }
          }
        }
        if (end < 0) return out;
        from = open.lastIndex = end;
      }
      return out + s.slice(from);
    }
    // As s.replace(/<name[\s>][\s\S]*?<\/name\s*>/gi, " "): when one has no end tag after it, no later one has.
    function withoutElements(s, name, once) {
      const open = new RegExp("<" + name + "[\\s>]", "gi");
      const close = new RegExp("</" + name + "\\s*>", "gi");
      let out = "";
      let from = 0;
      for (let m; (m = open.exec(s));) {
        close.lastIndex = open.lastIndex;
        if (!close.exec(s)) break;
        out += s.slice(from, m.index) + " ";
        from = open.lastIndex = close.lastIndex;
        if (once) break;
      }
      return out + s.slice(from);
    }
    const body = html.search(/<body/i);
    // The <body> tag is optional: without it, leave out the <head> part (the title isn't page text).
    const text = withoutHidden(body >= 0 ? html.slice(body) : withoutElements(withoutElements(html, "head", true), "title"));
    // After the last ">" no tag can end, so that part is left as it is.
    const last = text.lastIndexOf(">");
    const stripped = (text.slice(0, last + 1).replace(/<[^>]+>/g, " ") + text.slice(last + 1))
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return countWords(stripped);
  }

  function getRenderedSnapshot() {
    return withoutMarks(() => {
      const html = document.documentElement.outerHTML;
      return {
        htmlLen: html.length,
        wordCount: htmlWordCount(html),
        headings: document.querySelectorAll("h1,h2,h3,h4,h5,h6").length,
        links: document.querySelectorAll("a[href]").length,
        schema: document.querySelectorAll('script[type="application/ld+json"]').length
      };
    });
  }
})();
