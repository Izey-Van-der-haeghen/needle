// @vitest-environment jsdom
// Step 5 of 1.1.0: the "Usage preferences (information only)" block as HTML (lib/views/ai-products.js),
// drawn from readUsagePrefs. Every text that comes from robots.txt (the line, the agent names, the rule)
// is escaped; the block has no status tags, since nothing in it is a verdict.
import { describe, it, expect } from "vitest";
import { buildHtmlReport } from "../lib/export.js";
import { analyzeAIAccess, analyzeEEAT, analyzeCitability, aiReadinessScore } from "../lib/geo.js";

const viewLib = () => import("../lib/views/ai-products.js");
const prefsLib = () => import("../lib/ai-prefs.js");
const MARK = "data-needle-xss";
const PAYLOAD = `"'><b/${MARK}>`;
const PATH = "/page";

async function draw(text, robotsTxt = { ok: true, status: 200, text }) {
  const { usagePrefsHtml } = await viewLib();
  const { readUsagePrefs } = await prefsLib();
  const div = document.createElement("div");
  div.innerHTML = usagePrefsHtml(readUsagePrefs(robotsTxt, PATH));
  return div;
}

describe("usagePrefsHtml", () => {
  it("draws each line, its signals, who it is for, the training group and the closing note, without status tags", async () => {
    const div = await draw("User-agent: *\nContent-signal: search=yes, ai-train=no\n\nUser-agent: __usage_ai-training\nDisallow: /\n");
    const block = div.querySelector("#usage-prefs");
    expect(block.querySelector("h3").textContent).toBe("Usage preferences (information only)");
    expect([...block.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "search: yes. Building a search index and showing search results (links and short excerpts), not AI-generated summaries.",
      "ai-input: not stated, neither allowed nor refused. Using the content as input to AI models, such as retrieval and grounding for AI answers.",
      "ai-train: no. Training or fine-tuning AI models."
    ]);
    expect(block.textContent).toContain("Applies to all 22 crawlers Needle checks.");
    expect(block.querySelector(".mono").textContent).toBe("search=yes, ai-train=no");
    expect(block.textContent.replace(/\s+/g, " ")).toContain("Training preference (User-agent: __usage_ai-training): not wanted for this page Disallow: /");
    expect(block.querySelectorAll(".tag")).toHaveLength(0);
  });

  it("every line in the block may break anywhere: a long key or name never makes the tab scroll sideways", async () => {
    // overflow-wrap is inherited: the class on the block reaches every paragraph and list item in it.
    const div = await draw(`User-agent: *\nContent-signal: search=yes, ${"k".repeat(280)}=no\n`);
    const block = div.querySelector("#usage-prefs");
    expect(block.classList.contains("wrap-anywhere")).toBe(true);
    expect(block.textContent).toContain(`Not signals Needle knows: ${"k".repeat(280)}.`);
  });

  it("keeps a hostile line and agent name as text", async () => {
    const div = await draw(`User-agent: ${PAYLOAD}\nContent-signal: search=${PAYLOAD}\nDisallow: /x\n`);
    expect(div.querySelectorAll(`[${MARK}]`)).toHaveLength(0);
    expect(div.textContent).toContain(`in the group for ${PAYLOAD}`);
    expect(div.textContent).toContain(`search=${PAYLOAD}`);
  });

  it("the training rule from a hostile file is drawn as text", async () => {
    const { usagePrefsHtml } = await viewLib();
    const { readUsagePrefs } = await prefsLib();
    const div = document.createElement("div");
    div.innerHTML = usagePrefsHtml(readUsagePrefs({ ok: true, status: 200, text: `User-agent: __usage_ai-training\nDisallow: /p${PAYLOAD}\n` }, `/p${PAYLOAD}`));
    expect(div.querySelectorAll(`[${MARK}]`)).toHaveLength(0);
    expect(div.querySelector(".mono").textContent).toBe(`Disallow: /p${PAYLOAD}`);
  });

  it("a line before the first User-agent line is drawn, never 'No Content-Signal lines'", async () => {
    const div = await draw("Content-Signal: search=yes, ai-train=no\n\nUser-agent: *\nAllow: /\n");
    const text = div.textContent.replace(/\s+/g, " ");
    expect(text).toContain("Content-Signal (Cloudflare), before the first User-agent line: search=yes, ai-train=no");
    expect(text).toContain("It is in no group, so it applies to none of the crawlers Needle checks.");
    expect(text).not.toContain("No Content-Signal lines");
  });

  it("empty states are one muted sentence", async () => {
    expect((await draw("", null)).querySelector("#usage-prefs p").textContent).toBe("robots.txt couldn't be read, so its usage preferences are unknown.");
    expect((await draw("User-agent: *\nDisallow: /\n")).querySelector("#usage-prefs p").textContent).toBe("No Content-Signal lines and no __usage_ai-training group in robots.txt.");
  });
});

describe("lib/export.js: the report's usage preferences", () => {
  const URL_ = "https://e.com/page";
  const onpage = { url: URL_, title: "T", description: "D", canonical: URL_, robots: "", lang: "en", headings: [], images: [], links: { details: [] }, schema: [], hreflang: [], og: {}, twitter: {} };
  /** The report, with geo as loadGEO stores it for this robots.txt and path. */
  const report = async (text, path) => {
    const { readUsagePrefs } = await prefsLib();
    const robotsTxt = { ok: true, status: 200, text, sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } };
    const aiAccess = analyzeAIAccess(robotsTxt, path);
    const eeat = analyzeEEAT(onpage);
    const citability = analyzeCitability(onpage);
    const geo = { aiAccess, eeat, citability, llmsTxt: { summary: { ok: false }, full: { ok: false } }, score: aiReadinessScore(aiAccess, eeat, citability), robotsKnown: true, prefs: readUsagePrefs(robotsTxt, path) };
    const html = buildHtmlReport({ url: URL_, onpage, technical: { status: 200, finalUrl: URL_, redirected: false, headers: {}, sitemap: { ok: true }, robotsTxt }, geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null });
    return new DOMParser().parseFromString(html, "text/html").getElementById("ai");
  };

  it("draws the training rule from a hostile file as text", async () => {
    const ai = await report(`User-agent: __usage_ai-training\nDisallow: /p${PAYLOAD}\n`, `/p${PAYLOAD}`);
    const section = ai.querySelector("#usage-prefs-report");
    expect(ai.querySelectorAll(`[${MARK}]`)).toHaveLength(0);
    expect(section.querySelector(".code").textContent).toBe(`Disallow: /p${PAYLOAD}`);
  });

  it("prints the dated bot-list line after the bots, as the AI tab shows it", async () => {
    const ai = await report("User-agent: *\nAllow: /\n", "/page");
    const kids = [...ai.children];
    const bots = kids.findIndex((el) => el.classList.contains("bots"));
    const dated = kids.findIndex((el) => el.textContent === "Bot list checked against each vendor's documentation on 7 December 2026.");
    expect(dated).toBeGreaterThan(bots);
    expect(bots).toBeGreaterThan(-1);
  });
});
