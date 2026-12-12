// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2), in the side panel. When the panel follows its tab to a page that is
// still loading, it audits it at once and reads it again once it has loaded (followTabs). The first read is
// provisional: it is drawn, comparison included, but neither its snapshot, its findings nor a History entry is
// recorded, so a half-loaded page (its H1 not there yet) never becomes "your audit" and the real earlier audit
// isn't pushed out.
// Only the read after the load is recorded. That re-read, and the one after a reload the reader made in the tab,
// is the panel's own: it compares as any audit does, not as a Refresh or check-again the reader asked for ("No
// change since your audit just now" is for those). chrome.tabs.query answers after 20 ms, as a round trip does.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, OTHER, scripting, seeded, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

// While the tab is loading, the H1 isn't in the document yet (content that arrives late, or a script that builds
// it), and the document says it hasn't loaded (readyState); once it has loaded, the page is the demo page.
let phase = "done";
const partial = () => ({ ...FX.onpage, url: OTHER, readyState: "interactive", headings: FX.onpage.headings.filter((h) => h.level !== 1) });
const full = () => ({ ...FX.onpage, url: OTHER, readyState: "complete" });
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async (url) => (await popup.storage.local.get("snapshots")).snapshots[snapText(url)];
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const historyTop = async () => (await popup.storage.local.get("history")).history?.[0]?.url;

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting,
    local: { snapshots: { ...seeded(), ...seeded({ url: OTHER, daysAgo: 3 }) } },
    tabHandlers: { ANALYZE_ONPAGE: () => (phase === "loading" ? partial() : phase === "complete" ? full() : FX.onpage) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 5000 });
});

describe("the side panel's read of a tab that is still loading", () => {
  it("is drawn with its comparison, but records nothing: no snapshot, no findings, no History entry", async () => {
    const before = await entry(OTHER);
    expect(await historyTop()).toBe(FX.url);
    // The reader follows a link to /repairs/brakes/: the tab starts loading the new address.
    phase = "loading";
    Object.assign(popup.tab, { url: OTHER, status: "loading" });
    updated({ status: "loading", url: OTHER });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
    await settle();
    await settle();
    expect(await entry(OTHER)).toEqual(before);
    expect(await historyTop()).toBe(FX.url);
  });

  it("the read once it has loaded is the audit: compared with the real earlier audit, which it then follows", async () => {
    const before = await entry(OTHER);
    phase = "complete";
    popup.tab.status = "complete";
    const n = audits();
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(OTHER)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    const after = await entry(OTHER);
    // The earlier audit of 3 days ago is the one compared with, and stays as the audit before this one.
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect(line()).not.toMatch(/just now/);
    expect(await historyTop()).toBe(OTHER);
  });
});

describe("the side panel's own re-read after the reader reloaded the tab", () => {
  it("compares as any audit does: no 'No change since your audit just now', which is for a recheck the reader asked for", async () => {
    const before = await entry(OTHER);
    const n = audits();
    // The reader reloads the page in the tab; nothing on it changed.
    popup.tab.status = "loading";
    updated({ status: "loading" });
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(OTHER)).seen).not.toBe(before.seen), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).not.toBe(""), { timeout: 6000 });
    await settle();
    expect(line()).toMatch(/^Since your audit 3 d ago: /);
    expect(line()).not.toMatch(/^No change since/);
  });
});
