// @vitest-environment jsdom
// "N findings left out while the page is noindex" is said 1.5 s after the list that left them out. An audit
// that is over must not speak: after Refresh (or a tab switch in the side panel) within those 1.5 s, the old
// page's sentence used to land on the new audit and cut off its own "Page analysed: …" (seen in CI on
// 12 December 2026, where the popup tests run faster than the timer).
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));

const $ = (id) => document.getElementById(id);
const LEFT_OUT = /^\d+ findings? left out while the page is noindex$/;

it("a noindex page's left-out sentence is dropped once a new audit has started", async () => {
  let noindex = true;
  await loadPopup({ tabHandlers: { ANALYZE_ONPAGE: () => ({ ...FX.onpage, robots: noindex ? "noindex" : "", description: "" }) } });
  const said = [];
  new MutationObserver(() => { if ($("sr-status").textContent) said.push($("sr-status").textContent); })
    .observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  // The noindex list is drawn; its sentence is due in 1.5 s. Refresh now, with a page that is indexable.
  noindex = false;
  said.length = 0;
  $("panel-onpage").querySelector("[data-refresh='onpage']").click();
  await vi.waitFor(() => expect(said.some((t) => /^Page analysed/.test(t))).toBe(true), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 1800));
  expect(said.filter((t) => LEFT_OUT.test(t))).toEqual([]);
  expect($("sr-status").textContent).toMatch(/^Page analysed/);
});
