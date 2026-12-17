import { robotsBlocksIndexing, canonicalFromLinkHeader, snippetDirectives, limitsSnippets, copilotUse, bingOnlyNoindex, unavailableAfter, refreshTarget,
  checkTurnedAway, pageRobotsHeader, GOOGLE_ON_5XX, SERVER_ERROR_429, SERVERS_503, selfCanonicalTag } from "./popup-compute.js";
import { withoutTracking } from "./urls.js";
import { snippetLength, charCount } from "./snippet.js";
import { validateSchema, suggestMissingSchemas, detectFaqDuplicates } from "./schema-validator.js";
import { validateHreflang, isLanguageChooser } from "./hreflang.js";
import { imageSizeIssues, normaliseImageRules, isContentImage, discoverCheck, LEAD_IMAGE_MIN_WIDTH } from "./image-rules.js";
import { keepsOutOfAnswers } from "./geo.js";
import { inlineImageLabel, displayUrl, plural } from "./popup-helpers.js";
import { refFindings } from "./release.js";
import { serverSentThePage, pageRefresh, refreshDelayWords, REFRESH_TIMED_MAX, lineAsWritten } from "./technical.js";
import { jsOnlyParts, typeList } from "./crawler-view.js";
import { titleLinkFindings } from "./title-link.js";
import { homeFindings } from "./site-name.js";
import { a11yFindings, nameImages } from "./a11y.js";
import { missingPageFindings } from "./missing-page.js";
import { dateFindings } from "./dates.js";

/**
 * One list of everything worth fixing on a page, from every check, ordered by
 * how much it matters. The popup's "Fix this first", the developer handoff,
 * "Copy for AI" and the on-page overlay all read this list.
 *
 * @typedef {"critical"|"high"|"medium"|"low"} Severity
 * @typedef {{kind: "heading"|"image"|"link"|"a11y"|"date", index?: number, level?: number, text?: string, src?: string, href?: string, tag?: string, desc?: string, datetime?: string}} Target
 * @typedef {{id: string, severity: Severity, area: string, title: string, why: string, fix: string,
 *            targets?: Target[], examples?: string[], count?: number, owner?: string, size?: string}} Finding
 *   owner and size: who usually fixes it and how big the fix is (fixInfo), set by collectFindings.
 *   count: how many items it is about, the number its title gives, where its lists are shorter or it has none (the
 *   accessibility findings: content.js lists at most 100 elements, and image links are left out of them; the
 *   dates: only a shown date has a place on the page). tests/finding-count-1.1.0.test.js holds every title to it.
 */

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
export const SEVERITY_LABEL = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

/**
 * Every finding ID collectFindings can give, one per line, sorted. An ID is permanent: its docs page
 * (docs/findings/<id>.md) and the links to it key on it. A new ID also needs a trigger in
 * tests/fixtures/finding-triggers.js, its place in the pinned list of tests/finding-registry.test.js and
 * its docs page (node tools/docs.mjs); CONTRIBUTING.md has the rule.
 *  - name: a static name, without counts or page text.
 *  - src: the check that gives it: page (the page read and the server check), rendered (the server
 *    HTML against the page after JavaScript), ai (the AI checks), links (the link check), sizes (image
 *    file sizes), alternates (the hreflang alternates check), release (the release check in Compare),
 *    home (Check the home page, or the home page's own data when it is the page audited), missing-page (the
 *    check of how a missing page answers).
 *  - site: it comes from robots.txt, the sitemap or the server, for the whole site.
 *  - cfg: it depends on the image rules in Settings.
 *  - owner: who usually fixes it, Needle's own estimate: writer, cms (CMS or SEO-plugin settings),
 *    developer, server (server or CDN settings), seo (a decision for the SEO lead or site owner).
 *  - size: quick (one field, tag or setting), some (several items, or a template), release (a code or
 *    server change that has to be deployed), count (quick up to 3 items, some work above).
 *  - searchOnly: it only matters in search results, so it is left out while the page is noindex.
 */
export const FINDING_INFO = Object.freeze({
  "a11y-aria-ref": { name: "ARIA references to a missing ID", src: "page", owner: "developer", size: "count" },
  "a11y-button-name": { name: "Buttons without a name", src: "page", owner: "developer", size: "count" },
  "a11y-field-label": { name: "Form fields without a label", src: "page", owner: "developer", size: "count" },
  "a11y-link-name": { name: "Links without text", src: "page", owner: "developer", size: "count" },
  "a11y-tabindex": { name: "Elements with a positive tabindex", src: "page", owner: "developer", size: "some" },
  "ai-blocked": { name: "robots.txt blocks AI answer bots", src: "ai", site: true, owner: "seo", size: "quick" },
  "ai-cloudflare": { name: "Cloudflare may also block AI bots", src: "ai", site: true, owner: "server", size: "quick" },
  "ai-google-extended": { name: "Google-Extended is blocked", src: "ai", site: true, owner: "seo", size: "quick" },
  "canonical-body": { name: "Canonical link outside <head>", src: "page", owner: "developer", size: "release", searchOnly: true },
  "canonical-elsewhere": { name: "The canonical points to another URL", src: "page", owner: "cms", size: "quick" },
  "canonical-js": { name: "JavaScript changes the canonical", src: "page", owner: "developer", size: "release", searchOnly: true },
  "canonical-missing": { name: "No canonical URL", src: "page", owner: "cms", size: "quick", searchOnly: true },
  "canonical-multiple": { name: "Several different canonical URLs", src: "page", owner: "developer", size: "some", searchOnly: true },
  "copilot-grounding": { name: "Kept out of Microsoft Copilot answers (ai-grounding)", src: "page", owner: "seo", size: "quick" },
  "copilot-legacy": { name: "Bing no longer reads noarchive or nocache for Copilot", src: "page", owner: "seo", size: "quick" },
  "copilot-noarchive": { name: "Kept out of Microsoft Copilot answers (noarchive)", src: "page", owner: "seo", size: "quick" },
  "copilot-nocache": { name: "Copilot shows only the link (nocache)", src: "page", owner: "seo", size: "quick" },
  "dates-conflict": { name: "Dates that disagree or lie in the future", src: "page", owner: "developer", size: "some", searchOnly: true },
  "desc-body": { name: "Meta description outside <head>", src: "page", owner: "developer", size: "release", searchOnly: true },
  "desc-long": { name: "Meta description may be cut off", src: "page", owner: "writer", size: "quick", searchOnly: true },
  "desc-missing": { name: "No meta description", src: "page", owner: "writer", size: "quick", searchOnly: true },
  "desc-short": { name: "Meta description is short", src: "page", owner: "writer", size: "quick", searchOnly: true },
  "eeat": { name: "Trust signals missing or weak", src: "ai", owner: "writer", size: "some", searchOnly: true },
  "favicon": { name: "Home page: the favicon doesn't follow Google's guidelines", src: "home", site: true, owner: "cms", size: "quick" },
  "h1-hidden": { name: "An H1 is hidden on the page", src: "page", owner: "developer", size: "some" },
  "h1-missing": { name: "No H1 heading", src: "page", owner: "writer", size: "quick" },
  "h1-multiple": { name: "Several H1 headings", src: "page", owner: "developer", size: "some" },
  "heading-skips": { name: "Headings that skip a level", src: "page", owner: "writer", size: "count" },
  "hreflang": { name: "Hreflang problems", src: "page", owner: "developer", size: "some", searchOnly: true },
  "hreflang-alternates": { name: "Hreflang alternates with problems", src: "alternates", owner: "developer", size: "some", searchOnly: true },
  "hreflang-body": { name: "Hreflang links outside <head>", src: "page", owner: "developer", size: "release", searchOnly: true },
  "http-error": { name: "The page answers with an HTTP error", src: "page", owner: "developer", size: "release" },
  "img-alt": { name: "Images without an alt attribute", src: "page", owner: "writer", size: "count" },
  "img-alt-quality": { name: "Alt texts that don't describe the image", src: "page", owner: "writer", size: "count" },
  "img-blurry": { name: "Images shown larger than the file", src: "page", owner: "writer", size: "count" },
  "img-broken": { name: "Images that don't load", src: "page", owner: "writer", size: "count" },
  "img-dims": { name: "Images without width and height", src: "page", owner: "developer", size: "some" },
  "img-heavy": { name: "Images over your file-size limit", src: "sizes", cfg: true, owner: "writer", size: "count" },
  "img-lazy-top": { name: "Images lazy-loaded above the fold", src: "page", owner: "developer", size: "some" },
  "img-lead": { name: "Main image for large Discover previews", src: "page", owner: "writer", size: "quick", searchOnly: true },
  "img-rule": { name: "Images that don't match your size rule", src: "page", cfg: true, owner: "writer", size: "count" },
  "js-content": { name: "Much of the text needs JavaScript", src: "rendered", owner: "developer", size: "release" },
  "lang": { name: "No language on <html>", src: "page", owner: "cms", size: "quick" },
  "link-broken": { name: "Broken links", src: "links", owner: "writer", size: "count" },
  "link-empty": { name: "Links with an empty href", src: "page", owner: "developer", size: "some" },
  "link-redirect": { name: "Links that redirect", src: "links", owner: "writer", size: "count" },
  "local-refs": { name: "The page points at a local address", src: "page", owner: "developer", size: "some" },
  "meta-refresh": { name: "The page redirects with a meta refresh or Refresh header", src: "page", owner: "developer", size: "some" },
  "meta-refresh-reload": { name: "The page reloads itself with a meta refresh or Refresh header", src: "page", owner: "developer", size: "some" },
  "missing-page-error": { name: "Missing pages answer with a server error", src: "missing-page", site: true, owner: "developer", size: "release" },
  "mixed-content": { name: "Files loaded over http", src: "page", owner: "developer", size: "some" },
  "no-https": { name: "The page isn't served over HTTPS", src: "page", site: true, owner: "server", size: "release" },
  "noindex-bing": { name: "The page tells Bing not to index it", src: "page", owner: "seo", size: "quick" },
  "noindex-header": { name: "The X-Robots-Tag header keeps the page out of search", src: "page", owner: "server", size: "release" },
  "noindex-js": { name: "Server HTML says noindex; JavaScript removes it", src: "page", owner: "developer", size: "release" },
  "noindex-meta": { name: "The robots meta tag keeps the page out of search", src: "page", owner: "cms", size: "quick" },
  "nosnippet": { name: "Snippets are limited", src: "page", owner: "seo", size: "quick", searchOnly: true },
  "not-verified": { name: "The server check failed", src: "page", owner: "server", size: "some" },
  "og-image": { name: "No og:image", src: "page", owner: "cms", size: "quick" },
  "redirect": { name: "This URL redirects", src: "page", owner: "developer", size: "some" },
  "robots-blocked": { name: "robots.txt blocks Google from this page", src: "page", site: true, owner: "developer", size: "quick" },
  "robots-blocked-bing": { name: "robots.txt blocks Bing from this page", src: "page", site: true, owner: "developer", size: "quick" },
  "robots-too-complex": { name: "robots.txt is too complex to check fully", src: "page", site: true, owner: "developer", size: "some" },
  "robots-unchecked": { name: "Needle couldn't read robots.txt", src: "page", site: true, owner: "server", size: "quick" },
  "robots-unreachable": { name: "robots.txt answers with an error", src: "page", site: true, owner: "server", size: "release" },
  "schema-faq-dupes": { name: "Repeated FAQ questions", src: "page", owner: "developer", size: "some", searchOnly: true },
  "schema-invalid": { name: "Structured data that can't be read", src: "page", owner: "developer", size: "some", searchOnly: true },
  "schema-placeholder": { name: "Placeholders left in structured data", src: "page", owner: "developer", size: "count", searchOnly: true },
  "schema-required": { name: "Required properties missing in structured data", src: "page", owner: "developer", size: "some", searchOnly: true },
  "schema-suggest": { name: "Structured data worth adding", src: "page", owner: "developer", size: "some", searchOnly: true },
  "site-name": { name: "Home page: the site name differs between WebSite data and og:site_name", src: "home", site: true, owner: "cms", size: "quick" },
  "sitemap": { name: "No valid sitemap found", src: "page", site: true, owner: "cms", size: "quick" },
  "soft-404": { name: "Missing pages answer as if they exist", src: "missing-page", site: true, owner: "developer", size: "release" },
  "soft-404-redirect": { name: "Missing pages redirect to another page", src: "missing-page", site: true, owner: "developer", size: "release" },
  "staging-refs": { name: "The live page points at the staging site", src: "release", owner: "developer", size: "some" },
  "thin": { name: "Little main content", src: "page", owner: "writer", size: "some", searchOnly: true },
  "title-long": { name: "Title may be cut off in results", src: "page", owner: "writer", size: "quick", searchOnly: true },
  "title-missing": { name: "No title", src: "page", owner: "writer", size: "quick" },
  "title-rewrite": { name: "Google may show a different title", src: "page", owner: "writer", size: "some", searchOnly: true },
  "title-short": { name: "Title is short in results", src: "page", owner: "writer", size: "quick", searchOnly: true },
  "viewport": { name: "No viewport meta tag", src: "page", owner: "developer", size: "release" }
});
Object.values(FINDING_INFO).forEach(Object.freeze);

/** Every finding ID, in FINDING_INFO's order. */
export const FINDING_IDS = Object.freeze(Object.keys(FINDING_INFO));

/** A renamed ID: old → current, so the old ID still leads to its finding. Empty: none so far. */
export const FINDING_ID_RENAMES = Object.freeze({});

/**
 * A retired ID: one Needle no longer shows → the day it stopped ("1 March 2027"). It is never used
 * again, and its docs page stays, with the line "Needle no longer shows this (since 1 March 2027)."
 * under its title. Empty: none so far.
 */
export const FINDING_ID_RETIRED = Object.freeze({});

/** Findings that only matter for a page in search results; left out while it is noindex. */
export const SEARCH_ONLY = new Set(FINDING_IDS.filter((id) => FINDING_INFO[id].searchOnly));

/** What a noindex page leaves out, as the note names it, one per line: a new searchOnly finding adds its words here. */
const NOINDEX_LEFT_OUT = [
  "title",
  "description",
  "thin content",
  "canonical",
  "structured data",
  "hreflang",
  "the main image",
  "snippet limits",
  "trust signals",
  "the title in Google",
  "dates",
  "starter placeholders"
];
const NOINDEX_NOTE = ` While it is set, this list leaves out what only matters in search results: ${NOINDEX_LEFT_OUT.slice(0, -1).join(", ")} and ${NOINDEX_LEFT_OUT.at(-1)}.`;

/**
 * Adds a finding to a list. Its ID must be in FINDING_INFO. In the tests (globalThis.NEEDLE_STRICT_IDS,
 * set by tests/helpers/strict-ids.js) an unknown ID throws; in the extension the finding is kept and a
 * warning is logged, so a slip never hides a problem from the reader.
 * @param {Finding[]} list
 * @param {Finding} finding
 * @returns {Finding[]} the list
 */
export function addFinding(list, finding) {
  if (!Object.hasOwn(FINDING_INFO, finding.id)) {
    const msg = `Unregistered finding ID "${finding.id}": add it to FINDING_INFO in lib/findings.js.`;
    if (globalThis.NEEDLE_STRICT_IDS) throw new Error(msg);
    console.warn(`[Needle] ${msg}`);
  }
  list.push(finding);
  return list;
}

/** A finding's own count when it is a whole number above 0, else 0. */
const ownCount = (f) => (Number.isSafeInteger(f.count) && f.count > 0 ? f.count : 0);
/**
 * How many items a counted finding has: its own count when it has one, else its places on the page, else its
 * examples, else one. Its size follows it (fixInfo), and the fix tracker keeps it per ID (lib/changes.js).
 */
export const countOf = (f) => ownCount(f) || f.targets?.length || f.examples?.length || 1;
/**
 * How many items a list of a finding's first `shown` examples leaves out, for "…and N more": from its own
 * count when that is more than its examples (the accessibility findings list at most 100), else from its
 * examples. 0 without examples: there is no list to add to.
 * @param {Finding} f
 * @param {number} shown - the most examples the list draws
 * @returns {number}
 */
export function examplesLeft(f, shown) {
  const n = Array.isArray(f.examples) ? f.examples.length : 0;
  return n ? Math.max(ownCount(f), n) - Math.min(shown, n) : 0;
}
/** The most items a counted finding can have and still be a quick edit: Needle's own rule (the report's legend says so). */
const QUICK_COUNT = 3;

/**
 * Who usually fixes a finding and how big the fix is, from FINDING_INFO (Needle's own estimate). A
 * counted finding (size "count": the same edit on several items, such as images, links, headings or buttons, as
 * SIZE_LEGEND says) is a quick edit up to 3 items, some work above.
 * @param {Finding} f
 * @returns {{owner: string, size: "quick"|"some"|"release"}}
 */
export function fixInfo(f) {
  const e = FINDING_INFO[f.id];
  // An unregistered ID only reaches here in the extension (addFinding keeps it there): a safe middle.
  if (!e) return { owner: "developer", size: "some" };
  return { owner: e.owner, size: e.size === "count" ? (countOf(f) <= QUICK_COUNT ? "quick" : "some") : e.size };
}

/** Verb that agrees with a count: verb(1, "skips", "skip") → "skips". */
const verb = (n, one, many) => (n === 1 ? one : many);
/** Page text quoted in a finding, cut to n characters (code points; a long text is never spread whole). */
const cut = (s, n) => {
  const c = [...s.slice(0, 2 * n)];
  return c.length > n || s.length > 2 * n ? `${c.slice(0, n - 1).join("")}…` : s;
};
const imgTarget = (i) => ({ kind: "image", index: i.domIndex, src: i.src });
const linkTarget = (l) => ({ kind: "link", index: l.index, href: l.href });

/**
 * X5 "Meta refresh" (crawler-view.md 3, with its review's m9 and M1): the refresh of the page the server
 * sent for this address, the one Chrome runs: the Refresh header or the server HTML's meta refresh, whichever
 * comes sooner (lib/technical.js serverRefresh).
 * Google's redirects page lists the header next to the meta tag ("meta refresh and its HTTP equivalent"),
 * so both count alike: at 0 s a permanent redirect, later a temporary one.
 * WCAG's techniques F40 (a timed redirect) and F41 (a timed reload) are about the meta tag, so only its
 * findings cite them, and only up to 20 hours (REFRESH_TIMED_MAX). A reload at 0 s is a cookie bounce:
 * the server sent Needle, which has no cookies, a stub (M1).
 * @param {Object|null} tech
 * @returns {Finding[]}
 */
function refreshFindings(tech) {
  const r = pageRefresh(tech);
  // A refresh to a #fragment of this page only scrolls it: nothing reloads or moves on.
  if (!r || r.scroll) return [];
  const how = r.from === "header" ? "Refresh header" : "meta refresh";
  const timed = r.from === "meta" && r.delay <= REFRESH_TIMED_MAX;
  if (r.self) {
    if (r.delay === 0) return [{ id: "meta-refresh-reload", severity: "low", area: "Indexing", title: `This page reloads itself at once (${how})`,
      why: "The server sent Needle, which asks without your cookies, a page that reloads itself as soon as it loads. Google says its renderer clears cookies between page loads, so if visitors without cookies always get this page, Google may never get past it.",
      fix: "Send the page itself to visitors without cookies. If the reload is there to set a cookie, set it without reloading." }];
    if (r.delay > REFRESH_TIMED_MAX) return [];
    return [{ id: "meta-refresh-reload", severity: "low", area: "Technical", title: `This page reloads itself every ${refreshDelayWords(r.delay, true)} (${how})`,
      why: `A timed reload can interrupt people who read slowly or use a screen reader.${timed ? " WCAG 2.2 counts it as a failure when visitors can't turn it off (technique F41)." : ""}`,
      fix: "Remove the timed reload, or give visitors a way to turn it off." }];
  }
  const target = refreshTarget(r.url);
  if (r.delay === 0) return [{ id: "meta-refresh", severity: "high", area: "Indexing", title: `This page redirects at once (${how})`,
    why: `It sends visitors and crawlers to ${target} as soon as it loads. Google treats an instant refresh as a permanent redirect: it shows the target in search results, not this page.`,
    fix: "If the page has moved, use a server-side 301 redirect: Google reads it most reliably, and suggests a refresh only when the server can't redirect. If it hasn't moved, remove the refresh." }];
  return [{ id: "meta-refresh", severity: "medium", area: "Indexing", title: `This page redirects after ${refreshDelayWords(r.delay, true)} (${how})`,
    why: `It sends visitors to ${target} after ${refreshDelayWords(r.delay, true)}. Google treats a delayed refresh as a temporary redirect: it follows it, but keeps showing this page in search results.${timed ? " WCAG 2.2 counts a timed redirect like this as a failure when visitors can't turn it off (technique F40)." : ""}`,
    fix: "If the page has moved, use a server-side 301 redirect. If it hasn't, remove the refresh." }];
}

/**
 * "Much of the text needs JavaScript", naming the headings, links and JSON-LD types that are only after
 * JavaScript when the server view compares them (lib/crawler-view.js). Examples and targets align index for
 * index: the headings, then the links, at most 20 of each; at most 5 types are named, each cut at 100. Its count
 * is all the headings and links the why names, so "…and N more" and the fix tracker use the real number.
 * @param {Object} raw - the server check's raw, with its view
 * @param {Object} d - the page in the tab
 * @returns {Finding}
 */
function jsContent(raw, d) {
  const parts = jsOnlyParts(raw.view, d);
  const headings = parts?.headings.comparable ? parts.headings.added : [];
  const links = parts?.links.comparable ? parts.links.added : [];
  const types = parts?.types.comparable ? parts.types.added : [];
  const named = [
    ...(headings.length ? [plural(headings.length, "heading")] : []),
    ...(links.length ? [plural(links.length, "link")] : []),
    ...(types.length ? [`JSON-LD types (${typeList(types)})`] : [])
  ];
  const shownHeadings = headings.slice(0, 20);
  const shownLinks = links.slice(0, 20);
  const targets = [...shownHeadings.map((h) => ({ kind: "heading", index: h.index, level: h.level, text: h.text })), ...shownLinks.map(linkTarget)];
  const examples = [...shownHeadings.map((h) => `H${h.level} ${h.text}`),
    ...shownLinks.map((l) => (l.text ? `Link: ${cut(l.text, 100)} (${cut(displayUrl(l.href), 200)})` : `Link: ${cut(displayUrl(l.href), 200)}`))];
  // The count is every heading and link the why names, not the 20 of each listed (seam review 2, findings-5).
  const count = headings.length + links.length;
  return { id: "js-content", severity: "medium", area: "Technical", title: "Much of the text needs JavaScript",
    why: `Crawlers that don't run JavaScript miss it. Google says not all bots can run JavaScript, and several AI vendors don't say whether their crawlers do.${named.length ? ` Only after JavaScript: ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(named)}.` : ""}`,
    fix: "Render the main content on the server (server-side rendering or pre-rendering).",
    ...(targets.length ? { targets, examples, count } : {}) };
}

/** The sitemap finding's fix, for why the sitemap failed (lib/technical.js readSitemaps's reason). */
function sitemapFix(reason = "") {
  if (/^not a (full|valid) address in robots\.txt/.test(reason)) return "Write the sitemap's full address on the Sitemap line in robots.txt, with https:// and the domain, for example Sitemap: https://www.example.com/sitemap.xml. Google reads only full addresses there.";
  if (/^redirects to a local network/.test(reason)) return "Make the sitemap address serve the sitemap on the live site, not redirect to a local address.";
  if (/^on a local network/.test(reason)) return "Replace the local Sitemap address in robots.txt with the live sitemap's address.";
  if (/not a sitemap/i.test(reason)) return "Make the sitemap address serve the sitemap itself (XML, RSS, Atom or a text list of URLs), not a web page.";
  return "Publish /sitemap.xml and list it in robots.txt.";
}

/**
 * @param {{onpage: Object, tech?: Object|null, geo?: Object|null, rendered?: Object|null,
 *          imageRules?: Object, titlePx?: number, descPx?: number, hreflangCluster?: Object|null,
 *          now?: Date|number, release?: Object|null}} input
 *   now: the moment the findings are for (default: now). Bing's Copilot rules change on set days, and
 *   an unavailable_after date passes; the same input and now always give the same list.
 *   release: what the release check found on live, when this tab is live (buildRelease's forFindings).
 * @returns {Finding[]}
 */
export function collectFindings(input) {
  // A new check reads its own inputs from `input` (input.titleLink, input.homeSignals …), so this line
  // doesn't grow with every feature.
  const { onpage: d, tech = null, geo = null, rendered = null, imageRules, titlePx = 0, descPx = 0, hreflangCluster = null, now = new Date() } = input;
  const at = new Date(now);
  const out = [];
  // A new check adds its findings with one line at its anchor below, add(...xFindings(input)). Within
  // a severity, the place of that line decides the order. However a finding gets into `out`, it passes
  // the ID guard (addFinding) at the end.
  const add = (...findings) => out.push(...findings);
  const rules = imageRules || normaliseImageRules({});

  // ----- Indexing -----
  // A bot check, 429 or 503 on Needle's cookieless check (checkTurnedAway) may be for Needle only: medium, and said so.
  const away = checkTurnedAway(tech);
  if (away) {
    add({ id: "http-error", severity: "medium", area: "Indexing", title: away.said, ...(away.kind === "bot-check"
      ? { why: "Needle checks without cookies and got a bot check instead of the page, so the status, redirects and headers aren't the page's. Crawlers may be let through or shown the check too.", fix: "URL Inspection in Google Search Console shows what Googlebot gets. If crawlers get the bot check too, let search engine crawlers through in the bot protection's settings." }
      : away.kind === "slow-down"
        ? { why: `Needle couldn't check the page's status, redirects and headers. ${SERVER_ERROR_429}`, fix: "Check again in a minute. If the page keeps answering 429, make sure the server's rate limit lets search engine crawlers through." }
        : { why: `${SERVERS_503} ${GOOGLE_ON_5XX}`, fix: "Check again in a few minutes. If the page should be up and keeps answering 503, make the server answer 200." }) });
  } else if (tech?.status >= 400) {
    add({ id: "http-error", severity: "critical", area: "Indexing", title: `The page answers HTTP ${tech.status}`, why: "Search engines drop pages that answer with an error.", fix: "Make the server answer 200 for this URL, or redirect it to the right page." });
  }
  const metaNoindex = robotsBlocksIndexing(d.robots || "", at.getTime());
  // A turned-away answer's headers aren't the page's (pageRobotsHeader): its X-Robots-Tag doesn't count.
  const xrt = pageRobotsHeader(tech);
  // A passed unavailable_after date drops the page from Google as noindex does.
  // (robotsBlocksIndexing at the start of time sees noindex and none only.)
  const expired = (v) => (v && !robotsBlocksIndexing(v, -Infinity) ? unavailableAfter(v)?.when : null);
  const metaExpired = metaNoindex && expired(d.robots);
  if (metaNoindex) add({ id: "noindex-meta", severity: "critical", area: "Indexing", title: metaExpired ? "The page's unavailable_after date has passed (meta robots)" : "The page tells search engines not to index it (meta robots)", why: metaExpired ? `Google stopped showing this page after ${metaExpired}.` : `"${d.robots}" keeps this page out of Google.`, fix: metaExpired ? "If the page should be found, remove unavailable_after from the robots meta tag, or set a later date." : 'If the page should be found, remove noindex and none from the robots and googlebot meta tags.' });
  const headerNoindex = robotsBlocksIndexing(xrt, at.getTime());
  const headerExpired = headerNoindex && expired(xrt);
  if (headerNoindex) add({ id: "noindex-header", severity: "critical", area: "Indexing", title: headerExpired ? "The page's unavailable_after date has passed (X-Robots-Tag)" : "The server tells search engines not to index this page (X-Robots-Tag)", why: headerExpired ? `The HTTP header says "${xrt}": Google stopped showing this page after ${headerExpired}.` : `The HTTP header says "${xrt}".`, fix: headerExpired ? "Remove unavailable_after from the X-Robots-Tag header, or set a later date." : "Remove noindex from the X-Robots-Tag header at the server or CDN." });
  // Only Bing reads a noindex for bingbot or msnbot; Google ignores it.
  const bingNoindex = bingOnlyNoindex(d.robots, xrt);
  if (bingNoindex) add({ id: "noindex-bing", severity: "medium", area: "Indexing", title: "The page tells Bing not to index it", why: bingNoindex.header ? `"${cut(`${bingNoindex.scope}: ${bingNoindex.rule}`, 200)}" keeps this page out of Bing and Microsoft Copilot. Google ignores it.` : `"${cut(bingNoindex.rule, 200)}" in a bingbot or msnbot meta tag keeps this page out of Bing and Microsoft Copilot. Google ignores it.`, fix: bingNoindex.header ? `If the page should be found in Bing, remove noindex for ${bingNoindex.scope} from the X-Robots-Tag header.` : "If the page should be found in Bing, remove noindex and none from the bingbot and msnbot meta tags." });
  const pa = tech?.robotsTxt?.pathAllowed;
  // Bingbot's own verdict (its group, then msnbot's, then *): Bing's index and Copilot's answers.
  const bing = tech?.robotsTxt?.bingAllowed;
  const bingBlocked = bing?.allowed === false;
  if (pa && pa.allowed === false) add({ id: "robots-blocked", severity: "critical", area: "Indexing", title: "robots.txt blocks Google from this page", why: `The rule ${pa.rule} stops Googlebot from reading it; Google can still list the bare URL.${bingBlocked ? ` Bingbot is blocked too (${cut(bing.rule || "", 200)}), so Bing and Copilot can't read it either.` : ""}`, fix: "Allow the path in /robots.txt if the page should be found." });
  else if (pa === null && tech?.robotsTxt && tech.status) {
    const rs = tech.robotsTxt.status || 0;
    if (rs) add({ id: "robots-unreachable", severity: "high", area: "Indexing", title: `robots.txt answers HTTP ${rs}`, why: "On a server error or 429, Google stops crawling the site for up to 12 hours, then uses its last saved copy of robots.txt for up to 30 days.", fix: "Make /robots.txt answer 200 (or 404 if you have none)." });
    // No status: the request itself failed, often because /robots.txt redirects to another site this check can't follow.
    else add({ id: "robots-unchecked", severity: "low", area: "Indexing", title: "Needle could not read robots.txt", why: "The request failed. A common cause is a /robots.txt that redirects to another domain, which Google follows but this check can't.", fix: "Open /robots.txt in a tab: it should answer 200 (or 404 if you have none), ideally without redirecting." });
  }
  if (bingBlocked && pa?.allowed !== false) add({ id: "robots-blocked-bing", severity: "high", area: "Indexing", title: "robots.txt blocks Bing from this page", why: `The rule ${cut(bing.rule || "", 200)} stops Bingbot from reading it, so Bing and Microsoft Copilot can't use its content.`, fix: "Allow the path for Bingbot (or for all crawlers) in /robots.txt if the page should be found in Bing and Copilot." });
  // Matching stops at a time limit on a hostile robots.txt (ROBOTS_MATCH_MS in lib/robots.js). The
  // crawlers it didn't finish for have no verdict: never blocked, never allowed.
  const tooComplex = [...(pa?.unchecked ? ["Googlebot"] : []), ...(bing?.unchecked ? ["Bingbot"] : []), ...(geo?.aiAccess?.bots || []).filter((b) => b.unchecked).map((b) => b.ua)];
  if (tooComplex.length) add({ id: "robots-too-complex", severity: "low", area: pa?.unchecked || bing?.unchecked ? "Indexing" : "AI search", title: "robots.txt is too complex to check fully", why: `Matching its rules to this address took longer than Needle allows, so Needle doesn't know whether ${tooComplex.length === 1 ? tooComplex[0] : `these ${plural(tooComplex.length, "crawler")}`} may read this page.`, fix: pa?.unchecked ? "For Googlebot, URL Inspection in Google Search Console shows whether robots.txt blocks this page. Fewer wildcard (*) rules make the file quicker to check." : "Fewer wildcard (*) rules make the file quicker to check.", examples: tooComplex });
  if (tech && !tech.status) add({ id: "not-verified", severity: "medium", area: "Indexing", title: "The server check failed", why: "Status, redirects and headers could not be checked.", fix: "Check the internet connection and refresh. If it keeps failing while other sites load, the server may block requests without cookies, and Googlebot may be blocked too." });
  if (tech?.redirected && !away) add({ id: "redirect", severity: "high", area: "Indexing", title: "This URL redirects", why: `It ends on ${displayUrl(tech.finalUrl)}; Google indexes that one.`, fix: "Link to the final URL everywhere and put the canonical and content there." });
  // Anchor: X5 meta refresh (step 8), meta-refresh and meta-refresh-reload.
  add(...refreshFindings(tech));

  const canonical = d.canonical || canonicalFromLinkHeader(tech?.headers?.link || "");
  if (canonical) {
    try {
      const can = new URL(canonical, d.url); can.hash = "";
      // A campaign link (?utm_…) to the page is the same page.
      if (withoutTracking(can.href) !== withoutTracking(d.url)) add({ id: "canonical-elsewhere", severity: "high", area: "Indexing", title: "The canonical points to another URL", why: `Google is asked to index ${displayUrl(can.href)} instead.`, fix: "If this page should rank, make its canonical point to itself." });
    } catch {}
  } else {
    add({ id: "canonical-missing", severity: "medium", area: "Indexing", title: "No canonical URL", why: "Without one, Google picks the version it thinks is best, which may not be the one you want.", fix: `Add ${selfCanonicalTag(d.url || "")} in <head>.` });
  }
  if (d.canonicalDistinct > 1) add({ id: "canonical-multiple", severity: "high", area: "Indexing", title: `${d.canonicalDistinct} different canonical URLs`, count: d.canonicalDistinct, why: "With conflicting canonicals Google may ignore all of them.", fix: "Keep exactly one canonical link." });
  if (d.canonicalOutsideHead) add({ id: "canonical-body", severity: "medium", area: "Indexing", title: "Canonical link outside <head>", why: "Google only reads rel=canonical in <head>.", fix: "Move it into <head>." });

  // The HTML the server sends against the page after JavaScript. Only when the server sent this page: a
  // 2xx for this address, no bot wall (they carry noindex) and no refresh at 0 s (the HTML is a stub).
  const raw = tech?.raw;
  const sameDocument = serverSentThePage(tech);
  if (sameDocument && typeof raw.robots === "string" && robotsBlocksIndexing(raw.robots, at.getTime()) && !metaNoindex) add({ id: "noindex-js", severity: "critical", area: "Indexing", title: "Server HTML says noindex; JavaScript removes it", why: `The HTML the server sends says "${raw.robots}", but the page in this tab has no noindex. When Google finds noindex, it may skip running JavaScript, so it may never see the change.`, fix: "If the page should be found, remove noindex from the HTML the server sends. Don't rely on JavaScript to remove it." });
  if (sameDocument && raw.canonical && d.canonical) {
    try {
      const served = withoutTracking(raw.canonical);
      const rendered = withoutTracking(new URL(d.canonical, d.url).href);
      if (served !== rendered) add({ id: "canonical-js", severity: "high", area: "Indexing", title: "The canonical in the server HTML differs from the rendered one", why: `The server HTML names ${displayUrl(served)}; after JavaScript the page names ${displayUrl(rendered)}. Google advises against changing the canonical with JavaScript: conflicting canonicals may lead to unexpected results.`, fix: "Put the right canonical in the HTML the server sends, and keep JavaScript from changing it." });
    } catch {}
  }
  // Anchor: C2 release check (step 23), staging-refs and local-refs. Either one that names this page's
  // canonical takes the place of canonical-elsewhere: one cause, one finding.
  const refs = refFindings(input);
  if (refs.foldsCanonical) out.splice(0, out.length, ...out.filter((f) => f.id !== "canonical-elsewhere"));
  add(...refs.findings);

  // ----- Title, description, headings -----
  const titleLen = charCount(d.title);
  const descLen = charCount(d.description);
  if (!titleLen) add({ id: "title-missing", severity: "critical", area: "Content", title: "No <title>", why: "The title is the blue link in search results.", fix: "Write a unique title of about 50–60 characters with the main topic first." });
  // Google cuts by pixel width; characters only stand in when the width isn't known.
  else if (snippetLength("title", titleLen, titlePx) === "long") add({ id: "title-long", severity: "medium", area: "Content", title: titlePx ? `Title may be cut off in Google results (${titlePx} px)` : `Title is ${titleLen} characters and may be cut off`, why: "Google cuts long titles to fit the screen. Needle measures them against about 600 pixels, the width of a desktop result.", fix: "Shorten it, with the most important words first." });
  else if (snippetLength("title", titleLen, titlePx) === "short") add({ id: "title-short", severity: "low", area: "Content", title: titlePx ? `Title is short in Google results (${titlePx} px)` : `Title is only ${titleLen} characters`, why: "A short title leaves room unused to say what the page offers.", fix: "Add the topic and what makes the page useful." });
  // Anchor: X10 title rewrite risk (step 9), title-rewrite.
  add(...titleLinkFindings(input));
  if (!descLen) add({ id: "desc-missing", severity: "medium", area: "Content", title: "No meta description", why: "Google then writes its own snippet from page text.", fix: "Write a description of about 120–155 characters that says what the reader gets." });
  else if (snippetLength("description", descLen, descPx) === "long") add({ id: "desc-long", severity: "low", area: "Content", title: descPx ? `Meta description may be cut off in Google results (${descPx} px)` : `Meta description is ${descLen} characters and may be cut off`, why: "Google cuts long descriptions to fit the screen. Needle measures them against about 990 pixels (160 characters when the width can't be measured), about what a desktop result shows.", fix: "Put the key message in the first 120 characters." });
  else if (snippetLength("description", descLen, descPx) === "short") add({ id: "desc-short", severity: "low", area: "Content", title: descPx ? `Meta description is short in Google results (${descPx} px)` : `Meta description is only ${descLen} characters`, why: "Short descriptions are often replaced by Google.", fix: "Expand it to about 120–155 characters." });
  if (d.descriptionOutsideHead) add({ id: "desc-body", severity: "high", area: "Content", title: "Meta description outside <head>", why: "An element that isn't allowed in <head> closed it early; search engines ignore metadata after that point.", fix: "Move the invalid element (often an img, div or tracking pixel) out of <head>, or the meta tags above it." });

  const visibleHeadings = (d.headings || []).map((h, index) => ({ ...h, index })).filter((h) => !h.hidden);
  const h1s = visibleHeadings.filter((h) => h.level === 1);
  const hiddenH1 = (d.headings || []).some((h) => h.hidden && h.level === 1);
  if (!h1s.length && !hiddenH1) add({ id: "h1-missing", severity: "high", area: "Content", title: "No H1 heading", why: "The H1 tells readers and search engines what the page is about.", fix: "Add one H1 with the page's main topic." });
  else if (h1s.length > 1) add({ id: "h1-multiple", severity: "low", area: "Content", title: `${h1s.length} H1 headings`, why: "Several H1s blur what the page is mainly about.", fix: "Keep one H1 and make the others H2.", targets: h1s.map((h) => ({ kind: "heading", index: h.index, level: h.level, text: h.text })), examples: h1s.map((h) => h.text) });
  const skips = [];
  let prev = 0;
  for (const h of visibleHeadings) { if (prev && h.level > prev + 1) skips.push(h); prev = h.level; }
  if (skips.length) add({ id: "heading-skips", severity: "low", area: "Content", title: `${plural(skips.length, "heading")} ${verb(skips.length, "skips", "skip")} a level`, why: "Skipped levels make the outline harder to follow for screen readers.", fix: "Use the next level down (H2 after H1, H3 after H2).", targets: skips.map((h) => ({ kind: "heading", index: h.index, level: h.level, text: h.text })), examples: skips.map((h) => `H${h.level} ${h.text}`) });
  const hiddenHeadings = (d.headings || []).filter((h) => h.hidden);
  if (hiddenHeadings.some((h) => h.level === 1)) add({ id: "h1-hidden", severity: "medium", area: "Content", title: "An H1 is hidden on the page", why: "Visitors don't see it at this screen size. If it holds the main topic, the visible page has no main heading.", fix: "Check that the visible page shows its main heading. Show the hidden H1, or remove it." });

  if (!d.viewport) add({ id: "viewport", severity: "high", area: "Technical", title: "No viewport meta tag", why: "Without it the page isn't mobile-friendly, and Google indexes the mobile version.", fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.' });
  // A lang of only spaces is no language, as Accessibility basics reads it (a result saved before content.js trimmed it too).
  if (!String(d.lang ?? "").trim()) add({ id: "lang", severity: "medium", area: "Content", title: "No language on <html>", why: "Screen readers use it to pronounce the page, and translation tools to detect it. Google detects the language itself.", fix: 'Add lang to <html>, for example <html lang="en-GB">.' });
  const words = d.mainContentWordCount ?? d.wordCount ?? 0;
  // A language chooser is short on purpose.
  if (words < 150 && !isLanguageChooser(d.hreflang, d.canonical || d.url)) add({ id: "thin", severity: "low", area: "Content", title: words ? `Only ${plural(words, "word")} of main content` : "No text in the main content", why: "Google says length alone doesn't matter, but a page this short may not answer what visitors come for.", fix: "Check that the page answers what visitors come for, and add what they need to decide or act." });

  // ----- Images -----
  const imgs = (d.images || []).filter(isContentImage);
  const group = (id, severity, list, title, why, fix, example = (i) => inlineImageLabel(i.src)) => {
    if (list.length) add({ id, severity, area: "Images", title: title(list.length), why, fix, targets: list.map(imgTarget), examples: list.map(example) });
  };
  group("img-broken", "high", imgs.filter((i) => i.brokenLoad), (n) => `${plural(n, "image")} ${verb(n, "doesn't", "don't")} load`, "Broken images look careless and can't be found in image search.", "Fix the file path or remove the image.");
  // An image that is all a nameless link or button holds names it: alt="" would leave it nameless (seam review 2, findings-6).
  // Several such images share the name: one alt that names it is enough (step 27c review).
  const noAlt = imgs.filter((i) => i.altMissing ?? !i.alt);
  const names = nameImages(d);
  const nameOf = (i) => names.get(i.domIndex);
  const marked = noAlt.map(nameOf).filter(Boolean);
  group("img-alt", "medium", noAlt, (n) => `${plural(n, "image")} without an alt attribute`, "Screen readers and image search rely on alt text.",
    `Describe each image in a short alt text; use alt="" for pure decoration.${marked.length ? ' An image in a link or button with no text needs an alt that says where the link goes or what the button does, never alt="".' : ""}${marked.some((m) => m.several) ? ' When a link or button holds several images, one such alt is enough and the others can be alt="".' : ""}`,
    (i) => {
      const m = nameOf(i);
      const label = inlineImageLabel(i.src);
      if (!m) return label;
      const one = m.several ? "one of several images in" : "in";
      return m.kind === "button" ? `${label} (${one} a button with no text)` : `${label} (${one} a link${m.href ? ` to ${cut(displayUrl(m.href), 200)}` : ""} with no text)`;
    });
  group("img-lazy-top", "medium", imgs.filter((i) => i.lazyAboveFold), (n) => `${plural(n, "image")} lazy-loaded above the fold`, "The first visible image loads late, which slows Largest Contentful Paint.", "Remove loading=\"lazy\" from images in the first screen.");
  // Low: Google sets no file-size target; the limit is the team's own (Settings).
  group("img-heavy", "low", imgs.filter((i) => i.bytes > rules.maxKB * 1024), (n) => `${plural(n, "image")} over ${rules.maxKB} KB`, "Heavy images slow the page, especially on mobile.", "Compress them and serve WebP or AVIF in the size they are shown.");
  group("img-blurry", "low", imgs.filter((i) => i.upscaled), (n) => `${plural(n, "image")} shown larger than the file`, "They look blurry.", "Use a larger file, or a srcset with larger versions.");
  group("img-dims", "low", imgs.filter((i) => i.missingDims), (n) => `${plural(n, "image")} without width and height`, "The browser can't reserve space, so the layout jumps (CLS).", "Add width and height attributes with the image's real proportions.");
  group("img-rule", "low", imgs.filter((i) => imageSizeIssues(i, rules).some(([t]) => /^not /.test(t))), (n) => `${plural(n, "image")} ${verb(n, "doesn't", "don't")} match your size rule`, `Your rule in Settings: ${rules.mode === "exact" ? `exactly ${rules.width}×${rules.height}` : `the shape of ${rules.width}×${rules.height}`}.`, "Export them in the expected size or shape.");
  // Discover (articles only): a wide enough main image, and permission to show it large.
  const lead = discoverCheck(imgs, d, xrt);
  if (lead && !lead.wideEnough) add({ id: "img-lead", severity: "low", area: "Images", title: `Main image is only ${lead.width} px wide`, why: `Google recommends at least ${LEAD_IMAGE_MIN_WIDTH} px for large previews in Discover.`, fix: `Use a main image of at least ${LEAD_IMAGE_MIN_WIDTH} px wide${lead.largePreview ? "" : ", and allow large previews with max-image-preview:large in the robots meta tag"}.`, targets: [imgTarget(lead.img)] });
  else if (lead && !lead.largePreview) add({ id: "img-lead", severity: "low", area: "Images", title: "Large image previews aren't turned on", why: `Discover shows a large image only with max-image-preview:large (or AMP). ${lead.preview ? `This page sets max-image-preview:${lead.preview}.` : "This page doesn't set it."}`, fix: 'If you want large previews in Discover, add <meta name="robots" content="max-image-preview:large">.', targets: [imgTarget(lead.img)] });

  // ----- Links -----
  const links = d.links?.details || [];
  const empty = links.filter((l) => l.broken);
  if (empty.length) add({ id: "link-empty", severity: "low", area: "Links", title: `${plural(empty.length, "link")} with an empty href`, why: "They go nowhere for visitors and crawlers.", fix: "Give them a real URL, or make them buttons.", targets: empty.map(linkTarget) });
  const broken = links.filter((l) => l.checkedStatus?.kind === "broken");
  if (broken.length) add({ id: "link-broken", severity: "high", area: "Links", title: `${plural(broken.length, "broken link")}`, why: "Broken links frustrate visitors and lead search engines to dead ends.", fix: "Fix or remove them.", targets: broken.map(linkTarget), examples: broken.map((l) => `${l.href} (${l.checkedStatus.status || "no answer"})`) });
  const redirects = links.filter((l) => l.checkedStatus?.kind === "redirect");
  if (redirects.length) add({ id: "link-redirect", severity: "low", area: "Links", title: `${plural(redirects.length, "link")} that ${verb(redirects.length, "redirects", "redirect")}`, why: "Each redirect adds a step for visitors and crawlers.", fix: "Link straight to the final URL.", targets: redirects.map(linkTarget), examples: redirects.map((l) => l.href) });

  // ----- Structured data -----
  const invalid = (d.schema || []).filter((s) => s.type === "Invalid JSON");
  if (invalid.length) add({ id: "schema-invalid", severity: "high", area: "Structured data", title: `${plural(invalid.length, "JSON-LD block")} can't be read`, why: "Search engines skip structured data with a syntax error.", fix: "Fix the JSON (often a trailing comma or an HTML comment around it)." });
  const validated = validateSchema((d.schema || []).filter((s) => s.type !== "Invalid JSON"));
  // A starter's placeholder left in is an error of its own (schema-placeholder, below), not a missing property.
  const required = validated.flatMap((s) => s.issues.filter((i) => i.level === "error" && i.kind !== "placeholder").map((i) => i.msg));
  if (required.length) add({ id: "schema-required", severity: "medium", area: "Structured data", title: `${plural(required.length, "required property", "required properties")} missing in structured data`, why: "Without them the markup isn't eligible for rich results.", fix: "Add the missing properties; check with the Rich Results Test.", examples: required });
  const dupes = detectFaqDuplicates(d.schema || []);
  if (dupes.length) add({ id: "schema-faq-dupes", severity: "low", area: "Structured data", title: `${plural(dupes.length, "FAQ question")} repeated`, why: "Usually a template or plugin mistake.", fix: "Keep each question once.", examples: dupes.map((q) => q.question) });
  const suggestions = suggestMissingSchemas(d).filter((s) => s.priority === "high");
  if (suggestions.length) add({ id: "schema-suggest", severity: "low", area: "Structured data", title: `Structured data worth adding: ${suggestions.map((s) => s.type).join(", ")}`, why: suggestions[0].reason, fix: "Add it as JSON-LD (Needle's Structured data card has a starter to copy) and test it with the Rich Results Test." });
  // Anchor: X14 date consistency (step 21), dates-conflict.
  add(...dateFindings(d, at));
  // Anchor: X16 JSON-LD starter (step 24), schema-placeholder.
  const placeholders = validated.flatMap((s) => s.issues.filter((i) => i.kind === "placeholder").map((i) => i.msg));
  if (placeholders.length) add({ id: "schema-placeholder", severity: "medium", area: "Structured data", title: `${plural(placeholders.length, "starter placeholder")} left in structured data`,
    why: "Search engines read a placeholder as the real value, so the markup no longer describes the page.",
    fix: "Replace each REPLACE: value with the value shown on the page, or remove that property.", examples: placeholders });

  // ----- International -----
  if (d.hreflangOutsideHead) add({ id: "hreflang-body", severity: "high", area: "International", title: `${plural(d.hreflangOutsideHead, "hreflang link")} outside <head>`, count: d.hreflangOutsideHead, why: "Google only reads hreflang in <head>.", fix: "Move them into <head>." });
  if ((d.hreflang || []).length) {
    // Notes (no x-default, a link listed twice) are recommendations, not problems.
    const issues = validateHreflang(d.hreflang, withoutTracking(d.url)).filter((i) => i.level !== "info");
    if (issues.length) add({ id: "hreflang", severity: issues.some((i) => i.level === "error") ? "high" : "medium", area: "International", title: `${plural(issues.length, "hreflang problem")}`, why: "Google ignores hreflang tags it can't trust.", fix: issues[0].hint || "Fix the language codes and URLs.", examples: issues.map((i) => i.msg) });
  }
  // After "Check the alternates" ({rows, total}): return links and the state of each alternate.
  const checked = hreflangCluster?.rows || [];
  const badAlternates = checked.filter((r) => r.problems?.length);
  const partly = hreflangCluster?.total > checked.length ? ` Only the first ${checked.length} of ${hreflangCluster.total} alternates were checked.` : "";
  if (badAlternates.length) add({ id: "hreflang-alternates", severity: "medium", area: "International", title: `${plural(badAlternates.length, "hreflang alternate")} with problems`, why: `Google ignores hreflang pairs that don't link back to each other, and alternates that fail, redirect or can't be indexed.${partly}`, fix: "Each alternate should answer 200, be canonical to itself, be indexable and list this page in its own hreflang.", examples: badAlternates.map((r) => `${r.lang} ${r.href}: ${r.problems.join(", ")}`) });

  // ----- Technical -----
  // Google's page experience page asks "Are your pages served in a secure fashion?" and says aspects other than
  // Core Web Vitals "don't directly help your website rank higher in search results" (docs/findings/no-https.md).
  if (tech?.finalUrl && !/^https:/.test(tech.finalUrl)) add({ id: "no-https", severity: "high", area: "Technical", title: "The page isn't served over HTTPS", why: "Browsers mark it as not secure, and Google's page experience guidance asks whether pages are served securely.", fix: "Serve the site over HTTPS and redirect http to https." });
  if (d.mixedContent?.length) add({ id: "mixed-content", severity: "high", area: "Technical", title: `${plural(d.mixedContent.length, "file")} loaded over http on an https page`, why: "Browsers block or warn about mixed content.", fix: "Load them over https.", examples: d.mixedContent.map((m) => m.url) });
  // A sitemap on another site, or a compressed one, can't be read from here: no sign of a problem. A local
  // Sitemap line that local-refs names is that finding's alone (refs.foldsSitemap): one cause, one finding.
  if (tech?.sitemap && !tech.sitemap.ok && !tech.sitemap.unchecked && tech.status && !refs.foldsSitemap) add({ id: "sitemap", severity: "low", area: "Technical", title: "No valid sitemap found", why: "A sitemap helps search engines find every page.", fix: sitemapFix(tech.sitemap.reason), ...(tech.sitemap.line || tech.sitemap.url ? { examples: [`${tech.sitemap.line || lineAsWritten(tech.sitemap.url)}: ${tech.sitemap.reason}`] } : {}) });
  if (rendered && sameDocument && raw.wordCount < rendered.wordCount * 0.7) add(jsContent(raw, d));
  // X11 favicon and site name (step 11): the home page's, once it is known; a noindex home page has none.
  add(...homeFindings(input));
  // X19 how a missing page answers (step 12): soft-404, soft-404-redirect and missing-page-error, once the check ran.
  add(...missingPageFindings(input));

  // ----- AI search -----
  const limits = snippetDirectives(d.robots, xrt).filter(limitsSnippets);
  if (limits.length) add({ id: "nosnippet", severity: "medium", area: "AI search", title: "Snippets are limited", why: `"${limits.join(", ")}" also limits what AI Overviews may quote.`, fix: "Remove the limit if you want this page quoted." });
  // Bing's Copilot rules change on set days (Bing, 30 October 2026; see copilotUse).
  const copilot = copilotUse(d.robots, xrt, tech?.robotsTxt || null, at);
  if (copilot.grounding === "disallow") add({ id: "copilot-grounding", severity: "low", area: "AI search", title: copilot.pending ? "Will be kept out of Microsoft Copilot answers from 1 February 2027, once Bing recrawls it" : "Kept out of Microsoft Copilot answers", why: "Bingbot ai-grounding:disallow asks Bing not to use the page to inform generated answers.", fix: "Remove it if you want this page in Copilot answers." });
  if (copilot.retired || copilot.ignored) {
    add({ id: "copilot-legacy", severity: "low", area: "AI search",
      title: copilot.legacy === "nocache" ? "nocache no longer limits what Copilot shows of this page" : "noarchive no longer keeps this page out of Copilot",
      why: copilot.retired ? "Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead."
        : `Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. ${copilot.newOnPage ? "This page has one." : "This site's robots.txt has an ai-training group (__usage_ai-training)."}`,
      fix: copilot.grounding === "disallow" ? "Remove the old rule: Bingbot ai-grounding:disallow on this page already asks Bing to keep it out of Copilot answers."
        : 'Remove the old rule, or add <meta name="Bingbot" content="ai-grounding:disallow"> if you want to keep the page out of Copilot.' });
  } else if (copilot.legacy) {
    // Until 1 March 2027. From 1 February, a new rule elsewhere on the site would cancel it (copilot.caveat).
    const dated = ` Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot.${copilot.caveat ? ` ${copilot.caveat}` : !copilot.newRulesInForce && (copilot.newOnPage || copilot.trainingGroup) ? " From 1 February 2027 Bing ignores it on this site, which already uses the new rules." : ""}`;
    if (copilot.legacy === "noarchive") add({ id: "copilot-noarchive", severity: "low", area: "AI search", title: copilot.uncertain ? "May be kept out of Microsoft Copilot answers" : "Kept out of Microsoft Copilot answers", why: `Bing doesn't use or link a noarchive page in its Copilot answers. Google no longer uses noarchive, so it is often left over.${dated}`, fix: "Remove noarchive if you want this page in Copilot answers." });
    else add({ id: "copilot-nocache", severity: "low", area: "AI search", title: copilot.uncertain ? "Copilot may show only this page's link, title and snippet" : "Copilot shows only this page's link, title and snippet", why: `With nocache, Bing's Copilot answers may cite the page but show only its URL, title and snippet. Google ignores nocache.${dated}`, fix: "Remove nocache if you want Copilot to quote more of the page." });
  }
  // allowed === false: a bot robots.txt was too complex to check for (allowed null) isn't blocked.
  const blockedSearch = (geo?.aiAccess?.bots || []).filter((b) => b.allowed === false && keepsOutOfAnswers(b));
  if (blockedSearch.length) add({ id: "ai-blocked", severity: "high", area: "AI search", title: `robots.txt blocks ${plural(blockedSearch.length, "AI answer bot")}`, count: blockedSearch.length, why: `robots.txt stops ${blockedSearch.map((b) => b.ua).join(", ")} from reading this page, so those AI answers will probably leave it out.`, fix: "Allow these bots in robots.txt if you want to appear in AI answers." });
  if ((geo?.aiAccess?.bots || []).some((b) => b.ua === "Google-Extended" && b.allowed === false)) add({ id: "ai-google-extended", severity: "low", area: "AI search", title: "Google-Extended is blocked", why: "Google won't use this site to train the future foundation models behind its generative AI products, or to ground those products outside Search, such as Gemini apps. Google Search, including AI Mode and AI Overviews, is not affected.", fix: "Allow Google-Extended in robots.txt if you want your pages eligible to appear in Gemini apps' answers; leave it blocked if you don't." });
  if (geo?.aiAccess?.cloudflareManaged) add({ id: "ai-cloudflare", severity: "low", area: "AI search", title: "Cloudflare may also block AI bots", why: "This robots.txt is managed by Cloudflare. Its AI Crawl Control can turn AI bots away at the network level (HTTP 403 or 402), even ones robots.txt allows; Needle can't see that from your browser.", fix: "Check AI Crawl Control in the Cloudflare dashboard and allow the AI answer bots you want." });
  const eeatMissing = (geo?.eeat || []).filter((s) => !s.ok && !s.info);
  if (eeatMissing.length >= 3) add({ id: "eeat", severity: "low", area: "AI search", title: `${plural(eeatMissing.length, "trust signal")} missing or weak`, why: "Who wrote and who runs the page, its dates and sources, a way to reach the site and its privacy policy help readers and AI tools judge it.", fix: eeatMissing[0].plainHint || eeatMissing[0].hint || "Add the author, dates and sources.", examples: eeatMissing.map((s) => s.label) });

  // ----- Social -----
  if (!d.og?.image) add({ id: "og-image", severity: "low", area: "Social", title: "No og:image", why: "Shared links show without a picture.", fix: "Add an og:image of at least 1200×630 px." });

  // ----- Accessibility -----
  // Last, so these come after every SEO and GEO finding of the same severity.
  // Anchor: N2 accessibility basics (step 20), the a11y-* IDs and img-alt-quality.
  add(...a11yFindings(d));

  // Every finding passes the ID guard once, here: an unregistered ID throws in the tests.
  const found = out.reduce((list, f) => addFinding(list, f), []);
  // Who usually fixes each one and how big it is (X2). Shown beside it; the order stays severity only.
  found.forEach((f) => Object.assign(f, fixInfo(f)));

  // While the page asks not to be indexed, what only matters in search results waits: fixing it
  // changes nothing until noindex goes. Accessibility, links, images and security stay.
  const NOINDEX_IDS = ["noindex-meta", "noindex-header", "noindex-js"];
  if (found.some((f) => NOINDEX_IDS.includes(f.id))) {
    const kept = found.filter((f) => !SEARCH_ONLY.has(f.id));
    // The popup says how many were left out, so the shorter list never looks complete.
    kept.leftOut = found.filter((f) => SEARCH_ONLY.has(f.id));
    // Explained once, on the first noindex finding (a page can carry both the meta tag and the header).
    const first = kept.find((f) => NOINDEX_IDS.includes(f.id));
    first.why += NOINDEX_NOTE;
    return kept.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }
  return found.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}
