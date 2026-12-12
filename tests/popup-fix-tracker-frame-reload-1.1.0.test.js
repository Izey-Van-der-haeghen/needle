// @vitest-environment jsdom
// The 1.1.0 browser round, part 3, F2, in the toolbar popup. A page whose load handler starts a frame that never
// finishes (a widget, a long-poll frame) keeps Chrome's tab status "loading", and no "complete" event comes. "I've
// fixed it, check again" waited for that "complete": after 30 s it said "The page hasn't finished loading. When it
// has, press Refresh." with no audit, although the page itself had long loaded. The wait now also asks the page
// (READY_STATE): the reloaded document, with a token other than the one before the reload, that says it has loaded
// ends it. The audit that follows is recorded and compared with the audit before the check.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, scripting, seeded, $, line, listenSaid } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

const SEEDED = seeded();
let popup;
// The document in the tab: its token and readyState, as content.js gives them in its reads and READY_STATE.
const page = { doc: "doc-1", readyState: "complete" };
// Once the reader has fixed it, the page has another title.
let fixed = false;
const read = () => ({ ...FX.onpage, url: FX.url, readyState: page.readyState, doc: page.doc, ...(fixed ? { title: "Bike repairs in Riverside" } : {}) });
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots[snapText(FX.url)];
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });

beforeAll(async () => {
  popup = await loadPopup({
    locks: true, queryDelay: 20, scripting, reload: "frame",
    // A frame on the page keeps the tab loading from the start.
    tab: { status: "loading" },
    local: { snapshots: SEEDED },
    tabHandlers: { ANALYZE_ONPAGE: read, READY_STATE: () => ({ readyState: page.readyState, doc: page.doc }) }
  });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 6000 });
  await finished();
  const seededAt = SEEDED[snapText(FX.url)].fx.cur.at;
  await vi.waitFor(async () => expect((await entry()).fx.cur.at).not.toBe(seededAt), { timeout: 4000 });
});

describe("I've fixed it, check again, on a page whose load handler starts a frame that keeps loading", () => {
  it("audits once the reloaded page says it has loaded, records it and compares it with the audit before", async () => {
    const before = (await entry()).fx.cur;
    fixed = true;
    // The reload commits: a new document, which loads 300 ms later while its frame keeps the tab loading.
    const commit = (tabId, info) => {
      if (info.status !== "loading") return;
      popup.chrome.tabs.onUpdated.removeListener(commit);
      Object.assign(page, { doc: "doc-2", readyState: "interactive" });
      setTimeout(() => { page.readyState = "complete"; }, 300);
    };
    popup.chrome.tabs.onUpdated.addListener(commit);
    const said = listenSaid();
    $("fix-check-again").focus();
    $("fix-check-again").click();
    await vi.waitFor(() => expect(popup.reloads.length).toBe(1), { timeout: 2000 });
    // Well within the 30 s the wait used to take: the line compares with the audit just before the check.
    await vi.waitFor(() => expect(line()).toMatch(/^Since your audit just now: 1 fixed, 1 new, \d+ still open/), { timeout: 6000 });
    await finished();
    expect(audits()).toBe(2);
    expect(popup.tab.status).toBe("loading");
    // The check's own audit: focus goes to its line, and no note says the page hasn't loaded.
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("fix-tracker-summary"), { timeout: 6000 });
    said.stop();
    expect(said.all.some((t) => /hasn't finished loading/.test(t))).toBe(false);
    expect($("findings-slot").textContent).not.toMatch(/hasn't finished loading/);
    // Recorded: this audit is the record now, and the one before the check is the one it was compared with.
    const now = await entry();
    expect(now.fx.prev).toEqual(before);
    expect(now.fx.cur.at).toBeGreaterThan(before.at);
  });
});
