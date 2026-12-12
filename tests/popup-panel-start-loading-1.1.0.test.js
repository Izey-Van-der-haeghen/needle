// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its second review round), in the side panel. The panel can start on a
// tab that is still loading: when it opens, or when the toolbar button or the right-click menu asks the open panel
// to audit its tab (AUDIT_TAB). That read is provisional, as when the panel follows its tab to a page that is still
// loading: drawn with its comparison, but neither recorded nor saved for later. The read once the tab has loaded is
// the audit, compared with the real earlier audit. Else the half-loaded read (its H1 not there yet) would be "your
// audit", and the next Refresh would say "Since your audit just now: 1 fixed" for an H1 that was never missing.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle, startNewAudit } from "./helpers/stale.js";
import { FX, OTHER, scripting, seeded, $, line, unchangedThen } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { cacheKey, pageId } from "../lib/cache.js";
import { displayUrl } from "../lib/popup-helpers.js";

// While the tab is loading, the H1 isn't in the document yet, and the document says it hasn't loaded (readyState);
// once it has loaded, the page is the demo page.
let phase = "loading";
let popup;
const read = () => {
  const page = { ...FX.onpage, url: popup?.tab.url || FX.url, readyState: phase === "loading" ? "interactive" : "complete" };
  return phase === "loading" ? { ...page, headings: FX.onpage.headings.filter((h) => h.level !== 1) } : page;
};
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async (url) => (await popup.storage.local.get("snapshots")).snapshots[snapText(url)];
const history = async () => (await popup.storage.local.get("history")).history || [];
const cachedRead = async (url) => (await popup.storage.local.get("_cache"))._cache?.[cacheKey("onpage", pageId(url))];
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const SEEDED = { ...seeded(), ...seeded({ url: OTHER, daysAgo: 3 }) };

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting, tab: { status: "loading" },
    local: { snapshots: SEEDED },
    tabHandlers: { ANALYZE_ONPAGE: read }
  });
});

describe("the side panel opened on a tab that is still loading", () => {
  it("draws its read with the comparison, but records nothing: no snapshot, no findings, no History entry, no saved read", async () => {
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
    await finished();
    await settle();
    await settle();
    expect(await entry(FX.url)).toEqual(SEEDED[snapText(FX.url)]);
    expect(await history()).toEqual([]);
    expect(await cachedRead(FX.url)).toBeUndefined();
  });

  it("reads the page again once it has loaded: that read is the audit, and a Refresh after it says no change", async () => {
    const before = await entry(FX.url);
    phase = "done";
    popup.tab.status = "complete";
    const n = audits();
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(FX.url)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
    const after = await entry(FX.url);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect((await history())[0]?.url).toBe(FX.url);
    // The reader's Refresh compares with that audit: nothing moved since it, so no "Since your audit just now: 1 fixed".
    const compared = line();
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(unchangedThen(compared)), { timeout: 6000 });
    expect((await entry(FX.url)).fx).toEqual(after.fx);
  });
});

describe("the toolbar button or the right-click menu asks the open panel to audit a tab that is still loading", () => {
  it("draws that read without recording it, and records the read once the tab has loaded", async () => {
    const before = await entry(OTHER);
    const top = (await history())[0]?.url;
    // A tab the panel has had no news of (it started loading before the panel opened), still loading.
    phase = "loading";
    Object.assign(popup.tab, { id: 7, url: OTHER, status: "loading" });
    const n = audits();
    popup.chrome.runtime.onMessage._all.forEach((f) => f({ type: "AUDIT_TAB", tabId: 7, windowId: 1 }, {}));
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    await finished();
    await settle();
    await settle();
    expect(audits()).toBe(n + 1);
    expect(await entry(OTHER)).toEqual(before);
    expect((await history())[0]?.url).toBe(top);
    expect(await cachedRead(OTHER)).toBeUndefined();
    // The tab has loaded: the panel reads it again, and that read is the audit.
    phase = "done";
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 2), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(OTHER)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    const after = await entry(OTHER);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect((await history())[0]?.url).toBe(OTHER);
  });
});
