// @vitest-environment jsdom
// Review of the R-D-1 fix (17 December 2026), P3: "Is this page in the sitemap?" names the sitemap file it found the
// page in. A hostile sitemap index can list a file whose address is a million characters long, and the result named it
// whole. It is cut at 200 characters with "…", as the Sitemap card cuts a path (lib/technical.js lineAsWritten).
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const ROBOTS = `${SITE}/robots.txt`;
const INDEX = `${SITE}/sitemap-index.xml`;
const HUGE = `${SITE}/${"s".repeat(300000)}.xml`;
const xml = (text) => ({ status: 200, headers: { "content-type": "application/xml" }, text });
const served = {
  ...FX.pages,
  [ROBOTS]: { ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${INDEX}\n` },
  [INDEX]: xml(`<sitemapindex><sitemap><loc>${HUGE}</loc></sitemap></sitemapindex>`),
  [HUGE]: xml(`<urlset><url><loc>${FX.url}</loc></url></urlset>`)
};
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

// One popup per test file (tests/helpers/popup-harness.js).
it("names the sitemap file the page is in cut at 200 characters", async () => {
  await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  document.getElementById("sitemap-check").click();
  const box = document.getElementById("sitemap-result");
  await vi.waitFor(() => expect(box.querySelector("p .mono")).not.toBeNull(), { timeout: 3000 });
  const name = box.querySelector("p .mono").textContent;
  expect([...name].length).toBe(200);
  expect(name.startsWith(`${SITE}/sss`)).toBe(true);
  expect(name.endsWith("…")).toBe(true);
  expect(said()).toBe("This page is listed in the sitemap");
});
