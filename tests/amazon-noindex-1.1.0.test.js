// @vitest-environment jsdom
// Amazon's crawler page (https://developer.amazon.com/docs/amazonbot/amazonbot, "Last modified on December 14,
// 2026") says of Amazonbot, Amzn-SearchBot and Amzn-User: "When these user agents access web pages they respect
// the link-level rel=nofollow directive, and page level robots meta tags of noarchive (do not use the page for
// model training), noindex (do not index the page) and none (do not index the page)."
// So "Can AI products use this page?" keeps Amazon (Alexa) out on a page whose robots meta tag says noindex or
// none, and the card's note no longer says Amazon doesn't document it. Amazon names only the page's robots
// meta tags: not the X-Robots-Tag header, and not a tag for another crawler (googlebot, bingbot).
import { describe, it, expect } from "vitest";
import { isAllowedByRobots } from "../lib/robots.js";
import { analyzeAIAccess, analyzeEEAT, analyzeCitability, aiReadinessScore } from "../lib/geo.js";
import { aiProductVerdicts } from "../lib/ai-verdict.js";
import { aiProductsHtml } from "../lib/views/ai-products.js";
import { buildHtmlReport } from "../lib/export.js";

const URL_ = "https://e.com/page";
const PATH = "/page";
const NOW = new Date(2026, 11, 15, 12);
const AMAZON_NOINDEX = 'noindex in the robots meta tag: Amazon says its bots respect it ("do not index the page").';
const OTHERS_WITHOUT_AMAZON = "OpenAI, Anthropic, Perplexity, Meta and DuckDuckGo don't say whether they read it.";
const OTHERS_WITH_AMAZON = "OpenAI, Anthropic, Perplexity, Meta, DuckDuckGo and Amazon don't say whether they read it.";

function techFor(text = "User-agent: *\nAllow: /\n", over = {}) {
  const robotsTxt = { ok: true, status: 200, text, sitemaps: [],
    pathAllowed: isAllowedByRobots(text, PATH, "googlebot"), bingAllowed: isAllowedByRobots(text, PATH, "bingbot", "msnbot") };
  return { status: 200, finalUrl: URL_, redirected: false, headers: {}, robotsTxt, sitemap: { ok: true },
    raw: { robots: "", canonical: "", wordCount: 600, challenge: false }, ...over };
}
const onpageWith = (robots) => ({ url: URL_, canonical: URL_, robots, dataNosnippetCount: 0 });
function verdicts({ robots = "", text, tech } = {}) {
  const t = tech || techFor(text);
  return aiProductVerdicts({ onpage: onpageWith(robots), tech: t, aiAccess: analyzeAIAccess(t.robotsTxt, PATH), path: PATH, now: NOW });
}
const amazon = (v) => v.products.find((p) => p.id === "amazon");
const texts = (p) => p.reasons.map((r) => r.text);

describe("Amazon (Alexa) on a noindex page: Amazon documents that its bots respect noindex and none", () => {
  it("noindex in the robots meta tag keeps Amazon out, in Amazon's words, and the note names Amazon as an engine that reads it", () => {
    const v = verdicts({ robots: "noindex" });
    expect(amazon(v)).toMatchObject({ status: "out", reasons: [{ status: "out", text: AMAZON_NOINDEX }] });
    expect(v.counts).toEqual({ may: 5, limited: 0, out: 5, unknown: 0 });
    expect(v.pageNotes[0]).toBe(`noindex keeps this page out of Google, Bing, Apple and Amazon. ${OTHERS_WITHOUT_AMAZON}`);
  });

  it("none counts as noindex, as Amazon says (\"none (do not index the page)\")", () => {
    const v = verdicts({ robots: "none" });
    expect(amazon(v).status).toBe("out");
    expect(texts(amazon(v))).toEqual([AMAZON_NOINDEX]);
    expect(verdicts({ robots: "noindex, nofollow" }).pageNotes[0]).toContain("Google, Bing, Apple and Amazon");
  });

  it("a noindex only in the X-Robots-Tag header: Amazon names only robots meta tags, so its row stays and it is among those that don't say", () => {
    const v = verdicts({ tech: techFor(undefined, { headers: { "x-robots-tag": "noindex" } }) });
    expect(amazon(v).status).toBe("may");
    expect(v.pageNotes[0]).toBe(`noindex keeps this page out of Google, Bing and Apple. ${OTHERS_WITH_AMAZON}`);
  });

  it("a noindex only for googlebot or bingbot is no robots meta tag for Amazon's bots", () => {
    for (const robots of ["googlebot: noindex", "bingbot: noindex"]) {
      const v = verdicts({ robots });
      expect(amazon(v).status, robots).toBe("may");
      expect(v.pageNotes[0], robots).toContain(OTHERS_WITH_AMAZON);
    }
  });

  it("robots.txt blocks Amzn-SearchBot: the block is the reason, and the note says Amazon never sees the noindex", () => {
    const v = verdicts({ robots: "noindex", text: "User-agent: Amzn-SearchBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n" });
    expect(amazon(v).status).toBe("out");
    expect(texts(amazon(v))).toEqual([expect.stringMatching(/^robots\.txt blocks Amzn-SearchBot \(Disallow: \/\)\./)]);
    expect(v.pageNotes[0]).toBe(`noindex keeps this page out of Google, Bing and Apple. robots.txt blocks Amzn-SearchBot, so Amazon never sees the noindex. ${OTHERS_WITHOUT_AMAZON}`);
  });

  it("robots.txt doesn't name Amzn-SearchBot and its * group blocks while Googlebot may read: Amazon may follow Googlebot's rules, so the noindex still keeps it out", () => {
    const v = verdicts({ robots: "noindex", text: "User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n" });
    expect(amazon(v).status).toBe("out");
    expect(texts(amazon(v))).toEqual([AMAZON_NOINDEX, expect.stringMatching(/^robots\.txt doesn't name Amzn-SearchBot/)]);
    // Applebot follows Googlebot's group when robots.txt doesn't name it (Apple), so only Bingbot is blocked.
    expect(v.pageNotes[0]).toBe(`noindex keeps this page out of Google, Apple and Amazon. robots.txt blocks Bingbot, so Bing never sees the noindex. ${OTHERS_WITHOUT_AMAZON}`);
  });

  it("every crawler blocked: Amazon never sees the noindex either", () => {
    const v = verdicts({ robots: "noindex", text: "User-agent: *\nDisallow: /\n" });
    expect(v.pageNotes[0]).toBe(`robots.txt blocks Googlebot, Bingbot, Applebot and Amzn-SearchBot, so Google, Bing, Apple and Amazon never see the noindex. ${OTHERS_WITHOUT_AMAZON}`);
    expect(texts(amazon(v)).some((t) => /noindex/.test(t))).toBe(false);
  });

  it("the card in the popup and side panel and the report say what Amazon says", () => {
    const v = verdicts({ robots: "noindex" });
    const card = document.createElement("div");
    card.innerHTML = aiProductsHtml(v);
    expect(card.textContent).toContain(AMAZON_NOINDEX);
    expect(card.textContent).toContain("noindex keeps this page out of Google, Bing, Apple and Amazon.");
    expect(card.textContent).not.toContain("DuckDuckGo and Amazon don't say");

    const onpage = { url: URL_, title: "T", description: "D", canonical: URL_, robots: "noindex", lang: "en", headings: [], images: [], links: { details: [] }, schema: [], hreflang: [], og: {}, twitter: {} };
    const tech = techFor();
    const aiAccess = analyzeAIAccess(tech.robotsTxt, PATH);
    const eeat = analyzeEEAT(onpage);
    const citability = analyzeCitability(onpage);
    const geo = { aiAccess, eeat, citability, llmsTxt: { summary: { ok: false }, full: { ok: false } }, score: aiReadinessScore(aiAccess, eeat, citability), robotsKnown: true, verdicts: v };
    const report = new DOMParser().parseFromString(buildHtmlReport({ url: URL_, onpage, technical: tech, geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null }), "text/html");
    const ai = report.getElementById("ai");
    expect(ai.textContent).toContain(AMAZON_NOINDEX);
    expect(ai.textContent).toContain(`noindex keeps this page out of Google, Bing, Apple and Amazon. ${OTHERS_WITHOUT_AMAZON}`);
  });
});
