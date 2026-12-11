// @vitest-environment jsdom
// Step 13 of 1.1.0 (X18): a compressed sitemap from a hostile site, through the real pageFetchAll (review M9).
// The site's robots.txt names one gzip sitemap index, sent as real gzip bytes; the index names a sitemap whose
// address carries an injection attempt. The attempt reaches the popup only after Needle unpacked the file,
// and it must arrive as text. tests/popup-hostile-page.test.js covers the rest of the popup.
import { it, expect, vi, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, refreshWithOnlyGzipSitemap, sitemapCard, injected, MARK } from "./helpers/hostile-page.js";

afterAll(() => vi.unstubAllGlobals());

it("unpacks a hostile gzip sitemap and shows what it names as text", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  await loadPopup({ ...hostileOptions(), activeTab: "technical" });
  await vi.waitFor(() => expect(document.querySelector("#panel-technical [data-refresh]")).toBeTruthy(), { timeout: 3000 });
  await refreshWithOnlyGzipSitemap();

  // The server check read the index: valid, compressed, one sitemap in it.
  const rows = [...sitemapCard().querySelectorAll(".row")].map((r) => [r.querySelector(".k").textContent, r.querySelector(".v").textContent.replace(/\s+/g, " ").trim()]);
  expect(rows).toEqual([["/sitemap-index.xml.gz", "✓valid compressed (.gz)"], ["Sitemaps in this index", "1"]]);

  // The check follows the index into the sitemap it names, and finds the page there.
  document.getElementById("sitemap-check").click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toMatch(/listed/), { timeout: 3000 });
  const result = document.getElementById("sitemap-result");
  expect(result.textContent).toContain("listed in");
  expect(result.textContent).toContain(MARK);
  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
});
