// Step 4 of 1.1.0, C1 "Can AI products use this page?" (notes/design-1.1.0/ai-verdict.md 1.1, 2, 3, 4.1),
// with the review's corrections for C1: Gemini and the shared training token (2), Amazon's condition (9),
// Apple's applebot header scope and none (12), the test fixes (13), data-nosnippet and max-snippet wording
// (19), and its scope cut (no canonical or redirect rows; the JavaScript rows come with step 7).
// PLAN's defaults: a blocked PerplexityBot or Applebot is "limited", with the vendor's words.
// The new modules are loaded inside each test, so on a tree without them each test fails on its own.
// Dates are local (new Date(y, m, d, h)): Bing's rules switch on local calendar days.
import { describe, it, expect } from "vitest";
import { isAllowedByRobots } from "../lib/robots.js";
import { analyzeAIAccess, aiReadinessScore } from "../lib/geo.js";
import * as pc from "../lib/popup-compute.js";

const verdictLib = () => import("../lib/ai-verdict.js");
const botsLib = () => import("../lib/ai-bots.js");
const labelsLib = () => import("../lib/labels.js");

const day = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const DEC7 = day(2026, 12, 7);
const JAN31 = day(2027, 1, 31);
const FEB1 = day(2027, 2, 1);
const MAR2 = day(2027, 3, 2);

const URL_ = "https://e.com/page";
const PATH = "/page";
const ORDER = ["Google AI Overviews and AI Mode", "Gemini apps", "ChatGPT search", "Claude", "Perplexity", "Microsoft Copilot",
  "Apple (Siri, Spotlight, Safari)", "Meta AI", "DuckDuckGo DuckAssist", "Amazon (Alexa)"];
const IDS = ["google", "gemini", "chatgpt", "claude", "perplexity", "copilot", "apple", "meta", "duckduckgo", "amazon"];
const SERVER_FAILED = "The server check failed, so the HTTP status, X-Robots-Tag and robots.txt are unknown.";

/** tech as analyzeTechnical leaves it: robots.txt read for Googlebot and Bingbot from its text. */
function techFor(text = "User-agent: *\nDisallow: /checkout/\n", over = {}) {
  const robotsTxt = { ok: true, status: 200, text, sitemaps: [],
    pathAllowed: isAllowedByRobots(text, PATH, "googlebot"), bingAllowed: isAllowedByRobots(text, PATH, "bingbot", "msnbot") };
  return { status: 200, finalUrl: URL_, redirected: false, headers: {}, robotsTxt, sitemap: { ok: true },
    raw: { robots: "", canonical: "", wordCount: 600, challenge: false }, ...over };
}
/** robots.txt that couldn't be read: as readRobots and analyzeTechnical leave it. */
const unreadRobots = (status) => ({ ok: false, status, sitemaps: [], pathAllowed: null, bingAllowed: null, ...(status ? {} : { error: "Could not fetch robots.txt" }) });
const page = (over = {}) => ({ url: URL_, canonical: URL_, robots: "", dataNosnippetCount: 0, ...over });

/** The verdicts as loadGEO computes them: the AI bots from robots.txt only when it was read. */
async function verdicts({ text, onpage = {}, tech, now = DEC7 } = {}) {
  const { aiProductVerdicts } = await verdictLib();
  const t = tech === undefined ? techFor(text) : tech;
  const aiAccess = analyzeAIAccess(t?.robotsTxt?.ok ? t.robotsTxt : null, PATH);
  return aiProductVerdicts({ onpage: page(onpage), tech: t, aiAccess, path: PATH, now });
}
const row = (v, id) => v.products.find((p) => p.id === id);
const texts = (p) => p.reasons.map((r) => r.text);
const blockOnly = (ua) => `User-agent: ${ua}\nDisallow: /\n\nUser-agent: *\nAllow: /\n`;
const RANK = { out: 0, unknown: 1, limited: 2, may: 3 };
const worstFirst = (reasons) => [...reasons].sort((a, b) => RANK[a.status] - RANK[b.status]);

describe("lib/ai-bots.js: the AI bot list, moved out of lib/geo.js, with two user fetchers", () => {
  it("has 20 bots: Meta-ExternalFetcher and Amzn-User are user fetches that cost no points", async () => {
    const { AI_BOTS, keepsOutOfAnswers } = await botsLib();
    const geo = await import("../lib/geo.js");
    expect(AI_BOTS).toHaveLength(20);
    expect(new Set(AI_BOTS.map((b) => b.ua.toLowerCase())).size).toBe(20);
    for (const ua of ["Meta-ExternalFetcher", "Amzn-User"]) {
      const bot = AI_BOTS.find((b) => b.ua === ua);
      expect(bot, ua).toMatchObject({ kind: "user" });
      expect(keepsOutOfAnswers(bot), ua).toBe(false);
    }
    // lib/geo.js gives the same list and rule, so today's imports keep working.
    expect(geo.AI_BOTS).toBe(AI_BOTS);
    expect(geo.keepsOutOfAnswers).toBe(keepsOutOfAnswers);
  });

  it("dates the list: AI_LIST_CHECKED is a real calendar day, not in the future", async () => {
    const { AI_LIST_CHECKED } = await botsLib();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(AI_LIST_CHECKED);
    expect(m).not.toBeNull();
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([+m[1], +m[2], +m[3]]);
    expect(d.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("carries, for each bot C1 reads, what a block does in the vendor's words; and what user fetchers do with robots.txt", async () => {
    const { AI_BOTS } = await botsLib();
    const bot = (ua) => AI_BOTS.find((b) => b.ua === ua);
    const EFFECT = { "OAI-SearchBot": "out", "Claude-User": "out", "Claude-SearchBot": "less", PerplexityBot: "less", "Google-Extended": "out",
      Applebot: "less", "Meta-WebIndexer": "less", DuckAssistBot: "out", "Amzn-SearchBot": "out" };
    for (const [ua, effect] of Object.entries(EFFECT)) {
      expect(bot(ua).blocked?.effect, ua).toBe(effect);
      expect(bot(ua).blocked?.quote, ua).toMatch(/\S{3,}/);
    }
    for (const ua of ["ChatGPT-User", "Perplexity-User", "Meta-ExternalFetcher", "Amzn-User"]) expect(bot(ua).ignoresRobots, ua).toMatch(/robots\.txt/);
    // Anthropic says its bots follow robots.txt.
    expect(bot("Claude-User").ignoresRobots).toBeUndefined();
  });
});

describe("The move changes no score: the AI readiness score and the bot verdicts against the old 18-bot list", () => {
  // lib/geo.js AI_BOTS at 32a9914, reduced to what the score and the matching read.
  const OLD = [["OAI-SearchBot", "search"], ["ChatGPT-User", "user"], ["GPTBot", "training"], ["Claude-SearchBot", "search"],
    ["Claude-User", "user", true], ["ClaudeBot", "training"], ["PerplexityBot", "search"], ["Perplexity-User", "user"],
    ["Google-Extended", "control"], ["Applebot", "search", false, "googlebot"], ["Applebot-Extended", "training"], ["Amzn-SearchBot", "search"],
    ["Amazonbot", "training"], ["Meta-WebIndexer", "search"], ["Meta-ExternalAgent", "training"], ["DuckAssistBot", "search"],
    ["CCBot", "training"], ["Bytespider", "training"]].map(([ua, kind, honoursRobots = false, fallback = null]) => ({ ua, kind, honoursRobots, fallback }));
  const oldBlockedSearch = (text) => OLD.filter((b) => isAllowedByRobots(text, PATH, b.ua, b.fallback).allowed === false && (b.kind === "search" || b.honoursRobots)).length;

  it("gives the same score and the same verdicts on every robots.txt variant", async () => {
    const { AI_BOTS } = await botsLib();
    const variants = ["", "User-agent: *\nDisallow: /\n", "User-agent: *\nDisallow: /checkout/\n\nUser-agent: GPTBot\nDisallow: /\n",
      "User-agent: Googlebot\nDisallow: /page\n", "# BEGIN Cloudflare Managed content\nUser-agent: *\nContent-signal: search=yes, ai-train=no\nAllow: /\n",
      ...AI_BOTS.map((b) => blockOnly(b.ua)), ...OLD.map((b) => `User-agent: *\nDisallow: /\n\nUser-agent: ${b.ua}\nAllow: /\n`)];
    for (const text of variants) {
      const access = analyzeAIAccess({ text }, PATH);
      expect(access.blockedSearchCount, text).toBe(oldBlockedSearch(text));
      expect(aiReadinessScore(access, [], []), text).toEqual(aiReadinessScore({ blockedSearchCount: oldBlockedSearch(text) }, [], []));
      for (const b of OLD) {
        const now = access.bots.find((x) => x.ua === b.ua);
        const then = isAllowedByRobots(text, PATH, b.ua, b.fallback);
        expect([now.allowed, now.rule], `${b.ua} in ${JSON.stringify(text)}`).toEqual([then.allowed, then.rule]);
      }
    }
  });
});

describe("aiProductVerdicts: ten products in a fixed order, with counts", () => {
  it("lists the ten products in the spec's order, each with a status, a reason and its sources", async () => {
    const v = await verdicts();
    expect(v.products.map((p) => p.name)).toEqual(ORDER);
    expect(v.products.map((p) => p.id)).toEqual(IDS);
    for (const p of v.products) {
      expect(["may", "limited", "out", "unknown"], p.id).toContain(p.status);
      expect(p.reasons.length, p.id).toBeGreaterThan(0);
      expect(p.reasons[0].status, p.id).toBe(p.status);
      expect(p.docs.length, p.id).toBeGreaterThan(0);
      // Vendor pages only, never the audited page's address.
      for (const d of p.docs) {
        expect(d.url, p.id).toMatch(/^https:\/\//);
        expect(new URL(d.url).hostname, p.id).not.toBe("e.com");
        expect(d.url, p.id).not.toContain(encodeURIComponent(URL_));
        expect(d.label, p.id).toMatch(/\S/);
      }
    }
    expect(v.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("counts add up to ten", async () => {
    for (const text of ["", "User-agent: *\nDisallow: /\n", blockOnly("Claude-SearchBot")]) {
      const v = await verdicts({ text });
      const c = v.counts;
      expect(c.may + c.limited + c.out + c.unknown, text).toBe(10);
      for (const s of ["may", "limited", "out", "unknown"]) expect(c[s], `${s} in ${text}`).toBe(v.products.filter((p) => p.status === s).length);
    }
  });

  it("lists every reason worst first: kept out, unknown, limited", async () => {
    const tech = techFor(blockOnly("Claude-SearchBot"), { status: 0 });
    const v = await verdicts({ tech, onpage: { robots: "nosnippet" } });
    const google = row(v, "google");
    expect(google.status).toBe("out");
    expect(google.reasons.map((r) => r.status)).toEqual(["out", "unknown"]);
  });
});

describe("Google AI Overviews and AI Mode", () => {
  const SC_NOTE = "Not visible from here: the Search generative AI control in Search Console.";

  it("may use: no noindex, Googlebot allowed, snippets allowed; the Search Console note is always there", async () => {
    const google = row(await verdicts(), "google");
    expect(google.status).toBe("may");
    // Not "Indexable": a canonical elsewhere or a redirect may still keep this address out (review, step 4).
    expect(texts(google)).toEqual(["No noindex, Googlebot allowed, snippets allowed."]);
    expect(google.notes).toContain(SC_NOTE);
    const out = row(await verdicts({ onpage: { robots: "noindex" } }), "google");
    expect(out.notes).toContain(SC_NOTE);
  });

  it("kept out by noindex in the meta tag, the header, or the server HTML that JavaScript removes; googlebot's own counts", async () => {
    expect(row(await verdicts({ onpage: { robots: "noindex" } }), "google")).toMatchObject({ status: "out", reasons: [{ status: "out", text: "noindex in the robots meta tag." }] });
    expect(row(await verdicts({ onpage: { robots: "googlebot: none" } }), "google").status).toBe("out");
    expect(texts(row(await verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": "noindex" } }) }), "google"))).toContain("noindex in the X-Robots-Tag header.");
    const served = techFor(undefined, { raw: { robots: "noindex", canonical: "", wordCount: 600, challenge: false } });
    expect(texts(row(await verdicts({ tech: served }), "google"))).toContain("noindex in the server HTML (JavaScript removes it, but Google may never run it).");
    // After a redirect or on a bot wall the server sent another document.
    expect(row(await verdicts({ tech: { ...served, redirected: true } }), "google").status).toBe("may");
    expect(row(await verdicts({ tech: { ...served, raw: { ...served.raw, challenge: true } } }), "google").status).toBe("may");
  });

  it("a passed unavailable_after date keeps the page out, said as such", async () => {
    const google = row(await verdicts({ onpage: { robots: "unavailable_after: 2026-01-01" } }), "google");
    expect(google.status).toBe("out");
    expect(texts(google)).toEqual(["The unavailable_after date in the robots meta tag has passed."]);
  });

  it("a noindex for Bing only doesn't keep the page out of Google", async () => {
    for (const robots of ["bingbot: noindex", "msnbot: noindex"]) expect(row(await verdicts({ onpage: { robots } }), "google").status, robots).toBe("may");
  });

  it("kept out by robots.txt, with the rule", async () => {
    const google = row(await verdicts({ text: "User-agent: Googlebot\nDisallow: /pa\n" }), "google");
    expect(google.status).toBe("out");
    expect(texts(google)).toContain("robots.txt blocks Googlebot (Disallow: /pa).");
  });

  it("nosnippet and max-snippet:0 keep it out; max-snippet under 100 is limited, as Needle's own threshold; -1 and 150 may use", async () => {
    expect(row(await verdicts({ onpage: { robots: "nosnippet" } }), "google")).toMatchObject({ status: "out",
      reasons: [{ status: "out", text: "nosnippet: Google won't use the content as a direct input for AI Overviews and AI Mode." }] });
    expect(texts(row(await verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": "max-snippet:0" } }) }), "google")))
      .toEqual(["max-snippet:0 works as nosnippet: Google won't use the content as a direct input for AI Overviews and AI Mode."]);
    const fifty = row(await verdicts({ onpage: { robots: "max-snippet:50" } }), "google");
    expect(fifty.status).toBe("limited");
    expect(texts(fifty)[0]).toMatch(/^max-snippet:50 limits how much Google may use as a direct input\. /);
    expect(texts(fifty)[0]).toContain("Needle's own threshold");
    expect(row(await verdicts({ onpage: { robots: "max-snippet:-1" } }), "google").status).toBe("may");
    const wide = row(await verdicts({ onpage: { robots: "max-snippet:150" } }), "google");
    expect(wide.status).toBe("may");
    // Google: any max-snippet limits what AI features may use; under 100 is only Needle's line.
    expect(wide.notes.some((n) => n.startsWith("max-snippet:150 also limits how much Google may use as a direct input.") && n.includes("Needle's own threshold"))).toBe(true);
    // A rule for another crawler doesn't count.
    expect(row(await verdicts({ onpage: { robots: "bingbot: nosnippet" } }), "google").status).toBe("may");
  });

  it("data-nosnippet: limited, with the count and what it leaves out", async () => {
    expect(texts(row(await verdicts({ onpage: { dataNosnippetCount: 3 } }), "google"))).toEqual(["3 passages marked data-nosnippet are left out of snippets and AI Overviews."]);
    const one = row(await verdicts({ onpage: { dataNosnippetCount: 1 } }), "google");
    expect(one).toMatchObject({ status: "limited", reasons: [{ status: "limited", text: "1 passage marked data-nosnippet is left out of snippets and AI Overviews." }] });
  });

  it("no canonical or redirect rows: they say which address Google shows, not whether AI may use the page (review scope 2)", async () => {
    const canonical = row(await verdicts({ onpage: { canonical: "https://e.com/other" } }), "google");
    const redirected = row(await verdicts({ tech: techFor(undefined, { redirected: true, finalUrl: "https://e.com/other" }) }), "google");
    for (const google of [canonical, redirected]) {
      expect(google.status).toBe("may");
      // The verdict card says "Canonical points elsewhere" or "Redirected": this row doesn't claim the page is indexable.
      expect(texts(google).join(" ")).not.toMatch(/indexable/i);
    }
  });

  it("the server's own rules: the smallest max-snippet counts, 100 is no limit yet, and a passed unavailable_after in the header keeps it out", async () => {
    const both = row(await verdicts({ onpage: { robots: "max-snippet:50" }, tech: techFor(undefined, { headers: { "x-robots-tag": "max-snippet:150" } }) }), "google");
    expect(both.status).toBe("limited");
    expect(texts(both)[0]).toMatch(/^max-snippet:50 limits/);
    const hundred = row(await verdicts({ onpage: { robots: "max-snippet:100" } }), "google");
    expect(hundred.status).toBe("may");
    expect(hundred.notes.some((n) => n.startsWith("max-snippet:100 also limits"))).toBe(true);
    const header = row(await verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": "unavailable_after: 2026-01-01" } }) }), "google");
    expect(header).toMatchObject({ status: "out", reasons: [{ status: "out", text: "The unavailable_after date in the X-Robots-Tag header has passed." }] });
  });

  it("a noindex in the meta tag and in the server HTML is one reason; the server HTML counts only for a 2xx answer", async () => {
    const served = { robots: "noindex", canonical: "", wordCount: 600, challenge: false };
    expect(texts(row(await verdicts({ onpage: { robots: "noindex" }, tech: techFor(undefined, { raw: served }) }), "google"))).toEqual(["noindex in the robots meta tag."]);
    // A 404 page's HTML is not the page: the server reason comes first, alone.
    expect(texts(row(await verdicts({ tech: techFor(undefined, { status: 404, raw: served }) }), "google"))).toEqual(["The page answers HTTP 404."]);
  });

  it("lists the server's reason before the page's own among reasons of one kind", async () => {
    expect(texts(row(await verdicts({ onpage: { robots: "noindex" }, tech: techFor(undefined, { status: 404 }) }), "google")))
      .toEqual(["The page answers HTTP 404.", "noindex in the robots meta tag."]);
  });

  it("unknown when the server check failed or robots.txt answered 503; a noindex meta tag still keeps it out without the server", async () => {
    const failed = row(await verdicts({ tech: null }), "google");
    expect(failed).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: SERVER_FAILED }] });
    // 429 and 5xx: crawlers stay away, so nothing is known (a 429 is not a 4xx "no rules").
    for (const code of [429, 503]) {
      const unread = row(await verdicts({ tech: techFor(undefined, { robotsTxt: unreadRobots(code) }) }), "google");
      expect(unread, String(code)).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: `robots.txt couldn't be read (HTTP ${code}), so Needle doesn't know whether Googlebot may read the page.` }] });
    }
    expect(texts(row(await verdicts({ tech: techFor(undefined, { robotsTxt: unreadRobots(0) }) }), "google")))
      .toEqual(["robots.txt couldn't be read, so Needle doesn't know whether Googlebot may read the page."]);
    const meta = row(await verdicts({ tech: null, onpage: { robots: "noindex" } }), "google");
    expect(meta.status).toBe("out");
    expect(texts(meta)).toEqual(["noindex in the robots meta tag.", SERVER_FAILED]);
    // A missing robots.txt (404) allows everything.
    expect(row(await verdicts({ tech: techFor(undefined, { robotsTxt: { ...unreadRobots(404), pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } } }) }), "google").status).toBe("may");
  });
});

describe("Gemini apps", () => {
  const TRAINING = "User-agent: __usage_ai-training\nDisallow: /\n\nUser-agent: *\nAllow: /\n";

  it("Google-Extended blocked: kept out, with the rule", async () => {
    const gemini = row(await verdicts({ text: blockOnly("Google-Extended") }), "gemini");
    expect(gemini.status).toBe("out");
    expect(texts(gemini)).toEqual(["robots.txt blocks Google-Extended (Disallow: /): Google won't use the site to train or ground Gemini apps."]);
  });

  it("inherits Google's indexing outs, but not its snippet limits", async () => {
    const noindex = row(await verdicts({ onpage: { robots: "noindex" } }), "gemini");
    expect(noindex.status).toBe("out");
    expect(texts(noindex)).toEqual(["Gemini apps draw on Google's Search index: noindex in the robots meta tag."]);
    expect(texts(row(await verdicts({ onpage: { robots: "unavailable_after: 2026-01-01" } }), "gemini")))
      .toEqual(["Gemini apps draw on Google's Search index: the unavailable_after date in the robots meta tag has passed."]);
    expect(texts(row(await verdicts({ text: "User-agent: Googlebot\nDisallow: /\n\nUser-agent: Google-Extended\nAllow: /\n" }), "gemini")))
      .toEqual(["Gemini apps draw on Google's Search index: robots.txt blocks Googlebot (Disallow: /)."]);
    for (const robots of ["nosnippet", "max-snippet:20"]) expect(row(await verdicts({ onpage: { robots } }), "gemini").status, robots).toBe("may");
    expect(row(await verdicts({ onpage: { dataNosnippetCount: 4 } }), "gemini").status).toBe("may");
  });

  it("unknown when the __usage_ai-training group disallows the page and Google-Extended isn't named (review correction 2)", async () => {
    const gemini = row(await verdicts({ text: TRAINING }), "gemini");
    expect(gemini.status).not.toBe("may");
    expect(gemini.status).toBe("unknown");
    expect(texts(gemini)[0]).toContain("__usage_ai-training");
    expect(texts(gemini)[0]).toContain("Disallow: /");
    expect(texts(gemini)[0]).toContain('"specifically allow Google-Extended');
    // A site that names Google-Extended and allows it: Google's condition is met.
    expect(row(await verdicts({ text: `${TRAINING}\nUser-agent: Google-Extended\nAllow: /\n` }), "gemini").status).toBe("may");
    // The training group allows this page: no question.
    expect(row(await verdicts({ text: "User-agent: __usage_ai-training\nDisallow: /private/\n" }), "gemini").status).toBe("may");
    // The group is read for this page's path, not the site's root.
    expect(row(await verdicts({ text: "User-agent: __usage_ai-training\nDisallow: /page\n" }), "gemini").status).toBe("unknown");
    expect(row(await verdicts({ text: "User-agent: __usage_ai-training\nDisallow: /other\n" }), "gemini").status).toBe("may");
  });

  it("a * group that blocks everything is no training preference, but it blocks Google-Extended", async () => {
    const gemini = row(await verdicts({ text: "User-agent: *\nDisallow: /\n" }), "gemini");
    expect(gemini.status).toBe("out");
    expect(texts(gemini).some((t) => t.includes("__usage_ai-training"))).toBe(false);
    // Blocked already: no note about naming Google-Extended.
    expect(gemini.notes.some((n) => n.includes("doesn't name Google-Extended"))).toBe(false);
  });

  it("notes when robots.txt doesn't name Google-Extended, and says nothing when it does", async () => {
    const named = row(await verdicts({ text: "User-agent: Google-Extended\nAllow: /\n" }), "gemini");
    expect(named).toMatchObject({ status: "may", reasons: [{ status: "may", text: "Google-Extended is allowed, and nothing here keeps the page out of Google's index." }] });
    expect(named.notes.some((n) => n.includes("doesn't name Google-Extended"))).toBe(false);
    const unnamed = row(await verdicts(), "gemini");
    expect(unnamed.notes.some((n) => n.startsWith("robots.txt doesn't name Google-Extended.") && n.includes('"specifically allow Google-Extended'))).toBe(true);
  });

  it("with no robots.txt (a 4xx answer), the note says there is none, rather than that it doesn't name Google-Extended", async () => {
    const none = { ...unreadRobots(404), pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } };
    const gemini = row(await verdicts({ tech: techFor(undefined, { robotsTxt: none }) }), "gemini");
    expect(gemini.status).toBe("may");
    expect(gemini.notes).toEqual(['There is no robots.txt, so nothing names Google-Extended. Google: sites that "specifically allow Google-Extended are eligible to appear in responses" in Gemini apps.']);
  });
});

describe("ChatGPT search, Claude, Perplexity, Meta AI, DuckDuckGo DuckAssist: the vendor's own search bot", () => {
  it("ChatGPT: OAI-SearchBot blocked keeps it out, with OpenAI's words; GPTBot alone doesn't; the ChatGPT-User note is always there", async () => {
    const out = row(await verdicts({ text: blockOnly("OAI-SearchBot") }), "chatgpt");
    expect(out.status).toBe("out");
    expect(texts(out)).toEqual(['robots.txt blocks OAI-SearchBot (Disallow: /). OpenAI: opted-out sites "will not be shown in ChatGPT search answers"; they can still appear as navigational links.']);
    const training = row(await verdicts({ text: blockOnly("GPTBot") }), "chatgpt");
    expect(training.status).toBe("may");
    for (const p of [out, training]) expect(p.notes).toContain('ChatGPT-User fetches pages a user asks for; OpenAI says robots.txt "may not apply".');
  });

  it("Claude: Claude-User blocked keeps it out; Claude-SearchBot alone limits it; ClaudeBot alone doesn't count", async () => {
    const user = row(await verdicts({ text: blockOnly("Claude-User") }), "claude");
    expect(user.status).toBe("out");
    expect(texts(user)).toEqual(['robots.txt blocks Claude-User (Disallow: /). Anthropic: this "prevents our system from retrieving your content in response to a user query".']);
    const search = row(await verdicts({ text: blockOnly("Claude-SearchBot") }), "claude");
    expect(search.status).toBe("limited");
    expect(texts(search)).toEqual(['robots.txt blocks Claude-SearchBot (Disallow: /). Anthropic: this "may reduce your site\'s visibility" in its search results.']);
    expect(row(await verdicts({ text: blockOnly("ClaudeBot") }), "claude").status).toBe("may");
    // Both: kept out, and both reasons, worst first.
    const both = row(await verdicts({ text: "User-agent: Claude-User\nUser-agent: Claude-SearchBot\nDisallow: /\n" }), "claude");
    expect(both.reasons.map((r) => r.status)).toEqual(["out", "limited"]);
  });

  it("Perplexity, Meta AI: limited, with the vendor's words and the user-fetcher note", async () => {
    const pplx = row(await verdicts({ text: blockOnly("PerplexityBot") }), "perplexity");
    expect(pplx.status).toBe("limited");
    expect(texts(pplx)).toEqual(['robots.txt blocks PerplexityBot (Disallow: /). Perplexity: allow it "to ensure your site appears in search results".']);
    expect(pplx.notes).toContain('Perplexity-User fetches pages a user asks for and "generally ignores robots.txt rules".');
    const meta = row(await verdicts({ text: blockOnly("Meta-WebIndexer") }), "meta");
    expect(meta.status).toBe("limited");
    expect(texts(meta)).toEqual(['robots.txt blocks Meta-WebIndexer (Disallow: /). Meta: allowing it "helps us cite and link to your content in Meta\'s AI products".']);
    expect(meta.notes).toContain('Meta-ExternalFetcher fetches links a user asks for and "may bypass robots.txt".');
    // Their training crawlers don't count.
    expect(row(await verdicts({ text: blockOnly("Meta-ExternalAgent") }), "meta").status).toBe("may");
  });

  it("DuckDuckGo: DuckAssistBot blocked keeps it out", async () => {
    const ddg = row(await verdicts({ text: blockOnly("DuckAssistBot") }), "duckduckgo");
    expect(ddg.status).toBe("out");
    expect(texts(ddg)).toEqual(['robots.txt blocks DuckAssistBot (Disallow: /). DuckDuckGo: blocking it opts the site "out of being a potential source for AI-assisted answers"; changes take 72 hours.']);
  });

  it("each product names only its own bots: blocking one bot changes one row", async () => {
    const OWN = { "OAI-SearchBot": "chatgpt", "Claude-User": "claude", PerplexityBot: "perplexity", "Meta-WebIndexer": "meta", DuckAssistBot: "duckduckgo", "Google-Extended": "gemini" };
    for (const [ua, id] of Object.entries(OWN)) {
      const v = await verdicts({ text: blockOnly(ua) });
      expect(v.products.filter((p) => p.status !== "may").map((p) => p.id), ua).toEqual([id]);
    }
  });
});

describe("Apple (Siri, Spotlight, Safari)", () => {
  it("Applebot blocked: limited, with Apple's words; Googlebot's group applies when robots.txt doesn't name Applebot", async () => {
    const own = row(await verdicts({ text: blockOnly("Applebot") }), "apple");
    expect(own.status).toBe("limited");
    expect(texts(own)).toEqual(['robots.txt blocks Applebot (Disallow: /). Apple: "Enabling Applebot in robots.txt allows website content to appear in search results for Apple users."']);
    const viaGoogle = row(await verdicts({ text: "User-agent: Googlebot\nDisallow: /page\n\nUser-agent: *\nAllow: /\n" }), "apple");
    expect(viaGoogle.status).toBe("limited");
    expect(texts(viaGoogle)[0]).toContain("Googlebot's rules (Disallow: /page)");
    // Named itself, Applebot doesn't follow Googlebot.
    expect(row(await verdicts({ text: "User-agent: Googlebot\nDisallow: /\n\nUser-agent: Applebot\nAllow: /\n" }), "apple").status).toBe("may");
  });

  it("says \"through Googlebot's rules\" only when robots.txt names Googlebot and not Applebot", async () => {
    const OWN = 'robots.txt blocks Applebot (Disallow: /). Apple: "Enabling Applebot in robots.txt allows website content to appear in search results for Apple users."';
    // Only a * group: Applebot follows it as any crawler does, with no Googlebot group in play.
    expect(texts(row(await verdicts({ text: "User-agent: *\nDisallow: /\n" }), "apple"))).toEqual([OWN]);
    // Applebot named and blocked, Googlebot named and allowed: Applebot's own group decides.
    expect(texts(row(await verdicts({ text: "User-agent: Applebot\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n" }), "apple"))).toEqual([OWN]);
  });

  it("noindex for all crawlers, or for applebot in the X-Robots-Tag header, keeps it out; none counts as noindex (review correction 12)", async () => {
    const NOINDEX = "noindex: Apple won't show the page in Spotlight or Siri Suggestions.";
    for (const robots of ["noindex", "none"]) expect(row(await verdicts({ onpage: { robots } }), "apple"), robots).toMatchObject({ status: "out", reasons: [{ status: "out", text: NOINDEX }] });
    for (const header of ["applebot: noindex", "applebot: none", "noindex"]) {
      expect(row(await verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": header } }) }), "apple"), header).toMatchObject({ status: "out", reasons: [{ status: "out", text: NOINDEX }] });
    }
    // Another crawler's noindex isn't Apple's.
    for (const robots of ["googlebot: noindex", "bingbot: noindex"]) expect(row(await verdicts({ onpage: { robots } }), "apple").status, robots).toBe("may");
  });

  it("nosnippet for all crawlers or for applebot limits it; the Applebot-Extended note is always there", async () => {
    const NOSNIPPET = "nosnippet: Applebot won't generate a description or web answer for the page.";
    expect(row(await verdicts({ onpage: { robots: "nosnippet" } }), "apple")).toMatchObject({ status: "limited", reasons: [{ status: "limited", text: NOSNIPPET }] });
    expect(row(await verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": "applebot: nosnippet" } }) }), "apple").status).toBe("limited");
    expect(row(await verdicts({ onpage: { robots: "googlebot: nosnippet" } }), "apple").status).toBe("may");
    const apple = row(await verdicts({ text: blockOnly("Applebot-Extended") }), "apple");
    expect(apple.status).toBe("may");
    expect(apple.notes).toContain("Applebot-Extended only controls training: Apple says pages that block it can still be in search results.");
  });
});

describe("Amazon (Alexa): Amazon's own condition (review correction 9)", () => {
  const USER = 'Amzn-User answers user requests and "may not follow all robots.txt directives".';

  it("named and blocked: kept out, with Amazon's words", async () => {
    const amazon = row(await verdicts({ text: blockOnly("Amzn-SearchBot") }), "amazon");
    expect(amazon.status).toBe("out");
    expect(texts(amazon)).toEqual(['robots.txt blocks Amzn-SearchBot (Disallow: /). Amazon: allowing it makes content "eligible to appear in search experiences such as Alexa".']);
    expect(amazon.notes).toContain(USER);
  });

  it("not named, * blocks, and Googlebot or Bingbot is allowed: unknown, quoting Amazon", async () => {
    for (const named of ["Googlebot", "Bingbot"]) {
      const amazon = row(await verdicts({ text: `User-agent: ${named}\nAllow: /\n\nUser-agent: *\nDisallow: /\n` }), "amazon");
      expect(amazon.status, named).toBe("unknown");
      expect(texts(amazon)[0], named).toContain('"the robots.txt directives given to other search bots"');
    }
  });

  it("not named, and no search bot is allowed either: kept out", async () => {
    const amazon = row(await verdicts({ text: "User-agent: *\nDisallow: /\n" }), "amazon");
    expect(amazon.status).toBe("out");
  });

  it("not named and allowed: may use, with the note that says how Needle read it", async () => {
    const amazon = row(await verdicts(), "amazon");
    expect(amazon.status).toBe("may");
    expect(amazon.notes).toContain('robots.txt doesn\'t name Amzn-SearchBot. Amazon says it then follows "the robots.txt directives given to other search bots", without saying which, so Needle used the * group.');
    expect(amazon.notes).toContain(USER);
    expect(row(await verdicts({ text: "User-agent: Amzn-SearchBot\nAllow: /\n" }), "amazon").notes.some((n) => n.includes("doesn't name"))).toBe(false);
  });

  it("with no robots.txt, or no * group in it, the note doesn't say Needle used a * group", async () => {
    const none = { ...unreadRobots(404), pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } };
    const missing = row(await verdicts({ tech: techFor(undefined, { robotsTxt: none }) }), "amazon");
    expect(missing).toMatchObject({ status: "may", reasons: [{ status: "may", text: "Amzn-SearchBot is allowed." }] });
    expect(missing.notes).toEqual([USER]);
    const noStar = row(await verdicts({ text: "User-agent: Googlebot\nDisallow: /private/\n" }), "amazon");
    expect(noStar.status).toBe("may");
    expect(noStar.notes).toEqual(['robots.txt doesn\'t name Amzn-SearchBot and has no * group, so none of its rules apply. Amazon says Amzn-SearchBot then follows "the robots.txt directives given to other search bots", without saying which.', USER]);
  });

  it("Amzn-SearchBot too complex to check: unknown, naming it, and no note about how Needle read the file", async () => {
    const { aiProductVerdicts } = await verdictLib();
    const tech = techFor();
    const aiAccess = analyzeAIAccess(tech.robotsTxt, PATH);
    Object.assign(aiAccess.bots.find((b) => b.ua === "Amzn-SearchBot"), { allowed: null, rule: null, unchecked: true });
    const amazon = row(aiProductVerdicts({ onpage: page(), tech, aiAccess, path: PATH, now: DEC7 }), "amazon");
    expect(amazon).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: "robots.txt is too complex to check fully for Amzn-SearchBot." }] });
    expect(amazon.notes).toEqual([USER]);
  });
});

describe("Microsoft Copilot: the row is copilotUse's verdict (step 0), not a second reading", () => {
  const CASES = [
    ["allowed", "", {}, "", DEC7],
    ["Bingbot blocked", "User-agent: bingbot\nDisallow: /\n\nUser-agent: *\nAllow: /\n", {}, "", DEC7],
    ["msnbot group as fallback", "User-agent: msnbot\nDisallow: /pa\n", {}, "", DEC7],
    ["noarchive in December 2026", "", { robots: "noarchive" }, "", DEC7],
    ["noarchive on 2 March 2027", "", { robots: "noarchive" }, "", MAR2],
    ["nocache in the header, 1 February 2027", "", {}, "nocache", FEB1],
    ["ai-grounding on 31 January 2027", "", { robots: "bingbot: ai-grounding:disallow" }, "", JAN31],
    ["ai-grounding on 1 February 2027", "", { robots: "bingbot: ai-grounding:disallow" }, "", FEB1],
    ["msnbot ai-grounding: a note", "", { robots: "msnbot: ai-grounding:disallow" }, "", FEB1],
    ["Bing noindex", "", { robots: "bingbot: noindex" }, "", DEC7],
    ["training group with noarchive", "User-agent: __usage_ai-training\nDisallow: /\n", { robots: "noarchive" }, "", FEB1]
  ];
  it.each(CASES)("%s", async (_, text, onpage, header, now) => {
    const tech = techFor(text || undefined, { headers: header ? { "x-robots-tag": header } : {} });
    const copilot = row(await verdicts({ tech, onpage, now }), "copilot");
    const use = pc.copilotUse(onpage.robots || "", header, tech.robotsTxt, now);
    expect(copilot.status).toBe(use.status);
    // The same reasons, listed worst first as every row is.
    expect(copilot.reasons).toEqual(worstFirst(use.reasons.map(({ status, text: t }) => ({ status, text: t }))));
    expect(copilot.notes).toEqual(use.notes);
  });

  it("Bingbot unchecked or robots.txt unread: unknown; HTTP 404 keeps it out on top", async () => {
    const unchecked = techFor();
    unchecked.robotsTxt.bingAllowed = { allowed: null, rule: null, unchecked: true };
    expect(row(await verdicts({ tech: unchecked }), "copilot").status).toBe("unknown");
    expect(row(await verdicts({ tech: techFor(undefined, { robotsTxt: unreadRobots(503) }) }), "copilot").status).toBe("unknown");
    const gone = row(await verdicts({ tech: techFor(undefined, { status: 404 }) }), "copilot");
    expect(gone.status).toBe("out");
    expect(texts(gone)[0]).toBe("The page answers HTTP 404.");
  });

  it("server check failed: unknown, said once; a Bing noindex on the page still keeps it out", async () => {
    expect(row(await verdicts({ tech: null }), "copilot")).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: SERVER_FAILED }] });
    const out = row(await verdicts({ tech: null, onpage: { robots: "bingbot: noindex" } }), "copilot");
    expect(out.status).toBe("out");
    expect(texts(out)).toEqual(["noindex: Bing leaves the page out of its index.", SERVER_FAILED]);
  });
});

describe("Every product: the server's answer, and what Needle couldn't read", () => {
  it("HTTP 404 keeps all ten out", async () => {
    const v = await verdicts({ tech: techFor(undefined, { status: 404 }) });
    expect(v.products.map((p) => p.status)).toEqual(Array(10).fill("out"));
    for (const p of v.products) expect(texts(p), p.id).toContain("The page answers HTTP 404.");
    expect(v.counts).toEqual({ may: 0, limited: 0, out: 10, unknown: 0 });
  });

  it("server check failed: all ten unknown, said once each", async () => {
    // tech null (analyzeTechnical threw), and the shape the popup usually gets: status 0, no page, robots.txt unread.
    const failed = techFor(undefined, { status: 0, raw: null, fetchError: "Failed to fetch", robotsTxt: unreadRobots(0) });
    for (const tech of [null, failed]) {
      const v = await verdicts({ tech });
      expect(v.products.map((p) => p.status), String(tech)).toEqual(Array(10).fill("unknown"));
      for (const p of v.products) expect(texts(p), p.id).toEqual([SERVER_FAILED]);
    }
  });

  it("the page answered nothing but robots.txt was read: a block still shows, and the server reason doesn't say robots.txt", async () => {
    const v = await verdicts({ tech: techFor(blockOnly("OAI-SearchBot"), { status: 0, headers: {}, raw: null }) });
    const chatgpt = row(v, "chatgpt");
    expect(chatgpt.status).toBe("out");
    expect(texts(chatgpt)).toContain("The server check failed, so the HTTP status and X-Robots-Tag are unknown.");
  });

  it("robots.txt unread (429 or 503): every bot-based row is unknown and names its bot", async () => {
    for (const code of [429, 503]) {
      const v = await verdicts({ tech: techFor(undefined, { robotsTxt: unreadRobots(code) }) });
      const BOT = { google: "Googlebot", chatgpt: "OAI-SearchBot", claude: "Claude-SearchBot and Claude-User", perplexity: "PerplexityBot", apple: "Applebot", meta: "Meta-WebIndexer", duckduckgo: "DuckAssistBot", amazon: "Amzn-SearchBot",
        gemini: "Googlebot", copilot: "Bingbot" };
      for (const [id, bot] of Object.entries(BOT)) {
        const p = row(v, id);
        expect(p.status, `${id} ${code}`).toBe("unknown");
        expect(texts(p).join(" "), `${id} ${code}`).toContain(`robots.txt couldn't be read (HTTP ${code}), so Needle doesn't know whether ${bot} may read the page`);
      }
      expect(texts(row(v, "gemini"))).toEqual([`robots.txt couldn't be read (HTTP ${code}), so Needle doesn't know whether Googlebot may read the page and Google-Extended is allowed.`]);
    }
  });

  it("a bot robots.txt was too complex to check for: unknown, naming the bot", async () => {
    const { aiProductVerdicts } = await verdictLib();
    const tech = techFor();
    const aiAccess = analyzeAIAccess(tech.robotsTxt, PATH);
    for (const b of aiAccess.bots) if (["OAI-SearchBot", "Google-Extended"].includes(b.ua)) Object.assign(b, { allowed: null, rule: null, unchecked: true });
    const v = aiProductVerdicts({ onpage: page(), tech, aiAccess, path: PATH, now: DEC7 });
    expect(row(v, "chatgpt")).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: "robots.txt is too complex to check fully for OAI-SearchBot." }] });
    expect(texts(row(v, "gemini"))).toContain("robots.txt is too complex to check fully for Google-Extended.");
  });

  it("Googlebot or Bingbot too complex to check: Google, Gemini and Copilot say unknown, naming the bot (spec 4.1, test 16)", async () => {
    const tech = techFor();
    tech.robotsTxt.pathAllowed = { allowed: null, rule: null, unchecked: true };
    tech.robotsTxt.bingAllowed = { allowed: null, rule: null, unchecked: true };
    const v = await verdicts({ tech });
    expect(row(v, "google")).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: "robots.txt is too complex to check fully for Googlebot." }] });
    expect(row(v, "gemini")).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: "Gemini apps draw on Google's Search index: robots.txt is too complex to check fully for Googlebot." }] });
    expect(row(v, "copilot")).toMatchObject({ status: "unknown", reasons: [{ status: "unknown", text: "robots.txt is too complex to check fully for Bingbot." }] });
  });

  it("every row's \"may use\" says what was checked", async () => {
    const MAY = { google: "No noindex, Googlebot allowed, snippets allowed.", gemini: "Google-Extended is allowed, and nothing here keeps the page out of Google's index.",
      chatgpt: "OAI-SearchBot is allowed.", claude: "Claude-SearchBot and Claude-User are allowed.", perplexity: "PerplexityBot is allowed.",
      apple: "Applebot is allowed, and no noindex or nosnippet applies to it.", meta: "Meta-WebIndexer is allowed.", duckduckgo: "DuckAssistBot is allowed.", amazon: "Amzn-SearchBot is allowed." };
    const v = await verdicts({ text: "User-agent: *\nDisallow: /checkout/\n\nUser-agent: Google-Extended\nAllow: /\n" });
    for (const [id, text] of Object.entries(MAY)) expect(row(v, id), id).toMatchObject({ status: "may", reasons: [{ status: "may", text }] });
  });
});

describe("Page text in the reasons is capped", () => {
  /** The verdicts for a page whose path is `path`, from this robots.txt. */
  async function at(text, path) {
    const { aiProductVerdicts } = await verdictLib();
    const tech = techFor(text);
    const t = { ...tech, robotsTxt: { ...tech.robotsTxt, pathAllowed: isAllowedByRobots(text, path, "googlebot"), bingAllowed: isAllowedByRobots(text, path, "bingbot", "msnbot") } };
    return aiProductVerdicts({ onpage: page(), tech: t, aiAccess: analyzeAIAccess(t.robotsTxt, path), path, now: DEC7 });
  }
  // The rule must match the page: the page's path is the rule's own.
  const long = `/${"x".repeat(5000)}`;
  const CASES = [
    ["* blocks", `User-agent: *\nDisallow: ${long}\n`, ["google", "gemini", "chatgpt", "claude", "perplexity", "copilot", "apple", "meta", "duckduckgo", "amazon"]],
    ["the training group", `User-agent: __usage_ai-training\nDisallow: ${long}\n`, ["gemini"]],
    ["Applebot through Googlebot's group", `User-agent: Googlebot\nDisallow: ${long}\n\nUser-agent: *\nAllow: /\n`, ["google", "gemini", "apple"]],
    ["Amazon: * blocks while Googlebot may read it", `User-agent: Googlebot\nAllow: /\n\nUser-agent: *\nDisallow: ${long}\n`, ["gemini", "amazon"]]
  ];
  it.each(CASES)("cuts a long robots.txt rule to 200 characters in every reason that quotes it: %s", async (_, text, quoting) => {
    const v = await at(text, long);
    const quoted = v.products.flatMap((p) => p.reasons.filter((r) => r.text.includes("Disallow: /xxx")).map((r) => [p.id, r.text]));
    // The fixture reaches the branch that quotes the rule in these rows.
    expect([...new Set(quoted.map(([id]) => id))]).toEqual(expect.arrayContaining(quoting));
    for (const [id, t] of quoted) {
      expect(t, id).toContain("…");
      expect(t.length, id).toBeLessThan(450);
    }
  });

  it("shows a bidi or invisible control in a quoted rule escaped, so it can't turn the vendor's words around", async () => {
    const path = "/p\u202Eabc\u200B";
    const v = await at(`User-agent: *\nDisallow: ${path}\n`, path);
    const quoted = v.products.flatMap((p) => p.reasons.filter((r) => r.text.includes("Disallow: /p")).map((r) => [p.id, r.text]));
    expect(quoted.length).toBeGreaterThanOrEqual(10);
    for (const [id, t] of quoted) {
      expect(t, id).not.toMatch(/[\u202A-\u202E\u2066-\u2069\u200B]/);
      expect(t, id).toContain("Disallow: /p%E2%80%AEabc%E2%80%8B");
    }
  });
});

describe("Page text in the reasons is quoted as written", () => {
  it("a rule with $ patterns stays the site's text in Copilot's reason ($& and $' are no replacement patterns)", async () => {
    // As robots.js reports it for a path that holds these characters.
    const tech = techFor();
    tech.robotsTxt.bingAllowed = { allowed: false, rule: "Disallow: /pa$&$'$`" };
    const copilot = row(await verdicts({ tech }), "copilot");
    expect(texts(copilot)).toContain("robots.txt blocks Bingbot (Disallow: /pa$&$'$`).");
  });
});

describe("Notes for the whole card", () => {
  const WITHOUT_AMAZON = "OpenAI, Anthropic, Perplexity, Meta and DuckDuckGo don't say whether they read it.";
  const ALWAYS = "Also not visible from your browser: blocks at the network edge (Cloudflare, a firewall) and settings in Bing Webmaster Tools. These verdicts don't change the AI readiness score.";

  it("always says what Needle can't see from the browser", async () => {
    expect((await verdicts()).pageNotes).toEqual([ALWAYS]);
  });

  it("with noindex, names only the engines that read it, and says the others don't document it", async () => {
    const OTHERS = "OpenAI, Anthropic, Perplexity, Meta, DuckDuckGo and Amazon don't say whether they read it.";
    // Amazon reads the robots meta tag for all crawlers (its page of 14 December 2026; tests/amazon-noindex-1.1.0.test.js).
    expect((await verdicts({ onpage: { robots: "noindex" } })).pageNotes).toEqual([`noindex keeps this page out of Google, Bing, Apple and Amazon. ${WITHOUT_AMAZON}`, ALWAYS]);
    expect((await verdicts({ onpage: { robots: "googlebot: noindex" } })).pageNotes[0]).toBe(`noindex keeps this page out of Google. ${OTHERS}`);
    expect((await verdicts({ onpage: { robots: "msnbot: noindex" } })).pageNotes[0]).toBe(`noindex keeps this page out of Bing. ${OTHERS}`);
    expect((await verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": "applebot: none" } }) })).pageNotes[0]).toBe(`noindex keeps this page out of Apple. ${OTHERS}`);
  });
});

describe("A noindex the crawler can't read: robots.txt blocks it first (review, step 4)", () => {
  // Google: a page blocked by robots.txt is never crawled, so its noindex is never seen and the URL can
  // still be indexed. Needle's indexability hint says so: "To keep it out of Google, allow crawling and use noindex."
  const OTHERS = "OpenAI, Anthropic, Perplexity, Meta, DuckDuckGo and Amazon don't say whether they read it.";
  // A noindex in the robots meta tag for all crawlers: Amazon reads it too (tests/amazon-noindex-1.1.0.test.js).
  const WITHOUT_AMAZON = "OpenAI, Anthropic, Perplexity, Meta and DuckDuckGo don't say whether they read it.";
  const APPLE_NOINDEX = "noindex: Apple won't show the page in Spotlight or Siri Suggestions.";
  const BING_NOINDEX = "noindex: Bing leaves the page out of its index.";

  it("every crawler blocked: the note says none of them sees the noindex, and no row gives it as a reason", async () => {
    const v = await verdicts({ text: "User-agent: *\nDisallow: /\n", onpage: { robots: "noindex" } });
    expect(v.pageNotes[0]).toBe(`robots.txt blocks Googlebot, Bingbot, Applebot and Amzn-SearchBot, so Google, Bing, Apple and Amazon never see the noindex. ${WITHOUT_AMAZON}`);
    expect(texts(row(v, "google"))).toEqual(["robots.txt blocks Googlebot (Disallow: /)."]);
    for (const id of ["google", "gemini", "copilot", "apple"]) expect(texts(row(v, id)).filter((t) => /noindex/.test(t)), id).toEqual([]);
    // Apple: the robots.txt block alone, which PLAN makes "limited", not the noindex Applebot can't read.
    expect(row(v, "apple")).toMatchObject({ status: "limited", reasons: [{ status: "limited", text: expect.stringMatching(/^robots\.txt blocks Applebot \(Disallow: \/\)\./) }] });
    expect(row(v, "copilot").status).toBe("out");
  });

  it("one crawler blocked: the others are named as kept out, the blocked one as never seeing it", async () => {
    const v = await verdicts({ text: "User-agent: Googlebot\nDisallow: /\n\nUser-agent: Applebot\nAllow: /\n", onpage: { robots: "noindex" } });
    expect(v.pageNotes[0]).toBe(`noindex keeps this page out of Bing, Apple and Amazon. robots.txt blocks Googlebot, so Google never sees the noindex. ${WITHOUT_AMAZON}`);
    expect(texts(row(v, "google"))).toEqual(["robots.txt blocks Googlebot (Disallow: /)."]);
    expect(row(v, "apple")).toMatchObject({ status: "out", reasons: [{ status: "out", text: APPLE_NOINDEX }] });
    expect(texts(row(v, "copilot"))).toContain(BING_NOINDEX);
  });

  it("applies to the header and the server HTML too, and only for the crawler that is blocked", async () => {
    const header = await verdicts({ tech: techFor("User-agent: Applebot\nDisallow: /\n", { headers: { "x-robots-tag": "noindex" } }) });
    expect(texts(row(header, "apple")).some((t) => t === APPLE_NOINDEX)).toBe(false);
    expect(texts(row(header, "google"))).toEqual(["noindex in the X-Robots-Tag header."]);
    const served = techFor("User-agent: Googlebot\nDisallow: /\n", { raw: { robots: "noindex", canonical: "", wordCount: 600, challenge: false } });
    expect(texts(row(await verdicts({ tech: served }), "google"))).toEqual(["robots.txt blocks Googlebot (Disallow: /)."]);
    const bing = await verdicts({ text: "User-agent: Bingbot\nDisallow: /\n", onpage: { robots: "bingbot: noindex" } });
    expect(texts(row(bing, "copilot"))).toEqual(["robots.txt blocks Bingbot (Disallow: /)."]);
    expect(bing.pageNotes[0]).toBe(`robots.txt blocks Bingbot, so Bing never sees the noindex. ${OTHERS}`);
  });

  it("robots.txt that couldn't be read blocks nothing: the noindex still counts", async () => {
    const v = await verdicts({ tech: techFor(undefined, { robotsTxt: unreadRobots(503) }), onpage: { robots: "noindex" } });
    expect(v.pageNotes[0]).toBe(`noindex keeps this page out of Google, Bing, Apple and Amazon. ${WITHOUT_AMAZON}`);
    expect(texts(row(v, "apple"))).toContain(APPLE_NOINDEX);
    expect(texts(row(v, "google"))).toContain("noindex in the robots meta tag.");
  });
});

describe("lib/labels.js: verdict words and tag kinds (review correction 17)", () => {
  it("maps each status to a word and a tag kind: ✓ may use, ! limited, ✗ kept out, unknown without a symbol", async () => {
    const { AI_VERDICT_LABEL } = await labelsLib();
    expect(AI_VERDICT_LABEL).toEqual({ may: ["may use", "good"], limited: ["limited", "warn"], out: ["kept out", "bad"], unknown: ["unknown", "neutral"] });
  });

  it("verdictCounts gives the summary tags, in the order may, limited, kept out, unknown, without zeros", async () => {
    const { verdictCounts } = await labelsLib();
    expect(verdictCounts({ may: 6, limited: 2, out: 1, unknown: 1 })).toEqual([["6 may use", "good"], ["2 limited", "warn"], ["1 kept out", "bad"], ["1 unknown", "neutral"]]);
    expect(verdictCounts({ may: 10, limited: 0, out: 0, unknown: 0 })).toEqual([["10 may use", "good"]]);
  });
});
