// Step 17 of 1.1.0, X3: the fix tracker's logic (lib/changes.js). One audit's findings are recorded as
// finding IDs and counts (runOf), never titles or page text, and only from the checks that run in every
// audit: the page read, the page after JavaScript and the AI checks (PLAN 1, X3 row). compareRun says what
// got fixed, what is new and what is still open between two records, in FINDING_INFO's order, and never
// trusts what storage holds. The fix-workflow review's corrections apply: the flat shape (4), cfg hashed (4),
// fixed items in FINDING_INFO order (10), renames read through FINDING_ID_RENAMES. A finding that comes from
// robots.txt or the sitemap is compared only when both audits read that file: robots.txt answering 503 once
// isn't "robots.txt blocks Google from this page" fixed.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runOf, compareRun, trackerSummary, trackerSentence, trackerLead, notComparedLine, FX_VERSION, FX_SOURCES, FX_INPUTS, FX_NEEDS } from "../lib/changes.js";
import { collectFindings, FINDING_INFO, FINDING_IDS, FINDING_ID_RENAMES } from "../lib/findings.js";
import { buildIssuesMarkdown } from "../lib/handoff.js";
import { analyzeTechnical } from "../lib/technical.js";
import { analyzeAIAccess, keepsOutOfAnswers } from "../lib/geo.js";

const T0 = new Date(2027, 1, 1, 12).getTime();
const DAY = 24 * 3600 * 1000;
const ALL = ["page", "rendered", "ai"];
// The checks that ran and the files that were read (robots.txt, the sitemap).
const READ = [...ALL, ...FX_INPUTS];
const tech = (over = {}) => ({ status: 200, finalUrl: "https://e.com/page", redirected: false, headers: {}, raw: { wordCount: 500 }, ...over });
/** A stored record, as runOf makes it. */
const rec = (ids, over = {}) => ({ at: T0, nv: "1.1.0", cfg: "k1", ran: READ, ids, ...over });
const fxOf = (prev, cur) => ({ v: FX_VERSION, prev, cur });
const f = (id, n = 0, over = {}) => ({ id, severity: "low", area: "On-page", title: `${n || 1} ${id}`, why: "", fix: "", ...(n ? { examples: Array.from({ length: n }, (_, i) => `e${i}`) } : {}), ...over });
const ids = (items) => items.map((x) => x.id);

afterEach(() => vi.useRealTimers());

describe("runOf: what one audit records", () => {
  it("keeps finding IDs and counts only, from the list and the findings left out while noindex", () => {
    const list = [f("img-alt", 5), f("h1-missing"), f("heading-skips", 0, { targets: [{ kind: "heading", index: 1 }, { kind: "heading", index: 2 }] })];
    list.leftOut = [f("desc-missing")];
    const run = runOf(list, { at: T0, ran: ALL, cfg: "100|0x0|ratio", nv: "1.1.0", tech: tech() });
    // The server sent the page itself (step 27a): its HTML counts.
    expect(run).toEqual({ at: T0, nv: "1.1.0", cfg: expect.any(String), ran: [...ALL, "server"], ids: { "img-alt": 5, "h1-missing": 1, "heading-skips": 2, "desc-missing": 1 } });
    // No titles, examples or page text: only the five keys of the flat shape (PLAN 2.5).
    expect(Object.keys(run).sort()).toEqual(["at", "cfg", "ids", "nv", "ran"]);
    expect(JSON.stringify(run)).not.toMatch(/e0|On-page/);
  });

  it("compares only the checks that run in every audit: the page, the page after JavaScript and the AI checks", () => {
    expect(FX_SOURCES).toEqual(["page", "rendered", "ai"]);
    // One finding from every source there is: the link check, image sizes, hreflang alternates, the home
    // page check and the release check run only on a click, so their findings are never recorded.
    const one = Object.entries(FINDING_INFO).reduce((acc, [id, e]) => (acc[e.src] ||= id, acc), {});
    const run = runOf(Object.values(one).map((id) => f(id)), { at: T0, ran: ALL, cfg: "", nv: "1.1.0", tech: tech() });
    expect(Object.keys(run.ids).map((id) => FINDING_INFO[id].src).sort()).toEqual(["ai", "page", "rendered"]);
  });

  it("names the files it read besides the page: robots.txt (an answer, or a 4xx that means no rules) and the sitemap", () => {
    const ran = (t) => runOf([], { at: T0, ran: ALL, cfg: "", nv: "1.1.0", tech: tech(t) }).ran;
    const read = { robotsTxt: { ok: true, status: 200, pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
    // Each crawler's verdict came in time (Googlebot, Bingbot, the AI bots), and the server sent the page itself (step 27a).
    const verdicts = ["verdicts-google", "verdicts-bing", "verdicts-ai"];
    expect(ran(read)).toEqual([...ALL, "robots", ...verdicts, "sitemap", "server"]);
    expect(ran({ ...read, robotsTxt: { ok: false, status: 404, pathAllowed: { allowed: true, rule: null } } })).toEqual([...ALL, "robots", ...verdicts, "sitemap", "server"]);
    expect(ran({ ...read, sitemap: { ok: false, unchecked: true } })).toEqual([...ALL, "robots", ...verdicts, "server"]);
    // 503, 429 or no answer: pathAllowed is null, and the sitemap was looked for without robots.txt's line.
    expect(ran({ ...read, robotsTxt: { ok: false, status: 503, pathAllowed: null } })).toEqual([...ALL, "server"]);
    expect(ran({})).toEqual([...ALL, "server"]);
  });

  it("leaves out the findings of a check that didn't run this time", () => {
    const run = runOf([f("js-content"), f("ai-blocked"), f("h1-missing")], { at: T0, ran: ["page"], cfg: "", nv: "1.1.0", tech: tech() });
    expect(run.ids).toEqual({ "h1-missing": 1 });
    expect(run.ran).toEqual(["page", "server"]);
  });

  it("drops an ID Needle doesn't know and keeps a count between 1 and 99999", () => {
    const run = runOf([f("no-such-id"), f("img-alt", 0, { examples: { length: 1e9 } })], { at: T0, ran: ALL, cfg: "", nv: "1.1.0", tech: tech() });
    expect(run.ids).toEqual({ "img-alt": 99999 });
  });

  it("hashes the image rules: a megabyte of digits makes a short key, and other rules another key", () => {
    const at = (cfg) => runOf([], { at: T0, ran: ALL, cfg, nv: "1.1.0", tech: tech() }).cfg;
    expect(at("9".repeat(1e6)).length).toBeLessThanOrEqual(16);
    expect(at("100|1200x630|exact")).toBe(at("100|1200x630|exact"));
    expect(at("100|1200x630|exact")).not.toBe(at("100|1200x630|ratio"));
  });

  it("records nothing for an audit that can't be compared, and says why", () => {
    const run = (t) => runOf([f("h1-missing")], { at: T0, ran: ALL, cfg: "", nv: "1.1.0", tech: t });
    expect(run(tech({ status: 503 }))).toEqual({ skip: { why: "status", status: 503 } });
    expect(run(tech({ redirected: true, finalUrl: "https://e.com/other" }))).toEqual({ skip: { why: "redirected" } });
    expect(run(tech({ status: 403, raw: { wordCount: 3, challenge: true } }))).toEqual({ skip: { why: "challenge" } });
    expect(run(null)).toEqual({ skip: { why: "unchecked" } });
  });
});

describe("compareRun: fixed, new and still open, by finding ID", () => {
  it("the first audit of a URL has nothing to compare with", () => {
    expect(compareRun(fxOf(null, rec({ "h1-missing": 1 })))).toBeNull();
    expect(compareRun(undefined)).toBeNull();
  });

  it("names what is fixed, new and still open, with the counts before and after; titles with counts don't matter", () => {
    const t = compareRun(fxOf(rec({ "h1-missing": 1, "img-alt": 5, "desc-missing": 1 }, { at: T0 - 2 * DAY }), rec({ "img-alt": 2, "desc-missing": 1, "h1-multiple": 2 })));
    expect(t.since).toBe(T0 - 2 * DAY);
    expect(t.fixed).toEqual([{ id: "h1-missing", name: "No H1 heading", before: 1, site: false }]);
    expect(t.added).toEqual([{ id: "h1-multiple", name: "Several H1 headings", after: 2, site: false }]);
    expect(t.open).toEqual([
      { id: "desc-missing", name: "No meta description", before: 1, after: 1, site: false },
      { id: "img-alt", name: "Images without an alt attribute", before: 5, after: 2, site: false }
    ]);
    expect(t.notCompared).toEqual([]);
    expect(t.updatedFrom).toBeNull();
  });

  it("orders every list by FINDING_INFO, whatever order the record keeps", () => {
    const prev = rec(Object.fromEntries([...FINDING_IDS].filter((id) => FX_SOURCES.includes(FINDING_INFO[id].src)).reverse().map((id) => [id, 1])));
    const t = compareRun(fxOf(prev, rec({})));
    expect(ids(t.fixed)).toEqual(FINDING_IDS.filter((id) => FX_SOURCES.includes(FINDING_INFO[id].src)));
  });

  it("marks site-wide findings, so the view groups them", () => {
    const t = compareRun(fxOf(rec({ "ai-blocked": 1, "h1-missing": 1 }), rec({})));
    expect(t.fixed.map((x) => [x.id, x.site])).toEqual([["ai-blocked", true], ["h1-missing", false]]);
  });

  it("names a Needle update between the two audits", () => {
    const t = compareRun(fxOf(rec({ "h1-missing": 1 }, { nv: "1.1.0" }), rec({}, { nv: "1.1.1" })));
    expect([t.updatedFrom, t.updatedTo]).toEqual(["1.1.0", "1.1.1"]);
  });

  it("changed image rules: the findings that depend on them are not compared, and say why", () => {
    const t = compareRun(fxOf(rec({ "img-rule": 3, "h1-missing": 1 }, { cfg: "a" }), rec({}, { cfg: "b" })));
    expect(ids(t.fixed)).toEqual(["h1-missing"]);
    expect(t.notCompared).toEqual([{ id: "img-rule", name: "Images that don't match your size rule", why: "cfg" }]);
  });

  it("a check that ran in only one of the two audits: its findings are neither fixed nor new", () => {
    const t = compareRun(fxOf(rec({ "js-content": 1, "h1-missing": 1 }), rec({ "ai-blocked": 1 }, { ran: ["page"] })));
    expect(ids(t.fixed)).toEqual(["h1-missing"]);
    expect(t.added).toEqual([]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual([["js-content", "rendered"]]);
    const back = compareRun(fxOf(rec({}, { ran: ["page", "rendered"] }), rec({ "ai-blocked": 1 })));
    expect(back.added).toEqual([]);
    expect(back.notCompared.map((x) => [x.id, x.why])).toEqual([["ai-blocked", "ai"]]);
  });

  it("noindex: search-only findings left out of the list still count as open, not fixed", () => {
    const page = { url: "https://e.com/p", title: "T", description: "", canonical: "https://e.com/p", robots: "", lang: "en", viewport: "width=device-width",
      headings: [{ level: 1, text: "H" }], images: [], schema: [], hreflang: [], links: { details: [] }, mainContentWordCount: 600, og: { image: "https://e.com/og.jpg" } };
    const now = new Date(2027, 1, 1, 12);
    const run = (onpage) => runOf(collectFindings({ onpage, tech: tech(), now }), { at: T0, ran: ALL, cfg: "", nv: "1.1.0", tech: tech() });
    const before = run(page);
    const after = run({ ...page, robots: "noindex" });
    expect(Object.keys(before.ids)).toContain("desc-missing");
    const t = compareRun(fxOf(before, after));
    expect(ids(t.fixed)).toEqual([]);
    expect(ids(t.added)).toEqual(["noindex-meta"]);
    expect(ids(t.open)).toContain("desc-missing");
  });

  it("junk in storage (unknown IDs, strings, NaN, negative counts, __proto__ keys, a string at) is ignored and never throws", () => {
    const junk = JSON.parse('{"__proto__": 3, "constructor": 2, "h1-missing": "1", "img-alt": -4, "desc-missing": "NaN", "title-long": 1.5, "lang": 1e400, "no-such": 1, "link-broken": 3, "og-image": 2}');
    const t = compareRun(fxOf(rec(junk), rec({ "og-image": 2 })));
    expect(t.fixed).toEqual([]);
    expect(ids(t.open)).toEqual(["og-image"]);
    for (const bad of [null, 5, "x", [], { v: FX_VERSION }, { v: 2, prev: rec({ "h1-missing": 1 }), cur: rec({}) },
      fxOf(rec({ "h1-missing": 1 }, { at: "yesterday" }), rec({})), fxOf(rec({ "h1-missing": 1 }), rec({}, { at: NaN })),
      fxOf(rec("ids"), rec({})), fxOf(rec({ "h1-missing": 1 }, { ran: "page" }), rec({})), fxOf([], rec({}))]) {
      expect(() => compareRun(bad), JSON.stringify(bad)).not.toThrow();
    }
    expect(compareRun(fxOf(rec({ "h1-missing": 1 }, { at: "yesterday" }), rec({})))).toBeNull();
    // A record of another format version is never compared.
    expect(compareRun({ v: FX_VERSION + 1, prev: rec({ "h1-missing": 1 }), cur: rec({}) })).toBeNull();
    // A record whose ran isn't a list is junk: nothing to compare with.
    expect(compareRun(fxOf(rec({ "h1-missing": 1 }, { ran: "page" }), rec({})))).toBeNull();
    // A version Needle can't read isn't shown as an update.
    expect(compareRun(fxOf(rec({}, { nv: "<b>9</b>" }), rec({}, { nv: "1.1.0" }))).updatedFrom).toBeNull();
  });

  it("reads a renamed ID as its new ID, and every rename in FINDING_ID_RENAMES leads to a known ID", () => {
    for (const to of Object.values(FINDING_ID_RENAMES)) expect(Object.hasOwn(FINDING_INFO, to), to).toBe(true);
    const renames = { "h1-gone": "h1-missing" };
    const t = compareRun(fxOf(rec({ "h1-gone": 1 }), rec({ "h1-missing": 1 })), { renames });
    expect(t.fixed).toEqual([]);
    expect(ids(t.open)).toEqual(["h1-missing"]);
    // Without the rename the old ID is unknown: dropped, never shown as fixed.
    expect(compareRun(fxOf(rec({ "h1-gone": 1 }), rec({ "h1-missing": 1 }))).added.map((x) => x.id)).toEqual(["h1-missing"]);
  });
});

// The demo site (dev/preview/fixtures/riverside.json) through the real server check, with robots.txt as given.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const ROBOTS = new URL("/robots.txt", FX.url).href;
/** One audit of the demo page: the server check, the AI checks from what it read, the findings and the record. */
async function demoAudit(robots, at) {
  const answer = (reqs) => reqs.map((r) => {
    const url = new URL(r.url, FX.url).href;
    const p = url === ROBOTS && robots ? { status: 200, headers: { "content-type": "text/plain" }, text: robots, ...(typeof robots === "object" ? robots : {}) } : FX.pages[url];
    return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
      : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
  });
  const t = await analyzeTechnical(FX.url, async (reqs) => answer(reqs));
  const aiAccess = analyzeAIAccess(t.robotsTxt?.ok ? t.robotsTxt : null, new URL(FX.url).pathname);
  const findings = collectFindings({ onpage: FX.onpage, tech: t, geo: { aiAccess, eeat: [], citability: [] }, now: new Date(at) });
  return runOf(findings, { at, ran: ALL, cfg: "", nv: "1.1.0", tech: t });
}
const BLOCK_ALL = "User-agent: *\nDisallow: /\n";
const DOWN = { status: 503, text: "" };

describe("robots.txt and the sitemap: compared only when both audits read them", () => {
  it("robots.txt answers 503 this time: what it blocked is not compared, never fixed; that it answers with an error is new", async () => {
    const before = await demoAudit(BLOCK_ALL, T0);
    const after = await demoAudit(DOWN, T0 + DAY);
    // ai-blocked records how many AI answer bots it blocks, the number its title gives (step 26b, merged after step 17).
    const blockedBots = analyzeAIAccess({ ok: true, status: 200, text: BLOCK_ALL }, new URL(FX.url).pathname).bots.filter((b) => b.allowed === false && keepsOutOfAnswers(b)).length;
    expect(blockedBots).toBeGreaterThan(1);
    expect(before.ids).toMatchObject({ "robots-blocked": 1, "ai-blocked": blockedBots });
    expect(after.ran).not.toContain("robots");
    const t = compareRun(fxOf(before, after));
    expect(ids(t.fixed)).toEqual([]);
    expect(ids(t.added)).toEqual(["robots-unreachable"]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual(expect.arrayContaining([["robots-blocked", "robots"], ["ai-blocked", "robots"]]));
    // And back: robots.txt is read again; what it blocks is not new.
    const back = compareRun(fxOf(after, await demoAudit(BLOCK_ALL, T0 + 2 * DAY)));
    expect(ids(back.fixed)).toEqual(["robots-unreachable"]);
    expect(ids(back.added)).toEqual([]);
    // Read in both: a fix in robots.txt is a fix.
    const fixed = compareRun(fxOf(before, await demoAudit("User-agent: *\nAllow: /\n", T0 + 3 * DAY)));
    expect(ids(fixed.fixed)).toEqual(expect.arrayContaining(["robots-blocked", "ai-blocked"]));
  });

  it("every finding that comes and goes with robots.txt is one FX_NEEDS names, so no other can read as fixed", async () => {
    // The demo page with every robots.txt rule Needle reads a finding from, then with robots.txt unreadable.
    // The last: a Sitemap line on a local address, which only "The page points at a local address" names (step 26c).
    const rules = [BLOCK_ALL, "User-agent: Bingbot\nDisallow: /\n", "User-agent: Google-Extended\nDisallow: /\nUser-agent: OAI-SearchBot\nDisallow: /\n# BEGIN Cloudflare Managed content\n",
      "User-agent: *\nDisallow:\nSitemap: http://192.168.1.20/sitemap.xml\n"];
    const down = await demoAudit(DOWN, T0);
    for (const robots of rules) {
      const read = await demoAudit(robots, T0);
      const gone = Object.keys(read.ids).filter((id) => !Object.hasOwn(down.ids, id));
      for (const id of gone) expect(FX_NEEDS[id], `${id} disappears when robots.txt can't be read`).toContain("robots");
    }
    // Step 27a: what a finding needs is a list, of FX_INPUTS and the AI checks (robots-too-complex names AI bots).
    for (const [id, needs] of Object.entries(FX_NEEDS)) {
      expect(Object.hasOwn(FINDING_INFO, id), id).toBe(true);
      for (const n of needs) expect([...FX_INPUTS, "ai"], id).toContain(n);
    }
  });

  it("the sitemap couldn't be checked this time: No valid sitemap found is not compared", () => {
    const t = compareRun(fxOf(rec({ sitemap: 1 }), rec({}, { ran: [...ALL, "robots"] })));
    expect(t.fixed).toEqual([]);
    expect(t.notCompared).toEqual([{ id: "sitemap", name: "No valid sitemap found", why: "sitemap" }]);
  });
});

describe("the tracker's line and its announcement", () => {
  const at = (t) => { vi.useFakeTimers(); vi.setSystemTime(T0 + t); };

  it("leaves out the parts that are zero, and reads its status as words", () => {
    at(2 * DAY);
    const t = compareRun(fxOf(rec({ "h1-missing": 1, "img-alt": 5 }, { at: T0 }), rec({ "img-alt": 2, "h1-multiple": 2, "lang": 1 })));
    expect(trackerSummary(t)).toEqual({ lead: "Since your audit 2 d ago", parts: [["1 fixed", "good"], ["2 new", "warn"], ["1 still open", null]] });
    expect(trackerSentence(t)).toBe("Since your audit 2 d ago: 1 fixed, 2 new, 1 still open");
    const fixedOnly = compareRun(fxOf(rec({ "h1-missing": 1 }), rec({})));
    expect(trackerSentence(fixedOnly)).toBe("Since your audit 2 d ago: 1 fixed");
  });

  it("says Same findings when nothing moved, with what is still open; Nothing to fix when neither audit found anything", () => {
    at(5 * 60 * 1000);
    const t = compareRun(fxOf(rec({ "img-alt": 2, "lang": 1 }), rec({ "img-alt": 2, "lang": 1 })));
    expect(trackerSentence(t)).toBe("Same findings as your audit 5 min ago: 2 still open");
    // Nothing to fix only above an empty list; with a finding from a check that isn't compared, what was compared.
    expect(trackerSentence(compareRun(fxOf(rec({}), rec({}))), { listEmpty: true })).toBe("Nothing to fix, as in your audit 5 min ago");
    expect(trackerSentence(compareRun(fxOf(rec({}), rec({}))), { listEmpty: false })).toBe("No change in the compared checks since your audit 5 min ago");
  });

  it("only findings that weren't compared moved: No other change, never Same findings", () => {
    at(2 * DAY);
    // The AI checks didn't finish this time: robots.txt blocks AI answer bots isn't in the list now.
    const t = compareRun(fxOf(rec({ "ai-blocked": 1, "lang": 1 }), rec({ "lang": 1 }, { ran: ["page", "rendered", "robots"] })));
    expect(t.notCompared.map((x) => x.id)).toEqual(["ai-blocked"]);
    expect(trackerLead(t)).toBe("No other change since your audit");
    expect(trackerSentence(t)).toBe("No other change since your audit 2 d ago: 1 still open");
  });

  it("after a Refresh or a check-again that moved nothing: No change since the audit before, then the stored comparison", () => {
    at(2 * DAY);
    const t = { ...compareRun(fxOf(rec({ "h1-missing": 1, "lang": 1 }), rec({ "lang": 1 }))), unchangedSince: T0 + 2 * DAY - 5 * 60 * 1000 };
    expect(trackerSentence(t)).toBe("Since your audit 2 d ago: 1 fixed, 1 still open");
    expect(trackerSentence(t, { recheck: true })).toBe("No change since your audit 5 min ago. Since your audit 2 d ago: 1 fixed, 1 still open");
    // With only the record to compare with, "No change" says it all.
    const same = { ...compareRun(fxOf(rec({ "lang": 1 }), rec({ "lang": 1 }))), unchangedSince: T0 + 2 * DAY - 5 * 60 * 1000 };
    expect(trackerSentence(same, { recheck: true })).toBe("No change since your audit 5 min ago: 1 still open");
    // Something moved in this audit: no "No change", whatever the audit was.
    const moved = compareRun(fxOf(rec({ "h1-missing": 1 }), rec({})));
    expect(trackerSentence(moved, { recheck: true })).toBe("Since your audit 2 d ago: 1 fixed");
  });

  it("a count that moved is a change: the line keeps it open, not the same", () => {
    at(60 * 60 * 1000);
    expect(trackerSentence(compareRun(fxOf(rec({ "img-alt": 5 }), rec({ "img-alt": 2 }))))).toBe("Since your audit 1 h ago: 1 still open");
  });

  it("says once which checks aren't compared, naming every source Needle has that isn't one of the three", () => {
    expect(notComparedLine()).toBe("The link check, image sizes, hreflang alternates, the home page check, the release check and the missing-page check aren't compared.");
    const LABELLED = ["links", "sizes", "alternates", "home", "release", "missing-page"];
    for (const [id, e] of Object.entries(FINDING_INFO)) expect([...FX_SOURCES, ...LABELLED], `${id}: ${e.src}`).toContain(e.src);
  });
});

describe("the developer copy", () => {
  const page = { url: "https://e.com/p", title: "T", description: "D", headings: [{ level: 1, text: "H" }], canonical: "https://e.com/p", robots: "", images: [], links: { details: [] } };
  const list = [{ id: "h1-multiple", severity: "medium", area: "On-page", title: "2 H1 headings", why: "w", fix: "x" }, { id: "lang", severity: "low", area: "On-page", title: "No lang", why: "w", fix: "x" }];
  const lines = (md) => md.split("\n");
  const after = (md, start, n) => { const l = lines(md); const i = l.findIndex((x) => x.startsWith(start)); return l.slice(i + 1, i + 1 + n); };

  it("says since when after Indexability, and what got fixed last under its own heading, whole-site fixes last; a new finding says so", () => {
    const t = compareRun(fxOf(rec({ "h1-missing": 1, "ai-blocked": 1, "lang": 1 }, { at: new Date(2027, 0, 30, 9, 5).getTime() }), rec({ "h1-multiple": 2, "lang": 1 })));
    const md = buildIssuesMarkdown(page, null, { findings: list, now: new Date(T0), tracker: t });
    expect(after(md, "Indexability:", 2)).toEqual(["", "Since your audit of 2027-01-30 09:05: 2 fixed, 1 new, 1 still open."]);
    expect(lines(md).slice(-4)).toEqual(["", "## Fixed since then", "- No H1 heading", "- Whole site: robots.txt blocks AI answer bots"]);
    expect(md).toMatch(/^- \*\*2 H1 headings\*\* \(new · On-page/m);
    expect(md).toMatch(/^- \*\*No lang\*\* \(On-page/m);
  });

  it("nothing left to fix: No problems found stays apart from the Fixed list", () => {
    const t = compareRun(fxOf(rec({ "h1-missing": 1 }, { at: new Date(2027, 0, 30, 9, 5).getTime() }), rec({})));
    const md = buildIssuesMarkdown(page, null, { findings: [], now: new Date(T0), tracker: t });
    expect(after(md, "Indexability:", 4)).toEqual(["", "Since your audit of 2027-01-30 09:05: 1 fixed.", "", "No problems found."]);
    expect(lines(md).slice(-3)).toEqual(["", "## Fixed since then", "- No H1 heading"]);
  });

  it("nothing fixed: the line only; no record, or an audit that can't be compared: the copy is as before", () => {
    const same = compareRun(fxOf(rec({ "lang": 1 }, { at: new Date(2027, 0, 30, 9, 5).getTime() }), rec({ "lang": 1 })));
    const md = buildIssuesMarkdown(page, null, { findings: list.slice(1), now: new Date(T0), tracker: same });
    expect(after(md, "Indexability:", 3)).toEqual(["", "Same findings as your audit of 2027-01-30 09:05: 1 still open.", ""]);
    expect(md).not.toContain("Fixed since then");
    const plain = buildIssuesMarkdown(page, null, { findings: list, now: new Date(T0) });
    expect(buildIssuesMarkdown(page, null, { findings: list, now: new Date(T0), tracker: null })).toBe(plain);
    expect(buildIssuesMarkdown(page, null, { findings: list, now: new Date(T0), tracker: { skip: { why: "redirected" } } })).toBe(plain);
    expect(plain).not.toMatch(/Since your audit|\(new · /);
  });
});
