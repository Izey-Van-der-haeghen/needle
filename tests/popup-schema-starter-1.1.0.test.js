// @vitest-environment jsdom
// Step 24 of 1.1.0 in the real popup (X16, the spec's tests 41 and 42, with the review's M4, M8 and minor 8):
// the demo page without its BreadcrumbList block, as an article with a visible trail and byline, so the
// Structured data card suggests BreadcrumbList and Article. Each gets a starter; Copy writes the script
// block and its toast says what to do next; a starter the page no longer suggests says "Could not copy".
// The page also published a starter with a placeholder left in: the card labels it "placeholder", not
// "required", and Fix this first lists schema-placeholder.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const ORIGIN = new URL(FX.url).origin;
const WEBSITE = { type: "WebSite", raw: { "@context": "https://schema.org", "@type": "WebSite", name: "REPLACE: your site's name, as the home page shows it", url: `${ORIGIN}/` } };
const copied = [];

beforeAll(async () => {
  await loadPopup({
    onpage: {
      schema: [...FX.onpage.schema.filter((s) => s.type !== "BreadcrumbList"), WEBSITE],
      schemaSignals: { ...FX.onpage.schemaSignals, hasArticleTag: true, hasAuthorByline: true },
      breadcrumbTrail: [{ text: "Home", href: `${ORIGIN}/` }, { text: "Repairs", href: "" }],
      authorByline: "By Sam Rivers", bylineHidden: false, visibleDates: []
    }
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

const starters = () => [...document.querySelectorAll("#schema-card details.starter")];
/** Press Copy and wait for a new toast. */
async function press(btn) {
  $("copy-toast")?.remove();
  btn.click();
  await vi.waitFor(() => expect($("copy-toast")?.classList.contains("visible")).toBe(true));
  return $("copy-toast");
}

describe("Worth adding shows a starter per suggestion (spec test 41)", () => {
  it("a status tag with word and symbol, a focusable preview and the source list", () => {
    const [crumbs, article] = starters();
    expect(starters()).toHaveLength(2);
    expect(words(crumbs.querySelector("summary"))).toBe("Starter JSON-LD for BreadcrumbList ready");
    expect(words(article.querySelector("summary"))).toBe("Starter JSON-LD for Article 1 to fill in");
    const pre = crumbs.querySelector("pre.code");
    expect(pre.tabIndex).toBe(0);
    expect(pre.getAttribute("aria-label")).toBe("Starter JSON-LD: BreadcrumbList");
    expect(pre.textContent).toContain('"name": "Repairs"');
    expect([...article.querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["Filled from this page", "To fill in", "You can add"]);
    expect(words(article.querySelector("h4 + ul li"))).toBe(`headline: "${FX.onpage.headings[0].text}", the H1`);
  });

  it("Copy writes the script block, and the toast says what to do next", async () => {
    const [crumbs, article] = starters();
    const toast = await press(crumbs.querySelector("button.copy-btn"));
    expect(toast.getAttribute("role")).toBe("status");
    expect(toast.textContent).toBe("Starter copied: add it to the page's HTML, then test it");
    expect(copied.at(-1)).toBe(crumbs.querySelector("pre.code").textContent);
    expect(JSON.parse(copied.at(-1).replace(/^<script[^>]*>|<\/script>$/g, "")).itemListElement).toHaveLength(2);
    expect((await press(article.querySelector("button.copy-btn"))).textContent).toBe("Starter copied: fill in the REPLACE values, then test it");
    expect(copied.at(-1)).toContain('"datePublished": "REPLACE: ');
  });

  it("a starter the page no longer suggests says Could not copy (it is built again at the click)", async () => {
    const btn = starters()[0].querySelector("button.copy-btn");
    const count = copied.length;
    btn.dataset.suggestion = "Recipe";
    expect((await press(btn)).textContent).toBe("Could not copy");
    expect(copied).toHaveLength(count);
    btn.dataset.suggestion = "BreadcrumbList";
  });

  it("the note is there once", () => {
    const notes = [...$("schema-card").querySelectorAll("p")].filter((p) => p.textContent.startsWith("A starter holds only what this page shows"));
    expect(notes).toHaveLength(1);
  });
});

describe("the Rich Results Test link for starters (spec test 42, review M4 and S3)", () => {
  it("exists once and carries no page address; the card's own test link keeps it", () => {
    const links = [...$("schema-starters").querySelectorAll('a[href^="https://search.google.com/test/rich-results"]')];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://search.google.com/test/rich-results");
    expect(links[0].rel).toBe("noopener noreferrer");
    const all = [...$("schema-card").querySelectorAll('a[href^="https://search.google.com/test/rich-results"]')];
    expect(all.map((a) => a.getAttribute("href"))).toEqual(["https://search.google.com/test/rich-results", `https://search.google.com/test/rich-results?url=${encodeURIComponent(FX.url)}`]);
  });
});

describe("a placeholder published on the page", () => {
  it("is labelled placeholder in the card, not required (review M8)", () => {
    const block = [...$("schema-card").querySelectorAll("details.sub:not(.starter)")].find((d) => d.querySelector("summary").textContent.startsWith("WebSite"));
    const li = [...block.querySelectorAll("li")].find((x) => x.textContent.includes("still says"));
    expect(words(li.querySelector(".tag"))).toBe("placeholder");
    expect(li.querySelector(".tag").classList.contains("bad")).toBe(true);
    expect(words(li)).toBe('placeholder WebSite › name: still says "REPLACE: your site\'s name, as the home page shows it". Put in the real value from the page, or remove the property.');
  });

  it("is a medium finding in Fix this first", async () => {
    const item = () => document.querySelector('#findings-slot details[data-fid="schema-placeholder"]')?.closest("li.finding");
    if (!item()) $("findings-more")?.click();
    await vi.waitFor(() => expect(item()).toBeTruthy());
    expect(item().querySelector(".finding-title").textContent).toBe("1 starter placeholder left in structured data");
    expect(words(item().querySelector(".finding-head .tag"))).toBe("Medium");
    expect(item().querySelector("summary").textContent).toContain("Structured data");
  });
});
