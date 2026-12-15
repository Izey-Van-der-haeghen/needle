// The link check stops at MAX_LINKS different links (lib/link-checker.js), and the popup says so. The store
// description and the README describe the check, so neither may promise "every link": they name the cap, with the
// code's own number (final check of 15 December 2026, R1-EDGE-2 and PQ-1).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MAX_LINKS } from "../lib/link-checker.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cap = `up to ${MAX_LINKS.toLocaleString("en-US")} different links`;

describe("the link check's cap in the store description and the README", () => {
  for (const file of ["store/LISTING.md", "README.md"]) {
    it(`${file} names the cap instead of promising a check of every link`, () => {
      const text = read(file);
      expect(text).not.toMatch(/check of every link/i);
      const line = text.split("\n").find((l) => l.includes("Links by page region"));
      expect(line).toContain(`an optional check of whether the links work, ${cap}`);
    });
  }
});
