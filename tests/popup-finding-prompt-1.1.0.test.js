// @vitest-environment jsdom
// Step 16 of 1.1.0 in the real popup, on the demo page. Four of its eight findings have a prompt: title-long,
// desc-long (the harness measures 8 px a character), img-alt and thin.
//  - X20 "Copy prompt" sits in Why and how for those findings only, copies through the popup's one copy
//    listener (registerCopy), with a new nonce for every copy, and keeps focus through a redraw;
//  - "Copy for AI" is fenced too, with its own new nonce for every copy;
//  - P3 "Learn more" links every finding to its page in docs/, draws without fetching anything, and is in
//    neither the developer nor the writer copy.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";
import { docUrl, REPO_URL } from "../lib/links.js";

// The popup's own tables (lib/registry.js), to see which copy a button runs.
const tables = vi.hoisted(() => ({}));
vi.mock("../lib/registry.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, handlerTable: (kind) => (tables[kind] = real.handlerTable(kind)) };
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const copied = [];
const fetched = [];
let harness;

beforeAll(async () => {
  vi.stubGlobal("fetch", vi.fn(async (url) => { fetched.push(String(url)); throw new TypeError("Failed to fetch"); }));
  harness = await loadPopup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await wait(/^Page analysed/);
});
afterAll(() => vi.unstubAllGlobals());

/** Press a button and wait for a new toast; resolves to its words and what was copied. */
async function press(btn) {
  $("copy-toast")?.remove();
  const before = copied.length;
  btn.focus();
  btn.click();
  await vi.waitFor(() => expect($("copy-toast")?.classList.contains("visible")).toBe(true));
  expect(copied.length - before).toBe(1);
  return { toast: $("copy-toast").textContent, text: copied.at(-1) };
}
const nonceOf = (p) => p.match(/^<page_data_([0-9a-f]{8})>$/m)?.[1];
const findingIds = () => [...$("findings-slot").querySelectorAll("li.finding .finding-title")].map((t) => t.id.replace(/^ft-/, ""));

let rules = 300;
/** Draw Fix this first again, as a change of the image rules in Settings does; wait until it is a new card. */
async function redraw() {
  const card = $("findings-card");
  await harness.storage.sync.set({ imgMaxKB: ++rules });
  await vi.waitFor(() => expect($("findings-card")).not.toBe(card));
}

describe("Copy prompt in each finding's Why and how (X20)", () => {
  it("is there for the findings with a prompt only, inside their fold, named and described by the finding", () => {
    expect(findingIds()).toEqual(expect.arrayContaining(["title-long", "desc-long", "img-alt", "thin", "img-lazy-top", "link-empty"]));
    const buttons = [...$("findings-slot").querySelectorAll('[data-copy-fn="findingPrompt"]')];
    expect(buttons.map((b) => b.dataset.finding).sort()).toEqual(["desc-long", "img-alt", "thin", "title-long"]);
    for (const b of buttons) {
      const id = b.dataset.finding;
      expect(b.id).toBe(`prompt-${id}`);
      expect(b.closest("details.sub").querySelector("summary").id).toBe(`why-${id}`);
      expect(b.getAttribute("aria-describedby")).toBe(`ft-${id}`);
      expect(b.textContent.trim()).toBe(`Copy prompt: ${$(`ft-${id}`).textContent}`);
    }
  });

  it("copies through the one copy listener, with the prompt toast and the finding's task", async () => {
    expect(typeof tables.copy.get("findingPrompt")).toBe("function");
    $("why-img-alt").click();
    const { toast, text } = await press($("prompt-img-alt"));
    expect(toast).toBe("Prompt copied: paste it into your AI assistant");
    expect(text).toMatch(/^You are helping fix one problem on a web page, found by the Needle browser extension\.\n/);
    expect(text).toContain("Task: Draft an alt text for each image listed below.");
    expect(text).toContain("- Write in the page's own language (en-GB).");
    const noAlt = FX.onpage.images.find((i) => i.altMissing);
    expect(text).toContain(`<img src="${noAlt.src}">`);
    expect(text.trimEnd().endsWith(`</page_data_${nonceOf(text)}>`)).toBe(true);
  });

  it("makes a new nonce for every copy, for Copy prompt and Copy for AI alike", async () => {
    const a = (await press($("prompt-title-long"))).text;
    const b = (await press($("prompt-title-long"))).text;
    expect(nonceOf(a)).toMatch(/^[0-9a-f]{8}$/);
    expect(nonceOf(b)).toMatch(/^[0-9a-f]{8}$/);
    expect(nonceOf(a)).not.toBe(nonceOf(b));
    const x = (await press($("copy-ai"))).text;
    const y = (await press($("copy-ai"))).text;
    expect(x).toMatch(/^You are an experienced SEO/);
    expect(nonceOf(x)).toMatch(/^[0-9a-f]{8}$/);
    expect(nonceOf(x)).not.toBe(nonceOf(y));
    expect(x).toContain(`Everything between <page_data_${nonceOf(x)}> and </page_data_${nonceOf(x)}> was copied from the web page`);
  });

  it("keeps keyboard focus, and its fold open, when the card is drawn again", async () => {
    $("why-thin").click();
    expect($("why-thin").parentElement.open).toBe(true);
    $("prompt-thin").focus();
    await redraw();
    expect(document.activeElement).toBe($("prompt-thin"));
    expect($("why-thin").parentElement.open).toBe(true);
    // Learn more, next to it, too.
    $("learn-thin").focus();
    await redraw();
    expect(document.activeElement).toBe($("learn-thin"));
  });

  it("the note under the buttons names both prompts", () => {
    expect($("findings-card").querySelector(".card-body > p.muted:last-child").textContent)
      .toBe('"Copy for AI" copies a prompt for the whole page; "Copy prompt", under a finding, one for that fix. Page text in both is marked as data for the assistant.');
  });
});

describe("Learn more in each finding's Why and how (P3)", () => {
  it("one link per finding drawn, to its page in docs/ on GitHub, in a new tab, named after the finding", () => {
    const ids = findingIds();
    expect(ids.length).toBeGreaterThan(0);
    const links = [...$("findings-slot").querySelectorAll("li.finding details.sub a.link-btn")];
    expect(links).toHaveLength(ids.length);
    for (const id of ids) {
      const a = $(`learn-${id}`);
      expect(a.closest("li.finding").querySelector(".finding-title").id).toBe(`ft-${id}`);
      expect(a.getAttribute("href")).toBe(docUrl(id));
      expect(existsSync(path.join(ROOT, a.getAttribute("href").slice(`${REPO_URL}/blob/main/`.length))), id).toBe(true);
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel").split(/\s+/)).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
      expect(a.textContent.trim()).toBe(`Learn more: ${$(`ft-${id}`).textContent}`);
    }
  });

  it("carries no page address, and drawing it fetches nothing and opens no tab", async () => {
    const create = vi.spyOn(harness.chrome.tabs, "create");
    await redraw();
    expect(create).not.toHaveBeenCalled();
    expect(fetched.filter((u) => /github/i.test(u))).toEqual([]);
    const links = $("findings-slot").querySelectorAll('a[href*="/docs/findings/"]');
    expect(links.length).toBe($("findings-slot").querySelectorAll("li.finding").length);
    for (const a of links) {
      const url = new URL(a.href);
      expect(url.search + url.hash).toBe("");
      expect(a.href).not.toContain(encodeURIComponent(FX.url));
      expect(a.href).not.toContain(new URL(FX.url).host);
    }
  });

  it("is in neither the developer copy nor the writer copy", async () => {
    for (const id of ["copy-dev", "copy-writer"]) {
      const { text } = await press($(id));
      expect(text, id).not.toMatch(/docs\/findings|Learn more|github\.com/);
    }
  });
});
