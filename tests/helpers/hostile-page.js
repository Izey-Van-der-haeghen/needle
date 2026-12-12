// A page whose every text is an HTML injection attempt, for the real popup (tests/helpers/popup-harness.js).
// Page text reaches the popup's innerHTML in many places; each must go through escapeHtml.
//
// A feature adds a file instead of editing this helper (tests/helpers/README.md, "The hostile page"):
//   tests/helpers/boxes/<feature>.js         export const boxes = ["<box id>", …]; export async function visit(kit)
//   tests/helpers/report-parts/<feature>.js  export function reportInput(kit): its fields of buildHtmlReport's input
// Either may also export onpage(kit): fields the tab's page gains, for the popup and the report alike.
// Fields merge into what is there; two files may not set the same field.
// Either may also add to the hostile server, for the popup and the report alike:
//   serve(pages, kit)  adds a page, or adds to one (a robots.txt group, a tag in the page); never takes an attempt away
//   fetch(url, kit)    the answer for an address (kit.answer(…)), or undefined; asked before the helper's own answers
// tests/popup-hostile-page.test.js stays the one test that visits everything.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { vi } from "vitest";
import { pageFetchAll as realPageFetchAll } from "../../lib/page-fetch.js";
import { buildHtmlReport } from "../../lib/export.js";
import { analyzeAIAccess, analyzeEEAT, analyzeCitability, aiReadinessScore } from "../../lib/geo.js";
import { analyzeTechnical } from "../../lib/technical.js";
import { collectFindings } from "../../lib/findings.js";
import { aiProductVerdicts } from "../../lib/ai-verdict.js";
import { readUsagePrefs } from "../../lib/ai-prefs.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));

/** Shown as text, the marker is harmless; parsed as HTML, it makes an element with this attribute. */
export const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
/** The same attempt without spaces, for values that are cut at the first space (a robots.txt line). */
const PAYLOAD_NO_SPACE = `"'><b/${MARK}>`;
/**
 * A Sitemap: value the URL parser keeps as written. An address whose scheme is not http(s) has an opaque
 * path, where < > " and ' are not percent-encoded: new URL('x:"<b>').pathname is '"<b>'.
 */
const RAW_SITEMAP = `x:${PAYLOAD_NO_SPACE}`;

/** Every string gets the payload: in front of text, in the query of an address. Keys stay as they are. */
function hostile(v) {
  if (typeof v === "string") return /^https?:\/\//.test(v) ? `${v}${v.includes("?") ? "&" : "?"}q=${PAYLOAD}` : `${PAYLOAD}${v}`;
  if (Array.isArray(v)) return v.map(hostile);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, hostile(x)]));
  return v;
}

const escapeXml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s) => escapeXml(s).replace(/"/g, "&quot;");
const SITE = new URL(FX.url).origin;

/** What the server answers for the page, robots.txt and the sitemap: injection attempts in every text. */
function hostilePages() {
  const pages = {};
  for (const [url, p] of Object.entries(FX.pages)) {
    const headers = Object.fromEntries(Object.entries(p.headers).map(([k, v]) => [k, k === "content-type" ? v : `${v} ${PAYLOAD}`]));
    let text = p.text;
    const sitemap = url.replace("robots.txt", "sitemap.xml");
    // The first sitemap named is the one the sitemap check reads first, and finds the page in.
    if (url.endsWith("robots.txt")) text = `Sitemap: ${sitemap}?q=${PAYLOAD_NO_SPACE}\nUser-agent: ${PAYLOAD}\nDisallow: /${PAYLOAD}\n\n${text}\nSitemap: ${sitemap}?q=${PAYLOAD}\nSitemap: ${RAW_SITEMAP}\n`;
    else if (url.endsWith("sitemap.xml")) text = text.replace(/<loc>([^<]*)<\/loc>/g, (_, loc) => `<loc>${loc}?q=${escapeXml(PAYLOAD)}</loc>`)
      .replace("</urlset>", `  <url><loc>${FX.url}</loc></url>\n</urlset>`);
    else text = text.replace(/<title>([^<]*)<\/title>/i, (_, t) => `<title>${escapeXml(PAYLOAD)}${t}</title>`)
      .replace(/<h1([^>]*)>/i, (m) => `${m}${escapeXml(PAYLOAD)}`);
    pages[url] = { ...p, headers: { ...headers, "x-robots-tag": `noarchive ${PAYLOAD}` }, text };
  }
  return pages;
}

/**
 * The tab's page as content.js reads it, plus an hreflang alternate the URL parser keeps as written,
 * plus the fields each registration's onpage(kit) adds.
 */
function hostileOnpage(regs = REGISTRATIONS) {
  const onpage = hostile(FX.onpage);
  onpage.hreflang.push({ lang: "de", href: `javascript:${PAYLOAD}` });
  return mergeRegistered(onpage, regs.filter((r) => r.onpage).map((r) => [r.file, r.onpage(KIT)]), "page");
}

/**
 * Merge each registration's fields into base, field by field: a value replaces what base has there, and
 * an object goes on merging into the object in base. Two registrations setting the same field throw,
 * because one would hide the other's hostile input.
 * @param {Object} base - changed in place, and returned
 * @param {Array<[string, Object]>} parts - [file, fields] per registration
 * @param {string} what - what base is, for the error ("report", "page")
 */
function mergeRegistered(base, parts, what) {
  const setBy = new Map(); // a field's path → the file that set it
  // Plain objects merge; anything else (a string, an array, a Date, null) is one field's value.
  const isObject = (v) => v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
  const merge = (into, fields, file, at) => {
    for (const [k, v] of Object.entries(fields)) {
      const where = [...at, k].join(".");
      if (isObject(v) && (isObject(into[k]) || into[k] == null)) {
        if (into[k] == null) into[k] = {};
        merge(into[k], v, file, [...at, k]);
        continue;
      }
      for (const [field, other] of setBy) {
        if (other !== file && (field === where || field.startsWith(`${where}.`) || where.startsWith(`${field}.`))) {
          throw new Error(`${file} sets the ${what}'s ${where}, which ${other} sets already${field === where ? "" : ` (${field})`}`);
        }
      }
      setBy.set(where, file);
      into[k] = v;
    }
  };
  for (const [file, fields] of parts) merge(base, fields, file, []);
  return base;
}

/** Pages pressed buttons load from other sites: an hreflang alternate and a competitor for Compare. */
const ALTERNATE = `<!doctype html><html lang="${escapeAttr(PAYLOAD)}"><head><title>${escapeXml(PAYLOAD)}</title>
  <link rel="canonical" href="${escapeAttr(`${SITE}/elsewhere/?q=${PAYLOAD}`)}">
  <meta name="robots" content="${escapeAttr(`index ${PAYLOAD}`)}">
  <link rel="alternate" hreflang="${escapeAttr(PAYLOAD)}" href="${escapeAttr(`${FX.url}?q=${PAYLOAD}`)}">
  </head><body><h1>${escapeXml(PAYLOAD)}</h1></body></html>`;
const COMPETITOR = "https://www.rival.example/";
const COMPETITOR_PAGE = `<!doctype html><html lang="${escapeAttr(PAYLOAD)}"><head><title>${escapeXml(PAYLOAD)} Rival Bikes</title>
  <meta name="description" content="${escapeAttr(`${PAYLOAD} Bike repairs while you wait.`)}">
  <meta name="robots" content="${escapeAttr(PAYLOAD)}">
  <link rel="canonical" href="${escapeAttr(`${COMPETITOR}?q=${PAYLOAD}`)}">
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": [`${PAYLOAD}LocalBusiness`], name: PAYLOAD }).replace(/</g, "\\u003c")}</script>
  </head><body><h1>${escapeXml(PAYLOAD)} Rival</h1><h2>${escapeXml(PAYLOAD)}</h2><p>${escapeXml(PAYLOAD)} We fix bikes.</p>
  <img src="/a.jpg"></body></html>`;

/** An answer as fetch() gives it: the final address, the text, and its status, headers and redirect. */
function answer(url, text, { status = 200, headers = {}, redirected = false } = {}) {
  return { ok: status >= 200 && status < 300, status, url, redirected, body: null,
    headers: new Headers({ "content-type": "text/html; charset=utf-8", ...headers }), text: async () => text };
}

/**
 * The answer a registration's fetch(url, kit) gives for an address, or undefined when none answers it.
 * Two answering the same address throw, because one would hide the other's.
 */
function registeredAnswer(url, regs) {
  let by;
  let found;
  for (const r of regs) {
    const a = r.fetch?.(url, KIT);
    if (a === undefined) continue;
    if (typeof a?.then === "function") throw new Error(`${r.file}'s fetch() answers ${url} with a promise: give the answer itself`);
    if (by) throw new Error(`${r.file} answers ${url}, which ${by} answers already`);
    [by, found] = [r.file, a];
  }
  return found;
}

/**
 * fetch() for the checks the popup runs itself: the hreflang alternates, the http/https/www versions,
 * Compare, and what each registration's fetch(url, kit) answers. Use it with vi.stubGlobal("fetch", hostileFetch).
 * Nothing leaves the test.
 */
export async function hostileFetch(url) {
  // A file the server sends compressed: real gzip bytes, for the real pageFetchAll to unpack.
  const gz = packed[String(url).replace(/\?.*$/, "")];
  if (gz) return new Response(gz, { status: 200, headers: { "content-type": "application/x-gzip" } });
  // Chrome's own error, as for an address fetch() can't load (javascript:, or a version that doesn't answer).
  if (!/^https?:/.test(url) || url === "http://riverside-bikes.example/") throw new TypeError("Failed to fetch");
  const registered = registeredAnswer(String(url), active ?? REGISTRATIONS);
  if (registered !== undefined) return registered;
  // The home page versions all end on one address with the attempt in its query.
  if (/^https?:\/\/(www\.)?riverside-bikes\.example\/$/.test(url)) return answer(`${SITE}/?q=${PAYLOAD}`, "");
  // An alternate redirects, points its canonical elsewhere, and links back with the attempt everywhere.
  if (url.startsWith(SITE)) return answer(`${url}&r=${PAYLOAD}`, ALTERNATE, { headers: { "x-robots-tag": `noarchive ${PAYLOAD}` } });
  if (url === COMPETITOR) return answer(url, COMPETITOR_PAGE);
  return { ok: false, status: 404, url, body: null, headers: new Headers({ "content-type": "text/html" }), text: async () => "" };
}

/** History as the popup stores it, with page titles and addresses from hostile pages. */
function hostileHistory() {
  const hour = 3600 * 1000;
  return [
    { url: new URL(`https://www.other.example/${PAYLOAD}`).href, title: `${PAYLOAD}Other page`, verdict: "warn", healthScore: 72, previousScore: 80, ts: Date.now() - hour },
    { url: `https://www.third.example/?q=${encodeURIComponent(PAYLOAD)}`, title: PAYLOAD, verdict: "bad", healthScore: null, previousScore: null, ts: Date.now() - 40 * 24 * hour }
  ];
}

/** What the hostile server answers now: set by hostileOptions(), changed by refreshWithOnlyRawSitemap(). */
let served = {};
/** Files it sends as gzip bytes, by address without the query: set by refreshWithOnlyGzipSitemap(). */
let packed = {};
/** The registrations hostileFetch asks: set by hostileOptions(); the folders' until then. */
let active;

/**
 * The hostile server's pages: hostilePages(), plus what each registration's serve(pages, kit) adds, in
 * file order. A registration adds a page or adds to one, and never takes an attempt away: that would
 * hide the helper's hostile input, or another registration's.
 */
function servedPages(regs) {
  const pages = hostilePages();
  const servedBy = {}; // an address a registration added → its file
  const attempts = (p) => (p ? [p.text, ...Object.values(p.headers || {})].join("\n").split(MARK).length - 1 : 0);
  for (const r of regs.filter((x) => x.serve)) {
    const before = Object.fromEntries(Object.entries(pages).map(([u, p]) => [u, attempts(p)]));
    r.serve(pages, KIT);
    for (const u of new Set([...Object.keys(before), ...Object.keys(pages)])) {
      if (!(u in before)) {
        if (!attempts(pages[u])) throw new Error(`${r.file} serves ${u} without an attempt in it`);
        servedBy[u] = r.file;
      } else if (attempts(pages[u]) < before[u]) {
        throw new Error(`${r.file} takes an attempt away from ${u}, which ${servedBy[u] || "the helper"} serves`);
      }
    }
  }
  return pages;
}

/**
 * lib/page-fetch.js's pageFetchAll run the way Chrome runs it, from its source in a scope of its own,
 * with fetchImpl as its fetch(): the real reading of an answer, never the global fetch().
 */
const realPageFetchAllWith = (fetchImpl) => new Function("fetch", `return (${realPageFetchAll});`)(fetchImpl);

/**
 * The tab's pageFetchAll (lib/page-fetch.js), answered from a set of served pages. An address a
 * registration's fetch(url, kit) answers goes through the real pageFetchAll, with that answer.
 */
const pageFetchAllFrom = (pages, regs) => (requests) => Promise.all((requests || []).map(async (r) => {
  // A compressed file goes through the real pageFetchAll, with fetch() serving its gzip bytes (hostileFetch).
  if (packed[r.url.replace(/\?.*$/, "")]) return (await realPageFetchAll([r], 20000))[0];
  // Chrome's fetch() refuses a scheme other than http(s): no answer, as lib/page-fetch.js reports it.
  if (!/^https?:/.test(r.url)) return { ok: false, status: 0, url: r.url, error: "Could not connect" };
  const registered = registeredAnswer(r.url, regs);
  if (registered !== undefined) return (await realPageFetchAllWith(async () => registered)([r], 20000))[0];
  const p = pages[r.url.replace(/\?.*$/, "")] || pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
}));

/**
 * Options for loadPopup: the hostile page in the tab and on the server, hostile history, access to websites.
 * @param {Array} [regs] - the registrations whose onpage(kit), serve(pages, kit) and fetch(url, kit) count;
 *   a test may pass its own
 */
export function hostileOptions(regs = REGISTRATIONS) {
  served = servedPages(regs);
  packed = {};
  active = regs;
  const pageFetchAll = (requests) => pageFetchAllFrom(served, regs)(requests);
  return {
    allSites: true,
    local: { history: hostileHistory() },
    onpage: hostileOnpage(regs),
    tabHandlers: { GET_RENDERED: () => hostile(FX.rendered), GET_MAIN_TEXT: () => hostile(FX.main) },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? await pageFetchAll(args?.[0]) : undefined }]
  };
}

/** Every feature's registration in a folder next to this file, by file name, each with its `file`. */
async function registrations(folder) {
  const dir = path.join(HERE, folder);
  const files = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
  return Promise.all(files.map(async (file) => ({ file, ...(await import(pathToFileURL(path.join(dir, file)).href)) })));
}
/** Result boxes of features: [{file, boxes, visit(kit), onpage?(kit)}]. */
export const BOX_REGISTRATIONS = await registrations("boxes");
/** Hostile report input of features: [{file, reportInput(kit), onpage?(kit)}]. */
export const REPORT_PART_REGISTRATIONS = await registrations("report-parts");
const REGISTRATIONS = [...BOX_REGISTRATIONS.map((r) => ({ ...r, file: `boxes/${r.file}` })),
  ...REPORT_PART_REGISTRATIONS.map((r) => ({ ...r, file: `report-parts/${r.file}` }))];

/** The boxes the pressed buttons fill, each with page text from a hostile source. */
export const RESULT_BOXES = ["history-list", "kw-result", "hreflang-cluster", "sitemap-result", "variants-result", ...BOX_REGISTRATIONS.flatMap((r) => r.boxes)];

/** Wait until a check has drawn its result; with escaping broken the result may look odd, so only its structure counts. */
const drawn = (id, selector = "*") => vi.waitFor(() => {
  const box = document.getElementById(id);
  if (!box?.querySelector(selector) || box.querySelector(".loading")) throw new Error(`${id} not drawn`);
}, { timeout: 3000 });

/**
 * What a registration gets: the attempts, the hostile copy of any value, the demo fixture, drawn(), and for
 * the server answer(url, text, {status, headers, redirected}), escapeXml and escapeAttr.
 */
const KIT = { PAYLOAD, PAYLOAD_NO_SPACE, hostile, FX, SITE, COMPETITOR, drawn, answer, escapeXml, escapeAttr };

/**
 * Open every tab and every fold, so each renderer has run with the hostile data; then open History,
 * press every check button (the keyword check with the attempt as the phrase) and let each box
 * registration fill its boxes (Compare against a hostile competitor, …). Needs hostileOptions() and hostileFetch.
 */
export async function visitEverything() {
  const settle = () => new Promise((r) => setTimeout(r, 30));
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    tab.click();
    await settle();
    document.querySelectorAll("details").forEach((d) => { d.open = true; d.dispatchEvent(new Event("toggle")); });
    await settle();
  }

  document.getElementById("open-history").click();
  await drawn("history-list", ".history-item");
  document.getElementById("close-history").click();

  document.getElementById("kw-input").value = PAYLOAD;
  document.querySelectorAll('button[id$="-check"]').forEach((b) => b.click());
  await drawn("kw-result");
  await drawn("hreflang-cluster", "table");
  await drawn("sitemap-result");
  await drawn("variants-result", "table");

  for (const r of BOX_REGISTRATIONS) await r.visit(KIT);
}

/**
 * The site changes its robots.txt to name one sitemap only: RAW_SITEMAP, which the server check can't read
 * and shows by its path. Press Refresh in the Technical tab and wait until every check of the new audit
 * has answered (the report button is back). Run it after visitEverything(): Refresh empties the result boxes.
 */
export async function refreshWithOnlyRawSitemap() {
  const robotsUrl = Object.keys(served).find((u) => u.endsWith("robots.txt"));
  served[robotsUrl] = { ...served[robotsUrl], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${RAW_SITEMAP}\n` };
  document.querySelector('#panel-technical [data-refresh="onpage"]').click();
  await vi.waitFor(() => {
    if (!document.querySelector("#panel-technical pre.code")?.textContent.includes(`Sitemap: ${RAW_SITEMAP}`)) throw new Error("new robots.txt not drawn");
    if (document.getElementById("export-audit-header").hidden) throw new Error("audit not finished");
  }, { timeout: 3000 });
}

/**
 * The site's robots.txt names one sitemap only: a sitemap index compressed with gzip, whose <loc> names the
 * site's sitemap with the attempt in its query. Its real gzip bytes go through the real pageFetchAll, so the
 * attempt can reach the popup only if Needle unpacked the file (release-technical review M9). Press Refresh
 * in the Technical tab and wait until every check of the new audit has answered.
 * @returns {Promise<{index: string, child: string}>}
 */
export async function refreshWithOnlyGzipSitemap() {
  const robotsUrl = Object.keys(served).find((u) => u.endsWith("robots.txt"));
  const index = `${SITE}/sitemap-index.xml.gz`;
  const child = `${SITE}/sitemap.xml?q=${PAYLOAD}`;
  packed[index] = gzipSync(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex><sitemap><loc>${escapeXml(child)}</loc></sitemap></sitemapindex>`);
  served[robotsUrl] = { ...served[robotsUrl], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${index}\n` };
  document.querySelector('#panel-technical [data-refresh="onpage"]').click();
  await vi.waitFor(() => {
    if (!document.querySelector("#panel-technical pre.code")?.textContent.includes(`Sitemap: ${index}`)) throw new Error("new robots.txt not drawn");
    if (document.getElementById("export-audit-header").hidden) throw new Error("audit not finished");
  }, { timeout: 3000 });
  return { index, child };
}

/** The Technical tab's Sitemap card. */
export const sitemapCard = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Sitemap");

/** Elements the page text made: there must be none. */
export const injected = () => [...document.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

const NOW = new Date(2026, 11, 11, 12);

/**
 * Needle's downloadable HTML report for the hostile page, parsed: its own escaping, outside the popup.
 * Every section is drawn: Fix this first, On-page, AI (with the product verdicts and usage preferences)
 * and Technical from the hostile page and server (the server check runs as the popup runs it, on the
 * server the popup gets), and the fields each report-parts registration merges in.
 * @param {Array} [regs] - the registrations; a test may pass its own
 * @returns {Promise<Document>}
 */
export async function hostileReport(regs = REGISTRATIONS) {
  const onpage = hostileOnpage(regs);
  const pages = servedPages(regs);
  const robots = pages[Object.keys(FX.pages).find((u) => u.endsWith("robots.txt"))].text;
  // The page's path and query, as robots.txt reads it (popup.js, robotsPath).
  const { pathname, search } = new URL(FX.url);
  const pagePath = pathname + search;
  const aiAccess = analyzeAIAccess({ text: robots }, pagePath);
  const eeat = analyzeEEAT(onpage);
  const citability = analyzeCitability(onpage);
  const geo = { aiAccess, eeat, citability, llmsTxt: { summary: { ok: false }, full: { ok: false } }, score: aiReadinessScore(aiAccess, eeat, citability) };
  const technical = await analyzeTechnical(FX.url, pageFetchAllFrom(pages, regs));
  const input = { url: onpage.url, onpage, technical, geo, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null, now: NOW };
  mergeRegistered(input, regs.filter((r) => r.reportInput).map((r) => [r.file, r.reportInput(KIT)]), "report");
  // The AI tab's usage preferences and product verdicts, as the popup draws them from the same server
  // (unless a registration gives its own). One day for them and Fix this first: the report's own.
  input.geo.prefs ??= readUsagePrefs(input.technical?.robotsTxt || null, pagePath);
  input.geo.verdicts ??= aiProductVerdicts({ onpage: input.onpage, tech: input.technical, aiAccess: input.geo.aiAccess, path: pagePath, prefs: input.geo.prefs, now: input.now });
  // Fix this first, from what the report shows (unless a registration gives its own list).
  input.findings ??= collectFindings({ onpage: input.onpage, tech: input.technical, geo: input.geo, rendered: hostile(FX.rendered), now: input.now });
  return new DOMParser().parseFromString(buildHtmlReport(input), "text/html");
}
