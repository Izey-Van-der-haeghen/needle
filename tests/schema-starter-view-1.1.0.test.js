// @vitest-environment jsdom
// Step 24 of 1.1.0, X16: lib/views/schema-starter.js draws the Structured data card's "Worth adding" with a
// closed starter per suggestion that has one (docs-schema.md 4.1): a summary with a status tag (word and
// symbol), the status line, the block as it will be copied in a focusable region, what was filled from the
// page, what to fill in and what can be added, and Copy. Once per card: the note on what a starter is and
// isn't, and one Rich Results Test link without the page's address (review S3). "Not ready" keeps Copy in
// the Tab order with aria-disabled and the reason in the status line (review minor 8). Page text is text.
// tests/views-schema-starter-proof-1.1.0.test.js shows the hostile check fails when escaping breaks.
import { describe, it, expect } from "vitest";
import { worthAddingHtml, starterHtml } from "../lib/views/schema-starter.js";
import { buildStarters } from "../lib/schema-starter.js";
import { suggestMissingSchemas } from "../lib/schema-validator.js";
import { readRules, declared } from "./helpers/css-rules.js";

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const PAGE = "https://www.fietsen.example/nl/fietsen/herstellen/";
const page = (over = {}) => ({
  url: PAGE, title: "Fietsen herstellen | Fietsen Peeters", canonical: PAGE, og: {}, schema: [], links: { details: [] }, images: [],
  headings: [{ level: 1, text: "Fietsen herstellen in Gent", hidden: false }],
  schemaSignals: { hasBreadcrumb: true, hasArticleTag: true, hasAuthorByline: true, hasVideoEmbed: true },
  authorByline: "Door Jan Peeters", bylineHidden: false, visibleDates: [],
  breadcrumbTrail: [{ text: "Home", href: "https://www.fietsen.example/" }, { text: "Herstellen", href: "" }], ...over
});
const draw = (html) => { const box = document.createElement("div"); box.innerHTML = html; return box; };
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const section = (onpage = page()) => draw(worthAddingHtml(suggestMissingSchemas(onpage), onpage));

describe("Worth adding, with a starter per suggestion", () => {
  it("nothing to suggest draws nothing", () => {
    expect(worthAddingHtml([], page())).toBe("");
    expect(worthAddingHtml(undefined, page())).toBe("");
  });

  it("each suggestion keeps its type, priority and reason; the four types get a closed starter, the others none", () => {
    const box = section();
    expect(box.querySelector("#schema-starters h3").textContent).toBe("Worth adding");
    const items = [...box.querySelectorAll("#schema-starters > ul > li")];
    expect(items.map((li) => li.querySelector("strong").textContent)).toEqual(["BreadcrumbList", "Article", "VideoObject"]);
    expect(items[0].querySelector(".muted").textContent).toBe("high priority");
    expect(items[0].querySelector(".hint").textContent).toMatch(/^Breadcrumb navigation visible/);
    expect(items.map((li) => li.querySelectorAll("details.starter").length)).toEqual([1, 1, 0]);
    expect([...box.querySelectorAll("details.starter")].every((d) => !d.open && d.classList.contains("sub"))).toBe(true);
  });

  it("the summary names the type for a screen reader and shows the status as word and symbol", () => {
    const [crumbs, article] = section().querySelectorAll("details.starter");
    expect(words(crumbs.querySelector("summary"))).toBe("Starter JSON-LD for BreadcrumbList ready");
    expect(crumbs.querySelector("summary .visually-hidden").textContent).toBe(" for BreadcrumbList");
    expect(crumbs.querySelector("summary .tag.good .tag-sym").textContent).toBe("✓");
    expect(words(article.querySelector("summary"))).toBe("Starter JSON-LD for Article 1 to fill in");
    expect(article.querySelector("summary .tag.warn .tag-sym").textContent).toBe("!");
  });

  it("the body: status line, the block in a focusable region, and the three lists", () => {
    const article = section().querySelectorAll("details.starter")[1];
    const status = article.querySelector(".starter-status");
    expect(status.textContent).toBe("Fill in the value marked REPLACE, then paste it. Needle's validator finds no other problems.");
    expect(article.querySelector(".hint").textContent).toBe("Use BlogPosting or NewsArticle if that fits better.");
    const pre = article.querySelector("pre.code");
    expect(pre.getAttribute("tabindex")).toBe("0");
    expect(pre.getAttribute("role")).toBe("region");
    expect(pre.getAttribute("aria-label")).toBe("Starter JSON-LD: Article");
    expect(pre.textContent.startsWith('<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Article"')).toBe(true);
    expect(pre.textContent.endsWith("\n</script>")).toBe(true);
    const lists = [...article.querySelectorAll("h4")].map((h) => [h.textContent, [...h.nextElementSibling.querySelectorAll("li")].map(words)]);
    expect(lists.map(([h]) => h)).toEqual(["Filled from this page", "To fill in", "You can add"]);
    expect(lists[0][1]).toEqual(['headline: "Fietsen herstellen in Gent", the H1', 'author.name: "Jan Peeters", the byline']);
    expect(lists[1][1]).toEqual([expect.stringMatching(/^datePublished: /)]);
    expect(lists[2][1].length).toBeGreaterThan(0);
  });

  it("each starter's status line has its own id, which its Copy names when it isn't ready", () => {
    const onpage = page({ url: "https://www.fietsen.example/", schemaSignals: { isHomepage: true, hasBreadcrumb: true, hasArticleTag: true, hasAuthorByline: true } });
    const box = section(onpage);
    const ids = [...box.querySelectorAll(".starter-status")].map((p) => p.id);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => box.querySelectorAll(`#${id}`).length === 1)).toBe(true);
  });

  it("Copy names its type and says which starter and toast it uses", () => {
    const [crumbs, article] = [...section().querySelectorAll("details.starter")].map((d) => d.querySelector("button.copy-btn"));
    expect(crumbs.textContent).toBe("Copy starter (BreadcrumbList)");
    expect(crumbs.querySelector(".visually-hidden").textContent).toBe(" (BreadcrumbList)");
    expect(crumbs.dataset).toMatchObject({ copyFn: "schemaStarter", suggestion: "BreadcrumbList", starter: "0" });
    expect(article.dataset).toMatchObject({ copyFn: "schemaStarterFill", suggestion: "Article", starter: "0" });
    expect(crumbs.hasAttribute("aria-disabled")).toBe(false);
    expect(crumbs.getAttribute("type")).toBe("button");
  });

  it("not ready: Copy stays in the Tab order with aria-disabled, and the status line gives the reason", () => {
    const [good] = buildStarters({ type: "WebSite", priority: "high", reason: "x" }, page({ url: "https://www.fietsen.example/", og: { siteName: "Fietsen Peeters" } }));
    const broken = { ...good, json: { "@context": "https://schema.org", "@type": "WebSite", url: "https://www.fietsen.example/" } };
    const box = draw(starterHtml(broken, { suggestion: "WebSite", index: 0, uid: "s9" }));
    expect(words(box.querySelector("summary"))).toBe("Starter JSON-LD for WebSite not ready");
    expect(box.querySelector("summary .tag.bad .tag-sym").textContent).toBe("✗");
    const btn = box.querySelector("button.copy-btn");
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn.hasAttribute("disabled")).toBe(false);
    const status = box.querySelector(`#${btn.getAttribute("aria-describedby")}`);
    expect(status.textContent).toBe('Needle\'s validator found a problem in this starter, so it can\'t be copied: WebSite: missing required "name".');
  });

  it("once per card: the note, and one Rich Results Test link without the page's address", () => {
    const box = section();
    const notes = [...box.querySelectorAll("p")].filter((p) => p.textContent.startsWith("A starter holds only what this page shows"));
    expect(notes.map((p) => p.textContent)).toEqual(["A starter holds only what this page shows; check every value before you publish. Structured data can make the page eligible for rich results in Google. Google doesn't need it for AI Overviews or AI Mode."]);
    const links = [...box.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://search.google.com/test/rich-results");
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].getAttribute("rel")).toBe("noopener noreferrer");
    // Its visible words say what it is for: the card's own link, with the page's address, is "Rich Results Test" (review S3).
    const shownWords = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"], .visually-hidden').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
    expect(shownWords(links[0])).toBe("Test a starter in the Rich Results Test");
    expect(words(links[0])).toBe("Test a starter in the Rich Results Test");
    expect(box.textContent).toContain("Paste it under Code.");
  });

  it("no note and no link when no suggestion has a starter", () => {
    const box = section(page({ schemaSignals: { hasVideoEmbed: true } }));
    expect(box.querySelector("details.starter")).toBeNull();
    expect(box.querySelector("a")).toBeNull();
    expect(box.textContent).not.toContain("A starter holds");
  });
});

describe("the starter's headings in popup.css", () => {
  it("are smaller than the card's h3 above them, with room above and below (review: h4 bigger than h3)", () => {
    const popup = readRules("popup.css");
    expect(declared(popup, ".card h3", "font-size")).toBe("13px");
    expect(declared(popup, ".starter h4", "font-size")).toBe("12px");
    expect(declared(popup, ".starter h4", "margin")).toBe("8px 0 2px");
  });
});

describe("page text in a starter is text (hostile)", () => {
  it("an H1, a byline and crumbs with markup make no element and show as text", () => {
    const box = section(page({
      headings: [{ level: 1, text: PAYLOAD, hidden: false }], authorByline: `By Jan ${PAYLOAD}`,
      breadcrumbTrail: [{ text: PAYLOAD, href: `https://www.fietsen.example/?q=${PAYLOAD}` }, { text: `Herstellen ${PAYLOAD}`, href: "" }]
    }));
    expect(box.querySelectorAll(`[${MARK}], img, [onerror]`)).toHaveLength(0);
    const pres = [...box.querySelectorAll("pre.code")];
    expect(pres.every((p) => p.textContent.includes(MARK))).toBe(true);
    // In the block, < is written as \u003c: pasted into a page, page text can't end the script element.
    expect(pres.every((p) => !p.textContent.slice(1, -"</script>".length).includes("<"))).toBe(true);
    expect([...box.querySelectorAll("li li")].some((li) => li.textContent.includes(MARK))).toBe(true);
  });
});
