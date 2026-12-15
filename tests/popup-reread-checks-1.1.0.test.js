// @vitest-environment jsdom
// The toolbar popup opened on a page that is still loading reads it again once it has loaded (step 27b of 1.1.0).
// That read counted as a Refresh, so what the reader had asked for meanwhile vanished: the link check and its broken
// link in Fix this first, the measured image sizes, the alternates and home page checks, in Technical the
// http/https/www, the missing-page and the sitemap checks, and the release check in Compare. 1.0.3's popup kept them. Now a read of the same document once it has loaded
// (the token content.js gives each document) keeps them, and a check still running when the page loads ends first,
// so its answer is kept too. The audit's record still holds no check run on a click: no click-check finding, and
// the score without the measured sizes. A read of another document starts without them, as before.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { FX, $ } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";
import { fmtKB } from "../lib/popup-helpers.js";

const SITE = new URL(FX.url).origin;
const BROKEN = `${SITE}/bikes/`;
// Both content photos have no known file size yet, so "Measure them" shows; the servers say they are heavy.
const onpage = { images: FX.onpage.images.map((i) => (i.context === "main" ? { ...i, bytes: 0 } : i)) };
const HEAVY = 480000;
let linkAnswer = null;
const runtime = {
  CHECK_LINKS: vi.fn(async ({ urls }) => {
    if (linkAnswer) await linkAnswer.promise;
    return { data: urls.map((url) => (url === BROKEN ? { url, kind: "broken", status: 404 } : { url, kind: "ok", status: 200 })) };
  }),
  FETCH_IMAGE_SIZES: vi.fn(async ({ urls }) => ({ data: Object.fromEntries(urls.map((u) => [u, HEAVY])) }))
};
/** The extension page's fetch: the alternates (none links back) and the http/https/www versions. */
const fetch = vi.fn(async (url) => ({ ok: true, status: 200, url, redirected: false, body: null, type: "basic",
  headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
  text: async () => `<!doctype html><html lang="nl"><head><title>Herstellingen</title><link rel="canonical" href="${url}"></head><body><h1>Herstellingen</h1></body></html>` }));

/** The popup's images: jsdom loads none, so each fails at once (the home page check measures the favicon). */
class FakeImage {
  set src(v) { this._src = v; setTimeout(() => this.onerror?.(), 0); }
  get src() { return this._src; }
}

let t;
beforeAll(async () => {
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("Image", FakeImage);
  t = await openOnLoadingTab({ doc: "doc-1", onpage, popup: { allSites: true, runtime } });
});
afterAll(() => vi.unstubAllGlobals());

const text = (id) => ($(id)?.textContent || "").replace(/\s+/g, " ").trim();
const drawn = (id) => vi.waitFor(() => { if (!text(id) || $(id).querySelector(".loading")) throw new Error(`${id} not drawn`); }, { timeout: 4000 });
function fixFirstIds() {
  if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
  return [...document.querySelectorAll("#findings-slot .finding-title")].map((el) => el.id.replace(/^ft-/, ""));
}
const score = () => $("verdict-slot").querySelector(".health").textContent;
const RESULTS = ["link-check-status", "image-size-status", "hreflang-cluster", "home-check-result", "variants-result", "missing-page-result", "sitemap-result", "release-result"];
const shownNow = () => Object.fromEntries(RESULTS.map((id) => [id, text(id)]));
/** The page loads, and the popup's read of it once loaded is drawn and recorded. */
async function loadedAndRead() {
  const n = t.audits();
  const recordedAt = (await t.history())[0]?.ts;
  pageLoaded(t);
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 4000 });
  await t.finished();
  await vi.waitFor(async () => expect((await t.history())[0]?.ts).not.toBe(recordedAt), { timeout: 6000 });
  await new Promise((r) => setTimeout(r, 100));
}
/** The page is loading again (Refresh reads it half-loaded, so the popup waits for its load once more). */
async function loadingAgain() {
  t.state.loading = true;
  t.popup.tab.status = "loading";
  const n = t.audits();
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1));
  await t.finished();
}

it("keeps every check the reader ran while the page loaded, and records the audit without them", async () => {
  $("check-broken").click();
  await vi.waitFor(() => expect(text("link-check-status")).toMatch(/^\d+ links checked: \d+ work, 1 broken$/));
  $("measure-images").click();
  await vi.waitFor(() => expect(text("image-size-status")).toBe("Measured 2 images."));
  $("hreflang-check").click();
  await drawn("hreflang-cluster");
  $("home-check").click();
  await drawn("home-check-result");
  $("tab-technical").click();
  $("variants-check").click();
  await drawn("variants-result");
  $("missing-page-check").click();
  await drawn("missing-page-result");
  $("sitemap-check").click();
  await drawn("sitemap-result");
  $("tab-compare").click();
  $("compare-mode-release").click();
  $("release-host").value = "staging.riverside-bikes.example";
  $("run-release").click();
  await drawn("release-result");
  $("tab-onpage").click();
  const before = shownNow();
  expect(fixFirstIds()).toEqual(expect.arrayContaining(["link-broken", "img-heavy", "hreflang-alternates"]));

  await loadedAndRead();
  // The loaded page was read (its H1 is there now), and every result is still on screen.
  expect((await t.entry(FX.url)).fx.cur.ids).not.toHaveProperty("h1-missing");
  expect(shownNow()).toEqual(before);
  expect($("check-broken").textContent).toBe("Check again");
  expect(fixFirstIds()).toEqual(expect.arrayContaining(["link-broken", "img-heavy", "hreflang-alternates"]));
  expect(document.querySelectorAll("#image-items .item-meta")[0].textContent).toContain(fmtKB(HEAVY));
  // Nothing was asked again.
  expect(runtime.CHECK_LINKS).toHaveBeenCalledTimes(1);
  expect(runtime.FETCH_IMAGE_SIZES).toHaveBeenCalledTimes(1);
  // The record holds the checks that run in every audit only, and the score the page itself gives.
  const ids = (await t.entry(FX.url)).fx.cur.ids;
  expect(ids).not.toHaveProperty("link-broken");
  expect(ids).not.toHaveProperty("img-heavy");
  expect(ids).not.toHaveProperty("hreflang-alternates");
  // The read saved for later is the page as read: without the link check and the sizes put back on screen.
  const saved = (await t.cachedRead(FX.url)).data;
  expect(saved.links.details.filter((l) => l.checkedStatus)).toEqual([]);
  expect(saved.images.filter((i) => i.bytes === HEAVY)).toEqual([]);
  // The screen counts the two heavy photos; the record scores the page without the sizes measured on a click.
  const shownScore = Number(score().match(/\d+/)[0]);
  expect((await t.history())[0].healthScore).toBeGreaterThan(shownScore);
});

it("lets a link check still running when the page loads end first, and keeps its answer", async () => {
  await loadingAgain();
  expect(text("link-check-status")).not.toMatch(/checked/);
  let release;
  linkAnswer = { promise: new Promise((r) => { release = r; }) };
  $("check-broken").click();
  await vi.waitFor(() => expect(text("link-check-status")).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  pageLoaded(t);
  // Past the 400 ms after Chrome's "complete" and one round of asking the page (2 s): the read waits for the check.
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);
  linkAnswer = null;
  release();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 4000 });
  await t.finished();
  await new Promise((r) => setTimeout(r, 100));
  expect(text("link-check-status")).toMatch(/^\d+ links checked: \d+ work, 1 broken$/);
  expect(fixFirstIds()).toContain("link-broken");
  expect(runtime.CHECK_LINKS).toHaveBeenCalledTimes(2);
});

it("starts without them when the page that loaded is another document", async () => {
  await loadingAgain();
  $("check-broken").click();
  await vi.waitFor(() => expect(text("link-check-status")).toMatch(/links checked/));
  $("measure-images").click();
  await vi.waitFor(() => expect(text("image-size-status")).toBe("Measured 2 images."));
  // A navigation the popup took for a load of the same page: the tab now holds another document.
  t.state.doc = "doc-2";
  await loadedAndRead();
  expect(text("link-check-status")).toBe("");
  expect(text("image-size-status")).toBe("");
  expect(fixFirstIds()).not.toContain("link-broken");
  expect($("check-broken").textContent).toBe("Check if links work");
});
