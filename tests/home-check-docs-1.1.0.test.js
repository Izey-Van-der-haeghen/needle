// Step 11 of 1.1.0, X11 step b: the docs pages of the two new findings, favicon and site-name, are
// written as step 9's title-rewrite page is: what Needle shows, how to fix it, and Google's own words for
// each rule, quoted from the pages checked on 12 December 2026. tools/docs.mjs reads the repo through
// file URLs, so this file runs in Node, not jsdom (tests/home-check-1.1.0.test.js has the rest).
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("the docs pages of favicon and site-name are written, with sources checked", () => {
  let docs;
  beforeAll(async () => { docs = await import("../tools/docs.mjs"); });
  const read = (id) => readFileSync(path.join(ROOT, "docs", "findings", `${id}.md`), "utf8").replace(/\r\n/g, "\n");

  it("each page is complete: its sections, no TODO, every source quoted with the day it was checked", () => {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    for (const id of ["favicon", "site-name"]) {
      expect(docs.isStub(read(id)), id).toBe(false);
      expect(docs.pageGaps(read(id), tomorrow), id).toEqual([]);
    }
  });

  it("quotes Google's own words for each rule the findings rest on", () => {
    const favicon = read("favicon");
    for (const quote of [
      "Add a <link> tag to the header of your home page",
      "Googlebot must be able to crawl the home page, follow any redirects from there to the page where the favicon is specified, and Googlebot-Image must be able to crawl the favicon file.",
      "Your favicon must be a square (1:1 aspect ratio) that's at least 8x8px.",
      "Google Search supports the following favicon file formats: BMP, GIF, ICO, PNG, JPEG, PPM, and TIFF.",
      "Some crawlers have more than one user agent token; you need to match only one crawler token for a rule to apply."
    ]) expect(favicon.replace(/`/g, ""), quote).toContain(quote);
    expect(read("site-name")).toContain("Make sure whatever you use as the site name in structured data is consistent with how you refer to your site in other sources on your home page that our system considers.");
  });

  it("says what the code does: every format it passes over, a link outside <head>, the HTML before JavaScript, a refresh it doesn't follow", () => {
    const favicon = read("favicon");
    // lib/site-name.js passes over six formats Google doesn't list, by type or extension.
    expect(favicon).not.toContain("SVG, WebP or AVIF");
    expect(favicon).toContain("SVG, WebP, AVIF, JPEG XL, HEIC or HEIF");
    for (const said of ["used only when `<head>` has none", "before JavaScript runs", "not a meta refresh or a Refresh header", "may carry your cookies", "waits until the server check has answered"]) {
      expect(favicon, said).toContain(said);
    }
    for (const said of ["before JavaScript runs", "`name` or `property`", "meta refresh or a Refresh header"]) expect(read("site-name"), said).toContain(said);
  });
});
