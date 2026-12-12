// Step 27a of 1.1.0, seam review 2's reading-4: the key "Changed since your audit" and the fix tracker keep a page
// under. popup.js keyed the snapshots store by the address as opened (pageId keeps tracking parameters), while
// History keys the same audit by pageId(withoutTracking(url)), and Title in Google counts campaign spellings as one
// page. A page opened from Google Shopping, an ad or a campaign carries ?srsltid=, ?gclid= or ?utm_…, new on every
// click: two audits of one page were two entries, never compared. Now the key is the clean address, as History's.
// An entry 1.0.3 kept under the address as opened is read once, as the page's, and moved (or dropped, when the page
// has its own entry): only the new key is written. Parameters that change the page (?page=2, ?lang=fr) still make an
// address of its own.
import { describe, it, expect } from "vitest";
import * as changes from "../lib/changes.js";
import { pageId } from "../lib/cache.js";
import { withoutTracking } from "../lib/urls.js";
import { sameTitlePages } from "../lib/title-link.js";

const { recordSnapshot, recordFindings, runOf, snapshotOf, snapText, hasFindingsRecord } = changes;
// Before this step: the address as opened, and nothing moved.
const keyOf = (url) => (changes.snapshotKey ? changes.snapshotKey(url) : pageId(url));
const adopt = (store, key, opened) => (changes.adoptOldKey ? changes.adoptOldKey(store, key, opened) : store);

const PAGE = "https://shop.example.be/nl/fietsen/stadsfiets-7/";
const onpage = { url: PAGE, title: "Stadsfiets 7 | Riverside", description: "", headings: [{ level: 1, text: "Stadsfiets 7" }], canonical: PAGE, robots: "", lang: "nl" };
const tech = { status: 200, finalUrl: PAGE, redirected: false, headers: {}, raw: { challenge: false },
  robotsTxt: { ok: true, pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const DAY = 864e5;
const T0 = new Date(2027, 1, 1, 12).getTime();
const ALL = ["page", "rendered", "ai"];

/** One audit as popup.js showChanges records it: the snapshot under the page's key, then its findings. */
function auditAt(store, opened, at, { ids = [], h1 = "Stadsfiets 7" } = {}) {
  const key = keyOf(opened);
  const moved = adopt(store, key, pageId(opened));
  const snap = recordSnapshot(moved, key, snapshotOf({ ...onpage, url: opened, headings: [{ level: 1, text: h1 }] }, tech, 70), at);
  const rec = recordFindings(snap.store, key, runOf(ids.map((id) => ({ id })), { at, ran: ALL, tech }), at, { lastAt: snap.lastAt });
  return { store: rec.store, snap, tracker: rec.tracker };
}

describe("reading-4: one key per page, whatever tracking parameters it was opened with", () => {
  it("the key is the address without #fragment and tracking parameters, as History keys it; other parameters stay", () => {
    expect(keyOf(`${PAGE}?srsltid=AfmBOoq1#reviews`)).toBe(PAGE);
    expect(keyOf(`${PAGE}?utm_source=newsletter&utm_medium=email`)).toBe(PAGE);
    expect(keyOf(`${PAGE}?gclid=Cj0KCQ&page=2`)).toBe(`${PAGE}?page=2`);
    expect(keyOf(`${PAGE}?lang=fr`)).toBe(`${PAGE}?lang=fr`);
    for (const url of [`${PAGE}?fbclid=x`, `${PAGE}?a=1&utm_campaign=b#c`, `${PAGE}?`, "not a url"]) expect(keyOf(url)).toBe(pageId(withoutTracking(url)));
  });

  it("two audits opened from two clicks on the same result (?srsltid=1, then ?srsltid=2) are one page, compared", () => {
    const first = auditAt({}, `${PAGE}?srsltid=AfmBOoq1`, T0, { ids: ["h1-missing", "lang"], h1: "" });
    const second = auditAt(first.store, `${PAGE}?srsltid=AfmBOoq2`, T0 + 2 * DAY, { ids: ["lang"] });
    expect(Object.keys(second.store)).toEqual([snapText(PAGE)]);
    expect(second.snap.lastAt).toBe(T0);
    expect(second.snap.changes.map((c) => c.field)).toEqual(["h1"]);
    expect(second.tracker.fixed.map((x) => x.id)).toEqual(["h1-missing"]);
    expect(second.tracker.open.map((x) => x.id)).toEqual(["lang"]);
  });

  it("an entry 1.0.3 kept under the address as opened is read once, as the page's, and moved to the page's key", () => {
    const opened = `${PAGE}?utm_source=newsletter`;
    // 1.0.3: the snapshot under pageId(url), with its tracking parameter; no findings record.
    const old = recordSnapshot({}, pageId(opened), snapshotOf({ ...onpage, url: opened, headings: [] }, tech, 60), T0).store;
    expect(Object.keys(old)).toEqual([snapText(opened)]);
    const now = auditAt(old, opened, T0 + 2 * DAY, { ids: ["lang"] });
    expect(now.snap.lastAt).toBe(T0);
    expect(now.snap.changes.map((c) => [c.field, c.before, c.after])).toEqual([["h1", "", "Stadsfiets 7"], ["headingCount", 0, 1], ["score", 60, 70]]);
    // Only the page's key is written; the old one is gone, so it is never read again.
    expect(Object.keys(now.store)).toEqual([snapText(PAGE)]);
    expect(hasFindingsRecord(now.store, PAGE)).toBe(true);
    // The next audit, opened without the parameter, is compared with it.
    const next = auditAt(now.store, PAGE, T0 + 3 * DAY, { ids: [] });
    expect(next.tracker.fixed.map((x) => x.id)).toEqual(["lang"]);
  });

  it("leaves the store alone when nothing is kept under the old key, or when both keys are one; with both, the page's own entry wins", () => {
    const adoptOldKey = changes.adoptOldKey;
    expect(typeof adoptOldKey).toBe("function");
    const opened = `${PAGE}?gclid=Cj0KCQ`;
    const mine = recordSnapshot({}, PAGE, snapshotOf(onpage, tech, 70), T0 + DAY).store;
    const both = { ...mine, ...recordSnapshot({}, opened, snapshotOf(onpage, tech, 50), T0).store };
    const bothCopy = structuredClone(both);
    // The page's own entry wins, and the old one goes: it would never be read again as the page's.
    expect(adoptOldKey(both, PAGE, opened)).toEqual(mine);
    expect(both).toEqual(bothCopy);
    expect(adoptOldKey(mine, PAGE, opened)).toBe(mine);
    expect(adoptOldKey(mine, PAGE, PAGE)).toBe(mine);
    expect(adoptOldKey(undefined, PAGE, opened)).toBeUndefined();
    // The store read from storage isn't changed in place.
    const old = recordSnapshot({}, opened, snapshotOf(onpage, tech, 50), T0).store;
    const copy = structuredClone(old);
    const moved = adoptOldKey(old, PAGE, opened);
    expect(old).toEqual(copy);
    expect(moved).toEqual({ [snapText(PAGE)]: old[snapText(opened)] });
    // Keys are cut as the store keeps them (snapText): a long address with its parameters too.
    const long = `${PAGE}${"x".repeat(300)}/`;
    const longOpened = `${long}?utm_source=a`;
    const kept = recordSnapshot({}, longOpened, snapshotOf(onpage, tech, 50), T0).store;
    expect(Object.keys(adoptOldKey(kept, long, longOpened))).toEqual([snapText(long)]);
  });

  it("a 1.0.3 entry of this address, cut short, beside the page's own: dropped, so Title in Google doesn't count it as another page", () => {
    // Step 27a's review: an ad address over 200 characters is kept cut (snapText) inside a parameter's name
    // ("&fbcli…"), which no tracking rule can strip. Left in the store, it read as another page with this title.
    const long = `https://www.example.com/${"a".repeat(120)}/`;
    const opened = `${long}?gclid=${"x".repeat(15)}&fbclid=${"y".repeat(80)}`;
    expect(snapText(pageId(opened))).toMatch(/&fbcli… \(\d+ characters, [0-9a-z]+\)$/);
    const page = { ...onpage, url: long, title: "Same title", canonical: "" };
    let store = recordSnapshot({}, long, snapshotOf(page, tech, 70), T0).store;
    store = recordSnapshot(store, pageId(opened), snapshotOf({ ...page, url: opened }, tech, 70), T0 + DAY).store;
    const key = keyOf(opened);
    const moved = adopt(store, key, pageId(opened));
    expect(Object.keys(moved)).toEqual([snapText(long)]);
    // As popup.js showChanges asks: with the address as opened.
    expect(sameTitlePages(moved, { url: pageId(opened), title: "Same title", canonical: "", now: T0 + 2 * DAY })).toEqual({ audited: 0, same: [] });
  });

  it("1.0.3 entries of earlier ad clicks of this page, cut short inside \"gclid\", aren't other pages when it is opened from a third click", () => {
    // Step 27a's second review: these keys aren't the address just opened, so nothing moves them. The address as
    // opened starts with their cut address, which tells them apart as this page's own; its clean key doesn't.
    const long = `https://shop.example.be/${"p".repeat(40)}/`;
    const click = (campaign, n) => `${long}?utm_source=google&utm_medium=cpc&utm_campaign=${campaign}&gclid=Cj0KCQiA${String(n).repeat(80)}`;
    const cutAddress = (url) => snapText(url).replace(/… \(\d+ characters, [0-9a-z]+\)$/, "");
    let campaign = "";
    for (let n = 1; n < 160 && !campaign; n++) {
      const c = `fietsen-${"v".repeat(n)}`;
      if (/&gc(l(i)?)?$/.test(cutAddress(click(c, 1))) && cutAddress(click(c, 1)) === cutAddress(click(c, 2))) campaign = c;
    }
    expect(campaign).not.toBe("");
    const page = { ...onpage, url: long, title: "Same title", canonical: "" };
    let store = recordSnapshot({}, pageId(click(campaign, 1)), snapshotOf({ ...page, url: click(campaign, 1) }, tech, 70), T0).store;
    store = recordSnapshot(store, pageId(click(campaign, 2)), snapshotOf({ ...page, url: click(campaign, 2) }, tech, 70), T0 + 7 * DAY).store;
    const opened = click(campaign, 3);
    const moved = adopt(store, keyOf(opened), pageId(opened));
    expect(sameTitlePages(moved, { url: pageId(opened), title: "Same title", canonical: "", now: T0 + 14 * DAY })).toEqual({ audited: 0, same: [] });
  });

  it("a page whose content depends on another parameter (?page=2) keeps an entry of its own, as before", () => {
    const first = auditAt({}, PAGE, T0, { ids: ["lang"] });
    const second = auditAt(first.store, `${PAGE}?page=2&utm_source=x`, T0 + DAY, { ids: [] });
    expect(Object.keys(second.store).sort()).toEqual([snapText(PAGE), snapText(`${PAGE}?page=2`)]);
    expect(second.snap.lastAt).toBeNull();
    expect(second.tracker).toBeNull();
  });
});
