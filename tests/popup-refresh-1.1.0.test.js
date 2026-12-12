// @vitest-environment jsdom
// Step 8 of 1.1.0 in the real popup (the spec's tests 35 and 40): the demo page's server HTML carries a
// delayed meta refresh to another address, and the page names itself with two generator tags. The Server
// answer card shows the refresh, Fix this first has meta-refresh (medium), the verdict stays as it was, and
// the Technical tab ends with the Platform card. The tab is the page the browser stays on for 5 seconds;
// Needle reads the server HTML of this address, as the spec's real-browser check asks.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const TARGET = "https://www.riverside-bikes.example/booking/";
const SERVED = FX.pages[FX.url].text.replace("<head>", '<head>\n  <meta http-equiv="refresh" content="5; url=/booking/">');
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = r.url === FX.url ? { ...FX.pages[FX.url], text: SERVED } : FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const serverCard = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Server answer");
const serverRow = (label) => [...serverCard().querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label)?.querySelector(".v");

beforeAll(async () => {
  await loadPopup({
    activeTab: "technical",
    onpage: { generators: ["WordPress 6.7.1", "WooCommerce 9.4.2"] },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

describe("a delayed meta refresh in the server HTML", () => {
  it("shows in the Server answer card, after Redirects, with its delay and address", () => {
    const labels = [...serverCard().querySelectorAll(".row .k")].map((k) => k.textContent);
    expect(labels.slice(labels.indexOf("Redirects"), labels.indexOf("Redirects") + 3)).toEqual(["Redirects", "Meta refresh", "X-Robots-Tag"]);
    const v = serverRow("Meta refresh");
    const t = v.querySelector(".tag");
    expect(word(t)).toBe("redirects after 5 s");
    expect(t.classList.contains("warn")).toBe(true);
    expect(v.querySelector(".mono").textContent).toBe(TARGET);
  });

  it("is a medium finding in Fix this first, with Google's reading and WCAG's F40", () => {
    const fold = document.querySelector('#findings-slot details[data-fid="meta-refresh"]');
    expect(fold).not.toBeNull();
    const item = fold.closest("li.finding");
    expect(item.querySelector(".finding-title").textContent).toBe("This page redirects after 5 seconds (meta refresh)");
    expect(item.textContent).toMatch(/Medium/);
    expect(fold.textContent).toContain(`It sends visitors to ${TARGET} after 5 seconds. Google treats a delayed refresh as a temporary redirect`);
    expect(fold.textContent).toContain("(technique F40)");
  });

  it("leaves the verdict as it was: only an instant refresh is a redirect", () => {
    expect($("verdict-slot").querySelector(".verdict-title").textContent).not.toBe("Redirected");
  });
});

describe("the Platform card", () => {
  it("is the last card in Technical, with each generator tag, as information only", () => {
    const panel = $("panel-technical");
    const card = $("platform-card");
    expect(card).not.toBeNull();
    const cards = [...panel.querySelectorAll(".card")];
    expect(cards.at(-1)).toBe(card);
    expect(card.querySelector("h2").textContent).toBe("Platform");
    expect([...card.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["WordPress 6.7.1", "WooCommerce 9.4.2"]);
    expect(card.querySelector(".tag.bad, .tag.warn")).toBeNull();
  });
});
