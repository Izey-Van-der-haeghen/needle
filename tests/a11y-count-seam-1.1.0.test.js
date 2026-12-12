// @vitest-environment jsdom
// Step 26b of 1.1.0, seam review 1's F3 (notes/design-1.1.0/seam-review-1/report.md, probe p3-a11y-size.mjs).
// content.js lists at most 100 elements per accessibility check (A11Y_ITEMS), and lib/a11y.js leaves out
// the listed links that are image links (counted under img-alt). So "30 links without text" can come with
// no element listed at all. The size of a counted finding (X2, step 18) came from its listed places, else
// its examples, else 1: such a finding read "Quick edit" and sat in Quick wins. Now every accessibility
// finding carries its real count, and the size rule prefers a finding's own count. A finding without one
// keeps the size it had: the regression below pins every counted trigger's size as it was on 5088d8f.
import { describe, it, expect } from "vitest";
import { collectFindings, fixInfo, FINDING_INFO } from "../lib/findings.js";
import { a11yFindings } from "../lib/a11y.js";
import { filterFindings, fixInfoText } from "../lib/fix-info.js";
import { findingHeadHtml, findingsActionsHtml, findingWhyHtml } from "../lib/views/findings.js";
import { a11yCardHtml } from "../lib/views/a11y.js";
import { buildHtmlReport } from "../lib/export.js";
import { buildIssuesMarkdown } from "../lib/handoff.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const URL_ = "https://www.example.com/shop/";
const NOW = new Date(2026, 11, 12, 12);
/** A clean page (no finding of its own), with these fields changed. */
const page = (over = {}) => ({
  url: URL_, title: "Shop: all our bikes in one place, with prices", description: "x".repeat(140), lang: "en",
  viewport: "width=device-width, initial-scale=1", canonical: URL_, robots: "", headings: [{ level: 1, text: "Shop" }],
  images: [], links: { details: [] }, og: { title: "Shop", image: "https://www.example.com/og.png" }, schema: [], hreflang: [], mainContentWordCount: 500, ...over
});
const EMPTY = { fieldsNoLabel: [], linksNoName: [], buttonsNoName: [], positiveTabindex: [], ariaMissingRefs: [] };
/** content.js's a11y reply with these counts and items. */
const a11y = ({ counts = {}, items = {}, imageLinks = [] } = {}) => ({ v: 1, checked: { fields: 300, links: 400, buttons: 300, tabindex: 300, aria: 300 },
  counts: { fieldsNoLabel: 0, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0, ariaMissingRefs: 0, notChecked: 0, ...counts },
  items: { ...EMPTY, ...items }, imageLinks, capped: {} });
const el = (i, desc, over = {}) => ({ i, tag: desc.match(/^[a-z]+/)[0], desc, context: "main", ...over });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/**
 * The probe's page: 120 content images without alt, each the only content of a link (all 120 are image
 * links, so img-alt counts them), and 30 icon links without a name past them. content.js lists the first
 * 100 nameless links, all image links: lib/a11y.js leaves every one out.
 */
const PROBE = page({
  images: many(120, (i) => ({ src: `https://www.example.com/p${i}.jpg`, domIndex: i, alt: "", altMissing: true,
    naturalWidth: 600, naturalHeight: 400, displayedWidth: 300, displayedHeight: 200, context: "main" })),
  a11y: a11y({ counts: { linksNoName: 150 }, items: { linksNoName: many(100, (i) => el(i, `a.product-${i}`, { href: `https://www.example.com/p/${i}`, imgs: [i] })) },
    imageLinks: many(120, (i) => [i]) })
});
const findingsFor = (onpage) => collectFindings({ onpage, now: NOW });

describe("an accessibility finding carries its real count, so its size follows it (F3)", () => {
  it("the probe: 30 links without text, none listed, is Some work and not a quick win", () => {
    const f = findingsFor(PROBE).find((x) => x.id === "a11y-link-name");
    expect(f.title).toBe("30 links without text");
    expect(f.count).toBe(30);
    expect(f.targets).toEqual([]);
    expect(f.examples).toEqual([]);
    expect([f.owner, f.size]).toEqual(["developer", "some"]);
    expect(fixInfoText(f)).toBe("Usually fixed by a developer · Some work");
    expect(filterFindings([f], "quick")).toEqual([]);
    // The developer copy says the same.
    expect(buildIssuesMarkdown(PROBE, null, { findings: [f], now: NOW })).toContain("(Accessibility · usually fixed by a developer · some work)");
  });

  it("with nothing to point to it offers no Show on page: no crosshair, no Show N, no Show all on page", () => {
    const f = findingsFor(PROBE).find((x) => x.id === "a11y-link-name");
    const head = document.createElement("div");
    head.innerHTML = findingHeadHtml(f);
    expect(head.querySelectorAll("button")).toHaveLength(0);
    expect(head.textContent).toContain("30 links without text");
    const actions = document.createElement("div");
    actions.innerHTML = findingsActionsHtml({ findings: [f], issuesShown: false });
    expect(actions.querySelector("#toggle-issues")).toBeNull();
  });

  it("each of the six findings carries the count its title says, also past content.js's 100 listed elements", () => {
    const listed = (key, n, f) => ({ [key]: many(n, f) });
    const onpage = page({
      images: many(5, (i) => ({ src: `https://www.example.com/img/IMG_${4800 + i}.jpg`, domIndex: 500 + i, alt: `IMG_${4800 + i}.jpg`, altMissing: false,
        naturalWidth: 800, naturalHeight: 600, displayedWidth: 800, displayedHeight: 600, context: "main" })),
      a11y: a11y({
        counts: { fieldsNoLabel: 140, linksNoName: 2, buttonsNoName: 230, positiveTabindex: 120, ariaMissingRefs: 101 },
        items: { ...listed("fieldsNoLabel", 100, (i) => el(i, `input[name=f${i}]`)), ...listed("linksNoName", 2, (i) => el(200 + i, "a.icon", { href: `https://www.example.com/${i}` })),
          ...listed("buttonsNoName", 100, (i) => el(300 + i, `button.b${i}`)), ...listed("positiveTabindex", 100, (i) => el(400 + i, `div.t${i}`, { value: "2" })),
          ...listed("ariaMissingRefs", 100, (i) => el(600 + i, `input#m${i}`, { attr: "aria-describedby", ids: [`h${i}`] })) }
      })
    });
    const got = Object.fromEntries(a11yFindings(onpage).map((f) => [f.id, [f.count, f.title, f.targets.length]]));
    expect(got).toEqual({
      "a11y-field-label": [140, "140 form fields without a label", 100],
      "a11y-link-name": [2, "2 links without text", 2],
      "a11y-button-name": [230, "230 buttons without a name", 100],
      "a11y-tabindex": [120, "120 elements with a positive tabindex", 100],
      "a11y-aria-ref": [101, "101 ARIA references to a missing ID", 100],
      "img-alt-quality": [5, "5 alt texts don't describe the image", 5]
    });
    // The size follows the count: 140 form fields are not a quick edit, 2 links are.
    const sizes = Object.fromEntries(findingsFor(onpage).filter((f) => f.id in got).map((f) => [f.id, f.size]));
    expect(sizes).toEqual({ "a11y-field-label": "some", "a11y-link-name": "quick", "a11y-button-name": "some", "a11y-tabindex": "some", "a11y-aria-ref": "some", "img-alt-quality": "some" });
  });

  it("a few image links past the listed ones: the count is what is left, and up to 3 stays a quick edit", () => {
    const onpage = page({ ...PROBE, a11y: { ...PROBE.a11y, counts: { ...PROBE.a11y.counts, linksNoName: 123 } } });
    const f = findingsFor(onpage).find((x) => x.id === "a11y-link-name");
    expect([f.title, f.count, f.size]).toEqual(["3 links without text", 3, "quick"]);
  });
});

/** The size rule before step 26b: a counted finding's places on the page, else its examples, else 1. */
const sizeBefore = (f) => ((f.targets?.length || f.examples?.length || 1) <= 3 ? "quick" : "some");
const COUNT_IDS = Object.keys(FINDING_INFO).filter((id) => FINDING_INFO[id].size === "count");
/**
 * Every counted finding of every trigger in tests/fixtures/finding-triggers.js, with its size on 5088d8f; for
 * schema-placeholder, which step 24 added after it, its size on c084750, the main this step was merged onto; for
 * img-alt#1 and #2 (one image, then two images, that are all a link holds, step 27c), the size on 9f69866, which
 * had the same 2 images.
 */
const SIZES_ON_5088D8F = {
  "heading-skips#0": "quick", "heading-skips#1": "quick", "img-broken#0": "quick", "img-broken#1": "quick", "img-alt#0": "quick", "img-alt#1": "quick", "img-alt#2": "quick",
  "img-heavy#0": "quick", "img-blurry#0": "quick", "img-rule#0": "quick", "img-rule#1": "quick", "link-broken#0": "quick",
  "link-redirect#0": "quick", "link-redirect#1": "quick", "a11y-field-label#0": "quick", "a11y-link-name#0": "quick",
  "a11y-button-name#0": "quick", "a11y-button-name#1": "quick", "a11y-button-name#2": "quick", "a11y-aria-ref#0": "quick", "img-alt-quality#0": "quick",
  "schema-placeholder#0": "quick", "schema-placeholder#1": "some"
};

describe("the size rule prefers a finding's own count, and leaves every finding without one as it was (F3)", () => {
  it("every counted ID: a count of 30 with nothing listed is Some work, a count of 2 with 5 listed a Quick edit", () => {
    expect(COUNT_IDS.length).toBeGreaterThanOrEqual(13);
    const five = many(5, (i) => ({ kind: "link", index: i, href: `https://www.example.com/${i}` }));
    for (const id of COUNT_IDS) {
      expect(fixInfo({ id, count: 30, targets: [], examples: [] }).size, `${id}, 30`).toBe("some");
      expect(fixInfo({ id, count: 30 }).size, `${id}, 30 without lists`).toBe("some");
      expect(fixInfo({ id, count: 2, targets: five, examples: five.map((t) => t.href) }).size, `${id}, 2 of 5`).toBe("quick");
      expect(fixInfo({ id, count: 3 }).size, `${id}, 3`).toBe("quick");
      expect(fixInfo({ id, count: 4, targets: five.slice(0, 1) }).size, `${id}, 4`).toBe("some");
      // 1, the smallest count, is used too (the rule's lower edge).
      expect(fixInfo({ id, count: 1, targets: five, examples: five.map((t) => t.href) }).size, `${id}, 1 of 5`).toBe("quick");
      expect(fixInfo({ id, count: 1, examples: five.map((t) => t.href) }).size, `${id}, 1 of 5 examples`).toBe("quick");
    }
  });

  it("a count that isn't a whole number above 0 is ignored: the lists decide, as before", () => {
    const five = many(5, (i) => `example ${i}`);
    for (const id of COUNT_IDS) {
      for (const count of [0, -4, 2.5, NaN, Infinity, "2", null, true, 1e300]) {
        expect(fixInfo({ id, count, examples: five }).size, `${id}, ${String(count)} with 5 examples`).toBe("some");
        expect(fixInfo({ id, count }).size, `${id}, ${String(count)} alone`).toBe("quick");
      }
    }
  });

  it("a count never changes a size that isn't counted", () => {
    for (const id of Object.keys(FINDING_INFO).filter((x) => FINDING_INFO[x].size !== "count")) {
      expect(fixInfo({ id, count: 500 }).size, id).toBe(FINDING_INFO[id].size);
      expect(fixInfo({ id, count: 1 }).size, id).toBe(FINDING_INFO[id].size);
    }
  });

  it("every counted finding of every trigger has the size it had on 5088d8f", () => {
    const got = {};
    for (const [id, list] of Object.entries(TRIGGERS)) {
      list.forEach((t, k) => {
        const all = collectFindings(t.input);
        for (const f of [...all, ...(all.leftOut || [])].filter((x) => COUNT_IDS.includes(x.id))) {
          expect(f.id, `${id}#${k} gives a counted finding of its own ID`).toBe(id);
          got[`${id}#${k}`] = f.size;
        }
      });
    }
    expect(got).toEqual(SIZES_ON_5088D8F);
    // Every counted ID has a trigger here.
    expect([...new Set(Object.keys(got).map((k) => k.split("#")[0]))].sort()).toEqual([...COUNT_IDS].sort());
  });

  it("a finding without a count keeps the old rule for any lists: every trigger's finding, its lists grown and cut", () => {
    const targets = (n) => many(n, (i) => ({ kind: "link", index: i, href: `https://www.example.com/${i}` }));
    const examples = (n) => many(n, (i) => `example ${i}`);
    let checked = 0;
    for (const [id, list] of Object.entries(TRIGGERS)) {
      for (const t of list) {
        const all = collectFindings(t.input);
        for (const f of [...all, ...(all.leftOut || [])]) {
          // The accessibility findings carry their count, and so do the findings whose title or why counts more than
          // their lists hold, or that have no list (tests/finding-count-1.1.0.test.js); this is about the rest.
          if (Object.hasOwn(f, "count")) { expect(f.id).toMatch(/^(a11y-|img-alt-quality$|dates-conflict$|canonical-multiple$|hreflang-body$|ai-blocked$|js-content$)/); continue; }
          for (const [nt, ne] of [[0, 0], [1, 0], [3, 9], [4, 0], [0, 3], [0, 4], [2, 40], [40, 2]]) {
            const g = { ...f, targets: nt ? targets(nt) : f.targets && [], examples: ne ? examples(ne) : f.examples && [] };
            const want = FINDING_INFO[f.id].size === "count" ? sizeBefore(g) : FINDING_INFO[f.id].size;
            expect(fixInfo(g).size, `${id}: ${f.id} with ${nt} places and ${ne} examples`).toBe(want);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(400);
  });
});

// ----- Step 26b's review: "…and N more" and the card's empty list -----

/** 150 icon links without text: content.js lists the first 100, none an image link. */
const ICONS = page({ a11y: a11y({ counts: { linksNoName: 150 }, items: { linksNoName: many(100, (i) => el(i, `a.icon-${i}`, { href: `https://www.example.com/i/${i}` })) } }) });
/**
 * 150 nameless links, 120 of them image links: the first 100 listed are 90 image links and 10 icon links,
 * so the finding counts 30 and lists 10.
 */
const MIXED = page({
  images: PROBE.images,
  a11y: a11y({ counts: { linksNoName: 150 },
    items: { linksNoName: many(100, (i) => (i % 10 === 9 ? el(i, `a.icon-${i}`, { href: `https://www.example.com/i/${i}` }) : el(i, `a.product-${i}`, { href: `https://www.example.com/p/${i}`, imgs: [i] }))) },
    imageLinks: many(120, (i) => [i]) })
});
const linkFinding = (onpage) => findingsFor(onpage).find((x) => x.id === "a11y-link-name");
const MORE = /…and ([\d,]+) more/g;
/** The "…and N more" numbers of a text, in order. */
const mores = (s) => [...s.matchAll(MORE)].map((m) => m[1]);
const reportOf = (onpage, list) => buildHtmlReport({ url: URL_, onpage, technical: null, geo: null, theme: "light", findings: Object.assign(list, { leftOut: [] }), now: NOW });
/** The report's Fix this first section. */
const fixFirstOf = (html) => html.match(/<section id="fix-first">[\s\S]*?<\/section>/)[0];
/** The three places that cut a finding's examples: Fix this first's fold (8), the developer copy (10) and the report (3). */
const moreIn = (onpage, f) => ({
  why: mores(findingWhyHtml(f, true)),
  developer: mores(buildIssuesMarkdown(onpage, null, { findings: [f], now: NOW })),
  report: mores(fixFirstOf(reportOf(onpage, [f])))
});

describe("\"…and N more\" counts from a finding's real count, not only its listed examples", () => {
  it("150 icon links, 100 listed: 142 more after 8, 140 after 10, 147 after 3", () => {
    const f = linkFinding(ICONS);
    expect([f.title, f.count, f.examples.length]).toEqual(["150 links without text", 150, 100]);
    expect(moreIn(ICONS, f)).toEqual({ why: ["142"], developer: ["140"], report: ["147"] });
  });

  it("30 counted, 10 listed (the image links left out): 22 more after 8, 20 after 10, 27 after 3", () => {
    const f = linkFinding(MIXED);
    expect([f.title, f.count, f.examples.length]).toEqual(["30 links without text", 30, 10]);
    expect(moreIn(MIXED, f)).toEqual({ why: ["22"], developer: ["20"], report: ["27"] });
  });

  it("nothing listed: no \"…and N more\" after an empty list, anywhere", () => {
    const f = linkFinding(PROBE);
    expect([f.count, f.examples.length]).toEqual([30, 0]);
    expect(moreIn(PROBE, f)).toEqual({ why: [], developer: [], report: [] });
  });

  it("a count below the listed examples never hides one: the examples decide", () => {
    const f = { id: "a11y-link-name", severity: "medium", area: "Accessibility", title: "2 links without text", why: "w", fix: "x", count: 2, examples: many(12, (i) => `a.x${i}`) };
    expect(moreIn(page(), f)).toEqual({ why: ["4"], developer: ["2"], report: ["9"] });
  });

  it("every trigger's finding without a count: the numbers are its examples' as before, at any length", () => {
    const list = [];
    for (const t of Object.values(TRIGGERS).flat()) {
      const all = collectFindings(t.input);
      list.push(...[...all, ...(all.leftOut || [])].filter((f) => !Object.hasOwn(f, "count")));
    }
    expect(list.length).toBeGreaterThan(80);
    const left = (n, shown) => (n > shown ? [String(n - shown)] : []);
    for (const n of [0, 1, 3, 4, 8, 9, 10, 11, 40, 1234]) {
      const grown = list.map((f) => ({ ...f, examples: many(n, (i) => `example ${i}`) }));
      for (const f of grown) expect(mores(findingWhyHtml(f, true)), `${f.id}, ${n} examples`).toEqual(left(n, 8).map((x) => Number(x).toLocaleString("en")));
      expect(mores(buildIssuesMarkdown(page(), null, { findings: grown, now: NOW })), `developer copy, ${n} examples`).toEqual(grown.flatMap(() => left(n, 10)));
      expect(mores(fixFirstOf(reportOf(page(), grown))), `report, ${n} examples`).toEqual(grown.flatMap(() => left(n, 3).map((x) => Number(x).toLocaleString("en"))));
    }
  });
});

describe("the Accessibility basics card says why no link is listed, instead of an empty list", () => {
  const NONE_LISTED = "None listed: Needle lists the first 100 links without text, and those all hold only images without an alt attribute.";
  const cardOf = (onpage) => { const d = document.createElement("div"); d.innerHTML = a11yCardHtml(onpage); return d; };
  /** The card's "Links without text" row and what follows it up to the next row. */
  const linksPart = (d) => {
    const rowEl = [...d.querySelectorAll(".row")].find((r) => r.querySelector(".k")?.textContent === "Links without text");
    const out = [];
    for (let n = rowEl.nextElementSibling; n && !n.classList.contains("row"); n = n.nextElementSibling) out.push(n);
    return { row: rowEl, after: out };
  };

  it("the probe: the row still says 30, then one plain sentence; no fold, no empty list, no \"…and 30 more\"", () => {
    const d = cardOf(PROBE);
    const { row: r, after } = linksPart(d);
    expect(r.querySelector(".v").textContent).toBe("!30 of 400");
    expect(after.map((n) => [n.tagName, n.className, n.textContent])).toEqual([["P", "muted", NONE_LISTED]]);
    expect(d.textContent).not.toContain("Show the 30 links");
    expect(d.textContent).not.toMatch(/…and [\d,]+ more/);
    expect(d.querySelector("#a11y-linksNoName-list")).toBeNull();
    // The note on the image links stays.
    expect(d.textContent).toContain("120 links hold only images without an alt attribute: they are counted once, under Images without an alt attribute.");
  });

  it("the report's section says the same, with no empty list", () => {
    const sec = reportOf(PROBE, []).match(/<section id="a11y">[\s\S]*?<\/section>/)[0];
    expect(sec).toContain(`<h3>Links without text</h3><p class="muted">${NONE_LISTED}</p>`);
    expect(sec).not.toContain("<ul></ul>");
    expect(sec).not.toMatch(/…and [\d,]+ more/);
  });

  it("some links listed: the fold as before, 10 links and \"…and 20 more.\", and no sentence", () => {
    const d = cardOf(MIXED);
    const { after } = linksPart(d);
    expect(after).toHaveLength(1);
    expect(after[0].querySelector("summary").textContent).toBe("Show the 30 links");
    expect(after[0].querySelectorAll("#a11y-linksNoName-list > li")).toHaveLength(10);
    expect(after[0].querySelector("p.muted").textContent).toBe("…and 20 more.");
    expect(d.textContent).not.toContain("None listed");
    const sec = reportOf(MIXED, []).match(/<section id="a11y">[\s\S]*?<\/section>/)[0];
    expect(mores(sec)).toEqual(["20"]);
    expect(sec).not.toContain("None listed");
  });

  it("every nameless link an image link: the row says none, and there is no sentence", () => {
    const onpage = page({ ...PROBE, a11y: { ...PROBE.a11y, counts: { ...PROBE.a11y.counts, linksNoName: 120 } } });
    const d = cardOf(onpage);
    const { row: r, after } = linksPart(d);
    expect(r.querySelector(".v").textContent).toBe("✓none 400 checked");
    expect(after).toEqual([]);
    expect(d.textContent).not.toContain("None listed");
  });

  it("the sentence counts what content.js listed, and appears only for links", () => {
    const fewer = page({ ...PROBE, a11y: { ...PROBE.a11y, items: { ...PROBE.a11y.items, linksNoName: PROBE.a11y.items.linksNoName.slice(0, 40) } } });
    expect(linksPart(cardOf(fewer)).after.map((n) => n.textContent)).toEqual(["None listed: Needle lists the first 40 links without text, and those all hold only images without an alt attribute."]);
    // A row with a count and nothing listed for another reason (an odd reply) draws no fold and no sentence.
    const odd = page({ a11y: a11y({ counts: { fieldsNoLabel: 5 } }) });
    const d = cardOf(odd);
    expect(d.textContent).toContain("5 of 300");
    expect(d.textContent).not.toContain("Show the 5 form fields");
    expect(d.textContent).not.toContain("None listed");
    expect(d.querySelector("#a11y-fieldsNoLabel-list")).toBeNull();
  });
});
