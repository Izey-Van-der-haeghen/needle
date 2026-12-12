// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-5), in the side panel. The panel reads its page again by itself when the
// tab reloads or finishes loading (followTabs), and the reader may be typing in robots.txt "Try a change" just then.
// The editor's box stays the node it is through that re-read: under "Checking the server…" while the server check
// runs, then in the new card. So the keys typed meanwhile go into the editor (a "5" for "Crawl-delay: 5" never
// reaches the 1–6 tab shortcuts), and focus and caret stay where they were. Its Test button is busy while the server
// check runs (a test needs that check's robots.txt), and the box then takes that check's note on the live file. A box
// without focus in it, and a Refresh the reader starts, still draw the tester anew
// (tests/popup-robots-try-1.1.0.test.js).
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const type = (field, value) => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); };
const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]').id;
// The server check waits while holdServer is set; robots.txt answers HTTP 500 while robotsDown is set.
let holdServer = null;
let robotsDown = false;
const inTab = (requests) => requests.map((r) => {
  if (robotsDown && /\/robots\.txt$/.test(r.url)) return { ok: false, status: 500, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const scripting = async ({ func, args, files }) => {
  if (files || func?.name !== "pageFetchAll") return [{ result: undefined }];
  if (holdServer) await holdServer;
  return [{ result: inTab(args?.[0] || []) }];
};
let popup;
let releaseServer = () => {};
/** The page reloads in the tab (the site, or the reader there): the panel reads it again once it has loaded. */
function reloadInTab() {
  let release;
  holdServer = new Promise((resolve) => { release = resolve; });
  releaseServer = () => { holdServer = null; release(); };
  popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, { status: "loading" }, { ...popup.tab }));
  popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, { status: "complete" }, { ...popup.tab }));
  return releaseServer;
}
const waiting = () => vi.waitFor(() => expect($("panel-technical").textContent).toContain("Checking the server…"), { timeout: 3000 });
async function done() {
  await vi.waitFor(() => {
    if ($("panel-technical").textContent.includes("Checking the server…")) throw new Error("the server check is still running");
    if ($("export-audit-header").hidden) throw new Error("the audit has not finished");
  }, { timeout: 4000 });
}

beforeAll(async () => {
  popup = await loadPopup({ panel: true, activeTab: "technical", scripting });
  await vi.waitFor(() => expect($("robots-try")).not.toBeNull(), { timeout: 4000 });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 4000 });
  $("robots-try").click();
});
// A test that failed half way must not hold the next one's server check.
afterEach(() => releaseServer());
beforeEach(async () => {
  await done();
  if ($("robots-try-box").hidden) $("robots-try").click();
});

describe("typing in robots.txt Try a change while the side panel reads the page again", () => {
  it("the keys go into the editor, never to the tab shortcuts, and focus and caret stay in it", async () => {
    const editor = $("robots-try-text");
    editor.focus();
    type(editor, `${editor.value}Crawl-delay: `);
    const release = reloadInTab();
    await waiting();
    // The editor is still there and still has focus while the server check runs.
    expect($("robots-try-text")).toBe(editor);
    expect(document.activeElement).toBe(editor);
    // The reader's next key, as Chrome sends it to the focused element, then the character it types.
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "5", bubbles: true }));
    type(editor, `${editor.value}5`);
    expect(selectedTab()).toBe("tab-technical");
    release();
    await done();
    expect(selectedTab()).toBe("tab-technical");
    expect($("robots-try-text")).toBe(editor);
    expect(document.activeElement).toBe(editor);
    expect(editor.value.endsWith("Crawl-delay: 5")).toBe(true);
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([editor.value.length, editor.value.length]);
    expect($("robots-try-box").hidden).toBe(false);
    expect($("robots-try").getAttribute("aria-expanded")).toBe("true");
    expect($("robots-try").getAttribute("aria-controls")).toBe("robots-try-box");
    expect(document.querySelectorAll("#robots-try-box")).toHaveLength(1);
  });

  it("keeps the caret where it was, in the paths field too, and the last test's result goes with the server check it was for", async () => {
    type($("robots-try-paths"), "/repairs/");
    $("robots-try-run").click();
    await vi.waitFor(() => expect($("robots-try-result").textContent).toMatch(/Tested 1 path/), { timeout: 3000 });
    const paths = $("robots-try-paths");
    paths.focus();
    paths.setSelectionRange(3, 5);
    const release = reloadInTab();
    await waiting();
    expect(document.activeElement).toBe(paths);
    release();
    await done();
    expect(document.activeElement).toBe(paths);
    expect([paths.selectionStart, paths.selectionEnd]).toEqual([3, 5]);
    expect($("robots-try-result").textContent).toBe("");
  });

  it("focus the reader moved away during the re-read stays where they moved it", async () => {
    $("robots-try-text").focus();
    const release = reloadInTab();
    await waiting();
    $("tab-onpage").focus();
    release();
    await done();
    expect(document.activeElement).toBe($("tab-onpage"));
    expect($("robots-try-box").hidden).toBe(false);
  });

  it("focus the reader dropped during the re-read (a click on a blank part) stays dropped: nothing pulls it back into the editor", async () => {
    $("robots-try-text").focus();
    const release = reloadInTab();
    await waiting();
    document.activeElement.blur();
    expect(document.activeElement).toBe(document.body);
    release();
    await done();
    expect(document.activeElement).toBe(document.body);
  });

  it("while the server check runs, Test the change is busy and a press does nothing; once it is in, the button tests", async () => {
    type($("robots-try-paths"), "/repairs/");
    $("robots-try-text").focus();
    const release = reloadInTab();
    await waiting();
    const run = $("robots-try-run");
    expect(run.getAttribute("aria-disabled")).toBe("true");
    run.click();
    await Promise.resolve();
    expect($("robots-try-result").textContent).toBe("");
    release();
    await done();
    expect($("robots-try-run")).toBe(run);
    expect(run.getAttribute("aria-disabled")).not.toBe("true");
    run.click();
    await vi.waitFor(() => expect($("robots-try-result").textContent).toMatch(/Tested 1 path/), { timeout: 3000 });
  });

  it("the kept box takes the new server check's note on the live file, and the editor's description with it", async () => {
    const editor = $("robots-try-text");
    expect($("robots-try-live-hint")).toBeNull();
    // robots.txt answers HTTP 500 on this re-read: the box says Needle couldn't read the live file.
    robotsDown = true;
    editor.focus();
    let release = reloadInTab();
    await waiting();
    release();
    await done();
    expect($("robots-try-text")).toBe(editor);
    expect(document.activeElement).toBe(editor);
    expect($("robots-try-live-hint").textContent).toMatch(/HTTP 500/);
    expect(document.querySelectorAll("#robots-try-live-hint")).toHaveLength(1);
    expect(editor.getAttribute("aria-describedby").split(" ")).toContain("robots-try-live-hint");
    // It answers again on the next re-read: the note goes, and so does the description.
    robotsDown = false;
    release = reloadInTab();
    await waiting();
    release();
    await done();
    expect(document.activeElement).toBe(editor);
    expect($("robots-try-live-hint")).toBeNull();
    expect(editor.getAttribute("aria-describedby")).toBe("robots-try-hint");
  });
});

describe("the side panel's re-read when focus is on the Try a change button, outside the box", () => {
  it("draws the box anew, and focus comes back to the button", async () => {
    const box = $("robots-try-box");
    $("robots-try").focus();
    const release = reloadInTab();
    await waiting();
    release();
    await done();
    expect($("robots-try-box")).not.toBe(box);
    expect($("robots-try-box").hidden).toBe(false);
    expect(document.activeElement).toBe($("robots-try"));
  });
});
