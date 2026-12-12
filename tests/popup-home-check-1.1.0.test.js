// @vitest-environment jsdom
// Step 11 of 1.1.0, X11 step b, in the real popup: "Check the home page" in the "Site name and favicon"
// fold. Google reads the favicon and the site name from the home page, so on a deeper page Needle reads it
// only when the reader presses the button: nothing is requested before. One request goes to the home page,
// from the tab and without cookies, then one to its favicon for its headers only; the popup measures the
// image. Two low findings follow, "Home page: …", which never move the score. A reply that arrives after
// Refresh is dropped (auditGen). A robots.txt that answered a server error leaves the favicon's rule
// unknown. A noindex home page drops both findings; a noindex audited page keeps them (review correction 6).
// Each audit below is a Refresh with another page or site answer.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { startNewAudit, settle } from "./helpers/stale.js";
import { said, wait } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const HOME = `${SITE}/`;
const FAV = `${SITE}/favicon.svg`;

const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const rowText = (label) => words([...$("site-block-slot").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label).querySelector(".v"));
function fixFirstIds() {
  if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
  return [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id.replace(/^ft-/, ""));
}
const score = () => $("verdict-slot").querySelector(".health").textContent;

/** The home page: WebSite data and og:site_name name the site differently, and its one favicon is an SVG. */
const homeHtml = ({ robots = "", ogName = "Riverside Cycles" } = {}) => `<!doctype html><html lang="en"><head><title>Riverside Bikes</title>
  ${robots ? `<meta name="robots" content="${robots}">` : ""}<meta property="og:site_name" content="${ogName}">
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "Riverside Bikes", url: HOME })}</script>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any"></head><body><h1>Riverside Bikes</h1></body></html>`;
const html = (text, status = 200) => ({ status, headers: { "content-type": "text/html; charset=utf-8" }, text });

/** What the site answers beyond the demo pages; a test changes it before its Refresh. */
let site = {};
const resetSite = () => { site = { [HOME]: html(homeHtml()), [FAV]: { status: 200, headers: { "content-type": "image/svg+xml" }, text: "<svg/>" } }; };
resetSite();
/** Every list of requests the tab was asked to fetch, in order. */
const requests = [];
const urlsSince = (n) => requests.slice(n).flat().map((r) => r.url);
/** An address whose answer waits until release(). */
let hold = null;
async function answerFor(r) {
  if (hold && r.url === hold.url) await hold.promise;
  const p = site[r.url] || FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: r.body === false ? "" : p.text, truncated: false };
}
const scripting = async ({ func, args, files }) => {
  if (files || func?.name !== "pageFetchAll") return [{ result: undefined }];
  requests.push(args[0]);
  return [{ result: await Promise.all(args[0].map(answerFor)) }];
};

/** The popup's images: Chrome draws the SVG favicon at 64×64; jsdom loads none. While imageHold is set, a load waits for it. */
const images = [];
let imageHold = null;
class FakeImage {
  constructor() { images.push(this); this.naturalWidth = 0; this.naturalHeight = 0; this.referrerPolicy = ""; }
  set src(v) {
    this._src = v;
    (imageHold || Promise.resolve()).then(() => setTimeout(() => {
      if (v === FAV) { this.naturalWidth = 64; this.naturalHeight = 64; this.onload?.(); } else this.onerror?.();
    }, 0));
  }
  get src() { return this._src; }
}
const measured = () => images.filter((i) => i.src === FAV).length;

let answer = {};
/** Refresh, with the page answering these fields; resolves once the fold is drawn again. */
async function audit(fields = {}) {
  answer = fields;
  await startNewAudit();
  await vi.waitFor(() => expect($("site-block")).not.toBeNull());
}
/** Press the button the way a keyboard user does, and wait for what it says. */
async function check(expected) {
  $("site-block").open = true;
  $("home-check").focus();
  $("home-check").click();
  return wait(expected);
}

beforeAll(async () => {
  vi.stubGlobal("Image", FakeImage);
  await loadPopup({ tabHandlers: { ANALYZE_ONPAGE: () => ({ ...FX.onpage, ...answer }) }, scripting });
  await vi.waitFor(() => expect($("site-block")).not.toBeNull());
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

describe("before the click", () => {
  it("a deeper page shows the button and what it will request, and requests nothing", () => {
    const btn = $("home-check");
    expect([btn.tagName, btn.type, btn.textContent]).toEqual(["BUTTON", "button", "Check the home page"]);
    expect(words($(btn.getAttribute("aria-describedby")))).toBe(`Reads ${HOME} from this tab without cookies, before JavaScript runs. Then checks its favicon file and loads it once to measure it.`);
    expect(urlsSince(0)).not.toContain(HOME);
    expect(urlsSince(0)).not.toContain(FAV);
    expect(images).toEqual([]);
    expect($("home-check-result").textContent).toBe("");
    expect(fixFirstIds()).not.toContain("favicon");
  });
});

describe("the check", () => {
  let before;
  beforeAll(() => { before = { ids: fixFirstIds(), score: score() }; });

  it("one request for the home page, one for its favicon's headers, then its size; focus stays on the button", async () => {
    const n = requests.length;
    await check("Home page checked: 2 problems");
    expect(requests.slice(n)).toEqual([[{ url: HOME, maxBytes: 1024 * 1024 }], [{ url: FAV, body: false }]]);
    expect(measured()).toBe(1);
    // Drawn without a referrer, as the docs say.
    expect(images.filter((i) => i.src === FAV).map((i) => i.referrerPolicy)).toEqual(["no-referrer"]);
    expect(document.activeElement.id).toBe("home-check");
    expect($("home-check").getAttribute("aria-disabled")).not.toBe("true");
  });

  it("the fold and the preview show the home page's name and favicon", () => {
    expect(rowText("Site name")).toBe("Riverside Bikes from WebSite structured data on the home page differs og:site_name: Riverside Cycles");
    expect(rowText("Favicon")).toBe(`format ${FAV} 64×64 px, SVG`);
    expect(rowText("Home page")).toBe(HOME);
    const preview = $("panel-onpage").querySelector(".serp-preview");
    expect(words(preview.querySelector(".g-sitename"))).toBe("Riverside Bikes");
    expect(preview.querySelector("img#g-favicon").getAttribute("src")).toBe(FAV);
    expect(words($("home-check-result").querySelector("p"))).toBe("Home page checked: 2 problems");
  });

  it("adds both findings to Fix this first, and the score stays the same", () => {
    const ids = fixFirstIds();
    expect(ids).toEqual(expect.arrayContaining([...before.ids, "favicon", "site-name"]));
    expect(ids).toHaveLength(before.ids.length + 2);
    expect($("ft-favicon").textContent).toBe("Home page: the favicon's format isn't one Google lists (SVG)");
    expect($("ft-site-name").textContent).toBe("Home page: the site name differs between WebSite data and og:site_name");
    expect(score()).toBe(before.score);
  });

  it("the downloaded report has the home page's rows", async () => {
    let blob = null;
    const saved = { create: URL.createObjectURL, revoke: URL.revokeObjectURL, fetch: globalThis.fetch };
    URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
    URL.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    // The report's fonts are read from the extension; here they are missing, as offline.
    globalThis.fetch = () => Promise.reject(new Error("offline"));
    try {
      $("export-audit-header").click();
      await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
    } finally {
      Object.assign(URL, { createObjectURL: saved.create, revokeObjectURL: saved.revoke });
      globalThis.fetch = saved.fetch;
      click.mockRestore();
    }
    const doc = new DOMParser().parseFromString(await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); }), "text/html");
    const cell = (label) => words([...doc.querySelectorAll("#meta th")].find((t) => t.textContent === label).nextElementSibling);
    expect(cell("Home page")).toBe(HOME);
    expect(cell("Site name")).toBe("Riverside Bikes from WebSite structured data on the home page differs og:site_name: Riverside Cycles");
    expect(cell("Favicon")).toBe(`format ${FAV} 64×64 px, SVG`);
  });

  it("the next audit starts without them, and with the button again", async () => {
    await audit();
    expect(fixFirstIds()).toEqual(before.ids);
    expect($("home-check-result").textContent).toBe("");
    expect(rowText("Site name")).toBe("not declared on this page; Google reads the home page's");
  });
});

describe("an answer for an audit that is over", () => {
  it("is dropped: Refresh while the home page is read, then it answers", async () => {
    let release;
    hold = { url: HOME, promise: new Promise((r) => { release = r; }) };
    $("home-check").click();
    await vi.waitFor(() => expect(requests.at(-1)?.[0]?.url).toBe(HOME));
    await startNewAudit();
    const n = requests.length;
    release();
    hold = null;
    await settle();
    expect(urlsSince(n)).toEqual([]);
    expect(measured()).toBe(1);
    expect($("home-check-result").textContent).toBe("");
    expect(fixFirstIds()).not.toContain("favicon");
    expect(fixFirstIds()).not.toContain("site-name");
    expect(said()).not.toMatch(/^Home page checked/);
  });

  it("is dropped: Refresh while the favicon is requested, then it answers (review item 29)", async () => {
    await audit();
    let release;
    hold = { url: FAV, promise: new Promise((r) => { release = r; }) };
    const m0 = measured();
    $("home-check").click();
    await vi.waitFor(() => expect(requests.at(-1)?.[0]?.url).toBe(FAV));
    await startNewAudit();
    const n = requests.length;
    release();
    hold = null;
    await settle();
    await settle();
    expect(urlsSince(n)).toEqual([]);
    expect(measured()).toBe(m0);
    expect($("home-check-result").textContent).toBe("");
    expect(fixFirstIds()).not.toContain("favicon");
    expect(fixFirstIds()).not.toContain("site-name");
    expect(said()).not.toMatch(/^Home page checked/);
  });

  it("is dropped: Refresh while the home page is read, then the request fails", async () => {
    await audit();
    let release;
    hold = { url: HOME, promise: new Promise((r) => { release = r; }) };
    $("home-check").click();
    await vi.waitFor(() => expect(requests.at(-1)?.[0]?.url).toBe(HOME));
    await startNewAudit();
    site[HOME] = html("", 503);
    release();
    hold = null;
    await settle();
    await settle();
    expect($("home-check-result").textContent).toBe("");
    expect(said()).not.toBe("Needle could not read the home page");
    resetSite();
  });
});

describe("one check at a time, after the server check", () => {
  it("a second press while it runs sends nothing more", async () => {
    await audit();
    let release;
    hold = { url: HOME, promise: new Promise((r) => { release = r; }) };
    const n = requests.length;
    $("home-check").click();
    await vi.waitFor(() => expect(urlsSince(n)).toEqual([HOME]));
    $("home-check").click();
    release();
    hold = null;
    await wait("Home page checked: 2 problems");
    await settle();
    expect(urlsSince(n)).toEqual([HOME, FAV]);
  });

  it("waits for the server check, whose robots.txt and X-Robots-Tag decide the result: until it answers, the button is busy and a press sends nothing", async () => {
    let release;
    hold = { url: `${SITE}/robots.txt`, promise: new Promise((r) => { release = r; }) };
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await vi.waitFor(() => expect($("home-check-result")?.textContent).toBe("Available once the server check has answered."));
    expect($("home-check").getAttribute("aria-disabled")).toBe("true");
    const n = requests.length;
    $("home-check").click();
    await settle();
    expect(urlsSince(n)).toEqual([]);
    release();
    hold = null;
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
    await vi.waitFor(() => expect($("home-check").getAttribute("aria-disabled")).toBe(null));
    expect($("home-check-result").textContent).toBe("");
    await check("Home page checked: 2 problems");
  });
});

describe("robots.txt and the favicon", () => {
  it("a robots.txt that answers a server error leaves the favicon's rule unknown", async () => {
    site[`${SITE}/robots.txt`] = { status: 503, headers: { "content-type": "text/html" }, text: "" };
    await audit();
    await check("Home page checked: 2 problems");
    expect(rowText("Favicon")).toBe(`format ${FAV} 64×64 px, SVG · robots.txt not checked: it couldn't be read`);
    expect($("ft-favicon").textContent).toBe("Home page: the favicon's format isn't one Google lists (SVG)");
  });

  it("a Googlebot group that disallows the favicon blocks it, though * allows everything", async () => {
    site[`${SITE}/robots.txt`] = { status: 200, headers: { "content-type": "text/plain" }, text: "User-agent: Googlebot\nDisallow: /favicon.svg\n\nUser-agent: *\nAllow: /\n" };
    await audit();
    await check("Home page checked: 3 problems");
    expect($("ft-favicon").textContent).toBe("Home page: robots.txt blocks Google from the favicon");
    resetSite();
  });
});

describe("noindex", () => {
  it("a noindex home page drops both findings, and the fold says why", async () => {
    site[HOME] = html(homeHtml({ robots: "noindex, follow" }));
    await audit();
    await check("Home page checked: it is set to noindex");
    expect(fixFirstIds()).not.toContain("favicon");
    expect(fixFirstIds()).not.toContain("site-name");
    expect(words($("site-block-slot").querySelector(".home-noindex"))).toBe("The home page is set to noindex, so Needle lists no favicon or site name findings for it.");
    resetSite();
  });

  it("a noindex audited page keeps both", async () => {
    await audit({ robots: "noindex" });
    await check("Home page checked: 2 problems");
    expect(fixFirstIds()).toEqual(expect.arrayContaining(["noindex-meta", "favicon", "site-name"]));
  });
});

describe("the home page itself", () => {
  const svgIcon = { rel: "icon", href: FAV, sizes: "any", type: "image/svg+xml", inHead: true, hrefCut: false };

  it("its own data is the home page's: a missing favicon is listed with no click and no request, and the fold opens itself", async () => {
    $("site-block").open = false;
    await audit({ url: HOME, icons: [] });
    const n = requests.length;
    expect(rowText("Favicon")).toBe('missing no <link rel="icon"> on the home page');
    expect(fixFirstIds()).toContain("favicon");
    expect($("site-block").open).toBe(true);
    expect($("home-check")).toBeNull();
    await settle();
    expect(urlsSince(n)).toEqual([]);
  });

  it("\"Check the favicon\" requests the favicon's headers only, never the home page", async () => {
    await audit({ url: HOME, icons: [svgIcon] });
    expect($("home-check").textContent).toBe("Check the favicon");
    const n = requests.length;
    await check("Home page checked: 1 problem");
    expect(requests.slice(n)).toEqual([[{ url: FAV, body: false }]]);
    expect($("ft-favicon").textContent).toBe("Home page: the favicon's format isn't one Google lists (SVG)");
  });

  it("an answer for an audit that is over is dropped: Refresh while the popup measures the favicon, then it loads", async () => {
    await audit({ url: HOME, icons: [svgIcon] });
    let release;
    imageHold = new Promise((r) => { release = r; });
    const n = images.length;
    $("home-check").click();
    await vi.waitFor(() => expect(images.length).toBe(n + 1));
    await startNewAudit();
    release();
    imageHold = null;
    await settle();
    await settle();
    expect($("home-check").textContent).toBe("Check the favicon");
    expect($("home-check-result").textContent).toBe("");
    expect(said()).not.toMatch(/^Home page checked/);
  });

  it("the server check's X-Robots-Tag counts: a noindex home page lists nothing, and the fold says so", async () => {
    // The server check reads the tab's address (the demo page), here the home page.
    site[FX.url] = { ...FX.pages[FX.url], headers: { ...FX.pages[FX.url].headers, "x-robots-tag": "noindex" } };
    try {
      await audit({ url: HOME, icons: [] });
      expect(words($("site-block-summary"))).toBe("Site name and favicon noindex home page");
      expect($("site-block").dataset.finding).toBeUndefined();
      expect(fixFirstIds()).not.toContain("favicon");
    } finally { resetSite(); }
  });

  it("a finding that only the server check brings (robots.txt blocks the favicon) opens the closed fold", async () => {
    const robots = `${SITE}/robots.txt`;
    let release;
    hold = { url: robots, promise: new Promise((r) => { release = r; }) };
    answer = { url: HOME, icons: [svgIcon] };
    try {
      document.querySelector("#panel-onpage [data-refresh='onpage']").click();
      await vi.waitFor(() => expect($("home-check-result")?.textContent).toBe("Available once the server check has answered."));
      expect($("site-block").dataset.finding).toBeUndefined();
      expect($("site-block").open).toBe(false);
      site[robots] = { status: 200, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow: /favicon.svg\n" };
      release();
      hold = null;
      await vi.waitFor(() => expect($("site-block").dataset.finding).toBe("1"));
      expect($("site-block").open).toBe(true);
      expect($("ft-favicon").textContent).toBe("Home page: robots.txt blocks Google from the favicon");
      await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
    } finally { resetSite(); }
  });

  it("a fold the reader closed while it holds a finding stays closed when it is drawn again", async () => {
    const wide = `${SITE}/img/wide-icon.png`;
    await audit({ url: HOME, icons: [{ rel: "icon", href: wide, sizes: "32x16", type: "image/png", inHead: true, hrefCut: false }] });
    expect($("site-block").dataset.finding).toBe("1");
    expect($("site-block").open).toBe(true);
    $("site-block").open = false;
    // The favicon doesn't show in the preview: the fold is drawn again, with a note.
    $("panel-onpage").querySelector("img#g-favicon").dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(rowText("Favicon")).toContain("Needle couldn't show it"));
    expect($("site-block").dataset.finding).toBe("1");
    expect($("site-block").open).toBe(false);
  });
});

describe("a favicon that didn't show in the preview", () => {
  it("is noted for its own address only: the home page's other favicon still shows after the check", async () => {
    const own = `${SITE}/img/deep-icon.png`;
    await audit({ icons: [{ rel: "icon", href: own, sizes: "", type: "image/png", inHead: true, hrefCut: false }] });
    const img = $("panel-onpage").querySelector("img#g-favicon");
    expect(img.getAttribute("src")).toBe(own);
    img.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect($("panel-onpage").querySelector("img#g-favicon")).toBeNull());
    await check("Home page checked: 2 problems");
    expect($("panel-onpage").querySelector(".serp-preview img#g-favicon").getAttribute("src")).toBe(FAV);
    expect(rowText("Favicon")).not.toContain("Needle couldn't show it");
  });
});
