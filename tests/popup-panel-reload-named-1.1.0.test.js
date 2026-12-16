// @vitest-environment jsdom
// The browser round on the 1.1.0 release candidate, F1, for the side panel's own reads. Chrome names the tab's address
// in a "loading" event when it hasn't reported that tab's address before: a reload of the page the panel was opened on
// with the toolbar button comes as {status: "loading", url: <the same address>}. The panel read a reload only when the
// event had no address, so it read the reader's own reload there only after it had followed a navigation to the page
// (1.0.3 did the same). A "loading" at the address on screen is a reload now, with or without the address named: the
// panel reads it once, as it reads any reload. It still reads nothing for the page's own History API call (the same
// document) or for a #fragment, and it still follows a navigation to another address.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { FX, OTHER, scripting, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

// The page in the tab: its document's token, as content.js gives each document.
const page = { doc: "doc-1" };
let popup;
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
const asks = () => popup.tabMessages.filter((m) => m.msg.type === "READY_STATE").length;
const entry = async () => (await popup.storage.local.get("snapshots")).snapshots?.[snapText(FX.url)];
const updated = (info) => popup.chrome.tabs.onUpdated._all.forEach((f) => f(popup.tab.id, info, { ...popup.tab }));
const finished = () => vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
const quiet = (ms) => new Promise((r) => setTimeout(r, ms));
/** Chrome's events for a load of `url` in the tab, the address named: loading, then complete. */
function loads(url) {
  Object.assign(popup.tab, { url, status: "loading" });
  updated({ status: "loading", url });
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

describe("a side panel opened on the page itself, when Chrome names the page's own address as the tab loads", () => {
  it("the page's own History API call at its own address (the same document): reads nothing and records nothing", async () => {
    const before = await entry();
    const n = audits();
    loads(FX.url);
    // Past the panel's 400 ms after "complete" and a round of asking the page (2 s).
    await quiet(2600);
    expect(audits()).toBe(n);
    expect(await entry()).toEqual(before);
    expect(line()).toBe("");
  });

  it("the reader's own reload (a new document): read once, and compared with the audit before it", async () => {
    const n = audits();
    page.doc = "doc-2";
    loads(FX.url);
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 4000 });
    await vi.waitFor(() => expect(line()).toMatch(/^Same findings as your audit just now: /), { timeout: 6000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(n + 1);
  });

  it("a #fragment (an anchor on the page): reads nothing, and doesn't ask the page", async () => {
    const n = audits();
    const asked = asks();
    loads(`${FX.url}#contact`);
    await quiet(2600);
    expect(audits()).toBe(n);
    expect(asks()).toBe(asked);
  });

  it("another address in the same tab: the panel follows it and audits it there, once", async () => {
    const n = audits();
    page.doc = "doc-3";
    loads(OTHER);
    await vi.waitFor(() => expect($("current-url").textContent).toContain("/repairs/brakes/"), { timeout: 3000 });
    await finished();
    await quiet(2600);
    expect(audits()).toBe(n + 1);
  });
});
