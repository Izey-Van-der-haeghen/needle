// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its review round), in the side panel. While the panel will read its
// tab again once it has loaded (followTabs), every read of the page is provisional, not only the panel's first one:
// a Refresh the reader presses meanwhile is drawn but not recorded either, and no provisional read is saved for
// later. So an audit after the reader left the tab and came back reads the page anew instead of taking the
// half-loaded read from the 5-minute cache and recording it. The read once the tab has loaded is the audit, and it
// is compared with the real earlier audit (3 days ago here), which it then follows.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle, startNewAudit } from "./helpers/stale.js";
import { FX, OTHER, seeded, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { displayUrl } from "../lib/popup-helpers.js";

const THIRD = new URL("/repairs/gears/", FX.url).href;
// The server answers both other pages as it answers the demo page.
const answer = (r) => {
  const p = FX.pages[[OTHER, THIRD].includes(r.url) ? FX.url : r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
};
const scripting = async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? (args?.[0] || []).map(answer) : undefined }];
// While the tab is loading, the H1 isn't in the document yet, and the document says it hasn't loaded (readyState);
// once it has loaded, the page is the demo page.
let phase = "done";
let popup;
const read = () => {
  const page = { ...FX.onpage, url: popup?.tab.url || FX.url, readyState: phase === "loading" ? "interactive" : "complete" };
  return phase === "loading" ? { ...page, headings: FX.onpage.headings.filter((h) => h.level !== 1) } : page;
};
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async (url) => (await popup.storage.local.get("snapshots")).snapshots[snapText(url)];
const historyTop = async () => (await popup.storage.local.get("history")).history?.[0]?.url;
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const activated = () => popup.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: popup.tab.id, windowId: 1 }));
/** The panel follows its tab to `url`, which is still loading: the provisional read is drawn with its line. */
async function followToLoading(url) {
  phase = "loading";
  Object.assign(popup.tab, { url, status: "loading" });
  updated({ status: "loading", url });
  await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(url)), { timeout: 4000 });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
}

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting,
    local: { snapshots: { ...seeded(), ...seeded({ url: OTHER, daysAgo: 3 }), ...seeded({ url: THIRD, daysAgo: 3 }) } },
    tabHandlers: { ANALYZE_ONPAGE: read }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 5000 });
});

describe("a Refresh the reader presses while the side panel's tab is still loading", () => {
  it("is provisional too: the read once the tab has loaded is compared with the real earlier audit", async () => {
    const before = await entry(THIRD);
    const top = await historyTop();
    await followToLoading(THIRD);
    const n = audits();
    await startNewAudit();
    expect(audits()).toBe(n + 1);
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    await settle();
    await settle();
    expect(await entry(THIRD)).toEqual(before);
    expect(await historyTop()).toBe(top);
    // The page has loaded: the panel reads it again, and that read is the audit.
    phase = "done";
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 2), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(THIRD)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    const after = await entry(THIRD);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect(line()).not.toMatch(/just now/);
    expect(await historyTop()).toBe(THIRD);
  });
});

describe("leaving the side panel's tab before it has loaded, and coming back", () => {
  it("reads the page anew on return, not the half-loaded read, and that read is the audit", async () => {
    const before = await entry(OTHER);
    await followToLoading(OTHER);
    // The reader switches to another tab before this one has loaded.
    phase = "done";
    Object.assign(popup.tab, { id: 2, url: FX.url, status: "complete" });
    activated();
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(FX.url)), { timeout: 4000 });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
    await settle();
    // The first tab has loaded meanwhile (Chrome says so for a tab in the background too); the reader comes back to
    // it within 5 minutes.
    popup.chrome.tabs.onUpdated._all.forEach((f) => f(1, { status: "complete" }, { id: 1, windowId: 1, url: OTHER, status: "complete" }));
    Object.assign(popup.tab, { id: 1, url: OTHER, status: "complete" });
    const n = audits();
    activated();
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(OTHER)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    expect(audits()).toBe(n + 1);
    const after = await entry(OTHER);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect(after.fx.prev).toEqual(before.fx.cur);
  });
});
