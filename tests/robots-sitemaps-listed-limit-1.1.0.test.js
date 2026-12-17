// Review of the fix for the browser recheck's R-ST-1 (16 December 2026), P3-2: "Sitemaps listed" shows each robots.txt
// Sitemap line whole, but a hostile robots.txt (read up to 500 KiB) could put one line of hundreds of thousands of
// characters into the Technical tab and the report. A line is shown whole up to 2,048 characters, the sitemaps.org
// limit for an address, and cut with "…" past it; every realistic address stays whole.
import { describe, it, expect } from "vitest";
import { listedLine, lineAsWritten } from "../lib/technical.js";

const SITE = "https://example.com";
const line = (n) => `${SITE}/${"s".repeat(n - SITE.length - 5)}.xml`;

describe("Sitemaps listed: how long a line may be", () => {
  it("shows a line of up to 2,048 characters whole", () => {
    expect(listedLine(line(300))).toBe(line(300));
    expect(listedLine(line(2048))).toBe(line(2048));
  });

  it("cuts a longer line at 2,048 characters with …", () => {
    const shown = listedLine(line(500000));
    expect([...shown].length).toBe(2048);
    expect(shown.endsWith("…")).toBe(true);
    expect(shown.startsWith(`${SITE}/sss`)).toBe(true);
  });

  it("cuts by characters, not UTF-16 units, and escapes hidden ones after the cut", () => {
    const tags = "\u{E0041}".repeat(3000);
    const shown = listedLine(`/${tags}`);
    expect(shown.endsWith("…")).toBe(true);
    expect(shown).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    expect(shown.split("%F3%A0%81%81").length - 1).toBe(2046);
  });

  it("the card's sentence still cuts at 200 characters", () => {
    expect([...lineAsWritten(line(300))].length).toBe(200);
  });
});
