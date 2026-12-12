// Step 19 of 1.1.0 (N1): the "Core Web Vitals from this visit" card (lib/views/vitals.js) and its part of
// the report (REPORT_PARTS.thisVisit, first in Speed & keywords; PLAN 2.6 item 7). Each draws what
// lib/vitals.js read from the measured pages (tests/fixtures/vitals/): a value with its word and symbol,
// what the largest element is, what moved, and a crosshair only where Needle can point. Page text (ids,
// classes, the largest text, addresses, the first page's path) stays text.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { summariseVitals } from "../lib/vitals.js";
import { vitalsHtml } from "../lib/views/vitals.js";
import { buildHtmlReport } from "../lib/export.js";
import { vitalsOf } from "./helpers/vitals-fixtures.js";

// A node test with its own jsdom window: the measured pages run the real content.js through the content
// harness, which needs node's URL (tests/helpers/content-harness.js).
const { document, DOMParser } = new JSDOM("").window;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const card = (reply, maxKB = 100) => { const d = document.createElement("div"); d.innerHTML = vitalsHtml(summariseVitals(reply), { maxKB }); return d; };
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const rowOf = (box, label) => [...box.querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === label);

describe("the card", () => {
  it("draws LCP and CLS, each value with its word and symbol, the largest element with a crosshair, and \"Nothing moved.\"", async () => {
    const box = card(await vitalsOf("n1-lcp-image"));
    const lcp = rowOf(box, "Largest Contentful Paint (LCP)");
    const cls = rowOf(box, "Cumulative Layout Shift (CLS)");
    expect(lcp.querySelector(".tag.good").textContent).toBe("✓good");
    expect(words(lcp.querySelector(".v"))).toMatch(/^0\.31 s good Largest element: image hero-1600\.png/);
    const locate = lcp.querySelector("button.locate");
    expect(locate.getAttribute("aria-label")).toBe("Show the largest element on the page");
    expect(JSON.parse(locate.dataset.highlight)).toMatchObject({ kind: "vital", desc: "img#hero.hero.hero-main" });
    expect(words(cls.querySelector(".v"))).toBe("0.00 good Nothing moved.");
    expect(box.querySelector("p.muted:last-child").textContent).toBe("One visit on one device can differ a lot from what real visitors get.");
    expect(box.textContent).not.toMatch(/INP|Interaction/);
  });

  it("lists what moved most with a crosshair each, named by its element", async () => {
    const box = card(await vitalsOf("n1-shift-text-inline"));
    const buttons = [...rowOf(box, "Cumulative Layout Shift (CLS)").querySelectorAll("li button.locate")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Show this moved element on the page: div#wrap.wrap.card"]);
    expect(JSON.parse(buttons[0].dataset.highlight)).toMatchObject({ kind: "vital", desc: "div#wrap.wrap.card" });
  });

  it("inside a shadow root: no crosshair for the largest element, and what moved there is said without a count", async () => {
    const box = card(await vitalsOf("n1-shadow"));
    const lcp = rowOf(box, "Largest Contentful Paint (LCP)");
    expect(lcp.querySelector("button.locate")).toBeNull();
    expect(words(lcp)).toContain("Largest element: image hero-1600.png (inside a component, or gone from the page)");
    expect(words(rowOf(box, "Cumulative Layout Shift (CLS)").querySelector(".v"))).toBe("0.07 good Some of the movement came from elements Needle can't show: inside a component, or gone from the page.");
  });

  it("one component that moved in three shifts is not called three elements", () => {
    const shifts = [500, 700, 900].map((t) => ({ t, value: 0.05, recent: false, src: [-1] }));
    const cls = words(rowOf(card({ ...base(), shifts, shiftCount: 3 }), "Cumulative Layout Shift (CLS)").querySelector(".v"));
    expect(cls).toBe("0.15 needs work Some of the movement came from elements Needle can't show: inside a component, or gone from the page.");
    expect(cls).not.toMatch(/\d moved element/);
  });

  it("elements past Needle's limit of 60 are in the page: never said to be inside a component", () => {
    const shifts = [{ t: 500, value: 0.2, recent: false, src: [0, -2, -2] }];
    const els = [{ tag: "p", desc: "p.lead", text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" }];
    const cls = words(rowOf(card({ ...base(), shifts, shiftCount: 1, els }), "Cumulative Layout Shift (CLS)").querySelector(".v"));
    expect(cls).toBe("0.20 needs work Moved most: 1 of more than 1 element p.lead Some moved elements aren't named: Needle names at most 60 elements in one reading.");
    expect(cls).not.toContain("inside a component");
  });

  it("a background tab: the note first, LCP not measured", async () => {
    const box = card(await vitalsOf("n1-background-tab"));
    expect(box.firstElementChild.matches("p.muted")).toBe(true);
    expect(box.firstElementChild.textContent).toMatch(/^This page was in a background tab while it loaded/);
    expect(words(rowOf(box, "Largest Contentful Paint (LCP)").querySelector(".v"))).toBe("not measured");
  });

  it("the hints sit under the largest element", () => {
    const reply = { v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0, navPath: "/", path: "/", vis: [{ name: "visible", t: 0 }],
      lcps: [{ t: 4200, size: 1, url: "https://n1.example.be/hero.jpg", bytes: 912000, el: 0 }], shifts: [], shiftCount: 0,
      els: [{ tag: "img", desc: "img.hero", text: "", imgDomIndex: 0, lazy: true, fetchpriority: "" }] };
    const hints = [...card(reply, 200).querySelectorAll(".hint")].map((h) => h.textContent);
    expect(hints).toEqual([
      "It's lazy-loaded (loading=\"lazy\" or a lazy-load script), so Chrome starts loading it late. Load this image normally.",
      "It's 890.6 KB, over your 200 KB limit (Settings).",
      "Add fetchpriority=\"high\" to this image so Chrome loads it first."
    ]);
    expect(card(reply, 200).querySelector(".tag.bad").textContent).toBe("✗poor");
  });

  it("a browser without the measurements says so", () => {
    expect(card({ v: 1, supported: { lcp: false, cls: false } }).textContent.trim()).toBe("This browser doesn't expose these measurements.");
  });
});

/** A GET_VITALS answer of the shape content.js sends: nothing recorded yet. */
function base() {
  return { v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0, navPath: "/", path: "/",
    vis: [{ name: "visible", t: 0 }], lcps: [], shifts: [], shiftCount: 0, els: [] };
}
const el = (tag, desc, more = {}) => ({ tag, desc, text: "", imgDomIndex: -1, lazy: false, fetchpriority: "", ...more });

/** Text with a space after every element, symbols left out: a row's words, as the card and the report each lay them out. */
const flat = (node) => {
  const c = node.cloneNode(true);
  c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  c.querySelectorAll("*").forEach((n) => n.after(" "));
  return c.textContent.replace(/\s+/g, " ").trim();
};

/**
 * The readings that reach every branch of the card: notes, all three image hints, more than 5 moved
 * elements with a source without an element and one past the limit; a background on a slow page; a
 * shift only after input; nothing painted yet; a browser without the measurements.
 */
const BRANCHES = {
  everything: () => ({ ...base(), readyState: "interactive", navPath: "/first/", path: "/second/", shiftCount: 150,
    lcps: [{ t: 4300, size: 1, url: "https://n1.example.be/img/hero.jpg", bytes: 300 * 1024, el: 0 }],
    shifts: [{ t: 400, value: 0.1, recent: false, src: [1, 2, 3, -1] }, { t: 600, value: 0.05, recent: false, src: [4, 5, 6, -2] }],
    els: [el("img", "img#hero", { lazy: true }), ...["p.a", "p.b", "p.c", "div.d", "div.e", "ul.f"].map((d) => el(d.split(".")[0], d))] }),
  background: () => ({ ...base(), lcps: [{ t: 3000, size: 1, url: "https://n1.example.be/img/bg.png", bytes: 0, el: 0 }], els: [el("section", "section.hero")] }),
  recentOnly: () => ({ ...base(), shifts: [{ t: 400, value: 0.3, recent: true, src: [] }], shiftCount: 1 }),
  nothingYet: () => base()
};

describe("every branch of the card, and the report says the same", () => {
  const rowsOfCard = (reply, maxKB) => {
    const box = card(reply, maxKB);
    return { notes: [...box.querySelectorAll(":scope > p.muted")].slice(0, -1).map(flat), rows: [...box.querySelectorAll(".row")].map((r) => [flat(r.querySelector(".k")), flat(r.querySelector(".v"))]) };
  };
  const rowsOfReport = (reply, maxKB) => {
    const doc = new DOMParser().parseFromString(buildHtmlReport({ url: FX.url, onpage: FX.onpage, technical: null, offpage: null, geo: null, health: null, verdict: null,
      theme: "light", version: "0", vitals: { at: new Date(2026, 11, 7, 14, 5).getTime(), reply, maxKB } }), "text/html");
    const speed = doc.getElementById("offpage");
    const table = speed.querySelector("table");
    const notes = [];
    for (let n = speed.querySelector("h3").nextElementSibling; n && n !== table; n = n.nextElementSibling) notes.push(flat(n));
    return { notes, rows: [...table.querySelectorAll("tr")].map((tr) => [flat(tr.children[0]), flat(tr.children[1])]) };
  };

  it("notes, the three hints at the Settings limit, 5 of 7 moved elements, and both kinds of element Needle can't name", () => {
    const { notes, rows } = rowsOfCard(BRANCHES.everything(), 250);
    expect(notes).toEqual([
      "The page was still loading. Choose Measure again when it has finished.",
      "This page opened inside the site's app without a full page load. LCP is from the first page loaded in this tab (/first/); shifts count everything since then.",
      "Chrome keeps the first 150 layout shifts; later ones aren't counted."
    ]);
    expect(rows).toEqual([
      ["Largest Contentful Paint (LCP)", "4.30 s poor Largest element: image hero.jpg " +
        "It's lazy-loaded (loading=\"lazy\" or a lazy-load script), so Chrome starts loading it late. Load this image normally. " +
        "It's 300.0 KB, over your 250 KB limit (Settings). Add fetchpriority=\"high\" to this image so Chrome loads it first."],
      ["Cumulative Layout Shift (CLS)", "0.15 needs work Moved most: 5 of more than 6 elements p.a p.b p.c div.d div.e " +
        "Some of the movement came from elements Needle can't show: inside a component, or gone from the page. " +
        "Some moved elements aren't named: Needle names at most 60 elements in one reading."]
    ]);
    // The Settings limit decides: at 300 KB the file isn't over it.
    expect(rowsOfCard(BRANCHES.everything(), 300).rows[0][1]).not.toContain("over your");
  });

  it("more moved elements than shown: N of M", () => {
    const r = { ...base(), shifts: [{ t: 400, value: 0.1, recent: false, src: [0, 1, 2, 3, 4] }, { t: 500, value: 0.01, recent: false, src: [5, 6] }],
      els: ["a", "b", "c", "d", "e", "f", "g"].map((d) => el("p", `p.${d}`)) };
    expect(rowsOfCard(r, 100).rows[1][1]).toBe("0.11 needs work Moved most: 5 of 7 elements p.a p.b p.c p.d p.e");
  });

  it("a CSS background on a slow page, a shift only after input, and nothing painted yet", () => {
    expect(rowsOfCard(BRANCHES.background(), 100).rows[0][1]).toBe("3.00 s needs work Largest element: background image of section.hero It's a CSS background image, which Chrome finds later than an <img> in the HTML.");
    expect(rowsOfCard(BRANCHES.recentOnly(), 100).rows[1][1]).toBe("0.00 good Something moved only right after a click, tap or key press, which CLS leaves out.");
    expect(rowsOfCard(BRANCHES.nothingYet(), 100).rows[0][1]).toBe("not measured Chrome reported no largest element for this page yet.");
  });

  it.each(Object.keys(BRANCHES))("%s: the report has the card's notes and rows, word for word", (name) => {
    for (const maxKB of [100, 250]) expect(rowsOfReport(BRANCHES[name](), maxKB), `${name} at ${maxKB} KB`).toEqual(rowsOfCard(BRANCHES[name](), maxKB));
  });

  it("the report says a browser without the measurements doesn't expose them, as the card does", () => {
    const doc = new DOMParser().parseFromString(buildHtmlReport({ url: FX.url, onpage: FX.onpage, technical: null, offpage: null, geo: null, health: null, verdict: null,
      theme: "light", version: "0", vitals: { at: 0, reply: { v: 1, supported: { lcp: false, cls: false } } } }), "text/html");
    const speed = doc.getElementById("offpage").textContent;
    expect(speed).toContain("This browser doesn't expose these measurements.");
    expect(speed).not.toContain("Not measured before this export.");
  });

  it("the first page's path wraps anywhere: 300 characters of a percent-encoded slug have no place to break", () => {
    const long = `/${"%D0%BA".repeat(49)}`;
    const box = card({ ...base(), navPath: long, path: "/now/" });
    const note = [...box.querySelectorAll("p.muted")].find((p) => p.textContent.includes(long));
    expect(note.classList.contains("wrap-anywhere")).toBe(true);
  });
});

/** An answer with the attempt in every text a page decides: id, class, the largest text, its address, the first page's path. */
function hostileReply() {
  return { v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0, navPath: `/${PAYLOAD}`, path: "/now/",
    vis: [{ name: "visible", t: 0 }], shiftCount: 0,
    lcps: [{ t: 300, size: 1, url: "", bytes: 0, el: 0 }, { t: 900, size: 2, url: `https://n1.example.be/${PAYLOAD}.png`, bytes: 0, el: 1 }],
    shifts: [{ t: 400, value: 0.2, recent: false, src: [0, 1] }],
    els: [{ tag: "p", desc: `p#${PAYLOAD}`, text: PAYLOAD, imgDomIndex: -1, lazy: false, fetchpriority: "" },
      { tag: "div", desc: `div.${PAYLOAD}`, text: "", imgDomIndex: -1, lazy: false, fetchpriority: "" }] };
}

describe("page text stays text", () => {
  it("in the card, and in the crosshairs' targets", () => {
    const box = card(hostileReply());
    expect(box.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)).toHaveLength(0);
    expect(box.textContent).toContain(PAYLOAD);
    const targets = [...box.querySelectorAll("button.locate")].map((b) => JSON.parse(b.dataset.highlight).desc);
    expect(targets).toEqual([`div.${PAYLOAD}`, `p#${PAYLOAD}`, `div.${PAYLOAD}`]);
  });
  it("the text of a text LCP too", () => {
    const r = hostileReply();
    r.lcps.pop();
    expect(card(r).textContent).toContain(`Largest element: text "${PAYLOAD}"`);
  });
});

describe("the report's This visit part (first in Speed & keywords)", () => {
  const input = (more) => ({ url: FX.url, onpage: FX.onpage, technical: null, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "0", now: new Date(2026, 11, 9, 9, 30), ...more });
  const report = (more) => new DOMParser().parseFromString(buildHtmlReport(input(more)), "text/html");

  it("with a reading: its rows, and the time of the reading, not of the export", async () => {
    const doc = report({ vitals: { at: new Date(2026, 11, 7, 14, 5).getTime(), reply: await vitalsOf("n1-lcp-image") } });
    const speed = doc.getElementById("offpage");
    expect(speed.querySelector("h2").nextElementSibling.textContent).toBe("Core Web Vitals from this visit");
    const rows = [...speed.querySelectorAll("table")[0].querySelectorAll("tr")].map((tr) => [...tr.children].map(words).join(" "));
    expect(rows[0]).toMatch(/^Largest Contentful Paint \(LCP\) 0\.31 s good Largest element: image hero-1600\.png$/);
    expect(rows[1]).toBe("Cumulative Layout Shift (CLS) 0.00 good Nothing moved.");
    expect(speed.textContent).toContain("Measured by Chrome on 7 December 2026 at 14:05: this visit, on this device, not the real-user data Google uses.");
    expect(speed.textContent).not.toContain("9 December 2026");
  });

  it("without one: not measured before this export", () => {
    const speed = report({}).getElementById("offpage");
    expect(speed.querySelector("h3").textContent).toBe("Core Web Vitals from this visit");
    expect(speed.textContent).toContain("Not measured before this export.");
  });

  it("keeps page text as text", () => {
    const doc = report({ vitals: { at: new Date(2026, 11, 7, 14, 5).getTime(), reply: hostileReply() } });
    expect(doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)).toHaveLength(0);
    expect(doc.getElementById("offpage").textContent).toContain(PAYLOAD);
  });
});
