// @vitest-environment jsdom
// Final check of 15 December 2026, fix-up round 1: the texts that say what Needle reads, and what access to
// websites is for, in short sentences. After the first round they said everything, but in sentences of 49 to 77
// words with nested clauses (Settings' Access to websites was one sentence of 74 words). The limit is the welcome
// note's (tests/p3-a11y-popup.test.js): 25 words at most per sentence, a common plain-language limit.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const flat = (s) => s.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
const doc = (f) => new DOMParser().parseFromString(read(f), "text/html");
const MAX = 25;

/** The sentences of a text that have more than MAX words: a sentence ends at . ! or ? before a space. */
const long = (text) => flat(text).split(/(?<=[.!?])\s+/).filter((s) => s.split(/\s+/).length > MAX);

describe("Settings", () => {
  const settings = doc("options.html");
  const items = [...settings.querySelectorAll('section[aria-labelledby="h-privacy"] li')].map((li) => li.textContent);
  it("What Needle reads and sends: what it reads, and what it requests from other websites", () => {
    expect(long(items[0])).toEqual([]);
    expect(long(items.at(-1))).toEqual([]);
  });
  it("Access to websites", () => {
    expect(long(settings.querySelector('section[aria-labelledby="h-access"] p').textContent)).toEqual([]);
  });
  it("the side panel switch", () => {
    expect(long(settings.getElementById("openInSidePanel").closest("label").textContent)).toEqual([]);
  });
});

describe("the privacy policy, the README and the store description", () => {
  it("the policy's In short", () => {
    const short = doc("privacy.html").querySelectorAll("section")[0];
    expect(short.querySelector("h2").textContent).toBe("In short");
    for (const li of short.querySelectorAll("li")) expect(long(li.textContent)).toEqual([]);
  });
  it("the README's Private by default and what it reads under Privacy", () => {
    const lines = read("README.md").split("\n");
    for (const start of ["- **Private by default.**", "- Needle reads the page in the tab you open it on"]) {
      const line = lines.find((l) => l.startsWith(start));
      expect(line).toBeTruthy();
      expect(long(line)).toEqual([]);
    }
  });
  it("the store description's PRIVATE BY DEFAULT", () => {
    const lines = read("store/LISTING.md").split("\n");
    expect(long(lines[lines.indexOf("PRIVATE BY DEFAULT") + 1])).toEqual([]);
  });
});
