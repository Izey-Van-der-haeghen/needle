// @vitest-environment jsdom
// Browser recheck of 1f8c7c4 (17 December 2026), R-1F-1: once a row's label wraps anywhere (R-D-2), a sitemap path that
// ran a few pixels past its column broke at its last letter, such as bbc.com's "/afrique/sitemap.xm" + "l" at 360 px.
// The Sitemap card's path offers a break after each "/", so it wraps at a slash first ("/afrique/" + "sitemap.xml") and
// breaks inside a part only when that part is wider than the column. The text stays the path as written.
// R-E-1 (the recheck of ee1c7b5): a break after the leading "/" left it alone on a line ("/" + "sitemap_index.xml.g" +
// "z"), and a long part without a break ended in 1-2 letters. Measured as K4 (recheck/r-e-1-candidates): no break after
// the leading "/", one after each "_", and text-wrap: pretty on the label (tests/fix-style-css.test.js).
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
it("offers a line break after each / but the first, and after each _, in the Sitemap card's path; its text stays the path", async () => {
  const technical = await analyzeTechnical(FX.url, fetcher);
  technical.sitemap = { ok: true, status: 200, url: new URL("/afrique/sitemap_index.xml", FX.url).href, urlCount: 3 };
  await loadPopup({ activeTab: "technical", local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } } });
  const card = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Sitemap");
  await vi.waitFor(() => expect(card()).toBeTruthy());
  const label = card().querySelector(".row .k");
  expect(label.innerHTML).toBe('<span class="sitemap-path">/afrique/<wbr>sitemap_<wbr>index.xml</span>');
  expect(label.textContent).toBe("/afrique/sitemap_index.xml");
  expect([...label.querySelectorAll("span *")].map((el) => el.tagName)).toEqual(["WBR", "WBR"]);
});
