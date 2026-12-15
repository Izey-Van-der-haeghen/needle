// @vitest-environment jsdom
// Final check of 15 December 2026 (R2M-2): the behaviour that Settings, the welcome note, the privacy policy, the
// README and the store listing describe (tests/side-panel-reading-texts-1.1.0.test.js). Without access to websites,
// the side panel audits the next page of the same website in the tab the user clicked Needle on, because Chrome still
// shows that tab's address (activeTab). A page on another website, whose address Chrome hides, is not read: the panel
// asks for a click on the Needle button. If this changes, change those texts with it.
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

it("follows a same-site page in the clicked tab without access to websites, and not a page Chrome hides", async () => {
  // The page reads as the demo page, at the address the tab shows.
  popup = await loadPopup({ panel: true, allSites: false, tabHandlers: { ANALYZE_ONPAGE: () => ({ ...FX.onpage, url: popup?.tab.url || FX.url }) } });
  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(FX.url)), { timeout: 4000 });
  const before = audits();

  // The reader follows a link to another page of the same website: Chrome still shows the address.
  const next = new URL("/repairs/brakes/", FX.url).href;
  Object.assign(popup.tab, { url: next, status: "complete" });
  updated();
  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(next)), { timeout: 4000 });
  await vi.waitFor(() => expect(audits()).toBeGreaterThan(before), { timeout: 4000 });

  // Then to another website: Chrome hides the address from the panel, and Needle doesn't read the page.
  await new Promise((r) => setTimeout(r, 500));
  const read = audits();
  Object.assign(popup.tab, { url: undefined, status: "complete" });
  updated();
  await vi.waitFor(() => expect($("panel-onpage").textContent).toContain("Click the Needle button to audit this tab"), { timeout: 4000 });
  expect(audits()).toBe(read);
});
