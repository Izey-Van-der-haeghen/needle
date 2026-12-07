// @vitest-environment jsdom
// Step 0 of 1.1.0 in the real popup (tests/bing-copilot-1.1.0.test.js has the rules themselves): the
// Technical tab's Bingbot row and dated Microsoft Copilot row, and Fix this first on the day the popup
// opens. The page's own texts (a robots.txt rule, a bingbot meta value) arrive as text. The server check
// comes from the cache, as in tests/aikido-popup-sitemap-row.test.js, so the rule can carry anything.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { analyzeTechnical } from "../lib/technical.js";
import { cacheKey, pageId } from "../lib/cache.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;

/** The demo site's server answers, as lib/page-fetch.js reports them. */
const fetcher = async (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

afterAll(() => vi.useRealTimers());

it("on 2 March 2027: Bingbot's row, Copilot's retired note, and Fix this first dated by the popup's clock", async () => {
  // Only Date is faked: the popup's own timers run as usual.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
  const technical = await analyzeTechnical(FX.url, fetcher);
  technical.headers["x-robots-tag"] = "noarchive";
  technical.robotsTxt.bingAllowed = { allowed: false, rule: `Disallow: /${PAYLOAD}` };
  await loadPopup({
    activeTab: "technical",
    onpage: { robots: `bingbot: noindex ${PAYLOAD}` },
    local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } }
  });

  const card = (title) => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === title);
  const rowOf = (c, label) => [...c.querySelectorAll(".row")].find((r) => r.querySelector(".k")?.textContent === label);
  await vi.waitFor(() => expect(card("robots.txt")).toBeTruthy(), { timeout: 3000 });

  // robots.txt: Bingbot's verdict next to Googlebot's, its rule drawn as text.
  const bing = rowOf(card("robots.txt"), "This URL for Bingbot");
  expect(bing).toBeTruthy();
  expect(bing.querySelector(".tag.bad")?.textContent).toBe("✗blocked");
  expect(bing.querySelector(".v").textContent).toContain(`Disallow: /${PAYLOAD}`);

  // Snippet and AI controls: noarchive is no longer read for Copilot after 1 March 2027.
  const copilot = rowOf(card("Snippet and AI controls"), "Microsoft Copilot");
  expect(copilot).toBeTruthy();
  expect(copilot.textContent).not.toContain("left out of answers");
  expect(copilot.textContent).toContain("Bing stopped reading noarchive and nocache for Copilot after 1 March 2027.");

  // Fix this first, built with today's date: copilot-legacy, not "Kept out"; both Bing findings, page text as text.
  await vi.waitFor(() => expect(document.querySelector('[data-fid="robots-blocked-bing"]')).toBeTruthy(), { timeout: 3000 });
  // The low ones may be past the first 8.
  document.getElementById("findings-more")?.click();
  await vi.waitFor(() => expect(document.querySelector('[data-fid="copilot-legacy"]')).toBeTruthy(), { timeout: 3000 });
  expect(document.getElementById("ft-copilot-legacy")?.textContent).toBe("noarchive no longer keeps this page out of Copilot");
  expect(document.getElementById("ft-copilot-noarchive")).toBeNull();
  expect(document.querySelector('[data-fid="robots-blocked-bing"]').textContent).toContain(`Disallow: /${PAYLOAD}`);
  expect(document.querySelector('[data-fid="noindex-bing"]').textContent).toContain(PAYLOAD);
  expect([...document.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
});
