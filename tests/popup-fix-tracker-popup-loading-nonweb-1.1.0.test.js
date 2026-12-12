// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its third review round), in the toolbar popup. The popup opened on a tab
// that is still loading reads it again once it has loaded (tests/popup-fix-tracker-popup-loading-1.1.0.test.js), but
// only a web page: a browser page (here the new tab page) that is still loading shows "Open a web page to audit it",
// and that stays once it has loaded. Nothing is read from it.
import { describe, it, expect, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { scripting, $ } from "./helpers/fix-tracker.js";

let popup;
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const reads = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;

beforeAll(async () => {
  popup = await loadPopup({ scripting, tab: { url: "chrome://newtab/", status: "loading" } });
});

describe("the toolbar popup opened on a browser page that is still loading", () => {
  it("says it audits web pages only, and still does once the page has loaded, without reading it", async () => {
    expect($("panel-onpage").textContent).toContain("Open a web page to audit it");
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await new Promise((r) => setTimeout(r, 900));
    await settle();
    expect($("panel-onpage").textContent).toContain("Open a web page to audit it");
    expect($("panel-technical").textContent).toContain("Open a web page to audit it");
    expect(reads()).toBe(0);
  });
});
