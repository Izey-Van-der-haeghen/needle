// @vitest-environment jsdom
// Final check of 15 December 2026, fix-up round 1: with access to websites, the side panel follows "each tab you
// switch to and each page you open in it", as Settings, the privacy policy, the README and the store listing say.
// That includes a link to another website in the tab the user clicked Needle on: without access, Chrome hides that
// page's address and the panel shows "Allow access to websites" (tests/side-panel-follows-same-site-1.1.0.test.js);
// with access, the panel audits it. If this changes, change those texts with it.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { displayUrl } from "../lib/popup-helpers.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const updated = () => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, { status: "complete" }, { ...popup.tab }));

it("with access to websites, follows a page of another website in the clicked tab", async () => {
  popup = await loadPopup({ panel: true, allSites: true, tabHandlers: { ANALYZE_ONPAGE: () => ({ ...FX.onpage, url: popup?.tab.url || FX.url }) } });
  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(FX.url)), { timeout: 4000 });
  await new Promise((r) => setTimeout(r, 500));
  const before = audits();

  // The reader follows a link to another website in the same tab: with access, Chrome shows the address.
  const other = "https://other-website.example/page/";
  Object.assign(popup.tab, { url: other, status: "complete" });
  updated();
  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(other)), { timeout: 4000 });
  await vi.waitFor(() => expect(audits()).toBeGreaterThan(before), { timeout: 4000 });
  expect($("panel-onpage").textContent).not.toContain("Click the Needle button to audit this tab");
});
