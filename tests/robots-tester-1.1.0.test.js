// Step 6 of 1.1.0 (X8): robots.txt "Try a change" (lib/robots-tester.js). The live file and the reader's edit
// are matched for Googlebot, Bingbot and every AI bot, by the same parser the real checks use (lib/robots.js),
// so a draft shows exactly what the Technical and AI tabs would say once it is published. ai-verdict.md
// tests 39 to 45, with the review's corrections: each file is read once for any number of paths (5), the
// tester's budget reaches every call through a deadline, with a turn for the popup between crawlers (5, 13),
// Googlebot and Bingbot are search crawlers (17), and at most 5 paths (scope). Clocks are mocked.
import { describe, it, expect, vi, afterEach } from "vitest";
import * as robots from "../lib/robots.js";
import { ROBOTS_MATCH_MS } from "../lib/robots.js";
import { AI_BOTS } from "../lib/ai-bots.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { readRobots, robotsPathVerdict } from "../lib/technical.js";
import { compareRobots, parseTestPaths, prefillPath, testerCrawlers, liveState, initialDraft, testerHeadline,
  TESTER_MAX_PATHS, TESTER_PATH_MAX, TESTER_BUDGET_MS } from "../lib/robots-tester.js";

const UNCHECKED = { allowed: null, rule: null, unchecked: true };
const PAGE = "https://www.example.be/nl-be/page/";
const noYield = async () => {};

let cases = 0;
/** A robots.txt no earlier call has read: lib/robots.js remembers the last file it parsed. */
const fresh = (text) => `# tester case ${++cases}\n${text}`;
/** One crawler's row for one path. */
const rowOf = (result, path, ua) => result.paths.find((p) => p.path === path).rows.find((r) => r.ua === ua);
const changedUas = (result) => result.paths.flatMap((p) => p.rows.filter((r) => r.changed).map((r) => `${p.path} ${r.ua}`));

afterEach(() => vi.restoreAllMocks());

describe("the crawlers the tester checks", () => {
  it("are Googlebot, Bingbot and every AI bot, in that order: 22, with Googlebot and Bingbot as search crawlers", () => {
    const list = testerCrawlers();
    expect(list).toHaveLength(2 + AI_BOTS.length);
    expect(list).toHaveLength(22);
    expect(list.map((c) => c.ua)).toEqual(["Googlebot", "Bingbot", ...AI_BOTS.map((b) => b.ua)]);
    // A blocked Googlebot is a problem, as a blocked AI search bot is (review 17): kind "search", not none.
    expect(list[0]).toMatchObject({ ua: "Googlebot", kind: "search" });
    expect(list[1]).toMatchObject({ ua: "Bingbot", kind: "search", fallback: "msnbot" });
    // Each AI bot keeps its own kind and fallback (Applebot follows Googlebot's group), and whether its vendor
    // says it follows robots.txt: a blocked Claude-User is then a problem (✗), as in the AI tab.
    for (const bot of AI_BOTS) {
      expect(list.find((c) => c.ua === bot.ua), bot.ua).toMatchObject({ kind: bot.kind,
        ...(bot.fallback ? { fallback: bot.fallback } : {}), ...(bot.honoursRobots ? { honoursRobots: true } : {}) });
    }
    expect(list.find((c) => c.ua === "Claude-User")).toMatchObject({ honoursRobots: true });
  });
});

describe("compareRobots: what the edit changes, crawler by crawler", () => {
  it("shows a change with the deciding rule on both sides (test 39)", async () => {
    const live = fresh("User-agent: *\nDisallow: /blog/\n");
    const edited = fresh("User-agent: *\nAllow: /blog/\n");
    const result = await compareRobots(live, edited, ["/blog/post"], { yieldFn: noYield });
    expect(rowOf(result, "/blog/post", "Googlebot")).toMatchObject({
      before: { allowed: false, rule: "Disallow: /blog/" }, after: { allowed: true, rule: "Allow: /blog/" }, changed: true });
    // Every crawler follows the * group here, so every verdict changes.
    expect(result.changed).toBe(22);
  });

  it("changes only the crawler a group names: blocking GPTBot leaves OAI-SearchBot alone (test 40)", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    const edited = `${live}\nUser-agent: GPTBot\nDisallow: /\n`;
    const result = await compareRobots(live, edited, ["/a"], { yieldFn: noYield });
    expect(changedUas(result)).toEqual(["/a GPTBot"]);
    expect(rowOf(result, "/a", "OAI-SearchBot")).toMatchObject({ before: { allowed: true }, after: { allowed: true }, changed: false });
    expect(result.changed).toBe(1);
  });

  it("follows the documented fallbacks: Applebot reads Googlebot's group, Bingbot msnbot's (test 41)", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    const google = await compareRobots(live, `${live}\nUser-agent: Googlebot\nDisallow: /private/\n`, ["/private/x"], { yieldFn: noYield });
    expect(changedUas(google)).toEqual(["/private/x Googlebot", "/private/x Applebot"]);
    const msn = await compareRobots(live, `${live}\nUser-agent: msnbot\nDisallow: /private/\n`, ["/private/x"], { yieldFn: noYield });
    expect(changedUas(msn)).toEqual(["/private/x Bingbot"]);
    // A group of its own wins over the fallback.
    const own = await compareRobots(live, `${live}\nUser-agent: Googlebot\nDisallow: /\n\nUser-agent: Applebot\nAllow: /\n`, ["/x"], { yieldFn: noYield });
    expect(changedUas(own)).toEqual(["/x Googlebot"]);
  });

  it("says for the live file exactly what the Technical and AI tabs say", async () => {
    const text = fresh("User-agent: *\nDisallow: /checkout/\nDisallow: /*?sort=\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: msnbot\nDisallow: /nl-be/\n\nUser-agent: Googlebot\nAllow: /checkout/help\n");
    const file = readRobots({ ok: true, status: 200, headers: { "content-type": "text/plain" }, text });
    const paths = ["/nl-be/page/", "/checkout/help", "/shop?sort=price"];
    const result = await compareRobots(text, text, paths, { yieldFn: noYield });
    for (const path of paths) {
      const ai = analyzeAIAccess(file, path);
      expect(rowOf(result, path, "Googlebot").before, path).toEqual(robotsPathVerdict(file, path));
      expect(rowOf(result, path, "Bingbot").before, path).toEqual(robotsPathVerdict(file, path, "bingbot", "msnbot"));
      for (const bot of ai.bots) expect(rowOf(result, path, bot.ua).before, `${path} ${bot.ua}`).toEqual({ allowed: bot.allowed, rule: bot.rule });
    }
    expect(result.changed).toBe(0);
  });

  it("cuts an edit over 500 KiB where Google cuts it, in bytes (test 43)", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    // 300,000 "é" are 600,000 bytes but fewer characters than 500 KiB: the rule after them is past the cut.
    // ("Disallow: /a" is longer than "Allow: /", so it decides where it is read.)
    const long = `${live}# ${"é".repeat(300000)}\nUser-agent: *\nDisallow: /a\n`;
    const cut = await compareRobots(live, long, ["/a"], { yieldFn: noYield });
    expect(cut.cutBytes).toBe(true);
    expect(cut.changed).toBe(0);
    const short = await compareRobots(live, `${live}# ${"é".repeat(1000)}\nUser-agent: *\nDisallow: /a\n`, ["/a"], { yieldFn: noYield });
    expect(short.cutBytes).toBe(false);
    expect(short.changed).toBe(22);
  });

  it("reads a missing live file as allowing everything, and an unreadable one as unknown, with no change marks (test 45)", async () => {
    const edited = fresh("User-agent: GPTBot\nDisallow: /\n");
    const none = await compareRobots("", edited, ["/a"], { live: "none", yieldFn: noYield });
    expect(rowOf(none, "/a", "Googlebot").before).toEqual({ allowed: true, rule: null, noFile: true });
    expect(changedUas(none)).toEqual(["/a GPTBot"]);
    const unknown = await compareRobots("", edited, ["/a"], { live: "unknown", yieldFn: noYield });
    for (const r of unknown.paths[0].rows) {
      expect(r.before, r.ua).toEqual({ allowed: null, rule: null, unknown: true });
      expect(r.changed, r.ua).toBe(false);
    }
    expect(rowOf(unknown, "/a", "GPTBot").after).toEqual({ allowed: false, rule: "Disallow: /" });
    expect(unknown.changed).toBe(0);
    expect(unknown.live).toBe("unknown");
  });

  it("keeps each path's cut mark, and counts each path once", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    const result = await compareRobots(live, live, [{ path: "/a", cut: true }, "/b"], { yieldFn: noYield });
    expect(result.paths.map((p) => [p.path, p.cut])).toEqual([["/a", true], ["/b", false]]);
    for (const p of result.paths) expect(p.rows).toHaveLength(22);
  });
});

describe("compareRobots reads each file once and gives the popup a turn between crawlers", () => {
  it.each([1, 3, 5])("parses the files twice in all for %i path(s), however many crawlers", async (n) => {
    const parse = vi.spyOn(robots, "parseRobots");
    const live = fresh("User-agent: *\nDisallow: /private/\n");
    const edited = fresh("User-agent: *\nDisallow: /\n");
    const paths = Array.from({ length: n }, (_, i) => `/p${i}/`);
    const result = await compareRobots(live, edited, paths, { yieldFn: noYield });
    expect(result.paths).toHaveLength(n);
    expect(parse).toHaveBeenCalledTimes(2);
  });

  it("parses only the edit when there is no live file to read", async () => {
    const parse = vi.spyOn(robots, "parseRobots");
    await compareRobots("", fresh("User-agent: *\nDisallow: /\n"), ["/a", "/b", "/c"], { live: "none", yieldFn: noYield });
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it("yields between one crawler's check and the next", async () => {
    const log = [];
    const check = robots.isAllowedByRobots;
    vi.spyOn(robots, "isAllowedByRobots").mockImplementation((...args) => { log.push("check"); return check(...args); });
    const yieldFn = vi.fn(async () => { log.push("yield"); });
    await compareRobots(fresh("User-agent: *\nAllow: /\n"), fresh("User-agent: *\nDisallow: /\n"), ["/a", "/b"], { yieldFn });
    const checks = log.filter((e) => e === "check").length;
    expect(checks).toBe(2 * 2 * 22);
    // Never two checks in a row: a turn for the popup between each crawler and the next.
    expect(log.join(" ")).not.toContain("check check");
    expect(yieldFn).toHaveBeenCalledTimes(checks - 1);
  });

  it("stops when the audit it was started for is over, and answers nothing", async () => {
    let turns = 0;
    let stop = false;
    const check = vi.spyOn(robots, "isAllowedByRobots");
    const result = await compareRobots(fresh("User-agent: *\nAllow: /\n"), fresh("User-agent: *\nDisallow: /\n"), ["/a"], {
      yieldFn: async () => { turns += 1; if (turns === 3) stop = true; },
      cancelled: () => stop
    });
    expect(result).toBeNull();
    expect(check).toHaveBeenCalledTimes(3);
  });
});

describe("compareRobots keeps to its budget on a hostile file (test 44, with the review's distinct patterns)", () => {
  const MAX = 500 * 1024;
  const ALPHA = "bcdefghijklmnopqrstuvwxyzBCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
  // Distinct patterns (review 13): identical ones are answered once and remembered, and never use the time.
  const distinct = (i) => `Disallow: /*a${ALPHA[i % 64]}${ALPHA[Math.floor(i / 64) % 64]}${i >= 4096 ? ALPHA[Math.floor(i / 4096) % 64] : ""}`;
  const fill = () => { let t = "User-agent: *\n"; for (let i = 0; ; i++) { const l = `${distinct(i)}\n`; if (t.length + l.length > MAX) return t; t += l; } };

  // 5 paths of 2,000 characters that hold every character the rules use: each rule takes a search.
  const paths = Array.from({ length: TESTER_MAX_PATHS }, (_, i) => `/${i}?${"a".repeat(2000 - ALPHA.length - 4)}${ALPHA}`);
  // A verdict given is the exact one ("/*abcd" matches where the a's meet ALPHA); the rest have none.
  const exact = { allowed: false, rule: "Disallow: /*abcd" };
  let clock = 0;
  const tick = () => vi.spyOn(performance, "now").mockImplementation(() => (clock += 1));
  const cells = (result, side) => result.paths.flatMap((p) => p.rows.map((r) => r[side]));

  it("stops within the budget plus one path's own limit, and the cells left over say not checked", async () => {
    tick();
    const parse = vi.spyOn(robots, "parseRobots");
    const live = fresh(fill());
    // GPTBot's group goes first: past 500 KiB, where the live file ends, the parser reads nothing, as Google.
    const edited = `User-agent: GPTBot\nDisallow: /\n\n${live}`;
    const start = clock;
    const result = await compareRobots(live, edited, paths, { yieldFn: noYield });
    expect(clock - start).toBeLessThanOrEqual(TESTER_BUDGET_MS + ROBOTS_MATCH_MS);
    for (const p of result.paths) {
      for (const r of p.rows) expect([exact, UNCHECKED], `${p.path.slice(0, 3)} ${r.ua} live`).toContainEqual(r.before);
    }
    expect(result.paths.at(-1).rows.every((r) => r.before.unchecked)).toBe(true);
    // The live file has half the budget, so the edit is read too, however slow the live file is. GPTBot's own
    // group in the edit needs no search: its verdict is there for every path.
    expect(parse).toHaveBeenCalledTimes(2);
    for (const p of result.paths) expect(p.rows.find((r) => r.ua === "GPTBot").after, p.path.slice(0, 3)).toEqual({ allowed: false, rule: "Disallow: /" });
    for (const r of result.paths.at(-1).rows.filter((x) => x.ua !== "GPTBot")) expect(r.after, r.ua).toEqual(UNCHECKED);
    // A cell without a verdict on either side is never a change; GPTBot blocked on both sides isn't either.
    expect(result.changed).toBe(0);
    expect(testerHeadline(result).kind).toBe("neutral");
  });

  it("still reads a simple edit when the live file uses up its half of the budget", async () => {
    tick();
    const parse = vi.spyOn(robots, "parseRobots");
    const result = await compareRobots(fresh(fill()), fresh("User-agent: *\nAllow: /\n"), paths, { yieldFn: noYield });
    expect(parse).toHaveBeenCalledTimes(2);
    // Every one of the edit's verdicts is known; the live file ran out of time.
    for (const a of cells(result, "after")) expect(a).toEqual({ allowed: true, rule: "Allow: /" });
    for (const b of cells(result, "before")) expect([exact, UNCHECKED]).toContainEqual(b);
    expect(cells(result, "before")).toContainEqual(UNCHECKED);
    // A change is a path whose live verdict was found: blocked there, allowed in the edit.
    expect(result.changed).toBe(cells(result, "before").filter((b) => b.allowed === false).length);
  });

  it("counts no change for a known live verdict whose edit ran out of time", async () => {
    tick();
    const result = await compareRobots(fresh("User-agent: *\nDisallow: /0\n"), fresh(fill()), paths, { yieldFn: noYield });
    const rows = result.paths.flatMap((p) => p.rows);
    // The small live file is decided everywhere; the hostile edit is not.
    for (const r of rows) expect(typeof r.before.allowed, r.ua).toBe("boolean");
    const lost = rows.filter((r) => r.after.unchecked);
    expect(lost.length).toBeGreaterThan(0);
    for (const r of lost) expect(r.changed, r.ua).toBe(false);
    // Only a verdict known on both sides that differs is a change.
    expect(result.changed).toBe(rows.filter((r) => typeof r.after.allowed === "boolean" && r.after.allowed !== r.before.allowed).length);
    expect(testerHeadline(result).text).toMatch(new RegExp(`, ${lost.length} not checked$`));
  });
});

describe("parseTestPaths: the paths field (test 42, with the review's origin and leading-slash rules)", () => {
  it("takes paths and addresses on this site as path and query; # is dropped, ?query kept", () => {
    const { paths, notes } = parseTestPaths(`/blog/\n${PAGE}?id=3#top\nhttps://www.example.be/a b?q="x"\n/shop?sort=price#reviews`, PAGE);
    expect(paths).toEqual([
      { path: "/blog/", cut: false },
      { path: "/nl-be/page/?id=3", cut: false },
      { path: "/a%20b?q=%22x%22", cut: false },
      { path: "/shop?sort=price", cut: false }
    ]);
    expect(notes).toEqual([]);
  });

  it("names another site, by its origin: scheme, host and port", () => {
    const { paths, notes } = parseTestPaths("/a\nhttps://other.example/x\nhttp://www.example.be/y\nhttps://www.example.be:8443/z\n//cdn.other.example/x", PAGE);
    expect(paths).toEqual([{ path: "/a", cut: false }]);
    expect(notes).toEqual([
      "Line 2: https://other.example is another site; this robots.txt applies only to https://www.example.be.",
      "Line 3: http://www.example.be is another site; this robots.txt applies only to https://www.example.be.",
      "Line 4: https://www.example.be:8443 is another site; this robots.txt applies only to https://www.example.be.",
      // "//host/x", as copied from HTML, is an address without its scheme, not a path on this site.
      "Line 5: https://cdn.other.example is another site; this robots.txt applies only to https://www.example.be."
    ]);
  });

  it("prefills this page's path so the field reads it back as that path, // and all", () => {
    for (const [page, path] of [[PAGE, "/nl-be/page/"], ["https://www.example.com//double/slash?x=1", "//double/slash?x=1"], ["https://www.example.com///a", "///a"]]) {
      const line = prefillPath(path, page);
      expect(parseTestPaths(line, page), page).toEqual({ paths: [{ path, cut: false }], notes: [] });
    }
    // A path with one slash stays as it is, so the field shows the path, not a whole address.
    expect(prefillPath("/nl-be/page/", PAGE)).toBe("/nl-be/page/");
  });

  it("shows at most 5 notes about lines, then how many more there were", () => {
    const lines = Array.from({ length: 2000 }, (_, i) => `https://example.be/p${i}`);
    const { paths, notes } = parseTestPaths(lines.join("\n"), "https://www.example.be/");
    expect(paths).toEqual([]);
    expect(notes).toHaveLength(6);
    expect(notes[4]).toBe("Line 5: https://example.be is another site; this robots.txt applies only to https://www.example.be.");
    expect(notes[5]).toBe("1,995 more notes aren't shown.");
    // The paths after them are still tested, and the note about too many paths is still given.
    const mixed = parseTestPaths([...lines.slice(0, 7), "/1", "/2", "/3", "/4", "/5", "/6"].join("\n"), "https://www.example.be/");
    expect(mixed.paths.map((p) => p.path)).toEqual(["/1", "/2", "/3", "/4", "/5"]);
    expect(mixed.notes.slice(5)).toEqual(["2 more notes aren't shown.", `Line 13 and later were left out: up to ${TESTER_MAX_PATHS} paths.`]);
    expect(parseTestPaths(lines.slice(0, 6).join("\n"), "https://www.example.be/").notes.at(-1)).toBe("1 more note isn't shown.");
  });

  it("reads a line without a leading slash from the site's root, and says so", () => {
    const { paths, notes } = parseTestPaths("blog/post\n?page=2", PAGE);
    expect(paths).toEqual([{ path: "/blog/post", cut: false }, { path: "/?page=2", cut: false }]);
    expect(notes).toEqual(["Line 1 doesn't start with /: tested as /blog/post.", "Line 2 doesn't start with /: tested as /?page=2."]);
  });

  it("refuses what isn't a web address, quoting it", () => {
    const { paths, notes } = parseTestPaths("javascript:alert(1)\nmailto:a@b.c", PAGE);
    expect(paths).toEqual([]);
    expect(notes).toEqual(['Line 1: "javascript:alert(1)" isn\'t a path or a web address.', 'Line 2: "mailto:a@b.c" isn\'t a path or a web address.']);
  });

  it(`tests at most ${TESTER_MAX_PATHS} paths, skips blank lines and tests a path once`, () => {
    const input = ["/1", "", "/2", "/1", "/3", "  ", "/4", "/5", "/6", "/7"].join("\n");
    const { paths, notes } = parseTestPaths(input, PAGE);
    expect(paths.map((p) => p.path)).toEqual(["/1", "/2", "/3", "/4", "/5"]);
    expect(notes).toEqual([`Line 9 and later were left out: up to ${TESTER_MAX_PATHS} paths.`]);
  });

  it(`cuts a path at ${TESTER_PATH_MAX} characters and marks it`, () => {
    const { paths } = parseTestPaths(`/${"x".repeat(3000)}`, PAGE);
    expect(paths).toEqual([{ path: `/${"x".repeat(TESTER_PATH_MAX - 1)}`, cut: true }]);
    expect(parseTestPaths(`/${"x".repeat(TESTER_PATH_MAX - 1)}`, PAGE).paths[0].cut).toBe(false);
  });

  it("cuts what a note quotes or names, so a note never runs on", () => {
    const { notes } = parseTestPaths(`x:${"y".repeat(500)}\nhttps://${"h".repeat(60)}.${"i".repeat(60)}.${"j".repeat(60)}.example/\n${"z".repeat(500)}`, PAGE);
    expect(notes).toHaveLength(3);
    for (const n of notes) {
      expect(n.length, n).toBeLessThan(220);
      expect(n, n).toContain("…");
    }
  });
});

describe("the live file's state, and the editor's first text", () => {
  const answer = (status, text = "", type = "text/plain") => readRobots({ ok: status >= 200 && status < 300, status, headers: { "content-type": type }, text });

  it("is a file, none (a 4xx or an HTML page: everything allowed) or unknown (5xx, 429, no answer), as the real check reads it", () => {
    const cases = [
      [answer(200, "User-agent: *\nDisallow:\n"), "file"],
      [answer(404), "none"],
      [answer(410), "none"],
      [answer(200, "<!doctype html><p>Home</p>", "text/html"), "none"],
      [answer(503), "unknown"],
      [answer(429), "unknown"],
      [readRobots({ status: 0, error: "Failed to fetch" }), "unknown"],
      [null, "unknown"]
    ];
    for (const [robotsTxt, state] of cases) {
      expect(liveState(robotsTxt), JSON.stringify(robotsTxt)).toBe(state);
      // "none" is exactly when the Technical tab's verdict is "allowed" without a file.
      if (robotsTxt && !robotsTxt.ok) expect(state === "none").toBe(robotsPathVerdict(robotsTxt, "/")?.allowed === true);
    }
  });

  it("starts the editor with the live file exactly as fetched, </textarea> and all", () => {
    const raw = "User-agent: *\r\nDisallow: /a\n# </textarea><b>bold</b>\n\n";
    expect(initialDraft(answer(200, raw))).toEqual({ text: raw, hint: "" });
  });

  it("starts it with a comment when there is no file, and empty with a hint when the file couldn't be read", () => {
    expect(initialDraft(answer(404))).toEqual({ text: "# No robots.txt on this site: everything is allowed.\n\n", hint: "" });
    expect(initialDraft(answer(503))).toEqual({ text: "", hint: "Needle couldn't read the live file (HTTP 503). You can still type rules to test them." });
    expect(initialDraft(readRobots({ status: 0, error: "Failed to fetch" }))).toEqual({ text: "", hint: "Needle couldn't read the live file (no answer). You can still type rules to test them." });
  });

  it("says when the live file was longer than Google reads, so a copy of the edit isn't the whole file", () => {
    // The server check reads at most 500 KiB (lib/page-fetch.js marks the answer truncated); readRobots keeps the mark.
    const cut = readRobots({ ok: true, status: 200, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallo", truncated: true });
    expect(cut.truncated).toBe(true);
    expect(initialDraft(cut)).toEqual({ text: "User-agent: *\nDisallo",
      hint: "The live file is over 500 KiB, and the editor holds only its first 500 KiB, as much as Google reads. A copy of your edit won't hold the rest of the file." });
    // A whole file carries no mark and gets no hint.
    expect(readRobots({ ok: true, status: 200, headers: { "content-type": "text/plain" }, text: "User-agent: *\n", truncated: false })).not.toHaveProperty("truncated");
    expect(initialDraft(answer(200, "User-agent: *\n")).hint).toBe("");
  });
});

describe("testerHeadline: the tag's words, which the popup also says", () => {
  const UNKNOWN = { allowed: null, rule: null, unknown: true };
  const result = (changed, uncheckedRows, n = 1, live = "file", blocked = 0) => ({
    live, changed, cutBytes: false,
    paths: Array.from({ length: n }, (_, i) => ({ path: `/${i}`, cut: false, rows: [
      ...Array.from({ length: i === 0 ? uncheckedRows : 0 }, () => ({ ua: "X", before: UNCHECKED, after: { allowed: true, rule: null }, changed: false })),
      ...Array.from({ length: i === 0 ? blocked : 0 }, () => ({ ua: "Y", before: UNKNOWN, after: { allowed: false, rule: "Disallow: /" }, changed: false }))
    ] }))
  });
  /** One path whose rows have these live and edit verdicts. */
  const onePath = (live, ...rows) => ({ live, changed: 0, cutBytes: false,
    paths: [{ path: "/a", cut: false, rows: rows.map(([before, after], i) => ({ ua: `B${i}`, before, after, changed: false })) }] });

  it("counts paths and changed verdicts", () => {
    expect(testerHeadline(result(3, 0, 2))).toEqual({ text: "Tested 2 paths: 3 verdicts change", kind: "warn" });
    expect(testerHeadline(result(1, 0, 1))).toEqual({ text: "Tested 1 path: 1 verdict changes", kind: "warn" });
    expect(testerHeadline(result(0, 0, 1))).toEqual({ text: "Tested 1 path: no verdict changes", kind: "good" });
  });

  it("says how many verdicts weren't checked in time", () => {
    expect(testerHeadline(result(0, 2, 1))).toEqual({ text: "Tested 1 path: no verdict changes found, 2 not checked", kind: "neutral" });
    expect(testerHeadline(result(1, 1, 3))).toEqual({ text: "Tested 3 paths: 1 verdict changes, 1 not checked", kind: "warn" });
    // The edit's side counts too: a live verdict known, the edit's not, is no all-clear.
    expect(testerHeadline(onePath("file", [{ allowed: true, rule: null }, UNCHECKED])))
      .toEqual({ text: "Tested 1 path: no verdict changes found, 1 not checked", kind: "neutral" });
  });

  it("counts the blocked verdicts in the edit when the live file is unknown, naming what it counts", () => {
    expect(testerHeadline(result(0, 0, 2, "unknown", 3))).toEqual({ text: "Tested 2 paths: 3 blocked verdicts in your edit, live file unknown", kind: "info" });
    expect(testerHeadline(result(0, 0, 1, "unknown", 1))).toEqual({ text: "Tested 1 path: 1 blocked verdict in your edit, live file unknown", kind: "info" });
    expect(testerHeadline(result(0, 0, 1, "unknown", 0))).toEqual({ text: "Tested 1 path: no blocked verdicts in your edit, live file unknown", kind: "info" });
    // An edit verdict that ran out of time is not checked, never blocked.
    expect(testerHeadline(onePath("unknown", [UNKNOWN, UNCHECKED], [UNKNOWN, { allowed: false, rule: "Disallow: /" }], [UNKNOWN, { allowed: true, rule: null }])))
      .toEqual({ text: "Tested 1 path: 1 blocked verdict in your edit, 1 not checked, live file unknown", kind: "info" });
  });
});
