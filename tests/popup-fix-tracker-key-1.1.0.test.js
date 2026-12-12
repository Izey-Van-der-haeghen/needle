// @vitest-environment jsdom
// Step 27a of 1.1.0, seam review 2's reading-4, in the real side panel: a page opened from a Google Shopping or ad
// click (?srsltid=, ?gclid=, new on every click) or a campaign link (?utm_…) is the page History already counts it
// as. "Changed since your audit" and the fix tracker compare it with the last audit of the page, and the snapshots
// store keeps one entry for it. A 1.0.3 snapshot kept under the address with its parameters is read once, as the
// page's, and moved under the page's key. An address whose other parameters differ (?page=2) is still its own.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, seeded, $, line, spoken } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
const CLICK_1 = `${FX.url}?srsltid=AfmBOoq1`;
const CLICK_2 = `${FX.url}?srsltid=AfmBOoq2`;
// The demo server answers any parameters of a demo address with that page, as a real server ignores ?srsltid=.
const bare = (url) => { const u = new URL(url); u.search = ""; u.hash = ""; return u.href; };
const answer = (r) => {
  const p = FX.pages[bare(r.url)];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
};
const scripting = async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? (args?.[0] || []).map(answer) : undefined }];

let popup;
let nextTab = 2;
beforeAll(async () => {
  popup = await loadPopup({ panel: true, scripting, local: { snapshots: seeded() } });
});
const keys = async () => Object.keys((await popup.storage.local.get("snapshots")).snapshots || {});
const changesTitle = () => [...document.querySelectorAll("#changes-slot h2")].map((h) => h.textContent);
const sameRow = () => [...($("title-link-slot")?.querySelectorAll(".row") || [])].find((r) => r.querySelector(".k").textContent === "Same title on other pages");
const sameText = () => (sameRow() ? spoken(sameRow().querySelector(".v")) : "");
function fixFirstIds() {
  if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
  return [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id.replace(/^ft-/, ""));
}
/** The side panel follows the active tab to `url`, a new tab each time, and audits it. */
async function openTab(url) {
  const id = nextTab++;
  Object.assign(popup.tab, { id, url });
  popup.chrome.tabs.onActivated._all.forEach((f) => f({ tabId: id, windowId: 1 }));
  await vi.waitFor(() => expect($("current-url").title).toBe(url), { timeout: 3000 });
}

describe("reading-4: a page opened with tracking parameters is the page itself", () => {
  it("an ad click (?srsltid=) is compared with the last audit of the page: the line and Changed since your audit", async () => {
    await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 4000 });
    await openTab(CLICK_1);
    await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 4000 });
    expect(changesTitle()).toEqual(["Changed since your audit 2 d ago"]);
    // The audit it compares with was of the page, not of this address: the earlier one had no ?srsltid=.
    expect($("changes-slot").querySelector("p.muted").textContent).toBe("Compared with your previous audit of this page in this browser.");
    expect(await keys()).toEqual([snapText(FX.url)]);
  });

  it("a second click, with another value, too: the store keeps one entry for the page", async () => {
    await openTab(CLICK_2);
    await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 4000 });
    expect(await keys()).toEqual([snapText(FX.url)]);
  });

  it("a 1.0.3 snapshot kept under the address with its campaign parameter is read once, as the page's, and moved", async () => {
    const opened = `${FX.url}?utm_source=newsletter`;
    // As 1.0.3 left it: the snapshot of two days ago under the address as opened, with no findings record.
    const [entry] = Object.values(seeded());
    delete entry.fx;
    await popup.storage.local.set({ snapshots: { [snapText(opened)]: entry } });
    await openTab(opened);
    await vi.waitFor(async () => expect((await popup.storage.local.get("snapshots")).snapshots[snapText(FX.url)]?.fx?.cur).toBeTruthy(), { timeout: 4000 });
    expect(changesTitle()).toEqual(["Changed since your audit 2 d ago"]);
    // Its first findings record: nothing to compare with yet, so no line.
    expect(line()).toBe("");
    expect(await keys()).toEqual([snapText(FX.url)]);
  });

  it("an address whose other parameters differ (?page=2) is a page of its own, as before", async () => {
    const other = `${FX.url}?page=2&utm_medium=email`;
    await openTab(other);
    await vi.waitFor(async () => expect(await keys()).toEqual(expect.arrayContaining([snapText(`${FX.url}?page=2`)])), { timeout: 4000 });
    expect((await keys()).sort()).toEqual([snapText(FX.url), snapText(`${FX.url}?page=2`)].sort());
    expect(changesTitle()).toEqual([]);
    expect(line()).toBe("");
  });

  it("Title in Google doesn't count this page's own 1.0.3 ad-click snapshots, cut short inside a parameter name, as other pages", async () => {
    // Step 27a's second review: two 1.0.3 audits of this page from two ad clicks of one campaign, each address over
    // 200 characters and so kept cut (snapText) inside "gclid", where no tracking rule can strip it. Opened from a
    // third click, the page is matched against them by the address as opened, as before this step: the cut address
    // starts it. With one real other page of the same title, they would make a false "repeated boilerplate".
    const click = (campaign, n) => `${FX.url}?utm_source=google&utm_medium=cpc&utm_campaign=${campaign}&gclid=Cj0KCQiA${String(n).repeat(80)}`;
    const cutAddress = (url) => snapText(url).replace(/… \(\d+ characters, [0-9a-z]+\)$/, "");
    let campaign = "";
    for (let n = 1; n < 160 && !campaign; n++) {
      const c = `fietsen-${"v".repeat(n)}`;
      if (/&gc(l(i)?)?$/.test(cutAddress(click(c, 1))) && cutAddress(click(c, 1)) === cutAddress(click(c, 2))) campaign = c;
    }
    expect(campaign).not.toBe("");
    const [entry] = Object.values(seeded());
    delete entry.fx;
    // As 1.0.3 left them: no findings record, and the page had no canonical then.
    const old = (daysAgo) => ({ ...entry, snap: { ...entry.snap, canonical: "" }, ts: Date.now() - daysAgo * 864e5 });
    const other = new URL("/repairs/brakes/", FX.url).href;
    await popup.storage.local.set({ snapshots: { [snapText(click(campaign, 1))]: old(9), [snapText(click(campaign, 2))]: old(3), [other]: old(1) } });
    await openTab(click(campaign, 3));
    // Only the real other page counts: one page, so no finding.
    await vi.waitFor(() => expect(sameText()).toBe(`1 other page of the 1 you audited on ${new URL(FX.url).hostname} in the last 90 days Show them /repairs/brakes/`), { timeout: 4000 });
    expect(fixFirstIds()).not.toContain("title-rewrite");
    expect(await keys()).toContain(snapText(FX.url));
  });
});
