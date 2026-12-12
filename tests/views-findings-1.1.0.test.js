// @vitest-environment jsdom
// Step 2 of 1.1.0: lib/views/findings.js, the convention's first module. Fix this first's card from pure
// functions (top, head, why, actions, note), drawing what popup.js drew. Page text reaches a finding's
// title, why, examples and targets, so every one of them must arrive as text.
// tests/views-findings-proof-1.1.0.test.js shows these checks fail when escaping breaks.
import { describe, it, expect } from "vitest";
import { findingsCardHtml, findingsTopHtml, findingHeadHtml, findingWhyHtml, findingsActionsHtml, findingsNoteHtml } from "../lib/views/findings.js";

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

const one = { id: "img-alt", severity: "medium", area: "Images", title: "1 image without an alt attribute", why: "Why.", fix: "Fix.",
  examples: ["https://e.com/a.jpg"], targets: [{ kind: "image", index: 2, src: "https://e.com/a.jpg" }] };
const three = { id: "heading-skips", severity: "low", area: "Content", title: "3 headings skip a level", why: "Why.", fix: "Fix.",
  examples: ["H3 A", "H4 B", "H4 C"], targets: [{ kind: "heading", index: 1, text: "A" }, { kind: "heading", index: 2, text: "B" }, { kind: "heading", index: 3, text: "C" }] };
const plain = { id: "viewport", severity: "high", area: "Technical", title: "No viewport meta tag", why: "Why.", fix: "Fix." };
const list = (items, leftOut) => Object.assign([...items], leftOut ? { leftOut } : {});
const card = (m) => parse(findingsCardHtml({ findings: list([plain, one, three]), open: true, showAll: false, openWhy: new Set(), issuesShown: false, ...m }));

describe("lib/views/findings.js keeps page text as text", () => {
  const hostile = (f) => ({ ...f, title: `${PAYLOAD}${f.title}`, why: `${PAYLOAD}why`, fix: `${PAYLOAD}fix`, area: `${PAYLOAD}area`,
    examples: (f.examples || []).map((e) => `${e}${PAYLOAD}`), targets: (f.targets || []).map((t) => ({ ...t, src: `${t.src}${PAYLOAD}`, text: `${t.text}${PAYLOAD}` })) });

  it("in the whole card, its left-out list included", () => {
    const findings = list([plain, one, three].map(hostile), [{ ...plain, id: "thin", title: `${PAYLOAD} thin` }]);
    const root = parse(findingsCardHtml({ findings, open: true, showAll: true, openWhy: new Set(["img-alt"]), issuesShown: false }));
    expect(injected(root).map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
    for (const part of [".finding-title", "summary[id^='why-']", ".finding p", ".plain-list.mono li", ".card-body > details.sub li"]) {
      expect(root.querySelector(part)?.textContent, part).toContain(MARK);
    }
    // A target crosses as JSON in data-highlight: still one attribute, parsed back whole.
    expect(JSON.parse(root.querySelector("#loc-img-alt").dataset.highlight).src).toBe(`https://e.com/a.jpg${PAYLOAD}`);
  });

  it("in each part on its own", () => {
    const f = hostile(three);
    for (const html of [findingHeadHtml(f), findingWhyHtml(f, true), findingsTopHtml(list([f], [f])), findingsActionsHtml({ findings: [f], issuesShown: true })]) {
      const root = parse(html);
      expect(injected(root)).toEqual([]);
    }
    expect(parse(findingHeadHtml(f)).textContent).toContain(MARK);
    expect(parse(findingWhyHtml(f, false)).textContent).toContain(MARK);
  });
});

describe("lib/views/findings.js draws Fix this first as popup.js did", () => {
  it("the summary counts every severity, with the left-out count", () => {
    const root = parse(findingsCardHtml({ findings: list([plain, one, three], [plain]), open: false, showAll: false, openWhy: new Set(), issuesShown: false }));
    const details = root.querySelector("details#findings-card");
    expect(details.open).toBe(false);
    expect(root.querySelector("#findings-summary").hasAttribute("data-focus-fallback")).toBe(true);
    expect([...root.querySelectorAll("#findings-summary .tag")].map((t) => t.textContent)).toEqual(["✗1 high", "!1 medium", "1 low", "1 left out"]);
    expect(card({ findings: list([]) }).querySelector("#findings-summary .tag").textContent).toBe("✓nothing found");
  });

  it("a finding's head: severity, title, and a crosshair for one place or Show N on page by ID for several", () => {
    const head = parse(findingHeadHtml(one));
    expect(head.querySelector(".finding-title#ft-img-alt").textContent).toBe(one.title);
    expect(head.querySelector(".tag").textContent).toBe("!Medium");
    const loc = head.querySelector("button#loc-img-alt.locate");
    expect(loc.getAttribute("aria-label")).toBe("Show on the page: 1 image without an alt attribute");
    expect(loc.getAttribute("aria-describedby")).toBe("ft-img-alt");
    const show = parse(findingHeadHtml(three)).querySelector("button#show-heading-skips");
    expect(show.textContent).toBe("Show 3 on page");
    expect(show.dataset.findingShow).toBe("heading-skips");
    expect(parse(findingHeadHtml(plain)).querySelector("button")).toBeNull();
  });

  it("a finding's Why and how: its own id, open as the reader left it, examples up to 8", () => {
    const many = { ...three, examples: Array.from({ length: 11 }, (_, i) => `H3 Heading ${i}`), targets: [] };
    const why = parse(findingWhyHtml(many, true)).querySelector("details.sub");
    expect(why.dataset.fid).toBe("heading-skips");
    expect(why.open).toBe(true);
    expect(why.querySelector("summary#why-heading-skips").textContent).toBe("Why and how · Content: 3 headings skip a level");
    expect(why.querySelectorAll(".plain-list.mono li")).toHaveLength(8);
    expect(why.textContent).toContain("…and 3 more");
    expect(parse(findingWhyHtml(plain, false)).querySelector("details.sub").open).toBe(false);
  });

  it("the top: the left-out note and its fold, with an id and a data-fid, so a redraw keeps focus and the fold", () => {
    expect(findingsTopHtml(list([plain]))).toBe("");
    const top = parse(findingsTopHtml(list([plain], [one, three]), true));
    expect(top.querySelector("p.muted").textContent).toMatch(/2 findings that only matter in search results are left out while the page is noindex/);
    const fold = top.querySelector("details.sub");
    expect(fold.dataset.fid).toBe("left-out");
    expect(fold.open).toBe(true);
    expect(fold.querySelector("summary").id).toBe("findings-left-out-summary");
    expect(fold.querySelector("summary").textContent).toBe("Show the 2 left out");
    expect(parse(findingsTopHtml(list([plain], [one]), false)).querySelector("details.sub").open).toBe(false);
  });

  it("the actions: Show all on page only when a finding has a place on the page, and the three copies", () => {
    const withPlaces = parse(findingsActionsHtml({ findings: [one], issuesShown: true }));
    expect(withPlaces.querySelector("#toggle-issues").textContent).toBe("Hide on page");
    // Step 18 (X2) adds Copy for a writer between the two.
    expect([...withPlaces.querySelectorAll("[data-copy-fn]")].map((b) => [b.id, b.dataset.copyFn, b.textContent]))
      .toEqual([["copy-dev", "issuesMarkdown", "Copy for a developer"], ["copy-writer", "writerMarkdown", "Copy for a writer"], ["copy-ai", "aiPrompt", "Copy for AI"]]);
    expect(parse(findingsActionsHtml({ findings: [plain], issuesShown: false })).querySelector("#toggle-issues")).toBeNull();
    // Step 16 (X20) adds that the page's text in it is marked as data.
    expect(parse(findingsNoteHtml()).textContent).toBe('"Copy for AI" copies a prompt with this page\'s data for ChatGPT, Claude or Gemini. Page text in it is marked as data for the assistant.');
  });

  it("the top 8, then Show all N; every finding once Show all is pressed; a note when there is nothing", () => {
    const nine = list(Array.from({ length: 9 }, (_, i) => ({ ...plain, id: `f${i}`, title: `Finding ${i}` })));
    expect(card({ findings: nine }).querySelectorAll("li.finding")).toHaveLength(8);
    expect(card({ findings: nine }).querySelector("#findings-more").textContent).toBe("Show all 9");
    expect(card({ findings: nine, showAll: true }).querySelectorAll("li.finding")).toHaveLength(9);
    expect(card({ findings: nine, showAll: true }).querySelector("#findings-more").textContent).toBe("Show the top 8");
    expect(card({}).querySelector("#findings-more")).toBeNull();
    expect(card({ findings: list([]) }).querySelector(".card-body > p.muted").textContent).toBe("The automated checks found nothing to fix. Still read the page as a visitor would.");
  });
});
