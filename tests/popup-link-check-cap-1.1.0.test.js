// @vitest-environment jsdom
// The link check requests at most 2,000 different links per page (lib/link-checker.js MAX_LINKS, the guard
// against flooding other sites). On a bigger page it said "Checking 2,005 links…" and then "2,000 links
// checked: 2,000 work", without a word about the 5 it never requested. Now the start line says it checks the
// first 2,000, and the summary, on screen and to a screen reader, names the links left out, also when the
// saved result comes back (here in the side panel, which audits the tab again when the reader returns to it).
import { it, expect, vi, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { checkLinks, MAX_LINKS } from "../lib/link-checker.js";

const $ = (id) => document.getElementById(id);
const SITE = "https://www.riverside-bikes.example";
const link = (index) => ({ index, href: `${SITE}/p/${index}`, text: `Page ${index}`, internal: true, external: false, nofollow: false, ugc: false, sponsored: false, broken: false, context: "main" });
const N = 2005;
const details = Array.from({ length: N }, (_, i) => link(i));
const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();
const SUMMARY = "2,000 links checked: 2,000 work. Not requested: 5 links after the first 2,000";

afterAll(() => vi.unstubAllGlobals());

it("says the check stops at 2,000 links: when it starts, in its summary, and when the saved result comes back", async () => {
  const requested = [];
  vi.stubGlobal("fetch", async (url) => { requested.push(url); return { status: 200, ok: true, url, redirected: false, type: "basic" }; });
  let release;
  const held = new Promise((r) => { release = r; });
  const { chrome, tab } = await loadPopup({
    panel: true, allSites: true,
    onpage: { links: { internal: N, external: 0, nofollow: 0, broken: 0, total: N, byContext: { main: N }, details } },
    runtime: { CHECK_LINKS: async ({ urls, pageUrl }) => { await held; return { data: await checkLinks(urls, undefined, pageUrl) }; } }
  });
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toBe("Checking the first 2,000 of 2,005 links…"));
  release();
  await vi.waitFor(() => expect(status()).toBe(SUMMARY), { timeout: 8000 });
  await vi.waitFor(() => expect($("sr-status").textContent).toBe(SUMMARY));
  expect(requested).toHaveLength(2000);

  // The reader goes to another tab and back: the saved result says the same.
  const url = tab.url;
  Object.assign(tab, { id: 2, url: `${SITE}/other/` });
  chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 2, windowId: 1 }));
  await vi.waitFor(() => expect($("current-url").textContent).toBe(`${SITE}/other/`), { timeout: 3000 });
  await vi.waitFor(() => expect($("link-check-status")?.textContent ?? "").not.toMatch(/checked/), { timeout: 3000 });
  Object.assign(tab, { id: 1, url });
  chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 1, windowId: 1 }));
  await vi.waitFor(() => expect(status()).toMatch(/^2,000 links checked: 2,000 work\. Not requested: 5 links after the first 2,000 \(saved /), { timeout: 3000 });
  expect(requested).toHaveLength(2000);
  // The cap the sentences name is the checker's own.
  expect(MAX_LINKS).toBe(2000);
}, 20000);
