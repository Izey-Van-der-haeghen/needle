// Step 20 of 1.1.0, N2 with X12 Accessibility basics in lib/ (notes/design-1.1.0/speed-a11y.md 2.1-2.4,
// tests 21-35, with its review: C5 "image of" is a note only, C8 no "refresh to check", C10 last within each
// severity and an image link counted once, C17 the score check proven by a mutation, C18 the image button's
// words and the card's problem count). lib/a11y.js turns content.js's `a11y` reply and the page's images into
// the six findings, the card's rows and its notes. lib/a11y.js is loaded inside each test, so on a tree
// without it each test fails on its own.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectFindings, FINDING_INFO } from "../lib/findings.js";
import { computeHealthScore } from "../lib/popup-compute.js";
import { buildIssuesMarkdown } from "../lib/handoff.js";
import { normaliseImageRules } from "../lib/image-rules.js";
import { analyze } from "./helpers/content-harness.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lib = () => import(/* @vite-ignore */ new URL("../lib/a11y.js", import.meta.url).href);
const A11Y_IDS = ["a11y-field-label", "a11y-link-name", "a11y-button-name", "a11y-tabindex", "a11y-aria-ref", "img-alt-quality"];
const NOW = new Date(2026, 11, 12, 12);
const URL_ = "https://www.example.com/guide/";

const item = (i, desc, over = {}) => ({ i, tag: desc.match(/^[a-z0-9-]+/)[0], desc, context: "main", ...over });
/** content.js's reply for a page with every problem, or with the counts and items given. */
const a11y = (over = {}) => ({
  v: 1,
  checked: { fields: 6, links: 30, buttons: 5, tabindex: 4, aria: 3 },
  counts: { fieldsNoLabel: 0, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0, ariaMissingRefs: 0, notChecked: 0 },
  items: { fieldsNoLabel: [], linksNoName: [], buttonsNoName: [], positiveTabindex: [], ariaMissingRefs: [] },
  imageLinks: [],
  capped: { fields: false, links: false, buttons: false, tabindex: false, aria: false },
  ...over
});
const PROBLEMS = a11y({
  counts: { fieldsNoLabel: 3, linksNoName: 2, buttonsNoName: 1, positiveTabindex: 2, ariaMissingRefs: 1, notChecked: 0 },
  items: {
    fieldsNoLabel: [item(0, "input[type=email][name=email]", { context: "footer" }), item(1, "input[type=search][name=q]"), item(2, "select[name=size]")],
    linksNoName: [item(3, "a.icon", { href: "https://www.example.com/contact/" }), item(4, "a", { href: "https://x.example/" })],
    buttonsNoName: [item(5, "button.modal__close", { context: "header" })],
    positiveTabindex: [item(6, "div.promo", { value: "3" }), item(7, "a#skip", { value: "1" })],
    ariaMissingRefs: [item(8, "input#mail", { attr: "aria-describedby", ids: ["hint", "err"] })]
  }
});
/** A content image (large enough to count). */
const image = (n, alt, over = {}) => ({ src: `https://www.example.com/img/${over.file || `photo-${n}.jpg`}`, domIndex: n, alt, altMissing: alt == null,
  displayedWidth: 800, displayedHeight: 600, naturalWidth: 800, naturalHeight: 600, context: "main", ...over });
/** A clean page: collectFindings gives nothing for it (tests/fixtures/finding-triggers.js has the same base). */
const page = (over = {}) => ({
  url: URL_, title: "A clear title for this guide, about forty chars",
  description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: URL_, robots: "", lang: "en", viewport: "width=device-width, initial-scale=1",
  headings: [{ level: 1, text: "Main topic" }, { level: 2, text: "A section" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "A clear title", image: "https://www.example.com/share.jpg" }, ...over
});
const tech = { status: 200, finalUrl: URL_, headers: {}, robotsTxt: { ok: true, status: 200, text: "User-agent: *\n", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const findingsFor = (onpage, t = tech) => collectFindings({ onpage: page(onpage), tech: t, imageRules: normaliseImageRules({}), now: NOW });
const NOT_SAID = [/\bwcag\b/i, /\bcompliant\b/i, /\bcompliance\b/i, /\baccessible\b/i, /\bpasses\b/i];

describe("a11yFindings: the five element checks (the spec's tests 21-23)", () => {
  it("gives each ID with its severity, area and title", async () => {
    const { a11yFindings } = await lib();
    const got = a11yFindings(page({ a11y: PROBLEMS }));
    expect(got.map((f) => [f.id, f.severity, f.area, f.title])).toEqual([
      ["a11y-field-label", "medium", "Accessibility", "3 form fields without a label"],
      ["a11y-link-name", "medium", "Accessibility", "2 links without text"],
      ["a11y-button-name", "medium", "Accessibility", "1 button without a name"],
      ["a11y-tabindex", "low", "Accessibility", "2 elements with a positive tabindex"],
      ["a11y-aria-ref", "low", "Accessibility", "1 ARIA reference to a missing ID"]
    ]);
  });

  it("targets name the element by index, tag and descriptor; examples are the descriptors, links with their address", async () => {
    const { a11yFindings } = await lib();
    const byId = Object.fromEntries(a11yFindings(page({ a11y: PROBLEMS })).map((f) => [f.id, f]));
    expect(byId["a11y-field-label"].targets).toEqual([
      { kind: "a11y", index: 0, tag: "input", desc: "input[type=email][name=email]" },
      { kind: "a11y", index: 1, tag: "input", desc: "input[type=search][name=q]" },
      { kind: "a11y", index: 2, tag: "select", desc: "select[name=size]" }
    ]);
    expect(byId["a11y-field-label"].examples).toEqual(["input[type=email][name=email]", "input[type=search][name=q]", "select[name=size]"]);
    expect(byId["a11y-link-name"].examples).toEqual(["a.icon (https://www.example.com/contact/)", "a (https://x.example/)"]);
    expect(byId["a11y-tabindex"].examples).toEqual(['div.promo (tabindex="3")', 'a#skip (tabindex="1")']);
    expect(byId["a11y-aria-ref"].examples).toEqual(["input#mail (aria-describedby: hint, err)"]);
    for (const f of Object.values(byId)) expect(f.examples).toHaveLength(f.targets.length);
  });

  it("an older saved result without `a11y` gives no accessibility finding at all, not even for an alt that is a file name", async () => {
    const { a11yFindings } = await lib();
    const onpage = page({ images: [image(1, "IMG_4512.jpg")] });
    expect(a11yFindings(onpage)).toEqual([]);
    expect(findingsFor(onpage).map((f) => f.id).filter((id) => A11Y_IDS.includes(id))).toEqual([]);
  });

  it("counts are exact past the 100 items: the title says the count, the targets are the items", async () => {
    const { a11yFindings } = await lib();
    const links = Array.from({ length: 100 }, (_, i) => item(i, "a", { href: `https://www.example.com/${i}` }));
    const [f] = a11yFindings(page({ a11y: a11y({ counts: { ...a11y().counts, linksNoName: 5000 }, items: { ...a11y().items, linksNoName: links } }) }));
    expect(f.title).toBe("5,000 links without text");
    expect(f.targets).toHaveLength(100);
  });
});

describe("buttons: an image button is called what it is (C18)", () => {
  it("says image button without alt text, button without a name, or both, each with its own why and fix", async () => {
    const { a11yFindings } = await lib();
    const btn = (items) => a11yFindings(page({ a11y: a11y({ counts: { ...a11y().counts, buttonsNoName: items.length }, items: { ...a11y().items, buttonsNoName: items } }) }))[0];
    const plain = btn([item(0, "button.close")]);
    const img = btn([item(0, "input[type=image][name=go]", { image: true }), item(1, "input[type=image]", { image: true })]);
    const mixed = btn([item(0, "button.close"), item(1, "input[type=image]", { image: true })]);
    expect([plain.title, img.title, mixed.title]).toEqual(["1 button without a name", "2 image buttons without alt text", "2 buttons without a name or alt text"]);
    expect(plain.why).toBe('A screen reader announces these only as "button", so people can\'t tell what they do.');
    expect(img.why).not.toMatch(/no name|Submit Query/);
    expect(img.fix).toMatch(/alt text/);
    expect(new Set([plain.why, img.why, mixed.why]).size).toBe(3);
    expect(new Set([plain.fix, img.fix, mixed.fix]).size).toBe(3);
  });
});

describe("an image link is counted once, under img-alt (C10)", () => {
  it("a nameless link whose only content is a content image without alt goes to img-alt alone; a logo link in the header stays a link finding", async () => {
    const { a11yFindings, a11ySummary } = await lib();
    const images = [image(1, null, { file: "IMG_4821.jpg" }), image(2, null, { file: "logo.png", context: "header", displayedWidth: 160, displayedHeight: 40 })];
    const onpage = page({ images, a11y: a11y({
      counts: { ...a11y().counts, linksNoName: 3 },
      items: { ...a11y().items, linksNoName: [item(0, "a.card", { href: "https://www.example.com/a/", imgs: [1] }), item(1, "a.logo", { href: "https://www.example.com/", imgs: [2], context: "header" }), item(2, "a.icon", { href: "https://www.example.com/b/" })] },
      imageLinks: [[1], [2]]
    }) });
    const ids = findingsFor(onpage).map((f) => f.id);
    expect(ids).toContain("img-alt");
    const link = findingsFor(onpage).find((f) => f.id === "a11y-link-name");
    expect(link.title).toBe("2 links without text");
    expect(link.examples).toEqual(["a.logo (https://www.example.com/)", "a.icon (https://www.example.com/b/)"]);
    expect(a11yFindings(onpage).find((f) => f.id === "a11y-link-name").targets.map((t) => t.index)).toEqual([1, 2]);
    const s = a11ySummary(onpage);
    expect(s.rows.find((r) => r.key === "linksNoName").count).toBe(2);
    expect(s.rows.find((r) => r.key === "imagesNoAlt").count).toBe(1);
    expect(s.notes).toContain("1 link holds only an image without an alt attribute: it is counted once, under Images without an alt attribute.");
  });

  it("past the 100 items the fold still counts every image link, from the full list", async () => {
    const { a11ySummary } = await lib();
    const images = Array.from({ length: 150 }, (_, n) => image(n, null));
    const items = Array.from({ length: 100 }, (_, n) => item(n, "a", { href: `https://www.example.com/${n}`, imgs: [n] }));
    const onpage = page({ images, a11y: a11y({ counts: { ...a11y().counts, linksNoName: 160 }, items: { ...a11y().items, linksNoName: items }, imageLinks: images.map((im) => [im.domIndex]) }) });
    expect(a11ySummary(onpage).rows.find((r) => r.key === "linksNoName").count).toBe(10);
  });
});

describe("where they sit in Fix this first (the spec's tests 24-25, with C10)", () => {
  it("a noindex page keeps every accessibility finding", () => {
    const list = findingsFor({ robots: "noindex", a11y: PROBLEMS, images: [image(1, "IMG_4512.jpg")] });
    for (const id of A11Y_IDS) expect(list.map((f) => f.id)).toContain(id);
    expect((list.leftOut || []).map((f) => f.id).filter((id) => A11Y_IDS.includes(id))).toEqual([]);
    for (const id of A11Y_IDS) expect(FINDING_INFO[id].searchOnly).toBeFalsy();
  });

  it("they come after every SEO and GEO finding of the same severity", () => {
    const onpage = {
      a11y: PROBLEMS, title: "", description: "", lang: "", og: { title: "x" }, canonical: "",
      headings: [{ level: 1, text: "A" }, { level: 3, text: "B" }],
      images: [image(1, null), image(2, "IMG_4512.jpg"), image(3, "photo-3.png")], links: { details: [{ index: 1, href: "", text: "x", broken: true }] }
    };
    const list = findingsFor(onpage);
    for (const sev of ["medium", "low"]) {
      const ids = list.filter((f) => f.severity === sev).map((f) => f.id);
      const firstA11y = ids.findIndex((id) => A11Y_IDS.includes(id));
      expect(firstA11y).toBeGreaterThan(0);
      expect(ids.slice(firstA11y).every((id) => A11Y_IDS.includes(id))).toBe(true);
    }
    expect(list.map((f) => f.id)).toEqual(expect.arrayContaining(["img-alt", "og-image", "heading-skips", "link-empty"]));
  });
});

describe("altQuality: file names and placeholder words only (the spec's tests 26-31, with C5)", () => {
  const img = (alt, file = "hero.jpg") => ({ alt, altMissing: false, src: `https://www.example.com/img/${file}` });

  it.each(["IMG_4512.jpg", "photo-2.png", "DSC_0042", "1200x630", "logo.SVG", "PXL_20231105_123456789"])("%s is a file name", async (alt) => {
    const { altQuality } = await lib();
    expect(altQuality(img(alt))).toBe("file name");
  });

  it("the file's own slug with a hyphen or underscore is a file name; one word that matches the file is a description", async () => {
    const { altQuality } = await lib();
    expect(altQuality(img("hero-banner-2", "hero-banner-2.jpg"))).toBe("file name");
    expect(altQuality(img("Team_Day", "team_day.webp"))).toBe("file name");
    expect(altQuality(img("Antwerpen", "antwerpen.jpg"))).toBe(null);
  });

  it.each(["image", "Photo", "foto.", "picture 1", "Picture-2", "Featured Image", "spacer", "ALT TEXT", "afbeelding", "uitgelichte afbeelding",
    "plaatje", "beeld 3", "Bild", "Grafik", "image à la une", "illustration", "untitled", "thumbnail"])("%s is a placeholder", async (alt) => {
    const { altQuality } = await lib();
    expect(altQuality(img(alt))).toBe("placeholder");
  });

  it.each(["Two cyclists by the Scheldt in Antwerp", "Imagine Dragons on stage", "Photo of the team at the 2026 meetup", "Picture of Dorian Gray",
    "自転車の修理", "COVID-19", "iPhone", ""])("%j is not flagged", async (alt) => {
    const { altQuality } = await lib();
    expect(altQuality(img(alt))).toBe(null);
  });

  it("a missing alt is img-alt's, not this one's", async () => {
    const { altQuality } = await lib();
    expect(altQuality({ alt: "", altMissing: true, src: "https://www.example.com/img/IMG_1.jpg" })).toBe(null);
  });

  it("img-alt-quality: content images only, with image targets and the reason in each example", async () => {
    const { a11yFindings } = await lib();
    const images = [image(1, "IMG_4512.jpg"), image(2, "picture 1"), image(3, "A mechanic at work"),
      image(4, "DSC_0042", { context: "footer" }), image(5, "spacer", { displayedWidth: 1, displayedHeight: 1 })];
    const f = a11yFindings(page({ images, a11y: a11y() })).find((x) => x.id === "img-alt-quality");
    expect(f).toMatchObject({ severity: "low", area: "Images", title: "2 alt texts don't describe the image" });
    expect(f.targets).toEqual([{ kind: "image", index: 1, src: "https://www.example.com/img/photo-1.jpg" }, { kind: "image", index: 2, src: "https://www.example.com/img/photo-2.jpg" }]);
    expect(f.examples).toEqual(['https://www.example.com/img/photo-1.jpg: "IMG_4512.jpg" (a file name)', 'https://www.example.com/img/photo-2.jpg: "picture 1" (a placeholder word)']);
    const one = a11yFindings(page({ images: [image(1, "image")], a11y: a11y() })).find((x) => x.id === "img-alt-quality");
    expect(one.title).toBe("1 alt text doesn't describe the image");
    expect(f.why).not.toMatch(/image of/i);
  });

  it("an alt that starts with \"image of\" is a note on the card, never a finding", async () => {
    const { a11yFindings, a11ySummary, imageOfAlts } = await lib();
    const images = [image(1, "Photo of the team at the 2026 meetup"), image(2, "Afbeelding van een fiets"), image(3, "Image d'un vélo"), image(4, "Bild von einem Rad")];
    const onpage = page({ images, a11y: a11y() });
    expect(imageOfAlts(images)).toHaveLength(4);
    expect(a11yFindings(onpage)).toEqual([]);
    expect(a11ySummary(onpage).notes).toContain('4 alt texts start with "image of" or "photo of": screen readers already say it\'s an image.');
    expect(a11ySummary(page({ images: [images[0]], a11y: a11y() })).notes).toContain('1 alt text starts with "image of" or "photo of": screen readers already say it\'s an image.');
  });
});

describe("repeated alts: a note only (the spec's test 32)", () => {
  it("3 different files with one alt make a note; 2, or one file three times, don't", async () => {
    const { repeatedAlts, a11yFindings, a11ySummary } = await lib();
    const same = (n, file) => image(n, "Product photo", { file });
    expect(repeatedAlts([same(1, "a.jpg"), same(2, "b.jpg"), same(3, "c.jpg"), same(4, "d.jpg")])).toEqual([{ alt: "Product photo", count: 4 }]);
    expect(repeatedAlts([same(1, "a.jpg"), same(2, "b.jpg")])).toEqual([]);
    expect(repeatedAlts([same(1, "a.jpg"), same(2, "a.jpg"), same(3, "a.jpg")])).toEqual([]);
    const onpage = page({ images: [same(1, "a.jpg"), same(2, "b.jpg"), same(3, "c.jpg"), same(4, "d.jpg")], a11y: a11y() });
    expect(a11yFindings(onpage)).toEqual([]);
    expect(a11ySummary(onpage).notes).toContain('The same alt text on 4 different images: "Product photo". Check that each describes its own image.');
  });
});

describe("a11ySummary: the card's and the report's rows (the spec's test 33, with C18's problem count)", () => {
  it("has the eight rows in order, with their labels", async () => {
    const { a11ySummary, A11Y_ROWS } = await lib();
    const s = a11ySummary(page({ a11y: PROBLEMS }));
    expect(s.rows.map((r) => [r.key, r.label])).toEqual([
      ["fieldsNoLabel", "Form fields without a label"],
      ["linksNoName", "Links without text"],
      ["buttonsNoName", "Buttons without a name"],
      ["imagesNoAlt", "Images without an alt attribute"],
      ["altQuality", "Alt texts that don't describe the image"],
      ["positiveTabindex", "Positive tabindex"],
      ["ariaMissingRefs", "ARIA references to missing IDs"],
      ["lang", "Page language"]
    ]);
    expect(A11Y_ROWS.map((r) => r.key)).toEqual(s.rows.map((r) => r.key));
  });

  it("the problem count is the sum of the rows: each element, image and missing ID, plus 1 for no page language; notes never count", async () => {
    const { a11ySummary } = await lib();
    const images = [image(1, null), image(2, "IMG_4512.jpg"), image(3, "Photo of a bike"), ...[4, 5, 6].map((n) => image(n, "Same", { file: `s${n}.jpg` }))];
    const s = a11ySummary(page({ images, lang: "", a11y: { ...PROBLEMS, counts: { ...PROBLEMS.counts, notChecked: 4 } } }));
    // 3 fields + 2 links + 1 button + 1 image without alt + 1 alt file name + 2 tabindex + 1 reference + no language.
    expect(s.problems).toBe(12);
    expect(s.rows.reduce((n, r) => n + r.count, 0)).toBe(12);
    expect(s.notes.length).toBe(3);
    const clean = a11ySummary(page({ images: [image(1, "A mechanic at work")], a11y: a11y() }));
    expect(clean.problems).toBe(0);
    expect(clean.rows.find((r) => r.key === "lang")).toMatchObject({ count: 0, lang: "en" });
  });

  it("is null for an older saved result without `a11y`", async () => {
    const { a11ySummary } = await lib();
    expect(a11ySummary(page())).toBe(null);
  });

  it("notes say what wasn't checked and when a very large page was capped", async () => {
    const { a11ySummary } = await lib();
    const s = a11ySummary(page({ a11y: a11y({ counts: { ...a11y().counts, notChecked: 5 }, capped: { ...a11y().capped, links: true, fields: true } }) }));
    expect(s.notes).toEqual([
      "5 elements weren't checked: they contain custom elements, whose names Needle can't work out.",
      "Very large page: Needle checked the first 2,000 form fields.",
      "Very large page: Needle checked the first 5,000 links."
    ]);
    expect(a11ySummary(page({ a11y: a11y({ counts: { ...a11y().counts, notChecked: 1 } }) })).notes)
      .toEqual(["1 element wasn't checked: it contains custom elements, whose name Needle can't work out."]);
  });

  it("never says WCAG, compliant or accessible, in the rows, the notes or the findings", async () => {
    const { a11ySummary, a11yFindings, A11Y_ROWS } = await lib();
    const images = [image(1, "IMG_1.jpg"), image(2, "Photo of x"), ...[3, 4, 5].map((n) => image(n, "Same", { file: `s${n}.jpg` }))];
    const onpage = page({ images, a11y: { ...PROBLEMS, counts: { ...PROBLEMS.counts, notChecked: 2 }, capped: { ...PROBLEMS.capped, links: true } } });
    const s = a11ySummary(onpage);
    const text = [JSON.stringify(A11Y_ROWS), ...s.notes, ...a11yFindings(onpage).flatMap((f) => [f.title, f.why, f.fix]), ...A11Y_IDS.map((id) => FINDING_INFO[id].name)].join("\n");
    for (const re of NOT_SAID) expect(text).not.toMatch(re);
  });
});

describe("the score, the developer copy and the demo site (the spec's tests 34-35, C14 and C17)", () => {
  // The same page with and without every accessibility problem. A scorer that read them would differ.
  const scoreIgnoresA11y = (score) => score(page({ a11y: PROBLEMS }), tech) === score(page(), tech);
  const mutated = (op, t) => computeHealthScore(op, t).score - (op.a11y?.counts.linksNoName || 0);

  it.each([
    ["computeHealthScore", (op, t) => computeHealthScore(op, t).score, true],
    ["a scorer that reads a11y (the mutation this check must catch)", mutated, false]
  ])("%s: the score is the same with and without accessibility data → %s", (_name, score, same) => {
    expect(scoreIgnoresA11y(score)).toBe(same);
  });

  it("the developer copy lists the findings with every descriptor escaped", async () => {
    const evil = "button.[x](https://evil.example/)`code`<b>";
    const onpage = page({ a11y: a11y({ counts: { ...a11y().counts, buttonsNoName: 1 }, items: { ...a11y().items, buttonsNoName: [item(0, evil)] } }) });
    const list = findingsFor(onpage);
    expect(list.map((f) => f.id)).toContain("a11y-button-name");
    const md = buildIssuesMarkdown(page(onpage), tech, { findings: list, now: NOW });
    expect(md).toContain("1 button without a name");
    expect(md).not.toContain("[x](https://evil.example/)");
    expect(md).not.toContain("`code`");
    expect(md).not.toContain("<b>");
  });

  it("the demo site gives zero accessibility counts and no new finding (C14); its card holds only the existing image without alt, so it is drawn open", async () => {
    const { a11yFindings, a11ySummary } = await lib();
    const html = readFileSync(path.join(ROOT, "dev/preview/demo-site/repairs.html"), "utf8");
    const fresh = await analyze(html, { url: "https://www.riverside-bikes.example/repairs/", viewport: { width: 375, height: 700 } });
    expect(Object.values(fresh.a11y.counts).every((n) => n === 0)).toBe(true);
    const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
    expect(FX.onpage.a11y.counts).toEqual(fresh.a11y.counts);
    expect(a11yFindings(FX.onpage)).toEqual([]);
    const s = a11ySummary(FX.onpage);
    expect(s.problems).toBe(1);
    expect(s.rows.filter((r) => r.count).map((r) => r.key)).toEqual(["imagesNoAlt"]);
  });
});

// ---------------------------------------------------------------------------------------------------
// Review round of step 20: alt-text guards, the caps on page text, the fold rule, the buttons' words,
// the notes, the registry entries and the six docs pages.
// ---------------------------------------------------------------------------------------------------

describe("altQuality: what isn't a file name or a placeholder", () => {
  const img = (alt, file = "hero.jpg") => ({ alt, altMissing: false, src: `https://www.example.com/img/${file}` });

  it.each([
    ["Mercedes-Benz", "mercedes-benz.jpg"],
    ["COVID-19", "covid-19.jpg"],
    ["Jean-Luc", "jean-luc.png"],
    ["Banner 1200x630 for the spring sale", "hero.jpg"],
    ["Download the brochure as brochure.pdf or see map.png", "hero.jpg"],
    ["?", "hero.jpg"]
  ])("%j for %s is a description", async (alt, file) => {
    const { altQuality } = await lib();
    expect(altQuality(img(alt, file))).toBe(null);
  });

  it("the file's slug as written, an alt that is the whole file name, and an underscore slug in any case still are", async () => {
    const { altQuality } = await lib();
    expect(altQuality(img("mercedes-benz", "mercedes-benz.jpg"))).toBe("file name");
    expect(altQuality(img("Screenshot 2026-11-05 at 10.32.11.png", "Screenshot%202026-11-05%20at%2010.32.11.png"))).toBe("file name");
    expect(altQuality(img("TEAM_DAY", "team_day.webp"))).toBe("file name");
  });

  it.each(["img", "pic", "photograph", "graphic", "placeholder", "alt"])("%s is a placeholder", async (alt) => {
    const { altQuality } = await lib();
    expect(altQuality(img(alt))).toBe("placeholder");
  });

  it("only the first 400 characters of an alt are judged", async () => {
    const { altQuality } = await lib();
    expect(altQuality(img(`DSC_${"4".repeat(396)} and then a long description`))).toBe("file name");
  });

  it("an alt that is there but marked missing (an odd saved result) is still img-alt's", async () => {
    const { altQuality, altQualityIssues } = await lib();
    const odd = image(1, "IMG_1.jpg", { altMissing: true });
    expect(altQuality(odd)).toBe(null);
    expect(altQualityIssues([odd])).toEqual([]);
  });
});

describe("page text is cut wherever it is shown", () => {
  const LONG_ALT = "deadbeef".repeat(20000);
  const LONG_PATH = `https://www.example.com/${"p".repeat(50000)}.jpg`;

  it("an alt and a file name of any length: the item's file name stays within 120, its alt within 200, the example's alt within 100", async () => {
    const { a11ySummary, a11yFindings } = await lib();
    const onpage = page({ images: [image(1, LONG_ALT, { src: LONG_PATH })], a11y: a11y() });
    const [it] = a11ySummary(onpage).rows.find((r) => r.key === "altQuality").items;
    expect(Array.from(it.text).length).toBeLessThanOrEqual(120);
    expect(Array.from(it.detail).length).toBeLessThanOrEqual(200);
    const [example] = a11yFindings(onpage).find((f) => f.id === "img-alt-quality").examples;
    expect(example.length).toBeLessThanOrEqual(300 + 100 + 20);
    expect(example).toContain(`"${"deadbeef".repeat(12)}dea…"`);
  });

  it("a repeated alt of any length is cut to 100 in its note", async () => {
    const { a11ySummary } = await lib();
    const alt = `A ${"very ".repeat(30000)}long alt`;
    const notes = a11ySummary(page({ images: [1, 2, 3].map((n) => image(n, alt)), a11y: a11y() })).notes;
    expect(notes).toHaveLength(1);
    expect(notes[0].length).toBeLessThan(220);
  });

  it("a nameless link's example shows its address readable, as every other link finding does", async () => {
    const { a11yFindings } = await lib();
    const href = "https://xn--bcher-kva.example/caf%C3%A9/?q=%C3%A9";
    const onpage = page({ a11y: a11y({ counts: { ...a11y().counts, linksNoName: 1 }, items: { ...a11y().items, linksNoName: [item(0, "a.icon", { href })] } }) });
    expect(a11yFindings(onpage)[0].examples).toEqual(["a.icon (https://bücher.example/café/?q=é)"]);
  });
});

describe("the image-link fold, the buttons' words and the notes, pinned", () => {
  it("an image link folds into img-alt only when every image in it is a content image without alt", async () => {
    const { a11ySummary } = await lib();
    const icon = image(2, null, { file: "arrow.png", displayedWidth: 16, displayedHeight: 16 });
    const onpage = page({ images: [image(1, null), icon], a11y: a11y({
      counts: { ...a11y().counts, linksNoName: 1 },
      items: { ...a11y().items, linksNoName: [item(0, "a.card", { href: "https://www.example.com/a/", imgs: [1, 2] })] },
      imageLinks: [[1, 2]]
    }) });
    const s = a11ySummary(onpage);
    expect(s.rows.find((r) => r.key === "linksNoName").count).toBe(1);
    expect(s.notes.join(" ")).not.toContain("counted once");
  });

  it("150 nameless buttons of which the 100 listed are image buttons: the title doesn't call them all image buttons", async () => {
    const { a11yFindings } = await lib();
    const items = Array.from({ length: 100 }, (_, i) => item(i, "input[type=image]", { image: true }));
    const [f] = a11yFindings(page({ a11y: a11y({ counts: { ...a11y().counts, buttonsNoName: 150 }, items: { ...a11y().items, buttonsNoName: items } }) }));
    expect(f.title).toBe("150 buttons without a name or alt text");
  });

  it("repeated alts are grouped whatever their case, and the card shows at most 3 of them", async () => {
    const { repeatedAlts, a11ySummary } = await lib();
    const cased = ["Product photo", "product photo", "PRODUCT PHOTO"].map((alt, n) => image(n, alt, { file: `p${n}.jpg` }));
    expect(repeatedAlts(cased)).toEqual([{ alt: "Product photo", count: 3 }]);
    const four = ["A", "B", "C", "D"].flatMap((alt, k) => [0, 1, 2].map((n) => image(k * 3 + n, `Alt ${alt}`, { file: `${alt}${n}.jpg` })));
    expect(a11ySummary(page({ images: four, a11y: a11y() })).notes).toHaveLength(3);
  });

  it("the six IDs keep their registry entries: name, source, owner and size", () => {
    expect(Object.fromEntries(A11Y_IDS.map((id) => [id, FINDING_INFO[id]]))).toEqual({
      "a11y-field-label": { name: "Form fields without a label", src: "page", owner: "developer", size: "count" },
      "a11y-link-name": { name: "Links without text", src: "page", owner: "developer", size: "count" },
      "a11y-button-name": { name: "Buttons without a name", src: "page", owner: "developer", size: "count" },
      "a11y-tabindex": { name: "Elements with a positive tabindex", src: "page", owner: "developer", size: "some" },
      "a11y-aria-ref": { name: "ARIA references to a missing ID", src: "page", owner: "developer", size: "count" },
      "img-alt-quality": { name: "Alt texts that don't describe the image", src: "page", owner: "writer", size: "count" }
    });
  });

  it("the six docs pages are written in full, so none can go back to a stub", async () => {
    const docs = await import("../tools/docs.mjs");
    const gaps = Object.fromEntries(A11Y_IDS.map((id) => [id, docs.pageGaps(readFileSync(path.join(ROOT, "docs/findings", `${id}.md`), "utf8"), new Date(2027, 1, 1, 12))]));
    expect(gaps).toEqual(Object.fromEntries(A11Y_IDS.map((id) => [id, []])));
  });
});
