// @vitest-environment jsdom
// Step 22 of 1.1.0 (docs-schema review M10): Cloudflare's AI Crawl Control answers a blocked AI bot with
// HTTP 403 or 402, as the site chooses ("Ensure you have selected either 403 or 402.", its Manage AI crawlers
// page). The AI tab's note on a Cloudflare-managed robots.txt says so, not 403 alone. The server check comes
// from the cache, as in tests/popup-ai-products-1.1.0.test.js.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { analyzeTechnical } from "../lib/technical.js";
import { cacheKey, pageId } from "../lib/cache.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));

/** The demo site's server answers, as lib/page-fetch.js reports them. */
const fetcher = async (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

afterAll(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("the AI tab's note on a robots.txt Cloudflare manages says a blocked bot gets HTTP 403 or 402", async () => {
  const technical = await analyzeTechnical(FX.url, fetcher);
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  technical.robotsTxt.text = `# BEGIN Cloudflare Managed content\nUser-agent: GPTBot\nDisallow: /\n# END Cloudflare Managed Content\n\n${technical.robotsTxt.text}`;
  await loadPopup({ local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } } });

  const note = await vi.waitFor(() => {
    const n = [...document.querySelectorAll("#panel-ai .hint")].find((el) => /Cloudflare manages this robots\.txt/.test(el.textContent));
    if (!n) throw new Error("Cloudflare note not drawn");
    return n;
  }, { timeout: 3000 });
  expect(note.textContent).toBe("Cloudflare manages this robots.txt. Its AI Crawl Control may also block AI bots at the network level (HTTP 403 or 402), even ones allowed below. Check AI Crawl Control in the Cloudflare dashboard.");
});
