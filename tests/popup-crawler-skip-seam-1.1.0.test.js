// @vitest-environment jsdom
// Step 26b of 1.1.0, seam review 1's F5 in the real popup: the Technical tab's crawler card lists 12
// headings and 12 links that a script added, and each list starts with step 3's skip button (G123: it
// shows when it has keyboard focus, and moves focus to the first control after the list). The demo
// page's server HTML is the page in the tab without them. As in step 3 (tests/skip-lists-1.1.0.test.js),
// skipping moves focus and says nothing: #sr-status keeps the audit's sentence.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait, said } from "./helpers/announce.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
// What a script adds to the page in the tab: 12 headings and 12 links.
const ADDED_HEADINGS = Array.from({ length: 12 }, (_, i) => ({ level: 3, text: `Opening hours on day ${i + 1}`, hidden: false }));
const ADDED_LINKS = Array.from({ length: 12 }, (_, i) => ({ ...FX.onpage.links.details[0], index: FX.onpage.links.details.length + i,
  href: `https://www.riverside-bikes.example/booking/${i + 1}/`, text: `Book slot ${i + 1}`, context: "main" }));
const onpage = {
  headings: [...FX.onpage.headings, ...ADDED_HEADINGS],
  links: { ...FX.onpage.links, total: FX.onpage.links.total + 12, details: [...FX.onpage.links.details, ...ADDED_LINKS] }
};

const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex]";
/** The Tab order as a reader meets it, worked out here on its own (step 3's rule): document order, without what Tab can't reach. */
function tabStops() {
  const shown = (el) => {
    for (let d = el.closest("details:not([open])"); d; d = d.parentElement?.closest("details:not([open])")) {
      if (!(el.localName === "summary" && el.parentElement === d)) return false;
    }
    return true;
  };
  return [...document.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest("[hidden], [inert]") && !el.disabled
    && !(el.hasAttribute("tabindex") && Number(el.getAttribute("tabindex")) < 0) && shown(el));
}
/** Tab: focus the next stop after the focused element. */
function pressTab() {
  const stops = tabStops();
  const next = stops[stops.indexOf(document.activeElement) + 1];
  next.focus();
  return next;
}
/** The last Tab stop before the list's first item. */
function stopBefore(list) {
  const stops = tabStops();
  const first = stops.findIndex((el) => list.contains(el));
  expect(first, `a Tab stop inside #${list.id}`).toBeGreaterThan(0);
  return stops[first - 1];
}

let sentence = "";
beforeAll(async () => {
  await loadPopup({
    allSites: true, onpage, activeTab: "technical",
    tabHandlers: { GET_RENDERED: () => ({ ...FX.rendered, wordCount: 5000 }), HIGHLIGHT_ISSUES: ({ items }) => ({ shown: items.length, hidden: 0, missing: 0 }), UNHIGHLIGHT_ISSUES: () => ({ ok: true }) },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  sentence = await wait(/^Page analysed/);
  await vi.waitFor(() => expect($("cv-headings")).not.toBeNull(), { timeout: 3000 });
  $("crawler-card").open = true;
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("the crawler card's lists in the popup: skip buttons by keyboard (F5)", () => {
  it("headings: 'Skip past the 12 headings' is the last Tab stop before the list, and lands on its Show 12 on page", () => {
    $("cv-headings").open = true;
    const list = $("cv-headings-list");
    expect(list.querySelectorAll(":scope > li")).toHaveLength(12);
    const btn = stopBefore(list);
    expect(btn.id).toBe("skip-cv-headings-list");
    expect(btn.textContent).toBe("Skip past the 12 headings");
    btn.focus();
    btn.click();
    expect(document.activeElement).toBe($("cv-show-headings"));
    expect(document.activeElement.textContent).toBe("Show 12 on page");
    // A focus move, not a result: nothing new is said.
    expect(said()).toBe(sentence);
  });

  it("links: from the fold's summary, Tab reaches the skip button and Enter lands on its Show 12 on page", () => {
    $("cv-links").open = true;
    $("cv-links").querySelector("summary").focus();
    const btn = pressTab();
    expect(btn.id).toBe("skip-cv-links-list");
    expect(btn.textContent).toBe("Skip past the 12 links");
    expect(btn.nextElementSibling).toBe($("cv-links-list"));
    // Enter and Space: a native button, and Needle's own keys leave both alone.
    for (const [type, key] of [["keydown", "Enter"], ["keydown", " "], ["keyup", " "]]) {
      const ev = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
      btn.dispatchEvent(ev);
      expect(ev.defaultPrevented, `${type} ${JSON.stringify(key)}`).toBe(false);
    }
    btn.click(); // what the browser does for that Enter
    expect(document.activeElement).toBe($("cv-show-links"));
    expect(said()).toBe(sentence);
  });

  it("every id in the popup stays unique, the On-page tab's skip buttons included", () => {
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(["skip-cv-headings-list", "skip-cv-links-list", "skip-h-tree", "skip-link-items"]));
  });
});
