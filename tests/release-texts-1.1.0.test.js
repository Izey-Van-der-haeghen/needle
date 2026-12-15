// The release texts of 1.1.0 (release round, 12 December 2026): the store listing, the README and What's new say
// what the code does, with the code's own numbers. The privacy policy has its own tests
// (tests/aikido-follow-b-privacy.test.js), and so do the store's What's new lines (tests/review-1.0.2-fixes.test.js).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { AI_BOTS } from "../lib/ai-bots.js";
import { PROMPT_TASKS } from "../lib/finding-prompts.js";
import { LIST_MAX } from "../lib/url-list.js";
import { MISSING_PAGE_PREFIX } from "../lib/missing-page.js";
import { WHATS_NEW } from "../lib/whats-new.js";
import { README_INTRO } from "../tools/docs.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const listing = read("store/LISTING.md");
const lines = listing.split("\n");
/** The description as pasted into the dashboard: from under "**Description**" to the note under it. */
const description = lines.slice(lines.indexOf("**Description**") + 1, lines.findIndex((l) => l.startsWith("> Replace this section"))).join("\n").trim();
/** A permission justification's line, by the permission's name. */
const justification = (name) => lines.find((l) => l.startsWith(`- ${name}`)) || "";
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

describe("the store listing", () => {
  it("keeps the reviewer notes under the dashboard's 500 characters", () => {
    const at = lines.findIndex((l) => l.startsWith("## Notes for the reviewer"));
    const notes = lines.slice(at + 1).filter((l) => l.trim() && !l.startsWith("Username and password"));
    expect(notes).toHaveLength(1);
    expect([...notes[0]].length).toBeLessThanOrEqual(500);
    // Every feature that asks for access to websites, by the names the reviewer sees.
    for (const asks of ["link checks", "Compare", "image sizes", "the hreflang, www and missing-page checks", "sitemaps on other sites", "the side panel following tabs"]) {
      expect(notes[0]).toContain(asks);
    }
  });

  it("keeps the description within the store's 16,000 characters", () => {
    expect([...description].length).toBeLessThanOrEqual(16000);
  });

  it("names GEO, AEO, LLMO and AI SEO in one sentence, and nowhere else, never as a keyword list", () => {
    expect(description).toContain("One tool for classic SEO and for optimising for AI search, whatever you call it: GEO (generative engine optimisation), AEO (answer engine optimisation), LLMO (large language model optimisation) or AI SEO.");
    for (const term of [/\bGEO\b/g, /\bAEO\b/g, /\bLLMO\b/g, /\bAI SEO\b/g]) {
      expect(description.match(term), String(term)).toHaveLength(1);
    }
  });

  it("says each finding's page quotes its source or says the rule is Needle's own, instead of claiming every rule follows the vendors", () => {
    expect(description).not.toMatch(/rules follow Google's/);
    expect(description).toContain("Where its rules rest on Google's, Bing's or the AI companies' documentation, each finding's page quotes it; where a rule or limit is Needle's own, the page says so.");
  });

  it("counts the AI crawlers, the Copy prompt fixes and the list's pages as the code does", () => {
    expect(description).toContain(`Which of ${AI_BOTS.length} AI crawlers and controls your robots.txt allows`);
    const prompts = WORDS[Object.keys(PROMPT_TASKS).length];
    expect(description).toContain(`${prompts} common fixes, such as a title or alt text, get a prompt of their own`);
    expect(WHATS_NEW["1.1.0"][0]).toContain(`a ready prompt for ${prompts} common fixes`);
    expect(description).toContain(`up to ${LIST_MAX} pages of one site at once`);
    expect(justification("Host permissions")).toContain(`checking a list of up to ${LIST_MAX} pages of one site`);
  });

  it("justifies scripting and access to websites with every request 1.1.0 makes", () => {
    const scripting = justification("`scripting`");
    for (const part of ["when the user clicks, the home page, its favicon and one made-up address to check how missing pages answer", "read the speed measurements the browser recorded for that page"]) {
      expect(scripting).toContain(part);
    }
    const hosts = justification("Host permissions");
    for (const part of ["loading the same page on another host (a release check of staging against live)", "reading sitemaps on another website", "reading where a missing page's redirect to another website leads"]) {
      expect(hosts).toContain(part);
    }
    // The missing-page check shows "Allow access to websites" when it can't see where a redirect leads.
    expect(hosts).not.toContain("never asks");
    // The made-up address the policy and the listing describe is the one the check asks for.
    expect(read("privacy.html")).toContain(`/${MISSING_PAGE_PREFIX}`);
  });
});

describe("the README", () => {
  it("links How Needle decides with the docs index's own sentence about sources", () => {
    const readme = read("README.md");
    const sentence = "Where a rule rests on official documentation, its page quotes it with the date it was checked; where it is Needle's own rule or limit, the page says so.";
    expect(README_INTRO).toContain(sentence);
    expect(readme).toContain("[How Needle decides](docs/README.md)");
    expect(readme).toContain(sentence);
    expect(readme).toContain("by words, headings, links and JSON-LD types");
  });
});
