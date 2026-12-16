// @vitest-environment jsdom
// Review r1 of the fix for the 1.1.0 browser round's F1. A side panel opened on a page it audited minutes ago shows the
// saved read of it (the 5-minute cache), and kept no document token for it, so it couldn't tell the page's own History
// API call at its own address (a single-page app; the same document) from a reload. As the first address Chrome names
// for the tab, that call comes as {status: "loading", url: <the same address>}, which is now a sign of a reload: the
// panel read the same document again, recorded it in History, said "Page analysed" again and dropped the link check's
// answer. Once Chrome has named the address, the same call comes without it ({status: "loading"}): the panel read and
// recorded the same document again for that form too, before this fix. A saved read keeps its document's token now:
// the panel reads again only when the tab has a new document. An anchor and back (a scroll-spy menu) reads nothing
// either, and the reader's own reload is still read.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, scripting, $, listenSaid } from "./helpers/fix-tracker.js";
import { pageId } from "../lib/cache.js";

const BROKEN = "https://www.riverside-bikes.example/bikes/";
const runtime = { CHECK_LINKS: vi.fn(async ({ urls }) => ({ data: urls.map((url) => (url === BROKEN ? { url, kind: "broken", status: 404 } : { url, kind: "ok", status: 200 })) })) };
// The page in the tab: its document's token, as content.js gives each document. The saved read is of this document.
const page = { doc: "doc-1" };
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const asks = () => popup.tabMessages.filter((m) => m.msg.type === "READY_STATE").length;
// Writes of History, each an audit recorded.
let historyWrites = 0;
const linkStatus = () => $("link-check-status")?.textContent.replace(/\s+/g, " ").trim() || "";
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
/** Chrome's events for a load of `url` in the tab: loading (`info`), then complete. */
function loads(url, info) {
  Object.assign(popup.tab, { url, status: "loading" });
  updated(info);
  popup.tab.status = "complete";
  updated({ status: "complete" });
}

beforeAll(async () => {
  const saved = { ...FX.onpage, url: FX.url, readyState: "complete", doc: "doc-1" };
  popup = await loadPopup({
    panel: true, locks: true, queryDelay: 20, scripting, allSites: true, runtime,
    local: { _cache: { [`onpage::${pageId(FX.url)}`]: { data: saved, ts: Date.now() - 60000 } } },
    tabHandlers: {
      ANALYZE_ONPAGE: () => ({ ...FX.onpage, url: popup?.tab.url || FX.url, readyState: "complete", doc: page.doc }),
      READY_STATE: () => ({ readyState: "complete", doc: page.doc })
    }
  });
  await finished();
  await settle();
  const set = popup.storage.local.set;
  popup.storage.local.set = async (o) => { if ("history" in o) historyWrites++; return set(o); };
});

describe("a side panel opened on a page whose read it saved minutes ago", () => {
  it("the page's own History API call at its address, the first address Chrome names: nothing read, recorded or said, and the link check's answer stays", async () => {
    // The saved read is on screen: the page itself wasn't read.
    expect(audits()).toBe(0);
    $("check-broken").click();
    await vi.waitFor(() => expect(linkStatus()).toMatch(/^\d+ links checked: \d+ work, 1 broken$/), { timeout: 4000 });
    const shown = linkStatus();
    // The link check says its summary 30 ms after drawing it (announce): listen only once it has, so what is heard is
    // what the History API call causes.
    await vi.waitFor(() => expect($("sr-status").textContent).toBe(shown));
    const recorded = historyWrites;
    const said = listenSaid();
    loads(FX.url, { status: "loading", url: FX.url });
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s).
    await quiet(2600);
    said.stop();
    expect(audits()).toBe(0);
    expect(linkStatus()).toBe(shown);
    expect(historyWrites).toBe(recorded);
    expect(said.all).toEqual([]);
  });

  it("then the page's own History API call at its address without the address (Chrome named it already): nothing read, recorded or said, and the link check's answer stays", async () => {
    const shown = linkStatus();
    expect(shown).toMatch(/^\d+ links checked: \d+ work, 1 broken$/);
    const n = audits();
    const recorded = historyWrites;
    const said = listenSaid();
    loads(FX.url, { status: "loading" });
    await quiet(2600);
    said.stop();
    expect(audits()).toBe(n);
    expect(linkStatus()).toBe(shown);
    expect(historyWrites).toBe(recorded);
    expect(said.all).toEqual([]);
  });

  it("an anchor and back, twice (a scroll-spy menu; the address named each time): nothing read, asked or recorded", async () => {
    const n = audits();
    const asked = asks();
    const recorded = historyWrites;
    for (let i = 0; i < 2; i++) {
      loads(`${FX.url}#prices`, { status: "loading", url: `${FX.url}#prices` });
      await quiet(600);
      loads(FX.url, { status: "loading", url: FX.url });
      await quiet(600);
    }
    await quiet(2000);
    expect(audits()).toBe(n);
    expect(asks()).toBe(asked);
    expect(historyWrites).toBe(recorded);
  });

  it("the reader's own reload (a new document, no address since Chrome named it): read once, and recorded", async () => {
    const n = audits();
    const recorded = historyWrites;
    page.doc = "doc-2";
    loads(FX.url, { status: "loading" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await finished();
    await vi.waitFor(() => expect(historyWrites).toBe(recorded + 1), { timeout: 4000 });
    await quiet(2600);
    expect(audits()).toBe(n + 1);
    expect(historyWrites).toBe(recorded + 1);
  });
});
