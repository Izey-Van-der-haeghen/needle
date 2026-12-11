// @vitest-environment jsdom
// Step 13 of 1.1.0 (X18) in the real popup, with access to websites already granted: the audit reads a sitemap on
// another site by itself, through the extension page and without cookies, and offers nothing (review U3). A
// sitemap on another site that fails names that site, and a host name with quotes and "&" stays text. A sitemap cut
// off at 10 MB is read in part, and "Is this page in the sitemap?" says so.
// tests/popup-sitemap-other-host.test.js covers the grant itself.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const OTHER = "https://sitemaps.example.net/riverside.xml";
// The URL parser lets quotes and "&" through in a host name.
const HOSTILE_HOST = `a"b'&c.example`;
const ROBOTS = `${SITE}/robots.txt`;
const robotsNaming = (sitemap) => ({ ...FX.pages[ROBOTS], text: `User-agent: *\nDisallow: /checkout/\n\nSitemap: ${sitemap}\n` });
const served = { ...FX.pages, [ROBOTS]: robotsNaming(OTHER) };

const tabAsked = [];
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  tabAsked.push(url);
  if (!url.startsWith(`${SITE}/`)) return { ok: false, status: 0, url, error: "Could not connect" };
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: !!p.truncated, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const extensionAsked = [];
const extensionFetch = vi.fn(async (url, init) => {
  extensionAsked.push({ url, credentials: init?.credentials });
  const text = url === OTHER ? `<?xml version="1.0"?><urlset><url><loc>${FX.url}</loc></url></urlset>` : null;
  return { ok: !!text, status: text ? 200 : 404, url, redirected: false, body: null, headers: new Headers({ "content-type": "application/xml" }), text: async () => text || "" };
});

afterAll(() => vi.unstubAllGlobals());

it("with access already granted, the audit reads a sitemap on another site by itself, and names the site of one that fails", async () => {
  vi.stubGlobal("fetch", extensionFetch);
  await loadPopup({
    activeTab: "technical",
    allSites: true,
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  const sr = () => document.getElementById("sr-status").textContent;
  const card = () => document.getElementById("sitemap-card");
  const rowValue = () => card().querySelector(".row .v").textContent.replace(/\s+/g, " ").trim();
  await vi.waitFor(() => expect(sr()).toMatch(/^Page analysed/), { timeout: 3000 });

  expect(rowValue()).toBe("✓valid on sitemaps.example.net");
  expect(card().querySelector("[data-grant]")).toBeNull();
  expect(card().querySelector("#sitemap-rows .hint")).toBeNull();
  expect(extensionAsked).toEqual([{ url: OTHER, credentials: "omit" }]);
  expect(tabAsked).not.toContain(OTHER);

  // A sitemap on a site whose name holds quotes and "&" answers 404: the row names that site, as text.
  const hostile = `https://${HOSTILE_HOST}/s.xml`;
  served[ROBOTS] = robotsNaming(hostile);
  document.querySelector('#panel-technical [data-refresh="onpage"]').click();
  await vi.waitFor(() => expect(rowValue()).toBe(`!HTTP 404 on ${HOSTILE_HOST}`), { timeout: 3000 });
  expect(extensionAsked.map((a) => a.url)).toContain(new URL(hostile).href);
  const value = card().querySelector(".row .v");
  expect([...value.querySelectorAll("*")].map((el) => el.tagName)).toEqual(["SPAN", "SPAN", "SPAN"]);
  expect(value.querySelector(".muted").textContent).toBe(`on ${HOSTILE_HOST}`);

  // A sitemap on the site that is cut off at 10 MB, without the page in the part read: read in part, not unread.
  const BIG = `${SITE}/big.xml`;
  served[BIG] = { status: 200, headers: { "content-type": "application/xml" }, text: `<urlset><url><loc>${SITE}/other/</loc></url>`, truncated: true };
  served[ROBOTS] = robotsNaming(BIG);
  document.querySelector('#panel-technical [data-refresh="onpage"]').click();
  await vi.waitFor(() => expect(card().querySelector(".row .k").textContent).toBe("/big.xml"), { timeout: 3000 });
  document.getElementById("sitemap-check").click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toContain("not listed"), { timeout: 3000 });
  const result = document.getElementById("sitemap-result");
  expect(result.querySelector("p").textContent.replace(/\s+/g, " ").trim()).toBe("!not listed checked 1 sitemap file in part");
  expect(result.querySelector(".hint").textContent).toBe("Pages you want in Google belong in the sitemap. Needle read only the first 10 MB of one sitemap file, and this page isn't in that part.");
  await vi.waitFor(() => expect(sr()).toBe("This page is not listed in the sitemap"));
});
