// @vitest-environment jsdom
// Step 16 of 1.1.0 in the real popup, on the demo page: "Copy prompt" for thin and desc-* carries the
// page's main text once Needle has read it (serp-writers.md 5.2), and says "(main text not included)"
// before. The reader reaches the button by opening the finding's "Why and how", so opening that fold
// starts reading the text (GET_MAIN_TEXT, the same message as the Content card's); the copy stays
// synchronous with what is loaded. Folds of findings whose prompt has no main text read nothing.
// A popup of its own: tests/popup-finding-prompt-1.1.0.test.js opens thin's fold early.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const copied = [];
let harness;

beforeAll(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
  harness = await loadPopup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await wait(/^Page analysed/);
});
afterAll(() => vi.unstubAllGlobals());

async function copyOf(btn) {
  const before = copied.length;
  btn.click();
  await vi.waitFor(() => expect(copied.length).toBe(before + 1));
  return copied.at(-1);
}
/** The text between the fence lines. */
function inside(prompt) {
  const nonce = prompt.match(/^<page_data_([0-9a-f]{8})>$/m)?.[1];
  expect(nonce).toMatch(/^[0-9a-f]{8}$/);
  return prompt.slice(prompt.indexOf(`\n<page_data_${nonce}>\n`), prompt.lastIndexOf(`\n</page_data_${nonce}>`));
}
const mainTextReads = () => harness.tabMessages.filter((m) => m.msg?.type === "GET_MAIN_TEXT").length;
/** Open a finding's Why and how as a click on its summary does, and wait for its toggle event. */
async function openWhy(id) {
  const fold = $(`why-${id}`).parentElement;
  const toggled = new Promise((resolve) => fold.addEventListener("toggle", resolve, { once: true }));
  $(`why-${id}`).click();
  await toggled;
  await new Promise((resolve) => setTimeout(resolve, 0));
}
/** The demo page's main text starts with its H1; its first paragraph is only in the main text. */
const START = FX.main.text.split("\n")[0];
const BODY = FX.main.text.split("\n").filter(Boolean)[1];

describe("Copy prompt and the page's main text", () => {
  it("before Needle has read the main text, the prompt says it isn't included", async () => {
    expect(BODY.length).toBeGreaterThan(40);
    expect(mainTextReads()).toBe(0);
    const text = inside(await copyOf($("prompt-desc-long")));
    expect(text).toContain("Main text (the first 1,200 characters):\n(main text not included)");
    expect(text).not.toContain(BODY);
  });

  it("opening Why and how of a finding whose prompt has no main text reads nothing", async () => {
    await openWhy("title-long");
    await openWhy("img-alt");
    expect(mainTextReads()).toBe(0);
  });

  it("opening Why and how of thin reads the main text, and its Copy prompt then carries it inside the fence", async () => {
    await openWhy("thin");
    await vi.waitFor(() => expect(mainTextReads()).toBe(1));
    // The Content card shows what was read (loadTextAnalysis), so the text is in by then.
    await vi.waitFor(() => expect($("text-analysis").textContent).toContain("Readability"));
    const thin = inside(await copyOf($("prompt-thin")));
    expect(thin).toContain(`Main text (the first 2,000 characters):\n${START}`);
    expect(thin).toContain(BODY);
    expect(thin).not.toContain("(main text not included)");
    // desc-long uses the same text, read once.
    expect(inside(await copyOf($("prompt-desc-long")))).toContain(`Main text (the first 1,200 characters):\n${START}`);
    await openWhy("desc-long");
    expect(mainTextReads()).toBe(1);
  });
});
