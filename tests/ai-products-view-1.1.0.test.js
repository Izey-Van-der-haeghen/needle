// @vitest-environment jsdom
// Step 4 of 1.1.0, C1: the AI tab's first card and its report section, drawn from aiProductVerdicts'
// model (lib/views/ai-products.js, lib/export.js). Every text in the model may hold page text (a
// robots.txt rule), so each is drawn as text. Status is a word, with ✓ ! ✗ for good, warn and bad.
// The new modules are loaded inside each test, so on a tree without them each test fails on its own.
import { describe, it, expect } from "vitest";
import { buildHtmlReport } from "../lib/export.js";
import { analyzeAIAccess, analyzeEEAT, analyzeCitability, aiReadinessScore } from "../lib/geo.js";

const viewLib = () => import("../lib/views/ai-products.js");
const verdictLib = () => import("../lib/ai-verdict.js");

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 3h4v4"/></svg>';
const URL_ = "https://e.com/page";

const product = (id, name, status, reasons, notes = [], docs = [{ label: `${name} docs`, url: `https://vendor.example/${id}` }]) => ({ id, name, status, reasons, notes, docs });
/** A model as aiProductVerdicts returns it: one row of each status. */
const MODEL = {
  products: [
    product("google", "Google AI Overviews and AI Mode", "may", [{ status: "may", text: "No noindex, Googlebot allowed, snippets allowed." }], ["Not visible from here: the Search generative AI control in Search Console."]),
    product("claude", "Claude", "limited", [{ status: "limited", text: "robots.txt blocks Claude-SearchBot (Disallow: /)." }]),
    product("chatgpt", "ChatGPT search", "out", [{ status: "out", text: "robots.txt blocks OAI-SearchBot (Disallow: /)." }, { status: "limited", text: "Second reason." }]),
    product("copilot", "Microsoft Copilot", "unknown", [{ status: "unknown", text: "Needle couldn't read robots.txt." }])
  ],
  counts: { may: 1, limited: 1, out: 1, unknown: 1 },
  pageNotes: ["Also not visible from your browser: blocks at the network edge."],
  checked: "2026-12-07"
};
const parse = (html) => { const el = document.createElement("div"); el.innerHTML = html; return el; };
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
/** What a screen reader reads of a tag: its word, without the aria-hidden symbol. */
const word = (tagEl) => { const c = tagEl.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };

describe("lib/views/ai-products.js: the card", () => {
  it("draws the title, the counts as tags, the intro and one row per product with a word, a symbol, the reasons and the notes", async () => {
    const { aiProductsHtml } = await viewLib();
    const card = parse(aiProductsHtml(MODEL, { externalIcon: ICON })).firstElementChild;
    expect(card.id).toBe("ai-products-card");
    expect(card.querySelector("h2").textContent).toBe("Can AI products use this page?");
    expect([...card.querySelectorAll(".verdict-counts .tag")].map(word)).toEqual(["1 may use", "1 limited", "1 kept out", "1 unknown"]);
    expect(card.textContent).toContain('"May use" means nothing here keeps the page out; it doesn\'t mean a product will show or cite it.');
    const rows = [...card.querySelectorAll("ul.verdict-list > li")];
    expect(rows.map((li) => li.querySelector(".product-name").textContent)).toEqual(MODEL.products.map((p) => p.name));
    // Status as word and symbol: ✓ may use, ! limited, ✗ kept out, and unknown with no symbol.
    expect(rows.map((li) => [li.querySelector(".tag").className, li.querySelector(".tag").textContent])).toEqual([
      ["tag good", "✓may use"], ["tag warn", "!limited"], ["tag bad", "✗kept out"], ["tag neutral", "unknown"]]);
    expect([...rows[2].querySelectorAll(".product-why")].map((e) => e.textContent)).toEqual(["robots.txt blocks OAI-SearchBot (Disallow: /).", "Second reason."]);
    expect([...rows[0].querySelectorAll(".product-note")].map((e) => e.textContent)).toEqual(MODEL.products[0].notes);
    expect(card.textContent).toContain(MODEL.pageNotes[0]);
  });

  it("puts the sources in one closed fold, dated, each link opening the vendor's page in a new tab without the page address", async () => {
    const { aiProductsHtml } = await viewLib();
    const card = parse(aiProductsHtml(MODEL, { externalIcon: ICON })).firstElementChild;
    const fold = card.querySelector("details#ai-products-sources");
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary").textContent).toBe("Sources, checked 7 December 2026");
    const links = [...fold.querySelectorAll("a")];
    expect(links).toHaveLength(4);
    for (const a of links) {
      expect(a.getAttribute("href")).toMatch(/^https:\/\/vendor\.example\//);
      expect(a.target).toBe("_blank");
      expect(a.rel).toBe("noopener noreferrer");
      expect(a.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    }
    // Only these links are focusable, and only once the fold is open: one Tab stop while closed.
    expect(card.querySelectorAll("a, button, input").length).toBe(links.length);
    expect(parse(aiProductsHtml(MODEL, { sourcesOpen: true })).querySelector("details#ai-products-sources").open).toBe(true);
  });

  it("gives the fold's summary and each link a stable id, so a redraw puts keyboard focus back (PLAN 2.7)", async () => {
    const { aiProductsHtml } = await viewLib();
    const ids = (html) => [...parse(html).querySelectorAll("#ai-products-sources summary, #ai-products-sources a")].map((el) => el.id);
    const first = ids(aiProductsHtml(MODEL, { sourcesOpen: true }));
    expect(first).toEqual(["ai-products-sources-summary", "ai-src-0", "ai-src-1", "ai-src-2", "ai-src-3"]);
    // The same ids on the next draw: rerender() finds the focused element again by its id.
    expect(ids(aiProductsHtml(MODEL, { sourcesOpen: true }))).toEqual(first);
    // When the focused element is gone, focus falls back to the summary.
    expect(parse(aiProductsHtml(MODEL)).querySelector("#ai-products-sources summary").hasAttribute("data-focus-fallback")).toBe(true);
  });

  it("links only to https vendor pages", async () => {
    const { aiProductsHtml } = await viewLib();
    const model = { ...MODEL, products: [...MODEL.products, product("x", "X", "may", [{ status: "may", text: "ok" }], [], [{ label: "Plain http", url: "http://vendor.example/x" }])] };
    const hrefs = [...parse(aiProductsHtml(model)).querySelectorAll("#ai-products-sources a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toHaveLength(4);
    for (const h of hrefs) expect(h).toMatch(/^https:\/\//);
  });

  it("aiProductsSummary is the title and the counts' words, as drawn: the sentence the popup announces", async () => {
    const { aiProductsHtml, aiProductsSummary } = await viewLib();
    const card = parse(aiProductsHtml(MODEL)).firstElementChild;
    const drawn = `${card.querySelector("h2").textContent} ${[...card.querySelectorAll(".verdict-counts .tag")].map(word).join(", ")}`;
    expect(aiProductsSummary(MODEL)).toBe(drawn);
    expect(aiProductsSummary(MODEL)).toBe("Can AI products use this page? 1 may use, 1 limited, 1 kept out, 1 unknown");
  });

  it("draws hostile texts (a robots.txt rule, a note, a name) as text and makes no element from them", async () => {
    const { aiProductsHtml } = await viewLib();
    const hostile = {
      ...MODEL,
      products: MODEL.products.map((p) => ({ ...p, name: `${PAYLOAD}${p.name}`, reasons: p.reasons.map((r) => ({ ...r, text: `robots.txt blocks Googlebot (Disallow: /${PAYLOAD}).` })),
        notes: [`${PAYLOAD} note`], docs: [{ label: PAYLOAD, url: `https://vendor.example/${PAYLOAD}` }] })),
      pageNotes: [PAYLOAD]
    };
    const root = parse(aiProductsHtml(hostile, { externalIcon: ICON }));
    expect(injected(root).map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
    expect(root.textContent).toContain(`Disallow: /${PAYLOAD}`);
    expect(root.querySelector(".product-name").textContent).toBe(`${PAYLOAD}Google AI Overviews and AI Mode`);
  });
});

describe("lib/export.js: the report's AI section opens with the product verdicts", () => {
  const onpage = { url: URL_, title: "T", description: "D", canonical: URL_, robots: "", lang: "en", headings: [], images: [], links: { details: [] }, schema: [], hreflang: [], og: {}, twitter: {} };
  const geoFor = async (robotsText, tech) => {
    const { aiProductVerdicts } = await verdictLib();
    const aiAccess = analyzeAIAccess({ text: robotsText }, "/page");
    const eeat = analyzeEEAT(onpage);
    const citability = analyzeCitability(onpage);
    const verdicts = aiProductVerdicts({ onpage, tech, aiAccess, path: "/page", now: new Date(2026, 11, 7, 12) });
    return { aiAccess, eeat, citability, llmsTxt: { summary: { ok: false }, full: { ok: false } }, score: aiReadinessScore(aiAccess, eeat, citability), robotsKnown: true, verdicts };
  };
  const tech = (text) => ({ status: 200, finalUrl: URL_, redirected: false, headers: {}, sitemap: { ok: true },
    robotsTxt: { ok: true, status: 200, text, sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } } });
  const aiSection = (html) => new DOMParser().parseFromString(html, "text/html").getElementById("ai");

  it("lists each product with its verdict word and reason, the notes, and the dated sources, before the bots", async () => {
    const text = "User-agent: OAI-SearchBot\nDisallow: /\n";
    const geo = await geoFor(text, tech(text));
    const ai = aiSection(buildHtmlReport({ url: URL_, onpage, technical: tech(text), geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null }));
    const h3s = [...ai.querySelectorAll("h3")].map((h) => h.textContent);
    expect(h3s[0]).toBe("Can AI products use this page?");
    expect(h3s.indexOf("Can AI products use this page?")).toBeLessThan(h3s.indexOf("AI crawler access (robots.txt)"));
    const rows = [...ai.querySelectorAll("table.ai-products tbody tr")];
    expect(rows.map((tr) => tr.querySelector("th").textContent)).toEqual(geo.verdicts.products.map((p) => p.name));
    const chatgpt = rows[2];
    expect(word(chatgpt.querySelector(".tag"))).toBe("kept out");
    expect(chatgpt.querySelector(".tag").className).toBe("tag bad");
    expect(chatgpt.textContent).toContain("robots.txt blocks OAI-SearchBot (Disallow: /).");
    expect(chatgpt.textContent).toContain('ChatGPT-User fetches pages a user asks for; OpenAI says robots.txt "may not apply".');
    expect(word(rows[0].querySelector(".tag"))).toBe("may use");
    expect(ai.textContent).toContain("Sources, checked 7 December 2026");
    expect(ai.textContent).toContain("These verdicts don't change the AI readiness score.");
    expect([...ai.querySelectorAll(".ai-products-counts .tag")].map(word)).toEqual(["9 may use", "1 kept out"]);
    for (const a of ai.querySelectorAll(".ai-products-sources a")) expect(a.getAttribute("href")).toMatch(/^https:\/\//);
  });

  it("puts the products first in the AI section, as the popup does; the notes about \"the bots below\" stay right above the bots", async () => {
    const text = "User-agent: OAI-SearchBot\nDisallow: /\n";
    const geo = { ...(await geoFor(text, tech(text))), robotsKnown: false };
    geo.aiAccess = { ...geo.aiAccess, cloudflareManaged: true };
    const ai = aiSection(buildHtmlReport({ url: URL_, onpage, technical: tech(text), geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null }));
    const kids = [...ai.children];
    // The section's heading, then "Can AI products use this page?".
    expect(kids[0].tagName).toBe("H2");
    expect(kids[1].tagName).toBe("H3");
    expect(kids[1].textContent).toBe("Can AI products use this page?");
    const at = (el) => kids.indexOf(el);
    const below = kids.filter((el) => /\bbelow\b/.test(el.textContent));
    expect(below.map((el) => el.textContent)).toEqual([
      "Cloudflare manages this robots.txt. Its AI Crawl Control may also block AI bots at the network level (HTTP 403 or 402), even ones allowed below.",
      "robots.txt could not be read, so the bots below are unknown and the score does not count them."]);
    const bots = kids.find((el) => el.textContent === "AI crawler access (robots.txt)");
    const sources = ai.querySelector(".ai-products-sources");
    for (const el of below) {
      expect(at(el)).toBeGreaterThan(at(sources));
      expect(at(el)).toBeLessThan(at(bots));
    }
  });

  it("links only to https vendor pages, with each label escaped", async () => {
    const text = "User-agent: OAI-SearchBot\nDisallow: /\n";
    const geo = await geoFor(text, tech(text));
    geo.verdicts = { ...geo.verdicts, products: geo.verdicts.products.map((p, i) => ({ ...p, docs: i ? p.docs : [...p.docs, { label: PAYLOAD, url: `https://vendor.example/${PAYLOAD}` }, { label: "Plain http", url: "http://vendor.example/x" }] })) };
    const doc = new DOMParser().parseFromString(buildHtmlReport({ url: URL_, onpage, technical: tech(text), geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null }), "text/html");
    expect(injected(doc).map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
    const links = [...doc.querySelectorAll(".ai-products-sources a")];
    expect(links.map((a) => a.textContent)).toContain(PAYLOAD);
    for (const a of links) expect(a.getAttribute("href")).toMatch(/^https:\/\//);
  });

  it("leaves the section out when there are no verdicts (a report made before the AI checks answered)", () => {
    const html = buildHtmlReport({ url: URL_, onpage, technical: null, geo: { aiAccess: { bots: [] }, eeat: [], citability: [], score: { score: 100 } }, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null });
    expect(html).not.toContain("Can AI products use this page?");
  });

  it("escapes every text: a hostile rule, note and name stay text", async () => {
    const text = "User-agent: OAI-SearchBot\nDisallow: /\n";
    const geo = await geoFor(text, tech(text));
    geo.verdicts = { ...geo.verdicts, products: geo.verdicts.products.map((p) => ({ ...p, name: `${PAYLOAD}${p.name}`, reasons: p.reasons.map((r) => ({ ...r, text: `${r.text} ${PAYLOAD}` })), notes: [...p.notes, PAYLOAD] })), pageNotes: [PAYLOAD] };
    const html = buildHtmlReport({ url: URL_, onpage, technical: tech(text), geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null });
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(injected(doc).map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
    expect(doc.getElementById("ai").textContent).toContain(PAYLOAD);
  });
});
