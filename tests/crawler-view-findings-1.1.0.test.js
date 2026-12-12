// @vitest-environment jsdom
// Step 7 of 1.1.0, X1 in Fix this first and in the verdict (notes/design-1.1.0/crawler-view.md 2.1, 2.3):
//  - js-content, noindex-js and canonical-js, and the verdict's "Server HTML says noindex", count only when
//    the server sent this page: a 2xx for this address, no bot wall, no redirect, and no refresh at 0 s
//    (the review's M1; ai-verdict review correction 15). Today js-content has no guard at all;
//  - js-content names what is only after JavaScript: headings, links and JSON-LD types, with examples and
//    crosshair targets that align index for index, at most 20 + 20, and at most 5 types named, each cut
//    at 100 characters (M6, m13).
// The server views are read from HTML with jsdom's DOMParser, as the popup reads them with Chrome's.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectFindings } from "../lib/findings.js";
import { computeIndexability } from "../lib/popup-compute.js";
import { displayUrl } from "../lib/popup-helpers.js";

const crawlerLib = () => import("../lib/crawler-view.js");
const NOW = new Date(2026, 11, 12, 12);
const URL_ = "https://www.example.be/nl/fietsen/";
const OTHER = "https://www.example.be/nl/elders/";
const html = (body, head = "") => `<!DOCTYPE html><html><head><title>Fietsen</title>${head}</head><body>${body}</body></html>`;

const onpageOf = (over = {}) => ({
  url: URL_, title: "Fietsen herstellen in Gent, snel en vakkundig", description: "Laat je fiets herstellen in Gent: snel, vakkundig en met een vaste prijs per herstelling.",
  canonical: URL_, robots: "", lang: "nl", viewport: "width=device-width", headings: [{ level: 1, text: "Fietsen" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "Fietsen", image: "https://www.example.be/share.jpg" }, ...over
});
const techOf = (over = {}, raw = {}) => ({ status: 200, finalUrl: URL_, redirected: false, headers: {},
  robotsTxt: { ok: true, status: 200, text: "User-agent: *\nAllow: /\n", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } },
  sitemap: { ok: true }, raw: { robots: "", canonical: "", wordCount: 100, challenge: false, ...raw }, ...over });
const RENDERED = { wordCount: 600, headings: 1, links: 0, schema: 0, htmlLen: 1000 };
const ids = (input) => collectFindings({ now: NOW, ...input }).map((f) => f.id);
const jsContent = (input) => collectFindings({ now: NOW, ...input }).find((f) => f.id === "js-content");
/** A server view of `body`, as the popup builds it after the server check. */
async function viewOf(body, head = "") {
  const { serverView } = await crawlerLib();
  return serverView(html(body, head), URL_);
}

describe("js-content, noindex-js and canonical-js count only when the server sent this page (M1)", () => {
  it("js-content: no finding for a bot wall, a redirect, an error page or an instant refresh", async () => {
    const instant = await viewOf("<p>Even geduld</p>", '<meta http-equiv="refresh" content="0; url=/nl/elders/">');
    const reload = await viewOf("<p>Cookies</p>", '<meta http-equiv="refresh" content="0">');
    const cases = [
      techOf({}, { challenge: true }),
      techOf({ redirected: true, finalUrl: OTHER }),
      techOf({ status: 404 }),
      techOf({}, { view: instant }),
      techOf({}, { view: reload }),
      techOf({ headers: { refresh: "0; url=/nl/elders/" } })
    ];
    for (const tech of cases) expect(ids({ onpage: onpageOf(), tech, rendered: RENDERED })).not.toContain("js-content");
  });

  it("js-content stays for this page, and with a delayed refresh", async () => {
    const delayed = await viewOf("<h1>Fietsen</h1>", '<meta http-equiv="refresh" content="30">');
    expect(ids({ onpage: onpageOf(), tech: techOf(), rendered: RENDERED })).toContain("js-content");
    expect(ids({ onpage: onpageOf(), tech: techOf({}, { view: delayed }), rendered: RENDERED })).toContain("js-content");
  });

  it("noindex-js and canonical-js: not for a page that moves on at once", async () => {
    const instant = await viewOf("<p>Even geduld</p>", '<meta http-equiv="refresh" content="0; url=/nl/elders/">');
    const served = { robots: "noindex", canonical: OTHER };
    expect(ids({ onpage: onpageOf(), tech: techOf({}, served) })).toEqual(expect.arrayContaining(["noindex-js"]));
    expect(collectFindings({ now: NOW, onpage: onpageOf(), tech: techOf({}, served) }).leftOut.map((f) => f.id)).toContain("canonical-js");
    const moved = collectFindings({ now: NOW, onpage: onpageOf(), tech: techOf({}, { ...served, view: instant }) });
    expect(moved.map((f) => f.id)).not.toContain("noindex-js");
    expect([...moved, ...(moved.leftOut || [])].map((f) => f.id)).not.toContain("canonical-js");
    const header = collectFindings({ now: NOW, onpage: onpageOf(), tech: techOf({ headers: { refresh: "0" } }, served) });
    expect([...header, ...(header.leftOut || [])].map((f) => f.id)).not.toContain("noindex-js");
  });

  it("their docs pages say so: a refresh that moves on at once is no page to compare", () => {
    for (const id of ["js-content", "noindex-js", "canonical-js"]) {
      const page = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), `../docs/findings/${id}.md`), "utf8");
      expect(page, id).toMatch(/2xx/);
      expect(page, id).toMatch(/refresh that moves on at once/);
    }
  });

  it("the verdict: no \"Server HTML says noindex\" for a page that moves on at once", async () => {
    const instant = await viewOf("<p>Even geduld</p>", '<meta http-equiv="refresh" content="0; url=/nl/elders/">');
    const said = (tech) => computeIndexability(onpageOf(), tech).issues.some((i) => /^Server HTML says noindex/.test(i.msg));
    expect(said(techOf({}, { robots: "noindex" }))).toBe(true);
    expect(said(techOf({}, { robots: "noindex", view: instant }))).toBe(false);
    expect(said(techOf({ headers: { refresh: "0; url=/nl/elders/" } }, { robots: "noindex" }))).toBe(false);
  });
});

describe("js-content names what is only after JavaScript", () => {
  const FIX = "Render the main content on the server (server-side rendering or pre-rendering).";
  const WHY = "Crawlers that don't run JavaScript miss it. Google says not all bots can run JavaScript, and several AI vendors don't say whether their crawlers do.";

  it("without a server view: today's why, and the new fix", () => {
    expect(jsContent({ onpage: onpageOf(), tech: techOf(), rendered: RENDERED })).toMatchObject({ severity: "medium", area: "Technical", title: "Much of the text needs JavaScript", why: WHY, fix: FIX });
  });

  it("adds the headings, links and JSON-LD types, with examples and targets index for index", async () => {
    const view = await viewOf("<h1>Fietsen</h1>", '<script type="application/ld+json">{"@type":"Organization"}</script>');
    const onpage = onpageOf({
      headings: [{ level: 1, text: "Fietsen" }, { level: 2, text: "Prijzen" }, { level: 3, text: "Levering" }],
      links: { details: [
        { index: 0, href: "https://www.example.be/nl/prijzen/", text: "Prijzen", internal: true },
        { index: 1, href: "https://www.example.be/nl/levering/", text: "", internal: true },
        { index: 2, href: "https://www.example.be/wp-admin/", text: "Dashboard", internal: true, toolbar: true }] },
      schema: [{ type: "Organization", raw: {} }, { type: "Product", raw: {} }]
    });
    const f = jsContent({ onpage, tech: techOf({}, { view }), rendered: RENDERED });
    expect(f.why).toBe(`${WHY} Only after JavaScript: 2 headings, 2 links and JSON-LD types (Product).`);
    expect(f.fix).toBe(FIX);
    expect(f.examples).toEqual(["H2 Prijzen", "H3 Levering", `Link: Prijzen (${displayUrl("https://www.example.be/nl/prijzen/")})`, `Link: ${displayUrl("https://www.example.be/nl/levering/")}`]);
    expect(f.targets).toEqual([
      { kind: "heading", index: 1, level: 2, text: "Prijzen" }, { kind: "heading", index: 2, level: 3, text: "Levering" },
      { kind: "link", index: 0, href: "https://www.example.be/nl/prijzen/" }, { kind: "link", index: 1, href: "https://www.example.be/nl/levering/" }]);
  });

  it("names one kind alone, and nothing when the lists match", async () => {
    const view = await viewOf("<h1>Fietsen</h1>");
    const one = jsContent({ onpage: onpageOf({ headings: [{ level: 1, text: "Fietsen" }, { level: 2, text: "Prijzen" }] }), tech: techOf({}, { view }), rendered: RENDERED });
    expect(one.why).toBe(`${WHY} Only after JavaScript: 1 heading.`);
    const none = jsContent({ onpage: onpageOf(), tech: techOf({}, { view }), rendered: RENDERED });
    expect(none.why).toBe(WHY);
    expect(none.examples).toBeUndefined();
    expect(none.targets).toBeUndefined();
  });

  it("keeps at most 20 headings and 20 links as examples, and names at most 5 types, each cut at 100 characters (M6)", async () => {
    const view = await viewOf("<h1>Fietsen</h1>");
    const long = `Huge${"<".repeat(1024 * 1024)}`;
    const onpage = onpageOf({
      headings: [{ level: 1, text: "Fietsen" }, ...Array.from({ length: 25 }, (_, i) => ({ level: 2, text: `Kop ${i}` }))],
      links: { details: Array.from({ length: 25 }, (_, i) => ({ index: i, href: `https://www.example.be/p/${i}/`, text: `P${i}`, internal: true })) },
      schema: [long, "A", "B", "C", "D", "E", "F"].map((type) => ({ type, raw: {} }))
    });
    const f = jsContent({ onpage, tech: techOf({}, { view }), rendered: RENDERED });
    expect(f.examples).toHaveLength(40);
    expect(f.targets).toHaveLength(40);
    expect(f.targets.slice(0, 20).every((t) => t.kind === "heading")).toBe(true);
    expect(f.targets.slice(20).every((t) => t.kind === "link")).toBe(true);
    f.targets.forEach((t, i) => { if (t.kind === "heading") expect(f.examples[i]).toBe(`H${t.level} ${t.text}`); });
    expect(f.why).toBe(`${WHY} Only after JavaScript: 25 headings, 25 links and JSON-LD types (${long.slice(0, 100)}, A, B, C, D and 2 more).`);
    expect(f.why.length).toBeLessThan(500);
  });

  it("cuts a link's address in the examples: content.js caps its text, not its href (M6)", async () => {
    const view = await viewOf("<h1>Fietsen</h1>");
    const huge = `https://www.example.be/zoek/?q=${"a".repeat(1024 * 1024)}`;
    const onpage = onpageOf({ links: { details: [
      { index: 0, href: huge, text: "Zoeken", internal: true },
      { index: 1, href: `${huge}&p=2`, text: "", internal: true }] } });
    const f = jsContent({ onpage, tech: techOf({}, { view }), rendered: RENDERED });
    expect(f.examples).toHaveLength(2);
    for (const e of f.examples) expect(e.length).toBeLessThan(320);
  });

  it("a why that names a long type wraps in Fix this first: no sideways scrolling at 320 px", () => {
    const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../popup.css"), "utf8");
    expect(css).toMatch(/(^|\n)\.finding details\.sub p\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it("says nothing of lists that weren't compared", async () => {
    const { serverView } = await crawlerLib();
    const view = serverView(html("<h1>Fietsen</h1>"), URL_, { truncated: true });
    const f = jsContent({ onpage: onpageOf({ headings: [{ level: 1, text: "Fietsen" }, { level: 2, text: "Footer" }] }), tech: techOf({}, { view }), rendered: RENDERED });
    expect(f.why).toBe(WHY);
  });
});
