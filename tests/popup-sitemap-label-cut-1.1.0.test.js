// @vitest-environment jsdom
// Review of the R-D-1 fix (17 December 2026), P3: the Sitemap card itself, drawn from a server check whose sitemap
// address is a million characters long (a hostile robots.txt), names its path cut at 200 characters with "…"
// (lib/technical.js sitemapLabel). tests/sitemap-label-limit-1.1.0.test.js covers the report and Fix this first.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { analyzeTechnical } from "../lib/technical.js";
import { cacheKey, pageId } from "../lib/cache.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const fetcher = async (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

// One popup per test file (tests/helpers/popup-harness.js).
it("names a sitemap path longer than 200 characters cut with …", async () => {
  const technical = await analyzeTechnical(FX.url, fetcher);
  technical.sitemap = { ok: false, status: 431, url: new URL(`/${"ab".repeat(250000)}.xml`, FX.url).href, reason: "HTTP 431" };
  await loadPopup({ activeTab: "technical", local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } } });
  const card = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Sitemap");
  await vi.waitFor(() => expect(card()).toBeTruthy());
  const label = card().querySelector(".row .k").textContent;
  expect([...label].length).toBe(200);
  expect(label.startsWith("/abab")).toBe(true);
  expect(label.endsWith("…")).toBe(true);
});
