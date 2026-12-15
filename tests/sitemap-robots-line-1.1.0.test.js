// Final check of 1.1.0, QB-1: a robots.txt Sitemap line that isn't a full address ("Sitemap: /sitemap.xml",
// "Sitemap: sitemap_index.xml") or isn't an address at all was dropped without a word. Needle then said
// "/sitemap.xml: not found" without requesting it, and advised "Publish /sitemap.xml and list it in robots.txt",
// which the site had done. Google reads only full addresses there: "It must be a fully qualified URL, including
// the protocol and host" (How Google interprets the robots.txt specification). The line is now shown as written,
// as not usable, with the reason, in the Technical tab, Fix this first and the report; Needle requests nothing more.
// "Is this page in the sitemap?" reads such a line from the site's root, as robots.txt names it, not from the page.
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import * as technical from "../lib/technical.js";
import { findInSitemaps } from "../lib/sitemap-check.js";
import { collectFindings } from "../lib/findings.js";
import { buildHtmlReport } from "../lib/export.js";

const ORIGIN = "https://www.example.com";
const PAGE = `${ORIGIN}/blog/post`;
const URLSET = (...locs) => `<?xml version="1.0"?><urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join("")}</urlset>`;

/** The tab's fetcher: the files the site serves, a 404 for the rest; `asked` holds every address requested. */
const site = (files) => {
  const asked = [];
  const fetcher = async (reqs) => reqs.map((r) => {
    asked.push(r.url);
    const f = files[r.url];
    return f === undefined ? { ok: false, status: 404, url: r.url, headers: {}, text: "" } : { ok: true, status: 200, url: r.url, headers: {}, text: f };
  });
  return { asked, fetcher };
};
// The site does serve a valid sitemap at the root and a sitemap index.
const FILES = { [`${ORIGIN}/sitemap.xml`]: URLSET(PAGE), [`${ORIGIN}/sitemap_index.xml`]: URLSET(PAGE), [`${ORIGIN}/news.xml`]: URLSET(PAGE) };
const read = async (lines, pageUrl = PAGE) => {
  const s = site(FILES);
  const r = await technical.readSitemaps(pageUrl, { ok: true, status: 200, text: "", sitemaps: lines }, s.fetcher);
  return { r, asked: s.asked };
};
const onpage = { url: PAGE, canonical: PAGE, title: "T", description: "", headings: [], links: { details: [] }, images: [], schema: [] };
const sitemapFinding = (sitemap) => collectFindings({ onpage, tech: { status: 200, sitemap } }).find((f) => f.id === "sitemap");

describe("readSitemaps: a Sitemap line that isn't a full address", () => {
  it("a path on the site: shown as written, not usable, with the address it names, and not requested", async () => {
    for (const [line, url] of [["/sitemap.xml", `${ORIGIN}/sitemap.xml`], ["sitemap_index.xml", `${ORIGIN}/sitemap_index.xml`], ["//www.example.com/sitemap.xml", `${ORIGIN}/sitemap.xml`]]) {
      const { r, asked } = await read([line]);
      expect(r, line).toEqual({ ok: false, status: 0, url, line, reason: "not a full address in robots.txt" });
      expect(asked, line).toEqual([]);
    }
  });

  it("no address at all: shown as written, not usable", async () => {
    for (const line of ["https://exa mple.com/sitemap.xml", "https://www.example.com:99999/sitemap.xml"]) {
      const { r, asked } = await read([line]);
      expect(r, line).toEqual({ ok: false, status: 0, line, reason: "not a valid address in robots.txt" });
      expect(asked, line).toEqual([]);
    }
  });

  it("a long line is cut, so the row never holds the whole of it", async () => {
    const line = `/${"a".repeat(5000)}.xml`;
    const { r } = await read([line]);
    expect(Array.from(r.line)).toHaveLength(200);
    expect(r.line.endsWith("…")).toBe(true);
  });

  it("a full address that works still wins, and one that fails is named first", async () => {
    expect((await read(["/sitemap.xml", `${ORIGIN}/news.xml`])).r).toMatchObject({ ok: true, url: `${ORIGIN}/news.xml` });
    expect((await read(["/sitemap.xml", `${ORIGIN}/gone.xml`])).r).toEqual({ ok: false, status: 404, url: `${ORIGIN}/gone.xml`, reason: "HTTP 404" });
  });

  it("without a Sitemap line, /sitemap.xml is read as before", async () => {
    const s = site(FILES);
    const r = await technical.readSitemaps(PAGE, { ok: true, status: 200, text: "", sitemaps: [] }, s.fetcher);
    expect(r).toMatchObject({ ok: true, url: `${ORIGIN}/sitemap.xml` });
  });

  it("through the server check: the robots.txt line as the site wrote it", async () => {
    const s = site({ ...FILES, [PAGE]: "<p>x</p>", [`${ORIGIN}/robots.txt`]: "User-agent: *\nDisallow:\n\nSitemap: /sitemap.xml\n" });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toEqual({ ok: false, status: 0, url: `${ORIGIN}/sitemap.xml`, line: "/sitemap.xml", reason: "not a full address in robots.txt" });
    expect(s.asked).not.toContain(`${ORIGIN}/sitemap.xml`);
  });
});

describe("Fix this first and the report say what is wrong with the line", () => {
  it("the finding names the line and asks for the full address, never to publish /sitemap.xml", async () => {
    const { r } = await read(["/sitemap.xml"]);
    const f = sitemapFinding(r);
    expect(f.examples).toEqual(["/sitemap.xml: not a full address in robots.txt"]);
    expect(f.fix).toContain("full address");
    expect(f.fix).not.toContain("Publish /sitemap.xml");
    const bad = sitemapFinding((await read(["https://exa mple.com/sitemap.xml"])).r);
    expect(bad.examples).toEqual(["https://exa mple.com/sitemap.xml: not a valid address in robots.txt"]);
    expect(bad.fix).toBe(f.fix);
  });

  // Merged review R-5: the line went into Needle's own sentence as written, so a U+202E in it turned ": not a full
  // address in robots.txt" around in Fix this first, the report and the copied text, and control characters stayed
  // in. Its hidden characters are now shown escaped, as displayUrl shows them in an address.
  it("a line with a direction mark or control characters: they are shown escaped, so Needle's words after it read as written", async () => {
    const cases = [
      ["/sitemap‮.xml", "/sitemap%E2%80%AE.xml", "not a full address in robots.txt"],
      ["/\u0000\u0007sitemap​.xml", "/%00%07sitemap%E2%80%8B.xml", "not a full address in robots.txt"],
      ["https://www.example.com:99999/⁧sitemap.xml", "https://www.example.com:99999/%E2%81%A7sitemap.xml", "not a valid address in robots.txt"]
    ];
    for (const [written, shown, reason] of cases) {
      const { r, asked } = await read([written]);
      expect(r.line, shown).toBe(shown);
      expect(asked, shown).toEqual([]);
      const [example] = sitemapFinding(r).examples;
      expect(example).toBe(`${shown}: ${reason}`);
      expect(example).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    }
    // From robots.txt, through the server check.
    const s = site({ ...FILES, [PAGE]: "<p>x</p>", [`${ORIGIN}/robots.txt`]: "User-agent: *\nDisallow:\n\nSitemap: /sitemap‮.xml\n" });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toMatchObject({ line: "/sitemap%E2%80%AE.xml", reason: "not a full address in robots.txt" });
  });

  /** The report's Sitemap row: its label and its value, as text. */
  const reportRow = (sitemap, lines) => {
    const page = { url: PAGE, title: "A title", description: "", canonical: PAGE, robots: "", lang: "en", headings: [], images: [], schema: [], hreflang: [], links: { details: [] }, og: {} };
    const tech = { status: 200, finalUrl: PAGE, redirected: false, fetchError: null, headers: {},
      robotsTxt: { ok: true, status: 200, text: "", sitemaps: lines, pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap, raw: null };
    const doc = new JSDOM(buildHtmlReport({ url: PAGE, onpage: page, technical: tech, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null })).window.document;
    const h3 = [...doc.querySelectorAll("h3")].find((h) => h.textContent === "Sitemap");
    const row = h3.nextElementSibling;
    return { label: row.querySelector("th").textContent, value: row.querySelector("td").textContent.replace(/\s+/g, " ").trim(), doc };
  };

  it("the report's row: the line as written and why it can't be used", async () => {
    expect(reportRow((await read(["sitemap_index.xml"])).r, ["sitemap_index.xml"])).toMatchObject({ label: "sitemap_index.xml", value: "! not a full address in robots.txt" });
    const hostile = `<img src=x onerror=1 data-needle-xss>`;
    const { label, value, doc } = reportRow((await read([hostile])).r, [hostile]);
    expect([label, value]).toEqual([hostile, "! not a full address in robots.txt"]);
    expect(doc.querySelectorAll("[data-needle-xss]")).toHaveLength(0);
  });
});

describe("Is this page in the sitemap? reads a relative line from the site's root, as robots.txt names it", () => {
  it("sitemap.xml on a page under /blog/ is the root's /sitemap.xml, not /blog/sitemap.xml", async () => {
    const s = site(FILES);
    const r = await findInSitemaps(PAGE, ["sitemap.xml"], s.fetcher);
    expect(s.asked[0]).toBe(`${ORIGIN}/sitemap.xml`);
    expect(r).toMatchObject({ found: true, sitemap: `${ORIGIN}/sitemap.xml` });
  });
});
