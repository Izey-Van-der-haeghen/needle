// Step 17 of 1.1.0, X3: the fix tracker's record lives in the snapshot store's entry for its URL, as `fx`. The
// snapshot is written as soon as the server answers (recordSnapshot), as before 1.1.0, so a popup closed early
// still records it; the findings follow once the page after JavaScript and the AI checks are in
// (recordFindings), and only when something moved: an unchanged audit writes nothing more. The rule for when
// the baseline moves is the snapshot's (fix-workflow review, blocker 1): `prev` shifts only when something
// changed, never because time passed, so a cached replay or a reopen shows the same comparison. And there is one
// baseline: the snapshot and the findings shift together, so "Changed since your audit" and the tracker name the
// same time (review 6). recordSnapshot rebuilds entries, so it must carry `fx` over (review: "a snapshot write
// keeps fx").
import { describe, it, expect, vi, afterEach } from "vitest";
import { snapshotOf, recordSnapshot, recordFindings, hasFindingsRecord, runOf, compareRun, FX_VERSION, FX_SOURCES, snapText } from "../lib/changes.js";
import { FINDING_INFO, FINDING_IDS } from "../lib/findings.js";
import { storedBytes } from "../lib/cache.js";

const URL1 = "https://e.com/page";
const T0 = new Date(2027, 1, 1, 12).getTime();
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const ALL = ["page", "rendered", "ai"];
const tech = { status: 200, finalUrl: URL1, redirected: false, headers: {}, raw: { wordCount: 500 } };
const page = (over = {}) => ({ title: "Title", description: "D", headings: [{ level: 1, text: "H" }], canonical: URL1, robots: "", lang: "en", schema: [], hreflang: [], mainContentWordCount: 500, images: [], ...over });
const snap = (over, score = 80) => snapshotOf(page(over), tech, score);
const f = (id, n = 1) => ({ id, severity: "low", area: "On-page", title: id, why: "", fix: "", ...(n > 1 ? { examples: Array.from({ length: n }, () => "x") } : {}) });
const run = (list, at, over = {}) => runOf(list, { at, ran: ALL, cfg: "100|0x0|ratio", nv: "1.1.0", tech, ...over });
const ids = (items) => (items || []).map((x) => x.id);

/** One audit as popup.js records it: the snapshot when the server answers, then the findings after the checks.
 *  changes and since are what the card shows; tracker what the line shows; writes how many store writes it made. */
function audit(store, url, s, r, now) {
  const a = recordSnapshot(store, url, s, now);
  const b = recordFindings(a.store, url, r, now, { lastAt: a.lastAt });
  return { store: b.store, changes: a.changes, since: a.since, tracker: b.tracker, writes: b.changed ? 2 : 1 };
}

afterEach(() => vi.useRealTimers());

describe("recordSnapshot keeps the tracker's record, and says when the URL was last audited", () => {
  const fx = { v: FX_VERSION, cur: run([f("h1-missing")], T0), prev: null };
  it("when the fields change and when they don't", () => {
    const store = { [URL1]: { snap: snap(), ts: T0, prev: null, prevTs: null, fx } };
    const same = recordSnapshot(store, URL1, snap(), T0 + MIN);
    expect(same.store[URL1].fx).toEqual(fx);
    const changed = recordSnapshot(store, URL1, snap({ title: "Another title" }), T0 + MIN).store;
    expect(changed[URL1].snap.title).toBe("Another title");
    expect(changed[URL1].fx).toEqual(fx);
  });

  it("lastAt: the later of the entry's time and when it was last seen; null for a URL never audited", () => {
    const store = { [URL1]: { snap: snap(), ts: T0, prev: null, prevTs: null, seen: T0 + 5 * MIN } };
    expect(recordSnapshot(store, URL1, snap(), T0 + 9 * MIN).lastAt).toBe(T0 + 5 * MIN);
    expect(recordSnapshot(store, URL1, snap({ title: "Other" }), T0 + 9 * MIN).lastAt).toBe(T0 + 5 * MIN);
    expect(recordSnapshot({ [URL1]: { snap: snap(), ts: T0 } }, URL1, snap(), T0 + MIN).lastAt).toBe(T0);
    expect(recordSnapshot({}, URL1, snap(), T0).lastAt).toBeNull();
    expect(recordSnapshot({ [URL1]: { snap: snap(), ts: "junk", seen: NaN } }, URL1, snap(), T0).lastAt).toBeNull();
  });
});

describe("recordFindings: the findings, in the entry recordSnapshot wrote", () => {
  it("the first audit records its findings and shows nothing", () => {
    const r = audit({}, URL1, snap(), run([f("h1-missing")], T0), T0);
    expect(r.tracker).toBeNull();
    // The flat shape (PLAN 2.5): the format's version, this audit and the one before, nothing else.
    // ran: the checks that ran, and that the server sent the page itself (step 27a).
    expect(r.store[URL1].fx).toEqual({ v: FX_VERSION, cur: { at: T0, nv: "1.1.0", cfg: expect.any(String), ran: [...ALL, "server"], ids: { "h1-missing": 1 } }, prev: null });
    expect(r.store[URL1].snap).toEqual(snap());
  });

  it("writes nothing without an entry of this version: the history was cleared while the checks ran", () => {
    const r = recordFindings({}, URL1, run([f("h1-missing")], T0), T0);
    expect(r).toEqual({ store: {}, tracker: null, changed: false });
    const old = { [URL1]: { snap: { v: 2 }, ts: T0 } };
    expect(recordFindings(old, URL1, run([], T0), T0).changed).toBe(false);
  });

  it("the same findings again, later (a cached replay, a reopen): nothing more is written, and the comparison stays", () => {
    let r = audit({}, URL1, snap({ headings: [] }), run([f("h1-missing"), f("img-alt", 5)], T0), T0);
    r = audit(r.store, URL1, snap(), run([f("img-alt", 2)], T0 + DAY), T0 + DAY);
    const shown = r.tracker;
    expect(ids(shown.fixed)).toEqual(["h1-missing"]);
    expect(shown.since).toBe(T0);
    for (const later of [T0 + DAY + MIN, T0 + DAY + 4 * MIN, T0 + 3 * DAY]) {
      const before = r.store;
      r = audit(r.store, URL1, snap(), run([f("img-alt", 2)], later), later);
      expect(r.writes).toBe(1);
      const { unchangedSince, ...same } = r.tracker;
      expect(same).toEqual(shown);
      // When nothing moved: since the audit just before this one.
      expect(unchangedSince).toBe(Math.max(before[URL1].ts, before[URL1].seen ?? 0));
      expect(r.store[URL1].fx.prev.at).toBe(T0);
    }
  });

  it("prev shifts when the IDs or their counts differ", () => {
    let r = audit({}, URL1, snap(), run([f("img-alt", 5)], T0), T0);
    r = audit(r.store, URL1, snap(), run([f("img-alt", 4)], T0 + MIN), T0 + MIN);
    expect(r.writes).toBe(2);
    expect(r.store[URL1].fx.prev.ids).toEqual({ "img-alt": 5 });
    expect(r.tracker.open).toEqual([expect.objectContaining({ id: "img-alt", before: 5, after: 4 })]);
    expect(r.tracker.unchangedSince).toBeUndefined();
    r = audit(r.store, URL1, snap(), run([f("img-alt", 4), f("lang")], T0 + 2 * MIN), T0 + 2 * MIN);
    expect(r.store[URL1].fx.prev.ids).toEqual({ "img-alt": 4 });
    expect(ids(r.tracker.added)).toEqual(["lang"]);
  });

  it("one baseline: a change of the snapshot moves the tracker's baseline too, and both name the same time", () => {
    let r = audit({}, URL1, snap(), run([f("img-alt", 2)], T0), T0);
    r = audit(r.store, URL1, snap({ title: "New title" }), run([f("img-alt", 2)], T0 + DAY), T0 + DAY);
    expect(r.changes.map((c) => c.field)).toEqual(["title"]);
    expect(r.tracker.since).toBe(r.since);
    expect(r.since).toBe(T0);
    expect(r.tracker.fixed).toEqual([]);
    // A reopen: the card shows the stored change, the tracker the stored comparison, at the same time.
    r = audit(r.store, URL1, snap({ title: "New title" }), run([f("img-alt", 2)], T0 + DAY + MIN), T0 + DAY + MIN);
    expect([r.changes.map((c) => c.field), r.since]).toEqual([["title"], T0]);
    expect(r.tracker.since).toBe(T0);
  });

  it("only the findings moved: the baseline moves with them, and from the next view on the card and the tracker agree", () => {
    let r = audit({}, URL1, snap(), run([f("img-alt", 2)], T0), T0);
    r = audit(r.store, URL1, snap({ title: "New title" }), run([f("img-alt", 2)], T0 + DAY), T0 + DAY);
    // The findings move, the fields don't. This view drew the card before the checks were in, with the stored
    // change; the tracker names the audit the findings moved from.
    r = audit(r.store, URL1, snap({ title: "New title" }), run([], T0 + 2 * DAY), T0 + 2 * DAY);
    expect(ids(r.tracker.fixed)).toEqual(["img-alt"]);
    expect(r.tracker.since).toBe(T0 + DAY);
    expect(r.store[URL1].prevTs).toBe(T0 + DAY);
    // The next view: no card (nothing changed since that time), and the same comparison.
    r = audit(r.store, URL1, snap({ title: "New title" }), run([], T0 + 2 * DAY + MIN), T0 + 2 * DAY + MIN);
    expect(r.changes).toEqual([]);
    expect(r.tracker.since).toBe(T0 + DAY);
    expect(ids(r.tracker.fixed)).toEqual(["img-alt"]);
  });

  it("only the findings moved: the snapshot keeps its values, so small steps still add up (words 200, 215, 230)", () => {
    const words = (n) => snap({ mainContentWordCount: n });
    let r = audit({}, URL1, words(200), run([f("lang")], T0), T0);
    r = audit(r.store, URL1, words(215), run([], T0 + DAY), T0 + DAY);
    expect(ids(r.tracker.fixed)).toEqual(["lang"]);
    expect(r.changes).toEqual([]);
    r = audit(r.store, URL1, words(230), run([], T0 + 2 * DAY), T0 + 2 * DAY);
    expect(r.changes.map((c) => [c.label, c.before, c.after])).toEqual([["Words in the main content", 200, 230]]);
    // And the tracker moved with the card: both since the audit before.
    expect(r.tracker.since).toBe(r.since);
  });

  it("a snapshot that moved without a findings record (a popup closed early, an error page): the next audit moves the findings to the same time", () => {
    let r = audit({}, URL1, snap(), run([f("lang")], T0), T0);
    // The title changed; the popup closed before the checks were in: only the snapshot was written.
    r = { store: recordSnapshot(r.store, URL1, snap({ title: "New title" }), T0 + DAY).store };
    r = audit(r.store, URL1, snap({ title: "New title" }), run([f("lang")], T0 + 2 * DAY), T0 + 2 * DAY);
    expect([r.changes.map((c) => c.field), r.since]).toEqual([["title"], T0]);
    expect(r.tracker.since).toBe(T0);
    expect(r.store[URL1].fx.prev.at).toBe(T0);
  });

  it("after a snapshot that moved without a findings record, later unchanged audits keep the same baseline (final check ST-1)", () => {
    // Day 0 has a missing H1; day 1 fixes it and the title, but that audit is cut before the findings are in.
    let r = audit({}, URL1, snap(), run([f("lang"), f("h1-missing")], T0), T0);
    r = { store: recordSnapshot(r.store, URL1, snap({ title: "New title" }), T0 + DAY).store };
    const seen = [];
    for (const at of [T0 + DAY + 5 * MIN, T0 + DAY + 9 * MIN, T0 + DAY + 20 * MIN]) {
      r = audit(r.store, URL1, snap({ title: "New title" }), run([f("lang")], at), at);
      seen.push({ line: r.tracker.since, card: r.since, fixed: ids(r.tracker.fixed), aligned: r.store[URL1].ts === r.store[URL1].fx.cur.at });
    }
    // The line and the card on the same screen name the same audit, and the fixed H1 stays fixed.
    const same = { line: T0, card: T0, fixed: ["h1-missing"], aligned: true };
    expect(seen).toEqual([same, same, same]);
    // Only the first of them records; the unchanged ones after it write nothing more.
    expect(r.writes).toBe(1);
  });

  it("an entry from 1.0.x (a snapshot, no findings): the first record takes the snapshot's time, so the next change names one time", () => {
    const old = { [URL1]: { snap: snap(), ts: T0 - 10 * DAY, prev: null, prevTs: null } };
    let r = audit(old, URL1, snap(), run([f("lang")], T0), T0);
    expect(r.tracker).toBeNull();
    expect(r.store[URL1].ts).toBe(T0);
    r = audit(r.store, URL1, snap({ title: "New title" }), run([f("lang")], T0 + DAY), T0 + DAY);
    expect(r.since).toBe(T0);
    expect(r.since).toBe(r.tracker.since);
  });

  it("nothing changed and nothing to compare with yet: the same findings as the record, at its time", () => {
    let r = audit({}, URL1, snap(), run([f("lang")], T0), T0);
    r = audit(r.store, URL1, snap(), run([f("lang")], T0 + 5 * MIN), T0 + 5 * MIN);
    expect(r.tracker).toMatchObject({ since: T0, fixed: [], added: [], open: [expect.objectContaining({ id: "lang" })], unchangedSince: T0 });
    r = audit(r.store, URL1, snap(), run([f("lang")], T0 + 9 * MIN), T0 + 9 * MIN);
    expect(r.tracker).toMatchObject({ since: T0, unchangedSince: T0 + 5 * MIN });
    expect(r.store[URL1].fx.prev).toBeNull();
  });

  it("an audit that can't be compared keeps the record, and says why only when there is one to compare with", () => {
    const r1 = audit({}, URL1, snap(), run([f("lang")], T0), T0);
    const skip = runOf([f("h1-missing")], { at: T0 + MIN, ran: ALL, cfg: "", nv: "1.1.0", tech: { ...tech, status: 503 } });
    const r2 = audit(r1.store, URL1, snap(), skip, T0 + MIN);
    expect(r2.tracker).toEqual({ skip: { why: "status", status: 503 } });
    expect(r2.writes).toBe(1);
    expect(r2.store[URL1].fx).toEqual(r1.store[URL1].fx);
    expect(audit({}, URL1, snap(), skip, T0).tracker).toBeNull();
    expect(audit({}, URL1, snap(), skip, T0).store[URL1].fx).toBeUndefined();
  });

  it("an entry from another snapshot version starts over, without its fx", () => {
    const old = { [URL1]: { snap: { v: 2, title: "Title" }, ts: T0, prev: null, prevTs: null, fx: { v: FX_VERSION, cur: run([f("h1-missing")], T0), prev: null } } };
    const r = audit(old, URL1, snap(), run([], T0 + MIN), T0 + MIN);
    expect(r.tracker).toBeNull();
    expect(r.store[URL1].fx.prev).toBeNull();
    expect(hasFindingsRecord(old, URL1)).toBe(false);
    expect(hasFindingsRecord(r.store, URL1)).toBe(true);
    expect(hasFindingsRecord({ [URL1]: { snap: snap(), ts: T0, fx: { v: 99, cur: {} } } }, URL1)).toBe(false);
  });

  it("an fx of another format version is read as none", () => {
    const store = { [URL1]: { snap: snap(), ts: T0, prev: null, prevTs: null, fx: { v: FX_VERSION + 1, cur: run([f("h1-missing")], T0), prev: null } } };
    const r = audit(store, URL1, snap(), run([], T0 + MIN), T0 + MIN);
    expect(r.tracker).toBeNull();
    expect(r.store[URL1].fx).toEqual({ v: FX_VERSION, cur: run([], T0 + MIN), prev: null });
  });

  it("the 200-URL limit drops fx with its entry", () => {
    let store = {};
    for (let i = 0; i < 201; i++) store = audit(store, `https://e.com/${i}`, snap(), run([f("lang")], T0 + i), T0 + i).store;
    expect(Object.keys(store)).toHaveLength(200);
    expect(store["https://e.com/0"]).toBeUndefined();
    expect(Object.values(store).every((e) => e.fx?.cur)).toBe(true);
  });
});

describe("the size of the store with the tracker's records", () => {
  it("the worst case (200 URLs, worst-case text, every compared ID at 99999 in cur and prev) stays under 5.1 MB as Chrome counts it", () => {
    // tests/aikido-data-snapshots.test.js builds the store without fx (under 4.2 MB). Here each entry also
    // has fx with every ID the tracker compares, at the highest count, twice, real times (13 digits) and
    // `seen`. Measured on 12 December 2026 with 71 compared IDs (the six of Accessibility basics, step 20,
    // included) and the six inputs of `ran` (step 27a adds "verdicts-google", "verdicts-bing", "verdicts-ai" and
    // "server": 114 bytes per URL): 4,853,610 bytes (4,177,610 without fx), and 3,375 bytes of fx per URL. The
    // bound leaves room for about 26 more compared IDs (about 46 bytes per ID and URL, both records).
    const lt = "<".repeat(200);
    const big = { title: lt, description: lt, canonical: lt, robots: lt, lang: lt, headings: [{ level: 1, text: lt }], schema: [{ type: lt }] };
    const robotsTxt = { ok: true, status: 200, text: "", pathAllowed: { allowed: true, rule: null } };
    const bigTech = { status: 200, headers: { "x-robots-tag": lt }, raw: {}, redirected: false, robotsTxt, sitemap: { ok: true } };
    const compared = FINDING_IDS.filter((id) => FX_SOURCES.includes(FINDING_INFO[id].src));
    const every = compared.map((id) => ({ id, severity: "low", title: id, examples: { length: 99999 } }));
    const cfg = "9".repeat(1e5);
    const T = new Date(2027, 1, 1, 12).getTime();
    let store = {};
    for (let i = 0; i < 200; i++) {
      const url = "<".repeat(197) + String(i).padStart(3, "0");
      const at = (k) => T + i * 1000 + k * DAY;
      const opts = (k) => ({ at: at(k), ran: ALL, cfg, nv: "99999.99999.99999.99999", tech: bigTech });
      store = audit(store, url, snapshotOf(big, bigTech, 0), runOf(every.slice(1), opts(0)), at(0)).store;
      store = audit(store, url, snapshotOf(big, bigTech, 50), runOf(every, opts(1)), at(1)).store;
      store = recordSnapshot(store, url, snapshotOf(big, bigTech, 50), at(2)).store;
    }
    expect(Object.values(store).every((e) => e.prev && e.seen && e.fx.prev && Object.keys(e.fx.cur.ids).length === compared.length)).toBe(true);
    expect(Object.values(store)[0].fx.cur.ran).toEqual([...ALL, "robots", "verdicts-google", "verdicts-bing", "verdicts-ai", "sitemap", "server"]);
    const bytes = storedBytes("snapshots", store);
    expect(bytes).toBeLessThan(5.1e6);
    // Per URL, the tracker adds about 40 bytes for each compared ID (both records) and its keys.
    const perUrl = storedBytes("x", Object.values(store)[0].fx);
    expect(perUrl).toBeLessThan(50 * compared.length + 200);
  });

  it("stores a version string from the manifest cut short, so it can't grow the store", () => {
    const r = runOf([], { at: T0, ran: ALL, cfg: "", nv: "1".repeat(1e5), tech });
    expect(r.nv.length).toBeLessThanOrEqual(23);
  });
});

describe("snapText still keys the entry", () => {
  it("a long URL is cut the way the snapshot store keys it", () => {
    const long = `https://e.com/?${"a".repeat(500)}`;
    const r = audit({}, long, snap(), run([f("lang")], T0), T0);
    expect(Object.keys(r.store)).toEqual([snapText(long)]);
    expect(hasFindingsRecord(r.store, long)).toBe(true);
    expect(compareRun(r.store[snapText(long)].fx)).toBeNull();
  });
});
