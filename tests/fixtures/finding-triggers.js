// One minimal input per finding ID, plus one per distinct title, why or fix template, for
// collectFindings (lib/findings.js). tests/finding-registry.test.js checks that every trigger gives its
// ID and that together they give exactly FINDING_IDS; tools/docs.mjs shows their texts on the docs
// pages, so the docs quote what Needle really says.
//
// A new finding adds its trigger here, in its area, next to its registry entry and its docs page
// (CONTRIBUTING.md). Every input carries its own `now`, so no text depends on the day the tests run;
// a text that changes on a date gets one trigger per period. Values are made up (example.com).
import { normaliseImageRules } from "../../lib/image-rules.js";
import { analyzeEEAT } from "../../lib/geo.js";
import { titleRewriteRisk } from "../../lib/title-link.js";
import { classifyMissingPage } from "../../lib/missing-page.js";

/** The moment every trigger is for, unless it names another: noon local time, 7 December 2026. */
export const TRIGGER_NOW = new Date(2026, 11, 7, 12);
/** Noon local time on another day, for the dated Bing and Copilot texts. */
const day = (y, m, d) => new Date(y, m - 1, d, 12);

const URL_ = "https://www.example.com/guide/";
const ALLOWED = { allowed: true, rule: null };
const UNCHECKED = { allowed: null, rule: null, unchecked: true };

/** A page that gives no finding at all (the base of every trigger). */
const page = (over = {}) => ({
  url: URL_, title: "A clear title for this guide, about forty chars",
  description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: URL_, robots: "", lang: "en", viewport: "width=device-width, initial-scale=1",
  headings: [{ level: 1, text: "Main topic" }, { level: 2, text: "A section" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "A clear title", image: "https://www.example.com/share.jpg" }, ...over
});
/** robots.txt as analyzeTechnical leaves it: Googlebot and Bingbot may read the page. */
const robotsFile = (over = {}) => ({ ok: true, status: 200, text: "User-agent: *\nDisallow: /checkout/\n", sitemaps: [], pathAllowed: ALLOWED, bingAllowed: ALLOWED, ...over });
/** The server check of that page: 200, HTTPS, a valid sitemap. */
const tech = (over = {}) => ({ status: 200, finalUrl: URL_, headers: {}, robotsTxt: robotsFile(), sitemap: { ok: true }, ...over });

/** The address "Check how a missing page answers" made up (its random part fixed here). */
const MADE_UP = "https://www.example.com/needle-404-check-k3x9q2m7a1bz";
/**
 * That check's result for an answer to the made-up address, as lib/missing-page.js reads it.
 * @param {{status: number, url?: string, text?: string}} answer - url: where a redirect ended
 * @param {{wordCount: number}} [pageRaw] - this page's server HTML (few words: a page JavaScript builds)
 */
const missing = ({ status, url = MADE_UP, text = "<h1>Page not found</h1>" }, pageRaw = { wordCount: 600 }) => ({
  ...classifyMissingPage({ ok: status < 300, status, url, redirected: url !== MADE_UP, headers: {}, text }, { probeUrl: MADE_UP, pageRaw, now: TRIGGER_NOW.getTime() }),
  probeUrl: MADE_UP, at: TRIGGER_NOW.getTime()
});

/**
 * A collectFindings input: the clean page and server check with some fields changed.
 * @param {{onpage?: Object, tech?: Object|null, now?: Date}} [over] - onpage and tech are merged into
 *   the clean ones (tech: null means no server check); the other keys are passed as they are
 */
const input = ({ onpage = {}, tech: t = {}, now = TRIGGER_NOW, ...rest } = {}) => ({
  onpage: page(onpage), tech: t === null ? null : tech(t), imageRules: normaliseImageRules({}), now, ...rest
});

/** An input with the "Title in Google" model of its own page (lib/title-link.js), as the popup gives it. */
const titled = (onpage = {}, sameTitle = null) => {
  const i = input({ onpage });
  return { ...i, titleLink: titleRewriteRisk({ onpage: i.onpage, sameTitle }) };
};

/** The clean input: collectFindings gives nothing for it. */
export const BASE_INPUT = input();

/** A content image (large enough to count), with alt text, dimensions and a loaded file. */
const image = (n, over = {}) => ({
  src: `https://www.example.com/img/photo-${n}.jpg`, domIndex: n, alt: `Photo ${n}`,
  displayedWidth: 800, displayedHeight: 600, naturalWidth: 800, naturalHeight: 600, ...over
});
const images = (count, over) => Array.from({ length: count }, (_, i) => image(i + 1, over));
/** An article page (Discover's large previews apply) whose main image is `width` px wide. */
const article = (width, robots = "") => ({ og: { type: "article", image: "https://www.example.com/share.jpg" }, robots,
  images: [image(1, { naturalWidth: width, naturalHeight: Math.round(width * 0.6), displayedWidth: 800, displayedHeight: 480, aboveFold: true })] });
const link = (n, over = {}) => ({ index: n, href: `https://www.example.com/page-${n}/`, text: `Page ${n}`, ...over });
const ld = (raw) => ({ type: [].concat(raw["@type"]).join(", "), raw });
/** The server HTML as the popup reads it (lib/crawler-view.js serverView): no links, no JSON-LD. */
const serverHtmlView = ({ headings = [], refresh = null } = {}) => ({ text: "", textCut: false, headings, headingCount: headings.length,
  linkKeys: [], linkCount: 0, linksCut: false, types: [], invalidJsonLd: 0, refresh, refreshNoscript: null, truncated: false, garbled: false });
const MOVED = "https://www.example.com/new-guide/";
/** One element in content.js's a11y reply: its index, tag and descriptor. */
const el = (i, desc, over = {}) => ({ i, tag: desc.match(/^[a-z]+/)[0], desc, context: "main", ...over });
/** content.js's a11y reply (N2) with these items, each counted; a check without items found nothing. */
const a11y = (items = {}) => {
  const all = { fieldsNoLabel: [], linksNoName: [], buttonsNoName: [], positiveTabindex: [], ariaMissingRefs: [], ...items };
  return { v: 1, checked: { fields: 2, links: 10, buttons: 3, tabindex: 1, aria: 1 },
    counts: { ...Object.fromEntries(Object.entries(all).map(([k, list]) => [k, list.length])), notChecked: 0 }, items: all, imageLinks: [],
    capped: { fields: false, links: false, buttons: false, tabindex: false, aria: false } };
};
/** The server check of a page whose server HTML refreshes (a meta refresh read into its view), or whose answer has a Refresh header. */
const refreshed = (delay, url = MOVED) => ({ raw: { robots: "", wordCount: 600, view: serverHtmlView({ refresh: { delay, url, self: url === URL_ } }) } });
const refreshHeader = (value) => ({ headers: { refresh: value }, raw: { robots: "", wordCount: 600, view: serverHtmlView() } });
const bot = (ua, over = {}) => ({ ua, kind: "search", allowed: true, ...over });
/** An article with no byline, no dates, no sources and no About, contact or privacy links. */
const bareArticle = page({ og: { type: "article", title: "A clear title", image: "https://www.example.com/share.jpg" } });
/**
 * The home page as "Check the home page" read it (lib/site-name.js): one PNG favicon that answers and
 * measures 32×32, and one site name in WebSite data and og:site_name. A trigger changes one part.
 */
const FAVICON = "https://www.example.com/favicon.png";
const homeChecked = (over = {}) => ({
  source: "check", url: "https://www.example.com/", robots: "", xRobotsTag: "", truncated: false, checked: true,
  icons: [{ rel: "icon", href: FAVICON, sizes: "32x32", type: "image/png", inHead: true, hrefCut: false }],
  names: { websiteName: "Example Guides", alternateNames: [], ogSiteName: "Example Guides" },
  favicon: { href: FAVICON, status: 200, contentType: "image/png", error: "" }, measured: { href: FAVICON, w: 32, h: 32 }, ...over
});
/** An input whose home page check found this; robots.txt as given (else the clean one). */
const home = (over = {}, robotsText = null) => input({ homeSignals: homeChecked(over), ...(robotsText ? { tech: { robotsTxt: robotsFile({ text: robotsText }) } } : {}) });
/** An article page whose Article block has these dates, and the dates the page shows and its article: meta tags. */
const dated = (dates, over = {}) => ({ og: { type: "article", title: "A clear title", image: "https://www.example.com/share.jpg" },
  schema: [ld({ "@context": "https://schema.org", "@type": "Article", headline: "Main topic", ...dates })],
  visibleDates: [], metaDates: { published: "", modified: "" }, ...over });

/**
 * Per finding ID, one or more triggers: `note` says which case it shows (empty when there is one).
 * @type {Record<string, Array<{note: string, input: Object}>>}
 */
export const TRIGGERS = {
  // ----- Indexing -----
  "http-error": [
    { note: "An error status, here 404", input: input({ tech: { status: 404 } }) },
    // Needle's server check sends no cookies: a bot check, a 429 or a 503 may be for Needle only (checkTurnedAway).
    { note: "A bot check sent instead of the page, here at 403", input: input({ tech: { status: 403, raw: { robots: "noindex,nofollow", canonical: "", wordCount: 0, challenge: true, vendorWall: true } } }) },
    { note: "429 (too many requests)", input: input({ tech: { status: 429 } }) },
    { note: "503 (service unavailable)", input: input({ tech: { status: 503 } }) }
  ],
  "noindex-meta": [
    { note: "noindex in the robots meta tag", input: input({ onpage: { robots: "noindex" } }) },
    { note: "An unavailable_after date that has passed", input: input({ onpage: { robots: "unavailable_after: 2001-01-01" } }) }
  ],
  "noindex-header": [
    { note: "noindex in the X-Robots-Tag header", input: input({ tech: { headers: { "x-robots-tag": "noindex" } } }) },
    { note: "An unavailable_after date that has passed", input: input({ tech: { headers: { "x-robots-tag": "unavailable_after: 2001-01-01" } } }) }
  ],
  "noindex-bing": [
    { note: "In a bingbot or msnbot meta tag", input: input({ onpage: { robots: "bingbot: noindex" } }) },
    { note: "In the X-Robots-Tag header", input: input({ tech: { headers: { "x-robots-tag": "bingbot: noindex" } } }) }
  ],
  "robots-blocked": [
    { note: "Googlebot is blocked", input: input({ tech: { robotsTxt: robotsFile({ pathAllowed: { allowed: false, rule: "Disallow: /guide/" } }) } }) },
    { note: "Googlebot and Bingbot are blocked", input: input({ tech: { robotsTxt: robotsFile({ pathAllowed: { allowed: false, rule: "Disallow: /guide/" }, bingAllowed: { allowed: false, rule: "Disallow: /guide/" } }) } }) }
  ],
  "robots-unreachable": [{ note: "", input: input({ tech: { robotsTxt: robotsFile({ ok: false, status: 503, pathAllowed: null, bingAllowed: null }) } }) }],
  "robots-unchecked": [{ note: "", input: input({ tech: { robotsTxt: robotsFile({ ok: false, status: 0, pathAllowed: null, bingAllowed: null }) } }) }],
  "robots-blocked-bing": [{ note: "", input: input({ tech: { robotsTxt: robotsFile({ bingAllowed: { allowed: false, rule: "Disallow: /guide/" } }) } }) }],
  "robots-too-complex": [
    { note: "For Googlebot", input: input({ tech: { robotsTxt: robotsFile({ pathAllowed: UNCHECKED }) } }) },
    { note: "For Bingbot", input: input({ tech: { robotsTxt: robotsFile({ bingAllowed: UNCHECKED }) } }) },
    { note: "For several crawlers", input: input({ tech: { robotsTxt: robotsFile({ pathAllowed: UNCHECKED, bingAllowed: UNCHECKED }) } }) },
    { note: "For an AI crawler only", input: input({ geo: { aiAccess: { bots: [bot("GPTBot", { kind: "training", allowed: null, unchecked: true })] }, eeat: [] } }) }
  ],
  "not-verified": [{ note: "", input: input({ tech: { status: 0 } }) }],
  "redirect": [{ note: "", input: input({ tech: { redirected: true, finalUrl: "https://www.example.com/new-guide/" } }) }],
  "meta-refresh": [
    { note: "At once, in the server HTML", input: input({ tech: refreshed(0) }) },
    { note: "After 1 to 72,000 seconds, in the server HTML", input: input({ tech: refreshed(5) }) },
    { note: "After more than 72,000 seconds, in the server HTML", input: input({ tech: refreshed(80000) }) },
    { note: "At once, in the Refresh header", input: input({ tech: refreshHeader(`0; url=${MOVED}`) }) },
    { note: "After a delay, in the Refresh header", input: input({ tech: refreshHeader(`5; url=${MOVED}`) }) }
  ],
  "meta-refresh-reload": [
    { note: "Every 1 to 72,000 seconds, in the server HTML", input: input({ tech: refreshed(300, URL_) }) },
    { note: "At once, in the server HTML", input: input({ tech: refreshed(0, URL_) }) },
    { note: "Every 1 to 72,000 seconds, in the Refresh header", input: input({ tech: refreshHeader("300") }) },
    { note: "At once, in the Refresh header", input: input({ tech: refreshHeader("0") }) }
  ],
  "canonical-elsewhere": [{ note: "", input: input({ onpage: { canonical: "https://www.example.com/other-guide/" } }) }],
  "canonical-missing": [{ note: "", input: input({ onpage: { canonical: "" } }) }],
  "canonical-multiple": [{ note: "", input: input({ onpage: { canonicalDistinct: 2 } }) }],
  "canonical-body": [{ note: "", input: input({ onpage: { canonicalOutsideHead: true } }) }],
  "noindex-js": [{ note: "", input: input({ tech: { raw: { robots: "noindex", wordCount: 600 } } }) }],
  "canonical-js": [{ note: "", input: input({ tech: { raw: { robots: "", canonical: "https://www.example.com/server-guide/", wordCount: 600 } } }) }],
  "local-refs": [
    { note: "The canonical and og:url on a development server", input: input({ onpage: { canonical: "http://localhost:3000/guide/", og: { title: "A clear title", image: "https://www.example.com/share.jpg", url: "http://localhost:3000/guide/" } } }) },
    { note: "A robots.txt Sitemap line on a private network address", input: input({ tech: { robotsTxt: robotsFile({ sitemaps: ["http://192.168.1.20/sitemap.xml"] }) } }) }
  ],
  // The release check gives `release` only when the tab shows live; its places come from live's server HTML.
  "staging-refs": [{ note: "", input: input({ onpage: { canonical: "https://staging.example.com/guide/" }, release: { stagingHost: "staging.example.com", refs: [
    { place: "canonical", value: "https://staging.example.com/guide/" }, { place: "links", value: "https://staging.example.com/contact/" }] } }) }],

  // ----- Content -----
  "title-missing": [{ note: "", input: input({ onpage: { title: "" } }) }],
  "title-long": [
    { note: "Measured in pixels", input: input({ onpage: { title: "t".repeat(80) }, titlePx: 720 }) },
    { note: "Counted in characters, when the width can't be measured", input: input({ onpage: { title: "t".repeat(80) } }) }
  ],
  "title-short": [
    { note: "Measured in pixels", input: input({ onpage: { title: "Guide" }, titlePx: 60 }) },
    { note: "Counted in characters, when the width can't be measured", input: input({ onpage: { title: "Guide" } }) }
  ],
  "title-rewrite": [
    { note: "Half-empty: the title starts or ends with a separator, or is only the site name", input: titled({ title: "| A clear title for this guide, about forty chars" }) },
    { note: "The same title on other pages you audited", input: titled({}, { audited: 3, same: ["https://www.example.com/other-guide/", "https://www.example.com/third-guide/"] }) }
  ],
  "desc-missing": [{ note: "", input: input({ onpage: { description: "" } }) }],
  "desc-long": [
    { note: "Measured in pixels", input: input({ onpage: { description: "d".repeat(200) }, descPx: 1200 }) },
    { note: "Counted in characters, when the width can't be measured", input: input({ onpage: { description: "d".repeat(200) } }) }
  ],
  "desc-short": [
    { note: "Measured in pixels", input: input({ onpage: { description: "A short one." }, descPx: 90 }) },
    { note: "Counted in characters, when the width can't be measured", input: input({ onpage: { description: "A short one." } }) }
  ],
  "desc-body": [{ note: "", input: input({ onpage: { descriptionOutsideHead: true } }) }],
  "h1-missing": [{ note: "", input: input({ onpage: { headings: [{ level: 2, text: "A section" }] } }) }],
  "h1-multiple": [{ note: "", input: input({ onpage: { headings: [{ level: 1, text: "Main topic" }, { level: 1, text: "Site name" }, { level: 2, text: "A section" }] } }) }],
  "heading-skips": [
    { note: "One heading", input: input({ onpage: { headings: [{ level: 1, text: "Main topic" }, { level: 3, text: "A detail" }] } }) },
    { note: "Several headings", input: input({ onpage: { headings: [{ level: 1, text: "Main topic" }, { level: 3, text: "A detail" }, { level: 2, text: "A section" }, { level: 4, text: "Another detail" }] } }) }
  ],
  "h1-hidden": [{ note: "", input: input({ onpage: { headings: [{ level: 1, text: "Main topic" }, { level: 1, text: "Menu", hidden: true }, { level: 2, text: "A section" }] } }) }],
  "viewport": [{ note: "", input: input({ onpage: { viewport: "" } }) }],
  "lang": [{ note: "", input: input({ onpage: { lang: "" } }) }],
  "thin": [
    { note: "Some text", input: input({ onpage: { mainContentWordCount: 90 } }) },
    { note: "No text", input: input({ onpage: { mainContentWordCount: 0 } }) }
  ],

  // ----- Images -----
  "img-broken": [
    { note: "One image", input: input({ onpage: { images: images(1, { brokenLoad: true }) } }) },
    { note: "Several images", input: input({ onpage: { images: images(2, { brokenLoad: true }) } }) }
  ],
  "img-alt": [
    { note: "images on their own", input: input({ onpage: { images: images(2, { alt: "", altMissing: true }) } }) },
    // The second image is all a link holds (content.js's imageLinks): its alt is the link's name, so the fix says never alt="".
    { note: "an image that is all a link or button holds", input: input({ onpage: { images: images(2, { alt: "", altMissing: true }),
      a11y: { ...a11y({ linksNoName: [el(0, "a.card", { href: "https://www.example.com/bikes/", imgs: [2] })] }), imageLinks: [[2]] } } }) },
    // Both images are all a link holds: one alt that names the link is enough, so the fix says the others can be alt="".
    { note: "several images that are all a link or button holds", input: input({ onpage: { images: images(2, { alt: "", altMissing: true }),
      a11y: { ...a11y({ linksNoName: [el(0, "a.card", { href: "https://www.example.com/bikes/", imgs: [1, 2] })] }), imageLinks: [[1, 2]] } } }) }
  ],
  "img-lazy-top": [{ note: "", input: input({ onpage: { images: images(1, { lazyAboveFold: true }) } }) }],
  "img-heavy": [{ note: "", input: input({ onpage: { images: images(1, { bytes: 900 * 1024 }) } }) }],
  "img-blurry": [{ note: "", input: input({ onpage: { images: images(1, { upscaled: true }) } }) }],
  "img-dims": [{ note: "", input: input({ onpage: { images: images(1, { missingDims: true }) } }) }],
  "img-rule": [
    { note: "One image, an exact size rule", input: input({ onpage: { images: images(1) }, imageRules: normaliseImageRules({ imgWidth: "1200", imgHeight: "630", imgMode: "exact" }) }) },
    { note: "Several images, a shape rule", input: input({ onpage: { images: images(2) }, imageRules: normaliseImageRules({ imgWidth: "1200", imgHeight: "630" }) }) }
  ],
  "img-lead": [
    { note: "A narrow main image, large previews allowed", input: input({ onpage: article(800, "max-image-preview:large") }) },
    { note: "A narrow main image, large previews not allowed", input: input({ onpage: article(800) }) },
    { note: "Large previews limited by the page", input: input({ onpage: article(1600, "max-image-preview:standard") }) },
    { note: "Large previews not turned on", input: input({ onpage: article(1600) }) }
  ],

  // ----- Links -----
  "link-empty": [{ note: "", input: input({ onpage: { links: { details: [link(1, { href: "", broken: true })] } } }) }],
  "link-broken": [{ note: "", input: input({ onpage: { links: { details: [link(1, { checkedStatus: { kind: "broken", status: 404 } })] } } }) }],
  "link-redirect": [
    { note: "One link", input: input({ onpage: { links: { details: [link(1, { checkedStatus: { kind: "redirect", status: 301 } })] } } }) },
    { note: "Several links", input: input({ onpage: { links: { details: [1, 2].map((n) => link(n, { checkedStatus: { kind: "redirect", status: 301 } })) } } }) }
  ],

  // ----- Structured data -----
  "schema-invalid": [{ note: "", input: input({ onpage: { schema: [{ type: "Invalid JSON", raw: null }] } }) }],
  "schema-required": [{ note: "", input: input({ onpage: { schema: [ld({ "@context": "https://schema.org", "@type": "BreadcrumbList" })] } }) }],
  "schema-faq-dupes": [{ note: "", input: input({ onpage: { schema: [ld({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [1, 2].map(() => ({ "@type": "Question", name: "How long does it take?", acceptedAnswer: { "@type": "Answer", text: "A day." } })) })] } }) }],
  "schema-suggest": [{ note: "", input: input({ onpage: { url: "https://www.example.com/", canonical: "https://www.example.com/" }, tech: { finalUrl: "https://www.example.com/" } }) }],
  "schema-placeholder": [
    { note: "One placeholder left in", input: input({ onpage: { schema: [ld({ "@context": "https://schema.org", "@type": "Article", headline: "Main topic",
      author: { "@type": "Person", name: "REPLACE: the author's name, as the byline shows it" } })] } }) },
    { note: "Several placeholders left in", input: input({ onpage: { schema: [ld({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [1, 2].map((position) => ({
      "@type": "ListItem", position, name: "REPLACE: the crumb's text, as the trail shows it", item: "REPLACE: the address the crumb links to" })) })] } }) }
  ],
  "dates-conflict": [
    { note: "One problem: the date the page shows is neither date in its structured data", input: input({ onpage: dated({ datePublished: "2026-10-30", dateModified: "2026-11-20" },
      { visibleDates: [{ i: 0, datetime: "2026-11-03", text: "3 November 2026", role: "published", label: "", visible: true }] }) }) },
    { note: "Several problems: article:published_time and datePublished differ, and datePublished lies in the future", input: input({ onpage: dated({ datePublished: "2026-12-20" },
      { metaDates: { published: "2026-11-03", modified: "" } }) }) }
  ],

  // ----- International -----
  "hreflang-body": [{ note: "", input: input({ onpage: { hreflangOutsideHead: 2 } }) }],
  "hreflang": [
    { note: "An error", input: input({ onpage: { hreflang: [{ lang: "english", href: URL_ }] } }) },
    { note: "Warnings only", input: input({ onpage: { hreflang: [{ lang: "en", href: "https://www.example.com/en/guide/" }, { lang: "fr", href: "https://www.example.com/fr/guide/" }] } }) }
  ],
  "hreflang-alternates": [
    { note: "Every alternate checked", input: input({ hreflangCluster: { rows: [{ lang: "fr", href: "https://www.example.com/fr/guide/", problems: ["no return link"] }], total: 1 } }) },
    { note: "Some alternates checked", input: input({ hreflangCluster: { rows: [{ lang: "fr", href: "https://www.example.com/fr/guide/", problems: ["no return link"] }], total: 40 } }) }
  ],

  // ----- Technical -----
  "no-https": [{ note: "", input: input({ tech: { finalUrl: "http://www.example.com/guide/" } }) }],
  "mixed-content": [{ note: "", input: input({ onpage: { mixedContent: [{ url: "http://www.example.com/script.js" }] } }) }],
  "sitemap": [
    { note: "No sitemap found", input: input({ tech: { sitemap: { ok: false, reason: "No sitemap found" } } }) },
    { note: "The sitemap address serves a web page", input: input({ tech: { sitemap: { ok: false, url: "https://www.example.com/sitemap.xml", reason: "Not a sitemap: the address serves a web page" } } }) },
    // Usually "The page points at a local address" names such a line and takes this one's place (step 26c).
    { note: "The sitemap robots.txt lists is on a local network, and no other finding names that line", input: input({ tech: { sitemap: { ok: false, status: 0, url: "http://192.168.1.20/sitemap.xml", reason: "on a local network, which search engines can't reach" } } }) },
    { note: "The sitemap address redirects to a local network", input: input({ tech: { sitemap: { ok: false, status: 0, url: "https://www.example.com/sitemap.xml", reason: "redirects to a local network, which search engines can't reach" } } }) },
    { note: "The robots.txt Sitemap line isn't a full address", input: input({ tech: { sitemap: { ok: false, status: 0, url: "https://www.example.com/sitemap.xml", line: "/sitemap.xml", reason: "not a full address in robots.txt" } } }) }
  ],
  "js-content": [
    { note: "When no heading, link or JSON-LD type appears only after JavaScript, or Needle couldn't compare them", input: input({ tech: { raw: { robots: "", wordCount: 100 } }, rendered: { wordCount: 600 } }) },
    { note: "When headings, links or JSON-LD types appear only after JavaScript", input: input({
      tech: { raw: { robots: "", wordCount: 100, view: serverHtmlView({ headings: [{ level: 1, text: "Main topic" }] }) } },
      onpage: { links: { details: [{ index: 0, href: "https://www.example.com/prices/", text: "Prices", internal: true }] },
        schema: [ld({ "@context": "https://schema.org", "@type": "WebPage", name: "Guide" })] },
      rendered: { wordCount: 600 } }) }
  ],
  "favicon": [
    { note: "The home page declares no favicon", input: home({ icons: [], favicon: null, measured: null }) },
    { note: "robots.txt blocks Googlebot from the home page (on a deeper page)", input: home({}, "User-agent: *\nDisallow: /$\n") },
    { note: "robots.txt blocks Googlebot-Image from the favicon", input: home({}, "User-agent: Googlebot\nDisallow: /favicon.png\n\nUser-agent: *\nDisallow: /checkout/\n") },
    { note: "The favicon answers an HTTP error", input: home({ favicon: { href: FAVICON, status: 404, contentType: "text/html", error: "" }, measured: null }) },
    { note: "The favicon's address answers with a web page", input: home({ favicon: { href: FAVICON, status: 200, contentType: "text/html; charset=utf-8", error: "" }, measured: null }) },
    { note: "Its Content-Type is a format Google doesn't list", input: home({ favicon: { href: FAVICON, status: 200, contentType: "image/svg+xml", error: "" } }) },
    { note: "Not square, as measured", input: home({ measured: { href: FAVICON, w: 64, h: 32 } }) },
    { note: "Not square, as declared in sizes (when it couldn't be measured)", input: home({ icons: [{ rel: "icon", href: FAVICON, sizes: "64x32", type: "image/png", inHead: true, hrefCut: false }], measured: null }) },
    { note: "Smaller than 8×8 px", input: home({ measured: { href: FAVICON, w: 4, h: 4 } }) }
  ],
  "site-name": [{ note: "", input: home({ names: { websiteName: "Example Guides", alternateNames: [], ogSiteName: "Example Media" } }) }],
  // "Check how a missing page answers" (step 12): the answer to a made-up address on the site.
  "soft-404": [
    { note: "A 200 without noindex", input: input({ missingPage: missing({ status: 200 }) }) },
    { note: "On a site JavaScript builds", input: input({ missingPage: missing({ status: 200, text: '<div id="app"></div><script src="/app.js"></script>' }, { wordCount: 2 }) }) }
  ],
  "soft-404-redirect": [
    { note: "To the home page", input: input({ missingPage: missing({ status: 200, url: "https://www.example.com/" }) }) },
    { note: "To another page that answers 200", input: input({ missingPage: missing({ status: 200, url: "https://www.example.com/search/" }) }) }
  ],
  "missing-page-error": [
    { note: "A server error", input: input({ missingPage: missing({ status: 500 }) }) },
    { note: "A server error after a redirect", input: input({ missingPage: missing({ status: 502, url: "https://www.example.com/error/" }) }) }
  ],

  // ----- AI search -----
  "nosnippet": [{ note: "", input: input({ onpage: { robots: "nosnippet" } }) }],
  "copilot-grounding": [
    { note: "Before 1 February 2027", input: input({ onpage: { robots: "bingbot: ai-grounding:disallow" } }) },
    { note: "From 1 February 2027", input: input({ onpage: { robots: "bingbot: ai-grounding:disallow" }, now: day(2027, 2, 1) }) }
  ],
  "copilot-legacy": [
    { note: "noarchive, after 1 March 2027", input: input({ onpage: { robots: "noarchive" }, now: day(2027, 3, 2) }) },
    { note: "nocache, after 1 March 2027", input: input({ onpage: { robots: "nocache" }, now: day(2027, 3, 2) }) },
    { note: "After 1 March 2027, with ai-grounding:disallow on the page", input: input({ onpage: { robots: "noarchive, bingbot: ai-grounding:disallow" }, now: day(2027, 3, 2) }) },
    { note: "From 1 February 2027, with a new rule on the page", input: input({ onpage: { robots: "noarchive, bingbot: ai-training:disallow" }, now: day(2027, 2, 1) }) },
    { note: "From 1 February 2027, with an ai-training group in robots.txt", input: input({ onpage: { robots: "noarchive" }, tech: { robotsTxt: robotsFile({ text: "User-agent: __usage_ai-training\nDisallow: /\n\nUser-agent: *\nDisallow: /checkout/\n" }) }, now: day(2027, 2, 1) }) }
  ],
  "copilot-noarchive": [
    { note: "Before 1 February 2027", input: input({ onpage: { robots: "noarchive" } }) },
    { note: "Before 1 February 2027, on a site that uses the new rules", input: input({ onpage: { robots: "noarchive, bingbot: ai-training:disallow" } }) },
    { note: "From 1 February to 1 March 2027", input: input({ onpage: { robots: "noarchive" }, now: day(2027, 2, 1) }) }
  ],
  "copilot-nocache": [
    { note: "Before 1 February 2027", input: input({ onpage: { robots: "nocache" } }) },
    { note: "Before 1 February 2027, on a site that uses the new rules", input: input({ onpage: { robots: "nocache, bingbot: ai-training:disallow" } }) },
    { note: "From 1 February to 1 March 2027", input: input({ onpage: { robots: "nocache" }, now: day(2027, 2, 1) }) }
  ],
  "ai-blocked": [{ note: "", input: input({ geo: { aiAccess: { bots: [bot("OAI-SearchBot", { allowed: false })] }, eeat: [] } }) }],
  "ai-google-extended": [{ note: "", input: input({ geo: { aiAccess: { bots: [bot("Google-Extended", { kind: "training", allowed: false })] }, eeat: [] } }) }],
  "ai-cloudflare": [{ note: "", input: input({ geo: { aiAccess: { bots: [], cloudflareManaged: true }, eeat: [] } }) }],
  // The trust signals as the AI checks read them (analyzeEEAT), so the fix is a hint Needle really gives.
  "eeat": [{ note: "", input: input({ onpage: bareArticle, geo: { eeat: analyzeEEAT(bareArticle) } }) }],

  // ----- Social -----
  "og-image": [{ note: "", input: input({ onpage: { og: { title: "A clear title" } } }) }],

  // ----- Accessibility -----
  // content.js's a11y reply (N2), with one problem of a kind; lib/a11y.js turns it into the finding.
  "a11y-field-label": [{ note: "", input: input({ onpage: { a11y: a11y({ fieldsNoLabel: [el(0, "input[type=email][name=email]")] }) } }) }],
  "a11y-link-name": [{ note: "", input: input({ onpage: { a11y: a11y({ linksNoName: [el(0, "a.icon", { href: "https://www.example.com/contact/" })] }) } }) }],
  "a11y-button-name": [
    { note: "a button without text", input: input({ onpage: { a11y: a11y({ buttonsNoName: [el(0, "button.modal__close")] }) } }) },
    { note: "an image button without alt text", input: input({ onpage: { a11y: a11y({ buttonsNoName: [el(0, "input[type=image][name=go]", { image: true })] }) } }) },
    { note: "both", input: input({ onpage: { a11y: a11y({ buttonsNoName: [el(0, "button.modal__close"), el(1, "input[type=image][name=go]", { image: true })] }) } }) }
  ],
  "a11y-tabindex": [{ note: "", input: input({ onpage: { a11y: a11y({ positiveTabindex: [el(0, "div.promo", { value: "3" })] }) } }) }],
  "a11y-aria-ref": [{ note: "", input: input({ onpage: { a11y: a11y({ ariaMissingRefs: [el(0, "input#email", { attr: "aria-describedby", ids: ["email-hint"] })] }) } }) }],
  "img-alt-quality": [{ note: "", input: input({ onpage: { images: [image(1, { alt: "IMG_4512.jpg" })], a11y: a11y() } }) }]
};

/**
 * Findings whose text names what the page lacks, taken from another module's list, so part of it
 * differs from page to page: what differs, in a sentence. The docs page quotes the triggers' text as
 * an example and adds this sentence (tools/docs.mjs). A new entry also needs an input that gives
 * another text, in OTHER in tests/finding-registry.test.js.
 * @type {Record<string, string>}
 */
export const VARIES = {
  "eeat": "The fix names the first trust signal that is missing, so it differs from page to page.",
  "hreflang": "The fix names the first problem Needle finds, so it differs from page to page.",
  "js-content": "When Needle has read the server HTML, the explanation names what only appears after JavaScript: how many headings and links, and which JSON-LD types. So it differs from page to page.",
  "schema-suggest": "The title names the structured data worth adding, and the explanation gives the reason for the first type, so both differ from page to page."
};
