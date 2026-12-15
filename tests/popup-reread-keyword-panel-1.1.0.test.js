// @vitest-environment jsdom
// The side panel and "Check a keyword". The panel's re-read after a reload waits while the reader types in the box
// (rereadAfterTyping): it would redraw On-page under them. But the box stays the panel's focused element when the
// reader clicks into the page, fixes something and reloads it: the panel has lost system focus, the box's blur has
// already fired, and the panel kept the audit from before the reload, with nothing saying it was stale, until the
// reader came back and left the box. 1.0.3 read every reload again. Now the re-read waits only while the panel itself
// has focus; the phrase and its check carry over as before.
import { it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, $ } from "./helpers/fix-tracker.js";

const page = { doc: "doc-1", title: "Old title of the page" };
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
/** The tab reloads: a new document, with a new title. */
function reload(doc, title) {
  popup.tab.status = "loading";
  updated({ status: "loading" });
  Object.assign(page, { doc, title });
  popup.tab.status = "complete";
  updated({ status: "complete" });
}
const typeAndCheck = async (phrase) => {
  const box = $("kw-input");
  box.focus();
  box.value = phrase;
  box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(new RegExp(`"${phrase}" appears in`)));
  return box;
};

it("reads a reloaded page again while the box keeps focus in a panel that has lost focus, and waits while the panel has it", async () => {
  popup = await loadPopup({
    panel: true,
    tabHandlers: {
      ANALYZE_ONPAGE: () => ({ ...FX.onpage, title: page.title, doc: page.doc, readyState: "complete" }),
      READY_STATE: () => ({ readyState: "complete", doc: page.doc })
    }
  });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
  expect($("panel-onpage").textContent).toContain("Old title of the page");
  const box = await typeAndCheck("brake pads");

  // The reader clicks into the page: the panel loses system focus, the box's blur fires, and the box stays the
  // panel's focused element.
  const hasFocus = document.hasFocus;
  document.hasFocus = () => false;
  box.dispatchEvent(new FocusEvent("blur"));
  window.dispatchEvent(new FocusEvent("blur"));
  expect(document.activeElement).toBe(box);
  const n = audits();
  reload("doc-2", "New title after the fix");
  await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
  await vi.waitFor(() => expect($("panel-onpage").textContent).toContain("New title after the fix"), { timeout: 4000 });
  expect($("kw-input").value).toBe("brake pads");
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });

  // The panel has focus and the reader is in the box: the re-read waits for them, as before.
  document.hasFocus = hasFocus;
  const again = await typeAndCheck("disc brakes");
  expect(document.hasFocus()).toBe(true);
  const m = audits();
  reload("doc-3", "Third title");
  // Past the 400 ms after Chrome's "complete" and one round of asking the page (2 s).
  await new Promise((r) => setTimeout(r, 2600));
  expect(audits()).toBe(m);
  expect(document.activeElement).toBe(again);
  expect($("panel-onpage").textContent).toContain("New title after the fix");
  // Leaving the box starts it.
  $("kw-check").focus();
  await vi.waitFor(() => expect(audits()).toBe(m + 1), { timeout: 3000 });
  await vi.waitFor(() => expect($("panel-onpage").textContent).toContain("Third title"), { timeout: 4000 });
  expect($("kw-input").value).toBe("disc brakes");
}, 25000);
