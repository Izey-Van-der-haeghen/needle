// @vitest-environment jsdom
// Step 18 of 1.1.0, X2 in lib/views/findings.js (fix-workflow.md 2.1, review items 3 and 16): Fix this
// first's filters (All / What I can fix myself / Quick wins), what each one hides, the owner and size line
// in "Why and how", and "Copy for a writer". The list, its top 8, "Show all N", "Show all on page" and the
// skip button act on the filtered list; the summary's tags keep counting every finding.
import { describe, it, expect } from "vitest";
import { findingsCardHtml, findingWhyHtml, findingsActionsHtml, findingsFilterHtml } from "../lib/views/findings.js";

const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
let n = 0;
const f = (severity, owner, size, extra = {}) => ({ id: `f${n++}`, severity, owner, size, area: "Content", title: `Finding ${n}`, why: "Why.", fix: "Fix.", ...extra });
const place = { targets: [{ kind: "heading", index: 1, text: "A" }] };
// 13 findings: 2 critical and 2 high a developer or the server fixes, 5 the writer or the CMS can fix
// (3 of them quick edits), and 4 more that are quick edits for others.
const ALL = Object.assign([
  f("critical", "server", "release"), f("critical", "developer", "release"), f("high", "developer", "some", place), f("high", "developer", "release"),
  f("medium", "writer", "quick", place), f("medium", "cms", "quick"), f("medium", "writer", "some"), f("low", "writer", "some"), f("low", "cms", "quick"),
  f("low", "seo", "quick"), f("low", "seo", "quick"), f("low", "server", "quick"), f("low", "developer", "quick")
], { leftOut: [] });
const card = (m = {}) => parse(findingsCardHtml({ findings: ALL, open: true, showAll: false, openWhy: new Set(), issuesShown: false, ...m }));
const titles = (root) => [...root.querySelectorAll("#finding-items .finding-title")].map((el) => el.textContent);
const titlesOf = (list) => list.map((x) => x.title);
/** The lines under the filters: the hint, then what the filter hides or that it leaves nothing. */
const under = (root) => ["#findings-filter-hint", "#findings-filter-note"].map((sel) => root.querySelector(sel)).filter(Boolean);

describe("the filter row", () => {
  it("three buttons in a group named Filter findings, one pressed, the counts in their names, each with its own id", () => {
    const row = card({ filter: "self" }).querySelector('[role="group"]');
    expect(row.getAttribute("aria-label")).toBe("Filter findings");
    expect(row.classList.contains("filter-row")).toBe(true);
    const buttons = [...row.querySelectorAll("button")];
    expect(buttons.map((b) => [b.id, b.textContent, b.getAttribute("aria-pressed"), b.type])).toEqual([
      ["filter-findings-all", "All 13", "false", "button"],
      ["filter-findings-self", "What I can fix myself 5", "true", "button"],
      ["filter-findings-quick", "Quick wins 7", "false", "button"]
    ]);
    // The names don't change with the pressed state (APG button pattern): only the counts move.
    const other = [...card({ filter: "quick" }).querySelectorAll('[role="group"] button')].map((b) => b.textContent);
    expect(other).toEqual(buttons.map((b) => b.textContent));
    expect(card({ filter: "quick" }).querySelector("#filter-findings-quick").getAttribute("aria-pressed")).toBe("true");
  });

  it("comes after the left-out note, and only when there are findings", () => {
    const withLeft = parse(findingsCardHtml({ findings: Object.assign([...ALL], { leftOut: [f("low", "writer", "quick")] }), open: true, showAll: false, openWhy: new Set(), issuesShown: false, filter: "all" }));
    const body = withLeft.querySelector(".card-body");
    const order = [...body.children].map((el) => el.matches('[data-fid="left-out"]') ? "left-out" : el.matches('[role="group"]') ? "filters" : el.id || el.localName);
    expect(order.indexOf("left-out")).toBeLessThan(order.indexOf("filters"));
    expect(order.indexOf("filters")).toBeLessThan(order.indexOf("finding-items"));
    expect(findingsFilterHtml({ findings: Object.assign([], { leftOut: [] }), filter: "all" })).toBe("");
    expect(card({ findings: Object.assign([], { leftOut: [] }) }).querySelector('[role="group"]')).toBeNull();
  });

  it("under a filter: its hint, then what it hides that matters, verdict first, with Show all findings", () => {
    const self = card({ filter: "self" });
    const [hint, hidden] = under(self);
    expect(hint.textContent).toBe("Findings usually fixed in the page editor or the CMS's settings, without a developer.");
    expect(hint.classList.contains("muted")).toBe(true);
    expect(hidden.textContent).toBe("Hidden by this filter: ✗2 critical, ✗2 high. Show all findings");
    // Status as word and symbol: each count is a tag, its symbol hidden from screen readers.
    expect([...hidden.querySelectorAll(".tag")].map((t) => [t.className, t.querySelector('[aria-hidden="true"]')?.textContent])).toEqual([["tag bad", "✗"], ["tag bad", "✗"]]);
    expect(hidden.querySelector("button#findings-unfilter.link-btn").type).toBe("button");
    expect(under(card({ filter: "quick" }))[0].textContent).toBe("Findings that usually take a quick edit: one field, tag or setting, or the same edit on up to 3 items, such as images, links, headings or buttons.");
    // All: no hint, nothing hidden.
    expect(under(card({ filter: "all" }))).toHaveLength(0);
    expect(card({ filter: "all" }).querySelector("#findings-unfilter")).toBeNull();
  });

  it("an empty filter says so, with Show all findings, and draws no list", () => {
    const devOnly = Object.assign(ALL.filter((x) => x.owner === "developer" || x.owner === "server").filter((x) => x.size !== "quick"), { leftOut: [] });
    const root = card({ findings: devOnly, filter: "quick" });
    expect(root.querySelector("#finding-items")).toBeNull();
    const lines = under(root).map((p) => p.textContent);
    expect(lines).toEqual(["Findings that usually take a quick edit: one field, tag or setting, or the same edit on up to 3 items, such as images, links, headings or buttons.", `None of the ${devOnly.length} findings is a quick edit. Show all findings`]);
    expect(root.querySelector("#findings-unfilter")).not.toBeNull();
    expect(root.textContent).not.toMatch(/found nothing to fix/);
    // The summary still counts every finding.
    expect(root.querySelector("#findings-summary").textContent).toMatch(/2 critical.*2 high/);
  });
});

describe("the list, its buttons and the skip button follow the filter", () => {
  it("the list shows only the filter's findings, in their order, top 8 first", () => {
    expect(titles(card({ filter: "self" }))).toEqual(titlesOf(ALL.filter((x) => x.owner === "writer" || x.owner === "cms")));
    const quick = ALL.filter((x) => x.size === "quick");
    expect(titles(card({ filter: "quick" }))).toEqual(titlesOf(quick));
    expect(card({ filter: "quick" }).querySelector("#findings-more")).toBeNull();
    expect(titles(card({ filter: "all" }))).toEqual(titlesOf(ALL.slice(0, 8)));
    expect(card({ filter: "all" }).querySelector("#findings-more").textContent).toBe("Show all 13");
    // The summary's tags count every finding, whatever the filter.
    expect(card({ filter: "self" }).querySelector("#findings-summary").textContent).toBe(card({ filter: "all" }).querySelector("#findings-summary").textContent);
  });

  it("after Show all, the skip button counts the filtered list, and goes when it is shorter than 10", () => {
    expect(card({ filter: "all", showAll: true }).querySelector("#skip-finding-items").textContent).toBe("Skip past the 13 findings");
    const many = Object.assign([...ALL, ...Array.from({ length: 6 }, () => f("low", "writer", "quick"))], { leftOut: [] });
    expect(card({ findings: many, filter: "self", showAll: true }).querySelector("#skip-finding-items").textContent).toBe("Skip past the 11 findings");
    expect(card({ findings: many, filter: "quick", showAll: true }).querySelector("#skip-finding-items").textContent).toBe("Skip past the 13 findings");
    expect(card({ filter: "self", showAll: true }).querySelector("#skip-finding-items")).toBeNull();
  });

  it("Show all on page is drawn when a finding of the filtered list has a place on the page", () => {
    expect(card({ filter: "all" }).querySelector("#toggle-issues")).not.toBeNull();
    expect(card({ filter: "self" }).querySelector("#toggle-issues")).not.toBeNull();
    // Quick wins: none of them has a place on the page.
    const noPlaces = Object.assign(ALL.map((x) => (x.size === "quick" ? { ...x, targets: undefined } : x)), { leftOut: [] });
    expect(card({ findings: noPlaces, filter: "quick" }).querySelector("#toggle-issues")).toBeNull();
    expect(card({ findings: noPlaces, filter: "all" }).querySelector("#toggle-issues")).not.toBeNull();
  });
});

describe("Why and how, and the copies", () => {
  it("Why and how starts with who usually fixes it and how big it is, muted", () => {
    const why = parse(findingWhyHtml({ ...ALL[4], id: "h1-missing" }, true)).querySelector("details.sub");
    const first = why.querySelector("summary").nextElementSibling;
    expect(first.textContent).toBe("Usually fixed by the writer or editor · Quick edit");
    expect(first.matches("p.muted")).toBe(true);
    expect(first.nextElementSibling.textContent).toBe("Why.");
  });

  it("Copy for a writer sits between Copy for a developer and Copy for AI", () => {
    const root = parse(findingsActionsHtml({ findings: ALL, issuesShown: false }));
    expect([...root.querySelectorAll("[data-copy-fn]")].map((b) => [b.id, b.dataset.copyFn, b.textContent])).toEqual([
      ["copy-dev", "issuesMarkdown", "Copy for a developer"], ["copy-writer", "writerMarkdown", "Copy for a writer"], ["copy-ai", "aiPrompt", "Copy for AI"]
    ]);
    // Always there, so the row doesn't jump when the AI checks add a finding.
    expect(parse(findingsActionsHtml({ findings: [], issuesShown: false })).querySelector("#copy-writer")).not.toBeNull();
  });
});
