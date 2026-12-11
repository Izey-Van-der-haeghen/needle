// Step 5 of 1.1.0, X9 usage preferences, trimmed (notes/design-1.1.0/ai-verdict.md 1.2, 3.1 and 4.4; PLAN
// step 5): Cloudflare's Content-Signal lines and the __usage_ai-training group, as information only.
// The review's corrections: a Content-Signal line counts only for the crawlers whose applicable group
// carries it, their own group or * when none names them (4); keys are case-sensitive and a line Needle
// can't parse leaves every signal unknown (18, as PLAN applies it to Content-Signal). Cut by the review's
// scope: AIPREF Content-Usage, the "worth knowing" lines and the list of unknown agents.
// Hostile files are checked by counts and caps, never by the clock (review correction 13).
// The new module is loaded inside each test, so on a tree without it each test fails on its own.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseRobots, isAllowedByRobots } from "../lib/robots.js";
import { analyzeAIAccess, aiReadinessScore, analyzeEEAT, analyzeCitability } from "../lib/geo.js";
import { collectFindings } from "../lib/findings.js";
import { AI_BOTS } from "../lib/ai-bots.js";

const prefsLib = () => import("../lib/ai-prefs.js");
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const PATH = "/repairs/";

/**
 * Cloudflare's managed robots.txt as its page shows it (developers.cloudflare.com/bots/additional-configurations/
 * managed-robots-txt/, updated 2 November 2026): the signal under User-Agent: *, then a Disallow group for each
 * of eight named AI crawlers. The long comment block is shortened to its first and last lines.
 */
const CLOUDFLARE = `# BEGIN Cloudflare Managed content
# As a condition of accessing this website, you agree to abide by the
# following content signals:
# AND RELATED RIGHTS IN THE DIGITAL SINGLE MARKET.

User-Agent: *
Content-signal: search=yes, ai-train=no, use=reference
Allow: /

User-agent: Amazonbot
Disallow: /

User-agent: Applebot-Extended
Disallow: /

User-agent: Bytespider
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Google-Extended
Disallow: /

User-agent: GPTBot
Disallow: /

User-agent: meta-externalagent
Disallow: /

# END Cloudflare Managed Content
`;
/** Every crawler Needle checks: Googlebot, Bingbot and the AI bots, in that order. */
const ALL = ["Googlebot", "Bingbot", ...AI_BOTS.map((b) => b.ua)];
const OWN_GROUP = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "Amazonbot", "Meta-ExternalAgent", "CCBot", "Bytespider"];
const file = (text) => ({ ok: true, status: 200, text });

describe("parseRobots(text, {extras: true}): the lines robots.txt matching skips, kept with their group", () => {
  it("puts Content-signal in the User-agent: * group, by field name in any case, with the agents as written", () => {
    const groups = parseRobots(CLOUDFLARE, { extras: true });
    expect(groups[0].uas).toEqual(["*"]);
    expect(groups[0].names).toEqual(["*"]);
    expect(groups[0].other).toEqual([{ key: "content-signal", val: "search=yes, ai-train=no, use=reference" }]);
    expect(groups.find((g) => g.uas.includes("meta-externalagent")).names).toEqual(["meta-externalagent"]);
    expect(groups.slice(1).every((g) => g.other.length === 0)).toBe(true);
    // The field name is case-insensitive, as every robots.txt field: CONTENT-SIGNAL is the same field.
    expect(parseRobots("User-agent: *\nCONTENT-SIGNAL: search=no\n", { extras: true })[0].other).toEqual([{ key: "content-signal", val: "search=no" }]);
  });

  it("doesn't end a list of user agents: only a rule does, as before", () => {
    const groups = parseRobots("User-agent: a\nContent-signal: ai-input=no\nUser-agent: b\nDisallow: /x\n", { extras: true });
    expect(groups).toHaveLength(1);
    expect(groups[0].uas).toEqual(["a", "b"]);
    expect(groups[0].other).toEqual([{ key: "content-signal", val: "ai-input=no" }]);
  });

  it("keeps no rules or sitemaps as extras, even inside a group; groups without extras are unchanged", () => {
    const text = "Sitemap: https://e.com/s.xml\nUser-agent: Kangaroo Bot/1.0\nSitemap: https://e.com/t.xml\nCrawl-delay: 5\nDisallow: /a\nAllow: /b\n";
    const [g] = parseRobots(text, { extras: true });
    expect(g.names).toEqual(["Kangaroo Bot/1.0"]);
    expect(g.other).toEqual([{ key: "crawl-delay", val: "5" }]);
    expect(parseRobots(text)).toEqual([{ uas: ["kangaroo"], allow: ["/b"], disallow: ["/a"] }]);
    expect(parseRobots(CLOUDFLARE)[0]).toEqual({ uas: ["*"], allow: ["/"], disallow: [] });
  });

  it("lines before the first user agent go into a first group with no user agents, which keeps no rules", () => {
    const text = "Content-signal: search=no\nSitemap: https://e.com/s.xml\nDisallow: /z\nUser-agent: Kangaroo Bot/1.0\nCrawl-delay: 5\nDisallow: /a\n";
    const groups = parseRobots(text, { extras: true });
    expect(groups).toHaveLength(2);
    expect(groups[0]).toEqual({ uas: [], allow: [], disallow: [], names: [], other: [{ key: "content-signal", val: "search=no" }], otherCut: 0 });
    expect(groups[1]).toMatchObject({ uas: ["kangaroo"], disallow: ["/a"], other: [{ key: "crawl-delay", val: "5" }] });
    // Without extras, and without such lines, there is no such group.
    expect(parseRobots(text)).toEqual([{ uas: ["kangaroo"], allow: [], disallow: ["/a"] }]);
    expect(parseRobots("Sitemap: https://e.com/s.xml\nDisallow: /z\nUser-agent: *\nAllow: /\n", { extras: true }).map((g) => g.uas)).toEqual([["*"]]);
  });

  it("keeps at most 200 such lines in the file, each cut to 300 characters, and counts the ones left out", () => {
    const many = `User-agent: *\n${"Content-signal: search=no\n".repeat(1000)}User-agent: x\n${"Crawl-delay: 1\n".repeat(10)}`;
    const groups = parseRobots(many, { extras: true });
    expect(groups.reduce((n, g) => n + g.other.length, 0)).toBe(200);
    expect(groups.reduce((n, g) => n + (g.otherCut || 0), 0)).toBe(810);
    const [long] = parseRobots(`User-agent: *\nContent-signal: search=yes,${"x".repeat(10000)}=no\n`, { extras: true });
    expect([...long.other[0].val]).toHaveLength(300);
    expect(long.other[0].cut).toBe(true);
    // Names are cut too: a megabyte-long user agent is not kept whole.
    const [named] = parseRobots(`User-agent: ${"N".repeat(5000)}\nContent-signal: search=no\n`, { extras: true });
    expect([...named.names[0]]).toHaveLength(300);
  });
});

describe("parseContentSignal: Cloudflare's values, read strictly", () => {
  it("reads Cloudflare's managed line: search yes, ai-train no, use reference, ai-input not stated", async () => {
    const { parseContentSignal } = await prefsLib();
    const s = parseContentSignal("search=yes, ai-train=no, use=reference");
    expect(s.ok).toBe(true);
    expect(s.values).toEqual({ search: "yes", "ai-train": "no", use: "reference" });
    expect("ai-input" in s.values).toBe(false);
    expect(s.unknownKeys).toEqual([]);
    // Without spaces, or with tabs, it is the same line.
    expect(parseContentSignal("search=yes,ai-train=no\t,\tai-input=yes").values).toEqual({ search: "yes", "ai-train": "no", "ai-input": "yes" });
  });

  it("keys are case-sensitive: an upper-case key is no key, and the whole line can't be read", async () => {
    const { parseContentSignal } = await prefsLib();
    for (const v of ["Search=yes, ai-train=no", "search=yes, AI-TRAIN=no", "search=yes, Ai-input=no"]) {
      const s = parseContentSignal(v);
      expect(s.ok, v).toBe(false);
      expect(s.values, v).toEqual({ search: "unknown", "ai-input": "unknown", "ai-train": "unknown" });
    }
  });

  it("a line that fails to parse makes every signal unknown, not 'not stated'", async () => {
    const { parseContentSignal } = await prefsLib();
    for (const v of ["search=yes ai-train=no", "search=yes,", ",search=yes", "search", "search=yes, ai-train", "search=yes;q=1", "=yes",
      'search="yes', "search=yes,,ai-train=no", "search=<b>", "", "search=yes, ai-train=no #"]) {
      const s = parseContentSignal(v);
      expect(s.ok, JSON.stringify(v)).toBe(false);
      expect(s.values, JSON.stringify(v)).toEqual({ search: "unknown", "ai-input": "unknown", "ai-train": "unknown" });
      expect(s.unknownKeys).toEqual([]);
    }
  });

  it("values: only yes and no as written; anything else is unknown; the last one of a repeated key wins", async () => {
    const { parseContentSignal } = await prefsLib();
    expect(parseContentSignal('search=Yes, ai-input="no", ai-train=maybe').values).toEqual({ search: "unknown", "ai-input": "unknown", "ai-train": "unknown" });
    expect(parseContentSignal("search=y, ai-train=1").values).toEqual({ search: "unknown", "ai-train": "unknown" });
    expect(parseContentSignal("ai-train=yes, ai-train=no").values).toEqual({ "ai-train": "no" });
    expect(parseContentSignal("use=immediate").values.use).toBe("immediate");
    expect(parseContentSignal("use=full").values.use).toBe("full");
    expect(parseContentSignal("use=everything").values.use).toBe("unknown");
  });

  it("lists other keys as written, at most 20", async () => {
    const { parseContentSignal } = await prefsLib();
    const s = parseContentSignal("search=yes, foo=bar, x.y=1, ai_summary=no");
    expect(s.ok).toBe(true);
    expect(s.unknownKeys).toEqual(["foo", "x.y", "ai_summary"]);
    const many = parseContentSignal(Array.from({ length: 30 }, (_, i) => `k${i}=no`).join(","));
    expect(many.unknownKeys).toHaveLength(20);
    expect(many.unknownTotal).toBe(30);
  });
});

describe("readUsagePrefs: a Content-Signal line counts only for the crawlers whose group carries it (review correction 4)", () => {
  it("Cloudflare's line under * is for the crawlers without a group of their own, not for the eight it names", async () => {
    const { readUsagePrefs } = await prefsLib();
    const p = readUsagePrefs(file(CLOUDFLARE), PATH);
    expect(p.state).toBe("file");
    expect(p.signals).toHaveLength(1);
    const [s] = p.signals;
    expect(s).toMatchObject({ raw: "search=yes, ai-train=no, use=reference", ok: true, all: true, names: ["*"] });
    expect(s.values).toEqual({ search: "yes", "ai-train": "no", use: "reference" });
    expect(s.notBots).toEqual(OWN_GROUP);
    expect(s.bots).toEqual(ALL.filter((ua) => !OWN_GROUP.includes(ua)));
    expect(s.bots).toHaveLength(14);
  });

  it("a crawler with its own group, without the line in it, is never listed", async () => {
    const { readUsagePrefs } = await prefsLib();
    const text = "User-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: *\nContent-signal: ai-input=no\nDisallow: /private/\n";
    const [s] = readUsagePrefs(file(text), PATH).signals;
    expect(s.bots).not.toContain("OAI-SearchBot");
    expect(s.notBots).toEqual(["OAI-SearchBot"]);
    expect(s.bots).toContain("Claude-SearchBot");
  });

  it("a line in a named group is for that crawler, and for the crawlers that follow its group", async () => {
    const { readUsagePrefs } = await prefsLib();
    // Applebot follows Googlebot's group when robots.txt doesn't name it; Bingbot follows msnbot's.
    const text = "User-agent: Googlebot\nContent-signal: search=yes\nAllow: /\n\nUser-agent: msnbot\nContent-signal: ai-train=no\nAllow: /\n\nUser-agent: *\nDisallow: /x\n";
    const [google, msn] = readUsagePrefs(file(text), PATH).signals;
    expect(google).toMatchObject({ all: false, names: ["Googlebot"], bots: ["Googlebot", "Applebot"], notBots: [] });
    expect(msn).toMatchObject({ all: false, names: ["msnbot"], bots: ["Bingbot"], notBots: [] });
    // A group of crawlers Needle doesn't check: the line is shown, for none of them.
    const [other] = readUsagePrefs(file("User-agent: SomeBot\nContent-signal: search=no\nDisallow: /\n"), PATH).signals;
    expect(other.bots).toEqual([]);
  });

  it("a line before the first User-agent line is read, in no group, for none of the crawlers", async () => {
    const { readUsagePrefs } = await prefsLib();
    for (const text of ["Content-Signal: search=yes, ai-train=no\n\nUser-agent: *\nAllow: /\n", "# Content signals\nContent-Signal: search=yes, ai-train=no\nSitemap: https://e.com/s.xml\n"]) {
      const p = readUsagePrefs(file(text), PATH);
      expect(p.signals, text).toHaveLength(1);
      expect(p.signals[0], text).toMatchObject({ ungrouped: true, all: false, names: [], namesTotal: 0, ok: true, values: { search: "yes", "ai-train": "no" }, bots: [], notBots: [] });
    }
    // A line in a group is not ungrouped.
    expect(readUsagePrefs(file(CLOUDFLARE), PATH).signals[0].ungrouped).toBe(false);
  });

  it("groups for the same agent merge: a line in a second * group counts for every crawler that reads *", async () => {
    const { readUsagePrefs } = await prefsLib();
    const text = "User-agent: *\nDisallow: /a\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nContent-signal: search=yes\n";
    const [s] = readUsagePrefs(file(text), PATH).signals;
    expect(s.bots).toEqual(ALL.filter((ua) => ua !== "GPTBot"));
    expect(s.notBots).toEqual(["GPTBot"]);
  });

  it("shows at most 5 lines and counts the rest; says when robots.txt had more extra lines than Needle keeps", async () => {
    const { readUsagePrefs } = await prefsLib();
    const p = readUsagePrefs(file(`User-agent: *\n${"Content-signal: search=no\n".repeat(7)}`), PATH);
    expect(p.signals).toHaveLength(5);
    expect(p.signalsTotal).toBe(7);
    expect(p.linesCut).toBe(false);
    const big = readUsagePrefs(file(`User-agent: *\n${"Crawl-delay: 1\n".repeat(250)}Content-signal: search=no\n`), PATH);
    expect(big.signals).toHaveLength(0);
    expect(big.linesCut).toBe(true);
  });
});

describe("readUsagePrefs: the __usage_ai-training group (Bing from 1 February 2027; Google says early 2027)", () => {
  it("a Disallow for the path: not wanted, with the rule", async () => {
    const { readUsagePrefs } = await prefsLib();
    const p = readUsagePrefs(file("User-agent: __usage_ai-training\nDisallow: /\n\nUser-agent: *\nAllow: /\n"), PATH);
    expect(p.training).toEqual({ stated: true, allowed: false, rule: "Disallow: /" });
  });

  it("an Allow for the path: wanted, with the rule; a path no rule matches has no rule", async () => {
    const { readUsagePrefs } = await prefsLib();
    const text = "User-agent: __usage_ai-training\nDisallow: /\nAllow: /press-kit/\n";
    expect(readUsagePrefs(file(text), "/press-kit/logo").training).toEqual({ stated: true, allowed: true, rule: "Allow: /press-kit/" });
    expect(readUsagePrefs(file("User-agent: __usage_ai-training\nDisallow: /private/\n"), PATH).training).toEqual({ stated: true, allowed: true, rule: null });
  });

  it("no such group: not stated, even when * disallows everything", async () => {
    const { readUsagePrefs } = await prefsLib();
    expect(readUsagePrefs(file("User-agent: *\nDisallow: /\n"), PATH).training).toEqual({ stated: false, allowed: null, rule: null });
    expect(readUsagePrefs(file(CLOUDFLARE), PATH).training.stated).toBe(false);
  });

  it("robots.txt unread or missing: nothing is stated, and the state says which", async () => {
    const { readUsagePrefs } = await prefsLib();
    expect(readUsagePrefs(null, PATH)).toMatchObject({ state: "unknown", signals: [], training: { stated: false } });
    expect(readUsagePrefs({ ok: false, status: 503 }, PATH).state).toBe("unknown");
    expect(readUsagePrefs({ ok: false, status: 429 }, PATH).state).toBe("unknown");
    expect(readUsagePrefs({ ok: false, status: 0, error: "Could not fetch robots.txt" }, PATH).state).toBe("unknown");
    expect(readUsagePrefs({ ok: false, status: 404 }, PATH)).toMatchObject({ state: "none", signals: [], training: { stated: false } });
  });
});

describe("usagePrefsText: the words the AI tab and the report show", () => {
  it("Cloudflare's line: where it is, each signal in plain words, which crawlers it is for, and that these are requests", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const t = usagePrefsText(readUsagePrefs(file(CLOUDFLARE), PATH));
    expect(t.title).toBe("Usage preferences");
    expect(t.empty).toBe(null);
    expect(t.signals).toHaveLength(1);
    const [s] = t.signals;
    expect(s.title).toBe("Content-Signal (Cloudflare), in the User-agent: * group");
    expect(s.raw).toBe("search=yes, ai-train=no, use=reference");
    // Each meaning keeps the clause that tells it apart, after Cloudflare's definitions (page dated
    // 2 November 2026): search "does not include providing AI-generated search summaries"; ai-input is
    // "retrieval augmented generation, grounding, or other real-time taking of content for generative AI search answers".
    expect(s.values).toEqual([
      "search: yes. Building a search index and showing search results (links and short excerpts), not AI-generated summaries.",
      "ai-input: not stated, neither allowed nor refused. Using the content as input to AI models, such as retrieval and grounding for AI answers.",
      "ai-train: no. Training or fine-tuning AI models.",
      "use: reference. Index, excerpt and link back (an extension Cloudflare is testing)."
    ]);
    expect(s.applies).toBe("Applies to 14 of the 22 crawlers Needle checks: Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, Claude-SearchBot and 9 more.");
    expect(s.notFor).toBe("Not to GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, Amazonbot and 3 more: the groups they follow in robots.txt don't have this line.");
    expect(t.training).toBe(null);
    expect(t.footer).toBe("These are requests. Whether a product follows them is up to its vendor; to keep a bot out, block it.");
  });

  it("all, none, a named group, an unreadable line, other keys, more lines", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const text = (body) => usagePrefsText(readUsagePrefs(file(body), PATH));
    expect(text("User-agent: *\nContent-signal: search=no\n").signals[0]).toMatchObject({ applies: "Applies to all 22 crawlers Needle checks.", notFor: null });
    expect(text("User-agent: SomeBot\nUser-agent: OtherBot\nContent-signal: search=no\n").signals[0])
      .toMatchObject({ title: "Content-Signal (Cloudflare), in the group for SomeBot and OtherBot", applies: "Applies to none of the crawlers Needle checks." });
    expect(text("User-agent: GPTBot\nContent-signal: ai-train=no\n").signals[0])
      .toMatchObject({ title: "Content-Signal (Cloudflare), in the group for GPTBot", applies: "Applies to 1 of the 22 crawlers Needle checks: GPTBot." });
    // A * group that also names agents is "the group for" its names, * among them.
    expect(text("User-agent: GPTBot\nUser-agent: *\nContent-signal: search=no\n").signals[0])
      .toMatchObject({ title: "Content-Signal (Cloudflare), in the group for GPTBot and *", applies: "Applies to all 22 crawlers Needle checks." });
    const bad = text("User-agent: *\nContent-signal: Search=yes\n").signals[0];
    // Needle's own reading rule: Cloudflare documents no rule for case or separators, only its example.
    expect(bad.unreadable).toBe("Needle reads only lines written as lower-case key=value pairs separated by commas, so its signals are unknown.");
    expect(bad.values).toEqual([
      "search: unknown. Building a search index and showing search results (links and short excerpts), not AI-generated summaries.",
      "ai-input: unknown. Using the content as input to AI models, such as retrieval and grounding for AI answers.",
      "ai-train: unknown. Training or fine-tuning AI models."
    ]);
    expect(text("User-agent: *\nContent-signal: search=yes, foo=1, bar=2\n").signals[0].unknownKeys).toBe("Not signals Needle knows: foo and bar.");
    expect(text(`User-agent: *\n${"Content-signal: search=no\n".repeat(8)}`).more).toBe("3 more Content-Signal lines are not shown.");
    expect(text(`User-agent: *\n${"Content-signal: search=no\n".repeat(6)}`).more).toBe("1 more Content-Signal line is not shown.");
    expect(text(`User-agent: *\n${"Crawl-delay: 1\n".repeat(201)}`).cut).toBe("robots.txt has more than 200 lines that aren't crawling rules; Needle read the first 200.");
  });

  it("not for the crawlers that follow another group: the groups they follow, their own or a fallback, don't have the line", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const text = (body) => usagePrefsText(readUsagePrefs(file(body), PATH));
    // Bingbot follows msnbot's group and Applebot Googlebot's: neither has a group of its own here.
    expect(text("User-agent: Googlebot\nAllow: /\n\nUser-agent: msnbot\nAllow: /\n\nUser-agent: *\nContent-signal: ai-train=no\n").signals[0].notFor)
      .toBe("Not to Googlebot, Bingbot and Applebot: the groups they follow in robots.txt don't have this line.");
    expect(text("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nContent-signal: ai-train=no\n").signals[0].notFor)
      .toBe("Not to GPTBot: the group it follows in robots.txt doesn't have this line.");
  });

  it("a line before the first User-agent line: shown, in no group, for none of the crawlers; never 'no lines'", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    for (const body of ["Content-Signal: search=yes, ai-train=no\n\nUser-agent: *\nAllow: /\n", "Content-Signal: search=yes, ai-train=no\n"]) {
      const t = usagePrefsText(readUsagePrefs(file(body), PATH));
      expect(t.empty, body).toBe(null);
      expect(t.signals, body).toHaveLength(1);
      expect(t.signals[0], body).toMatchObject({ title: "Content-Signal (Cloudflare), before the first User-agent line", raw: "search=yes, ai-train=no",
        applies: "It is in no group, so it applies to none of the crawlers Needle checks.", notFor: null });
      expect(t.footer).toBe("These are requests. Whether a product follows them is up to its vendor; to keep a bot out, block it.");
    }
  });

  it("the training group's line, with the vendors' dates", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const t = (body, path = PATH) => usagePrefsText(readUsagePrefs(file(body), path)).training;
    const NOTE = "Microsoft says Bing honours this group from 1 February 2027; Google says it intends to support it in early 2027.";
    expect(t("User-agent: __usage_ai-training\nDisallow: /\n")).toEqual({ title: "Training preference (User-agent: __usage_ai-training)", value: "not wanted for this page", rule: "Disallow: /", note: NOTE });
    expect(t("User-agent: __usage_ai-training\nAllow: /\n")).toMatchObject({ value: "wanted for this page", rule: "Allow: /" });
    expect(t("User-agent: __usage_ai-training\nDisallow: /private/\n")).toMatchObject({ value: "no rule in the group matches this page", rule: null });
  });

  it("empty states: robots.txt unread, none, nothing found", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    expect(usagePrefsText(readUsagePrefs(null, PATH))).toMatchObject({ empty: "robots.txt couldn't be read, so its usage preferences are unknown.", signals: [], training: null, footer: null });
    expect(usagePrefsText(readUsagePrefs({ ok: false, status: 404 }, PATH))).toMatchObject({ empty: "There is no robots.txt, so it states no usage preferences.", footer: null });
    expect(usagePrefsText(readUsagePrefs(file("User-agent: *\nDisallow: /\n"), PATH)))
      .toMatchObject({ empty: "No Content-Signal lines and no __usage_ai-training group in robots.txt.", signals: [], training: null, footer: null });
    // Only the training group: not empty, and the closing note is there.
    expect(usagePrefsText(readUsagePrefs(file("User-agent: __usage_ai-training\nDisallow: /\n"), PATH)))
      .toMatchObject({ empty: null, signals: [], training: { value: "not wanted for this page" }, footer: "These are requests. Whether a product follows them is up to its vendor; to keep a bot out, block it." });
    // Over the cap, the sentence speaks only of the part Needle read.
    expect(usagePrefsText(readUsagePrefs(file(`User-agent: *\n${"Crawl-delay: 1\n".repeat(201)}Content-signal: search=no\n`), PATH)))
      .toMatchObject({ empty: "No Content-Signal lines in the part Needle read, and no __usage_ai-training group.", signals: [], footer: null });
  });
});

describe("hostile files: capped and kept as text, checked by counts", () => {
  it("100,000 Content-signal lines: 200 kept, 5 shown", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const p = readUsagePrefs(file(`User-agent: *\n${"Content-signal: search=no, ai-train=no\n".repeat(100000)}`), PATH);
    expect(p.signals).toHaveLength(5);
    expect(p.signalsTotal).toBe(200);
    expect(p.linesCut).toBe(true);
    expect(usagePrefsText(p).more).toBe("195 more Content-Signal lines are not shown.");
  });

  it("a 10,000-character line is cut to 300 characters and read as unknown", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const p = readUsagePrefs(file(`User-agent: *\nContent-signal: search=yes, ai-train=no, ${"k".repeat(10000)}=no\n`), PATH);
    const [s] = p.signals;
    expect([...s.raw].length).toBeLessThanOrEqual(300);
    expect(s.ok).toBe(false);
    expect(usagePrefsText(p).signals[0].unreadable).toBe("This line is longer than 300 characters; Needle read only its start, so its signals are unknown.");
  });

  it("a cut line whose first 300 characters read as valid pairs is still unknown: Needle read only part of it", async () => {
    const { readUsagePrefs, parseContentSignal } = await prefsLib();
    // Exactly 300 characters that parse on their own, then more valid pairs.
    const head = `search=yes, ai-train=no, ${"x".repeat(300 - 28)}=no`;
    expect([...head]).toHaveLength(300);
    expect(parseContentSignal(head)).toMatchObject({ ok: true, values: { search: "yes", "ai-train": "no" } });
    const line = `${head}, ${"a=no, ".repeat(60)}ai-input=yes`;
    expect(parseContentSignal(line).ok).toBe(true);
    const [s] = readUsagePrefs(file(`User-agent: *\nContent-signal: ${line}\n`), PATH).signals;
    expect(s.cut).toBe(true);
    expect(s.ok).toBe(false);
    expect(s.values).toEqual({ search: "unknown", "ai-input": "unknown", "ai-train": "unknown" });
  });

  it("control and bidi characters in a Content-Signal line are shown escaped", async () => {
    const { readUsagePrefs } = await prefsLib();
    const [s] = readUsagePrefs(file("User-agent: *\nContent-signal: search=yes‮, ai-train=no\u0001x\n"), PATH).signals;
    for (const ch of ["‮", "\u0001"]) expect(s.raw.includes(ch)).toBe(false);
    expect(s.raw).toBe("search=yes%E2%80%AE, ai-train=no%01x");
    expect(s.ok).toBe(false);
  });

  it("agent names and rules: controls escaped, cut, at most 5 names shown", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const names = Array.from({ length: 40 }, (_, i) => `Bot${i}`).join("\nUser-agent: ");
    const p = readUsagePrefs(file(`User-agent: \u202Eevil\nUser-agent: ${names}\nContent-signal: search=no\nDisallow: /x\n\nUser-agent: __usage_ai-training\nDisallow: /\u202E${"r".repeat(500)}\nDisallow: /\n`), `/\u202Er${"r".repeat(600)}`);
    const t = usagePrefsText(p);
    expect(t.signals[0].title).toBe("Content-Signal (Cloudflare), in the group for %E2%80%AEevil, Bot0, Bot1, Bot2, Bot3 and 36 more");
    expect(t.signals[0].title).not.toMatch(/\u202E/);
    expect(t.training.rule.startsWith("Disallow: /%E2%80%AErrr")).toBe(true);
    expect([...t.training.rule].length).toBeLessThanOrEqual(200);
    expect(t.training.rule).not.toMatch(/\u202E/);
  });
});

describe("information only: Needle reads the preferences, and they change no score, finding or verdict", () => {
  const WITHOUT = "User-agent: *\nDisallow: /checkout/\n\nUser-agent: GPTBot\nDisallow: /\n";
  // The same rules with Content-Signal lines in both groups: every crawler's verdict stays the same.
  const WITH = "User-agent: *\nContent-signal: search=no, ai-input=no, ai-train=no\nDisallow: /checkout/\n\nUser-agent: GPTBot\nContent-signal: ai-train=no\nDisallow: /\n";
  // The demo page (dev/preview/fixtures/riverside.json), whose path is PATH.
  const onpage = FX.onpage;
  /** What the AI tab and Fix this first get from one robots.txt, as loadGEO and renderFindings compute them. */
  const outcome = async (text) => {
    const { aiProductVerdicts } = await import("../lib/ai-verdict.js");
    const robotsTxt = { ...file(text), sitemaps: [], pathAllowed: isAllowedByRobots(text, PATH, "googlebot"), bingAllowed: isAllowedByRobots(text, PATH, "bingbot", "msnbot") };
    const tech = { status: 200, finalUrl: onpage.url, redirected: false, headers: {}, robotsTxt, sitemap: { ok: true }, raw: { robots: "", canonical: "", wordCount: 600, challenge: false } };
    const aiAccess = analyzeAIAccess(robotsTxt, PATH);
    const eeat = analyzeEEAT(onpage);
    const citability = analyzeCitability(onpage);
    const score = aiReadinessScore(aiAccess, eeat, citability);
    const now = new Date(2026, 11, 7, 12);
    const findings = collectFindings({ onpage, tech, geo: { aiAccess, eeat, citability, score, robotsKnown: true }, now }).map((f) => `${f.id}: ${f.title}`);
    // As renderAiProducts passes them: the verdicts get the preferences loadGEO read.
    const v = aiProductVerdicts({ onpage, tech, aiAccess, path: PATH, prefs: (await prefsLib()).readUsagePrefs(file(text), PATH), now });
    return { bots: aiAccess.bots, score, findings, verdicts: v.products.map((p) => [p.id, p.status, p.reasons.map((r) => r.text)]) };
  };

  it("the file with the lines states preferences Needle reads", async () => {
    const { readUsagePrefs } = await prefsLib();
    const p = readUsagePrefs(file(WITH), PATH);
    expect(p.signals.map((s) => s.values)).toEqual([{ search: "no", "ai-input": "no", "ai-train": "no" }, { "ai-train": "no" }]);
    expect(readUsagePrefs(file(WITHOUT), PATH).signals).toEqual([]);
  });

  it("the bots, the AI score, the findings and the product verdicts are the same with and without them", async () => {
    const { readUsagePrefs } = await prefsLib();
    expect(readUsagePrefs(file(WITH), PATH).signals).toHaveLength(2);
    const [a, b] = [await outcome(WITH), await outcome(WITHOUT)];
    expect(a.bots).toEqual(b.bots);
    expect(a.score).toEqual(b.score);
    expect(a.findings).toEqual(b.findings);
    expect(a.verdicts).toEqual(b.verdicts);
    // The comparison can fail: a file whose rules do change gives another outcome.
    const c = await outcome("User-agent: *\nDisallow: /checkout/\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: OAI-SearchBot\nDisallow: /\n");
    expect(c.score).not.toEqual(b.score);
  });
});

describe("aiProductVerdicts reads the training preference from the prefs it is given", () => {
  it("the Gemini row follows prefs.training, the way loadGEO passes it", async () => {
    const { aiProductVerdicts } = await import("../lib/ai-verdict.js");
    const text = "User-agent: *\nAllow: /\n";
    const robotsTxt = { ...file(text), sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } };
    const tech = { status: 200, finalUrl: "https://e.com/", redirected: false, headers: {}, robotsTxt, raw: { robots: "", challenge: false } };
    const aiAccess = analyzeAIAccess(robotsTxt, PATH);
    const prefs = { state: "file", signals: [], signalsTotal: 0, linesCut: false, training: { stated: true, allowed: false, rule: "Disallow: /" } };
    const gemini = (args) => aiProductVerdicts({ onpage: { robots: "" }, tech, aiAccess, path: PATH, now: new Date(2026, 11, 7, 12), ...args }).products.find((p) => p.id === "gemini");
    expect(gemini({ prefs }).status).toBe("unknown");
    expect(gemini({ prefs }).reasons[0].text).toContain("__usage_ai-training group blocks the page (Disallow: /)");
    expect(gemini({}).status).toBe("may");
  });
});

describe("caps count characters, not UTF-16 units", () => {
  it("a value of astral characters is cut at 300 of them, and a long name of them is shown cut, with an ellipsis", async () => {
    const { readUsagePrefs, usagePrefsText } = await prefsLib();
    const astral = String.fromCodePoint(0x1F6B2); // two UTF-16 units each
    const [g] = parseRobots(`User-agent: ${astral.repeat(400)}\nContent-signal: search=${astral.repeat(400)}\n`, { extras: true });
    expect([...g.names[0]]).toHaveLength(300);
    expect(g.other[0].cut).toBe(true);
    const [exact] = parseRobots(`User-agent: *\nContent-signal: ${"x".repeat(296)}=no\n`, { extras: true });
    expect(exact.other[0]).toEqual({ key: "content-signal", val: `${"x".repeat(296)}=no` });
    const t = usagePrefsText(readUsagePrefs(file(`User-agent: ${astral.repeat(150)}\nContent-signal: search=no\n`), PATH));
    expect(t.signals[0].title.endsWith("…")).toBe(true);
    expect([...t.signals[0].title.replace("Content-Signal (Cloudflare), in the group for ", "")]).toHaveLength(100);
  });
});
