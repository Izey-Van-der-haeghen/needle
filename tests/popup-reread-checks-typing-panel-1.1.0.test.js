// @vitest-environment jsdom
// The side panel, as the toolbar popup (tests/popup-reread-checks-typing-1.1.0.test.js): its read once the page has
// loaded waited for a link check the reader started, then ran when the check ended, even with the reader typing in
// "Check a keyword". Now it waits until they leave the box, and keeps the link check, the phrase and its check.
// In the side panel the tab can also reload while that read waits on the box: leaving the box then reads the reloaded
// page once, and that read is the audit, recorded in History.
import { it, expect, vi, beforeAll } from "vitest";
import { FX, $ } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

let release;
let held = null;
const hold = () => { held = new Promise((r) => { release = r; }); };
const runtime = { CHECK_LINKS: vi.fn(async ({ urls }) => { if (held) await held; return { data: urls.map((url) => ({ url, kind: "ok", status: 200 })) }; }) };
const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();

let t;
beforeAll(async () => { t = await openOnLoadingTab({ doc: "doc-1", popup: { panel: true, allSites: true, runtime } }); });

/** The reader goes to "Check a keyword", types a phrase and checks it: the box keeps focus. */
async function typeAndCheck(phrase) {
  const box = $("kw-input");
  box.focus();
  box.value = phrase;
  box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(new RegExp(`"${phrase}" appears in`)));
  expect(document.hasFocus()).toBe(true);
  return box;
}

it("the read that waited for a check waits while the reader types a keyword, then keeps the check and the keyword", async () => {
  hold();
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  const recordedAt = (await t.history())[0]?.ts;
  pageLoaded(t);
  // Past the 400 ms after Chrome's "complete" and one round of asking the page (2 s): the read waits for the check.
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);

  const box = await typeAndCheck("brake pads");
  release();
  await vi.waitFor(() => expect(status()).toMatch(/^\d+ links checked: \d+ work$/));
  const checked = status();
  // The check has ended, and the reader is still in the box: nothing is read or redrawn under them.
  await new Promise((r) => setTimeout(r, 1000));
  expect(t.audits()).toBe(n);
  expect($("kw-input")).toBe(box);
  expect(document.activeElement).toBe(box);
  expect(box.value).toBe("brake pads");

  // Tab to Check: the read runs, and it is the audit.
  $("kw-check").focus();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 3000 });
  await t.finished();
  await vi.waitFor(async () => expect((await t.history())[0]?.ts).not.toBe(recordedAt), { timeout: 6000 });
  // History and the snapshot are two separate writes: wait for the snapshot too (it can land after History under load).
  await vi.waitFor(async () => expect((await t.entry(FX.url))?.fx?.cur?.ids).not.toHaveProperty("h1-missing"), { timeout: 6000 });
  expect(status()).toBe(checked);
  expect(runtime.CHECK_LINKS).toHaveBeenCalledTimes(1);
  expect($("kw-input").value).toBe("brake pads");
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
  expect(document.activeElement).toBe($("kw-check"));
});

it("reads and records a page that reloaded while that read waited on the box", async () => {
  // Refresh while the page is loading again: a half-loaded read, so the panel waits for the page to load.
  t.state.loading = true;
  t.popup.tab.status = "loading";
  const n0 = t.audits();
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  await vi.waitFor(() => expect(t.audits()).toBe(n0 + 1));
  await t.finished();
  hold();
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  const recordedAt = (await t.history())[0]?.ts;
  pageLoaded(t);
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);
  const box = await typeAndCheck("disc brakes");
  release();
  await vi.waitFor(() => expect(status()).toMatch(/^\d+ links checked: \d+ work$/));

  // The reader reloads the tab (a new document) while the read waits on the box: the read of the reloaded page waits
  // too, and nothing is read until they leave the box.
  t.popup.tab.status = "loading";
  t.updated({ status: "loading" });
  t.state.doc = "doc-2";
  t.popup.tab.status = "complete";
  t.updated({ status: "complete" });
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);
  expect(document.activeElement).toBe(box);

  $("kw-check").focus();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 3000 });
  await t.finished();
  // One read of the reloaded page, and it is the audit: History records it.
  await vi.waitFor(async () => expect((await t.history())[0]?.ts).not.toBe(recordedAt), { timeout: 6000 });
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n + 1);
  // A new document: the link check made on the one before is gone; the keyword stays, checked on the new page.
  expect(status()).toBe("");
  expect($("kw-input").value).toBe("disc brakes");
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"disc brakes" appears in/));
  expect(document.activeElement).toBe($("kw-check"));
}, 30000);
