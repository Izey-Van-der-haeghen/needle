// @vitest-environment jsdom
// Step 13 of 1.1.0 (X18): access to websites granted for another check also lets the Sitemap card read a sitemap
// on another site (review M7). That re-read is quiet: the check that asked for access announces its own result,
// and the card is redrawn (and saved) without a word. Before, the re-read said "Sitemap: valid, on …" on the
// On-page tab, where the card isn't shown, and an answer that came after the link check's replaced its result in
// #sr-status. The card's own Allow still announces the re-read (tests/popup-sitemap-reread.test.js).
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const OTHER = "https://sitemaps.example.net/riverside.xml";
const ROBOTS = `${SITE}/robots.txt`;
const served = { ...FX.pages, [ROBOTS]: { ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${OTHER}\n` } };

/** The tab: the demo site answers; another site's answer is blocked by CORS, as lib/page-fetch.js reports it. */
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  if (!url.startsWith(`${SITE}/`)) return { ok: false, status: 0, url, error: "Could not connect" };
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

/** fetch() in the extension page: the other site's sitemap lists the page. `held` keeps its answer back until released. */
let held = null;
const extensionFetch = vi.fn(async (url) => {
  if (held) await held.promise;
  const text = url === OTHER ? `<?xml version="1.0"?><urlset><url><loc>${FX.url}</loc></url></urlset>` : null;
  return { ok: !!text, status: text ? 200 : 404, url, redirected: false, body: null, headers: new Headers({ "content-type": "application/xml" }), text: async () => text || "" };
});
const hold = () => { let release; const promise = new Promise((r) => { release = r; }); held = { promise, release }; };

afterAll(() => vi.unstubAllGlobals());

it("a grant for the link check or the sitemap check re-reads the other site's sitemap without announcing it", async () => {
  vi.stubGlobal("fetch", extensionFetch);
  let granted = false;
  const { chrome } = await loadPopup({
    activeTab: "onpage",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }],
    runtime: { CHECK_LINKS: ({ urls }) => ({ data: urls.map((url) => ({ url, kind: "ok", status: 200 })) }) }
  });
  chrome.permissions.contains = async () => granted;
  chrome.permissions.request = async () => { granted = true; return true; };
  const sr = document.getElementById("sr-status");
  const said = () => sr.textContent;
  const card = () => document.getElementById("sitemap-card");
  const rowValue = () => card().querySelector(".row .v").textContent.replace(/\s+/g, " ").trim();
  // Everything #sr-status says from here on.
  const heard = [];
  const watch = new MutationObserver(() => { if (sr.textContent) heard.push(sr.textContent); });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  expect(rowValue()).toBe("on another site, not checked");
  expect(card().querySelector('button[data-retry="sitemap-read"]')).not.toBeNull();

  // On the On-page tab the link check asks for access, and the user allows it. The other site's sitemap answers
  // only after the link check's result was announced.
  document.getElementById("check-broken").click();
  await vi.waitFor(() => expect(document.querySelector('[data-grant="all-sites"][data-retry="check-broken"]')).not.toBeNull(), { timeout: 3000 });
  watch.observe(sr, { childList: true, characterData: true, subtree: true });
  hold();
  document.querySelector('[data-grant="all-sites"][data-retry="check-broken"]').click();
  await vi.waitFor(() => expect(said()).toMatch(/links? checked/), { timeout: 3000 });
  const linkResult = said();
  held.release();
  held = null;
  // The hidden card is redrawn with the sitemap on the other site; nothing is said about it.
  await vi.waitFor(() => expect(rowValue()).toBe("✓valid on sitemaps.example.net"), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 150));
  expect(document.getElementById("panel-technical").hidden).toBe(true);
  expect(heard.filter((t) => t.startsWith("Sitemap"))).toEqual([]);
  expect(said()).toBe(linkResult);
  // The Technical tab shows the sitemap as read, with no offer left.
  document.getElementById("tab-technical").click();
  expect(rowValue()).toBe("✓valid on sitemaps.example.net");
  expect(card().querySelector('[data-grant="all-sites"]')).toBeNull();

  // Access taken back, and a new audit: "Is this page in the sitemap?" can't read the other site and offers access.
  granted = false;
  document.querySelector('#panel-technical [data-refresh="onpage"]').click();
  await vi.waitFor(() => expect(rowValue()).toBe("on another site, not checked"), { timeout: 3000 });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  document.getElementById("sitemap-check").click();
  const checkAllow = () => document.querySelector('#sitemap-result [data-grant="all-sites"][data-retry="sitemap-check"]');
  await vi.waitFor(() => expect(checkAllow()).not.toBeNull(), { timeout: 3000 });
  // Allowed from the check's result: the check says its own result, and the card's re-read stays quiet.
  heard.length = 0;
  checkAllow().click();
  await vi.waitFor(() => expect(said()).toBe("This page is listed in the sitemap"), { timeout: 3000 });
  await vi.waitFor(() => expect(rowValue()).toBe("✓valid on sitemaps.example.net"), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 150));
  watch.disconnect();
  expect(heard.filter((t) => t.startsWith("Sitemap"))).toEqual([]);
  expect(said()).toBe("This page is listed in the sitemap");
});
