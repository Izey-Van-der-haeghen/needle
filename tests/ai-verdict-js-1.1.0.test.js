// Step 7 of 1.1.0: C1's JavaScript rows (notes/design-1.1.0/ai-verdict.md "JavaScript", trimmed by its review's
// scope item 2 and correction 15). Only ChatGPT search and Perplexity, whose own search bots Vercel tested,
// become "limited" when the server HTML holds less than 70% of the words of the page after JavaScript, and
// only when the server sent this page (lib/technical.js serverSentThePage). The "note only" and "doesn't
// document" variants are cut. Vercel's facts come from lib/crawler-families.js.
import { describe, it, expect } from "vitest";
import { isAllowedByRobots } from "../lib/robots.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { aiProductVerdicts } from "../lib/ai-verdict.js";

const URL_ = "https://e.com/page";
const PATH = "/page";
const NOW = new Date(2026, 11, 12, 12);
const VERCEL = { label: "Vercel: the rise of the AI crawler (December 2024)", url: "https://vercel.com/blog/the-rise-of-the-ai-crawler" };

function techFor(over = {}, raw = {}) {
  const text = "User-agent: *\nDisallow: /checkout/\n";
  const robotsTxt = { ok: true, status: 200, text, sitemaps: [], pathAllowed: isAllowedByRobots(text, PATH, "googlebot"), bingAllowed: isAllowedByRobots(text, PATH, "bingbot", "msnbot") };
  return { status: 200, finalUrl: URL_, redirected: false, headers: {}, robotsTxt, sitemap: { ok: true }, raw: { robots: "", canonical: "", wordCount: 100, challenge: false, ...raw }, ...over };
}
function verdicts({ tech = techFor(), rendered = { wordCount: 600 } } = {}) {
  const aiAccess = analyzeAIAccess(tech?.robotsTxt?.ok ? tech.robotsTxt : null, PATH);
  return aiProductVerdicts({ onpage: { url: URL_, canonical: URL_, robots: "", dataNosnippetCount: 0 }, tech, aiAccess, path: PATH, now: NOW, rendered });
}
const row = (v, id) => v.products.find((p) => p.id === id);
const jsTexts = (v, id) => row(v, id).reasons.map((r) => r.text).filter((t) => /JavaScript/.test(t));

describe("ChatGPT search and Perplexity: the server HTML holds less than 70% of the words", () => {
  it("are limited, with Vercel's test and the vendor's silence", () => {
    const v = verdicts({ tech: techFor({}, { wordCount: 1200 }), rendered: { wordCount: 5000 } });
    expect(row(v, "chatgpt")).toMatchObject({ status: "limited", reasons: [{ status: "limited",
      text: "1,200 of 5,000 words are in the HTML the server sends. A test by Vercel (December 2024) found OAI-SearchBot doesn't run JavaScript; OpenAI doesn't document it." }] });
    expect(row(v, "perplexity")).toMatchObject({ status: "limited", reasons: [{ status: "limited",
      text: "1,200 of 5,000 words are in the HTML the server sends. A test by Vercel (December 2024) found PerplexityBot doesn't run JavaScript; Perplexity doesn't document it." }] });
    // Vercel's post joins their sources only when the row says so.
    expect(row(v, "chatgpt").docs).toContainEqual(VERCEL);
    expect(row(v, "perplexity").docs).toContainEqual(VERCEL);
    expect(v.counts.limited).toBe(2);
  });

  it("the other products are unchanged: no note for Claude or Meta, none for Google, Gemini, Apple, Copilot, DuckAssist or Amazon", () => {
    const js = verdicts();
    const plain = verdicts({ rendered: null });
    for (const id of ["google", "gemini", "claude", "copilot", "apple", "meta", "duckduckgo", "amazon"]) {
      expect(row(js, id), id).toEqual(row(plain, id));
    }
    expect(row(plain, "chatgpt").docs).not.toContainEqual(VERCEL);
  });

  it.each([
    ["the page after JavaScript isn't known", { rendered: null }],
    ["the page after JavaScript has no words", { rendered: { wordCount: 0 } }],
    ["70% or more of the words are in the server HTML", { tech: techFor({}, { wordCount: 420 }) }],
    ["the address redirects", { tech: techFor({ redirected: true, finalUrl: "https://e.com/other" }) }],
    ["the server sent a bot wall", { tech: techFor({}, { challenge: true }) }],
    ["the server answered 404", { tech: techFor({ status: 404 }) }],
    ["the page moves on at once (meta refresh)", { tech: techFor({}, { view: { refresh: { delay: 0, url: "https://e.com/other", self: false } } }) }],
    ["the page moves on at once (Refresh header)", { tech: techFor({ headers: { refresh: "0" } }) }],
    ["the server check failed", { tech: null }]
  ])("no JavaScript row when %s", (_, args) => {
    const v = verdicts(args);
    expect(jsTexts(v, "chatgpt")).toEqual([]);
    expect(jsTexts(v, "perplexity")).toEqual([]);
    expect(row(v, "chatgpt").docs).not.toContainEqual(VERCEL);
  });

  it("Google's \"noindex in the server HTML\" counts only when the server sent this page, not a page that moves on at once", () => {
    const NOINDEX = "noindex in the server HTML (JavaScript removes it, but Google may never run it).";
    const googleWhy = (tech) => row(verdicts({ tech }), "google").reasons.map((r) => r.text);
    expect(googleWhy(techFor({}, { robots: "noindex" }))).toContain(NOINDEX);
    expect(googleWhy(techFor({}, { robots: "noindex", view: { refresh: { delay: 0, url: "https://e.com/other", self: false } } }))).not.toContain(NOINDEX);
    expect(googleWhy(techFor({ headers: { refresh: "0; url=/other" } }, { robots: "noindex" }))).not.toContain(NOINDEX);
  });

  it("a block that keeps the product out comes first; the JavaScript row stays below it", () => {
    const text = "User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n";
    const robotsTxt = { ok: true, status: 200, text, sitemaps: [], pathAllowed: isAllowedByRobots(text, PATH, "googlebot"), bingAllowed: isAllowedByRobots(text, PATH, "bingbot", "msnbot") };
    const v = verdicts({ tech: techFor({ robotsTxt }) });
    expect(row(v, "chatgpt").status).toBe("out");
    expect(row(v, "chatgpt").reasons.map((r) => r.status)).toEqual(["out", "limited"]);
  });
});
