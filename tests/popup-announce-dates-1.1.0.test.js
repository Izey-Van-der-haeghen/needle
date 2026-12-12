// @vitest-environment jsdom
// Step 21 of 1.1.0 (X14): dates-conflict only matters in search results, so on a noindex page it is left
// out of Fix this first. The audit's one sentence is still the verdict and the score the screen shows, and
// the noindex note that follows it counts dates-conflict exactly as the card's "N left out" does.
// "Dates on this page" is drawn with the AI tab and says nothing of its own. (tests/popup-announcements.test.js
// is frozen: new announcements get their own file, notes/design-1.1.0/SCHEDULE.md, "Hot-spot files".)
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
/** The demo site's server, as the fixture has it. */
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const ARTICLE = { type: "Article", raw: { "@context": "https://schema.org", "@type": "Article", headline: "Puncture repairs", datePublished: "2026-10-30", dateModified: "2026-11-20" } };

beforeAll(async () => {
  await loadPopup({
    onpage: {
      robots: "noindex",
      og: { ...FX.onpage.og, type: "article" },
      schema: [...FX.onpage.schema, ARTICLE],
      visibleDates: [{ i: 0, datetime: "2026-11-03", text: "3 November 2026", role: "published", label: "", visible: true }],
      metaDates: { published: "", modified: "" }
    },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

describe("a noindex article whose dates disagree", () => {
  it("says the audit's one sentence, as the verdict card shows it", async () => {
    await wait(/^Page analysed: /);
    const verdict = $("verdict-slot").querySelector(".verdict-title").textContent;
    const score = $("verdict-slot").querySelector(".health").textContent.match(/^Score (\d+)\/100$/)?.[1];
    expect(said()).toBe(`Page analysed: ${verdict}, score ${score}`);
  });

  it("counts dates-conflict in the noindex note, as the card's 'N left out' does", async () => {
    const note = await wait(/^\d+ findings? left out while the page is noindex$/);
    const n = Number(note.match(/^(\d+)/)[1]);
    const card = $("findings-card");
    const left = [...card.querySelectorAll("summary .tag")].map(word).find((t) => /left out$/.test(t));
    expect(left).toBe(`${n} left out`);
    const titles = [...card.querySelectorAll('[data-fid="left-out"] li')].map((li) => li.textContent);
    expect(titles).toHaveLength(n);
    expect(titles).toContain("1 problem with the page's dates");
    expect(card.querySelector('details[data-fid="dates-conflict"]')).toBeNull();
    // The noindex finding's why names what the list leaves out, dates among them.
    expect(card.querySelector('details[data-fid="noindex-meta"]').textContent).toContain(", trust signals, the title in Google, dates and starter placeholders.");
  });
});
