// Layout fixes that jsdom can't measure, because it has no layout. These tests read popup.css and
// check that the rule is there.
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

// Comments out, so a rule that is only described or commented out doesn't count.
const css = readFileSync(new URL("../popup.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("popup.css", () => {
  it("wraps one long word in the Google preview, so the 320 px side panel doesn't scroll sideways", () => {
    // On the box, so the crumbs, the title and the description all wrap.
    expect(css).toMatch(/(^|\n)\.serp-preview\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it("wraps a long label in a row, so a sitemap path doesn't run under its status tag at 320 or 360 px", () => {
    // Browser recheck of 17 December 2026, R-D-2 (WCAG 1.4.10, also in 1.0.3): the label column is 120 px to 38%, and
    // Chrome broke a path such as /sitemap_index.xml.gz or /sitemaps/sitemap.xml only after a hyphen, so its end ran
    // under the tag in the value column. The value column already wrapped anywhere.
    expect(css).toMatch(/(^|\n)\.row \.k\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it("evens out the last lines of a sitemap path, so a long one doesn't end in a short tail", () => {
    // R-E-1, measured as K4: only the Sitemap card's path label, so no other row changes.
    expect(css).toMatch(/(^|\n)\.row \.k:has\(> \.sitemap-path\)\s*\{[^}]*text-wrap:\s*pretty/);
  });

  it("keeps History, theme and Settings in place in the side panel when Download appears", () => {
    // The brand takes the free space, so a new icon appears to the left of History.
    expect(css).toMatch(/(^|\n)html\.side-panel \.topbar \.brand\s*\{[^}]*margin-inline-end:\s*auto/);
  });
});
