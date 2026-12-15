// @vitest-environment jsdom
// The toolbar popup opened on a page that is still loading reads it again once it has loaded (step 27b of 1.1.0).
// That read draws On-page, Technical and AI again, and keyboard focus inside them fell to <body>: a keyboard or
// screen-reader user lost their place without a word, and on "Check a keyword" the Tab to Check that starts the
// deferred re-read lost the Check button. Now focus the redraw took away comes back: to the same control when it is
// drawn again, else to its tab panel, as Refresh keeps it. Focus the reader moved meanwhile stays where they put it.
import { it, expect, vi, beforeAll } from "vitest";
import { $ } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

let t;
beforeAll(async () => { t = await openOnLoadingTab(); });

/** The page is loading again (Refresh reads it half-loaded, so the popup waits for its load once more). */
async function loadingAgain() {
  t.state.loading = true;
  t.popup.tab.status = "loading";
  const n = t.audits();
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1));
  await t.finished();
}
/** The page loads, and the popup's re-read of it is drawn. */
async function loadedAndRead(start = () => pageLoaded(t)) {
  const n = t.audits();
  start();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 4000 });
  await t.finished();
  await new Promise((r) => setTimeout(r, 50));
}
const where = () => document.activeElement?.id || document.activeElement?.tagName;

it("gives focus back to Fix this first's summary after the re-read", async () => {
  $("findings-summary").focus();
  expect(where()).toBe("findings-summary");
  await loadedAndRead();
  expect(where()).toBe("findings-summary");
  expect(document.activeElement.isConnected).toBe(true);
});

it("keeps focus on Check after the Tab from the keyword box that starts the re-read, and Check works", async () => {
  await loadingAgain();
  const box = $("kw-input");
  box.focus();
  box.value = "brake pads";
  pageLoaded(t);
  // Past the 400 ms after Chrome's "complete": the re-read waits while the reader is in the box.
  await new Promise((r) => setTimeout(r, 700));
  await loadedAndRead(() => $("kw-check").focus());
  expect(where()).toBe("kw-check");
  expect($("kw-input").value).toBe("brake pads");
  document.activeElement.click();
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
});

it("puts focus on the Technical panel when the control the reader was on has no id", async () => {
  await loadingAgain();
  $("tab-technical").click();
  const button = document.querySelector("#panel-technical button:not([id])");
  expect(button).not.toBeNull();
  button.focus();
  expect(document.activeElement).toBe(button);
  await loadedAndRead();
  expect(where()).toBe("panel-technical");
  $("tab-onpage").click();
});

it("gives focus back in the AI tab, once its checks are drawn again", async () => {
  await loadingAgain();
  $("tab-ai").click();
  $("ai-products-sources-summary").focus();
  expect(where()).toBe("ai-products-sources-summary");
  await loadedAndRead();
  expect(where()).toBe("ai-products-sources-summary");
  expect(document.activeElement.isConnected).toBe(true);
  $("tab-onpage").click();
});

it("leaves focus where the reader moved it during the re-read", async () => {
  await loadingAgain();
  $("findings-summary").focus();
  const n = t.audits();
  pageLoaded(t);
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 4000 });
  // The redraw took focus from the summary; the reader then put it on the tab list's first tab.
  $("tab-onpage").focus();
  await t.finished();
  await new Promise((r) => setTimeout(r, 50));
  expect(where()).toBe("tab-onpage");
});
