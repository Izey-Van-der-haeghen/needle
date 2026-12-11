// Step 4 of 1.1.0, through the real content.js (tests/helpers/content-harness.js):
//  - ai-verdict test 46 with review correction 13: what the page's robots metas say reaches the product
//    verdicts; the Copilot assertion uses a page with only the Bingbot rule, so a noindex can't decide it.
//  - Step 0's documented limit, fixed: <meta name="msnbot"> was read as "bingbot:", so an msnbot
//    ai-grounding rule counted as Bingbot's documented one. Each tag now keeps its own name, and every
//    reader of Bing's rules still takes msnbot: noindex (noindex-bing, bingOnlyNoindex), and noarchive
//    and nocache (copilotUse, copilotLimit). The server HTML is read the same way (serverIndexingTags).
// Dates are local (new Date(y, m, d, h)).
import { describe, it, expect } from "vitest";
import { analyze, html } from "./helpers/content-harness.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { serverIndexingTags } from "../lib/technical.js";
import * as pc from "../lib/popup-compute.js";
import { collectFindings } from "../lib/findings.js";

const verdictLib = () => import("../lib/ai-verdict.js");
const JAN31 = new Date(2027, 0, 31, 12);
const FEB1 = new Date(2027, 1, 1, 12);
const DEC7 = new Date(2026, 11, 7, 12);
const URL_ = "https://www.example.be/nl-be/page/";
const PATH = "/nl-be/page/";

const ALLOWED = { allowed: true, rule: null };
const robotsFile = (text = "User-agent: *\nDisallow: /checkout/\n") => ({ ok: true, status: 200, text, sitemaps: [], pathAllowed: ALLOWED, bingAllowed: ALLOWED });
const tech = (headers = {}) => ({ status: 200, finalUrl: URL_, redirected: false, headers, robotsTxt: robotsFile(), sitemap: { ok: true }, raw: { robots: "", canonical: "", wordCount: 600, challenge: false } });

async function verdictsOf(onpage, now, t = tech()) {
  const { aiProductVerdicts } = await verdictLib();
  return aiProductVerdicts({ onpage, tech: t, aiAccess: analyzeAIAccess(t.robotsTxt, PATH), path: PATH, now });
}
const row = (v, id) => v.products.find((p) => p.id === id);
const collect = (onpage, t = tech(), now = DEC7) => collectFindings({ onpage, tech: t, imageRules: {}, now });
const ids = (list) => list.map((f) => f.id);

describe("ai-verdict test 46: the page's robots metas, read by content.js, decide the product verdicts", () => {
  it("robots 'ai-grounding:disallow, noindex' plus a Bingbot rule: noindex survives for Google, with the unscoped note for Copilot", async () => {
    const d = await analyze(html("<p>x</p>", '<meta name="Bingbot" content="ai-grounding:disallow"><meta name="robots" content="ai-grounding:disallow, noindex">'), { url: URL_ });
    const v = await verdictsOf(d, FEB1);
    expect(row(v, "google")).toMatchObject({ status: "out", reasons: [{ status: "out", text: "noindex in the robots meta tag." }] });
    expect(row(v, "copilot").notes.some((n) => n.startsWith("Bing documents ai-grounding for Bingbot") && n.includes("for all crawlers"))).toBe(true);
  });

  it("a page with only the Bingbot ai-grounding:disallow rule: Copilot may use it on 31 January 2027, with the dated note, and keeps it out from 1 February", async () => {
    const d = await analyze(html("<p>x</p>", '<meta name="Bingbot" content="ai-grounding:disallow">'), { url: URL_ });
    const before = row(await verdictsOf(d, JAN31), "copilot");
    expect(before.status).toBe("may");
    expect(before.notes).toContain("Bing honours Bingbot ai-grounding:disallow from 1 February 2027, as it recrawls the page.");
    const after = await verdictsOf(d, FEB1);
    expect(row(after, "copilot")).toMatchObject({ status: "out", reasons: [{ status: "out", text: "Bingbot ai-grounding:disallow: Bing won't use the page to inform generated answers." }] });
    // Only Copilot: Google, Gemini and the rest don't read Bing's rule.
    expect(after.products.filter((p) => p.status !== "may").map((p) => p.id)).toEqual(["copilot"]);
  });
});

describe("content.js keeps the msnbot meta tag under its own name (step 0's documented limit)", () => {
  it("reads <meta name=msnbot> as msnbot:, and bingbot as bingbot:, each in document order", async () => {
    expect((await analyze(html("<p>x</p>", '<meta name="msnbot" content="noarchive">'))).robots).toBe("msnbot: noarchive");
    expect((await analyze(html("<p>x</p>", '<meta name="MSNBot" content="noarchive">'))).robots).toBe("msnbot: noarchive");
    expect((await analyze(html("<p>x</p>", '<meta name="BingBot" content="noarchive">'))).robots).toBe("bingbot: noarchive");
    expect((await analyze(html("<p>x</p>", '<meta name="msnbot" content="noindex"><meta name="robots" content="nofollow"><meta name="bingbot" content="nocache">'))).robots)
      .toBe("nofollow, msnbot: noindex, bingbot: nocache");
    // An empty one is still left out.
    expect((await analyze(html("<p>x</p>", '<meta name="msnbot" content=" ">'))).robots).toBe("");
  });

  it("an msnbot ai-grounding rule is no longer Bingbot's: a note, no copilot-grounding, and Copilot may use the page", async () => {
    const d = await analyze(html("<p>x</p>", '<meta name="msnbot" content="ai-grounding:disallow">'), { url: URL_ });
    const use = pc.copilotUse(d.robots, "", robotsFile(), FEB1);
    expect(use).toMatchObject({ grounding: null, unscoped: true, status: "may" });
    expect(use.notes).toContain('Bing documents ai-grounding for Bingbot (<meta name="Bingbot" …>); whether it reads a rule for msnbot isn\'t documented.');
    expect(ids(collect(d, tech(), FEB1))).not.toContain("copilot-grounding");
    expect(row(await verdictsOf(d, FEB1), "copilot").status).toBe("may");
    // Nor does an msnbot ai-training rule make Bing ignore noarchive on the page.
    const both = await analyze(html("<p>x</p>", '<meta name="msnbot" content="ai-training:disallow"><meta name="robots" content="noarchive">'), { url: URL_ });
    expect(pc.copilotUse(both.robots, "", robotsFile(), FEB1)).toMatchObject({ newOnPage: false, ignored: false, legacy: "noarchive", status: "limited" });
  });

  it("the msnbot tag's noindex still keeps the page out of Bing: noindex-bing, Copilot kept out, Google unaffected", async () => {
    const d = await analyze(html("<p>x</p>", '<meta name="msnbot" content="noindex">'), { url: URL_ });
    expect(pc.bingOnlyNoindex(d.robots, "")).toMatchObject({ scope: "msnbot", rule: "noindex", header: false });
    const list = collect(d);
    expect(list.find((f) => f.id === "noindex-bing")?.why).toBe('"noindex" in a bingbot or msnbot meta tag keeps this page out of Bing and Microsoft Copilot. Google ignores it.');
    expect(ids(list)).not.toContain("noindex-meta");
    const v = await verdictsOf(d, DEC7);
    expect(row(v, "copilot").status).toBe("out");
    expect(row(v, "google").status).toBe("may");
    expect(pc.robotsBlocksIndexing(d.robots)).toBe(false);
  });

  it("the msnbot tag's noarchive and nocache still count for Copilot until 1 March 2027", async () => {
    const noarchive = await analyze(html("<p>x</p>", '<meta name="msnbot" content="noarchive">'), { url: URL_ });
    expect(pc.copilotLimit(noarchive.robots, "")).toBe("noarchive");
    expect(pc.copilotUse(noarchive.robots, "", robotsFile(), DEC7)).toMatchObject({ legacy: "noarchive", effect: "out", status: "out" });
    expect(ids(collect(noarchive))).toContain("copilot-noarchive");
    const nocache = await analyze(html("<p>x</p>", '<meta name="msnbot" content="nocache">'), { url: URL_ });
    expect(pc.copilotLimit(nocache.robots, "")).toBe("nocache");
    expect(ids(collect(nocache))).toContain("copilot-nocache");
  });

  it("the server HTML is read the same way, so the two never differ by the tag's name alone", async () => {
    const url = "https://www.example.be/fr-be/atelier/";
    const page = html("<p>Text</p>", '<meta name="robots" content="max-snippet:50"><meta name="msnbot" content="noarchive"><meta name="BingBot" content="nocache"><meta name="googlebot" content="nosnippet">');
    const tab = await analyze(page, { url });
    expect(tab.robots).toBe("max-snippet:50, googlebot: nosnippet, msnbot: noarchive, bingbot: nocache");
    expect(serverIndexingTags(page, url).robots).toBe(tab.robots);
  });
});
