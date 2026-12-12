// @vitest-environment jsdom
// The 1.1.0 browser round (part 1, S1), in the side panel. Chrome reports a page's own History API call on its own
// address (a single-page app replacing its state after load, as linear.app does) as the tab "loading" with no new
// address, then "complete": the same events as a reload. The panel took it for one, read the page again and recorded
// that read, so a first-ever audit said "Same findings as your audit just now". Each read now says which document it
// read (content.js gives each document its own token): the panel reads again only when the document is a new one, or
// when its last read of it was made before it had loaded.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, scripting, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

// The page in the tab: loading (its H1 not there yet, readyState "interactive") or loaded; doc: its document's token.
const page = { loading: true, doc: "doc-1" };
let popup;
const readyState = () => (page.loading ? "interactive" : "complete");
const read = () => {
  const p = { ...FX.onpage, url: popup?.tab.url || FX.url, readyState: readyState(), doc: page.doc };
  return page.loading ? { ...p, headings: FX.onpage.headings.filter((h) => h.level !== 1) } : p;
};
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots?.[snapText(FX.url)];
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting, tab: { status: "loading" },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: readyState(), doc: page.doc }) }
  });
  await finished();
  await settle();
});

describe("a page never audited before, in the side panel", () => {
  it("read before it had loaded: the same document is read again once it has, and that read is the first audit", async () => {
    expect(await entry()).toBeUndefined();
    const n = audits();
    page.loading = false;
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry())?.fx?.cur?.ids).toBeTruthy(), { timeout: 6000 });
    await finished();
    await settle();
    expect((await entry()).fx.prev).toBeNull();
    expect((await entry()).fx.cur.ids).not.toHaveProperty("h1-missing");
    expect(line()).toBe("");
  });

  it("the page's own History API call (loading, then complete, same document) reads nothing and records nothing", async () => {
    const before = await entry();
    const n = audits();
    popup.tab.status = "loading";
    updated({ status: "loading" });
    popup.tab.status = "complete";
    updated({ status: "complete" });
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s).
    await quiet(2600);
    expect(audits()).toBe(n);
    expect(await entry()).toEqual(before);
    expect(line()).toBe("");
  });

  it("a real reload (a new document) is read again, and compared with the audit before it", async () => {
    const n = audits();
    page.doc = "doc-2";
    popup.tab.status = "loading";
    updated({ status: "loading" });
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Same findings as your audit just now: /), { timeout: 6000 });
  });
});
