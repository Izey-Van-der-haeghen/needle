// @vitest-environment jsdom
// Step 26c of 1.1.0, seam review 1's F6, in the real popup (one popup per file): a public page whose
// robots.txt names its sitemap only on a local address. The Sitemap card still says what the server check
// found (on a local network, not requested), and Fix this first shows one finding for the one cause:
// "The page points at a local address", which names the robots.txt Sitemap line. "No valid sitemap found"
// and its wrong fix ("Publish /sitemap.xml and list it in robots.txt.") are gone. The pure rules are in
// tests/local-sitemap-seam-1.1.0.test.js.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { isLocalUrl } from "../lib/url-safety.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const ROBOTS = `${SITE}/robots.txt`;
const LOCAL = "http://192.168.1.20/sitemap.xml";
const served = { ...FX.pages, [ROBOTS]: { ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${LOCAL}\n` } };

/** The demo site's server answers, as lib/page-fetch.js reports them; asked holds every address requested. */
const asked = [];
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  asked.push(url);
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

it("a robots.txt Sitemap line on a local address: the Sitemap card says so, and Fix this first names it once, as local-refs", async () => {
  await loadPopup({
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  const card = () => document.getElementById("sitemap-card");
  await vi.waitFor(() => expect(card().querySelector(".row .v").textContent.replace(/\s+/g, " ").trim()).toBe("!on a local network, which search engines can't reach"), { timeout: 3000 });

  await vi.waitFor(() => expect(document.querySelector('[data-fid="local-refs"]')).toBeTruthy(), { timeout: 3000 });
  document.getElementById("findings-more")?.click();
  const local = document.querySelector('[data-fid="local-refs"]');
  expect(local.textContent).toContain("robots.txt Sitemap line");
  expect(document.querySelector('[data-fid="sitemap"]')).toBeNull();
  expect(document.getElementById("panel-onpage").textContent).not.toContain("Publish /sitemap.xml and list it in robots.txt.");
  expect(asked.filter((u) => isLocalUrl(u))).toEqual([]);
});
