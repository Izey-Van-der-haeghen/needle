// @vitest-environment jsdom
// Final check of 1.1.0, QB-1, in the popup: the Technical tab's Sitemap row names a robots.txt Sitemap line that
// isn't a full address as the site wrote it, with why it can't be used as a warning, instead of "/sitemap.xml: not
// found". The line is page text: a hostile one stays text. lib/technical.js readSitemaps gives `line`; the way
// from robots.txt is in tests/sitemap-robots-line-1.1.0.test.js.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { analyzeTechnical } from "../lib/technical.js";
import { cacheKey, pageId } from "../lib/cache.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const MARK = "data-needle-xss";
const fetcher = async (requests) => requests.map((r) => {
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

/** The Sitemap card's first row, drawn from a cached server check whose sitemap is `sitemap`. */
async function sitemapRow(sitemap) {
  const technical = await analyzeTechnical(FX.url, fetcher);
  technical.sitemap = sitemap;
  await loadPopup({ activeTab: "technical", local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } } });
  const card = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Sitemap");
  await vi.waitFor(() => expect(card()).toBeTruthy());
  return card().querySelector(".row");
}

// One popup per test file (tests/helpers/popup-harness.js): one row, with a line that is a path and hostile text.
it("names a line that isn't a full address as written, as text, with why it can't be used as a warning", async () => {
  const line = `/"'><b/${MARK}><img/src=x>.xml`;
  const row = await sitemapRow({ ok: false, status: 0, url: new URL(line, FX.url).href, line, reason: "not a full address in robots.txt" });
  expect(row.querySelector(".k").textContent).toBe(line);
  expect(row.querySelector(".tag.warn").textContent).toContain("not a full address in robots.txt");
  expect([...document.querySelectorAll(`[${MARK}], img[src="x"]`)].map((el) => el.outerHTML)).toEqual([]);
});
