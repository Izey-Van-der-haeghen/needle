import { isContentImage } from "./image-rules.js";
import { displayUrl } from "./popup-helpers.js";
import { validateSchema } from "./schema-validator.js";
import { isLanguageChooser, validateHreflang } from "./hreflang.js";
import { snippetLength, charCount } from "./snippet.js";
import { withoutTracking } from "./urls.js";
import { robotsRules, forGoogle } from "./robots-meta.js";
import { namesAgent } from "./robots.js";
import { localDate } from "./popup-helpers.js";
import { serverSentThePage, pageRefresh } from "./technical.js";

/**
 * @typedef {Object} HealthCheck
 * @property {string} label
 * @property {number} weight
 * @property {number} score - 0..1
 *   - critical: can prevent the page from ranking at all (indexability, canonical, H1)
 *   - important: structural quality that influences rankings (content, schema, images)
 *   - nice:      best-practice / CTR signals, low direct ranking impact (meta lengths, OG)
 */

/**
 * @typedef {Object} HealthScore
 * @property {number} score - 0..100
 * @property {"A"|"B"|"C"|"D"|"F"} grade
 * @property {"good"|"warn"|"bad"} level
 * @property {HealthCheck[]} checks
 */

/**
 * Compute an on-page hygiene score 0-100 from on-page + technical data.
 *
 * IMPORTANT: this is an on-page hygiene heuristic, not a ranking predictor.
 * Real ranking depends on backlinks, content quality, search intent and authority,
 * none of which this function measures.
 *
 * Weights are deliberately conservative:
 *   critical  → must-fix issues that can prevent indexing or canonical ranking
 *   important → structural quality that correlates with ranking but doesn't gate it
 *   nice      → best-practice items that mostly affect CTR or are folklore
 *
 * @param {Object} op - on-page data from content script
 * @param {Object|null} tech - technical data (status, headers, robots)
 * @param {{titlePx?: number, descPx?: number}} [px] - snippet widths; when known they decide, as in Fix this first
 * @returns {HealthScore|null}
 */
export function computeHealthScore(op, tech, { titlePx = 0, descPx = 0 } = {}) {
  if (!op) return null;
  const checks = [];

  // ----- CRITICAL: gate ranking entirely if broken -----
  const verdict = computeIndexability(op, tech);
  checks.push({
    label: "Indexability",
    weight: 25,
    score: verdict.level === "good" ? 1 : verdict.level === "warn" ? 0.5 : 0
  });

  // A canonical in the HTTP Link header counts, as it does for the verdict and "Fix this first".
  checks.push({
    label: "Canonical",
    weight: 5,
    score: op.canonical || canonicalFromLinkHeader(tech?.headers?.link || "") ? 1 : 0
  });

  // The basics Fix this first rates high: a phone layout, https and no http: files on it.
  const finalUrl = tech?.finalUrl || op.url || "";
  let basics = 1;
  if (!op.viewport) basics -= 0.5;
  if (/^http:/i.test(finalUrl)) basics -= 0.5;
  if (op.mixedContent?.length) basics -= 0.3;
  checks.push({ label: "Technical basics", weight: 8, score: Math.max(0, basics) });

  // ----- IMPORTANT: structural quality, correlates with rankings -----
  // Hidden headings don't count, as in "Fix this first". No Google rule asks for exactly one H1;
  // one main heading is clearest for readers and screen readers.
  const visibleHeadings = op.headings.filter(h => !h.hidden);
  const h1Count = visibleHeadings.filter(h => h.level === 1).length;
  checks.push({
    label: "H1 structure",
    weight: 8,
    // Only a hidden H1: there is one in the HTML, but not on screen.
    score: h1Count === 1 ? 1 : h1Count > 1 ? 0.7 : op.headings.some(h => h.hidden && h.level === 1) ? 0.5 : 0
  });

  let prevLevel = 0; let skipped = 0;
  visibleHeadings.forEach(h => { if (prevLevel > 0 && h.level > prevLevel + 1) skipped++; prevLevel = h.level; });
  checks.push({
    label: "Heading hierarchy",
    weight: 6,
    score: skipped === 0 ? 1 : skipped <= 2 ? 0.5 : 0
  });

  const mainWords = op.mainContentWordCount || op.wordCount || 0;
  checks.push({
    label: "Content depth",
    weight: 10,
    // Google: length alone doesn't matter. So this only asks for more than a thin page (the same
    // 150 words as Fix this first). A language chooser is short on purpose.
    score: isLanguageChooser(op.hreflang, op.canonical || op.url) || mainWords >= 150 ? 1 : mainWords >= 50 ? 0.5 : 0
  });

  // Content images only, the same set the Images card and "Fix this first" use.
  // Missing alt attribute counts; an empty alt is fine (decoration).
  const contentImgs = (op.images || []).filter(isContentImage);
  const missingAltCount = contentImgs.filter(i => i.altMissing ?? !i.alt).length;
  const oversizedCount = contentImgs.filter(i => i.oversized).length;
  const lazyAboveFoldCount = contentImgs.filter(i => i.lazyAboveFold).length;
  const brokenCount = contentImgs.filter(i => i.brokenLoad).length;
  const totalImgs = contentImgs.length;
  let imgScore = 1;
  if (totalImgs > 0) imgScore -= Math.min(0.5, missingAltCount / totalImgs);
  if (brokenCount > 0) imgScore -= Math.min(0.5, brokenCount * 0.25);
  if (oversizedCount > 0) imgScore -= Math.min(0.3, oversizedCount * 0.1);
  if (lazyAboveFoldCount > 0) imgScore -= 0.2;
  checks.push({ label: "Images", weight: 10, score: Math.max(0, imgScore) });

  const validated = validateSchema(op.schema || []);
  const totalSchemas = validated.length;
  const goodSchemas = validated.filter(s => !s.issues.some(i => i.level === "error")).length;
  // Microdata and RDFa are structured data too (Google reads all three formats). Needle lists their
  // types but doesn't check their properties, so a page with only those counts as having markup.
  const schemaScore = totalSchemas ? goodSchemas / totalSchemas : op.microdataTypes?.length ? 1 : 0;
  checks.push({
    label: "Schema markup",
    weight: 10,
    score: schemaScore
  });

  // ----- NICE-TO-HAVE: best practice / CTR signals, low direct ranking impact -----
  const titleLen = charCount(op.title);
  checks.push({
    label: "Title length",
    weight: 8,
    // Google cuts at about 600 px; characters only stand in when the width isn't known.
    score: { ok: 1, missing: 0 }[snippetLength("title", titleLen, titlePx)] ?? 0.5
  });

  const descLen = charCount(op.description);
  checks.push({
    label: "Description length",
    weight: 8,
    score: { ok: 1, missing: 0 }[snippetLength("description", descLen, descPx)] ?? 0.5
  });

  checks.push({
    label: "OG / social tags",
    weight: 5,
    score: (op.og?.title && op.og?.image) ? 1 : (op.og?.title || op.og?.image) ? 0.5 : 0
  });

  // A site in one language needs no hreflang; when there is some, it must be right.
  const hreflangIssues = op.hreflang?.length ? validateHreflang(op.hreflang, withoutTracking(op.url || "")) : [];
  checks.push({
    label: "Hreflang",
    weight: 5,
    score: hreflangIssues.some(i => i.level === "error") ? 0 : hreflangIssues.some(i => i.level === "warn") ? 0.7 : 1
  });

  const totalWeight = checks.reduce((s, c) => s + c.weight, 0);
  const weighted = checks.reduce((s, c) => s + c.weight * c.score, 0);
  const score = Math.round((weighted / totalWeight) * 100);

  return {
    score,
    grade: score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "F",
    level: score >= 85 ? "good" : score >= 55 ? "warn" : "bad",
    checks
  };
}

/**
 * @typedef {Object} IndexabilityIssue
 * @property {string} msg
 * @property {string|null} hint
 */

/**
 * @typedef {Object} IndexabilityVerdict
 * @property {"good"|"warn"|"bad"} level
 * @property {string} verdict - human-readable verdict
 * @property {IndexabilityIssue[]} issues
 */

/**
 * A refresh's address as a sentence shows it, in the verdict and in Fix this first: readable (displayUrl),
 * and cut at 200 characters (code points) with "…". It is page text, and the verdict's line doesn't
 * wrap long words.
 * @param {string} url
 * @returns {string}
 */
export function refreshTarget(url) {
  const s = displayUrl(url);
  const c = [...s.slice(0, 400)];
  return c.length > 200 || s.length > 400 ? `${c.slice(0, 199).join("")}…` : s;
}

// Google on 429 and 5xx (How HTTP status codes affect Google's crawlers, checked 15 December 2026): "5xx and 429
// server errors prompt Google's crawlers to temporarily slow down with crawling. For Google Search, already
// indexed URLs are preserved in the index, but eventually dropped." On 429: "it's considered a server error".
export const GOOGLE_ON_5XX = "Google crawls more slowly and keeps pages it has already indexed, but drops them if the error lasts.";
export const SERVER_ERROR_429 = "Google treats 429 as a server error: it crawls more slowly and keeps pages it has already indexed, but drops them if the error lasts.";
export const SERVERS_503 = "Servers answer 503 when they are down for a while, and some bot checks answer it too.";

/**
 * Did the server turn Needle's own check away instead of answering for the page? The server check sends no
 * cookies (lib/page-fetch.js), so a bot check sent instead of the page (raw.vendorWall, lib/technical.js: a
 * wall that names its vendor, not a site's own "Access denied" page, which crawlers get too), a
 * 429 ("slow down") or a 503 (down for a while, and what some bot checks answer) may be for Needle only while
 * the tab shows the page. The verdict, Fix this first and the AI card then say so instead of "Not indexable".
 * A plain 404, 410 or 500 is no such case: it stays an error.
 * @param {Object|null} tech - analyzeTechnical's result
 * @returns {{kind: "bot-check"|"slow-down"|"unavailable", status: number, said: string, note: string}|null} said:
 *   what happened, in the words the three of them use; note: the same, short, beside the HTTP status in the
 *   Technical tab and the report
 */
export function checkTurnedAway(tech) {
  const status = tech?.status || 0;
  if (status < 400) return null;
  if (tech.raw?.vendorWall) return { kind: "bot-check", status, said: `The server sent Needle a bot check (HTTP ${status})`, note: "bot check, not the page" };
  if (status === 429) return { kind: "slow-down", status, said: `The server asked Needle to slow down (HTTP ${status})`, note: "asked Needle to slow down" };
  if (status === 503) return { kind: "unavailable", status, said: `The server answered Needle's check with HTTP ${status} (unavailable for now)`, note: "unavailable for now" };
  return null;
}

/**
 * The X-Robots-Tag of the server's answer for the page: "" when the check was turned away (checkTurnedAway),
 * as that answer's headers are the bot check's or the error's, not the page's. Whatever judges the page's rules
 * reads it: the verdict, Fix this first, the AI card, the Technical tab's snippet controls and Copilot row, the
 * report's Copilot row and the home page check. The Server answer rows show the header as it came, with
 * notVerifiedNote.
 * @param {Object|null} tech - analyzeTechnical's result
 * @returns {string}
 */
export function pageRobotsHeader(tech) {
  return checkTurnedAway(tech) ? "" : tech?.headers?.["x-robots-tag"] || "";
}

/**
 * Beside a turned-away answer's redirect, the Final URL it ended on and its X-Robots-Tag, in the Technical tab and
 * the report: they came with that answer, so they aren't verified as the page's. In the HTTP status note's words.
 * @param {NonNullable<ReturnType<typeof checkTurnedAway>>} away
 * @returns {string}
 */
export const notVerifiedNote = (away) => `not verified: ${away.note}`;

/**
 * Combine on-page + technical signals into a single indexability verdict.
 * @param {Object} op - on-page data
 * @param {Object|null} tech - technical data
 * @returns {IndexabilityVerdict}
 */
export function computeIndexability(op, tech) {
  const issues = [];
  let level = "good";
  let verdict = "Indexable";
  const bad = (v) => { level = "bad"; verdict = v; };
  const warn = (v) => { if (level !== "bad") { level = "warn"; if (v || verdict === "Checking the server…") verdict = v || "Check the details"; } };

  // The server check is still running: say so, and judge what the page itself says.
  if (tech?.pending) {
    // No reason line: the final verdict usually has none, so the list below doesn't move.
    level = "pending";
    verdict = "Checking the server…";
  } else if (!tech?.status) {
    // No HTTP status: the server check failed or never ran. Unknown is not "fine".
    warn("Not verified");
    issues.push({
      msg: "Server check failed, so the HTTP status, redirects and X-Robots-Tag are not verified",
      hint: "Check the internet connection and refresh. If it keeps failing while other sites load, the server may block requests without cookies, and Googlebot may be blocked too."
    });
  } else {
    const away = checkTurnedAway(tech);
    if (away) {
      // Needle's own check was turned away: what crawlers get isn't known, so not "Not indexable".
      warn("Not verified");
      issues.push(away.kind === "bot-check"
        ? { msg: `${away.said} instead of the page`, hint: "Needle's check sends no cookies and isn't a page visit, so the server may treat it differently from your tab. This doesn't show what crawlers get: they may be let through or shown the check too. URL Inspection in Google Search Console shows what Googlebot gets." }
        : away.kind === "slow-down"
          ? { msg: away.said, hint: `So the status, redirects and headers aren't verified. Check again in a minute. ${SERVER_ERROR_429}` }
          : { msg: away.said, hint: `${SERVERS_503} Check again in a few minutes. ${GOOGLE_ON_5XX}` });
    } else if (tech.status >= 400) {
      bad("Not indexable");
      issues.push({ msg: `HTTP ${tech.status} response`, hint: "Indexable pages must answer 200. Fix the server error or the broken URL." });
    }
    // A turned-away answer's redirect is part of it, not the page's: the reason above says it isn't verified.
    if (tech.redirected && !away) {
      warn("Redirected");
      issues.push({ msg: `This URL redirects to ${displayUrl(tech.finalUrl)}`, hint: "Google indexes the final URL. Link to it directly and make sure it carries the canonical, content and internal links." });
    }
    // An instant refresh to another address is a redirect for Google (a permanent one), from the Refresh
    // header or the meta tag, whichever Chrome runs (X5, the spec's test 34). A later one, or a reload, leaves
    // the verdict alone.
    const moved = pageRefresh(tech);
    if (moved?.delay === 0 && !moved.self) {
      warn("Redirected");
      issues.push({ msg: `This page redirects at once to ${refreshTarget(moved.url)} (${moved.from === "header" ? "Refresh header" : "meta refresh"})`,
        hint: "Google treats an instant refresh as a permanent redirect and shows the target in search results. If the page has moved, use a server-side 301 redirect." });
    }
    const xrt = pageRobotsHeader(tech);
    if (robotsBlocksIndexing(xrt)) {
      bad("Not indexable");
      issues.push(robotsBlocksIndexing(xrt, -Infinity)
        ? { msg: `X-Robots-Tag header: ${xrt}`, hint: "Remove noindex (or none) from the X-Robots-Tag header at the server or CDN." }
        : { msg: `X-Robots-Tag header: the unavailable_after date (${unavailableAfter(xrt)?.when}) has passed`, hint: "Remove unavailable_after from the X-Robots-Tag header, or set a later date." });
    }
    const pa = tech.robotsTxt?.pathAllowed;
    if (pa?.unchecked) issues.push({ msg: "robots.txt is too complex to check fully for Googlebot", hint: "URL Inspection in Google Search Console shows whether robots.txt blocks this page." });
    if (pa && pa.allowed === false) {
      if (level !== "bad") bad("Blocked from crawling");
      issues.push({
        msg: `Blocked by robots.txt (${pa.rule})`,
        hint: "Google can't crawl this URL but can still index it without a description. To get it indexed, allow it in /robots.txt. To keep it out of Google, allow crawling and use noindex."
      });
    } else if (pa === null && tech.robotsTxt?.status) {
      // 5xx or 429: Google itself stops crawling.
      warn();
      issues.push({
        msg: `robots.txt could not be read (HTTP ${tech.robotsTxt.status})`,
        hint: "On a server error or 429, Google stops crawling the site for up to 12 hours, then uses its last saved copy of robots.txt for up to 30 days."
      });
    } else if (pa === null && tech.robotsTxt) {
      // The request itself failed, which says more about this check than about Google: a note,
      // as in Fix this first ("robots-unchecked", low), not a warning.
      issues.push({
        msg: `Needle could not read robots.txt (${tech.robotsTxt.error || "the request failed"})`,
        hint: "A common cause is a /robots.txt that redirects to another domain, which Google follows but this check can't. Open /robots.txt in a tab: it should answer 200 (or 404 if you have none)."
      });
    }
  }

  if (op) {
    if (robotsBlocksIndexing(op.robots || "")) {
      bad("Not indexable");
      // (robotsBlocksIndexing at the start of time sees noindex and none only, not a date.)
      issues.push(robotsBlocksIndexing(op.robots, -Infinity)
        ? { msg: `Meta robots: ${op.robots}`, hint: 'Remove noindex and none from every <meta name="robots"> and <meta name="googlebot"> tag on the page.' }
        : { msg: `Meta robots: the unavailable_after date (${unavailableAfter(op.robots)?.when}) has passed`, hint: "Remove unavailable_after from the robots meta tag, or set a later date." });
    }
    // Server HTML with noindex that JavaScript removes: Google may stop before running the script.
    // Only when the server sent this page (a redirect, an error page or a refresh at 0 s is another document).
    const raw = tech?.raw;
    if (serverSentThePage(tech) && typeof raw.robots === "string"
        && robotsBlocksIndexing(raw.robots) && !robotsBlocksIndexing(op.robots || "")) {
      bad("Not indexable");
      issues.push({ msg: `Server HTML says noindex ("${raw.robots}"); JavaScript removes it`, hint: "When Google sees noindex it may not run JavaScript, so the page can stay out. Remove noindex from the HTML the server sends." });
    }
    let canonical = op.canonical;
    if (!canonical) canonical = canonicalFromLinkHeader(tech?.headers?.link || "");
    if (canonical) {
      try {
        // Google ignores #fragments, and a campaign link (?utm_…) is the same page.
        const can = new URL(canonical, op.url);
        if (withoutTracking(can.href) !== withoutTracking(op.url)) {
          can.hash = "";
          warn(level === "good" || verdict === "Indexable" ? "Canonical points elsewhere" : undefined);
          issues.push({ msg: `Canonical points elsewhere: ${displayUrl(can.href)}`, hint: "If this URL should be indexed, make the canonical point to itself." });
        }
      } catch {}
    } else {
      // Google: a canonical isn't required, and without one it picks the best version itself.
      // So it is noted here, and doesn't make the verdict amber.
      issues.push({ msg: "No canonical declared", hint: `Add ${selfCanonicalTag(op.url || "...")} in <head>.` });
    }
    if (op.canonicalDistinct > 1) {
      warn();
      issues.push({ msg: `${op.canonicalDistinct} different canonical URLs on the page`, hint: "Google may ignore all of them. Keep exactly one canonical link." });
    }
    if (op.canonicalOutsideHead) {
      warn();
      issues.push({ msg: "Canonical link outside <head>", hint: "Google only reads rel=canonical in <head>. Move it there." });
    }
  }

  if (!issues.length) issues.push({ msg: "All checks passed", hint: null });
  return { level, verdict, issues };
}


/**
 * The unavailable_after date Google reads, if any, and whether it has passed.
 * @param {string} value - meta robots or X-Robots-Tag
 * @param {number} [now]
 * @returns {{when: string, passed: boolean}|null} null without a date Google can read (it then ignores the rule)
 */
export function unavailableAfter(value, now = Date.now()) {
  for (const r of robotsRules(value)) {
    if (!forGoogle(r) || !r.rule.startsWith("unavailable_after:")) continue;
    const when = r.rule.slice("unavailable_after:".length).trim();
    const t = dateTime(when);
    if (!Number.isNaN(t)) return { when, passed: t <= now };
  }
  return null;
}

// A year: four digits that aren't part of a longer number, a time or a zone offset (+0100, -0500, 23:59-0500,
// GMT-0500, UTC-0500, EST-0500 and the other zone names Chrome reads: UT, GMT, UTC and the US ones; 25-Aug-2007
// and 31-Oct-2027 are years), or the two-digit year of RFC 850 (31-Dec-27) and RFC 822 (31 Dec 27), which isn't
// an hour (31 Dec 23:59).
const HAS_YEAR = /(?<!\d|\+|[\d\s]-|\b(?:ut|utc|gmt|[ecmp][sd]t)-)\d{4}(?![\d:])|\b\d{1,2}[- ][a-z]{3,9}\.?[- ]\d{2}(?![\d:])/i;
// ISO 8601's basic format, 20271231 or 20271231T235959Z, which Date.parse doesn't read.
const ISO_BASIC = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{2}(?::?\d{2})?)?)?$/i;

/**
 * The time an unavailable_after date names, or NaN when Google can't read it. Google takes "a widely adopted
 * format including, but not limited to RFC 822, RFC 850, and ISO 8601" and ignores the rule otherwise (its
 * robots meta tag page). Chrome's Date.parse reads those and US dates ("December 31, 2027"), but it also reads a
 * date without a year ("December 31", even "5") as one in 2001: that would count as passed, so it is no date.
 * @param {string} when
 * @returns {number} milliseconds, or NaN
 */
function dateTime(when) {
  const iso = ISO_BASIC.exec(when);
  if (iso) {
    const [, y, mo, d, h, mi, s, zone] = iso;
    const offset = !zone ? "" : zone.toUpperCase() === "Z" ? "Z" : `${zone.slice(0, 3)}:${zone.slice(3).replace(":", "") || "00"}`;
    return Date.parse(h ? `${y}-${mo}-${d}T${h}:${mi}:${s || "00"}${offset}` : `${y}-${mo}-${d}`);
  }
  return HAS_YEAR.test(when) ? Date.parse(when) : NaN;
}

/**
 * Does a meta robots or X-Robots-Tag value keep the page out of Google? noindex or none for all
 * crawlers or for googlebot, or an unavailable_after date that has passed.
 * @param {string} value
 * @param {number} [now]
 */
export function robotsBlocksIndexing(value, now = Date.now()) {
  if (robotsRules(value).some((r) => forGoogle(r) && isNoindex(r.rule))) return true;
  return !!unavailableAfter(value, now)?.passed;
}

/** noindex, none, or a rule that is the word noindex with text after it ("noindex foo"). */
export const isNoindex = (rule) => rule === "noindex" || rule === "none" || (!rule.includes(":") && /\bnoindex\b/.test(rule));

/**
 * Rules Google reads for snippets and AI use (nosnippet and max-snippet also limit AI Overviews).
 * A rule for another crawler (bingbot: nosnippet) doesn't count.
 * @returns {string[]} e.g. ["nosnippet", "max-snippet:50"]
 */
export function snippetDirectives(metaRobots, xRobotsTag) {
  const found = new Set();
  for (const r of [...robotsRules(metaRobots), ...robotsRules(xRobotsTag)]) {
    if (!forGoogle(r)) continue;
    const rule = r.rule;
    if (/^(nosnippet|noarchive|noimageindex|notranslate|max-snippet:-?\d+|max-image-preview:\w+|max-video-preview:-?\d+|unavailable_after:.+)$/.test(rule)) found.add(rule);
  }
  return [...found];
}

/** The rules that limit what Google may quote: nosnippet, and max-snippet under 100 characters. */
export const limitsSnippets = (rule) => rule === "nosnippet" || /^max-snippet:(0|[1-9]\d?)$/.test(rule);

/** Bing honours its new ai-grounding and ai-training rules from this day (Bing, 30 October 2026). */
export const BING_NEW_RULES_FROM = "2027-02-01";
/** The last day Bing reads noarchive and nocache for Copilot: "after March 1, 2027" it no longer does. */
export const BING_OLD_RULES_LAST_DAY = "2027-03-01";
/** Bing Webmaster Tools' temporary grounding preference lasts until recrawl or this day, whichever is earlier. */
const BING_TEMPORARY_PREFERENCE_LAST_DAY = "2027-09-30";

/** Rules Bing reads: for all crawlers, for bingbot and for msnbot (content.js keeps each meta tag's own name). */
const forBing = (r) => r.scope === null || bingScoped(r);
const bingScoped = (r) => r.scope === "bingbot" || r.scope === "msnbot";
/** Bing documents ai-grounding and ai-training for Bingbot only (meta tag and header), not for msnbot. */
const forBingbot = (r) => r.scope === "bingbot";
/** The value of a rule such as "ai-grounding:disallow", in lower case; null for another rule. */
const valueOf = (rule, name) => (rule.startsWith(`${name}:`) ? rule.slice(name.length + 1).trim().toLowerCase() : null);

/**
 * A noindex (or none) that only Bing reads: for bingbot or msnbot, in the meta tags or the
 * X-Robots-Tag header. null when there is none, or when a noindex for all crawlers already says it.
 * @returns {{scope: string, rule: string, header: boolean}|null} rule as written, in lower case
 */
export function bingOnlyNoindex(metaRobots, xRobotsTag) {
  const rules = [...robotsRules(metaRobots).map((r) => ({ ...r, header: false })), ...robotsRules(xRobotsTag).map((r) => ({ ...r, header: true }))];
  if (rules.some((r) => r.scope === null && isNoindex(r.rule))) return null;
  return rules.find((r) => bingScoped(r) && isNoindex(r.rule)) || null;
}

/**
 * What Microsoft Copilot may do with the page, from what Bing reads (Bing, 30 October 2026): robots.txt
 * for Bingbot, noindex, and the page's Copilot rules on the given day.
 *  - Bingbot ai-grounding:disallow keeps the page out of generated answers from 1 February 2027, as
 *    Bing recrawls it. ai-grounding:disallowextended still allows Copilot. Bing documents the new rules
 *    for Bingbot only: one for all crawlers or for msnbot (meta tag or header) gets a note, nothing more.
 *  - Until 1 March 2027, noarchive keeps the page out and nocache shows only its link, title and
 *    snippet (both together count as nocache). After that day Bing reads neither.
 *  - From 1 February 2027 Bing ignores noarchive and nocache on a whole site once it finds a new rule
 *    there: robots.txt's __usage_ai-training group, or a rule on any page. Needle sees one page, so
 *    without the group or a rule here, noarchive may or may not count: "limited", with the reason.
 * Days are local calendar days: on 1 February in Brussels the new rules apply, whatever UTC says.
 * @param {string} metaRobots - content.js's robots, with the bingbot and msnbot metas as "bingbot: …" and "msnbot: …"
 * @param {string} xRobotsTag
 * @param {{ok?: boolean, text?: string, bingAllowed?: {allowed: boolean|null, rule: string|null, unchecked?: true}|null}|null} [robotsTxt] - tech.robotsTxt
 * @param {Date|number} [now]
 * @returns {{status: "may"|"limited"|"out"|"unknown", reasons: Array<{status: string, text: string}>, notes: string[],
 *            effect: "out"|"limited"|null, uncertain: boolean, caveat: string|null, rule: string|null,
 *            legacy: "noarchive"|"nocache"|null, grounding: "disallow"|"disallowextended"|null,
 *            pending: boolean, retired: boolean, ignored: boolean, unscoped: boolean, extended: boolean,
 *            newRulesInForce: boolean, newOnPage: boolean, trainingGroup: boolean}}
 *   effect: what the page's own Copilot rules do that day; uncertain: only if no other page of the site
 *   uses the new rules (caveat says so). legacy: noarchive or nocache on the page, whatever the date.
 *   The texts are plain text; a robots.txt rule in them is the site's own.
 */
export function copilotUse(metaRobots, xRobotsTag, robotsTxt = null, now = new Date()) {
  const today = localDate(new Date(now));
  const newRulesInForce = today >= BING_NEW_RULES_FROM;
  const oldRulesRead = today <= BING_OLD_RULES_LAST_DAY;
  const rules = [...robotsRules(metaRobots), ...robotsRules(xRobotsTag)];
  const bing = rules.filter(forBing);
  const legacy = bing.some((r) => r.rule === "nocache") ? "nocache" : bing.some((r) => r.rule === "noarchive") ? "noarchive" : null;
  const grounding = rules.filter(forBingbot).map((r) => valueOf(r.rule, "ai-grounding")).filter(Boolean);
  const groundingRule = grounding.includes("disallow") ? "disallow" : grounding.includes("disallowextended") ? "disallowextended" : null;
  // ai-grounding for all crawlers or for msnbot: Bing doesn't say whether it reads it, so only a note.
  const undocumented = [...new Set(rules.filter((r) => (r.scope === null || r.scope === "msnbot") && valueOf(r.rule, "ai-grounding") !== null)
    .map((r) => (r.scope === null ? "for all crawlers" : "for msnbot")))];
  const unscoped = undocumented.length > 0;
  // A new preference Bing would find on this page or in robots.txt.
  const newOnPage = rules.some((r) => forBingbot(r) && (valueOf(r.rule, "ai-grounding") !== null || valueOf(r.rule, "ai-training") !== null));
  const trainingGroup = !!robotsTxt?.ok && namesAgent(robotsTxt.text, "__usage_ai-training");

  const reasons = [];
  const notes = [];
  const bingAllowed = robotsTxt?.bingAllowed;
  if (bingAllowed?.allowed === false) reasons.push({ status: "out", text: `robots.txt blocks Bingbot (${bingAllowed.rule}).` });
  else if (bingAllowed?.allowed !== true) reasons.push({ status: "unknown", text: bingAllowed?.unchecked ? "robots.txt is too complex to check for Bingbot in time." : "Needle couldn't read robots.txt, so it doesn't know whether Bingbot may read the page." });
  if (bing.some((r) => isNoindex(r.rule))) reasons.push({ status: "out", text: "noindex: Bing leaves the page out of its index." });

  let effect = null;
  let rule = null;
  let caveat = null;
  let pending = false;
  let retired = false;
  let ignored = false;
  if (groundingRule === "disallow" && newRulesInForce) {
    [effect, rule] = ["out", "ai-grounding:disallow"];
    reasons.push({ status: "out", text: "Bingbot ai-grounding:disallow: Bing won't use the page to inform generated answers." });
  } else if (groundingRule === "disallow") {
    pending = true;
    notes.push("Bing honours Bingbot ai-grounding:disallow from 1 February 2027, as it recrawls the page.");
  } else if (groundingRule === "disallowextended") {
    notes.push("ai-grounding:disallowextended allows Copilot and other Microsoft products, but not grounding services Microsoft offers to other companies.");
  }
  if (unscoped) notes.push(`Bing documents ai-grounding for Bingbot (<meta name="Bingbot" …>); whether it reads a rule ${undocumented.join(" or ")} isn't documented.`);

  if (legacy && !oldRulesRead) {
    retired = true;
    notes.push(`Bing stopped reading noarchive and nocache for Copilot after 1 March 2027.${groundingRule === "disallow" ? "" : ' To keep the page out, use <meta name="Bingbot" content="ai-grounding:disallow">.'}`);
  } else if (legacy && newRulesInForce && (newOnPage || trainingGroup)) {
    ignored = true;
    notes.push(`Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. ${newOnPage ? "This page has one." : "This site's robots.txt has an ai-training group (__usage_ai-training)."}`);
  } else if (legacy) {
    [effect, rule] = [legacy === "nocache" ? "limited" : "out", legacy];
    reasons.push({ status: newRulesInForce ? "limited" : effect, text: legacy === "nocache"
      ? "nocache: Copilot shows only the link, title and snippet, until 1 March 2027."
      : "noarchive: Bing leaves the page out of Copilot answers until 1 March 2027. After that, Bing reads only ai-grounding." });
    if (newRulesInForce) {
      caveat = `Bing ignores ${legacy} once any page on the site uses the new rules; Needle sees only this page.`;
      reasons.push({ status: "limited", text: caveat });
    } else if (newOnPage || trainingGroup) {
      notes.push("From 1 February 2027, Bing ignores noarchive and nocache on a site that uses ai-grounding or ai-training rules, as this one does.");
    }
  }
  // Bing opens it on 15 December 2026, only for sites with noarchive or nocache that day, and it must be
  // recorded "before March 1, 2027". From that day the note only says how long one already recorded lasts.
  if (legacy && today < BING_OLD_RULES_LAST_DAY) {
    notes.push("Sites with noarchive or nocache on 15 December 2026 can record a temporary grounding preference in Bing Webmaster Tools before 1 March 2027. It applies until Bing recrawls the page, at the latest 30 September 2027; Needle can't see it.");
  } else if (legacy && today <= BING_TEMPORARY_PREFERENCE_LAST_DAY) {
    notes.push("A temporary grounding preference recorded in Bing Webmaster Tools before 1 March 2027 applies until Bing recrawls the page, at the latest 30 September 2027; Needle can't see it.");
  }

  const worst = ["out", "unknown", "limited"].find((st) => reasons.some((r) => r.status === st));
  if (!worst) reasons.push({ status: "may", text: "Bingbot is allowed, and nothing on this page keeps it out of Copilot answers." });
  return {
    status: worst || "may", reasons, notes, effect, uncertain: !!caveat, caveat, rule, legacy, grounding: groundingRule,
    pending, retired, ignored, unscoped, extended: groundingRule === "disallowextended", newRulesInForce, newOnPage, trainingGroup
  };
}

/**
 * The old rule on the page that Bing read for Copilot answers: noarchive or nocache (both together
 * count as nocache), whatever the date. Google ignores both. copilotUse says what it does on a given day.
 * @returns {"noarchive"|"nocache"|null}
 */
export function copilotLimit(metaRobots, xRobotsTag) {
  return copilotUse(metaRobots, xRobotsTag).legacy;
}

/**
 * The canonical link Needle suggests for a page without one, in Fix this first and the indexing verdict: the
 * page's own address without its #fragment and without campaign tracking parameters (utm_…, gclid, fbclid,
 * msclkid, srsltid …: withoutTracking), so a page opened from a newsletter, an ad or a Google result isn't
 * told to make the tracking address its canonical. An address that can't be read is shown as it is.
 * @param {string} url
 * @returns {string}
 */
export function selfCanonicalTag(url) {
  return `<link rel="canonical" href="${withoutTracking(String(url))}">`;
}

/** rel="canonical" from an HTTP Link header, if any. */
export function canonicalFromLinkHeader(link) {
  // rel may be a list ("preload canonical").
  const m = String(link || "").match(/<([^>]+)>\s*;[^,]*rel\s*=\s*(?:"[^"]*\bcanonical\b[^"]*"|canonical\b)/i);
  return m ? m[1] : "";
}

/** @type {Record<string, {code: number, lang: string}>} */
const TLD_TO_MARKET = {
  be: { code: 2056, lang: "nl" },
  nl: { code: 2528, lang: "nl" },
  fr: { code: 2250, lang: "fr" },
  de: { code: 2276, lang: "de" },
  es: { code: 2724, lang: "es" },
  it: { code: 2380, lang: "it" },
  pt: { code: 2620, lang: "pt" },
  uk: { code: 2826, lang: "en" },
  "co.uk": { code: 2826, lang: "en" },
  ie: { code: 2372, lang: "en" },
  ca: { code: 2124, lang: "en" },
  us: { code: 2840, lang: "en" },
  au: { code: 2036, lang: "en" },
  "com.au": { code: 2036, lang: "en" },
  nz: { code: 2554, lang: "en" },
  "co.nz": { code: 2554, lang: "en" },
  in: { code: 2356, lang: "en" },
  "co.in": { code: 2356, lang: "en" },
  br: { code: 2076, lang: "pt" },
  "com.br": { code: 2076, lang: "pt" },
  mx: { code: 2484, lang: "es" },
  "com.mx": { code: 2484, lang: "es" },
  at: { code: 2040, lang: "de" },
  ch: { code: 2756, lang: "de" },
  se: { code: 2752, lang: "sv" },
  dk: { code: 2208, lang: "da" },
  no: { code: 2578, lang: "no" },
  pl: { code: 2616, lang: "pl" },
  jp: { code: 2392, lang: "ja" },
  "co.jp": { code: 2392, lang: "ja" }
};

// Markets with several languages: the page's <html lang> picks one.
// <html lang="en-GB"> names the region "gb"; the market table uses the domain "uk".
const REGION_ALIAS = { gb: "uk" };

const MULTILINGUAL = {
  2056: ["nl", "fr", "de"], // Belgium
  2756: ["de", "fr", "it"], // Switzerland
  2124: ["en", "fr"] // Canada
};

/**
 * Default market (DataForSEO location code + language) from the URL's TLD.
 * Supports multi-part TLDs (co.uk, com.au, ...). For multilingual markets the
 * page's language decides (a fr-BE page gets French, not Dutch). On generic
 * domains (.com, .org, .io) an explicit region in the page language decides
 * (en-GB → United Kingdom); a bare "de" says nothing about the country.
 * @param {string} url
 * @param {string} [pageLang] - the page's <html lang>, e.g. "fr-BE"
 * @returns {{code: number, lang: string}|null}
 */
export function detectMarketFromUrl(url, pageLang = "") {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const parts = host.split(".");
    const last2 = parts.slice(-2).join(".");
    const last1 = parts.slice(-1)[0];
    const [lang = "", region = ""] = String(pageLang || "").toLowerCase().split(/[-_]/);
    let m = TLD_TO_MARKET[last2] || TLD_TO_MARKET[last1] || null;
    if (!m && /^[a-z]{2}$/.test(region)) m = TLD_TO_MARKET[REGION_ALIAS[region] || region] || null;
    if (!m) return null;
    return MULTILINGUAL[m.code]?.includes(lang) ? { ...m, lang } : m;
  } catch {
    return null;
  }
}

