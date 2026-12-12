// @vitest-environment jsdom
// Step 8 of 1.1.0: an instant meta refresh to another address in the server HTML makes the verdict
// "Redirected", as an HTTP redirect does (the spec's test 34), and the audit's one sentence says exactly
// the verdict and the score the screen shows. The Server answer card says "redirects at once", Fix this
// first leads with meta-refresh (high), and the crawler card has nothing to compare. (A self-refresh and a
// delayed refresh leave the verdict alone: tests/meta-refresh-1.1.0.test.js.) tests/popup-announcements.test.js
// is frozen, so this check has its own file (notes/design-1.1.0/SCHEDULE.md, "Hot-spot files").
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const SERVED = FX.pages[FX.url].text.replace("<head>", '<head>\n  <meta http-equiv="refresh" content="0; url=/new-repairs/">');
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = r.url === FX.url ? { ...FX.pages[FX.url], text: SERVED } : FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

beforeAll(async () => {
  await loadPopup({ scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }] });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

it("says 'Redirected' and the score, exactly as the verdict card shows them", async () => {
  await wait(/^Page analysed: /);
  const verdict = $("verdict-slot").querySelector(".verdict-title").textContent;
  const score = $("verdict-slot").querySelector(".health").textContent.match(/^Score (\d+)\/100$/)?.[1];
  expect(verdict).toBe("Redirected");
  expect(score).toMatch(/^\d+$/);
  expect(said()).toBe(`Page analysed: ${verdict}, score ${score}`);
  expect($("verdict-slot").querySelector(".verdict-reasons").textContent).toContain("This page redirects at once to https://www.riverside-bikes.example/new-repairs/ (meta refresh)");
});

it("shows the refresh in the Server answer card and leads Fix this first with meta-refresh", () => {
  const card = [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Server answer");
  const t = $("server-refresh-meta").querySelector(".tag");
  expect(card.contains(t)).toBe(true);
  expect(word(t)).toBe("redirects at once");
  expect(t.classList.contains("bad")).toBe(true);
  const first = document.querySelector("#findings-slot li.finding");
  expect(first.querySelector('details[data-fid="meta-refresh"]')).not.toBeNull();
  expect(first.querySelector(".finding-title").textContent).toBe("This page redirects at once (meta refresh)");
});

it("compares nothing in the crawler card: the server sent a page that moves on at once", async () => {
  await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 3000 });
  expect($("crawler-card").textContent).toContain("The server sent a page that moves on at once (meta refresh), so there is nothing to compare.");
});
