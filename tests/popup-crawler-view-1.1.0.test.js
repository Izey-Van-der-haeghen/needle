// @vitest-environment jsdom
// Step 7 of 1.1.0 in the real popup: the Technical tab's "What crawlers without JavaScript get" card
// (notes/design-1.1.0/crawler-view.md 2.1, trimmed by its review). The demo page's server HTML is the page
// in the tab, minus what a script adds there: an H2, a link and Product markup. The page after JavaScript
// has far more words. So the card says "much of the text needs JavaScript", lists the three additions
// with their crosshairs, and its "Show N on page" is a toggle that turns the marks off again from the
// Technical tab, by keyboard (the review's m5). The AI tab's ChatGPT and Perplexity rows read the same
// words once the page after JavaScript is in, Fix this first's js-content names the additions, and the
// downloaded report has the card's lists.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
/** A tag as a screen reader reads it: its word, without the aria-hidden symbol. */
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const LEAD = "Needle asked the server for this page without your cookies, and compares it with the page in your tab. Crawlers get the same HTML, unless the site serves them a different version (for example a pre-rendered one).";

const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
// What a script adds to the page in the tab: a heading, a link and Product markup.
const ADDED_HEADING = { level: 2, text: "Book a repair online", hidden: false };
const ADDED_LINK = { ...FX.onpage.links.details[0], index: FX.onpage.links.details.length, href: "https://www.riverside-bikes.example/booking/", text: "Book now", context: "main" };
const onpage = {
  headings: [...FX.onpage.headings, ADDED_HEADING],
  links: { ...FX.onpage.links, total: FX.onpage.links.total + 1, details: [...FX.onpage.links.details, ADDED_LINK] },
  schema: [...FX.onpage.schema, { type: "Product", raw: { "@type": "Product", name: "Service plan" } }]
};
const rendered = { ...FX.rendered, wordCount: 5000 };
// The page can refuse the overlay (its content script gone): the overlay then answers with an error.
let refuseOverlay = false;
let popup;
let blob = null;

beforeAll(async () => {
  popup = await loadPopup({
    allSites: true, onpage, activeTab: "technical",
    tabHandlers: { GET_RENDERED: () => rendered, HIGHLIGHT_ISSUES: ({ items }) => (refuseOverlay ? { __error: "The page didn't answer." } : { shown: items.length, hidden: 0, missing: 0 }), UNHIGHLIGHT_ISSUES: () => ({ ok: true }) },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 3000 });
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("the crawler card in the Technical tab", () => {
  it("leads with its verdict, then says what Needle compared, in the review's words (M4)", () => {
    const card = $("crawler-card");
    expect(card.tagName).toBe("DETAILS");
    expect(card.querySelector("summary h2").textContent).toBe("What crawlers without JavaScript get");
    const t = card.querySelector("summary .tag");
    expect(word(t)).toBe("much of the text needs JavaScript");
    expect(t.classList.contains("warn")).toBe(true);
    expect(t.querySelector('[aria-hidden="true"]').textContent).toBe("!");
    expect(card.querySelector(".card-body > p.muted").textContent).toBe(LEAD);
    // The table of counts stays.
    const rows = [...card.querySelectorAll("table.data-table tbody th")].map((th) => th.textContent);
    expect(rows).toEqual(["Words", "Headings", "Links", "JSON-LD blocks", "HTML size"]);
  });

  it("says per kind what is only after JavaScript", () => {
    const lines = Object.fromEntries([...$("crawler-card").querySelectorAll(".cv-lines .row")].map((r) => [r.querySelector(".k").textContent, word(r.querySelector(".v .tag"))]));
    expect(lines).toEqual({ Headings: "1 only after JavaScript", Links: "1 only after JavaScript", "JSON-LD types": "Product only after JavaScript" });
  });

  it("lists the added heading with its crosshair, under ids of its own (m6)", () => {
    const fold = $("cv-headings");
    expect(fold.querySelector("summary").textContent).toBe("Headings only after JavaScript (1)");
    const index = FX.onpage.headings.length;
    const btn = fold.querySelector("button.locate");
    expect(btn.getAttribute("aria-label")).toBe("Show this heading on the page: H2 Book a repair online");
    expect(JSON.parse(btn.dataset.highlight)).toEqual({ kind: "heading", index, level: 2, text: "Book a repair online" });
    expect(btn.getAttribute("aria-describedby")).toBe(`cv-heading-${index}-level cv-heading-${index}-text`);
    expect($(`cv-heading-${index}-text`).textContent).toBe("Book a repair online");
    // The On-page tab's heading tree has heading-7-text: every id in the popup stays unique.
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("lists the added link and the added JSON-LD type, with Google's words on both", () => {
    const links = $("cv-links");
    expect(links.querySelector("summary").textContent).toBe("Links only after JavaScript (1, 1 internal)");
    expect(links.querySelector("button.locate").getAttribute("aria-label")).toBe("Show this link on the page: Book now");
    expect(links.textContent).toContain("Google finds links that JavaScript adds when it renders the page. Crawlers that don't run JavaScript don't.");
    const types = $("cv-types");
    expect(types.querySelector("summary").textContent).toBe("JSON-LD types only after JavaScript (1)");
    expect(types.querySelector(".mono").textContent).toBe("Product");
    expect(types.textContent).toContain("Google reads structured data that JavaScript adds when it renders the page. Crawlers that don't run JavaScript don't see it.");
    // Product markup: Google's own reason about Shopping (the review's m15).
    expect(types.textContent).toContain("“dynamically-generated markup can make Shopping crawls less frequent and less reliable.”");
  });

  it("shows the server HTML as text in a region the keyboard reaches", () => {
    const pre = $("crawler-card").querySelector('pre[aria-label="Server HTML as text"]');
    expect(pre.getAttribute("role")).toBe("region");
    expect(pre.getAttribute("tabindex")).toBe("0");
    expect(pre.getAttribute("dir")).toBe("auto");
    expect(pre.textContent).toContain("Bike repairs and servicing in Riverside");
    expect(pre.textContent).not.toContain("<h1");
  });

  it("says which crawlers run JavaScript, dated, with a source per line", () => {
    const fold = $("cv-crawlers");
    const items = [...fold.querySelectorAll("li")];
    expect(items).toHaveLength(4);
    for (const li of items) {
      const a = li.querySelector("a");
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
      expect(a.getAttribute("href")).toMatch(/^https:\/\//);
    }
    expect(fold.textContent).toContain("Checked 7 December 2026.");
    expect($("crawler-card").textContent).toContain("Parts the site shows only to you, for example when you are logged in or have accepted cookies, are listed as “only after JavaScript” too.");
  });

  it("Show 1 on page marks the heading, and the same button takes the marks off again, by keyboard (m5)", async () => {
    const btn = $("cv-show-headings");
    expect(btn.textContent).toBe("Show 1 on page");
    expect(btn.getAttribute("aria-labelledby")).toBe("cv-show-headings cv-show-headings-what");
    expect($("cv-show-headings-what").textContent).toBe("(headings only after JavaScript)");
    btn.focus();
    expect(document.activeElement).toBe(btn);
    const before = popup.tabMessages.length;
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe("Hide on page"));
    const shown = popup.tabMessages.slice(before).map((m) => m.msg).find((m) => m.type === "HIGHLIGHT_ISSUES");
    expect(shown.items).toEqual([{ target: { kind: "heading", index: FX.onpage.headings.length, level: 2, text: "Book a repair online" }, label: "Only after JavaScript", severity: "low" }]);
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe("Show 1 on page"));
    expect(popup.tabMessages.slice(before).some((m) => m.msg.type === "UNHIGHLIGHT_ISSUES")).toBe(true);
    // Esc takes every mark off, and the button says so.
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe("Hide on page"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await vi.waitFor(() => expect(btn.textContent).toBe("Show 1 on page"));
  });

  it("Show 1 on page for links marks the link", async () => {
    const btn = $("cv-show-links");
    const before = popup.tabMessages.length;
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe("Hide on page"));
    expect($("cv-show-headings").textContent).toBe("Show 1 on page");
    const shown = popup.tabMessages.slice(before).map((m) => m.msg).find((m) => m.type === "HIGHLIGHT_ISSUES");
    expect(shown.items.map((i) => i.target)).toEqual([{ kind: "link", index: ADDED_LINK.index, href: ADDED_LINK.href }]);
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe("Show 1 on page"));
  });
});

describe("the same comparison elsewhere in the popup", () => {
  it("the AI tab's ChatGPT search and Perplexity rows say how many words the server HTML has", async () => {
    await vi.waitFor(() => {
      const why = [...document.querySelectorAll("#ai-products-card .verdict-list li")].find((li) => li.querySelector(".product-name")?.textContent === "ChatGPT search")?.querySelector(".product-why")?.textContent || "";
      expect(why).toContain(`${FX.rendered.wordCount} of 5,000 words are in the HTML the server sends. A test by Vercel (December 2024) found OAI-SearchBot doesn't run JavaScript; OpenAI doesn't document it.`);
    }, { timeout: 3000 });
  });

  it("Fix this first's js-content names what is only after JavaScript", async () => {
    await vi.waitFor(() => {
      if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
      expect($("why-js-content")).not.toBeNull();
    }, { timeout: 3000 });
    expect($("why-js-content").closest("details").textContent).toContain("Only after JavaScript: 1 heading, 1 link and JSON-LD types (Product).");
  });

  it("the downloaded report has the card's verdict and lists", async () => {
    URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    $("export-audit-header").click();
    await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
    const text = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    const doc = new DOMParser().parseFromString(text, "text/html");
    const section = doc.getElementById("crawler-view");
    expect(section.querySelector("h3").textContent).toBe("What crawlers without JavaScript get");
    expect(section.textContent).toContain("much of the text needs JavaScript");
    expect(section.textContent).toContain("H2 Book a repair online");
    expect(section.textContent).toContain("Product");
    expect(section.textContent).toContain("Links only after JavaScript: 1");
  });
});

describe("the crawler toggles say what is on the page when other marks replace theirs", () => {
  const headingsToggle = () => $("cv-show-headings");

  it("a page that refuses the overlay leaves the toggle at Show", async () => {
    refuseOverlay = true;
    headingsToggle().click();
    expect(headingsToggle().textContent).toBe("Hide on page");
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Show 1 on page"));
    refuseOverlay = false;
  });

  it("a finding's Show on page replaces the crawler's marks: the crawler toggle says Show again", async () => {
    headingsToggle().click();
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Hide on page"));
    const before = popup.tabMessages.length;
    $("show-js-content").click();
    await vi.waitFor(() => expect(popup.tabMessages.slice(before).some((m) => m.msg.type === "HIGHLIGHT_ISSUES")).toBe(true));
    expect(headingsToggle().textContent).toBe("Show 1 on page");
    expect($("toggle-issues").textContent).toBe("Hide on page");
    // Its Hide on page takes the finding's marks off; the crawler toggle stays at Show.
    $("toggle-issues").click();
    await vi.waitFor(() => expect($("toggle-issues").textContent).toBe("Show all on page"));
    expect(headingsToggle().textContent).toBe("Show 1 on page");
  });

  it("a Fix this first filter leaves the crawler's marks and its toggle as they are; Hide on page and Esc still take them off", async () => {
    headingsToggle().click();
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Hide on page"));
    for (const id of ["filter-findings-self", "filter-findings-quick", "filter-findings-all"]) {
      const before = popup.tabMessages.length;
      $(id).click();
      await settle();
      // No finding's marks in their place, and none taken off.
      expect(popup.tabMessages.slice(before).filter((m) => /HIGHLIGHT_ISSUES$/.test(m.msg.type))).toEqual([]);
      expect(headingsToggle().textContent).toBe("Hide on page");
    }
    // Fix this first's Hide on page takes the crawler's marks off, and the crawler toggle follows.
    expect($("toggle-issues").textContent).toBe("Hide on page");
    $("toggle-issues").click();
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Show 1 on page"));
    expect($("toggle-issues").textContent).toBe("Show all on page");
    // So does Esc, with a filter on.
    $("filter-findings-self").click();
    headingsToggle().click();
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Hide on page"));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Show 1 on page"));
    $("filter-findings-all").click();
  });

  it("after Refresh, Fix this first's Show all on page leaves the crawler toggle at Show", async () => {
    headingsToggle().click();
    await vi.waitFor(() => expect(headingsToggle().textContent).toBe("Hide on page"));
    const card = $("crawler-card");
    const refresh = document.createElement("button");
    refresh.dataset.refresh = "onpage";
    document.body.append(refresh);
    refresh.click();
    refresh.remove();
    await vi.waitFor(() => expect($("crawler-card")).not.toBe(card), { timeout: 5000 });
    await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 5000 });
    expect(headingsToggle().textContent).toBe("Show 1 on page");
    await vi.waitFor(() => expect($("toggle-issues")).not.toBeNull(), { timeout: 5000 });
    $("toggle-issues").click();
    await vi.waitFor(() => expect($("toggle-issues").textContent).toBe("Hide on page"));
    expect(headingsToggle().textContent).toBe("Show 1 on page");
    $("toggle-issues").click();
    await vi.waitFor(() => expect($("toggle-issues").textContent).toBe("Show all on page"));
  });
});
