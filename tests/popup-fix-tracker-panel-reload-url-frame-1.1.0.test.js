// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F1 (P1), on a page with a frame that keeps loading (a widget, an
// ad). In a side panel opened with the toolbar button on the page itself, the first reload's "loading" names the page's
// own address (Chrome hasn't named one for the tab yet), and no "complete" comes while the frame loads. The audit of
// the reloaded page follows once the page says it has loaded, once. The other presses:
// popup-fix-tracker-panel-reload-url-1.1.0.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { $, line, unchangedThen } from "./helpers/fix-tracker.js";
import { panelOnPage, SENTENCE } from "./helpers/panel-on-page.js";

let popup;
let page;
const loadings = [];
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  ({ popup, page } = await panelOnPage());
  popup.chrome.tabs.onUpdated.addListener((tabId, info) => { if (info.status === "loading") loadings.push(info); });
});

describe("I've fixed it, check again, the first press in a side panel opened on a page whose frame keeps loading", () => {
  it("its reload names the address and never says complete: the audit follows once the page says it has loaded, once", async () => {
    popup.setReload("frame");
    page.onCommit = () => {
      page.readyState = "interactive";
      setTimeout(() => { page.readyState = "complete"; }, 300);
    };
    const before = audits();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 8000 });
    expect(loadings).toEqual([{ status: "loading", url: popup.tab.url }]);
    expect(line()).toMatch(unchangedThen(SENTENCE));
    expect(popup.tab.status).toBe("loading");
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
    // Past the panel's 400 ms after the "loading" and a round of asking the page (2 s): one audit, not two.
    await quiet(2600);
    expect(audits()).toBe(before + 1);
    expect($("findings-slot").textContent).not.toContain("The page hasn't finished loading");
  });
});
