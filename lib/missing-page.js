/**
 * "Check how a missing page answers" (X19): Needle asks the site for an address that can't exist and reads how
 * the server answers it. A site should answer 404 or 410. One that answers 200, or redirects to its home page,
 * gives Google "soft 404s"; one that answers with a server error slows Google's crawlers down.
 *
 * One request, on a click only, through the audited tab: the page's own origin, no cookies, no permission. A
 * redirect to another site can't be read from the tab (CORS). With access to websites, the extension page follows
 * it (lib/fetch-router.js); without, a second request in the tab, which doesn't follow the redirect, tells a
 * redirect from no answer at all.
 *
 * Google's words are quoted, with their pages, in docs/findings/soft-404.md, soft-404-redirect.md and
 * missing-page-error.md.
 */
import { routedFetcher } from "./fetch-router.js";
import { rawSnapshot, extractWordCount } from "./technical.js";
import { robotsBlocksIndexing } from "./popup-compute.js";
import { isLocale, isLanguageRedirect } from "./link-checker.js";
import { siteOf, withoutTracking } from "./urls.js";
import { displayUrl } from "./popup-helpers.js";

/**
 * @typedef {import("./page-fetch.js").FetchResult} FetchResult
 * @typedef {(requests: import("./page-fetch.js").FetchRequest[]) => Promise<FetchResult[]>} Fetcher
 * @typedef {"ok"|"ok-redirect"|"ok-4xx"|"noindex"|"soft404"|"soft404-js"|"redirect-home"|"redirect-200"|"login"|
 *   "refused"|"rate-limited"|"unavailable"|"server-error"|"bot-wall"|"no-answer"|"redirect-hidden"|"redirect-local"|"other"} Verdict
 * @typedef {Object} MissingPageResult
 * @property {Verdict} verdict
 * @property {"good"|"info"|"warn"|"bad"|"neutral"} kind - for tag(): the word and its symbol
 * @property {string} headline - shown first and said once
 * @property {string} hint - "" when there is nothing to add
 * @property {number} status - 0 without an answer
 * @property {string} finalUrl - where the answer came from, after redirects (from the site: cut it before showing it)
 * @property {boolean} redirected - it ended on another address than the one asked for
 * @property {string} [error] - why there was no answer
 * @property {true} [needsAccess] - a redirect Needle may follow only with access to websites
 * @property {boolean} [requested] - false: the request couldn't be made at all
 * @property {string} [probeUrl] - the made-up address (checkMissingPage)
 * @property {number} [at] - when it was asked, ms since 1970 (checkMissingPage)
 */

/** The made-up address's first part: its name says it was Needle, in the site's logs. */
export const MISSING_PAGE_PREFIX = "needle-404-check-";
/** Enough for the head, a robots meta and the bot-check markers (read in the first 20,000 characters). */
const MAX_BYTES = 256 * 1024;
const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
/** The browser's own random bytes: two runs never ask for the same address, so no cache answers. */
const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/**
 * The made-up address: the page's origin, then /needle-404-check- and 12 base36 characters. Never the page's own
 * address (it is drawn again then).
 * @param {string} pageUrl - the audited page
 * @param {(n: number) => ArrayLike<number>} [random] - n random bytes (injected in tests)
 * @returns {string}
 */
export function missingPageUrl(pageUrl, random = randomBytes) {
  const page = new URL(pageUrl);
  const own = page.pathname.replace(/\/+$/, "");
  for (;;) {
    const path = `/${MISSING_PAGE_PREFIX}${Array.from(random(12), (b) => BASE36[b % 36]).join("")}`;
    if (path !== own) return `${page.origin}${path}`;
  }
}

/** Page text from the site in a headline or a cell: at most n code points. */
const cut = (s, n) => { const c = [...String(s ?? "")]; return c.length > n ? `${c.slice(0, n - 1).join("")}…` : c.join(""); };

/** A home page: /, /index.html (or .htm, .php), or one language's home such as /nl-be/. */
export function isHomePath(pathname) {
  const segs = String(pathname || "/").split("/").filter(Boolean);
  if (segs.length && /^index\.(html?|php)$/i.test(segs.at(-1))) segs.pop();
  return segs.length === 0 || (segs.length === 1 && isLocale(segs[0]));
}

const LOGIN_SEGMENT = /^(log[-_]?in|sign[-_]?in|sso|auth|wp-login\.php|login\.(php|aspx?|html?|jsp))$/i;
const LOGIN_HOST = /^(login|signin|sso|auth)\./i;
/** A login page: a path segment such as /login, /signin, /wp-login.php, /account/login or /sso, or a login host. */
function isLoginUrl(u) {
  return LOGIN_HOST.test(u.hostname) || u.pathname.split("/").some((s) => LOGIN_SEGMENT.test(s));
}

/** The same address as the made-up one, maybe on another host of the site or with a slash added. */
function sameAddress(a, b) {
  return siteOf(a.hostname) === siteOf(b.hostname) && a.pathname.replace(/\/+$/, "").toLowerCase() === b.pathname.replace(/\/+$/, "").toLowerCase();
}

/** The site's home page: a home path on the same site, with no query but tracking (/?s=… is search, not home). */
function isHome(u, probe) {
  return siteOf(u.hostname) === siteOf(probe.hostname) && isHomePath(u.pathname) && !new URL(withoutTracking(u.href)).search;
}

/**
 * Words under which a page's server HTML is an app shell: a page JavaScript builds, not one the server writes.
 * Needle's own limit; a short error page the server writes ("This page could not be found") stays under it too,
 * so this page's own server HTML has to be a shell as well.
 */
const SHELL_WORDS = 20;

/**
 * Does JavaScript build this site's pages, read from the made-up address's answer alone (review m5)? Its server
 * HTML loads a script and has fewer than SHELL_WORDS words, and this page's own server HTML has fewer than
 * SHELL_WORDS words too, when Needle has it (its script isn't checked).
 * @param {string} html - the made-up address's server HTML
 * @param {{wordCount?: number}|null} pageRaw - this page's server answer (the server check's raw snapshot)
 */
function appShell(html, pageRaw) {
  if (!/<script[\s>]/i.test(html) || extractWordCount(html) >= SHELL_WORDS) return false;
  return !(typeof pageRaw?.wordCount === "number" && pageRaw.wordCount >= SHELL_WORDS);
}

const UNRELATED = "Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.";
const NOINDEX_HINT = "Google won't index them. A 404 status is clearer for other crawlers and tools.";
const JS_HINT = 'This site builds its pages with JavaScript. Its server may answer 200 for every address and show "not found" with JavaScript. Google asks such sites to redirect in JavaScript to an address that answers 404, or to add noindex to the error page with JavaScript. Needle reads only the server\'s answer, so it can\'t see either.';

/**
 * How the site answered the made-up address. In this order (review M4): a bot check; then 401, 403, 429 and 503,
 * which may answer only this check (neutral); then a server error (500-599: a status of 600 or more is none);
 * then what a missing page should answer.
 * @param {FetchResult|undefined} r
 * @param {{probeUrl: string, pageRaw?: {wordCount?: number}|null, now?: number}} ctx - pageRaw: this page's
 *   server answer, for the rendering signal; now: for an unavailable_after date in a robots meta
 * @returns {MissingPageResult}
 */
export function classifyMissingPage(r, { probeUrl, pageRaw = null, now = Date.now() }) {
  const status = r?.status || 0;
  const finalUrl = r?.url || probeUrl;
  let redirected = false;
  const out = (verdict, kind, headline, hint = "", more = {}) => ({ verdict, kind, headline, hint, status, finalUrl, redirected, ...more });
  if (!status) {
    if (r?.refused === "redirect") return out("redirect-local", "neutral", "Missing pages redirect to a local-network address");
    if (r?.opaqueRedirect) return out("redirect-hidden", "neutral", "Missing pages redirect, but Needle can't see where",
      "The redirect may lead to another site. Needle can follow it only with access to websites.", { needsAccess: true });
    const error = cut(r?.error || "Could not connect", 200);
    return out("no-answer", "neutral", `No answer: ${error}`, "", { error });
  }
  let final = null;
  try { final = new URL(finalUrl); } catch {}
  const probe = new URL(probeUrl);
  // The same address under a language (/en/needle-404-check-…) is that address, not an unrelated page.
  redirected = !!final && finalUrl !== probeUrl && !sameAddress(final, probe) && !isLanguageRedirect(probeUrl, finalUrl);
  const text = String(r.text || "");
  const snap = rawSnapshot(text, finalUrl);

  if (snap.challenge) return out("bot-wall", "neutral", "A bot check answered instead", "The site showed a bot check to Needle, which sends no cookies. Open the address in a tab to see what visitors get.");
  if (status === 401 || status === 403) return out("refused", "neutral", `The site refused the check (HTTP ${status})`, "Google treats a 403 like a 404, but a firewall may be answering only this check. Open the address in a tab to see what visitors get.");
  if (status === 429) return out("rate-limited", "neutral", "The site asked Needle to slow down (HTTP 429)", "Try again in a minute.");
  if (status === 503) return out("unavailable", "neutral", "Missing pages answer HTTP 503", "Servers answer 503 when they are down for a while, and some bot checks answer it too. Try again in a few minutes, or open the address in a tab to see what visitors get.");
  // Fetch allows statuses up to 999 (LinkedIn answers bots with 999); only 500-599 are server errors.
  if (status >= 600) return out("other", "neutral", `Missing pages answer HTTP ${status}`, "It isn't a standard HTTP status. Open the address in a tab to see what visitors get.");
  if (status >= 500) return out("server-error", "bad", `Missing pages answer HTTP ${status}`, "Google's crawlers temporarily slow down when a site answers with server errors. Make the server answer 404 for addresses that don't exist.");
  if (status === 404 || status === 410) {
    return redirected ? out("ok-redirect", "good", `Missing pages redirect to a page that answers ${status}`, `The address it ends on answers ${status}, so crawlers that follow the redirect still get a ${status}.`)
      : out("ok", "good", `Missing pages answer ${status}, as they should`);
  }
  if (status >= 400) return out("ok-4xx", "good", `Missing pages answer ${status}`, "Google treats every 4xx answer except 429 like a 404.");
  if (status >= 300) return out("other", "neutral", `Missing pages answer HTTP ${status}`);

  // 2xx: is the answer kept out of Google (a robots or googlebot meta, or X-Robots-Tag)?
  const noindex = robotsBlocksIndexing(snap.robots, now) || robotsBlocksIndexing(r.headers?.["x-robots-tag"] || "", now);
  if (redirected) {
    if (isLoginUrl(final)) return out("login", "neutral", "Missing pages redirect to a login page", "Needle can't tell what visitors who are logged in get.");
    if (isHome(final, probe)) return out("redirect-home", "bad", "Missing pages redirect to the home page (soft 404)", UNRELATED);
    if (noindex) return out("noindex", "info", `Missing pages redirect to a page that answers ${status} with noindex`, NOINDEX_HINT);
    return out("redirect-200", "warn", `Missing pages redirect to a page that answers ${status}`, `${UNRELATED} Answer 404 (or 410) instead, and redirect only pages that moved.`);
  }
  if (noindex) return out("noindex", "info", `Missing pages answer ${status} with noindex`, NOINDEX_HINT);
  if (appShell(text, pageRaw)) return out("soft404-js", "warn", `Missing pages answer ${status}; JavaScript may handle them`, JS_HINT);
  return out("soft404", "bad", `Missing pages answer ${status} (soft 404)`, `Google reports a page that says it doesn't exist but answers ${status} as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.`);
}

/**
 * Ask the site for a made-up address, once, and read the answer. Never throws: a request that can't be made is
 * a result too. The tab asks first. Only when it got no answer (a redirect to another site fails CORS there) is
 * the address asked again: through the extension page when `extension` is given (access to websites), else in
 * the tab without following redirects, which tells a redirect from no answer (review m9). A time-out and an
 * answer from the local network are never asked again.
 * @param {string} pageUrl - the audited page; the made-up address is on its origin
 * @param {{inPage: Fetcher, extension?: Fetcher|null, pageRaw?: {wordCount?: number}|null,
 *          random?: (n: number) => ArrayLike<number>, now?: number}} opts
 * @returns {Promise<MissingPageResult>}
 */
export async function checkMissingPage(pageUrl, { inPage, extension = null, pageRaw = null, random, now = Date.now() } = {}) {
  let probeUrl = "";
  try {
    probeUrl = missingPageUrl(pageUrl, random);
    const origin = new URL(pageUrl).origin;
    const tab = routedFetcher({ inPage, origin, pageUrl });
    const request = { url: probeUrl, maxBytes: MAX_BYTES };
    let [r] = await tab([request]);
    if (r && !r.status && !r.refused && r.error !== "Timed out") {
      if (extension) {
        [r] = await routedFetcher({ inPage: null, extension, origin, pageUrl })([request]);
      } else {
        const [hop] = await tab([{ url: probeUrl, body: false, redirect: "manual" }]);
        if (hop?.opaqueRedirect) r = { ...r, opaqueRedirect: true };
      }
    }
    return { ...classifyMissingPage(r, { probeUrl, pageRaw, now }), probeUrl, at: now };
  } catch (e) {
    return { verdict: "no-answer", kind: "neutral", headline: "Needle could not make the request", hint: cut(e?.message || "", 300),
      status: 0, finalUrl: probeUrl, redirected: false, requested: false, probeUrl, at: now };
  }
}

/**
 * Fix this first's findings from the last check (input.missingPage, a MissingPageResult with its probeUrl). They
 * are about the whole site, so a noindex page keeps them.
 * @param {{missingPage?: MissingPageResult|null}} input - collectFindings' input
 * @returns {Array<{id: string, severity: string, area: string, title: string, why: string, fix: string}>}
 */
export function missingPageFindings({ missingPage: m = null } = {}) {
  if (!m?.verdict) return [];
  let path;
  try { path = new URL(m.probeUrl).pathname; } catch { return []; }
  const asked = `A made-up address on this site, ${path},`;
  const where = cut(displayUrl(m.finalUrl), 200);
  const area = "Technical";
  const NOT_FOUND_FIX = "Make the server answer 404 (or 410) for addresses that don't exist. On a site that routes with JavaScript, redirect to an address that answers 404, or add noindex to the error page.";
  switch (m.verdict) {
    case "soft404":
      return [{ id: "soft-404", severity: "medium", area, title: `Missing pages answer HTTP ${m.status} (soft 404)`,
        why: `${asked} answered ${m.status} without noindex. Google reports a page that says it doesn't exist but answers ${m.status} as a soft 404.`, fix: NOT_FOUND_FIX }];
    case "soft404-js":
      return [{ id: "soft-404", severity: "low", area, title: `Missing pages answer HTTP ${m.status}; JavaScript may handle them`,
        why: `${asked} answered ${m.status} with a page that JavaScript builds. If that page says "not found" without noindex, and without a redirect to an address that answers 404, Google reports it as a soft 404. Needle reads only the server's answer, so it can't see what JavaScript does.`, fix: NOT_FOUND_FIX }];
    case "redirect-home":
    case "redirect-200":
      return [{ id: "soft-404-redirect", severity: "medium", area,
        title: m.verdict === "redirect-home" ? "Missing pages redirect to the home page" : `Missing pages redirect to a page that answers ${m.status}`,
        why: `${asked} redirects to ${where}. ${UNRELATED}`, fix: "Answer 404 (or 410) for addresses that don't exist; redirect only pages that moved, to their new address." }];
    case "server-error":
      return [{ id: "missing-page-error", severity: "medium", area, title: `Missing pages answer HTTP ${m.status}`,
        why: `${asked} ${m.redirected ? `redirected to ${where}, which answered` : "answered"} ${m.status}. Google's crawlers temporarily slow down when a site answers with server errors (5xx).`,
        fix: "Make the server answer 404 for addresses that don't exist." }];
    default:
      return [];
  }
}
