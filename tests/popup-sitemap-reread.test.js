// @vitest-environment jsdom
// Step 13 of 1.1.0 (X18) in the real popup: the Sitemap card's own "Allow access to websites" (review M7).
// After the grant, focus stays in the card and the card says it is reading; it redraws only its own rows, so a
// result of "Is this page in the sitemap?" stays. A re-read that answers after a new audit started is dropped:
// it would put the old audit's sitemap into the new one, and into the saved server check. A re-read that fails
// adds the sitemap finding to Fix this first, and one that succeeds takes it away. A stale sitemap on the site
// doesn't hide the offer for one on another site. tests/popup-sitemap-other-host.test.js covers the rest.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { cacheKey, pageId } from "../lib/cache.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const OTHER = "https://sitemaps.example.net/riverside.xml";
const ROBOTS = `${SITE}/robots.txt`;
const robotsNaming = (sitemap) => ({ ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${sitemap}\n` });
const served = { ...FX.pages, [ROBOTS]: robotsNaming(OTHER) };

/** The tab: the demo site answers; another site's answer is blocked by CORS, as lib/page-fetch.js reports it. */
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  if (!url.startsWith(`${SITE}/`)) return { ok: false, status: 0, url, error: "Could not connect" };
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

/** fetch() in the extension page. `held` keeps its answer back until released; `down` makes the other site not answer. */
let held = null;
let down = false;
let answered = 0;
const extensionFetch = vi.fn(async (url) => {
  if (held) await held.promise;
  answered++;
  if (down) throw new TypeError("Failed to fetch");
  const text = url === OTHER ? `<?xml version="1.0"?><urlset><url><loc>${FX.url}</loc></url></urlset>` : null;
  return { ok: !!text, status: text ? 200 : 404, url, redirected: false, body: null, headers: new Headers({ "content-type": "application/xml" }), text: async () => text || "" };
});
const hold = () => { let release; const promise = new Promise((r) => { release = r; }); held = { promise, release }; };

afterAll(() => vi.unstubAllGlobals());

it("the card's Allow keeps focus and the check's result, drops a re-read a new audit overtook, and updates Fix this first", async () => {
  vi.stubGlobal("fetch", extensionFetch);
  const { chrome, storage } = await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  const sr = () => document.getElementById("sr-status").textContent;
  const card = () => document.getElementById("sitemap-card");
  const rowValue = () => card().querySelector(".row .v").textContent.replace(/\s+/g, " ").trim();
  const allow = () => card().querySelector('button[data-grant="all-sites"][data-retry="sitemap-read"]');
  // Fix this first's findings, without the fix tracker (X3), whose fold names what was fixed since the last audit.
  const findings = () => { const c = document.getElementById("findings-card")?.cloneNode(true); c?.querySelectorAll(".fix-tracker").forEach((el) => el.remove()); return c?.textContent || ""; };
  const refresh = async (done) => {
    document.querySelector('#panel-technical [data-refresh="onpage"]').click();
    await vi.waitFor(() => { expect(sr()).toMatch(/^Page analysed/); done(); }, { timeout: 3000 });
  };
  await vi.waitFor(() => expect(sr()).toMatch(/^Page analysed/), { timeout: 3000 });
  expect(rowValue()).toBe("on another site, not checked");

  // The check runs first, without access.
  document.getElementById("sitemap-check").click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toContain("could not read the sitemap"), { timeout: 3000 });

  // The user allows access from the card. While the other site is slow, focus is in the card, the card says it
  // is reading (and offers no second press), and the check's result is still there.
  chrome.permissions.contains = async () => true;
  chrome.permissions.request = async () => true;
  hold();
  allow().focus();
  allow().click();
  await vi.waitFor(() => expect(card().querySelector("#sitemap-rows .loading")?.textContent).toBe("Reading the sitemap…"), { timeout: 3000 });
  expect(allow()).toBeNull();
  expect(card().contains(document.activeElement)).toBe(true);
  expect(document.activeElement.id).toBe("sitemap-check");
  expect(document.getElementById("sitemap-result").textContent).toContain("could not read the sitemap");

  // Meanwhile robots.txt names the site's own sitemap again, and the user presses Refresh: a new audit, with access.
  served[ROBOTS] = robotsNaming(`${SITE}/sitemap.xml`);
  await refresh(() => expect(rowValue()).toBe("✓valid"));
  const key = cacheKey("technical", pageId(FX.url));
  const cached = async () => (await storage.local.get("_cache"))._cache?.[key];
  await vi.waitFor(async () => expect((await cached())?.data.sitemap).toMatchObject({ ok: true, url: `${SITE}/sitemap.xml` }), { timeout: 3000 });

  // The other site answers now. That answer belongs to the old audit: the card and the saved check keep the new one.
  const before = answered;
  held.release();
  held = null;
  await vi.waitFor(() => expect(answered).toBe(before + 1), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 100));
  expect(rowValue()).toBe("✓valid");
  expect((await cached()).data.sitemap).toMatchObject({ ok: true, url: `${SITE}/sitemap.xml` });
  expect((await cached()).data.sitemap.host).toBeUndefined();

  // Access is taken back, robots.txt names the other site again, and a new audit offers access in the card.
  chrome.permissions.contains = async () => false;
  served[ROBOTS] = robotsNaming(OTHER);
  await refresh(() => expect(rowValue()).toBe("on another site, not checked"));
  expect(findings()).not.toContain("No valid sitemap found");

  // Allowed again, but now the other site doesn't answer: a sitemap that failed, named with its site, and listed in
  // Fix this first.
  chrome.permissions.contains = async () => true;
  down = true;
  allow().click();
  await vi.waitFor(() => expect(rowValue()).toBe("!Could not connect on sitemaps.example.net"), { timeout: 3000 });
  // Fix this first shows its top 8: the low sitemap finding may be in the rest.
  await vi.waitFor(() => {
    const more = document.getElementById("findings-more");
    if (more?.textContent.startsWith("Show all")) more.click();
    expect(findings()).toContain("No valid sitemap found");
  }, { timeout: 3000 });
  await vi.waitFor(() => expect(sr()).toBe("Sitemap: Could not connect, on sitemaps.example.net"));

  // Without access again, robots.txt names a stale sitemap on the site first, then the one on the other site. The
  // stale one is reported, and the card still offers access for the other.
  chrome.permissions.contains = async () => false;
  down = false;
  served[ROBOTS] = { ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${SITE}/old-sitemap.xml\nSitemap: ${OTHER}\n` };
  await refresh(() => expect(card().querySelector(".row .k").textContent).toBe("/old-sitemap.xml"));
  expect(rowValue()).toBe("!HTTP 404");
  expect(card().querySelector("#sitemap-rows .hint").textContent).toBe("robots.txt also names a sitemap on sitemaps.example.net. Needle can read it with access to websites.");
  // Allowed: the one on the other site is read and valid, and the sitemap finding goes.
  chrome.permissions.contains = async () => true;
  allow().click();
  await vi.waitFor(() => expect(rowValue()).toBe("✓valid on sitemaps.example.net"), { timeout: 3000 });
  await vi.waitFor(() => expect(findings()).not.toContain("No valid sitemap found"), { timeout: 3000 });
});
