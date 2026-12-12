// @vitest-environment jsdom
// Step 10 of 1.1.0, X11 step a, in the real popup: the Google preview shows this page's favicon and site
// name, and the "Site name and favicon" fold under "Title in Google" says where each comes from. The demo
// page is a deeper page that declares neither, so the rows say Google reads the home page's, never
// "missing". The favicon is requested only from a whole address on the web: never a cut one, never a local
// one on a public page (LOCAL_NOT_LOADED). An image that fails to show is a muted note, not a finding, and
// nothing here moves the score. Each audit below is a Refresh with another page answer.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { startNewAudit, settle } from "./helpers/stale.js";
import { LOCAL_NOT_LOADED } from "../lib/export.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;

const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const rowText = (label) => words([...$("site-block-slot").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label).querySelector(".v"));
const preview = () => $("panel-onpage").querySelector(".serp-preview");
const icon = (over = {}) => ({ rel: "icon", href: `${SITE}/favicon.png`, sizes: "32x32", type: "image/png", inHead: true, hrefCut: false, ...over });
const website = { type: "WebSite", raw: { "@context": "https://schema.org", "@type": "WebSite", name: "Riverside Bikes", url: `${SITE}/` } };
function fixFirstIds() {
  if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
  return [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id.replace(/^ft-/, ""));
}
const score = () => $("verdict-slot").querySelector(".health").textContent;

let answer = {};
/** Refresh, with the page answering these fields; resolves once the fold is drawn again. */
async function audit(fields) {
  answer = fields;
  await startNewAudit();
  await vi.waitFor(() => expect($("site-block")).not.toBeNull());
}

// The first audit's server check answers late, as on a slow site or a busy test runner: the page and its
// placeholder score are drawn first. The content script's injection (files) is not held.
let held = false;
const slowFirstServerCheck = (d) => new Promise((resolve) => {
  const first = !d.files && !held;
  if (first) held = true;
  setTimeout(() => resolve([{ result: undefined }]), first ? 150 : 0);
});

beforeAll(async () => {
  await loadPopup({ tabHandlers: { ANALYZE_ONPAGE: () => ({ ...FX.onpage, ...answer }) }, scripting: slowFirstServerCheck });
  await vi.waitFor(() => expect($("site-block")).not.toBeNull());
  // The audit is over once the report button is back: the server check has answered and the score is final.
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});

describe("a deeper page that declares no site name and no favicon (the demo page)", () => {
  it("the preview: the empty circle and the host, above the address, the title and the description", () => {
    const box = preview();
    expect([...box.children].map((c) => c.className)).toEqual(["g-site", "g-title", "g-desc"]);
    expect(box.querySelector("img")).toBeNull();
    expect(box.querySelector(".g-site .g-favicon-none").getAttribute("aria-hidden")).toBe("true");
    expect(words(box.querySelector(".g-sitename"))).toBe("riverside-bikes.example");
    expect(words(box.querySelector(".g-crumbs"))).toBe("riverside-bikes.example › repairs");
  });

  it("the fold under Title in Google: Google reads the home page's, never \"missing\"", () => {
    expect($("title-link-slot").nextElementSibling).toBe($("site-block-slot"));
    expect($("site-block").open).toBe(false);
    expect(rowText("Site name")).toBe("not declared on this page; Google reads the home page's");
    expect(rowText("Favicon")).toBe("not declared on this page; Google reads the home page's");
    expect($("site-block-slot").textContent).not.toMatch(/missing/i);
    // Closed, the fold says the same: nothing declared here, and no warning.
    expect(words($("site-block-summary"))).toBe("Site name and favicon not declared on this page");
    expect($("site-block-summary").querySelector(".tag.warn")).toBeNull();
  });
});

describe("this page's site name and favicon", () => {
  let before;
  beforeAll(() => { before = { ids: fixFirstIds(), score: score() }; });

  it("the site name from WebSite structured data, before og:site_name", async () => {
    await audit({ schema: [...FX.onpage.schema, website], og: { ...FX.onpage.og, siteName: "Riverside" } });
    expect(words(preview().querySelector(".g-sitename"))).toBe("Riverside Bikes");
    expect(rowText("Site name")).toBe("Riverside Bikes from WebSite structured data on this page; Google reads the home page's");
  });

  it("og:site_name when there is no WebSite node", async () => {
    await audit({ og: { ...FX.onpage.og, siteName: "Riverside" } });
    expect(words(preview().querySelector(".g-sitename"))).toBe("Riverside");
  });

  it("a favicon on the web shows in the preview with alt=\"\"; the row names it", async () => {
    await audit({ icons: [icon()] });
    const img = preview().querySelector(".g-site img#g-favicon");
    expect(img.getAttribute("src")).toBe(`${SITE}/favicon.png`);
    expect(img.getAttribute("alt")).toBe("");
    expect(rowText("Favicon")).toBe(`${SITE}/favicon.png declared on this page; Google uses the home page's`);
  });

  it("neither moves the score or adds to Fix this first", async () => {
    expect(before.score).toMatch(/^Score \d+\/100$/);
    await audit({ icons: [icon()], schema: [...FX.onpage.schema, website] });
    expect(fixFirstIds()).toEqual(before.ids);
    expect(score()).toBe(before.score);
  });
});

describe("no request for an address Needle must not load", () => {
  it("a local favicon on a public page: no image anywhere, and the row says why", async () => {
    await audit({ icons: [icon({ href: "http://192.168.1.1/favicon.ico" })] });
    expect([...document.querySelectorAll("img")].filter((i) => (i.getAttribute("src") || "").includes("192.168.1.1"))).toEqual([]);
    expect(preview().querySelector(".g-favicon-none")).not.toBeNull();
    expect(rowText("Favicon")).toContain(LOCAL_NOT_LOADED.toLowerCase());
  });

  it("a cut address: no image anywhere, and the row says why", async () => {
    const href = `${SITE}/${"a".repeat(500 - SITE.length - 1)}`;
    await audit({ icons: [icon({ href, hrefCut: true })] });
    expect([...document.querySelectorAll("img")].filter((i) => (i.getAttribute("src") || "").includes("aaaa"))).toEqual([]);
    expect(rowText("Favicon")).toContain("address cut at 500 characters, not loaded");
  });

  it("a javascript: favicon in <head>: no image anywhere, and the row says why", async () => {
    await audit({ icons: [icon({ href: "javascript:alert(1)" })] });
    expect([...document.querySelectorAll("img")].filter((i) => /^\s*javascript:/i.test(i.getAttribute("src") || ""))).toEqual([]);
    expect(preview().querySelector(".g-favicon-none")).not.toBeNull();
    expect(rowText("Favicon")).toContain("javascript:alert(1) not a web address, not loaded");
  });
});

describe("a favicon that fails to show", () => {
  it("another image's error leaves the favicon alone (a broken og:image or thumbnail)", async () => {
    await audit({ icons: [icon()] });
    const other = [...document.querySelectorAll("img")].find((i) => i.id !== "g-favicon" && i.getAttribute("src"));
    expect(other).toBeTruthy();
    other.dispatchEvent(new Event("error"));
    await settle();
    expect(preview().querySelector("img#g-favicon")).not.toBeNull();
    expect(rowText("Favicon")).not.toContain("Needle couldn't show it");
  });

  it("becomes the empty circle and a muted note; no finding, the open fold stays open", async () => {
    await audit({ icons: [icon()] });
    const ids = fixFirstIds();
    $("site-block").open = true;
    preview().querySelector("img#g-favicon").dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(rowText("Favicon")).toContain("Needle couldn't show it"));
    expect(preview().querySelector("img")).toBeNull();
    expect(preview().querySelector(".g-site .g-favicon-none").getAttribute("aria-hidden")).toBe("true");
    expect([...$("site-block-slot").querySelectorAll(".row .tag")].map((t) => t.className)).toEqual([]);
    expect($("site-block").open).toBe(true);
    expect(fixFirstIds()).toEqual(ids);
  });

  it("the next audit tries again", async () => {
    await audit({ icons: [icon()] });
    expect(preview().querySelector("img#g-favicon")).not.toBeNull();
    expect(rowText("Favicon")).not.toContain("Needle couldn't show it");
  });
});
