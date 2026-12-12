// @vitest-environment jsdom
// Step 9 of 1.1.0, X10: "Title in Google" is part of the On-page tab the audit draws. It says nothing in
// #sr-status of its own, also not when the same-title result arrives after "Page analysed: …": that
// sentence stays the last one said, and the block holds no live region that would speak over it.
// (tests/popup-announcements.test.js is frozen: new announcements get their own file.)
import { it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said } from "./helpers/announce.js";
import { startNewAudit, settle } from "./helpers/stale.js";
import { snapText } from "../lib/changes.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const entry = () => ({ snap: { v: 3, title: snapText(FX.onpage.title), canonical: "", robots: "", xRobotsTag: "" }, ts: Date.now() - 3600 * 1000, prev: null, prevTs: null });
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

const log = [];
beforeAll(async () => {
  await loadPopup({
    local: { snapshots: { [`${SITE}/a/`]: entry(), [`${SITE}/b/`]: entry() } },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  new MutationObserver(() => log.push(said())).observe(document.getElementById("sr-status"), { childList: true, characterData: true, subtree: true });
});

it("after the same-title result is drawn, the audit's own sentence is still the last one said", async () => {
  await startNewAudit();
  const audit = said();
  expect(audit).toMatch(/^Page analysed: /);
  await vi.waitFor(() => expect(document.querySelector("#title-link")?.textContent).toContain("2 other pages of the 2 you audited"), { timeout: 3000 });
  await settle();
  await settle();
  expect(said()).toBe(audit);
  expect(log.filter(Boolean).at(-1)).toBe(audit);
  expect(log.filter((s) => s && !/^Page analysed: /.test(s))).toEqual([]);
});

it("holds no live region, alert or status of its own", () => {
  const slot = document.getElementById("title-link-slot");
  expect(slot.querySelector("#title-link")).not.toBeNull();
  expect(slot.querySelectorAll("[aria-live], [role=status], [role=alert], [role=log]")).toHaveLength(0);
  expect(slot.closest("[aria-live]")).toBeNull();
});
