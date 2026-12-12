// @vitest-environment jsdom
// Step 17 of 1.1.0, X3, in the real popup: the tracker's line in Fix this first, after an earlier audit of the
// page two days ago (it had no H1 and 3 images without alt then). The comparison is recorded with the
// snapshot, in the one read and the one write of the snapshots store per audit (PLAN 2.5), once the page after
// JavaScript and the AI checks are in; until then a muted placeholder holds its place. Refresh and a reopen
// show the same comparison (fix-workflow review, blocker 1), and "Changed since your audit" names the same time.
// A Refresh that moved nothing says so first: "No change since your audit just now."
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { startNewAudit, settle } from "./helpers/stale.js";
import { FX, scripting, seeded, server, $, spoken, line, namesSnapshots, unchangedThen } from "./helpers/fix-tracker.js";
import { snapText, FX_INPUTS } from "../lib/changes.js";

const KEY = snapText(FX.url);
const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
let rendered = null; // a held answer of the page after JavaScript
let popup;
beforeAll(async () => {
  popup = await loadPopup({
    local: { snapshots: seeded() },
    scripting,
    tabHandlers: { GET_RENDERED: () => (rendered ? rendered.then(() => FX.rendered) : FX.rendered) }
  });
});
afterAll(() => { server.status = 0; });
// The line, as the first audit shows it or as a Refresh that moved nothing does.
const ready = () => vi.waitFor(() => expect(line() === SENTENCE || unchangedThen(SENTENCE).test(line())).toBe(true), { timeout: 3000 });
const stored = async () => (await popup.storage.local.get("snapshots")).snapshots[KEY];
function holdRendered() {
  let release;
  rendered = new Promise((r) => { release = r; });
  return () => { const p = rendered; rendered = null; release(); return p; };
}

describe("the line in Fix this first", () => {
  it("is a closed fold, first in the card: 1 fixed, 1 new, 6 still open since the audit 2 days ago", async () => {
    await ready();
    const fold = $("fix-tracker");
    expect(fold.open).toBe(false);
    expect($("findings-card").querySelector(".card-body").firstElementChild).toBe(fold);
    expect($("fix-tracker-summary").querySelector(".tag.good").textContent).toBe("✓1 fixed");
    expect($("fix-tracker-summary").querySelector(".tag.warn").textContent).toBe("!1 new");
  });

  it("opened, it names what got fixed and what is new; the list marks the new finding and the count that moved", async () => {
    await ready();
    $("fix-tracker").open = true;
    const sections = Object.fromEntries([...$("fix-tracker").querySelectorAll("h3")].map((h) => [h.textContent, [...h.nextElementSibling.querySelectorAll("li")].map(spoken)]));
    expect(sections.Fixed).toEqual(["No H1 heading"]);
    expect(sections.New).toEqual(["Links with an empty href"]);
    expect(sections["Fewer than before"]).toEqual(["Images without an alt attribute: 3 → 1"]);
    expect(spoken($("ft-link-empty").parentElement)).toMatch(/1 link with an empty href new/);
    expect($("ft-img-alt").parentElement.textContent).toContain("(was 3)");
    expect($("fix-tracker").textContent).toContain("The link check, image sizes, hreflang alternates, the home page check, the release check and the missing-page check aren't compared.");
    $("fix-tracker").open = false;
  });

  it("names the same time as Changed since your audit: one baseline", async () => {
    await ready();
    const card = [...document.querySelectorAll("#changes-slot h2")].map((h) => h.textContent);
    expect(card).toEqual(["Changed since your audit 2 d ago"]);
    expect(line()).toMatch(/^Since your audit 2 d ago:/);
    const entry = await stored();
    expect(entry.fx.prev.at).toBe(entry.prevTs);
  });

  it("stores finding IDs and counts with the snapshot, never page text", async () => {
    await ready();
    const { fx } = await stored();
    expect(Object.keys(fx).sort()).toEqual(["cur", "prev", "v"]);
    expect(fx.cur.ids).toEqual({ "title-long": 1, "img-alt": 1, "img-lazy-top": 1, "desc-long": 1, "heading-skips": 1, "thin": 1, "link-empty": 1 });
    // The checks that ran, and the files read: the robots.txt findings are compared only when both audits read it.
    expect(fx.cur.ran).toEqual(["page", "rendered", "ai", ...FX_INPUTS]);
    expect(JSON.stringify(fx)).not.toContain(FX.onpage.title.slice(0, 20));
  });
});

describe("one read and one write per audit, and Refresh keeps the comparison", () => {
  it("Refresh reads the snapshots once and writes them once, and shows the same line (blocker 1)", async () => {
    await ready();
    const before = await stored();
    const get = vi.spyOn(popup.storage.local, "get");
    const set = vi.spyOn(popup.storage.local, "set");
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(unchangedThen(SENTENCE)), { timeout: 3000 });
    expect(line()).toBe(`No change since your audit just now. ${SENTENCE}`);
    await settle();
    expect(get.mock.calls.filter(([k]) => namesSnapshots(k))).toHaveLength(1);
    expect(set.mock.calls.filter(([o]) => "snapshots" in o)).toHaveLength(1);
    get.mockRestore();
    set.mockRestore();
    const after = await stored();
    expect(after.fx.prev).toEqual(before.fx.prev);
    expect(after.ts).toBe(before.ts);
  });

  it("until the page after JavaScript is in, a muted placeholder; then the line", async () => {
    await ready();
    const release = holdRendered();
    await startNewAudit();
    await vi.waitFor(() => expect($("findings-slot").textContent).toContain("Comparing with your last audit…"));
    expect($("fix-tracker")).toBeNull();
    expect($("findings-slot").querySelector('[role="status"]')).toBeNull();
    await release();
    await ready();
    expect($("findings-slot").textContent).not.toContain("Comparing with your last audit…");
  });

  it("an audit that is over records no findings: two Refreshes while the first waits; only the second records", async () => {
    await ready();
    const kept = await stored();
    // The stored record had a finding more than the page has now: any audit that records writes.
    const moved = { ...kept, fx: { ...kept.fx, cur: { ...kept.fx.cur, ids: { ...kept.fx.cur.ids, "lang": 1 } } } };
    await popup.storage.local.set({ snapshots: { [KEY]: moved } });
    const set = vi.spyOn(popup.storage.local, "set");
    const recorded = () => set.mock.calls.map(([o]) => o.snapshots?.[KEY]?.fx?.cur?.at).filter((at) => at != null && at !== moved.fx.cur.at);
    const T1 = Date.now() + 60_000;
    try {
      vi.setSystemTime(T1);
      const release = holdRendered();
      const sent = popup.tabMessages.length;
      document.querySelector("#panel-onpage [data-refresh='onpage']").click();
      await vi.waitFor(() => expect(popup.tabMessages.slice(sent).map((m) => m.msg.type)).toContain("GET_RENDERED"), { timeout: 3000 });
      vi.setSystemTime(T1 + 60_000);
      await startNewAudit();
      // Each audit wrote its snapshot as soon as the server check was in; neither has recorded its findings yet.
      expect(set.mock.calls.filter(([o]) => "snapshots" in o)).toHaveLength(2);
      expect(recorded()).toEqual([]);
      await release();
      await vi.waitFor(() => expect(line()).toMatch(/^Since your audit \d+ min ago: 1 fixed, 7 still open$/), { timeout: 3000 });
      await settle();
      expect(recorded()).toEqual([T1 + 60_000]);
    } finally {
      set.mockRestore();
      vi.useRealTimers();
    }
    // The seeded comparison back, for the tests after this one.
    await popup.storage.local.set({ snapshots: { [KEY]: kept } });
    await startNewAudit();
    await ready();
  });
});

describe("the tracker in a redraw, the copies and the report", () => {
  it("stays open, and keeps focus, when Fix this first is drawn again", async () => {
    await ready();
    const was = line();
    $("fix-tracker").open = true;
    $("fix-tracker-summary").focus();
    $("findings-slot").firstElementChild.dataset.drawnBefore = "1";
    await popup.storage.sync.set({ imgMaxKB: 321 });
    await vi.waitFor(() => expect($("findings-slot").querySelector("[data-drawn-before]")).toBeNull());
    expect($("fix-tracker").open).toBe(true);
    expect(document.activeElement).toBe($("fix-tracker-summary"));
    expect(line()).toBe(was);
    $("fix-tracker").open = false;
  });

  it("Copy for a developer says since when and lists what got fixed", async () => {
    await ready();
    const copied = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
    $("copy-dev").click();
    await vi.waitFor(() => expect(copied).toHaveLength(1));
    expect(copied[0]).toMatch(/^Since your audit of \d{4}-\d\d-\d\d \d\d:\d\d: 1 fixed, 1 new, 6 still open\.$/m);
    expect(copied[0]).toContain("## Fixed since then\n- No H1 heading");
    expect(copied[0]).toMatch(/\*\*1 link with an empty href\*\* \(new · /);
  });

  it("the report has the same comparison under Fix this first", async () => {
    await ready();
    let blob = null;
    const saved = { create: URL.createObjectURL, revoke: URL.revokeObjectURL, fetch: globalThis.fetch };
    URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
    URL.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    globalThis.fetch = () => Promise.reject(new Error("offline"));
    try {
      $("export-audit-header").click();
      await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
    } finally {
      Object.assign(URL, { createObjectURL: saved.create, revokeObjectURL: saved.revoke });
      globalThis.fetch = saved.fetch;
      click.mockRestore();
    }
    const html = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    const sec = new DOMParser().parseFromString(html, "text/html").getElementById("fix-first");
    expect(spoken(sec.querySelector(".fix-tracker-head"))).toMatch(/^Since your audit of .+: 1 fixed, 1 new, 6 still open$/);
    expect([...sec.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Fixed since then", "New since then"]);
    expect(sec.textContent).toContain("No H1 heading");
  });
});

describe("an audit that can't be compared", () => {
  it("the server answered 503: one line says why, the record stays, and the next audit compares with the last one that could be", async () => {
    await ready();
    const before = (await stored()).fx;
    server.status = 503;
    await startNewAudit();
    await vi.waitFor(() => expect($("findings-slot").textContent).toContain("Not compared with your last audit: the page answered HTTP 503 this time."), { timeout: 3000 });
    expect($("fix-tracker")).toBeNull();
    expect((await stored()).fx).toEqual(before);
    // The server is back: the status changed (503 → 200), so the baseline moves to the last audit that could
    // be compared, this session's first, which had the same findings.
    server.status = 0;
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(/^Same findings as your audit (just now|1 min ago): 7 still open$/), { timeout: 3000 });
    expect((await stored()).fx.prev).toEqual(before.cur);
  });
});
