// @vitest-environment jsdom
// Step 6 of 1.1.0 (X8) in the real popup: robots.txt "Try a change" in the Technical tab's robots.txt card
// (ai-verdict.md 1.3 and test 48, with the review's corrections). The editor opens with the live file as its
// value, set through .value so a "</textarea>" in the file stays text; the draft lives in memory only, keeps
// up with typing and comes back after a redraw (review 16); "Copy edited file" works from this tab through
// the one copy listener (review 6); keyboard use is native; a result for an audit that is over is dropped; one
// test runs at a time; focus comes back after a redraw only when the redraw took it.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, shown } from "./helpers/announce.js";
import { startNewAudit, settle } from "./helpers/stale.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const $ = (id) => document.getElementById(id);

// The site's robots.txt, with a line that would end a <textarea> written into HTML.
const ROBOTS = "User-agent: *\nDisallow: /checkout/\n# </textarea><b data-robots-x>bold</b>\n\nUser-agent: GPTBot\nDisallow: /\n";
const pages = { ...FX.pages, [`${SITE}/robots.txt`]: { status: 200, headers: { "content-type": "text/plain" }, text: ROBOTS } };
const inTab = (requests) => requests.map((r) => {
  const p = pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const result = () => $("robots-try-result");
/** The server check waits while this is set (a promise): the Technical tab shows its loading state meanwhile. */
let holdServer = null;
const drawn = () => vi.waitFor(() => { if (!result()?.querySelector("p .tag") || result().querySelector(".loading")) throw new Error("not drawn"); }, { timeout: 5000 });
/** Type into a field as a reader does: the value changes, then an input event. */
function type(field, value) {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
let storage;
const writes = [];
const copied = [];

afterAll(() => { vi.unstubAllGlobals(); delete globalThis.scheduler; });

it("draws the button closed under Show robots.txt, and opens the editor with the live file as its value", async () => {
  ({ storage } = await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => {
      if (func?.name === "pageFetchAll" && holdServer) await holdServer;
      return [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }];
    }
  }));
  for (const area of [storage.local, storage.sync]) {
    const set = area.set;
    area.set = (o) => { writes.push(JSON.stringify(o)); return set(o); };
  }
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  const btn = $("robots-try");
  expect(btn.closest(".card").querySelector("h2").textContent).toBe("robots.txt");
  expect(btn.textContent).toBe("Try a change");
  expect(btn.getAttribute("aria-expanded")).toBe("false");
  expect($("robots-try-box").hidden).toBe(true);

  btn.click();
  expect(btn.getAttribute("aria-expanded")).toBe("true");
  expect($("robots-try-box").hidden).toBe(false);
  // The file as fetched, "</textarea>" and all, and nothing made from it.
  expect($("robots-try-text").value).toBe(ROBOTS);
  expect(document.querySelector("[data-robots-x]")).toBeNull();
  // The page's path, as "This URL for Googlebot" reads it.
  expect($("robots-try-paths").value).toBe(new URL(FX.url).pathname);
  // Edited, closed again, then opened: the same draft, edit and paths.
  type($("robots-try-text"), `${ROBOTS}User-agent: CCBot\nDisallow: /kept/\n`);
  type($("robots-try-paths"), "/kept/x");
  btn.click();
  expect($("robots-try-box").hidden).toBe(true);
  expect(btn.getAttribute("aria-expanded")).toBe("false");
  btn.click();
  expect($("robots-try-text").value).toBe(`${ROBOTS}User-agent: CCBot\nDisallow: /kept/\n`);
  expect($("robots-try-paths").value).toBe("/kept/x");
});

it("tests the edit for every crawler and shows what changes, with the rule that decides", async () => {
  type($("robots-try-text"), ROBOTS.replace("User-agent: GPTBot\nDisallow: /", "User-agent: GPTBot\nAllow: /"));
  type($("robots-try-paths"), "/repairs/\n/checkout/cart");
  $("robots-try-run").click();
  await drawn();
  expect(shown(result())).toBe("Tested 2 paths: 2 verdicts change");
  const rows = [...result().querySelectorAll("tbody tr")];
  expect(rows.map((tr) => tr.querySelector("th").firstChild.textContent.trim())).toEqual(["GPTBot", "GPTBot"]);
  expect(rows[0].querySelectorAll("td")[1].textContent).toContain("Allow: /");
  expect(result().querySelectorAll("caption")[1].textContent).toBe("Verdicts for /checkout/cart");
});

it("copies the edited file from the Technical tab, with its own toast", async () => {
  const writeText = vi.fn(async (t) => { copied.push(t); });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  document.querySelector('#panel-technical [data-copy-fn="robotsDraft"]').click();
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  expect(copied[0]).toBe($("robots-try-text").value);
  expect(copied[0]).toContain("User-agent: GPTBot\nAllow: /");
  await vi.waitFor(() => expect($("copy-toast")?.textContent).toBe("Edited robots.txt copied"));
});

it("never stores the draft", async () => {
  type($("robots-try-text"), `${$("robots-try-text").value}\n# draft-marker-7f3a\n`);
  type($("robots-try-paths"), "/draft-path-marker-7f3a/");
  $("robots-try-run").click();
  await drawn();
  // popupState is saved 150 ms after its last change (popup.js queueSaveState): wait past that.
  await new Promise((resolve) => setTimeout(resolve, 300));
  await settle();
  // Settings, the saved tab and state are written as usual; none of them holds the draft or its paths.
  expect(writes.filter((w) => w.includes("marker-7f3a"))).toEqual([]);
});

it("keeps keyboard use native: typing 2 in the editor doesn't switch tabs, and every control is in the Tab order", async () => {
  const editor = $("robots-try-text");
  editor.focus();
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }));
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
  expect(document.querySelector('[role="tab"][aria-selected="true"]').id).toBe("tab-technical");
  const controls = [...$("robots-try-box").querySelectorAll("textarea, button")];
  expect(controls.map((el) => el.id)).toEqual(["robots-try-text", "robots-try-paths", "robots-try-run", "robots-try-copy"]);
  for (const el of controls) {
    expect(el.tabIndex, el.id).toBe(0);
    expect(el.disabled, el.id).toBe(false);
  }
});

it("brings the draft back after a redraw, with the box open and the caret where it was", async () => {
  const draft = "User-agent: *\nDisallow: /draft-only/\n";
  const editor = $("robots-try-text");
  type(editor, draft);
  type($("robots-try-paths"), "/draft-only/x");
  editor.focus();
  editor.setSelectionRange(14, 14);
  await startNewAudit();
  const again = $("robots-try-text");
  expect(again).not.toBe(editor);
  expect(again.value).toBe(draft);
  expect($("robots-try-paths").value).toBe("/draft-only/x");
  expect($("robots-try-box").hidden).toBe(false);
  expect($("robots-try").getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(again);
  expect([again.selectionStart, again.selectionEnd]).toEqual([14, 14]);
  // The last result belonged to the audit that is over.
  expect(result().textContent).toBe("");
});

it("gives focus back to Copy edited file after a redraw too", async () => {
  const copy = $("robots-try-copy");
  copy.focus();
  await startNewAudit();
  expect($("robots-try-copy")).not.toBe(copy);
  expect(document.activeElement).toBe($("robots-try-copy"));
});

it("leaves focus where the reader moved it while the server check ran", async () => {
  $("robots-try-text").focus();
  let release;
  holdServer = new Promise((resolve) => { release = resolve; });
  const report = $("export-audit-header");
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  $("sr-status").textContent = "";
  // The Technical tab waits for the server: the editor is gone, and the reader moves on to a tab button.
  await vi.waitFor(() => { if ($("robots-try-text")) throw new Error("the editor is still drawn"); }, { timeout: 3000 });
  $("tab-onpage").focus();
  holdServer = null;
  release();
  await vi.waitFor(() => {
    if (report.hidden || !/^Page analysed/.test($("sr-status").textContent)) throw new Error("the audit has not finished");
  }, { timeout: 3000 });
  expect($("robots-try-text")).not.toBeNull();
  expect(document.activeElement).toBe($("tab-onpage"));
});

it("runs one test at a time: pressing Test the change again while it runs starts nothing", async () => {
  if ($("robots-try-box").hidden) $("robots-try").click();
  type($("robots-try-paths"), "/repairs/");
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  let turns = 0;
  globalThis.scheduler = { yield: () => (++turns === 1 ? held : Promise.resolve()) };
  const heard = [];
  const watch = new MutationObserver(() => { if (said()) heard.push(said()); });
  watch.observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  $("robots-try-run").click();
  await vi.waitFor(() => expect(turns).toBe(1));
  $("robots-try-run").click();
  await settle();
  // The second press found the button busy: no second run asked for a turn.
  expect(turns).toBe(1);
  release();
  await drawn();
  await settle();
  watch.disconnect();
  const headline = shown(result());
  expect(headline).toMatch(/^Tested 1 path: /);
  expect(heard.filter((t) => t === headline)).toHaveLength(1);
  delete globalThis.scheduler;
});

it("drops a result that arrives after a new audit started", async () => {
  // The tester gives the popup a turn between crawlers: hold the first turn until the new audit is done.
  let release;
  const held = new Promise((r) => { release = r; });
  let turns = 0;
  globalThis.scheduler = { yield: () => (++turns === 1 ? held : Promise.resolve()) };
  $("robots-try-run").click();
  await vi.waitFor(() => expect(turns).toBe(1));
  await startNewAudit();
  release();
  await settle();
  await settle();
  expect(said()).toMatch(/^Page analysed/);
  expect(result().textContent).toBe("");
  // The held run stopped: it didn't go on through the other crawlers.
  expect(turns).toBeLessThan(3);
  delete globalThis.scheduler;
});
