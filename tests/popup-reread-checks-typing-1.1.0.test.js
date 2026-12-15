// @vitest-environment jsdom
// The toolbar popup's read once the page has loaded waits for a check the reader started on it
// (tests/popup-reread-checks-1.1.0.test.js), and it waits while the reader types in "Check a keyword"
// (tests/popup-reread-keyword-1.1.0.test.js). When the check ended, the read that had waited for it ran at once, even
// with the reader in the box: On-page was redrawn under them, and a digit typed meanwhile reached the tab shortcuts.
// Now that read waits until they leave the box too, and keeps the link check, the phrase and its check.
import { it, expect, vi, beforeAll } from "vitest";
import { FX, $ } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

let release;
const held = new Promise((r) => { release = r; });
const runtime = { CHECK_LINKS: vi.fn(async ({ urls }) => { await held; return { data: urls.map((url) => ({ url, kind: "ok", status: 200 })) }; }) };
const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();

let t;
beforeAll(async () => { t = await openOnLoadingTab({ doc: "doc-1", popup: { allSites: true, runtime } }); });

it("the read that waited for a check waits while the reader types a keyword, then keeps the check and the keyword", async () => {
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^Checking \d+ links…$/));
  const n = t.audits();
  const recordedAt = (await t.history())[0]?.ts;
  pageLoaded(t);
  // Past the 400 ms after Chrome's "complete" and one round of asking the page (2 s): the read waits for the check.
  await new Promise((r) => setTimeout(r, 2600));
  expect(t.audits()).toBe(n);

  const box = $("kw-input");
  box.focus();
  box.value = "brake pads";
  box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await vi.waitFor(() => expect($("kw-result").textContent).toMatch(/"brake pads" appears in/));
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
