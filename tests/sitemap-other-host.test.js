// Step 13 of 1.1.0 (X18): a sitemap on another site. The tab can't read it (CORS), so it stays "on another
// site, not checked" until the user allows access to websites; then the extension page reads it, without
// cookies, and the tab never asks for it (notes/design-1.1.0/release-technical.md 2.1 to 2.4, review M7).
// The popup side is in tests/popup-sitemap-other-host.test.js.
import { describe, it, expect } from "vitest";
import * as technical from "../lib/technical.js";
import * as sitemaps from "../lib/sitemap-check.js";
import { collectFindings } from "../lib/findings.js";
import { buildHtmlReport } from "../lib/export.js";
import { JSDOM } from "jsdom";

const PAGE = "https://www.example.com/p";
const OTHER = "https://sitemaps.example.net/example.xml";
const URLSET = (...locs) => `<?xml version="1.0"?><urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join("")}</urlset>`;

/**
 * The tab: same-site files answer, another site's answer is blocked by CORS (status 0), as lib/page-fetch.js
 * reports it. `asked` holds every address the tab was given.
 */
const tab = (files) => {
  const asked = [];
  const fetcher = async (reqs) => reqs.map((r) => {
    asked.push(r.url);
    if (!r.url.startsWith("https://www.example.com/")) return { ok: false, status: 0, url: r.url, error: "Could not connect" };
    const f = files[r.url];
    return f === undefined ? { ok: false, status: 404, url: r.url, headers: {}, text: "" } : { ok: true, status: 200, url: r.url, headers: f.headers || {}, text: f.text ?? f };
  });
  return { asked, fetcher };
};
/** The extension page with access to websites: reads any site. */
const extension = (files) => {
  const asked = [];
  const fetcher = async (reqs) => reqs.map((r) => {
    asked.push(r.url);
    const f = files[r.url];
    return f === undefined ? { ok: false, status: 0, url: r.url, error: "Could not connect" } : { ok: true, status: 200, url: r.url, headers: {}, text: f };
  });
  return { asked, fetcher };
};
const robots = (text) => ({ [PAGE]: "<p>x</p>", "https://www.example.com/robots.txt": { headers: { "content-type": "text/plain" }, text } });
const onpage = { url: PAGE, canonical: PAGE, title: "T", description: "", headings: [], links: { details: [] }, images: [], schema: [] };
const sitemapFinding = (tech) => collectFindings({ onpage, tech }).find((f) => f.id === "sitemap");

describe("the server check: a sitemap on another site", () => {
  it("without access it stays 'on another site, not checked', names the site, and offers access", async () => {
    const t = tab(robots(`Sitemap: ${OTHER}\n`));
    const tech = await technical.analyzeTechnical(PAGE, t.fetcher);
    expect(tech.sitemap).toEqual({ ok: false, status: 0, url: OTHER, unchecked: true, reason: "on another site, not checked", host: "sitemaps.example.net", needsAccess: true });
    expect(sitemapFinding(tech)).toBeUndefined();
  });

  it("with access it is read through the extension page only, never through the tab", async () => {
    const t = tab(robots(`Sitemap: ${OTHER}\n`));
    const e = extension({ [OTHER]: URLSET(PAGE, `${PAGE}2`) });
    const tech = await technical.analyzeTechnical(PAGE, t.fetcher, { crossFetcher: e.fetcher });
    expect(tech.sitemap).toEqual({ ok: true, status: 200, url: OTHER, format: "xml", urlCount: 2, isIndex: false, truncated: false, host: "sitemaps.example.net" });
    expect(t.asked).not.toContain(OTHER);
    expect(e.asked).toEqual([OTHER]);
  });

  it("with access, another site that doesn't answer is a sitemap that failed, as on the page's own site", async () => {
    const t = tab(robots(`Sitemap: ${OTHER}\n`));
    const tech = await technical.analyzeTechnical(PAGE, t.fetcher, { crossFetcher: extension({}).fetcher });
    expect(tech.sitemap).toEqual({ ok: false, status: 0, url: OTHER, reason: "Could not connect", host: "sitemaps.example.net" });
    expect(sitemapFinding(tech)).toMatchObject({ severity: "low", examples: [`${OTHER}: Could not connect`] });
  });

  it("the same host on another scheme names the whole origin", async () => {
    const http = "http://www.example.com/sitemap.xml";
    const tech = await technical.analyzeTechnical(PAGE, tab(robots(`Sitemap: ${http}\n`)).fetcher);
    expect(tech.sitemap).toMatchObject({ unchecked: true, host: "http://www.example.com", needsAccess: true });
  });

  it("the page's own sitemap needs no access and names no host", async () => {
    const t = tab({ ...robots("Sitemap: https://www.example.com/s.xml\n"), "https://www.example.com/s.xml": URLSET(PAGE) });
    const e = extension({});
    const tech = await technical.analyzeTechnical(PAGE, t.fetcher, { crossFetcher: e.fetcher });
    expect(tech.sitemap).toEqual({ ok: true, status: 200, url: "https://www.example.com/s.xml", format: "xml", urlCount: 1, isIndex: false, truncated: false });
    expect(e.asked).toEqual([]);
  });
});

describe("readSitemaps: the popup re-reads only the sitemap after a grant", () => {
  it("reads the sitemaps robots.txt names, as the server check does", async () => {
    const t = tab(robots(""));
    const robotsTxt = { ok: true, status: 200, text: `Sitemap: ${OTHER}\n`, sitemaps: [OTHER] };
    const before = await technical.readSitemaps(PAGE, robotsTxt, t.fetcher);
    expect(before).toMatchObject({ unchecked: true, needsAccess: true });
    const after = await technical.readSitemaps(PAGE, robotsTxt, t.fetcher, { crossFetcher: extension({ [OTHER]: URLSET(PAGE) }).fetcher });
    expect(after).toMatchObject({ ok: true, urlCount: 1, host: "sitemaps.example.net" });
  });

  it("a sitemap that failed on the page's own site still offers access for one on another site", async () => {
    const OWN = "https://www.example.com/old-sitemap.xml";
    const robotsTxt = { ok: true, status: 200, text: "", sitemaps: [OWN, OTHER] };
    const before = await technical.readSitemaps(PAGE, robotsTxt, tab({}).fetcher);
    expect(before).toEqual({ ok: false, status: 404, url: OWN, reason: "HTTP 404", needsAccess: true, accessHost: "sitemaps.example.net" });
    expect(sitemapFinding({ status: 200, sitemap: before })).toMatchObject({ severity: "low" });
    // With access the one on another site is read, and it is valid.
    const after = await technical.readSitemaps(PAGE, robotsTxt, tab({}).fetcher, { crossFetcher: extension({ [OTHER]: URLSET(PAGE) }).fetcher });
    expect(after).toMatchObject({ ok: true, url: OTHER, host: "sitemaps.example.net" });
    expect(after.needsAccess).toBeUndefined();
  });

  it("names the site of a sitemap on another site that failed", async () => {
    const robotsTxt = { ok: true, status: 200, text: "", sitemaps: [OTHER] };
    const ext = async (reqs) => reqs.map((r) => ({ ok: false, status: 404, url: r.url, headers: {}, text: "" }));
    expect(await technical.readSitemaps(PAGE, robotsTxt, tab({}).fetcher, { crossFetcher: ext })).toEqual({ ok: false, status: 404, url: OTHER, reason: "HTTP 404", host: "sitemaps.example.net" });
  });

  it("a sitemap that failed comes before one that isn't a web address (T13)", async () => {
    const robotsTxt = { ok: true, status: 200, text: "", sitemaps: ["ftp://files.example.com/s.xml", "https://www.example.com/gone.xml"] };
    expect(await technical.readSitemaps(PAGE, robotsTxt, tab({}).fetcher)).toMatchObject({ ok: false, status: 404, reason: "HTTP 404" });
  });

  it("falls back to /sitemap.xml when robots.txt names none", async () => {
    const t = tab({ "https://www.example.com/sitemap.xml": URLSET(PAGE) });
    expect(await technical.readSitemaps(PAGE, { ok: false, status: 404, sitemaps: [] }, t.fetcher)).toMatchObject({ ok: true, url: "https://www.example.com/sitemap.xml" });
  });
});

describe("'Is this page in the sitemap?': files on another site", () => {
  const INDEX = "https://www.example.com/sitemap_index.xml";
  const files = { [INDEX]: `<sitemapindex><sitemap><loc>${OTHER}</loc></sitemap></sitemapindex>` };

  it("without access, counts them as unread on another site", async () => {
    const r = await sitemaps.findInSitemaps(PAGE, [INDEX], tab(files).fetcher);
    expect(r).toEqual({ found: false, sitemap: null, filesRead: 2, unread: 1, partial: 0, complete: false, unreadable: false, unreadBy: { otherHost: 1 } });
  });

  it("with access, reads them through the extension page and finds the page", async () => {
    const t = tab(files);
    const e = extension({ [OTHER]: URLSET(PAGE) });
    const r = await sitemaps.findInSitemaps(PAGE, [INDEX], t.fetcher, { crossFetcher: e.fetcher });
    expect(r).toMatchObject({ found: true, sitemap: OTHER, unread: 0, unreadBy: {} });
    expect(t.asked).toEqual([INDEX]);
    expect(e.asked).toEqual([OTHER]);
  });

  it("with access, another site that doesn't answer is unread, but not for want of access", async () => {
    const r = await sitemaps.findInSitemaps(PAGE, [OTHER], tab({}).fetcher, { crossFetcher: extension({}).fetcher });
    expect(r).toMatchObject({ unread: 1, unreadable: true, unreadBy: { noAnswer: 1 } });
  });
});

describe("'Is this page in the sitemap?' counts each unread file by its cause", () => {
  const OWN = "https://www.example.com/s.xml";
  /** A tab that answers each address with the given result (status 0 by default, as a timeout gives). */
  const answers = (by) => async (reqs) => reqs.map((r) => ({ url: r.url, headers: {}, text: "", ...(by[r.url] || { ok: false, status: 0, error: "Timed out" }) }));

  it.each([
    ["the page's own sitemap gives no answer: no answer, not another site", [OWN], {}, { noAnswer: 1 }],
    ["another site answers 404 to the tab: an HTTP error, not another site", [OTHER], { [OTHER]: { ok: false, status: 404 } }, { httpError: 1 }],
    ["the page's own sitemap answers 500", [OWN], { [OWN]: { ok: false, status: 500 } }, { httpError: 1 }],
    ["an HTML page", [OWN], { [OWN]: { ok: true, status: 200, headers: { "content-type": "text/html" }, text: "<!doctype html><html><body>Home</body></html>" } }, { notSitemap: 1 }],
    ["an empty answer", [OWN], { [OWN]: { ok: true, status: 200, text: "" } }, { notSitemap: 1 }],
    ["an address that isn't a web address, never requested", ["ftp://files.example.com/s.xml"], {}, { notWeb: 1 }],
    ["an address that doesn't parse", ["http://[bad/s.xml"], {}, { notWeb: 1 }],
    ["a local-network address, never requested", ["http://192.168.1.1/s.xml"], {}, { local: 1 }],
    ["a sitemap that redirects into the local network", [OWN], { [OWN]: { ok: true, status: 200, url: "http://10.0.0.9/s.xml", text: "<urlset></urlset>" } }, { redirectLocal: 1 }]
  ])("%s", async (_, starts, by, unreadBy) => {
    const r = await sitemaps.findInSitemaps(PAGE, starts, answers(by));
    expect(r).toMatchObject({ found: false, filesRead: 1, unread: 1, unreadable: true, complete: false, unreadBy });
  });

  it("keeps the first HTTP status, for the hint", async () => {
    const r = await sitemaps.findInSitemaps(PAGE, [OWN, "https://www.example.com/t.xml"], answers({ [OWN]: { ok: false, status: 403 }, "https://www.example.com/t.xml": { ok: false, status: 404 } }));
    expect(r).toMatchObject({ unread: 2, unreadBy: { httpError: 2 }, httpStatus: 403 });
  });

  it("an index that names a sitemap with no web address counts it as such, not as another site", async () => {
    const INDEX = "https://www.example.com/sitemap_index.xml";
    const r = await sitemaps.findInSitemaps(PAGE, [INDEX], tab({ [INDEX]: "<sitemapindex><sitemap><loc>ftp://files.example.com/s.xml</loc></sitemap></sitemapindex>" }).fetcher);
    expect(r).toMatchObject({ filesRead: 2, unread: 1, unreadBy: { notWeb: 1 } });
  });

  it("a file cut at 10 MB was read in part: not unread, and the search isn't complete", async () => {
    const r = await sitemaps.findInSitemaps(PAGE, [OWN], answers({ [OWN]: { ok: true, status: 200, truncated: true, text: `<urlset><url><loc>${PAGE}2</loc></url></urlset>` } }));
    expect(r).toEqual({ found: false, sitemap: null, filesRead: 1, unread: 0, partial: 1, complete: false, unreadable: false, unreadBy: {} });
  });
});

describe("the hint under the sitemap check names the cause", () => {
  const unreadable = (unreadBy, over) => ({ found: false, sitemap: null, filesRead: 1, unread: 1, partial: 0, complete: false, unreadable: true, unreadBy, ...over });

  it.each([
    ["on another site", { otherHost: 1 }, {}, "The sitemap is on another site. Needle can read it with access to websites.", true],
    ["compressed", { compressed: 1 }, {}, "The sitemap is compressed, and Needle couldn't unpack it. Open it in a tab to check it.", false],
    ["on the local network", { local: 1 }, {}, "The sitemap is on your local network, which search engines can't reach. Needle doesn't request it from a public page.", false],
    ["redirected into the local network: it was requested", { redirectLocal: 1 }, {}, "The sitemap redirects to your local network, which search engines can't reach. Needle doesn't read the answer.", false],
    ["not a web address", { notWeb: 1 }, {}, "The sitemap's address isn't a web address, so Needle didn't request it.", false],
    ["an HTTP error", { httpError: 1 }, { httpStatus: 404 }, "The sitemap answered with an error (HTTP 404). Open it in a tab to check it.", false],
    ["not a sitemap", { notSitemap: 1 }, {}, "The file at the sitemap's address isn't a sitemap (an HTML page or an empty file, for example). Open it in a tab to check it.", false],
    ["no answer", { noAnswer: 1 }, {}, "The sitemap did not answer. Open it in a tab to check it.", false]
  ])("%s", (_, unreadBy, over, text, offerAccess) => {
    expect(sitemaps.sitemapCheckHint(unreadable(unreadBy, over))).toEqual({ text, offerAccess });
  });

  it("several files, or several causes, are counted", () => {
    expect(sitemaps.sitemapCheckHint(unreadable({ otherHost: 2, compressed: 1, noAnswer: 1 }, { filesRead: 4, unread: 4 }))).toEqual({
      text: "Needle couldn't read 4 sitemap files: 2 on another site, 1 compressed and not unpacked, 1 with no answer. Needle can read the ones on another site with access to websites.",
      offerAccess: true
    });
    expect(sitemaps.sitemapCheckHint(unreadable({ local: 1, redirectLocal: 1, notWeb: 1, httpError: 1, notSitemap: 1 }, { filesRead: 5, unread: 5, httpStatus: 404 }))).toEqual({
      text: "Needle couldn't read 5 sitemap files: 1 on your local network, 1 redirected to your local network, 1 not a web address, 1 with an HTTP error, 1 not a sitemap.", offerAccess: false
    });
    expect(sitemaps.sitemapCheckHint(unreadable({ httpError: 2 }, { filesRead: 2, unread: 2, httpStatus: 404 }))).toEqual({
      text: "Needle couldn't read 2 sitemap files: 2 with an HTTP error.", offerAccess: false
    });
  });

  it("'not listed' mentions sites Needle couldn't read only when there were some, and access would help", () => {
    const notListed = (over) => ({ found: false, sitemap: null, filesRead: 3, unread: 0, partial: 0, complete: true, unreadable: false, unreadBy: {}, ...over });
    expect(sitemaps.sitemapCheckHint(notListed())).toEqual({ text: "Pages you want in Google belong in the sitemap.", offerAccess: false });
    expect(sitemaps.sitemapCheckHint(notListed({ unread: 1, unreadBy: { otherHost: 1 }, complete: false }))).toEqual({
      text: "Pages you want in Google belong in the sitemap. Needle can read sitemaps on another site with access to websites.", offerAccess: true
    });
  });

  it("'not listed' says when a file was read only in part, as one cut at 10 MB is", () => {
    const notListed = (over) => ({ found: false, sitemap: null, filesRead: 1, unread: 0, partial: 1, complete: false, unreadable: false, unreadBy: {}, ...over });
    expect(sitemaps.sitemapCheckHint(notListed())).toEqual({
      text: "Pages you want in Google belong in the sitemap. Needle read only the first 10 MB of one sitemap file, and this page isn't in that part.", offerAccess: false
    });
    expect(sitemaps.sitemapCheckHint(notListed({ filesRead: 3, partial: 2 })).text).toBe(
      "Pages you want in Google belong in the sitemap. Needle read only the first 10 MB of 2 sitemap files, and this page isn't in those parts.");
  });
});

describe("the report names the site of a sitemap on another site", () => {
  /** The report's Sitemap row: its label and its value, as text. */
  const reportRow = (sitemap) => {
    const page = { url: PAGE, title: "A title", description: "", canonical: PAGE, robots: "", lang: "en", headings: [], images: [], schema: [], hreflang: [], links: { details: [] }, og: {} };
    const tech = { status: 200, finalUrl: PAGE, redirected: false, fetchError: null, headers: {},
      robotsTxt: { ok: true, status: 200, text: "", sitemaps: [sitemap.url], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap, raw: null };
    const doc = new JSDOM(buildHtmlReport({ url: PAGE, onpage: page, technical: tech, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null })).window.document;
    const h3 = [...doc.querySelectorAll("h3")].find((h) => h.textContent === "Sitemap");
    const td = h3.nextElementSibling.querySelector("td");
    return { label: h3.nextElementSibling.querySelector("th").textContent, value: td.textContent.replace(/\s+/g, " ").trim(), td };
  };

  it("valid, and failed, on another site", () => {
    expect(reportRow({ ok: true, status: 200, url: OTHER, format: "xml", urlCount: 2, isIndex: false, truncated: false, host: "sitemaps.example.net" }))
      .toMatchObject({ label: "/example.xml", value: "✓ valid on sitemaps.example.net" });
    expect(reportRow({ ok: false, status: 404, url: OTHER, reason: "HTTP 404", host: "sitemaps.example.net" }).value).toBe("! HTTP 404 on sitemaps.example.net");
    expect(reportRow({ ok: true, status: 200, url: "https://www.example.com/s.xml", format: "xml", urlCount: 2, isIndex: false, truncated: false }).value).toBe("✓ valid");
  });

  it("a host name with quotes and '&' stays text", () => {
    const host = `a"b'&c.example`;
    const { value, td } = reportRow({ ok: false, status: 404, url: `https://${host}/s.xml`, reason: "HTTP 404", host });
    expect(value).toBe(`! HTTP 404 on ${host}`);
    expect([...td.querySelectorAll("*")].map((el) => el.className || el.tagName)).toEqual(["tag warn", "SPAN", "muted"]);
  });
});
