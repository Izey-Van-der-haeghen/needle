// @vitest-environment jsdom
// Step 24 of 1.1.0 (X16): schema-placeholder only matters in search results, so on a noindex page it is left
// out of Fix this first. The audit's one sentence is still the verdict and the score the screen shows, the
// noindex note that follows it counts schema-placeholder exactly as the card's "N left out" does, and the
// noindex finding names starter placeholders among what the list leaves out. A starter's Copy is told by
// its toast, the role="status" #copy-toast (tests/popup-schema-starter-1.1.0.test.js).
// (tests/popup-announcements.test.js is frozen: new announcements get their own file.)
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const ARTICLE = { type: "Article", raw: { "@context": "https://schema.org", "@type": "Article", headline: "Puncture repairs", author: { "@type": "Person", name: "REPLACE: the author's name, as the byline shows it" } } };

beforeAll(async () => {
  await loadPopup({
    onpage: { robots: "noindex", schema: [...FX.onpage.schema, ARTICLE] },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

describe("a noindex page with a starter placeholder left in its structured data", () => {
  it("says the audit's one sentence, as the verdict card shows it", async () => {
    await wait(/^Page analysed: /);
    const verdict = $("verdict-slot").querySelector(".verdict-title").textContent;
    const score = $("verdict-slot").querySelector(".health").textContent.match(/^Score (\d+)\/100$/)?.[1];
    expect(said()).toBe(`Page analysed: ${verdict}, score ${score}`);
  });

  it("counts schema-placeholder in the noindex note, as the card's 'N left out' does", async () => {
    const note = await wait(/^\d+ findings? left out while the page is noindex$/);
    const n = Number(note.match(/^(\d+)/)[1]);
    const card = $("findings-card");
    const left = [...card.querySelectorAll("summary .tag")].map(word).find((t) => /left out$/.test(t));
    expect(left).toBe(`${n} left out`);
    const titles = [...card.querySelectorAll('[data-fid="left-out"] li')].map((li) => li.textContent);
    expect(titles).toHaveLength(n);
    expect(titles).toContain("1 starter placeholder left in structured data");
    expect(card.querySelector('details[data-fid="schema-placeholder"]')).toBeNull();
    expect(card.querySelector('details[data-fid="noindex-meta"]').textContent).toContain(", dates and starter placeholders.");
  });
});
