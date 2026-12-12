// Step 21 of 1.1.0, X14 "Date consistency": the AI tab's "Dates on this page" block and the report's dates
// table (lib/views/dates.js), one model for both (lib/dates.js datesView). Under Trust signals, a fold with
// the dates by source, what differs (word and symbol), "modified before published" as information only,
// and the rule in words. Page text goes through pageText; the table has a caption and scope headers.
// The modules are loaded inside each test, so on a tree without them each test fails on its own.
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";

const view = () => import(/* @vite-ignore */ new URL("../lib/views/dates.js", import.meta.url).href);
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const NOW = new Date(2026, 11, 12, 12);
const { document } = new JSDOM("").window;
const parse = (markup) => { const el = document.createElement("div"); el.innerHTML = markup; return el; };
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const ld = (raw) => ({ type: raw["@type"], raw });
const shown = (datetime, over = {}) => ({ i: 0, datetime, text: "", role: "unknown", label: "", visible: true, ...over });
const ARTICLE = { type: "article" };
const page = (over = {}) => ({ url: "https://www.example.com/blog/x/", og: ARTICLE, schema: [], visibleDates: [], metaDates: { published: "", modified: "" }, ...over });
/** One problem: the date the page shows is 2 days or more from every other; its second date is a day from dateModified. */
const CONFLICT = page({
  schema: [ld({ "@type": "Article", datePublished: "2026-10-30", dateModified: "2026-11-20T10:00:00+01:00" })],
  visibleDates: [shown("2026-11-03T09:00:00+01:00", { text: "3 November 2026", role: "published" }), shown("2026-11-21", { i: 1, text: "21 Nov" })],
  metaDates: { published: "2026-10-31", modified: "" }
});
/** The table as rows of cell texts, headers included. */
const cells = (table) => [...table.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()));
/** A report part's helpers, as lib/export.js gives them: its own escaping and status tag. */
const reportHelpers = () => {
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  return { esc, tag: (text, kind) => `<span class="tag ${kind}">${{ good: '<span aria-hidden="true">✓</span> ', warn: '<span aria-hidden="true">!</span> ' }[kind] || ""}${esc(text)}</span>`, kvTable: () => "" };
};

describe("the AI tab's 'Dates on this page' (datesBlockHtml)", () => {
  it("is a fold under Trust signals with a status word and symbol, open when it holds a finding", async () => {
    const { datesBlockHtml } = await view();
    const block = parse(datesBlockHtml(CONFLICT, NOW)).querySelector("details.sub#dates-block");
    expect(block).not.toBeNull();
    expect(block.open).toBe(true);
    const summary = block.querySelector("summary");
    expect(word(summary)).toBe("Dates on this page 1 problem");
    const t = summary.querySelector(".tag.warn");
    expect(t.querySelector('[aria-hidden="true"]').textContent).toBe("!");
    expect(word(t)).toBe("1 problem");
  });

  it("draws the dates by source in a table with a caption and scope headers (the spec's test 27)", async () => {
    const { datesBlockHtml } = await view();
    const table = parse(datesBlockHtml(CONFLICT, NOW)).querySelector("table.data-table");
    expect(table.querySelector("caption").textContent).toBe("Published and modified dates, by where Needle found them");
    expect(table.querySelector("caption").className).toBe("visually-hidden");
    expect([...table.querySelectorAll("thead th")].map((th) => [th.getAttribute("scope"), th.textContent])).toEqual([["col", "Source"], ["col", "Published"], ["col", "Modified"]]);
    expect([...table.querySelectorAll("tbody th")].map((th) => th.getAttribute("scope"))).toEqual(["row", "row", "row"]);
    expect(cells(table)).toEqual([
      ["Source", "Published", "Modified"],
      ["Shown on the page", "3 November 2026 2026-11-03 21 Nov 2026-11-21 not labelled", "—"],
      ["Structured data", "2026-10-30", "2026-11-20"],
      ["Meta tags (article:)", "2026-10-31", "—"]
    ]);
    // The date as written on the page is page text; the day is set in mono beside it.
    expect(table.querySelector("tbody tr td bdi").textContent).toBe("3 November 2026");
    expect(table.querySelector("tbody tr td .mono").textContent).toBe("2026-11-03");
    // A structured-data value with no day as written is the page's text too.
    const written = parse(datesBlockHtml(page({ schema: [ld({ "@type": "Article", datePublished: "3 November 2026" })] }), NOW)).querySelector("table");
    expect(written.querySelectorAll("tbody tr")[1].querySelector("td bdi")?.textContent).toBe("3 November 2026");
  });

  it("lists each problem with 'differs' or 'in the future' as word and symbol, then the rule in words", async () => {
    const { datesBlockHtml } = await view();
    const future = page({ ...CONFLICT, schema: [ld({ "@type": "Article", datePublished: "2026-12-20" })] });
    const el = parse(datesBlockHtml(future, NOW));
    const items = [...el.querySelectorAll("#dates-block li")];
    expect(items.map((li) => [li.querySelector(".tag").className, word(li)])).toEqual([
      ["tag warn", "differs Shown on the page: 2026-11-03. Structured data: published 2026-12-20. Meta tags: published 2026-10-31."],
      ["tag warn", "differs Shown on the page: 2026-11-21. Structured data: published 2026-12-20. Meta tags: published 2026-10-31."],
      ["tag warn", "differs article:published_time says 2026-10-31; datePublished says 2026-12-20."],
      ["tag warn", "in the future datePublished is in the future: 2026-12-20."]
    ]);
    expect(word(el.querySelector("summary"))).toBe("Dates on this page 4 problems");
    expect(el.querySelector("#dates-block > p.muted:last-child").textContent)
      .toBe("Dates are compared by day, allowing one day for time zones. Needle reads the dates a page shows only from its time elements and itemprop dates, so a date written as plain text isn't compared.");
  });

  it("says the dates agree, and shows 'modified before published' as information only (C7)", async () => {
    const { datesBlockHtml } = await view();
    const scheduled = page({ schema: [ld({ "@type": "Article", datePublished: "2026-11-15", dateModified: "2026-11-01" })], metaDates: { published: "2026-11-15", modified: "" } });
    const el = parse(datesBlockHtml(scheduled, NOW));
    const block = el.querySelector("#dates-block");
    expect(word(block.querySelector("summary"))).toBe("Dates on this page agree");
    expect(block.querySelector("summary .tag.good")).not.toBeNull();
    // No finding: the fold starts closed.
    expect(block.open).toBe(false);
    expect(word(block.querySelector("p .tag.good"))).toBe("the dates agree");
    const note = block.querySelector("li");
    expect(note.querySelector(".tag").className).toBe("tag info");
    expect(word(note)).toBe("modified first dateModified (2026-11-01) is before datePublished (2026-11-15). A post scheduled in advance often does this: the CMS keeps the last save as its modified date. This is Needle's own check, not a Google rule.");
  });

  it("says 'none found' on an article without dates, and 'nothing to compare' with dates in one place", async () => {
    const { datesBlockHtml } = await view();
    const none = parse(datesBlockHtml(page(), NOW));
    expect(word(none.querySelector("summary"))).toBe("Dates on this page none found");
    expect(none.querySelector("summary .tag.neutral")).not.toBeNull();
    expect(cells(none.querySelector("table")).slice(1).map((r) => r.slice(1))).toEqual([["—", "—"], ["—", "—"], ["—", "—"]]);
    const one = parse(datesBlockHtml(page({ visibleDates: [shown("2026-11-03", { text: "3 Nov" })] }), NOW));
    expect(word(one.querySelector("summary"))).toBe("Dates on this page nothing to compare");
    expect(one.querySelector("p .tag.good")).toBeNull();
  });

  it("isn't drawn on a page that is no article and shows no date; on another page with dates, nothing is judged", async () => {
    const { datesBlockHtml } = await view();
    expect(datesBlockHtml(page({ og: { type: "website" } }), NOW)).toBe("");
    // An older saved result without the new fields.
    expect(datesBlockHtml({ url: "https://www.example.com/", og: {}, schema: [] }, NOW)).toBe("");
    const listing = parse(datesBlockHtml({ ...CONFLICT, og: { type: "website" }, schema: [ld({ "@type": "CollectionPage", datePublished: "2026-10-30" })] }, NOW));
    expect(word(listing.querySelector("summary"))).toBe("Dates on this page not compared");
    expect(listing.querySelector("summary .tag.info")).not.toBeNull();
    expect(listing.querySelectorAll("li")).toHaveLength(0);
    expect(listing.querySelector("#dates-block > p.muted:last-child").textContent).toBe("Needle compares the dates on article pages only.");
    // Nothing is judged, so nothing agrees either, even dates that are the same.
    expect(listing.querySelector(".tag.good")).toBeNull();
    const same = parse(datesBlockHtml(page({ og: { type: "website" }, schema: [ld({ "@type": "CollectionPage", datePublished: "2026-11-03" })], visibleDates: [shown("2026-11-03", { text: "3 Nov" })] }), NOW));
    expect(word(same.querySelector("summary"))).toBe("Dates on this page not compared");
    expect(same.querySelector(".tag.good")).toBeNull();
  });

  it("puts a shown 'Updated' date in the Modified column only", async () => {
    const { datesBlockHtml } = await view();
    const both = page({ schema: [ld({ "@type": "Article", datePublished: "2026-11-01", dateModified: "2026-11-20" })],
      visibleDates: [shown("2026-11-01", { text: "1 Nov", role: "published", label: "Published" }), shown("2026-11-20", { i: 1, text: "20 Nov", role: "modified", label: "Updated" })] });
    const table = parse(datesBlockHtml(both, NOW)).querySelector("table");
    expect(cells(table)[1]).toEqual(["Shown on the page", "1 Nov 2026-11-01", "20 Nov 2026-11-20"]);
  });

  it("says 'no conflict found', without 'the dates agree', when a shown date matches only a date of the other role", async () => {
    const { datesBlockHtml } = await view();
    const el = parse(datesBlockHtml(page({ schema: [ld({ "@type": "Article", datePublished: "2026-10-01", dateModified: "2026-11-20" })],
      visibleDates: [shown("2026-11-20", { text: "20 Nov", role: "published", label: "Published" })] }), NOW));
    expect(word(el.querySelector("summary"))).toBe("Dates on this page no conflict found");
    expect(el.querySelector("summary .tag.neutral")).not.toBeNull();
    expect(el.querySelector(".tag.good")).toBeNull();
    expect(el.querySelectorAll("li")).toHaveLength(0);
  });

  it("draws hostile dates as text (the spec's test 27)", async () => {
    const { datesBlockHtml } = await view();
    const hostile = page({
      schema: [ld({ "@type": "Article", datePublished: PAYLOAD, dateModified: `${PAYLOAD}2026-11-20` })],
      visibleDates: [shown(PAYLOAD, { text: PAYLOAD, role: "modified", label: PAYLOAD }), shown(`${PAYLOAD}x`, { i: 1, text: "", role: PAYLOAD })],
      metaDates: { published: PAYLOAD, modified: `${PAYLOAD}y` }
    });
    const el = parse(datesBlockHtml(hostile, NOW));
    expect(injected(el)).toEqual([]);
    expect(el.querySelector("table").textContent).toContain(PAYLOAD);
    expect(el.querySelector("table").textContent).toContain(`${PAYLOAD}y`);
  });
});

describe("the report's dates table (datesReportHtml)", () => {
  it("draws the same table and lines with the report's own helpers, after Trust signals", async () => {
    const { datesReportHtml, datesBlockHtml } = await view();
    const el = parse(datesReportHtml(CONFLICT, reportHelpers(), NOW));
    expect(el.querySelector("#dates h3").textContent).toBe("Dates on this page");
    expect(word(el.querySelector("#dates > p .tag.warn"))).toBe("1 problem");
    expect(cells(el.querySelector("table"))).toEqual(cells(parse(datesBlockHtml(CONFLICT, NOW)).querySelector("table")));
    expect([...el.querySelectorAll("li")].map(word)).toEqual(["differs Shown on the page: 2026-11-03. Structured data: published 2026-10-30, modified 2026-11-20. Meta tags: published 2026-10-31."]);
    // The heading names the table.
    expect(el.querySelector("table").getAttribute("aria-labelledby")).toBe("dates-heading");
    expect(el.querySelector("#dates-heading").textContent).toBe("Dates on this page");
    expect(datesReportHtml(page({ og: {} }), reportHelpers(), NOW)).toBe("");
  });

  it("draws hostile dates as text", async () => {
    const { datesReportHtml } = await view();
    const el = parse(datesReportHtml(page({ visibleDates: [shown(PAYLOAD, { text: PAYLOAD })], metaDates: { published: PAYLOAD, modified: "" } }), reportHelpers(), NOW));
    expect(injected(el)).toEqual([]);
    expect(el.textContent).toContain(PAYLOAD);
  });
});

describe("dates-conflict's crosshair in Fix this first", () => {
  it("carries a hostile shown datetime in its target as text, and sends it back unchanged", async () => {
    const { dateFindings } = await import(/* @vite-ignore */ new URL("../lib/dates.js", import.meta.url).href);
    const { findingHeadHtml } = await import(/* @vite-ignore */ new URL("../lib/views/findings.js", import.meta.url).href);
    const datetime = `2026-11-03${PAYLOAD}`;
    const [finding] = dateFindings(page({ schema: [ld({ "@type": "Article", datePublished: "2026-10-30" })], visibleDates: [shown(datetime, { i: 3, text: PAYLOAD, role: "published" })] }), NOW);
    expect(finding.targets).toEqual([{ kind: "date", index: 3, datetime }]);
    const el = parse(findingHeadHtml(finding));
    expect(injected(el)).toEqual([]);
    expect(JSON.parse(el.querySelector("button.locate").dataset.highlight)).toEqual({ kind: "date", index: 3, datetime });
  });
});
