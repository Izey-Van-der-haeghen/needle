// @vitest-environment jsdom
// Step 13 of 1.1.0 (X18) in the real popup: a sitemap on another site (notes/design-1.1.0/release-technical.md
// 2.1 and 2.3, review M7 and m18). Without access, the Sitemap card names the site and offers access, quietly;
// "Is this page in the sitemap?" says why it couldn't read the file. After the grant, the extension page reads
// the file without cookies. Whichever button granted it, the card reads its sitemap again (quietly, unless its own
// button granted it) and the saved server
// check is updated, keeping its own time, so reopening Needle shows the same. And neither the normal audit nor
// the check ever asks for an address on the local network. The card's own button is in
// tests/popup-sitemap-reread.test.js, an audit with access already granted in tests/popup-sitemap-granted.test.js.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { cacheKey, pageId } from "../lib/cache.js";
import { isLocalUrl } from "../lib/url-safety.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const OTHER = "https://sitemaps.example.net/riverside.xml";
const ROBOTS = `${SITE}/robots.txt`;
const served = { ...FX.pages, [ROBOTS]: { ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${OTHER}\n` } };

/** The tab: the demo site answers; another site's answer is blocked by CORS, as lib/page-fetch.js reports it. */
const tabAsked = [];
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  tabAsked.push(url);
  if (!url.startsWith(`${SITE}/`)) return { ok: false, status: 0, url, error: "Could not connect" };
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
/** fetch() in the extension page (popup or side panel): it reads any site once access is granted. */
const extensionAsked = [];
const extensionFetch = vi.fn(async (url, init) => {
  extensionAsked.push({ url, credentials: init?.credentials });
  const text = url === OTHER ? `<?xml version="1.0"?><urlset><url><loc>${FX.url}</loc></url></urlset>` : null;
  return { ok: !!text, status: text ? 200 : 404, url, redirected: false, body: null, headers: new Headers({ "content-type": "application/xml" }), text: async () => text || "" };
});

/** Every text written to the live region, from the start: a quiet card must not be overwritten in time to hide it. */
const said = [];
const textContent = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
Object.defineProperty(Node.prototype, "textContent", { ...textContent, set(v) { if (this.id === "sr-status" && v) said.push(String(v)); textContent.set.call(this, v); } });

afterAll(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(Node.prototype, "textContent", textContent);
});

it("reads a sitemap on another site once access is granted, re-caches it, and never asks for a local address", async () => {
  vi.stubGlobal("fetch", extensionFetch);
  const { chrome, storage } = await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  const sr = () => document.getElementById("sr-status").textContent;
  const card = () => document.getElementById("sitemap-card");
  const rowValue = () => card().querySelector(".row .v").textContent.replace(/\s+/g, " ").trim();
  await vi.waitFor(() => expect(card()?.querySelector(".row")).toBeTruthy(), { timeout: 3000 });
  await vi.waitFor(() => expect(sr()).toMatch(/^Page analysed/), { timeout: 3000 });

  // Without access: the row stays neutral, the hint names the site, the button offers access; nothing is announced.
  expect(card().querySelector(".row .k").textContent).toBe("/riverside.xml");
  expect(rowValue()).toBe("on another site, not checked");
  expect(card().querySelector(".tag.neutral")).toBeTruthy();
  expect(card().querySelector(".hint").textContent).toBe("It's on sitemaps.example.net. Needle can read it with access to websites.");
  const readButton = card().querySelector('button[data-grant="all-sites"][data-retry="sitemap-read"]');
  expect(readButton.textContent).toBe("Allow access to websites");
  expect(readButton.className).toBe("secondary-btn");
  expect(said.filter((t) => /access|permission/i.test(t))).toEqual([]);
  expect(extensionAsked).toEqual([]);

  // "Is this page in the sitemap?" says why it couldn't read it, and offers access too.
  document.getElementById("sitemap-check").click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toContain("could not read the sitemap"), { timeout: 3000 });
  const result = document.getElementById("sitemap-result");
  expect(result.querySelector(".hint").textContent).toBe("The sitemap is on another site. Needle can read it with access to websites.");
  await vi.waitFor(() => expect(sr()).toBe("Could not read the sitemap"));
  const checkButton = result.querySelector('button[data-grant="all-sites"][data-retry="sitemap-check"]');
  expect(checkButton).toBeTruthy();

  // The saved server check is ten minutes old.
  const key = cacheKey("technical", pageId(FX.url));
  const cached = async () => (await storage.local.get("_cache"))._cache?.[key];
  await vi.waitFor(async () => expect(await cached()).toBeTruthy(), { timeout: 3000 });
  const savedAt = Date.now() - 10 * 60 * 1000;
  const all = (await storage.local.get("_cache"))._cache;
  all[key].ts = savedAt;
  await storage.local.set({ _cache: all });

  // The user allows access from the check: it runs again and reads the file through the extension page.
  chrome.permissions.contains = async () => true;
  chrome.permissions.request = async () => true;
  const tabBefore = tabAsked.length;
  checkButton.click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toContain("listed"), { timeout: 3000 });
  expect(document.getElementById("sitemap-result").textContent).toContain("sitemaps.example.net/riverside.xml");
  await vi.waitFor(() => expect(said).toContain("This page is listed in the sitemap"));

  // The card read its sitemap too, without a second click (review M7): valid, on that site. Quietly: the check
  // says its own result, which the card's must not replace (tests/popup-sitemap-reread-quiet.test.js).
  await vi.waitFor(() => expect(rowValue()).toBe("✓valid on sitemaps.example.net"), { timeout: 3000 });
  expect(card().querySelector('button[data-retry="sitemap-read"]')).toBeNull();
  expect(card().querySelector("#sitemap-rows .hint")).toBeNull();
  await new Promise((r) => setTimeout(r, 100));
  expect(said.filter((t) => t.startsWith("Sitemap"))).toEqual([]);
  expect(sr()).toBe("This page is listed in the sitemap");
  // The check's result is still there: the card redrew only its own rows.
  expect(document.getElementById("sitemap-result").textContent).toContain("listed");
  expect(extensionAsked).toEqual([{ url: OTHER, credentials: "omit" }, { url: OTHER, credentials: "omit" }]);
  expect(tabAsked.slice(tabBefore)).not.toContain(OTHER);

  // Saved, so the popup reopened within 15 minutes shows the same (review M7). The server check keeps its
  // own time: only the sitemap was read again.
  await vi.waitFor(async () => expect((await cached()).data.sitemap).toMatchObject({ ok: true, url: OTHER, host: "sitemaps.example.net" }), { timeout: 3000 });
  expect((await cached()).ts).toBe(savedAt);

  // The site's robots.txt now names sitemaps on the local network. A fresh audit, with access, asks for neither (m18).
  served[ROBOTS] = { ...served[ROBOTS], text: "User-agent: *\nDisallow: /checkout/\n\nSitemap: http://192.168.1.1/s.xml\nSitemap: //10.0.0.1/t.xml\n" };
  document.querySelector('#panel-technical [data-refresh="onpage"]').click();
  await vi.waitFor(() => expect(rowValue()).toBe("!on a local network, which search engines can't reach"), { timeout: 3000 });
  document.getElementById("sitemap-check").click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toContain("could not read the sitemap"), { timeout: 3000 });
  expect(document.getElementById("sitemap-result").querySelector(".hint").textContent).toBe("Needle couldn't read 2 sitemap files: 2 on your local network.");
  expect([...tabAsked, ...extensionAsked.map((a) => a.url)].filter((u) => isLocalUrl(u))).toEqual([]);
});
