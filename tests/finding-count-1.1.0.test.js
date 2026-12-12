// Step 26b of 1.1.0, merged after steps 17 (the fix tracker), 18 (who fixes what, and its size), 21 (Dates on this
// page) and 24 (JSON-LD starters). A finding's count (countOf in lib/findings.js) now prefers its own `count`, and
// three things read it: the size of a counted finding (fixInfo, step 18), the count the fix tracker records per ID
// (lib/changes.js runOf, step 17) and the tracker's "(was N)" after the title (lib/views/fix-tracker.js). So when a
// title starts with a number, the count must be that number: "2 problems with the page's dates (was 2)" said the
// count had changed while the title said it hadn't (dates-conflict listed a place only for the shown dates).
import { describe, it, expect } from "vitest";
import { collectFindings, countOf, fixInfo, examplesLeft, FINDING_INFO } from "../lib/findings.js";
import { runOf, compareRun, FX_SOURCES, FX_VERSION } from "../lib/changes.js";
import { buildIssuesMarkdown } from "../lib/handoff.js";
import { findingWhyHtml } from "../lib/views/findings.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const OK_TECH = { status: 200, raw: {}, redirected: false, robotsTxt: { pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const AT = new Date(2027, 1, 1, 12).getTime();

/** The cases the triggers don't hold: a count that differs from the places listed. */
const dates = TRIGGERS["dates-conflict"][0].input;
const ai = TRIGGERS["ai-blocked"][0].input;
const EXTRA = [
  // One shown date that matches nothing (it has a place on the page) and an article: date 10 days from its
  // structured-data date (it has none): 2 problems, 1 place.
  ["dates-conflict, a shown date and a meta tag", { ...dates, onpage: { ...dates.onpage, metaDates: { published: "2026-10-20", modified: "" } } }],
  ["ai-blocked, two bots", { ...ai, geo: { ...ai.geo, aiAccess: { bots: [...ai.geo.aiAccess.bots, { ...ai.geo.aiAccess.bots[0], ua: "PerplexityBot" }] } } }]
];
const CASES = [...Object.entries(TRIGGERS).flatMap(([id, list]) => list.map((t, k) => [`${id}#${k}`, t.input])), ...EXTRA];

/** Every finding of every case, the ones a noindex page leaves out too. */
const everyFinding = () => CASES.flatMap(([name, input]) => {
  const all = collectFindings(input);
  return [...all, ...(all.leftOut || [])].map((f) => [name, f]);
});

/** A title's count of things: the number it starts with ("2 problems with the page's dates", "1,234 links …"). */
const LEADING = /^(\d[\d,]*) /;
/** A count further in: "robots.txt blocks 2 AI answer bots". */
const COUNT_FURTHER_IN = { "ai-blocked": /^robots\.txt blocks (\d[\d,]*) AI answer bots?$/ };
/**
 * The titles with a number that counts nothing to fix: a measure, a status, a date or an address. Their count
 * is their places or examples, else 1. Every other title without a leading number has no digit at all: it names
 * one thing (no title, a noindex, a redirect), or its examples list the places (staging-refs).
 */
const NOT_A_COUNT = {
  "title-long": "a length in characters or a width in pixels", "title-short": "a length in characters or a width in pixels",
  "desc-long": "a length in characters or a width in pixels", "desc-short": "a length in characters or a width in pixels",
  "img-lead": "a width in pixels", "favicon": "a size in pixels, or an HTTP status", "thin": "the words of main content, a measure of the page",
  "h1-missing": "the heading level (H1)", "h1-hidden": "the heading level (H1)",
  "http-error": "an HTTP status", "robots-unreachable": "an HTTP status", "missing-page-error": "an HTTP status", "soft-404": "an HTTP status",
  "soft-404-redirect": "an HTTP status", "meta-refresh": "a delay in seconds", "meta-refresh-reload": "a delay in seconds",
  "copilot-grounding": "a date", "local-refs": "an address (localhost:3000, 192.168.1.20)"
};
const number = (s) => Number(s.replaceAll(",", ""));

describe("a finding's count is the number its title gives", () => {
  it("every finding whose title starts with a number counts that number: its size and the fix tracker's record follow it", () => {
    let checked = 0;
    for (const [name, f] of everyFinding()) {
      const m = f.title.match(LEADING);
      if (!m) continue;
      const n = number(m[1]);
      expect(countOf(f), `${name}: ${f.id}, "${f.title}"`).toBe(n);
      if (FINDING_INFO[f.id].size === "count") expect(fixInfo(f).size, `${name}: ${f.id}`).toBe(n <= 3 ? "quick" : "some");
      if (FX_SOURCES.includes(FINDING_INFO[f.id].src)) {
        expect(runOf([f], { at: AT, ran: FX_SOURCES, nv: "1.1.0", tech: OK_TECH }).ids[f.id], `${name}: ${f.id} recorded`).toBe(n);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(40);
  });

  it("a title with a count further in counts it too; any other number in a title counts nothing (documented here)", () => {
    const seen = new Set();
    for (const [name, f] of everyFinding()) {
      if (LEADING.test(f.title)) continue;
      const further = COUNT_FURTHER_IN[f.id]?.exec(f.title);
      if (further) {
        expect(countOf(f), `${name}: ${f.id}, "${f.title}"`).toBe(number(further[1]));
        seen.add(f.id);
      } else if (/\d/.test(f.title)) {
        expect(NOT_A_COUNT, `${name}: ${f.id}, "${f.title}" has a number: say here what it is`).toHaveProperty([f.id]);
        seen.add(f.id);
      }
    }
    // Each entry is still needed, so the lists can't hide a new title.
    expect([...seen].sort()).toEqual([...Object.keys(COUNT_FURTHER_IN), ...Object.keys(NOT_A_COUNT)].sort());
  });
});

// Seam review 2 (step 27c), findings-5: js-content lists at most 20 headings and 20 links, but its why names the
// totals ("Only after JavaScript: 1 heading and 60 links."). Its count is those totals, so Fix this first's "…and N
// more", the report's, the developer copy's and the fix tracker's number all agree with the why.
const JS_URL = "https://www.example.com/guide/";
const jsView = { text: "", textCut: false, headings: [], headingCount: 0, linkKeys: [], linkCount: 0, linksCut: false, types: [], invalidJsonLd: 0,
  refresh: null, refreshNoscript: null, truncated: false, garbled: false };
const jsTech = { status: 200, finalUrl: JS_URL, headers: {}, raw: { robots: "", wordCount: 100, view: jsView },
  robotsTxt: { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
/** A page whose tab shows `nHeadings` headings and `nLinks` links that the server HTML doesn't have. */
const jsPage = (nHeadings, nLinks) => ({ url: JS_URL, title: "A clear title for this guide, about forty chars",
  description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: JS_URL, robots: "", lang: "en", viewport: "width=device-width", images: [], schema: [], hreflang: [],
  headings: Array.from({ length: nHeadings }, (_, i) => ({ level: i ? 2 : 1, text: `Heading ${i}` })),
  links: { details: Array.from({ length: nLinks }, (_, i) => ({ index: i, href: `https://www.example.com/p${i}/`, text: `P${i}`, internal: true })) },
  mainContentWordCount: 600, og: { image: "https://www.example.com/s.jpg" } });
const jsContentOf = (nHeadings, nLinks) => collectFindings({ onpage: jsPage(nHeadings, nLinks), tech: jsTech, rendered: { wordCount: 600 }, now: new Date(2026, 11, 7, 12) })
  .find((f) => f.id === "js-content");
/** The headings and links js-content's why names: "Only after JavaScript: 1 heading and 60 links …" gives 61. */
const whyTotal = (f) => {
  const part = /Only after JavaScript: ([^.]*)\./.exec(f.why)?.[1] || "";
  return [...part.matchAll(/(\d[\d,]*) (?:headings?|links?)\b/g)].reduce((s, m) => s + number(m[1]), 0);
};
const more = (s) => Number((/…and ([\d,]+) more/.exec(s)?.[1] || "0").replaceAll(",", ""));

describe("js-content counts the headings and links its why names, past the 20 of each it lists (findings-5)", () => {
  it("1 heading and 60 links: count 61, so Why and how, the report and the developer copy say how many are left", () => {
    const f = jsContentOf(1, 60);
    expect(f.why).toContain("Only after JavaScript: 1 heading and 60 links.");
    expect(f.examples).toHaveLength(21);
    expect(f.targets).toHaveLength(21);
    expect(countOf(f)).toBe(61);
    expect(more(findingWhyHtml(f, true))).toBe(61 - 8);
    expect(examplesLeft(f, 3)).toBe(61 - 3);
    expect(more(buildIssuesMarkdown(jsPage(1, 60), jsTech, { findings: [f], now: new Date(2026, 11, 7, 12) }))).toBe(61 - 10);
  });

  it("the fix tracker records the totals: fewer links needing JavaScript is a change it shows", () => {
    const before = runOf([jsContentOf(1, 60)], { at: AT, ran: FX_SOURCES, nv: "1.1.0", tech: OK_TECH });
    const after = runOf([jsContentOf(1, 25)], { at: AT + 1, ran: FX_SOURCES, nv: "1.1.0", tech: OK_TECH });
    expect(before.ids["js-content"]).toBe(61);
    expect(after.ids["js-content"]).toBe(26);
    const t = compareRun({ v: FX_VERSION, prev: before, cur: after });
    expect(JSON.stringify(t)).toContain("61");
    expect(JSON.stringify(t)).toContain("26");
  });

  it("on every trigger and size, the count is the why's total (or 1 when the why names no heading or link)", () => {
    const fromTriggers = TRIGGERS["js-content"].map((t) => collectFindings(t.input).find((f) => f.id === "js-content"));
    for (const f of [...fromTriggers, jsContentOf(1, 60), jsContentOf(25, 0), jsContentOf(3, 19), jsContentOf(21, 21)]) {
      expect(countOf(f), f.why).toBe(whyTotal(f) || 1);
    }
  });
});
