// @vitest-environment jsdom
// The HTTP status row when the server turned Needle's check away (final check of 1.1.0, R1-EDGE-1, fix-up round 1):
// the verdict, Fix this first and the AI card already say the server sent Needle a bot check, asked it to slow
// down or was unavailable for now. The Technical tab's Server answer card and the report's Technical section
// showed the same status as a plain error (red, ✗) with nothing to say why. Now the status is a warning (!) with
// a note in words; a plain 404 stays an error.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { rawSnapshot } from "../lib/technical.js";
import { checkTurnedAway } from "../lib/popup-compute.js";
import { buildHtmlReport } from "../lib/export.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const CLOUDFLARE = '<!DOCTYPE html><html><head><title>Just a moment...</title><meta name="robots" content="noindex,nofollow"></head><body><script>window._cf_chl_opt = {cvId: "3"};</script></body></html>';
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };

describe("checkTurnedAway's note, for the status rows", () => {
  const tech = (status, html) => ({ status, raw: rawSnapshot(html) });
  it.each([
    ["bot check, not the page", 403, CLOUDFLARE],
    ["bot check, not the page", 503, CLOUDFLARE],
    ["asked Needle to slow down", 429, "<html>Too many</html>"],
    ["unavailable for now", 503, "<html>Back soon</html>"]
  ])("%s (HTTP %i)", (note, status, html) => {
    expect(checkTurnedAway(tech(status, html)).note).toBe(note);
  });
});

describe("the report's HTTP status row", () => {
  const report = (status, html) => {
    const technical = { status, finalUrl: FX.url, redirected: false, headers: {}, robotsTxt: null, sitemap: null, raw: rawSnapshot(html, FX.url) };
    const doc = new DOMParser().parseFromString(buildHtmlReport({ url: FX.url, onpage: { url: FX.url, robots: "", headings: [], images: [], links: { details: [] }, schema: [], hreflang: [], og: {}, twitter: {} },
      technical, geo: null, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null }), "text/html");
    return [...doc.querySelectorAll("#technical tr")].find((tr) => tr.querySelector("th").textContent === "HTTP status").querySelector("td");
  };

  it("a bot check at 403: a warning with the note, not an error", () => {
    const td = report(403, CLOUDFLARE);
    expect(td.querySelector(".tag").classList.contains("warn")).toBe(true);
    expect(word(td.querySelector(".tag"))).toBe("403");
    expect(td.querySelector(".muted").textContent).toBe("bot check, not the page");
  });

  it("a plain 404 stays an error, without a note", () => {
    const td = report(404, "<html><title>Not found</title></html>");
    expect(td.querySelector(".tag").classList.contains("bad")).toBe(true);
    expect(td.querySelector(".muted")).toBeNull();
  });
});

describe("the Technical tab's Server answer card, when the server sends Needle a bot check", () => {
  const pageFetchAll = (requests) => (requests || []).map((r) => {
    if (r.url === FX.url) return { ok: false, status: 403, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: CLOUDFLARE, truncated: false, ms: 40 };
    const p = FX.pages[r.url];
    if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
    return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
  });
  const serverCard = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Server answer");
  const serverRow = (label) => [...serverCard().querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label)?.querySelector(".v");

  beforeAll(async () => {
    await loadPopup({
      activeTab: "technical",
      scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
    });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  });
  afterAll(() => { vi.restoreAllMocks(); });

  it("the HTTP status row shows 403 as a warning, with the note in words", () => {
    const v = serverRow("HTTP status");
    const t = v.querySelector(".tag");
    expect(word(t)).toBe("403");
    expect(t.classList.contains("warn")).toBe(true);
    expect(t.classList.contains("bad")).toBe(false);
    expect(v.querySelector(".muted").textContent).toBe("bot check, not the page");
  });

  it("the verdict says Not verified, as the row does", () => {
    expect($("verdict-slot").querySelector(".verdict-title").textContent).toBe("Not verified");
  });
});
