// @vitest-environment jsdom
// The browser round of 1.1.0, part 2 (F4), in the real popup: "Is this page in the sitemap?" on a site whose
// sitemap index lists 20 files, one of which answers 404 (as heise.de's did). Needle reads 15 files, its limit.
// The result and what a screen reader hears say the page wasn't found in the first 15, how many more are
// listed, and never "not listed".
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, shown } from "./helpers/announce.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const ROBOTS = `${SITE}/robots.txt`;
const INDEX = `${SITE}/sitemap-index.xml`;
const xml = (text) => ({ status: 200, headers: { "content-type": "application/xml" }, text });
const served = {
  ...FX.pages,
  [ROBOTS]: { ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${INDEX}\n` },
  [INDEX]: xml(`<sitemapindex>${Array.from({ length: 20 }, (_, i) => `<sitemap><loc>${SITE}/s${i + 1}.xml</loc></sitemap>`).join("")}</sitemapindex>`),
  // s1.xml isn't served: it answers 404.
  ...Object.fromEntries(Array.from({ length: 19 }, (_, i) => [`${SITE}/s${i + 2}.xml`, xml(`<urlset><url><loc>${SITE}/other-${i}/</loc></url></urlset>`)]))
};

const asked = [];
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  asked.push(url);
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

it("at Needle's limit of 15 sitemap files, the result says so and never 'not listed'", async () => {
  await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  asked.length = 0;

  document.getElementById("sitemap-check").click();
  const box = document.getElementById("sitemap-result");
  await vi.waitFor(() => expect(said()).toMatch(/sitemap/), { timeout: 3000 });
  await vi.waitFor(() => expect(box.querySelector("p")).not.toBeNull(), { timeout: 3000 });

  // 15 files: the index and the first 14 it lists.
  expect(asked.filter((u) => /\/(sitemap-index|s\d+)\.xml$/.test(u))).toHaveLength(15);
  expect(box.querySelector("p").textContent.replace(/\s+/g, " ").trim())
    .toBe("not found in the first 15 sitemap files 6 more weren't read (Needle's limit), 1 could not be read");
  expect(shown(box)).toBe("not found in the first 15 sitemap files");
  expect(said()).toBe("This page was not found in the first 15 sitemap files");
  expect(box.querySelector(".hint").textContent).toBe("Needle stops after 15 sitemap files, and 6 more are listed, so this page may be in one it didn't read.");
  expect(box.textContent).not.toMatch(/not listed/);
  expect(said()).not.toMatch(/not listed/);
});
