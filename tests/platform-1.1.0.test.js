// Step 8 of 1.1.0, N4's first step (notes/design-1.1.0/crawler-view.md 4, trimmed by its review: generator
// tags only, no AMP split), and X5's rows as the popup draws them. content.js reads every generator tag the
// page names itself with, capped (PLAN: at most 10, each cut at 100 code points), and no longer the uncut
// single `generator`. The Technical tab's Platform card shows them as information, never scored; the
// Server answer card's refresh rows draw an address as text. Through the real content.js
// (tests/helpers/content-harness.js); the view modules are loaded inside each test, so on a tree without
// them each test fails on its own.
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { analyze, html } from "./helpers/content-harness.js";
import { computeHealthScore } from "../lib/popup-compute.js";
import { collectFindings } from "../lib/findings.js";

// Computed paths: on a tree without the modules, only the tests that load them fail.
const view = (name) => import(/* @vite-ignore */ new URL(`../lib/views/${name}.js`, import.meta.url).href);
const platformView = () => view("platform");
const refreshView = () => view("refresh");
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const URL_ = "https://www.example.be/nl/fietsen/";
const gen = (content) => `<meta name="generator" content="${content.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}">`;
const { document } = new JSDOM("").window;
const parse = (markup) => { const el = document.createElement("div"); el.innerHTML = markup; return el; };
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

describe("content.js reads the page's generator tags (the spec's tests 37 and 39)", () => {
  it("lists every generator tag in order, as the page names itself, with spaces collapsed", async () => {
    const res = await analyze(html("<h1>Fietsen</h1>", `${gen("WordPress 6.7.1")}<META NAME="Generator" CONTENT="WooCommerce  9.4.2\n">${gen("")}<meta name="generator">${gen("Site Kit by Google 1.140.0")}`));
    expect(res.generators).toEqual(["WordPress 6.7.1", "WooCommerce 9.4.2", "Site Kit by Google 1.140.0"]);
  });

  it("is an empty list when the page names none", async () => {
    expect((await analyze(html("<h1>Fietsen</h1>"))).generators).toEqual([]);
  });

  it("keeps at most 10 tags, each cut at 100 code points; a megabyte-long one is cut, not copied whole", async () => {
    const tags = Array.from({ length: 14 }, (_, i) => gen(`Plugin ${i + 1}`)).join("");
    expect((await analyze(html("", tags))).generators).toEqual(Array.from({ length: 10 }, (_, i) => `Plugin ${i + 1}`));
    // Empty tags (some themes print one per plugin) don't count toward the 10.
    const afterEmpty = `${gen("").repeat(5)}${gen(" ").repeat(2)}${tags}`;
    expect((await analyze(html("", afterEmpty))).generators).toEqual(Array.from({ length: 10 }, (_, i) => `Plugin ${i + 1}`));
    const huge = `${"😀".repeat(150)}${"x".repeat(1024 * 1024)}`;
    const [cut] = (await analyze(html("", gen(huge)))).generators;
    expect(Array.from(cut)).toHaveLength(100);
    expect(cut).toBe("😀".repeat(100));
  });

  it("keeps an HTML payload as a string", async () => {
    expect((await analyze(html("", gen(PAYLOAD)))).generators).toEqual([PAYLOAD]);
  });

  it("no longer sends the old, uncut `generator` field", async () => {
    const res = await analyze(html("", gen("WordPress 6.7.1")));
    expect(Object.hasOwn(res, "generator")).toBe(false);
  });
});

describe("the Platform card (lib/views/platform.js): information only (the spec's tests 40-42)", () => {
  it("shows one tag as text, several as a list, and a muted none without any", async () => {
    const { platformCardHtml } = await platformView();
    const one = parse(platformCardHtml({ generators: ["WordPress 6.7.1"] }));
    const card = one.querySelector("#platform-card");
    expect(card.querySelector("h2").textContent).toBe("Platform");
    expect(card.querySelector("p.muted").textContent).toBe("As the page names itself in its own tags.");
    expect(card.querySelector(".row .k").textContent).toBe("Generator tag");
    expect(card.querySelector(".row .v bdi").textContent).toBe("WordPress 6.7.1");
    // One tag is a value, not a list of one.
    expect(card.querySelector(".row .v ul, .row .v li")).toBeNull();
    expect(card.querySelector(".row .v").firstElementChild.tagName).toBe("BDI");
    const several = parse(platformCardHtml({ generators: ["WordPress 6.7.1", "WooCommerce 9.4.2"] }));
    expect(several.querySelector(".row .k").textContent).toBe("Generator tags");
    expect([...several.querySelectorAll(".row .v li")].map((li) => li.textContent)).toEqual(["WordPress 6.7.1", "WooCommerce 9.4.2"]);
    for (const onpage of [{ generators: [] }, {}]) {
      const none = parse(platformCardHtml(onpage)).querySelector(".row .v .muted");
      expect(none.textContent).toBe("none");
    }
  });

  it("draws hostile tags as text", async () => {
    const { platformCardHtml } = await platformView();
    const el = parse(platformCardHtml({ generators: [PAYLOAD, `${PAYLOAD}2`] }));
    expect(injected(el)).toEqual([]);
    expect(el.textContent).toContain(PAYLOAD);
  });

  it("changes neither the checklist score nor Fix this first", () => {
    const onpage = { url: URL_, title: "Fietsen in Gent: herstel en onderhoud", headings: [{ level: 1, text: "Fietsen" }], images: [], links: { details: [] }, schema: [], hreflang: [] };
    const tech = { status: 200, finalUrl: URL_, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true } } };
    const now = new Date(2026, 11, 12, 12);
    const withTags = { ...onpage, generators: ["WordPress 6.7.1", "WooCommerce 9.4.2"] };
    expect(computeHealthScore(withTags, tech)).toEqual(computeHealthScore(onpage, tech));
    expect(collectFindings({ onpage: withTags, tech, now })).toEqual(collectFindings({ onpage, tech, now }));
  });
});

describe("the Server answer card's refresh rows (lib/views/refresh.js)", () => {
  const tech = (headers, view) => ({ status: 200, finalUrl: URL_, redirected: false, headers, raw: { robots: "", challenge: false, view: { refresh: null, refreshNoscript: null, ...view } } });
  const rowsOf = (el) => Object.fromEntries([...el.querySelectorAll(".row")].map((r) => [r.querySelector(".k").textContent, r.querySelector(".v")]));

  it("draws each row as a label, a status word with its symbol, and the address", async () => {
    const { refreshRowsHtml } = await refreshView();
    const el = parse(refreshRowsHtml(tech({}, { refresh: { delay: 0, url: "https://www.example.be/nl/elders/", self: false } })));
    const meta = rowsOf(el)["Meta refresh"];
    expect(meta.querySelector(".tag.bad").textContent).toBe("✗redirects at once");
    expect(meta.textContent).toBe("✗redirects at once to https://www.example.be/nl/elders/");
    expect(meta.querySelector(".mono").textContent).toBe("https://www.example.be/nl/elders/");
    expect(el.querySelector("#server-refresh-meta")).not.toBeNull();
    // Punycode and percent escapes are shown as people read them.
    const idn = parse(refreshRowsHtml(tech({}, { refresh: { delay: 5, url: "https://xn--caf-dma.example/men%C3%BC/", self: false } })));
    expect(rowsOf(idn)["Meta refresh"].querySelector(".mono").textContent).toBe("https://café.example/menü/");
  });

  it("draws the header row first, and the row of the refresh Chrome doesn't run as ignored, muted", async () => {
    const { refreshRowsHtml } = await refreshView();
    const el = parse(refreshRowsHtml(tech({ refresh: "30" }, { refresh: { delay: 60, url: URL_, self: true } })));
    expect([...el.querySelectorAll(".row .k")].map((k) => k.textContent)).toEqual(["Refresh header", "Meta refresh"]);
    expect(rowsOf(el)["Refresh header"].querySelector(".tag.warn").textContent).toBe("!reloads every 30 s");
    expect(rowsOf(el)["Meta refresh"].querySelector(".muted").textContent).toBe("ignored: Chrome follows the Refresh header, which comes sooner");
    const meta = parse(refreshRowsHtml(tech({ refresh: "30" }, { refresh: { delay: 0, url: URL_, self: true } })));
    expect([...meta.querySelectorAll(".row .k")].map((k) => k.textContent)).toEqual(["Refresh header", "Meta refresh"]);
    expect(rowsOf(meta)["Refresh header"].querySelector(".muted").textContent).toBe("ignored: Chrome follows the meta refresh, which comes sooner");
    expect(rowsOf(meta)["Meta refresh"].querySelector(".tag.warn").textContent).toBe("!reloads at once");
  });

  it("draws a hostile address as text, also a <noscript> one with its hint", async () => {
    const { refreshRowsHtml } = await refreshView();
    const target = `x:"'><b/${MARK}>`;
    for (const view of [{ refresh: { delay: 5, url: target, self: false } }, { refreshNoscript: { delay: 0, url: target, self: false } }]) {
      const el = parse(refreshRowsHtml(tech({}, view)));
      expect(injected(el)).toEqual([]);
      expect(el.querySelector("#server-refresh-meta").textContent).toContain(target);
    }
    const hint = parse(refreshRowsHtml(tech({}, { refreshNoscript: { delay: 0, url: target, self: false } }))).querySelector(".hint");
    expect(hint.textContent).toBe("Browsers that run JavaScript ignore it; crawlers that don't may follow it.");
  });
});
