// @vitest-environment jsdom
// Step 4 of 1.1.0 in the real popup (tests/ai-verdict-1.1.0.test.js has the rules): the AI tab opens with
// "Can AI products use this page?", one row per product with its verdict as a word and a symbol. The
// page's own texts (a robots.txt rule, a bingbot meta value) arrive as text. The server check comes from
// the cache, as in tests/bing-copilot-popup-1.1.0.test.js, so a rule can carry anything. The popup opens
// on the On-page tab: the card, drawn in the hidden AI tab, announces nothing. The downloaded report
// carries the same verdicts. Timers are fake but move with the clock, so the waits take no real time.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { analyzeTechnical } from "../lib/technical.js";
import { cacheKey, pageId } from "../lib/cache.js";
import { AI_PRODUCTS_ANNOUNCE_MS } from "../lib/views/ai-products.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const ORDER = ["Google AI Overviews and AI Mode", "Gemini apps", "ChatGPT search", "Claude", "Perplexity", "Microsoft Copilot",
  "Apple (Siri, Spotlight, Safari)", "Meta AI", "DuckDuckGo DuckAssist", "Amazon (Alexa)"];

/** The demo site's server answers, as lib/page-fetch.js reports them. */
const fetcher = async (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const said = () => document.getElementById("sr-status").textContent;
/** A tag as a screen reader reads it: its word, without the aria-hidden symbol. */
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };

afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** The text of the report the popup downloads: download() makes a Blob URL and clicks a link to it. */
async function downloadedReport() {
  let blob = null;
  URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  // The report's fonts are read from the extension; here they are missing, as offline.
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  document.getElementById("export-audit-header").click();
  await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
  return new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
}

it("opens the AI tab with one verdict per product, page text as text; the hidden card announces nothing; the report has the same", async () => {
  const technical = await analyzeTechnical(FX.url, fetcher);
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  technical.robotsTxt.text = `User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: Claude-SearchBot\nDisallow: /\n\n${technical.robotsTxt.text}`;
  technical.robotsTxt.pathAllowed = { allowed: false, rule: `Disallow: /${PAYLOAD}` };
  technical.robotsTxt.bingAllowed = { allowed: false, rule: `Disallow: /${PAYLOAD}` };
  await loadPopup({
    onpage: { robots: `bingbot: noindex ${PAYLOAD}` },
    local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } }
  });

  const card = await vi.waitFor(() => {
    const c = document.getElementById("ai-products-card");
    if (!c) throw new Error("AI products card not drawn");
    return c;
  }, { timeout: 3000 });
  // First in the AI tab, above "AI search readiness".
  const panel = document.getElementById("panel-ai");
  expect(panel.firstElementChild.id).toBe("ai-products-slot");
  expect(panel.firstElementChild.contains(card)).toBe(true);
  expect([...panel.querySelectorAll(".card > h2")].map((h) => h.textContent.trim().split(/\s{2,}|\d/)[0].trim())[0]).toBe("Can AI products use this page?");

  const rows = [...card.querySelectorAll("ul.verdict-list > li")];
  expect(rows.map((li) => li.querySelector(".product-name").textContent)).toEqual(ORDER);
  const status = Object.fromEntries(rows.map((li) => [li.querySelector(".product-name").textContent, li.querySelector(".tag").textContent]));
  // ✗ kept out: Googlebot and Bingbot blocked (Gemini draws on Google's index), OAI-SearchBot blocked; ! limited: Claude-SearchBot;
  // unknown, without a symbol: Amazon, which says nothing for a file that names neither it nor an allowed search bot.
  expect(status).toEqual({ "Google AI Overviews and AI Mode": "✗kept out", "Gemini apps": "✗kept out", "ChatGPT search": "✗kept out",
    Claude: "!limited", Perplexity: "✓may use", "Microsoft Copilot": "✗kept out", "Apple (Siri, Spotlight, Safari)": "✓may use",
    "Meta AI": "✓may use", "DuckDuckGo DuckAssist": "✓may use", "Amazon (Alexa)": "unknown" });
  expect([...card.querySelectorAll(".verdict-counts .tag")].map(word)).toEqual(["4 may use", "1 limited", "4 kept out", "1 unknown"]);

  // The site's own rule, drawn as text in Google's, Gemini's and Copilot's reasons.
  const google = rows[0].querySelector(".product-why").textContent;
  expect(google).toBe(`robots.txt blocks Googlebot (Disallow: /${PAYLOAD}).`);
  expect(rows[5].textContent).toContain(`robots.txt blocks Bingbot (Disallow: /${PAYLOAD}).`);
  // Bingbot can't read the page, so its noindex is no reason; the card says why.
  expect(rows[5].textContent).not.toContain("noindex: Bing leaves the page out of its index.");
  expect(card.textContent).toContain("robots.txt blocks Bingbot, so Bing never sees the noindex.");
  expect([...document.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120))).toEqual([]);

  // The sources fold is closed: one Tab stop for its ten vendors' pages.
  const fold = card.querySelector("details#ai-products-sources");
  expect(fold.open).toBe(false);
  expect(fold.querySelectorAll("a[target='_blank'][rel='noopener noreferrer']").length).toBeGreaterThanOrEqual(10);

  // Drawn while the On-page tab is on screen: no announcement about it, after the delay it would use.
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  await vi.advanceTimersByTimeAsync(AI_PRODUCTS_ANNOUNCE_MS + 300);
  expect(said()).not.toMatch(/Can AI products/);

  // The downloaded report: the same ten rows, words and counts, and the site's rule as text.
  await vi.waitFor(() => expect(document.getElementById("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  const report = new DOMParser().parseFromString(await downloadedReport(), "text/html");
  const table = report.querySelector("#ai table.ai-products");
  expect(table).not.toBeNull();
  expect([...table.querySelectorAll("th")].map((th) => th.textContent)).toEqual(ORDER);
  expect([...table.querySelectorAll("td .tag")].map(word)).toEqual(rows.map((li) => word(li.querySelector(".tag"))));
  expect([...report.querySelectorAll("#ai .ai-products-counts .tag")].map(word)).toEqual(["4 may use", "1 limited", "4 kept out", "1 unknown"]);
  expect(table.textContent).toContain(`robots.txt blocks Googlebot (Disallow: /${PAYLOAD}).`);
  expect([...report.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
});
