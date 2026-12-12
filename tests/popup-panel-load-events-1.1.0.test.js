// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its second and fourth review rounds), in the side panel. Whether the page
// has loaded comes from the page itself (its read says so: readyState) and from Chrome's onUpdated events, never from
// the tab's polled status: that status also counts frames that are still loading (a chat or consent widget, an ad),
// and onUpdated says "complete" once per navigation. So:
// - a frame that starts loading just after the page's "complete" doesn't stop the panel's re-read, and a Refresh
//   after it is recorded as any audit is;
// - a tab the panel comes to while Chrome reports it loading, with no news of it from onUpdated: when the page itself
//   has loaded (only a frame loads), its read is the audit at once; when the page is still loading, no read is
//   recorded until it has loaded, also past 10 s.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle, startNewAudit } from "./helpers/stale.js";
import { FX, OTHER, seeded, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { displayUrl } from "../lib/popup-helpers.js";

const THIRD = new URL("/repairs/gears/", FX.url).href;
const FOURTH = new URL("/repairs/wheels/", FX.url).href;
// The server answers the other pages as it answers the demo page.
const answer = (r) => {
  const p = FX.pages[[OTHER, THIRD, FOURTH].includes(r.url) ? FX.url : r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
};
const scripting = async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? (args?.[0] || []).map(answer) : undefined }];
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
// While the main document is loading, the H1 isn't in it yet, and it says so (readyState); once it has loaded, the
// page is the demo page.
let phase = "done";
let popup;
const readyState = () => (phase === "loading" ? "interactive" : "complete");
const read = () => {
  const page = { ...FX.onpage, url: popup?.tab.url || FX.url, readyState: readyState() };
  return phase === "loading" ? { ...page, headings: FX.onpage.headings.filter((h) => h.level !== 1) } : page;
};
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async (url) => (await popup.storage.local.get("snapshots")).snapshots[snapText(url)];
const historyTop = async () => (await popup.storage.local.get("history")).history?.[0]?.url;
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const activated = () => popup.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: popup.tab.id, windowId: 1 }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting,
    local: { snapshots: { ...seeded(), ...seeded({ url: OTHER, daysAgo: 3 }), ...seeded({ url: THIRD, daysAgo: 4 }), ...seeded({ url: FOURTH, daysAgo: 5 }) } },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: readyState() }) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 5000 });
  await finished();
});
afterEach(() => vi.useRealTimers());

describe("a frame that starts loading just after the page's 'complete'", () => {
  it("doesn't stop the re-read once the page has loaded, and a Refresh after it is recorded", async () => {
    const before = await entry(OTHER);
    // The reader follows a link to /repairs/brakes/: the panel reads it while it loads, provisionally.
    phase = "loading";
    Object.assign(popup.tab, { url: OTHER, status: "loading" });
    updated({ status: "loading", url: OTHER });
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 3 d ago: /), { timeout: 6000 });
    await finished();
    await settle();
    expect(await entry(OTHER)).toEqual(before);
    // The page has loaded; right after, a frame on it starts loading (no event says so: tab.status alone).
    phase = "done";
    popup.tab.status = "complete";
    const n = audits();
    updated({ status: "complete" });
    await new Promise((r) => setTimeout(r, 5));
    popup.tab.status = "loading";
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(OTHER)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    const after = await entry(OTHER);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect(await historyTop()).toBe(OTHER);
    // The frame is still loading when the reader presses Refresh: that audit is recorded too.
    await finished();
    await settle();
    const seen = (await entry(OTHER)).seen;
    await startNewAudit();
    await vi.waitFor(async () => expect((await entry(OTHER)).seen).not.toBe(seen), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^No change since your audit just now\b/), { timeout: 6000 });
    popup.tab.status = "complete";
  });
});

describe("a tab the panel comes to while Chrome reports it loading, with no event to say when it has loaded", () => {
  it("records its read at once when the page itself has loaded: only a frame on it loads", async () => {
    const before = await entry(THIRD);
    // The reader switches to a tab that loaded before the panel opened; only a frame on it is still loading.
    phase = "done";
    Object.assign(popup.tab, { id: 9, url: THIRD, status: "loading" });
    const n = audits();
    activated();
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(THIRD)), { timeout: 4000 });
    await vi.waitFor(async () => expect((await entry(THIRD)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    expect((await entry(THIRD)).fx.prev).toEqual(before.fx.cur);
    expect(await historyTop()).toBe(THIRD);
    await finished();
    expect(audits()).toBe(n + 1);
    popup.tab.status = "complete";
  });

  it("records no read while the page itself is still loading, also a Refresh 10 s on; the read once it has loaded is the audit", async () => {
    const before = await entry(FOURTH);
    const top = await historyTop();
    vi.useFakeTimers(FAKE);
    // The reader switches to a tab whose page started loading before the panel opened, and is loading still.
    phase = "loading";
    Object.assign(popup.tab, { id: 10, url: FOURTH, status: "loading" });
    activated();
    await vi.advanceTimersByTimeAsync(500);
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(FOURTH)), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 5 d ago: /), { timeout: 6000 });
    await finished();
    await vi.advanceTimersByTimeAsync(200);
    expect(await entry(FOURTH)).toEqual(before);
    expect(await historyTop()).toBe(top);
    // 10 s on, the page is still loading: a Refresh is drawn, not recorded.
    await vi.advanceTimersByTimeAsync(10500);
    await startNewAudit();
    await vi.advanceTimersByTimeAsync(200);
    expect(await entry(FOURTH)).toEqual(before);
    expect(await historyTop()).toBe(top);
    // The page has loaded, and Chrome says so: the panel reads it again, and that read is the audit.
    phase = "done";
    popup.tab.status = "complete";
    updated({ status: "complete" });
    await vi.waitFor(async () => expect((await entry(FOURTH)).fx.cur.at).not.toBe(before.fx.cur.at), { timeout: 6000 });
    const after = await entry(FOURTH);
    expect(after.fx.prev).toEqual(before.fx.cur);
    expect(after.fx.cur.ids).not.toHaveProperty("h1-missing");
    expect(await historyTop()).toBe(FOURTH);
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 5 d ago: /), { timeout: 6000 });
  });
});
