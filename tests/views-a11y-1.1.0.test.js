// @vitest-environment jsdom
// Step 20 of 1.1.0, N2 with X12: the On-page tab's "Accessibility basics" card and the report's section
// (notes/design-1.1.0/speed-a11y.md 2.1 and 2.4, tests 36, 37, 39, 41 and 42; PLAN 2.3: the card opens by
// itself only when it holds a finding). Each row says its result as word and symbol; each item has a
// crosshair named by what it is and its descriptor; page text stays text. lib/views/a11y.js is loaded
// inside each test, so on a tree without it each test fails on its own.
import { describe, it, expect } from "vitest";
import { buildHtmlReport } from "../lib/export.js";

// A computed path: on a tree without the module, only the tests that load it fail.
const VIEW = "../lib/views/a11y.js";
const view = () => import(/* @vite-ignore */ VIEW);
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const NOW = new Date(2026, 11, 12, 12);
const URL_ = "https://www.example.com/guide/";
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const NOT_SAID = [/\bwcag\b/i, /\bcompliant\b/i, /\bcompliance\b/i, /\baccessible\b/i, /\bpasses\b/i];

const item = (i, desc, over = {}) => ({ i, tag: desc.match(/^[a-z0-9-]+/)[0], desc, context: "main", ...over });
const a11y = (over = {}) => ({
  v: 1,
  checked: { fields: 12, links: 40, buttons: 6, tabindex: 2, aria: 1 },
  counts: { fieldsNoLabel: 0, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0, ariaMissingRefs: 0, notChecked: 0 },
  items: { fieldsNoLabel: [], linksNoName: [], buttonsNoName: [], positiveTabindex: [], ariaMissingRefs: [] },
  imageLinks: [],
  capped: { fields: false, links: false, buttons: false, tabindex: false, aria: false },
  ...over
});
const image = (n, alt, over = {}) => ({ src: `https://www.example.com/img/photo-${n}.jpg`, domIndex: n, alt: alt ?? "", altMissing: alt == null,
  displayedWidth: 800, displayedHeight: 600, naturalWidth: 800, naturalHeight: 600, context: "main", ...over });
const PROBLEMS = a11y({
  counts: { fieldsNoLabel: 3, linksNoName: 1, buttonsNoName: 1, positiveTabindex: 0, ariaMissingRefs: 1, notChecked: 0 },
  items: {
    fieldsNoLabel: [item(0, "input[type=email][name=email]", { context: "footer" }), item(1, "input[type=search][name=q]", { context: "header" }), item(2, "select[name=size]", { context: "other" })],
    linksNoName: [item(3, "a.icon", { href: "https://www.example.com/contact/" })],
    buttonsNoName: [item(4, "input[type=image][name=go]", { image: true })],
    positiveTabindex: [],
    ariaMissingRefs: [item(5, "input#mail", { attr: "aria-describedby", ids: ["hint"] })]
  }
});
const page = (over = {}) => ({ url: URL_, title: "A title", lang: "en", images: [image(1, "A mechanic at work")], a11y: PROBLEMS, ...over });
const card = async (onpage) => parse((await view()).a11yCardHtml(onpage)).querySelector("#a11y-card");
const rowOf = (root, label) => [...root.querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label);

describe("the card (the spec's tests 36, 37 and 39)", () => {
  it("is a collapsible card titled Accessibility basics, with the number of problems as word and symbol, open because it holds findings", async () => {
    const c = await card(page());
    expect(c.tagName).toBe("DETAILS");
    expect(c.classList.contains("collapsible")).toBe(true);
    expect(c.open).toBe(true);
    const summary = c.querySelector("summary");
    expect(summary.querySelector("h2.card-title").textContent).toBe("Accessibility basics");
    const t = summary.querySelector(".tag");
    expect(t.classList.contains("warn")).toBe(true);
    expect(t.querySelector('[aria-hidden="true"]')).not.toBeNull();
    // 3 fields + 1 link + 1 button + 1 reference.
    expect(words(t)).toBe("6 problems");
  });

  it("says no common problems found when clean, and stays folded", async () => {
    const c = await card(page({ a11y: a11y() }));
    expect(c.open).toBe(false);
    const t = c.querySelector("summary .tag");
    expect(words(t)).toBe("no common problems found");
    expect(t.classList.contains("good")).toBe(true);
    expect(words(rowOf(c, "Form fields without a label").querySelector(".v"))).toBe("none 12 checked");
  });

  it("draws the eight rows, each with its word: a count of what was checked, none, or the language", async () => {
    const c = await card(page({ images: [image(1, null), image(2, "IMG_4512.jpg"), image(3, "A mechanic")], lang: "" }));
    const v = (label) => words(rowOf(c, label).querySelector(".v"));
    expect([...c.querySelectorAll(".row .k")].map((k) => k.textContent)).toEqual(["Form fields without a label", "Links without text", "Buttons without a name",
      "Images without an alt attribute", "Alt texts that don't describe the image", "Positive tabindex", "ARIA references to missing IDs", "Page language"]);
    expect(v("Form fields without a label")).toBe("3 of 12");
    expect(v("Positive tabindex")).toBe("none 2 checked");
    expect(v("Images without an alt attribute")).toBe("1 of 3 See Content images");
    expect(v("Alt texts that don't describe the image")).toBe("1 of 2");
    expect(v("Page language")).toBe("not set");
    expect(rowOf(c, "Page language").querySelector(".tag.warn")).not.toBeNull();
    expect(words(rowOf(await card(page()), "Page language").querySelector(".v"))).toBe("en");
    // 3 + 1 + 1 + 1 image without alt + 1 file name + 1 reference + no language.
    expect(words(c.querySelector("summary .tag"))).toBe("9 problems");
  });

  it("lists each problem under its row: descriptor, where it sits and a crosshair named by what it is", async () => {
    const c = await card(page());
    const fold = [...c.querySelectorAll("details.sub")].find((d) => d.querySelector("summary").textContent === "Show the 3 form fields");
    const items = [...fold.querySelectorAll("li.item")];
    expect(items.map((li) => words(li.querySelector(".item-body")))).toEqual(["input[type=email][name=email] in the footer", "input[type=search][name=q] in the header", "select[name=size]"]);
    const btn = items[0].querySelector("button.locate");
    expect(btn.getAttribute("aria-label")).toBe("Show this form field on the page: input[type=email][name=email]");
    expect(btn.getAttribute("type")).toBe("button");
    expect(JSON.parse(btn.dataset.highlight)).toEqual({ kind: "a11y", index: 0, tag: "input", desc: "input[type=email][name=email]" });
    expect(items[0].querySelector(".item-body").id).toBe(btn.getAttribute("aria-describedby"));
    const linkFold = [...c.querySelectorAll("details.sub")].find((d) => d.querySelector("summary").textContent === "Show the link");
    expect(words(linkFold.querySelector(".item-body"))).toBe("a.icon in the main content · https://www.example.com/contact/");
    const btnFold = [...c.querySelectorAll("details.sub")].find((d) => d.querySelector("summary").textContent === "Show the button");
    expect(words(btnFold.querySelector(".item-body"))).toContain("image button without alt text");
    expect(btnFold.querySelector("button.locate").getAttribute("aria-label")).toBe("Show this button on the page: input[type=image][name=go]");
    const refFold = [...c.querySelectorAll("details.sub")].find((d) => d.querySelector("summary").textContent === "Show the reference");
    expect(words(refFold.querySelector(".item-body"))).toContain("aria-describedby: hint");
  });

  it("an alt text that doesn't describe the image is listed with its file, its alt and the reason, and an image crosshair", async () => {
    const c = await card(page({ images: [image(7, "IMG_4512.jpg")] }));
    const fold = [...c.querySelectorAll("details.sub")].find((d) => d.querySelector("summary").textContent === "Show the alt text");
    expect(words(fold.querySelector(".item-body"))).toBe('photo-7.jpg alt: IMG_4512.jpg · a file name');
    const btn = fold.querySelector("button.locate");
    expect(JSON.parse(btn.dataset.highlight)).toEqual({ kind: "image", index: 7, src: "https://www.example.com/img/photo-7.jpg" });
    expect(btn.getAttribute("aria-label")).toBe("Show this image on the page: photo-7.jpg");
  });

  it("stops each list at 20 with how many more, and puts a skip button before a list of 10 or more", async () => {
    const many = Array.from({ length: 34 }, (_, i) => item(i, `input[name=f${i}]`));
    const c = await card(page({ a11y: a11y({ counts: { ...a11y().counts, fieldsNoLabel: 34 }, items: { ...a11y().items, fieldsNoLabel: many } }) }));
    const fold = c.querySelector("details.sub");
    expect(fold.querySelectorAll("li.item")).toHaveLength(20);
    expect(fold.textContent).toContain("…and 14 more.");
    expect(fold.querySelector("button.skip-list").textContent).toBe("Skip past the 20 form fields");
    // More than items: 5,000 counted, 100 listed, 20 drawn.
    const big = Array.from({ length: 100 }, (_, i) => item(i, `a.l${i}`, { href: `https://www.example.com/${i}` }));
    const c2 = await card(page({ a11y: a11y({ counts: { ...a11y().counts, linksNoName: 5000 }, items: { ...a11y().items, linksNoName: big }, capped: { ...a11y().capped, links: true } }) }));
    expect(c2.querySelector("details.sub").textContent).toContain("…and 4,980 more.");
  });

  it("shows the notes as information, never as a problem", async () => {
    const same = [1, 2, 3].map((n) => image(n, "Product photo"));
    const c = await card(page({ images: [...same, image(4, "Photo of the shop")], a11y: a11y({ counts: { ...a11y().counts, notChecked: 2 }, capped: { ...a11y().capped, links: true } }) }));
    const text = words(c.querySelector(".card-body"));
    expect(text).toContain('The same alt text on 3 different images: "Product photo". Check that each describes its own image.');
    expect(text).toContain('1 alt text starts with "image of" or "photo of": screen readers already say it\'s an image.');
    expect(text).toContain("2 elements weren't checked: they contain custom elements, whose names Needle can't work out.");
    expect(text).toContain("Very large page: Needle checked the first 5,000 links.");
    expect(words(c.querySelector("summary .tag"))).toBe("no common problems found");
  });

  it("ends with links to WAVE, axe DevTools and Accessibility Insights: their own home pages, in a new tab, with no page address", async () => {
    const c = await card(page());
    const links = [...c.querySelectorAll("a[href]")];
    expect(links.map((a) => [words(a), a.getAttribute("href")])).toEqual([
      ["WAVE", "https://wave.webaim.org/"],
      ["axe DevTools", "https://www.deque.com/axe/devtools/"],
      ["Accessibility Insights", "https://accessibilityinsights.io/"]
    ]);
    for (const a of links) {
      expect(a.target).toBe("_blank");
      expect(a.rel).toBe("noopener noreferrer");
      expect(a.getAttribute("href")).not.toContain("example.com");
      expect(a.querySelector("svg")).not.toBeNull();
    }
    // Each link's icon follows its name, before the comma.
    expect(words(links[0].parentElement).replace(/ ([,.])/g, "$1")).toBe("For a full check: WAVE, axe DevTools or Accessibility Insights.");
  });

  it("isn't drawn for a result without `a11y` (C8: no refresh state)", async () => {
    const { a11yCardHtml } = await view();
    expect(a11yCardHtml(page({ a11y: undefined }))).toBe("");
    expect(a11yCardHtml(null)).toBe("");
  });

  it("never says WCAG, compliant or accessible", async () => {
    const c = await card(page({ images: [image(1, "IMG_1.jpg"), image(2, "Photo of x")], lang: "" }));
    for (const re of NOT_SAID) expect(words(c)).not.toMatch(re);
  });
});

describe("a hostile page (the spec's test 41)", () => {
  const evil = (i, over) => item(i, `button.${PAYLOAD}`, over);
  const onpage = page({
    lang: PAYLOAD,
    images: [image(1, `${PAYLOAD}IMG_4512.jpg`), ...[2, 3, 4].map((n) => image(n, `${PAYLOAD} same`)), image(5, `Photo of ${PAYLOAD}`)],
    a11y: a11y({
      counts: { fieldsNoLabel: 1, linksNoName: 1, buttonsNoName: 1, positiveTabindex: 1, ariaMissingRefs: 1, notChecked: 0 },
      items: {
        fieldsNoLabel: [evil(0, { tag: "input", desc: `input[name=${PAYLOAD}]`, context: PAYLOAD })],
        linksNoName: [evil(1, { tag: "a", desc: `a#${PAYLOAD}`, href: `javascript:${PAYLOAD}` })],
        buttonsNoName: [evil(2)],
        positiveTabindex: [evil(3, { value: PAYLOAD })],
        ariaMissingRefs: [evil(4, { attr: PAYLOAD, ids: [PAYLOAD] })]
      }
    })
  });

  it("descriptors, addresses, ids, alts and the language stay text in the card", async () => {
    const c = await card(onpage);
    expect(injected(c)).toEqual([]);
    expect(c.textContent).toContain(PAYLOAD);
    for (const btn of c.querySelectorAll("[data-highlight]")) expect(() => JSON.parse(btn.dataset.highlight)).not.toThrow();
  });

  it("and in the report's section", () => {
    const doc = parse(buildHtmlReport({ url: URL_, onpage, technical: null, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: NOW }));
    const sec = doc.querySelector("section#a11y");
    expect(injected(doc)).toEqual([]);
    expect(sec.textContent).toContain(PAYLOAD);
  });
});

describe("the report's section (the spec's test 42)", () => {
  const report = (onpage) => parse(buildHtmlReport({ url: URL_, onpage, technical: null, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: NOW }));

  it("is called Accessibility basics, after Social previews, with a contents link, and has the card's rows and lists", () => {
    const doc = report(page({ images: [image(1, "IMG_4512.jpg")] }));
    const sec = doc.querySelector("section#a11y");
    expect(sec.querySelector("h2").textContent).toBe("Accessibility basics");
    expect(doc.querySelector('a[href="#a11y"]').textContent).toBe("Accessibility basics");
    const ids = [...doc.querySelectorAll("section[id]")].map((s) => s.id);
    expect(ids.indexOf("a11y")).toBe(ids.indexOf("social") + 1);
    expect([...sec.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Form fields without a label", "Links without text", "Buttons without a name",
      "Images without an alt attribute", "Alt texts that don't describe the image", "Positive tabindex", "ARIA references to missing IDs", "Page language"]);
    const text = words(sec);
    expect(text).toContain("3 of 12");
    expect(text).toContain("input[type=email][name=email] in the footer");
    expect(text).toContain("a.icon in the main content · https://www.example.com/contact/");
    expect(text).toContain("alt: IMG_4512.jpg · a file name");
    expect(text).toContain("For a full check: WAVE, axe DevTools or Accessibility Insights.");
    // Tool names as text only: the report links nothing of its own here.
    expect(sec.querySelectorAll("a")).toHaveLength(0);
    for (const re of NOT_SAID) expect(text).not.toMatch(re);
  });

  it("lists the first 20 of each, and says how many more", () => {
    const many = Array.from({ length: 34 }, (_, i) => item(i, `input[name=f${i}]`));
    const sec = report(page({ a11y: a11y({ counts: { ...a11y().counts, fieldsNoLabel: 34 }, items: { ...a11y().items, fieldsNoLabel: many } }) })).querySelector("section#a11y");
    expect(sec.querySelectorAll("li")).toHaveLength(20);
    expect(sec.textContent).toContain("…and 14 more.");
  });

  it("isn't there, nor its contents link, for a result without `a11y`", () => {
    const doc = report(page({ a11y: undefined }));
    expect(doc.querySelector("#a11y")).toBeNull();
    expect(doc.querySelector('a[href="#a11y"]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------
// Review round of step 20: rows with nothing to check, page text cut and isolated, the report's parts.
// ---------------------------------------------------------------------------------------------------

describe("review round", () => {
  it("a row with nothing on the page to check says so once: none on the page", async () => {
    const c = await card(page({ a11y: a11y({ checked: { fields: 0, links: 40, buttons: 0, tabindex: 0, aria: 0 } }) }));
    expect(words(rowOf(c, "Form fields without a label").querySelector(".v"))).toBe("none on the page");
    expect(rowOf(c, "Form fields without a label").querySelector(".v .tag.good")).not.toBeNull();
    expect(words(rowOf(c, "Links without text").querySelector(".v"))).toBe("none 40 checked");
  });

  it("a long language, alt and file name are cut in the card and the report", async () => {
    const onpage = page({ lang: `en-${"x".repeat(5000)}`, images: [image(1, "deadbeef".repeat(20000), { src: `https://www.example.com/${"p".repeat(50000)}.jpg` })] });
    const c = await card(onpage);
    expect(Array.from(words(rowOf(c, "Page language").querySelector(".v"))).length).toBeLessThanOrEqual(40);
    const fold = [...c.querySelectorAll("details.sub")].find((d) => d.querySelector("summary").textContent === "Show the alt text");
    expect(Array.from(words(fold.querySelector(".item-url"))).length).toBeLessThanOrEqual(120);
    expect(Array.from(words(fold.querySelector(".item-meta"))).length).toBeLessThanOrEqual(200 + 20);
    const doc = parse(buildHtmlReport({ url: URL_, onpage, technical: null, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: NOW }));
    expect(doc.querySelector("section#a11y").innerHTML.length).toBeLessThan(20000);
  });

  it("an address, a tabindex value and missing ids are isolated as page text", async () => {
    const c = await card(page({ a11y: a11y({
      counts: { ...a11y().counts, linksNoName: 1, positiveTabindex: 1, ariaMissingRefs: 1 },
      items: { ...a11y().items, linksNoName: [item(0, "a.icon", { href: "https://www.example.com/x/" })], positiveTabindex: [item(1, "div", { value: "5" })],
        ariaMissingRefs: [item(2, "nav", { attr: "aria-labelledby", ids: ["q", "r"] })] }
    }) }));
    const bdis = [...c.querySelectorAll(".item-meta bdi")].map((b) => b.textContent);
    expect(bdis).toEqual(["https://www.example.com/x/", "5", "q", "r"]);
    const metas = [...c.querySelectorAll(".item-meta")].map(words);
    expect(metas).toEqual(["in the main content · https://www.example.com/x/", 'in the main content · tabindex="5"', "in the main content · aria-labelledby: q, r"]);
  });

  it("the report's section has the problem count, the intro and the notes", () => {
    const same = [1, 2, 3].map((n) => image(n, "Product photo"));
    const onpage = page({ images: same, a11y: { ...PROBLEMS, counts: { ...PROBLEMS.counts, notChecked: 2 }, capped: { ...PROBLEMS.capped, links: true } } });
    const sec = parse(buildHtmlReport({ url: URL_, onpage, technical: null, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", now: NOW })).querySelector("section#a11y");
    const text = words(sec);
    expect(words(sec.querySelector(".tag"))).toBe("6 problems");
    expect(text).toContain("Finds common problems a script can spot. A script can't find every barrier: also use the page with only a keyboard, and try a full checker.");
    expect(text).toContain('The same alt text on 3 different images: "Product photo". Check that each describes its own image.');
    expect(text).toContain("2 elements weren't checked: they contain custom elements, whose names Needle can't work out.");
    expect(text).toContain("Very large page: Needle checked the first 5,000 links.");
  });
});
