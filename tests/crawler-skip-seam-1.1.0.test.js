// @vitest-environment jsdom
// Step 26b of 1.1.0, seam review 1's F5 (notes/design-1.1.0/seam-review-1/report.md, probe p7-crawler-skip.mjs).
// The crawler card's "Headings only after JavaScript" (up to 30 crosshairs) and "Links only after
// JavaScript" (up to 20) get step 3's skip button, as the Accessibility basics lists have: the same
// helper (skipButton in lib/popup-helpers.js) and its threshold of 10 drawn items, a list id of its own
// (cv-…, the crawler-view review's m6), and focus past the list to the fold's own Show on page. The
// popup's keyboard path is in tests/popup-crawler-skip-seam-1.1.0.test.js.
import { describe, it, expect } from "vitest";
import { crawlerModel, serverView } from "../lib/crawler-view.js";
import { crawlerViewHtml } from "../lib/views/crawler-view.js";
import { skipButton, nextFocusableAfter } from "../lib/popup-helpers.js";

const URL_ = "https://www.example.be/nl/fietsen/";
const ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 3h4v4"/></svg>';
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/** The card for a server HTML without headings or links, and a tab whose script added these. */
function card({ headings = 0, links = 0, text = (i) => `Kop ${i}`, linkText = (i) => `Link ${i}` } = {}) {
  const view = serverView("<!DOCTYPE html><html><body><p>Een fiets</p></body></html>", URL_);
  const tech = { status: 200, finalUrl: URL_, redirected: false, headers: {}, raw: { wordCount: 2, headings: 0, links: 0, schema: 0, htmlLen: 60, htmlSnippet: "", challenge: false, view } };
  const onpage = { url: URL_, title: "Fietsen", schema: [], headings: many(headings, (i) => ({ level: 2 + (i % 2), text: text(i) })),
    links: { details: many(links, (i) => ({ index: i, href: `${URL_}${i}/?q=${encodeURIComponent(linkText(i))}`, text: linkText(i), internal: true })) } };
  const root = document.createElement("div");
  root.innerHTML = crawlerViewHtml(crawlerModel({ tech, rendered: { wordCount: 900, headings, links, schema: 0, htmlLen: 9000 }, onpage }), { externalIcon: ICON });
  document.body.replaceChildren(root);
  return root;
}
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

describe("the crawler card's two long lists start with step 3's skip button (F5)", () => {
  it("the probe: 25 headings and 20 links, each list with its id and a skip button right before it", () => {
    const root = card({ headings: 25, links: 20 });
    for (const [fold, listId, n, noun] of [["cv-headings", "cv-headings-list", 25, "headings"], ["cv-links", "cv-links-list", 20, "links"]]) {
      const f = root.querySelector(`#${fold}`);
      const list = f.querySelector(`#${listId}`);
      expect(list?.localName, listId).toBe("ul");
      expect(list.querySelectorAll(":scope > li button.locate")).toHaveLength(n);
      const btn = f.querySelector("[data-skip-list]");
      expect(btn.id).toBe(`skip-${listId}`);
      expect(btn.dataset.skipList).toBe(listId);
      expect(btn.textContent).toBe(`Skip past the ${n} ${noun}`);
      expect(btn.nextElementSibling).toBe(list);
      // The very markup of the shared helper: reused, not copied.
      expect(btn.outerHTML).toBe(skipButton(n, noun, listId));
      expect(btn.classList.contains("skip-list")).toBe(true);
      expect([btn.localName, btn.type]).toEqual(["button", "button"]);
    }
  });

  it("the threshold is the helper's: 10 drawn items get one, 9 don't", () => {
    let root = card({ headings: 9, links: 9 });
    expect(root.querySelectorAll("[data-skip-list]")).toHaveLength(0);
    expect(root.querySelector("#cv-headings-list")).not.toBeNull();
    root = card({ headings: 10, links: 10 });
    expect(root.querySelector("#skip-cv-headings-list").textContent).toBe("Skip past the 10 headings");
    expect(root.querySelector("#skip-cv-links-list").textContent).toBe("Skip past the 10 links");
  });

  it("past the caps it names what the list draws: the first 30 headings and the first 20 links", () => {
    const root = card({ headings: 250, links: 250 });
    expect(root.querySelector("#skip-cv-headings-list").textContent).toBe("Skip past the 30 headings");
    expect(root.querySelectorAll("#cv-headings-list > li")).toHaveLength(30);
    expect(root.querySelector("#skip-cv-links-list").textContent).toBe("Skip past the 20 links");
    expect(root.querySelectorAll("#cv-links-list > li")).toHaveLength(20);
  });

  it("focus goes past the list to the fold's own Show on page", () => {
    const root = card({ headings: 12, links: 12 });
    root.querySelector("#crawler-card").open = true;
    for (const [fold, listId, toggle] of [["cv-headings", "cv-headings-list", "cv-show-headings"], ["cv-links", "cv-links-list", "cv-show-links"]]) {
      root.querySelector(`#${fold}`).open = true;
      expect(nextFocusableAfter(root.querySelector(`#${listId}`), root)?.id, fold).toBe(toggle);
    }
  });

  it("page text in 12 headings and 12 links stays text, and every id stays unique", () => {
    const root = card({ headings: 12, links: 12, text: (i) => `${PAYLOAD}Kop ${i}`, linkText: (i) => `${PAYLOAD}${i}` });
    expect(injected(root)).toEqual([]);
    expect(root.querySelector("#cv-headings").textContent).toContain(MARK);
    expect(root.querySelector("#cv-links").textContent).toContain(MARK);
    expect(root.querySelector("#skip-cv-headings-list").textContent).toBe("Skip past the 12 headings");
    expect(root.querySelector("#skip-cv-links-list").textContent).toBe("Skip past the 12 links");
    const ids = [...root.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Only the card's own ids: cv-…, and the skip buttons' skip-cv-…, never the On-page tab's skip-h-tree or skip-link-items.
    for (const id of ids) expect(id).toMatch(/^(crawler-card|cv-|skip-cv-)/);
  });
});
