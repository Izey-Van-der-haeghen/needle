// Step 12 of 1.1.0 (X19): how a missing page answers. notes/design-1.1.0/release-technical.md section 3 with its
// review's corrections: the order (a bot wall first, then 401/403/429/503 neutral, then other 5xx medium, M4), a
// rendering signal read from the probe's own answer (m5), and a redirect to another site followed through the
// extension page when the user allowed access to websites, or told apart from no answer when not (m9).
// Google's words are quoted in docs/findings/soft-404.md, soft-404-redirect.md and missing-page-error.md.
import { describe, it, expect, vi, afterEach } from "vitest";
import * as mp from "../lib/missing-page.js";
import { collectFindings } from "../lib/findings.js";
import { pageFetchAll } from "../lib/page-fetch.js";
import { extensionFetcher } from "../lib/fetch-router.js";
import { normaliseImageRules } from "../lib/image-rules.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PAGE = "https://www.example.be/nl-be/fietsen/";
const ORIGIN = "https://www.example.be";
const PROBE = `${ORIGIN}/needle-404-check-0123456789ab`;
/** The bytes 0 to 11: their base36 digits are 0123456789ab. */
const COUNTING = (n) => Uint8Array.from({ length: n }, (_, i) => i);
const NOW = new Date(2026, 11, 12, 14, 5).getTime();
/** This page's server answer: rich (a page the server writes) or a shell (a page JavaScript builds). */
const RICH_PAGE = { wordCount: 600 };
const SHELL_PAGE = { wordCount: 3 };

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const html = (body, head = "") => `<!doctype html><html><head><title>Example</title>${head}</head><body>${body}</body></html>`;
const NOT_FOUND = html(`<h1>Page not found</h1><p>${words(40)}</p>`);
const SHELL = html('<div id="root"></div><noscript>You need to enable JavaScript to run this app.</noscript><script src="/app.js"></script>');
const CHALLENGE = "<!doctype html><html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={}</script></body></html>";
/** An answer as pageFetchAll gives it. */
const ans = (status, { url = PROBE, redirected = url !== PROBE, text = NOT_FOUND, headers = {} } = {}) =>
  ({ ok: status >= 200 && status < 300, status, url, redirected, headers: { "content-type": "text/html", ...headers }, text, truncated: false, ms: 40 });

/** The finding a classification gives in Fix this first, as [id, severity], or null. */
function findingOf(result) {
  const input = { onpage: { url: PAGE, title: "Fietsen", headings: [{ level: 1, text: "Fietsen" }], images: [], links: { details: [] }, og: { image: "x.jpg" }, viewport: "width=device-width", lang: "nl", canonical: PAGE, description: "d".repeat(120), mainContentWordCount: 600 },
    tech: { status: 200, finalUrl: PAGE, headers: {}, robotsTxt: { ok: true, sitemaps: [], pathAllowed: { allowed: true }, bingAllowed: { allowed: true } }, sitemap: { ok: true } },
    imageRules: normaliseImageRules({}), now: NOW, missingPage: result ? { ...result, probeUrl: PROBE, at: NOW } : null };
  const f = collectFindings(input).find((x) => ["soft-404", "soft-404-redirect", "missing-page-error"].includes(x.id));
  return f ? [f.id, f.severity] : null;
}
const classify = (r, ctx = {}) => mp.classifyMissingPage(r, { probeUrl: PROBE, pageRaw: RICH_PAGE, now: NOW, ...ctx });

describe("missingPageUrl: the made-up address", () => {
  it("is on the page's origin, at the root, needle-404-check- and 12 base36 characters from the random bytes", () => {
    expect(mp.missingPageUrl(PAGE, COUNTING)).toBe(PROBE);
    // Each byte picks one of the 36 characters: 35 is z, 36 is 0 again, 255 is 255 % 36 = 3.
    expect(mp.missingPageUrl("http://localhost:3000/a/b?x=1#y", () => Uint8Array.from([35, 36, 71, 255, 10, 11, 12, 13, 14, 15, 16, 17])))
      .toBe("http://localhost:3000/needle-404-check-z0z3abcdefgh");
    expect(mp.MISSING_PAGE_PREFIX).toBe("needle-404-check-");
  });

  it("draws again rather than ask for the page's own address", () => {
    let call = 0;
    const random = (n) => (call++ ? Uint8Array.from({ length: n }, () => 35) : COUNTING(n));
    expect(mp.missingPageUrl(PROBE, random)).toBe(`${ORIGIN}/needle-404-check-${"z".repeat(12)}`);
    expect(mp.missingPageUrl(`${PROBE}/`, random)).not.toBe(PROBE);
  });

  it("is new on every run, from the browser's own random bytes", () => {
    const a = mp.missingPageUrl(PAGE);
    const b = mp.missingPageUrl(PAGE);
    expect(a).toMatch(/^https:\/\/www\.example\.be\/needle-404-check-[0-9a-z]{12}$/);
    expect(a).not.toBe(b);
  });
});

describe("classifyMissingPage: the order (review M4) — a bot wall first, then 401/403/429/503 neutral, then other 5xx", () => {
  it.each([
    ["a bot check answering 200", ans(200, { text: CHALLENGE }), "bot-wall", "neutral", "A bot check answered instead", null],
    ["a bot check answering 403", ans(403, { text: CHALLENGE }), "bot-wall", "neutral", "A bot check answered instead", null],
    ["a bot check answering 503", ans(503, { text: CHALLENGE }), "bot-wall", "neutral", "A bot check answered instead", null],
    ["a bot check answering 429", ans(429, { text: CHALLENGE }), "bot-wall", "neutral", "A bot check answered instead", null],
    ["401", ans(401), "refused", "neutral", "The site refused the check (HTTP 401)", null],
    ["403", ans(403), "refused", "neutral", "The site refused the check (HTTP 403)", null],
    ["429", ans(429), "rate-limited", "neutral", "The site asked Needle to slow down (HTTP 429)", null],
    ["503 without a bot-check marker: what came back, not a claim that the site is down", ans(503), "unavailable", "neutral", "Missing pages answer HTTP 503", null],
    ["500", ans(500), "server-error", "bad", "Missing pages answer HTTP 500", ["missing-page-error", "medium"]],
    ["502", ans(502), "server-error", "bad", "Missing pages answer HTTP 502", ["missing-page-error", "medium"]],
    ["504", ans(504), "server-error", "bad", "Missing pages answer HTTP 504", ["missing-page-error", "medium"]],
    ["another 5xx (Cloudflare's 520)", ans(520), "server-error", "bad", "Missing pages answer HTTP 520", ["missing-page-error", "medium"]],
    // Fetch allows statuses up to 999; only 500-599 are server errors. LinkedIn answers bots with 999.
    ["999, which is no server error", ans(999), "other", "neutral", "Missing pages answer HTTP 999", null],
    ["600, which is no server error", ans(600), "other", "neutral", "Missing pages answer HTTP 600", null],
    ["a redirect, then 500", ans(500, { url: `${ORIGIN}/error/` }), "server-error", "bad", "Missing pages answer HTTP 500", ["missing-page-error", "medium"]],
    ["a redirect, then 503", ans(503, { url: `${ORIGIN}/maintenance/` }), "unavailable", "neutral", "Missing pages answer HTTP 503", null],
    ["a redirect, then 401", ans(401, { url: `${ORIGIN}/members/` }), "refused", "neutral", "The site refused the check (HTTP 401)", null],
    ["a redirect, then 403", ans(403, { url: `${ORIGIN}/members/` }), "refused", "neutral", "The site refused the check (HTTP 403)", null],
    ["a redirect, then 429", ans(429, { url: `${ORIGIN}/busy/` }), "rate-limited", "neutral", "The site asked Needle to slow down (HTTP 429)", null]
  ])("%s", (_, r, verdict, kind, headline, finding) => {
    const c = classify(r);
    expect(c).toMatchObject({ verdict, kind, headline, status: r.status });
    expect(findingOf(c)).toEqual(finding);
  });
});

describe("classifyMissingPage: every other answer (spec 3.1's table)", () => {
  const G4XX = "Google treats every 4xx answer except 429 like a 404.";
  const UNRELATED = "Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.";
  it.each([
    ["404", ans(404), "ok", "good", "Missing pages answer 404, as they should", "", null],
    ["410", ans(410), "ok", "good", "Missing pages answer 410, as they should", "", null],
    ["400", ans(400), "ok-4xx", "good", "Missing pages answer 400", G4XX, null],
    ["451", ans(451), "ok-4xx", "good", "Missing pages answer 451", G4XX, null],
    ["a redirect, then 404", ans(404, { url: `${ORIGIN}/not-found/` }), "ok-redirect", "good", "Missing pages redirect to a page that answers 404",
      "The address it ends on answers 404, so crawlers that follow the redirect still get a 404.", null],
    ["a redirect, then 410", ans(410, { url: `${ORIGIN}/gone/` }), "ok-redirect", "good", "Missing pages redirect to a page that answers 410",
      "The address it ends on answers 410, so crawlers that follow the redirect still get a 410.", null],
    ["200 with noindex in the robots meta", ans(200, { text: html("<p>Not found</p>", '<meta name="robots" content="noindex, follow">') }), "noindex", "info",
      "Missing pages answer 200 with noindex", "Google won't index them. A 404 status is clearer for other crawlers and tools.", null],
    ["200 with noindex in a googlebot meta", ans(200, { text: html("<p>Not found</p>", '<meta name="googlebot" content="noindex">') }), "noindex", "info", "Missing pages answer 200 with noindex",
      "Google won't index them. A 404 status is clearer for other crawlers and tools.", null],
    ["200 with noindex in X-Robots-Tag", ans(200, { headers: { "x-robots-tag": "noindex" } }), "noindex", "info", "Missing pages answer 200 with noindex",
      "Google won't index them. A 404 status is clearer for other crawlers and tools.", null],
    ["200 with noindex for Bing only", ans(200, { text: html("<p>Not found</p>", '<meta name="bingbot" content="noindex">') }), "soft404", "bad", "Missing pages answer 200 (soft 404)",
      "Google reports a page that says it doesn't exist but answers 200 as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.", ["soft-404", "medium"]],
    ["200 without noindex", ans(200), "soft404", "bad", "Missing pages answer 200 (soft 404)",
      "Google reports a page that says it doesn't exist but answers 200 as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.", ["soft-404", "medium"]],
    ["a redirect to the home page", ans(200, { url: `${ORIGIN}/` }), "redirect-home", "bad", "Missing pages redirect to the home page (soft 404)", UNRELATED, ["soft-404-redirect", "medium"]],
    ["a redirect to /index.php", ans(200, { url: `${ORIGIN}/index.php` }), "redirect-home", "bad", "Missing pages redirect to the home page (soft 404)", UNRELATED, ["soft-404-redirect", "medium"]],
    ["a redirect to one language's home page", ans(200, { url: `${ORIGIN}/nl-be/` }), "redirect-home", "bad", "Missing pages redirect to the home page (soft 404)", UNRELATED, ["soft-404-redirect", "medium"]],
    ["a redirect to the home page without www, with a tracking query", ans(200, { url: "https://example.be/?utm_source=404#top" }), "redirect-home", "bad", "Missing pages redirect to the home page (soft 404)", UNRELATED, ["soft-404-redirect", "medium"]],
    ["a redirect to search on the home page's address (/?s=…): another page, not the home page", ans(200, { url: `${ORIGIN}/?s=needle+404+check` }), "redirect-200", "warn", "Missing pages redirect to a page that answers 200",
      `${UNRELATED} Answer 404 (or 410) instead, and redirect only pages that moved.`, ["soft-404-redirect", "medium"]],
    ["a redirect to another page that answers 200", ans(200, { url: `${ORIGIN}/nl-be/zoeken/` }), "redirect-200", "warn", "Missing pages redirect to a page that answers 200",
      `${UNRELATED} Answer 404 (or 410) instead, and redirect only pages that moved.`, ["soft-404-redirect", "medium"]],
    ["a redirect to another site's home page", ans(200, { url: "https://errors.example.net/" }), "redirect-200", "warn", "Missing pages redirect to a page that answers 200",
      `${UNRELATED} Answer 404 (or 410) instead, and redirect only pages that moved.`, ["soft-404-redirect", "medium"]],
    ["a redirect to a 200 page with noindex", ans(200, { url: `${ORIGIN}/404/`, text: html("<p>Not found</p>", '<meta name="robots" content="noindex">') }), "noindex", "info",
      "Missing pages redirect to a page that answers 200 with noindex", "Google won't index them. A 404 status is clearer for other crawlers and tools.", null],
    ["a redirect to a login page", ans(200, { url: `${ORIGIN}/wp-login.php?redirect_to=x` }), "login", "neutral", "Missing pages redirect to a login page", "Needle can't tell what visitors who are logged in get.", null],
    ["a redirect to an account's login", ans(200, { url: `${ORIGIN}/account/login` }), "login", "neutral", "Missing pages redirect to a login page", "Needle can't tell what visitors who are logged in get.", null],
    ["a redirect to a sign-in host, at its root", ans(200, { url: "https://login.example.be/" }), "login", "neutral", "Missing pages redirect to a login page", "Needle can't tell what visitors who are logged in get.", null],
    ["the same address with a slash added, then 200", ans(200, { url: `${PROBE}/` }), "soft404", "bad", "Missing pages answer 200 (soft 404)",
      "Google reports a page that says it doesn't exist but answers 200 as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.", ["soft-404", "medium"]],
    ["the same address with a slash added, then 404", ans(404, { url: `${PROBE}/` }), "ok", "good", "Missing pages answer 404, as they should", "", null],
    ["the same address on the site without www, then 404", ans(404, { url: "https://example.be/needle-404-check-0123456789ab" }), "ok", "good", "Missing pages answer 404, as they should", "", null],
    ["the same path on another site, then 200: a redirect", ans(200, { url: "https://errors.example.net/needle-404-check-0123456789ab" }), "redirect-200", "warn", "Missing pages redirect to a page that answers 200",
      `${UNRELATED} Answer 404 (or 410) instead, and redirect only pages that moved.`, ["soft-404-redirect", "medium"]],
    // A language redirect keeps the made-up address under a language: it is that address, not an unrelated page.
    ["the same address under a language, then 200", ans(200, { url: `${ORIGIN}/en/needle-404-check-0123456789ab` }), "soft404", "bad", "Missing pages answer 200 (soft 404)",
      "Google reports a page that says it doesn't exist but answers 200 as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.", ["soft-404", "medium"]],
    ["the same address under a language, then 404", ans(404, { url: `${ORIGIN}/nl-be/needle-404-check-0123456789ab` }), "ok", "good", "Missing pages answer 404, as they should", "", null],
    ["a final 3xx (a redirect without Location)", ans(302, { text: "" }), "other", "neutral", "Missing pages answer HTTP 302", "", null],
    ["another 2xx: the status it answered, in the hint too", ans(204, { text: "" }), "soft404", "bad", "Missing pages answer 204 (soft 404)",
      "Google reports a page that says it doesn't exist but answers 204 as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.", ["soft-404", "medium"]],
    ["200 with an unavailable_after date that has passed (Google reads it as noindex)", ans(200, { text: html("<p>Not found</p>", '<meta name="robots" content="unavailable_after: 2020-01-01">') }), "noindex", "info",
      "Missing pages answer 200 with noindex", "Google won't index them. A 404 status is clearer for other crawlers and tools.", null],
    ["200 with an unavailable_after date still to come", ans(200, { text: html("<p>Not found</p>", '<meta name="robots" content="unavailable_after: 2027-06-01">') }), "soft404", "bad",
      "Missing pages answer 200 (soft 404)", "Google reports a page that says it doesn't exist but answers 200 as a soft 404. Make the server answer 404 (or 410) for addresses that don't exist.", ["soft-404", "medium"]],
    ["no answer in time", { ok: false, status: 0, url: PROBE, error: "Timed out" }, "no-answer", "neutral", "No answer: Timed out", "", null],
    ["no connection", { ok: false, status: 0, url: PROBE, error: "Could not connect" }, "no-answer", "neutral", "No answer: Could not connect", "", null],
    ["a redirect Needle may not follow (m9)", { ok: false, status: 0, url: PROBE, error: "Could not connect", opaqueRedirect: true }, "redirect-hidden", "neutral",
      "Missing pages redirect, but Needle can't see where", "The redirect may lead to another site. Needle can follow it only with access to websites.", null],
    ["a redirect into the local network, not read", { ok: false, status: 0, url: PROBE, error: "redirected to a local-network address, not read", refused: "redirect" }, "redirect-local", "neutral",
      "Missing pages redirect to a local-network address", "", null]
  ])("%s", (_, r, verdict, kind, headline, hint, finding) => {
    const c = classify(r);
    expect(c).toMatchObject({ verdict, kind, headline, hint });
    expect(findingOf(c)).toEqual(finding);
  });

  it("keeps where the redirect ended and whether it redirected, for the table", () => {
    expect(classify(ans(200, { url: `${ORIGIN}/` }))).toMatchObject({ status: 200, finalUrl: `${ORIGIN}/`, redirected: true });
    expect(classify(ans(404))).toMatchObject({ status: 404, finalUrl: PROBE, redirected: false });
    expect(classify({ ok: false, status: 0, url: PROBE, error: "Timed out" })).toMatchObject({ status: 0, finalUrl: PROBE, error: "Timed out" });
  });

  it("caps an error text from the page's side, and never returns a headline without words", () => {
    const c = classify({ ok: false, status: 0, url: PROBE, error: "x".repeat(5000) });
    expect([...c.headline].length).toBeLessThanOrEqual(220);
    expect(classify(undefined)).toMatchObject({ verdict: "no-answer", headline: "No answer: Could not connect" });
  });
});

describe("isHomePath: what counts as the home page", () => {
  it.each([["/", true], ["/index.php", true], ["/index.html", true], ["/nl-be/", true], ["/fr", true], ["/en/index.htm", true],
    ["/nl-be/contact/", false], ["/my/", false], ["/go/", false], ["/blog/", false], ["/nl-be/fr-be/", false]])("%s → %s", (path, home) => {
    expect(mp.isHomePath(path)).toBe(home);
  });
});

describe("a rendering signal from the probe itself (review m5)", () => {
  const JS_HINT = 'This site builds its pages with JavaScript. Its server may answer 200 for every address and show "not found" with JavaScript. Google asks such sites to redirect in JavaScript to an address that answers 404, or to add noindex to the error page with JavaScript. Needle reads only the server\'s answer, so it can\'t see either.';

  it("an app shell (a script, almost no words) on a site whose own page is a shell too: JavaScript may handle it, warn, a low finding", () => {
    const c = classify(ans(200, { text: SHELL }), { pageRaw: SHELL_PAGE });
    expect(c).toMatchObject({ verdict: "soft404-js", kind: "warn", headline: "Missing pages answer 200; JavaScript may handle them", hint: JS_HINT });
    expect(findingOf(c)).toEqual(["soft-404", "low"]);
  });

  it("without this page's server answer, the probe alone decides", () => {
    expect(classify(ans(200, { text: SHELL }), { pageRaw: null }).verdict).toBe("soft404-js");
  });

  it("a short error page the server writes on a site whose pages it writes: a soft 404, not JavaScript", () => {
    const shortError = html('<h1>404</h1><p>This page could not be found.</p><script src="/_next/main.js"></script>');
    expect(classify(ans(200, { text: shortError }), { pageRaw: RICH_PAGE }).verdict).toBe("soft404");
  });

  it("a page without a script, or with real text, is no app shell", () => {
    expect(classify(ans(200, { text: html("<p>Oops</p>") }), { pageRaw: SHELL_PAGE }).verdict).toBe("soft404");
    expect(classify(ans(200, { text: html(`<p>${words(60)}</p><script src="/app.js"></script>`) }), { pageRaw: SHELL_PAGE }).verdict).toBe("soft404");
  });

  it("the limit is 20 words of the answer's server HTML: 19 is a shell, 20 is a page the server writes", () => {
    const answer = (n) => ans(200, { text: html(`<p>${words(n)}</p><script src="/app.js"></script>`) });
    expect(classify(answer(19), { pageRaw: SHELL_PAGE }).verdict).toBe("soft404-js");
    expect(classify(answer(20), { pageRaw: SHELL_PAGE }).verdict).toBe("soft404");
  });

  it("this page's own server HTML counts by its words alone: a short page without a script still lets the answer decide", () => {
    // The docs say so: this page's server HTML has fewer than 20 words, or the server check has no answer.
    expect(classify(ans(200, { text: SHELL }), { pageRaw: { wordCount: 19 } }).verdict).toBe("soft404-js");
    expect(classify(ans(200, { text: SHELL }), { pageRaw: { wordCount: 20 } }).verdict).toBe("soft404");
  });

  it("noindex in the shell still wins: Google won't index it", () => {
    expect(classify(ans(200, { text: SHELL.replace("<title>", '<meta name="robots" content="noindex"><title>') }), { pageRaw: SHELL_PAGE }).verdict).toBe("noindex");
  });
});

describe("checkMissingPage: one request on a click, same origin, through the tab", () => {
  /** A fetcher that records what it was asked and answers with answer(request). */
  const recorder = (answer) => {
    const asked = [];
    const fetcher = vi.fn(async (requests) => requests.map((r) => { asked.push(r); return answer(r); }));
    return { fetcher, asked };
  };

  it("asks the tab once for the made-up address, at most 256 KB, and says when it asked", async () => {
    const tab = recorder(() => ans(404));
    const r = await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, random: COUNTING, now: NOW, pageRaw: RICH_PAGE });
    expect(tab.asked).toEqual([{ url: PROBE, maxBytes: 256 * 1024 }]);
    expect(tab.fetcher).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ verdict: "ok", probeUrl: PROBE, at: NOW });
  });

  it("never throws when the tab can't be asked: it says the request couldn't be made", async () => {
    const r = await mp.checkMissingPage(PAGE, { inPage: async () => { throw new Error("The page didn't answer. Reload it, then try again."); }, random: COUNTING, now: NOW });
    expect(r).toMatchObject({ verdict: "no-answer", kind: "neutral", headline: "Needle could not make the request", hint: "The page didn't answer. Reload it, then try again.", requested: false, probeUrl: PROBE });
    await expect(mp.checkMissingPage("not a url", { inPage: async () => [] })).resolves.toMatchObject({ verdict: "no-answer", requested: false });
  });

  it("uses the extension page only when the tab couldn't follow a redirect", async () => {
    const tab = recorder(() => ans(404));
    const ext = recorder(() => ans(200));
    await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, extension: ext.fetcher, random: COUNTING, now: NOW });
    expect(ext.fetcher).not.toHaveBeenCalled();
  });

  it("a redirect to another site goes through the extension page when access was granted (m9)", async () => {
    // In the tab, a redirect to another site fails CORS: no answer.
    const tab = recorder(() => ({ ok: false, status: 0, url: PROBE, error: "Could not connect" }));
    const ext = recorder(() => ans(200, { url: "https://example.be/" }));
    const r = await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, extension: ext.fetcher, random: COUNTING, now: NOW, pageRaw: RICH_PAGE });
    expect(tab.asked).toEqual([{ url: PROBE, maxBytes: 256 * 1024 }]);
    expect(ext.asked).toEqual([{ url: PROBE, maxBytes: 256 * 1024 }]);
    expect(r).toMatchObject({ verdict: "redirect-home", finalUrl: "https://example.be/", probeUrl: PROBE });
    expect(findingOf(r)).toEqual(["soft-404-redirect", "medium"]);
  });

  it("the extension page's request sends no cookies, and an answer from the local network is dropped", async () => {
    const tab = recorder(() => ({ ok: false, status: 0, url: PROBE, error: "Could not connect" }));
    const fetch = vi.fn(async () => ({ ok: true, status: 200, url: "http://192.168.1.1/admin", redirected: true, type: "basic", body: null, headers: new Headers({ "content-type": "text/html" }), text: async () => "<p>router</p>" }));
    vi.stubGlobal("fetch", fetch);
    const r = await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, extension: extensionFetcher(), random: COUNTING, now: NOW });
    expect(fetch.mock.calls[0][0]).toBe(PROBE);
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "omit", redirect: "follow" });
    expect(r).toMatchObject({ verdict: "redirect-local", headline: "Missing pages redirect to a local-network address" });
    expect(JSON.stringify(r)).not.toContain("router");
  });

  it("without access, a second request in the tab tells a redirect from no answer (m9)", async () => {
    const tab = recorder((req) => (req.redirect === "manual" ? { ok: false, status: 0, url: PROBE, redirected: false, headers: {}, text: "", opaqueRedirect: true } : { ok: false, status: 0, url: PROBE, error: "Could not connect" }));
    const r = await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, random: COUNTING, now: NOW });
    expect(tab.asked).toEqual([{ url: PROBE, maxBytes: 256 * 1024 }, { url: PROBE, body: false, redirect: "manual" }]);
    expect(r).toMatchObject({ verdict: "redirect-hidden", needsAccess: true });
    // A network error stays no answer.
    const down = recorder((req) => ({ ok: false, status: 0, url: PROBE, error: "Could not connect", ...(req.redirect ? { redirected: false } : {}) }));
    expect(await mp.checkMissingPage(PAGE, { inPage: down.fetcher, random: COUNTING, now: NOW })).toMatchObject({ verdict: "no-answer", headline: "No answer: Could not connect" });
    expect(down.asked).toHaveLength(2);
  });

  it("the tab's own answer goes through the router too: one that ended in the local network is dropped, its text not kept", async () => {
    const tab = recorder(() => ({ ok: true, status: 200, url: "http://192.168.1.1/", redirected: true, headers: {}, text: "<p>router admin</p>" }));
    const r = await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, random: COUNTING, now: NOW });
    expect(r).toMatchObject({ verdict: "redirect-local", kind: "neutral", status: 0 });
    expect(JSON.stringify(r)).not.toContain("router admin");
    expect(JSON.stringify(r)).not.toContain("192.168");
  });

  it("asks once only when the tab's answer was a time-out or a refused redirect", async () => {
    for (const first of [{ ok: false, status: 0, url: PROBE, error: "Timed out" }, { ok: false, status: 0, url: PROBE, error: "redirected to a local-network address, not read", refused: "redirect" }]) {
      const tab = recorder(() => first);
      const ext = recorder(() => ans(200));
      await mp.checkMissingPage(PAGE, { inPage: tab.fetcher, extension: ext.fetcher, random: COUNTING, now: NOW });
      expect(tab.asked).toHaveLength(1);
      expect(ext.asked).toHaveLength(0);
    }
  });
});

describe("pageFetchAll: a redirect read as itself, for the missing-page check (m9)", () => {
  it("redirect: manual reaches fetch(), and an opaque redirect answers as one, not as an error", async () => {
    const fetch = vi.fn(async (url, init) => (init.redirect === "manual"
      ? { type: "opaqueredirect", ok: false, status: 0, url: "", redirected: false, body: null, headers: new Headers(), text: async () => "" }
      : new Response("<p>x</p>", { status: 200 })));
    vi.stubGlobal("fetch", fetch);
    const [manual, follow] = await pageFetchAll([{ url: PROBE, body: false, redirect: "manual" }, { url: PROBE }], 5000);
    expect(fetch.mock.calls.map((c) => c[1].redirect)).toEqual(["manual", "follow"]);
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
    expect(manual).toMatchObject({ ok: false, status: 0, url: PROBE, opaqueRedirect: true });
    expect(manual.error).toBeUndefined();
    expect(follow.opaqueRedirect).toBeUndefined();
  });

  it("any other redirect value follows, as before", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await pageFetchAll([{ url: PROBE, redirect: "error" }], 5000);
    expect(fetch.mock.calls[0][1].redirect).toBe("follow");
  });
});

describe("Fix this first: the three findings come only from the check, and a noindex page keeps them", () => {
  it("no finding without the check, or for an answer that is fine or neutral", () => {
    expect(findingOf(null)).toBeNull();
    for (const r of [ans(404), ans(410), ans(403), ans(429), ans(503), ans(200, { text: CHALLENGE }), ans(200, { headers: { "x-robots-tag": "noindex" } })]) expect(findingOf(classify(r))).toBeNull();
  });

  it("each finding's words: the address Needle asked for, where it ended, and Google's reason", () => {
    const at = (r) => collectFindings({ onpage: { url: PAGE, headings: [], images: [], links: { details: [] } }, tech: null, now: NOW, missingPage: { ...classify(r), probeUrl: PROBE, at: NOW } })
      .find((f) => f.area === "Technical" && /^(soft-404|missing-page)/.test(f.id));
    expect(at(ans(200))).toMatchObject({ id: "soft-404", title: "Missing pages answer HTTP 200 (soft 404)",
      why: "A made-up address on this site, /needle-404-check-0123456789ab, answered 200 without noindex. Google reports a page that says it doesn't exist but answers 200 as a soft 404.",
      fix: "Make the server answer 404 (or 410) for addresses that don't exist. On a site that routes with JavaScript, redirect to an address that answers 404, or add noindex to the error page." });
    expect(at(ans(200, { url: `${ORIGIN}/` }))).toMatchObject({ id: "soft-404-redirect", title: "Missing pages redirect to the home page",
      why: "A made-up address on this site, /needle-404-check-0123456789ab, redirects to https://www.example.be/. Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.",
      fix: "Answer 404 (or 410) for addresses that don't exist; redirect only pages that moved, to their new address." });
    expect(at(ans(204, { text: "" }))).toMatchObject({ id: "soft-404", title: "Missing pages answer HTTP 204 (soft 404)",
      why: "A made-up address on this site, /needle-404-check-0123456789ab, answered 204 without noindex. Google reports a page that says it doesn't exist but answers 204 as a soft 404." });
    expect(at(ans(200, { url: `${ORIGIN}/en/needle-404-check-0123456789ab` }))).toMatchObject({ id: "soft-404",
      why: "A made-up address on this site, /needle-404-check-0123456789ab, answered 200 without noindex. Google reports a page that says it doesn't exist but answers 200 as a soft 404." });
    expect(at(ans(500))).toMatchObject({ id: "missing-page-error", severity: "medium", title: "Missing pages answer HTTP 500",
      why: "A made-up address on this site, /needle-404-check-0123456789ab, answered 500. Google's crawlers temporarily slow down when a site answers with server errors (5xx).",
      fix: "Make the server answer 404 for addresses that don't exist." });
  });

  it("a redirect target from the server is cut, so a long address can't fill Fix this first", () => {
    const f = collectFindings({ onpage: { url: PAGE, headings: [], images: [], links: { details: [] } }, now: NOW,
      missingPage: { ...classify(ans(200, { url: `${ORIGIN}/zoeken/?q=${"a".repeat(5000)}` })), probeUrl: PROBE, at: NOW } }).find((x) => x.id === "soft-404-redirect");
    expect(f.why.length).toBeLessThan(600);
    expect(f.why).toContain("…");
  });

  it("they are about the whole site, so a noindex page keeps them in the list", () => {
    const list = collectFindings({ onpage: { url: PAGE, robots: "noindex", headings: [], images: [], links: { details: [] } }, now: NOW, missingPage: { ...classify(ans(200)), probeUrl: PROBE, at: NOW } });
    expect(list.map((f) => f.id)).toContain("soft-404");
    expect((list.leftOut || []).map((f) => f.id)).not.toContain("soft-404");
  });
});
