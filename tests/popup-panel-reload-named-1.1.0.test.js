// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F1, for the side panel's own reads. Chrome names a tab's address in
// onUpdated only when it differs from the last one it reported for that tab. In a panel opened with the toolbar button
// on the page itself it hasn't named one yet, so the reader's first reload comes as {status: "loading", url: <the same
// address>}; the panel read a reload only without an address, so it read that one only after it had followed a
// navigation to the page (1.0.3 did the same). The first address Chrome names for a tab is a reload now when it is the
// address on screen. Once Chrome has named an address, a "loading" that names the address on screen is a move back to
// it in the same document (Back after an anchor, a menu that drops the #fragment at the top of the page): it reads
// nothing and asks the page nothing (review r1 of the fix). The reloads after it come without an address and are read.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, OTHER, scripting, $, line, listenSaid } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

// The page in the tab: its document's token, as content.js gives each document.
const page = { doc: "doc-1" };
// The last address Chrome named for the tab: none yet, the panel was opened on the page.
let named = null;
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const asks = () => popup.tabMessages.filter((m) => m.msg.type === "READY_STATE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots?.[snapText(FX.url)];
const historyNow = async () => (await popup.storage.local.get("history")).history;
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
/** Chrome's events for a load of `url` in the tab, a reload or a move in the same document: loading, then complete. The
 *  loading names the address only when it differs from the last one Chrome named. Returns whether it named it. */
function loads(url) {
  const names = url !== named;
  named = url;
  Object.assign(popup.tab, { url, status: "loading" });
  updated(names ? { status: "loading", url } : { status: "loading" });
  popup.tab.status = "complete";
  updated({ status: "complete" });
  return names;
}

beforeAll(async () => {
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting,
    tabHandlers: {
      ANALYZE_ONPAGE: () => ({ ...FX.onpage, url: popup?.tab.url || FX.url, readyState: "complete", doc: page.doc }),
      READY_STATE: () => ({ readyState: "complete", doc: page.doc })
    }
  });
  await finished();
  await vi.waitFor(async () => expect((await entry())?.fx?.cur?.ids).toBeTruthy(), { timeout: 6000 });
  await settle();
});

describe("a side panel opened on the page itself, as Chrome names the tab's address", () => {
  it("the reader's own reload, the first address Chrome names for the tab: read once, and compared with the audit before it", async () => {
    const n = audits();
    page.doc = "doc-2";
    expect(loads(FX.url)).toBe(true);
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Same findings as your audit just now: /), { timeout: 6000 });
    await finished();
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s): one read, not two.
    await quiet(2600);
    expect(audits()).toBe(n + 1);
  });

  it("an anchor on the page (a #fragment): reads nothing, and doesn't ask the page", async () => {
    const n = audits();
    const asked = asks();
    expect(loads(`${FX.url}#contact`)).toBe(true);
    await quiet(2600);
    expect(audits()).toBe(n);
    expect(asks()).toBe(asked);
  });

  it("Back to the address, then a menu that takes the #fragment off again, twice (the same document, the address named each time): reads nothing, asks nothing, records nothing, says nothing", async () => {
    const n = audits();
    const asked = asks();
    const before = await entry();
    const history = await historyNow();
    const said = listenSaid();
    expect(loads(FX.url)).toBe(true);
    await quiet(600);
    expect(loads(`${FX.url}#prices`)).toBe(true);
    await quiet(600);
    expect(loads(FX.url)).toBe(true);
    await quiet(2600);
    said.stop();
    expect(audits()).toBe(n);
    expect(asks()).toBe(asked);
    expect(await entry()).toEqual(before);
    expect(await historyNow()).toEqual(history);
    expect(said.all).toEqual([]);
  });

  it("the reader's own reload after that comes without the address: read once", async () => {
    const n = audits();
    page.doc = "doc-3";
    expect(loads(FX.url)).toBe(false);
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(n + 1);
  });

  it("another address in the same tab: the panel follows it and audits it there, once", async () => {
    const n = audits();
    page.doc = "doc-4";
    expect(loads(OTHER)).toBe(true);
    await vi.waitFor(() => expect($("current-url").textContent).toContain("/repairs/brakes/"), { timeout: 3000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(n + 1);
  });
});
