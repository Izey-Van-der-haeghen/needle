// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-2, its fourth review round), in the toolbar popup. Chrome's polled tab
// status says "loading" while any frame on the page loads (an ad that refreshes, a lazy embed, a chat widget), and no
// "complete" event follows then. Whether the page itself has loaded comes from the page: its read says so
// (readyState). A popup opened on a page that has loaded while only a frame loads records that audit at once, so
// "I've fixed it, check again" compares with it: "Since your audit just now". Before, the audit waited for a
// "complete" that never came: it was never recorded, and check-again compared with an audit of days ago.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, scripting, seeded, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { cacheKey, pageId } from "../lib/cache.js";

const SEEDED = seeded();
let popup;
// The page has loaded; once the reader has fixed it, it has another title.
let fixed = false;
const read = () => ({ ...FX.onpage, url: FX.url, readyState: "complete", ...(fixed ? { title: "Bike repairs in Riverside" } : {}) });
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async (url) => (await popup.storage.local.get("snapshots")).snapshots[snapText(url)];
const history = async () => (await popup.storage.local.get("history")).history || [];
const cachedRead = async (url) => (await popup.storage.local.get("_cache"))._cache?.[cacheKey("onpage", pageId(url))];
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });

beforeAll(async () => {
  popup = await loadPopup({
    locks: true, queryDelay: 20, scripting, tab: { status: "loading" },
    local: { snapshots: SEEDED },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: "complete" }) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
  await finished();
});

describe("the toolbar popup opened on a page that has loaded while a frame on it still loads", () => {
  it("records that audit at once, with no 'complete' from Chrome: snapshot, findings, History entry and saved read", async () => {
    const seededCur = SEEDED[snapText(FX.url)].fx.cur;
    await vi.waitFor(async () => expect((await entry(FX.url)).fx.cur.at).not.toBe(seededCur.at), { timeout: 4000 });
    expect((await entry(FX.url)).fx.prev).toEqual(seededCur);
    expect((await history()).map((h) => h.url)).toEqual([FX.url]);
    expect(await cachedRead(FX.url)).toBeDefined();
    // One read: the page is never read again while the frame loads.
    await new Promise((r) => setTimeout(r, 2500));
    await settle();
    expect(audits()).toBe(1);
  });

  it("I've fixed it, check again then compares with that audit: Since your audit just now", async () => {
    fixed = true;
    $("fix-check-again").click();
    await vi.waitFor(() => expect(popup.reloads.length).toBe(1), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit just now: 1 fixed, 1 new, \d+ still open/), { timeout: 8000 });
    await finished();
    expect(audits()).toBe(2);
  });
});
