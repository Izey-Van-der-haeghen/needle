// @vitest-environment jsdom
// Step 16 of 1.1.0: what each finding's "Why and how" fold gains (PLAN 2.3).
//  - X20: "Copy prompt", for the ten finding IDs with a prompt (lib/finding-prompts.js), copied through the
//    popup's one copy listener (data-copy-fn), with a stable id so a redraw keeps focus on it.
//  - P3: "Learn more", a link to the finding's page in docs/ on GitHub (docUrl in lib/links.js). It opens
//    in a new tab, carries no page address, and its name says which finding it belongs to.
// tests/views-finding-prompt-proof-1.1.0.test.js shows the hostile checks fail when escaping breaks.
import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findingsCardHtml, findingWhyHtml, findingsNoteHtml } from "../lib/views/findings.js";
import { docUrl, REPO_URL } from "../lib/links.js";
import { FINDING_IDS, FINDING_INFO } from "../lib/findings.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

const imgAlt = { id: "img-alt", severity: "medium", area: "Images", title: "1 image without an alt attribute", why: "Why.", fix: "Fix.",
  examples: ["https://e.com/a.jpg"], targets: [{ kind: "image", index: 2, src: "https://e.com/a.jpg" }] };
const viewport = { id: "viewport", severity: "high", area: "Technical", title: "No viewport meta tag", why: "Why.", fix: "Fix." };
const why = (x, opts) => parse(findingWhyHtml(x, true, opts)).querySelector("details.sub");
/** The local file a docs address on GitHub stands for: docs/findings/<id>.md in this repo. */
const fileOf = (url) => path.join(ROOT, url.slice(`${REPO_URL}/blob/main/`.length));

describe("Why and how: Copy prompt, for a finding with a prompt", () => {
  it("is a copy button inside the fold, after the fix, with its own id, named and described by the finding", () => {
    const fold = why(imgAlt, { prompt: true });
    const btn = fold.querySelector("button#prompt-img-alt");
    expect(btn).not.toBeNull();
    expect(btn.type).toBe("button");
    expect(btn.dataset.copyFn).toBe("findingPrompt");
    expect(btn.dataset.finding).toBe("img-alt");
    expect(btn.getAttribute("aria-describedby")).toBe("ft-img-alt");
    expect(btn.textContent.trim()).toBe("Copy prompt: 1 image without an alt attribute");
    expect(btn.querySelector(".visually-hidden").textContent).toBe(": 1 image without an alt attribute");
    // After the Fix paragraph and the examples.
    const order = [...fold.querySelectorAll("p, ul, button, a")];
    expect(order.indexOf(btn)).toBeGreaterThan(order.findIndex((el) => el.textContent.startsWith("Fix:")));
    expect(order.indexOf(btn)).toBeGreaterThan(order.indexOf(fold.querySelector("ul.plain-list")));
  });

  it("is not there for a finding without a prompt, nor when the popup says its data is missing", () => {
    expect(why(viewport, { prompt: false }).querySelector("[data-copy-fn]")).toBeNull();
    expect(why(imgAlt).querySelector("[data-copy-fn]")).toBeNull();
  });

  it("the card draws it for exactly the findings the popup names in prompts", () => {
    const root = parse(findingsCardHtml({ findings: [viewport, imgAlt], open: true, showAll: false, openWhy: new Set(), issuesShown: false, prompts: new Set(["img-alt"]) }));
    expect([...root.querySelectorAll('[data-copy-fn="findingPrompt"]')].map((b) => b.id)).toEqual(["prompt-img-alt"]);
    expect(root.querySelector("#prompt-img-alt").closest("details.sub").dataset.fid).toBe("img-alt");
  });

  it("the note under the buttons names both prompts when a finding has one, and says page text is marked as data", () => {
    const withPrompt = parse(findingsCardHtml({ findings: [imgAlt], open: true, showAll: false, openWhy: new Set(), issuesShown: false, prompts: new Set(["img-alt"]) }));
    expect(withPrompt.querySelector(".card-body > p.muted:last-child").textContent)
      .toBe('"Copy for AI" copies a prompt for the whole page; "Copy prompt", under a finding, one for that fix. Page text in both is marked as data for the assistant.');
    const without = parse(findingsCardHtml({ findings: [viewport], open: true, showAll: false, openWhy: new Set(), issuesShown: false, prompts: new Set() }));
    expect(without.querySelector(".card-body > p.muted:last-child").textContent)
      .toBe('"Copy for AI" copies a prompt with this page\'s data for ChatGPT, Claude or Gemini. Page text in it is marked as data for the assistant.');
    expect(parse(findingsNoteHtml()).textContent).toMatch(/marked as data for the assistant\.$/);
  });

  it("the note names Copy prompt only when a drawn finding has it, not when a filter or the top 8 hides it", () => {
    const note = (model) => parse(findingsCardHtml({ open: true, showAll: false, openWhy: new Set(), issuesShown: false, prompts: new Set(["img-alt"]), ...model }))
      .querySelector(".card-body > p.muted:last-child").textContent;
    const onePrompt = /^"Copy for AI" copies a prompt with this page's data/;
    // "Quick wins" keeps viewport only.
    expect(note({ findings: [{ ...viewport, size: "quick" }, imgAlt], filter: "quick" })).toMatch(onePrompt);
    expect(note({ findings: [{ ...viewport, size: "quick" }, imgAlt], filter: "all" })).toMatch(/"Copy prompt", under a finding/);
    // img-alt is the 9th: the top 8 leave it out, "Show all" draws it.
    const eight = Array.from({ length: 8 }, (_, i) => ({ ...viewport, id: `viewport-${i}` }));
    expect(note({ findings: [...eight, imgAlt] })).toMatch(onePrompt);
    expect(note({ findings: [...eight, imgAlt], showAll: true })).toMatch(/"Copy prompt", under a finding/);
  });
});

describe("Why and how: Learn more, a link to the finding's page in docs/", () => {
  it("links to the finding's page on GitHub in a new tab, with no referrer and no page address", () => {
    const a = why(imgAlt).querySelector("a#learn-img-alt");
    expect(a).not.toBeNull();
    expect(a.getAttribute("href")).toBe(docUrl("img-alt"));
    expect(a.getAttribute("href")).toBe("https://github.com/Izey-Van-der-haeghen/needle/blob/main/docs/findings/img-alt.md");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel").split(/\s+/).sort()).toEqual(["noopener", "noreferrer"]);
    expect(a.className).toBe("link-btn");
    // Visibly "Learn more" and the external icon; its name says which finding.
    const visible = a.cloneNode(true);
    visible.querySelectorAll(".visually-hidden").forEach((n) => n.remove());
    expect(visible.textContent.trim()).toBe("Learn more");
    expect(a.textContent.trim()).toBe("Learn more: 1 image without an alt attribute");
    expect(a.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it("every registered finding gets a link to a page that exists in docs/findings/", () => {
    const missing = FINDING_IDS.filter((id) => {
      const href = why({ ...viewport, id }).querySelector(`a#learn-${id}`)?.getAttribute("href");
      return href !== docUrl(id) || !existsSync(fileOf(href));
    });
    expect(FINDING_IDS.length).toBeGreaterThan(60);
    expect(missing).toEqual([]);
  });

  it("an ID Needle doesn't know gets no link (not even one shaped like an ID)", () => {
    for (const id of ["constructor", "tostring", "no-such-finding", "Title-Long", "../x"]) {
      expect(Object.hasOwn(FINDING_INFO, id), id).toBe(false);
      expect(why({ ...viewport, id }).querySelector("a"), id).toBeNull();
    }
  });

  it("the page's text in a finding's title stays text in both names", () => {
    const hostile = { ...imgAlt, title: `${PAYLOAD}1 image without an alt attribute` };
    const root = why(hostile, { prompt: true });
    expect(injected(root).map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
    expect(root.querySelector("#learn-img-alt .visually-hidden").textContent).toContain(MARK);
    expect(root.querySelector("#prompt-img-alt .visually-hidden").textContent).toContain(MARK);
    expect(root.querySelector("#learn-img-alt").getAttribute("href")).toBe(docUrl("img-alt"));
  });
});
