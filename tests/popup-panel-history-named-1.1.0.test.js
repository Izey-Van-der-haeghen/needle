// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F1. In a side panel opened with the toolbar button on the page
// itself, Chrome hasn't named the tab's address yet: the first event that names it can be a reload (read), or the
// page's own History API call at its own address, as a single-page app makes (the same document). That comes as
// {status: "loading", url: <the same address>}, then "complete": the panel asks the page which document it has, and
// reads and records nothing for the same one. Chrome named the address then, so the reader's reload after it comes
// without one, and is read.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, scripting, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

// The page in the tab: its document's token, as content.js gives each document.
const page = { doc: "doc-1" };
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots?.[snapText(FX.url)];
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
/** Chrome's events for a load in the tab at the address on screen: loading (the address named or not), then complete. */
function loads(info) {
  popup.tab.status = "loading";
  updated(info);
  popup.tab.status = "complete";
  updated({ status: "complete" });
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

describe("a side panel opened on the page itself, whose first named address is the page's own History API call", () => {
  it("the History API call at its own address (the same document, the address named): reads nothing and records nothing", async () => {
    const before = await entry();
    const n = audits();
    loads({ status: "loading", url: FX.url });
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s).
    await quiet(2600);
    expect(audits()).toBe(n);
    expect(await entry()).toEqual(before);
    expect(line()).toBe("");
  });

  it("the reader's own reload after it (a new document, no address): read once, and compared with the audit before it", async () => {
    const n = audits();
    page.doc = "doc-2";
    loads({ status: "loading" });
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Same findings as your audit just now: /), { timeout: 6000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(n + 1);
  });
});
