// @vitest-environment jsdom
// Step 17 of 1.1.0, X3, in the real popup with Web Locks (a stand-in in the harness): when the comparison is
// recorded. The snapshot is written, and "Changed since your audit" drawn, as soon as the server check is in,
// as before the step: a popup closed early still records it. The findings are recorded once the page after
// JavaScript and the AI checks are in, or after 30 s, and the 'snapshots' lock is never held while they run:
// Clear history and the next audit don't wait for them. An audit that is over, and a history cleared
// meanwhile, record and draw nothing of it.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { startNewAudit, settle } from "./helpers/stale.js";
import { FX, scripting, seeded, server, $, spoken, line, unchangedThen } from "./helpers/fix-tracker.js";
import { snapText, FX_INPUTS } from "../lib/changes.js";

const KEY = snapText(FX.url);
const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
const PLACEHOLDER = "Comparing with your last audit…";
// The page after JavaScript: answered at once, held until released, or failed.
let rendered = { mode: "answer", gate: null };
const SEED = seeded();
let popup;

function holdRendered() {
  let release;
  rendered = { mode: "hold", gate: new Promise((r) => { release = r; }) };
  return async () => { const { gate } = rendered; rendered = { mode: "answer", gate: null }; release(); await gate; };
}
const releaseFirst = holdRendered();

beforeAll(async () => {
  popup = await loadPopup({
    locks: true,
    local: { snapshots: SEED },
    scripting,
    tabHandlers: { GET_RENDERED: () => (rendered.mode === "fail" ? Promise.reject(new Error("Could not establish connection.")) : rendered.mode === "hold" ? rendered.gate.then(() => FX.rendered) : FX.rendered) }
  });
});
afterEach(() => { vi.useRealTimers(); server.down = false; });
afterAll(() => { server.down = false; });

const stored = async () => (await popup.storage.local.get("snapshots")).snapshots?.[KEY];
const placeholder = () => $("findings-slot").textContent.includes(PLACEHOLDER);
const refresh = () => document.querySelector("#panel-onpage [data-refresh='onpage']").click();
/** Seed the earlier audit again and audit the page: the line compares with it. */
async function fresh() {
  await popup.storage.local.set({ snapshots: seeded() });
  await startNewAudit();
  await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 3000 });
}
function clearHistory() {
  $("open-history").click();
  $("clear-history").click(); // arms: "Confirm"
  $("clear-history").click();
}
/** Hold the next read of the snapshots until release(). */
function holdSnapshotRead(area) {
  const original = area.get;
  let release;
  let called = false;
  const gate = new Promise((resolve) => { release = resolve; });
  area.get = (keys) => {
    if (keys !== "snapshots") return original(keys);
    called = true;
    area.get = original;
    return gate.then(() => original(keys));
  };
  return { release: () => release(), called: () => called };
}

describe("the snapshot first, the findings once the checks are in", () => {
  it("writes the snapshot and draws Changed since your audit while the page after JavaScript is still out, without holding the lock", async () => {
    await vi.waitFor(() => expect([...document.querySelectorAll("#changes-slot h2")].map((h) => h.textContent)).toEqual(["Changed since your audit 2 d ago"]), { timeout: 3000 });
    expect(placeholder()).toBe(true);
    const entry = await stored();
    expect(entry.prevTs).toBe(SEED[KEY].ts);
    expect(entry.ts).toBeGreaterThan(SEED[KEY].ts);
    // The findings aren't recorded yet: the record waits for the checks, and the lock is free meanwhile.
    expect(entry.fx).toEqual(SEED[KEY].fx);
    expect(popup.heldLocks()).toEqual([]);
    await releaseFirst();
    await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 3000 });
    const after = await stored();
    expect(after.fx.prev).toEqual(SEED[KEY].fx.cur);
    // One baseline: the findings' time is the snapshot's.
    expect(after.fx.cur.at).toBe(after.ts);
  });

  it("Clear history while the record waits: it clears at once, and the record writes and draws nothing", async () => {
    const release = holdRendered();
    refresh();
    await vi.waitFor(() => expect(placeholder()).toBe(true), { timeout: 3000 });
    clearHistory();
    await vi.waitFor(async () => expect((await popup.storage.local.get("snapshots")).snapshots).toEqual({}), { timeout: 1000 });
    expect(placeholder()).toBe(false);
    await release();
    await settle();
    await settle();
    expect((await popup.storage.local.get("snapshots")).snapshots).toEqual({});
    expect($("fix-tracker")).toBeNull();
    expect(placeholder()).toBe(false);
    $("close-history").click();
  });

  it("waits 30 s at most for the page after JavaScript: then compares without it, and draws the line", async () => {
    await fresh();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const release = holdRendered();
    refresh();
    await vi.advanceTimersByTimeAsync(2000);
    expect(placeholder()).toBe(true);
    await vi.advanceTimersByTimeAsync(27000);
    expect(placeholder()).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(placeholder()).toBe(false);
    // The same findings as the audit before (none of them needs the page after JavaScript): nothing moved.
    expect(line()).toMatch(unchangedThen(SENTENCE));
    const done = release();
    await vi.advanceTimersByTimeAsync(100);
    await done;
  });

  it("the page after JavaScript failed: its findings are not compared, never listed as fixed", async () => {
    const ids = { "h1-missing": 1, "img-alt": 3, "title-long": 1, "desc-long": 1, "img-lazy-top": 1, "heading-skips": 1, "thin": 1, "js-content": 1 };
    await popup.storage.local.set({ snapshots: seeded({ ids }) });
    rendered = { mode: "fail", gate: null };
    try {
      await startNewAudit();
      await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago:/), { timeout: 3000 });
    } finally {
      rendered = { mode: "answer", gate: null };
    }
    expect((await stored()).fx.cur.ran).toEqual(["page", "ai", ...FX_INPUTS]);
    $("fix-tracker").open = true;
    const sections = Object.fromEntries([...$("fix-tracker").querySelectorAll("h3")].map((h) => [h.textContent, [...h.nextElementSibling.querySelectorAll("li")].map(spoken)]));
    expect(sections.Fixed).toEqual(["No H1 heading"]);
    expect(sections["Not compared"]).toContain("Much of the text needs JavaScript: the page after JavaScript wasn't read in both audits.");
    $("fix-tracker").open = false;
  });
});

describe("an audit that is over, or without a server answer", () => {
  it("a Refresh whose server check fails: no line and no placeholder of the audit before", async () => {
    await fresh();
    server.down = true;
    await startNewAudit();
    await settle();
    expect($("fix-tracker")).toBeNull();
    expect(placeholder()).toBe(false);
  });

  it("an audit that is over while it reads the snapshots draws nothing into the next one", async () => {
    await fresh();
    const hold = holdSnapshotRead(popup.storage.local);
    refresh();
    await vi.waitFor(() => expect(hold.called()).toBe(true), { timeout: 3000 });
    server.down = true;
    await startNewAudit();
    const row = $("title-link-slot").textContent;
    hold.release();
    await settle();
    await settle();
    expect(placeholder()).toBe(false);
    expect($("fix-tracker")).toBeNull();
    expect($("title-link-slot").textContent).toBe(row);
  });
});

describe("Clear history and the report", () => {
  it("Clear history takes the line away: the audit it compared with is gone", async () => {
    await fresh();
    clearHistory();
    await vi.waitFor(() => expect($("fix-tracker")).toBeNull(), { timeout: 3000 });
    expect(line()).toBe("");
    $("close-history").click();
  });

  it("a report made while the record waits has the comparison: it waits for the record", async () => {
    await fresh();
    const release = holdRendered();
    let blob = null;
    const saved = { create: URL.createObjectURL, revoke: URL.revokeObjectURL, fetch: globalThis.fetch };
    URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
    URL.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    globalThis.fetch = () => Promise.reject(new Error("offline"));
    try {
      refresh();
      await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
      expect(placeholder()).toBe(true);
      $("export-audit-header").click();
      await settle();
      await release();
      await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
    } finally {
      Object.assign(URL, { createObjectURL: saved.create, revokeObjectURL: saved.revoke });
      globalThis.fetch = saved.fetch;
      click.mockRestore();
    }
    const html = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    const sec = new DOMParser().parseFromString(html, "text/html").getElementById("fix-first");
    expect(spoken(sec.querySelector(".fix-tracker-head"))).toMatch(/^Since your audit of .+: 1 fixed, 1 new, 6 still open$/);
  });
});
