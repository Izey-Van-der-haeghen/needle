// @vitest-environment jsdom
// Step 20 of 1.1.0, N2: the Accessibility basics card and its findings add no announcement of their own.
// The audit's one sentence still says exactly the verdict and the score the screen shows (the score never
// counts them: tests/a11y-1.1.0.test.js). (tests/popup-announcements.test.js is
// frozen: new announcement checks get their own file, notes/design-1.1.0/SCHEDULE.md, "Hot-spot files".)
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";
import { A11Y_PROBLEMS } from "./fixtures/a11y-1.1.0.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

beforeAll(async () => {
  await loadPopup({ onpage: { a11y: A11Y_PROBLEMS }, scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }] });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

it("says 'Page analysed', the verdict and the score, exactly as the verdict card shows them, with the card drawn", async () => {
  await wait(/^Page analysed: /);
  expect($("a11y-card")).not.toBeNull();
  expect(document.querySelector("#findings-slot").textContent).toContain("3 form fields without a label");
  const verdict = $("verdict-slot").querySelector(".verdict-title").textContent;
  const score = $("verdict-slot").querySelector(".health").textContent.match(/^Score (\d+)\/100$/)?.[1];
  expect(said()).toBe(`Page analysed: ${verdict}, score ${score}`);
});

it("opening and closing the card, and its lists, says nothing", async () => {
  const before = said();
  const card = $("a11y-card");
  card.open = false;
  card.dispatchEvent(new Event("toggle"));
  card.open = true;
  card.dispatchEvent(new Event("toggle"));
  card.querySelectorAll("details.sub").forEach((d) => { d.open = true; d.dispatchEvent(new Event("toggle")); });
  await new Promise((r) => setTimeout(r, 50));
  expect(said()).toBe(before);
  expect(card.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull();
});
