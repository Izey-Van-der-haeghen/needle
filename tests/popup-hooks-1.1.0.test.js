// @vitest-environment jsdom
// Step 2 of 1.1.0: the audit's hook points in popup.js (onAuditStart, afterOnpage, afterTechnical) and
// findingInputs(), the one place Fix this first, the copies and the report take their findings from.
// Later steps add their own hooks and inputs; this proves the ones there today run where they should:
//   - afterOnpage: the saved link check comes back with the page (not after Refresh);
//   - afterTechnical: the server HTML is compared with the page after JavaScript;
//   - onAuditStart: a new audit starts without the last one's alternates check and image-size note;
//   - findingInputs: findings from the AI checks, the rendered page and the alternates check reach
//     Fix this first and Copy for a developer.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";
import { startNewAudit } from "./helpers/stale.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const ROBOTS = Object.keys(FX.pages).find((u) => u.endsWith("robots.txt"));
// The server: robots.txt also keeps ChatGPT search out (an AI answer bot, so a finding from the AI checks).
const pages = { ...FX.pages, [ROBOTS]: { ...FX.pages[ROBOTS], text: `User-agent: OAI-SearchBot\nDisallow: /\n\n${FX.pages[ROBOTS].text}` } };
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
// The page after JavaScript has far more words than the server HTML: a finding from the rendered page.
const rendered = { ...FX.rendered, wordCount: 5000 };
// A content photo whose file size isn't known yet, so "Measure it" shows.
const noAlt = FX.onpage.images.find((i) => i.altMissing);
const onpage = { images: FX.onpage.images.map((i) => (i === noAlt ? { ...i, bytes: 0 } : i)) };
// The link check saved on an earlier visit: one link broken.
const savedLink = FX.onpage.links.details.find((l) => l.href.endsWith("/bikes/")).href;
const saved = { [`linkcheck::${FX.url}`]: { ts: Date.now(), data: [{ url: savedLink, kind: "broken", status: 404 }] } };
// The Dutch alternate answers, but doesn't link back: a finding from the alternates check.
const NL = FX.onpage.hreflang.find((h) => h.lang === "nl-BE").href;
const fetch = vi.fn(async (url) => ({ ok: true, status: 200, url, redirected: false, body: null,
  headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
  text: async () => `<!doctype html><html lang="nl"><head><title>Herstellingen</title><link rel="canonical" href="${url}"></head><body><h1>Herstellingen</h1></body></html>` }));

const $ = (id) => document.getElementById(id);
const copied = [];
beforeAll(async () => {
  await loadPopup({
    allSites: true, onpage,
    local: { _cache: saved },
    tabHandlers: { GET_RENDERED: () => rendered },
    runtime: { FETCH_IMAGE_SIZES: ({ urls }) => ({ data: Object.fromEntries(urls.map((u) => [u, 300 * 1024])) }) },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  globalThis.fetch = window.fetch = fetch;
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  // The audit is done (the saved link check says its result after "Page analysed").
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false));
});

/** The IDs Fix this first shows, every one of them (Show all). */
function fixFirstIds() {
  if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
  return [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id.replace(/^ft-/, ""));
}
/** What Copy for a developer copies now. */
async function developerCopy() {
  const before = copied.length;
  $("copy-dev").click();
  await vi.waitFor(() => expect(copied.length).toBe(before + 1));
  return copied.at(-1);
}

describe("the audit's hooks run where they should", () => {
  it("afterOnpage: the link check saved on an earlier visit comes back with the page", () => {
    expect($("link-check-status").textContent).toMatch(/^1 link checked: 1 broken \(saved /);
    expect(fixFirstIds()).toContain("link-broken");
  });

  it("afterTechnical: once the server check is in, its HTML is compared with the page after JavaScript", async () => {
    await vi.waitFor(() => expect($("rendering-slot").textContent).toMatch(/JavaScript/));
    expect($("rendering-slot").textContent).not.toMatch(/could not compare/);
    await vi.waitFor(() => expect(fixFirstIds()).toContain("js-content"));
  });
});

describe("findingInputs: Fix this first and the copies take findings from every check", () => {
  it("the AI checks, the page after JavaScript and the alternates check each add theirs", async () => {
    $("hreflang-check").click();
    await wait("The alternate has problems");
    expect(fetch).toHaveBeenCalledWith(NL, expect.anything());
    const ids = fixFirstIds();
    const markdown = await developerCopy();
    for (const id of ["ai-blocked", "js-content", "hreflang-alternates"]) {
      expect(ids, id).toContain(id);
      expect(markdown, id).toContain($(`ft-${id}`).textContent);
    }
  });
});

describe("onAuditStart: Refresh starts without the last audit's results", () => {
  it("the alternates check, the image-size note and the saved link check are gone; the rest comes back", async () => {
    $("measure-images").click();
    await wait(/^Measured 1 image/);
    expect($("image-size-status").textContent).toMatch(/^Measured 1 image/);
    await startNewAudit();
    expect($("hreflang-cluster").textContent).toBe("");
    expect($("image-size-status").textContent).toBe("");
    expect($("measure-images").textContent).toBe("Measure it");
    expect($("link-check-status").textContent).toBe("");
    // The new audit's own hooks ran: the server HTML is compared again.
    await vi.waitFor(() => expect(fixFirstIds()).toContain("js-content"));
    const ids = fixFirstIds();
    expect(ids).toContain("ai-blocked");
    expect(ids).not.toContain("hreflang-alternates");
    expect(ids).not.toContain("link-broken");
  });
});
