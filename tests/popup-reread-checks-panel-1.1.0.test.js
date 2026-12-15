// @vitest-environment jsdom
// The side panel opened on a tab that is still loading reads the page again once it has loaded. As in the toolbar popup
// (tests/popup-reread-checks-1.1.0.test.js), a link check the reader ran meanwhile now stays when that read finds the
// same document. A reload makes a new document: "I've fixed it, check again" reloads the page to check it as it is
// now, so the old link check must not come back then (the side panel's audit after that reload is also a re-read).
import { it, expect, vi, beforeAll } from "vitest";
import { $, line } from "./helpers/fix-tracker.js";
import { openOnLoadingTab, pageLoaded } from "./helpers/popup-loading.js";

const BROKEN = "https://www.riverside-bikes.example/bikes/";
const runtime = { CHECK_LINKS: vi.fn(async ({ urls }) => ({ data: urls.map((url) => (url === BROKEN ? { url, kind: "broken", status: 404 } : { url, kind: "ok", status: 200 })) })) };
const status = () => $("link-check-status").textContent.replace(/\s+/g, " ").trim();
const fixFirst = () => [...document.querySelectorAll("#findings-slot .finding-title")].map((el) => el.id.replace(/^ft-/, ""));

let t;
beforeAll(async () => {
  t = await openOnLoadingTab({ doc: "doc-1", popup: { panel: true, allSites: true, runtime } });
  // A reload gives the tab a new document.
  const reload = t.popup.chrome.tabs.reload;
  t.popup.chrome.tabs.reload = (...args) => { t.state.doc = "doc-2"; return reload(...args); };
});

it("keeps the link check when the page it ran on finishes loading", async () => {
  $("check-broken").click();
  await vi.waitFor(() => expect(status()).toMatch(/^\d+ links checked: \d+ work, 1 broken$/));
  const shown = status();
  const n = t.audits();
  pageLoaded(t);
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 4000 });
  await t.finished();
  await new Promise((r) => setTimeout(r, 100));
  expect(status()).toBe(shown);
  expect(fixFirst()).toContain("link-broken");
  expect(runtime.CHECK_LINKS).toHaveBeenCalledTimes(1);
});

it("doesn't bring it back after I've fixed it, check again", async () => {
  await vi.waitFor(() => expect($("fix-check-again")).not.toBeNull(), { timeout: 4000 });
  const n = t.audits();
  $("fix-check-again").click();
  await vi.waitFor(() => expect(t.audits()).toBe(n + 1), { timeout: 6000 });
  await t.finished();
  await vi.waitFor(() => expect(line()).toMatch(/^(No change since your audit (just now|\d+ min ago)\. )?Since your audit/), { timeout: 6000 });
  expect(t.popup.reloads).toHaveLength(1);
  expect(status()).toBe("");
  expect($("check-broken").textContent).toBe("Check if links work");
  expect(fixFirst()).not.toContain("link-broken");
});
