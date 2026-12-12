// @vitest-environment jsdom
// Step 18 of 1.1.0, X2 in the real popup (fix-workflow.md 2.1 and 2.3, review items 3, 11 and 16, PLAN
// step 18): Fix this first's filters All / What I can fix myself / Quick wins, by mouse and keyboard; the
// list, "Show all", its skip button, "Show N on page" and "Show all on page" acting on the filtered list;
// the filter kept through a redraw and back to All on another page (never saved); the owner and size line
// in "Why and how"; and "Copy for a writer". The order stays severity only (no re-sort).
//
// The demo page here, in the side panel (it follows the tab, so another page can be opened), has 14
// findings: 2 high a developer fixes (description outside <head>, no viewport), and 10 the writer or the
// CMS fixes, 9 of them quick edits.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = "https://www.riverside-bikes.example";
const noAlt = FX.onpage.images.find((i) => i.altMissing);
const photo = (n, more = {}) => ({ ...noAlt, domIndex: 10 + n, src: `${SITE}/img/photo-${n}.jpg`, ...more });
const onpage = { viewport: "", lang: "", description: "", descriptionOutsideHead: true, og: { ...FX.onpage.og, image: "" },
  images: [...FX.onpage.images, photo(1, { altMissing: false, alt: "Wheel", upscaled: true }), photo(2, { altMissing: false, alt: "Chain", brokenLoad: true }), photo(3), photo(4)] };
// What I can fix myself, in the list's order (severity, then the order the checks found them).
const SELF = ["1 image doesn't load", "Title may be cut off", "No meta description", "No language on <html>", "3 images without an alt attribute",
  "1 heading skips a level", "Only 148 words", "1 image over", "1 image shown larger than the file", "No og:image"];

const $ = (id) => document.getElementById(id);
const copied = [];
let harness;
// While true, the page doesn't answer the marks (it navigated, or its content script is gone).
let pageGone = false;
beforeAll(async () => {
  harness = await loadPopup({
    panel: true, onpage, allSites: true,
    runtime: { CHECK_LINKS: ({ urls }) => ({ data: urls.map((url) => ({ url, kind: "ok", status: 200 })) }) },
    tabHandlers: {
      HIGHLIGHT_ISSUES: ({ items }) => {
        if (pageGone) throw new Error("Could not establish connection. Receiving end does not exist.");
        return { shown: items.length, hidden: 0, missing: 0 };
      },
      UNHIGHLIGHT_ISSUES: () => ({ ok: true })
    }
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await wait(/^Page analysed/);
});

const titles = () => [...$("findings-slot").querySelectorAll("#finding-items .finding-title")].map((el) => el.textContent);
/** The lines under the filters: the hint, then what the filter hides or that it leaves nothing. */
const under = () => ["findings-filter-hint", "findings-filter-note"].map((id) => $(id)).filter(Boolean).map((p) => p.textContent);
const pressed = () => [...$("findings-slot").querySelectorAll('[role="group"] button')].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.id);
/** Press a control the way a keyboard does: focus it, then Enter (a click on a button). */
const press = (id) => { $(id).focus(); $(id).click(); };
/** Show all, or the top 8. */
const showAll = (on) => { if ($("findings-more") && $("findings-more").textContent.startsWith("Show all") === on) $("findings-more").click(); };
let rules = 300;
/** Draw Fix this first again, as a change of the image rules in Settings does. */
async function redraw() {
  const card = $("findings-card");
  await harness.storage.sync.set({ imgMaxKB: ++rules });
  await vi.waitFor(() => expect($("findings-card")).not.toBe(card));
}
/** The HIGHLIGHT_ISSUES and UNHIGHLIGHT_ISSUES messages sent since `from`, by type. */
const markMessages = (from) => harness.tabMessages.slice(from).map((m) => m.msg.type).filter((t) => /HIGHLIGHT_ISSUES$/.test(t));
/** Press a button and return the HIGHLIGHT_ISSUES or UNHIGHLIGHT_ISSUES message it sent. */
async function marks(id) {
  const sent = harness.tabMessages.length;
  press(id);
  await vi.waitFor(() => expect(harness.tabMessages.slice(sent).some((m) => /HIGHLIGHT_ISSUES$/.test(m.msg.type))).toBe(true));
  // Let the page's answer arrive (and its toast show), so it can't land on a later test's toast.
  await new Promise((r) => setTimeout(r, 20));
  return harness.tabMessages.slice(sent).find((m) => /HIGHLIGHT_ISSUES$/.test(m.msg.type)).msg;
}

describe("the filters, by keyboard", () => {
  it("three filter buttons in a group named Filter findings, one pressed at a time, the counts in their names", () => {
    const group = $("findings-slot").querySelector('[role="group"]');
    expect(group.getAttribute("aria-label")).toBe("Filter findings");
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["All 14", "What I can fix myself 10", "Quick wins 9"]);
    expect(pressed()).toEqual(["filter-findings-all"]);
    for (const id of ["filter-findings-self", "filter-findings-quick", "filter-findings-all"]) {
      press(id);
      expect(pressed()).toEqual([id]);
      // The card is drawn again, and focus stays on the button pressed.
      expect(document.activeElement).toBe($(id));
    }
  });

  it("with the marks off, a filter press sends nothing to the page", async () => {
    expect($("toggle-issues").textContent).toBe("Show all on page");
    const sent = harness.tabMessages.length;
    for (const id of ["filter-findings-self", "filter-findings-quick", "filter-findings-all"]) press(id);
    await new Promise((r) => setTimeout(r, 20));
    expect(markMessages(sent)).toEqual([]);
  });

  it("a filter shows only its findings, in their order, and names the high ones it hides", () => {
    press("filter-findings-self");
    showAll(true);
    expect(titles().map((t) => SELF.find((s) => t.startsWith(s)))).toEqual(SELF);
    expect(under()).toEqual(["Findings usually fixed in the page editor or the CMS's settings, without a developer.", "Hidden by this filter: ✗2 high. Show all findings"]);
    // The summary still counts all 14.
    expect($("findings-summary").textContent).toMatch(/3 high.*5 medium.*6 low/);
  });

  it("Show all findings brings everything back and hands focus to All", () => {
    press("findings-unfilter");
    expect(pressed()).toEqual(["filter-findings-all"]);
    expect(document.activeElement).toBe($("filter-findings-all"));
    expect(titles()).toHaveLength(14);
    expect($("findings-unfilter")).toBeNull();
  });

  it("a redraw keeps focus on a filter button and on Show all findings, and keeps the filter", async () => {
    press("filter-findings-quick");
    await redraw();
    expect(document.activeElement).toBe($("filter-findings-quick"));
    expect(pressed()).toEqual(["filter-findings-quick"]);
    $("findings-unfilter").focus();
    await redraw();
    expect(document.activeElement).toBe($("findings-unfilter"));
    press("filter-findings-all");
  });
});

describe("Show all, its skip button, Show N on page and Show all on page act on the filtered list", () => {
  it("Show all counts the filter's findings, and the skip button follows the filter", () => {
    showAll(false);
    press("filter-findings-self");
    expect($("findings-more").textContent).toBe("Show all 10");
    press("findings-more");
    expect($("skip-finding-items").textContent).toBe("Skip past the 10 findings");
    expect($("finding-items").children).toHaveLength(10);
    press("filter-findings-quick");
    expect($("finding-items").children).toHaveLength(9);
    expect($("skip-finding-items")).toBeNull();
    press("filter-findings-all");
    expect($("skip-finding-items").textContent).toBe("Skip past the 14 findings");
  });

  it("Show N on page under a filter marks the finding it belongs to", async () => {
    press("filter-findings-quick");
    expect($("show-img-alt").textContent).toBe("Show 3 on page");
    const msg = await marks("show-img-alt");
    expect(msg.items.map((i) => i.target.src)).toEqual([noAlt.src, photo(3).src, photo(4).src]);
  });

  it("after Show N on page, a filter press leaves that finding's marks alone: it never marks the whole list", async () => {
    // Show 3 on page (above) marked the 3 images without alt text, under Quick wins. The button can take them off.
    expect($("toggle-issues").textContent).toBe("Hide on page");
    const sent = harness.tabMessages.length;
    for (const id of ["filter-findings-all", "filter-findings-self", "filter-findings-quick"]) press(id);
    await new Promise((r) => setTimeout(r, 20));
    expect(markMessages(sent)).toEqual([]);
    expect($("toggle-issues").textContent).toBe("Hide on page");
  });

  it("Show all on page marks the filtered list only, and a new filter moves the marks with it", async () => {
    // "Hide on page" first: Show N on page left marks on.
    if ($("toggle-issues").textContent === "Hide on page") await marks("toggle-issues");
    const quick = await marks("toggle-issues");
    expect(quick.type).toBe("HIGHLIGHT_ISSUES");
    // The size limit in a label is the image rule's, which redraw() above changed.
    const labels = (msg) => [...new Set(msg.items.map((i) => i.label.replace(/^image over \d+ KB$/, "image over the limit")))];
    // The lazy-loaded hero and the empty link are for a developer, and not quick edits: not marked.
    expect(labels(quick)).toEqual(["image doesn't load", "images without an alt attribute", "heading skips a level", "image over the limit", "image shown larger than the file"]);
    // All: the marks follow the list, the hero's lazy loading and the empty link included.
    const all = await marks("filter-findings-all");
    expect(all.type).toBe("HIGHLIGHT_ISSUES");
    expect(labels(all)).toEqual(expect.arrayContaining(["image lazy-loaded above the fold", "link with an empty href"]));
    expect(all.items).toHaveLength(quick.items.length + 2);
    expect($("toggle-issues").textContent).toBe("Hide on page");
    await marks("toggle-issues");
  });

  it("when the page doesn't answer a filter press, Show all on page says the marks are off", async () => {
    expect((await marks("toggle-issues")).type).toBe("HIGHLIGHT_ISSUES");
    expect($("toggle-issues").textContent).toBe("Hide on page");
    pageGone = true;
    try {
      expect((await marks("filter-findings-self")).type).toBe("HIGHLIGHT_ISSUES");
      await vi.waitFor(() => expect($("toggle-issues").textContent).toBe("Show all on page"));
    } finally {
      pageGone = false;
    }
    press("filter-findings-all");
  });
});

describe("Why and how, and the copies", () => {
  it("Why and how starts with who usually fixes it and how big it is", () => {
    const first = (id) => $(`why-${id}`).nextElementSibling.textContent;
    expect(first("img-alt")).toBe("Usually fixed by the writer or editor · Quick edit");
    expect(first("viewport")).toBe("Usually fixed by a developer · Needs a release");
    expect(first("lang")).toBe("Usually fixed in the CMS or SEO-plugin settings · Quick edit");
  });

  it("Copy for a writer copies the writer's findings and says so in the toast; the other copies ignore the filter", async () => {
    press("filter-findings-quick");
    $("copy-toast")?.remove();
    press("copy-writer");
    await vi.waitFor(() => expect($("copy-toast")?.classList.contains("visible")).toBe(true));
    expect($("copy-toast").textContent).toBe("Content fixes copied as Markdown");
    const md = copied.at(-1);
    expect(md.split("\n")[0]).toBe(`# Content fixes: ${FX.onpage.title}`);
    const bullets = md.split("\n").filter((l) => l.startsWith("- **")).map((l) => l.match(/^- \*\*(.*?)\*\* \(/)[1].replace(/\\/g, "").replace(/`/g, ""));
    // The writer's own: not the CMS's language or share image, not the developer's, whatever the filter shows.
    expect(bullets.map((t) => SELF.find((s) => t.startsWith(s)))).toEqual(SELF.filter((s) => !/language|og:image/.test(s)));
    expect(md).toMatch(/^Current meta description: \(none\)$/m);
    // Copy for a developer holds every finding, with who fixes it.
    press("copy-dev");
    await vi.waitFor(() => expect(copied.at(-1)).toMatch(/^# SEO issues: /));
    const dev = copied.at(-1).split("\n").filter((l) => l.startsWith("- **"));
    expect(dev).toHaveLength(14);
    expect(dev.find((l) => l.startsWith("- **No viewport meta tag**"))).toMatch(/\(Technical · usually fixed by a developer · needs a release\)/);
    // Copy for AI is unchanged by the filter too: its prompt holds the developer's findings Quick wins hides.
    press("copy-ai");
    await vi.waitFor(() => expect(copied.at(-1)).toMatch(/^You are an experienced SEO/));
    expect(copied.at(-1)).toMatch(/No viewport meta tag/);
    expect(copied.at(-1)).toMatch(/meta description outside <head>|outside <head>/i);
    press("filter-findings-all");
  });
});

describe("the filter's life", () => {
  it("stays when the link check draws Fix this first again", async () => {
    press("filter-findings-self");
    const card = $("findings-card");
    press("check-broken");
    await wait(/links? checked/);
    expect($("findings-card")).not.toBe(card);
    expect(pressed()).toEqual(["filter-findings-self"]);
    expect($("filter-findings-self").textContent).toBe("What I can fix myself 10");
  });

  it("goes back to All on another page, and is never saved", async () => {
    expect(pressed()).toEqual(["filter-findings-self"]);
    const { chrome, tab } = harness;
    Object.assign(tab, { id: 2, url: `${SITE}/repairs/brakes/` });
    chrome.tabs.onActivated._all.forEach((f) => f({ tabId: 2, windowId: 1 }));
    await vi.waitFor(() => expect($("current-url").textContent).toBe(`${SITE}/repairs/brakes/`), { timeout: 3000 });
    await vi.waitFor(() => expect(harness.tabMessages.some((m) => m.tabId === 2 && m.msg.type === "ANALYZE_ONPAGE")).toBe(true));
    await vi.waitFor(() => expect(pressed()).toEqual(["filter-findings-all"]), { timeout: 3000 });
    expect(under()).toEqual([]);
    const saved = JSON.stringify(await harness.storage.local.get(null));
    expect(saved).not.toMatch(/filter-findings|findingsFilter/);
  });
});
