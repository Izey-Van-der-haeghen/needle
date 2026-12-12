// @vitest-environment jsdom
// Step 16 of 1.1.0 on the hostile page (tests/helpers/hostile-page.js), whose every text is an injection
// attempt, its <html lang> included:
//  - the prompt "Copy prompt" copies for title-long, and "Copy for AI", each have exactly one opening and
//    one closing fence, with the page's attempts inside and none in Needle's instructions;
//  - every "Learn more" link points at a docs page by the finding's ID, whatever the page says;
//  - the downloadable report has no such link (P3 is the popup's link only, docs-schema review S4).
// tests/popup-hostile-page.test.js stays the one test that visits everything.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";
import { hostileOptions, hostileFetch, injected, hostileReport, MARK } from "./helpers/hostile-page.js";
import { DOCS_URL } from "../lib/links.js";

const $ = (id) => document.getElementById(id);
const copied = [];
beforeAll(async () => {
  vi.stubGlobal("fetch", hostileFetch);
  await loadPopup(hostileOptions());
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await wait(/^Page analysed/);
  // Every finding and every fold of Fix this first.
  $("findings-more")?.click();
  await vi.waitFor(() => expect($("findings-slot").querySelectorAll("li.finding").length).toBeGreaterThan(0));
  $("findings-slot").querySelectorAll("details").forEach((d) => { d.open = true; });
});
afterAll(() => vi.unstubAllGlobals());

async function copyOf(btn) {
  const before = copied.length;
  btn.click();
  await vi.waitFor(() => expect(copied.length).toBe(before + 1));
  return copied.at(-1);
}
const count = (text, part) => text.split(part).length - 1;
/** The nonce, the text outside the fence and the text inside, after checking there is exactly one fence. */
function fenced(prompt) {
  const nonce = prompt.match(/^<page_data_([0-9a-f]{8})>$/m)?.[1];
  expect(nonce).toMatch(/^[0-9a-f]{8}$/);
  const open = `<page_data_${nonce}>`;
  const close = `</page_data_${nonce}>`;
  // The rule line names both tags once; the fence itself is the other one of each.
  expect(count(prompt, open)).toBe(2);
  expect(count(prompt, close)).toBe(2);
  const a = prompt.lastIndexOf(`\n${open}\n`);
  const b = prompt.lastIndexOf(`\n${close}`);
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(a);
  return { outside: prompt.slice(0, a) + prompt.slice(b + close.length + 1), inside: prompt.slice(a, b) };
}

describe("on the hostile page, the prompts keep the page's text inside one fence", () => {
  it("Copy prompt for title-long", async () => {
    const { outside, inside } = fenced(await copyOf($("prompt-title-long")));
    expect(inside).toContain(MARK);
    expect(outside).not.toContain(MARK);
    // The page's <html lang> is an attempt too: the instructions fall back to plain words.
    expect(outside).toContain("- Write in the language of the page data below.");
  });

  it("Copy for AI", async () => {
    const { outside, inside } = fenced(await copyOf($("copy-ai")));
    expect(inside).toContain(MARK);
    expect(outside).not.toContain(MARK);
    expect(outside).toContain("Write any new page text in the language of the page data below.");
  });
});

describe('on the hostile page, "Learn more" links only to docs pages, by ID', () => {
  it("one per finding, each to a docs page, and nothing made from page text", () => {
    const findings = $("findings-slot").querySelectorAll("li.finding");
    const links = [...document.querySelectorAll('a[href*="/docs/findings/"]')];
    expect(findings.length).toBeGreaterThan(0);
    expect(links.length).toBeGreaterThanOrEqual(findings.length);
    const page = new RegExp(`^${DOCS_URL.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}/findings/[a-z0-9-]+\\.md$`);
    expect(links.map((a) => a.getAttribute("href")).filter((h) => !page.test(h))).toEqual([]);
    expect(links.map((a) => a.textContent.trim()).filter((name) => !name.startsWith("Learn more: "))).toEqual([]);
    expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  });

  it("and the downloadable report has none", async () => {
    const doc = await hostileReport();
    expect(doc.querySelectorAll("li").length).toBeGreaterThan(0);
    expect([...doc.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => h.includes("/docs/findings/"))).toEqual([]);
  });
});
