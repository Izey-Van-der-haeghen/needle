// unavailable_after dates (final check of 1.1.0, R1-DATE-1). Google's robots meta tag page (last updated 24 March
// 2026): "The date/time must be specified in a widely adopted format including, but not limited to RFC 822, RFC
// 850, and ISO 8601. The rule is ignored if no valid date/time is specified." A US date ("December 31, 2027") has
// a comma before its year, which used to split it from its rule; and Chrome's Date.parse reads a date without a
// year ("December 31") as 2001, so it counted as passed. Now the comma stays inside the date, a date needs a year,
// and ISO 8601's basic format (20271231) is read as well as its extended one.
import { describe, it, expect } from "vitest";
import { robotsRules } from "../lib/robots-meta.js";
import { unavailableAfter, robotsBlocksIndexing, computeIndexability } from "../lib/popup-compute.js";
import { collectFindings } from "../lib/findings.js";
import { isAllowedByRobots } from "../lib/robots.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { aiProductVerdicts } from "../lib/ai-verdict.js";

const NOW = new Date(2026, 11, 15, 12).getTime();
const URL_ = "https://e.com/page";
const page = (robots) => ({
  url: URL_, title: "A good title for this page, about forty chars", description: "A description long enough to pass the length check without any trouble at all here.",
  canonical: URL_, robots, lang: "en", viewport: "width=device-width", headings: [{ level: 1, text: "Main" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "T", image: "https://e.com/og.jpg" }
});
const ROBOTS = "User-agent: *\nAllow: /\n";
const tech = (headers = {}) => ({ status: 200, finalUrl: URL_, redirected: false, headers, sitemap: { ok: true },
  robotsTxt: { ok: true, status: 200, text: ROBOTS, sitemaps: [], pathAllowed: isAllowedByRobots(ROBOTS, "/page", "googlebot"), bingAllowed: isAllowedByRobots(ROBOTS, "/page", "bingbot", "msnbot") },
  raw: { robots: "", canonical: "", wordCount: 600, challenge: false } });
const google = (robots, headers) => {
  const t = tech(headers);
  return aiProductVerdicts({ onpage: { url: URL_, robots, dataNosnippetCount: 0 }, tech: t, aiAccess: analyzeAIAccess(t.robotsTxt, "/page"), path: "/page", now: NOW })
    .products.find((p) => p.id === "google");
};
const ids = (robots, headers) => collectFindings({ onpage: page(robots), tech: tech(headers), now: NOW }).map((f) => f.id);

describe("a US date keeps its comma inside unavailable_after", () => {
  it("\"Month D, YYYY\" is one rule, with or without a weekday, and the rules after it stay their own", () => {
    expect(robotsRules("unavailable_after: December 31, 2027")).toEqual([{ scope: null, rule: "unavailable_after:December 31, 2027" }]);
    expect(robotsRules("unavailable_after: Friday, December 31, 2027")).toEqual([{ scope: null, rule: "unavailable_after:Friday, December 31, 2027" }]);
    expect(robotsRules("googlebot: unavailable_after: Sept. 3, 2027 15:00 PST, noarchive")).toEqual([
      { scope: "googlebot", rule: "unavailable_after:Sept. 3, 2027 15:00 PST" }, { scope: "googlebot", rule: "noarchive" }]);
    expect(robotsRules("max-snippet:50, unavailable_after: Mar 1, 2027, noarchive").map((r) => r.rule)).toEqual(["max-snippet:50", "unavailable_after:Mar 1, 2027", "noarchive"]);
    // Not a date: a number after another rule stays a rule of its own.
    expect(robotsRules("max-snippet: 50, 2027").map((r) => r.rule)).toEqual(["max-snippet:50", "2027"]);
  });

  it("reads the whole date: a date in 2027 hasn't passed on 15 December 2026", () => {
    expect(unavailableAfter("unavailable_after: Dec 31, 2027 23:59:59 EST", NOW)).toEqual({ when: "Dec 31, 2027 23:59:59 EST", passed: false });
    expect(unavailableAfter("unavailable_after: Friday, December 31, 2027", NOW)).toEqual({ when: "Friday, December 31, 2027", passed: false });
    for (const v of ["unavailable_after: December 31, 2027", "googlebot: unavailable_after: July 4, 2027", "max-snippet:50, unavailable_after: Mar 1, 2027, noarchive"]) {
      expect(robotsBlocksIndexing(v, NOW), v).toBe(false);
    }
    expect(unavailableAfter("unavailable_after: December 31, 2025", NOW)).toEqual({ when: "December 31, 2025", passed: true });
    expect(robotsBlocksIndexing("unavailable_after: December 31, 2025", NOW)).toBe(true);
  });
});

describe("a date Google can't read is ignored, never taken as past", () => {
  it("a date without a year, or a lone number, is no date (Chrome would read it as 2001)", () => {
    for (const v of ["unavailable_after: 31 December", "unavailable_after: December 31", "unavailable_after: Dec 31 23:59:59 +0100", "unavailable_after: Dec 31 23:59:59 -0500",
      "unavailable_after: 31 Dec 23:59", "unavailable_after: 12/31", "unavailable_after: 5",
      // A zone written with its name and offset: the offset's four digits aren't a year (fix-up round 1).
      "unavailable_after: Dec 31 23:59:59 GMT-0500", "unavailable_after: Dec 31 23:59:59 UTC-0500", "unavailable_after: December 31 10:00 EST-0500",
      "unavailable_after: Dec 31 23:59:59 UT-0500", "unavailable_after: Dec 31 10:00 PDT-0700"]) {
      expect(unavailableAfter(v, NOW), v).toBeNull();
      expect(robotsBlocksIndexing(v, NOW), v).toBe(false);
    }
  });

  it("the formats Google names still read: RFC 822 (2- and 4-digit years), RFC 850 and ISO 8601, extended and basic", () => {
    const passed = (v) => unavailableAfter(`unavailable_after: ${v}`, NOW)?.passed;
    expect(passed("Fri, 31 Dec 2027 23:59:59 GMT")).toBe(false);
    expect(passed("25 Jun 2010 15:00:00 PST")).toBe(true);
    expect(passed("Fri, 31 Dec 27 23:59:59 GMT")).toBe(false);
    expect(passed("Friday, 31-Dec-27 23:59:59 GMT")).toBe(false);
    expect(passed("Sunday, 06-Nov-94 08:49:37 GMT")).toBe(true);
    expect(passed("25-Aug-2007 15:00:00 EST")).toBe(true);
    // A month whose name ends in t before a four-digit year is still a year, and so is a year before a zone name.
    expect(passed("31-Oct-2027 23:59:59 GMT")).toBe(false);
    expect(passed("31-Oct-2025")).toBe(true);
    expect(passed("25-August-2007")).toBe(true);
    expect(passed("3-Sept-2027")).toBe(false);
    expect(passed("Dec 31 2027 23:59:59 GMT-0500")).toBe(false);
    expect(passed("2027-12-31")).toBe(false);
    expect(passed("2027-12-31T23:59:59+02:00")).toBe(false);
    expect(passed("2020-09-21")).toBe(true);
    expect(passed("20271231")).toBe(false);
    expect(passed("20251231")).toBe(true);
    expect(passed("20271231T235959Z")).toBe(false);
    expect(passed("20251231T2359+0100")).toBe(true);
    // Not a date at all: ignored.
    expect(unavailableAfter("unavailable_after: soon", NOW)).toBeNull();
    expect(unavailableAfter("unavailable_after: 31/12/2027", NOW)).toBeNull();
  });
});

describe("the verdict, Fix this first and the AI card read the date the same way", () => {
  // computeIndexability reads the date against the clock (no `now`), so its later date is far off.
  it("a US date still to come, in the meta tag or the header: Indexable, no noindex finding, Google may use the page", () => {
    expect(computeIndexability(page("unavailable_after: December 31, 2099"), tech())).toMatchObject({ level: "good", verdict: "Indexable" });
    expect(ids("unavailable_after: December 31, 2027")).not.toContain("noindex-meta");
    expect(google("unavailable_after: December 31, 2027").status).toBe("may");
    const header = { "x-robots-tag": "unavailable_after: Dec 31, 2099 23:59:59 EST" };
    expect(computeIndexability(page(""), tech(header)).verdict).toBe("Indexable");
    expect(ids("", header)).not.toContain("noindex-header");
    expect(google("", header).status).toBe("may");
  });

  it("a US date that has passed: Not indexable, with the whole date in the finding", () => {
    const f = collectFindings({ onpage: page("unavailable_after: December 31, 2025"), tech: tech(), now: NOW }).find((x) => x.id === "noindex-meta");
    expect(f.title).toBe("The page's unavailable_after date has passed (meta robots)");
    expect(f.why).toMatch(/^Google stopped showing this page after December 31, 2025\./);
    expect(computeIndexability(page("unavailable_after: December 31, 2025"), tech()).issues[0].msg).toBe("Meta robots: the unavailable_after date (December 31, 2025) has passed");
  });

  it("a date without a year: no verdict either way", () => {
    expect(computeIndexability(page("unavailable_after: 31 December"), tech()).verdict).toBe("Indexable");
    expect(ids("unavailable_after: 31 December")).not.toContain("noindex-meta");
    expect(google("unavailable_after: 31 December").status).toBe("may");
  });
});

// A US date's year rule joins each part that starts with a year to the part before it. On a value built so that
// every part does ("unavailable_after: dec 31, 2027 dec 31, 2027 dec 31, …"), the parser used to read the whole
// growing rule again for every part: a meta robots of a few hundred KB froze the popup for seconds (final check of
// 1.1.0, R-3). It now reads each part once. The limits are far above what a linear read takes, so a busy machine
// doesn't fail them.
describe("a long value in the date's shape is read in one pass", () => {
  const HOSTILE = `unavailable_after: dec 31${", 2027 dec 31".repeat(80000)}`; // about 1 MB
  const ms = (f) => { const t = performance.now(); f(); return performance.now() - t; };

  it("robotsRules on 1 MB takes well under a second, and still reads it as one unavailable_after rule", () => {
    let rules;
    expect(ms(() => { rules = robotsRules(HOSTILE); })).toBeLessThan(1000);
    expect(rules).toHaveLength(1);
    expect(rules[0].rule.startsWith("unavailable_after:dec 31, 2027 dec 31, 2027")).toBe(true);
  });

  it("the verdict, Fix this first and the AI card on 1 MB of it take well under three seconds together", () => {
    expect(ms(() => {
      computeIndexability(page(HOSTILE), tech());
      collectFindings({ onpage: page(HOSTILE), tech: tech(), now: NOW });
      google(HOSTILE);
    })).toBeLessThan(3000);
  });

  it("a rule's name with a long run of spaces and a line break after it is read in one pass too", () => {
    // As before, a line break after the value keeps the whole part one rule for all crawlers.
    const v = `googlebot:${" ".repeat(100000)}x\n x`;
    let rules;
    expect(ms(() => { rules = robotsRules(v); })).toBeLessThan(1000);
    expect(rules).toEqual([{ scope: null, rule: v.toLowerCase() }]);
    expect(robotsRules("googlebot: noindex\n, nofollow")).toEqual([{ scope: "googlebot", rule: "noindex" }, { scope: "googlebot", rule: "nofollow" }]);
    expect(robotsRules("googlebot:\n noindex")).toEqual([{ scope: "googlebot", rule: "noindex" }]);
  });

  it("joins parts as before: a year after a month and day, a date after a weekday, nothing else", () => {
    expect(robotsRules("unavailable_after: Friday, December 31, 2027, noindex").map((r) => r.rule)).toEqual(["unavailable_after:Friday, December 31, 2027", "noindex"]);
    expect(robotsRules("noarchive, unavailable_after: dec 31, 2027 dec 31, 2028, nosnippet").map((r) => r.rule)).toEqual(["noarchive", "unavailable_after:dec 31, 2027 dec 31, 2028", "nosnippet"]);
    expect(robotsRules("max-snippet: 50, dec 31, 2027").map((r) => r.rule)).toEqual(["max-snippet:50", "dec 31", "2027"]);
    expect(robotsRules("unavailable_after: dec 31   , 2027").map((r) => r.rule)).toEqual(["unavailable_after:dec 31   , 2027"]);
  });
});
