// The browser round of 1.1.0, part 2 (F2 to F4), in lib/:
//  - F2: the list of pages follows redirects, so it never learns a redirect's own code. A row that redirected
//    names where it ends and what that page answers, never "(200)" as if it were the redirect's code; the CSV's
//    Status code is 3xx for it, and Final status code is the answer it ended on.
//  - F3: one Markdown escaper (mdText) for the list of pages, Compare and the release check: page text adds no
//    table break, HTML, link, emphasis, code or strikethrough, and a bare address stays plain text.
//  - F4: "Is this page in the sitemap?" stops after 15 sitemap files. Then it says how many more are listed and
//    never "not listed": the page may be in one it didn't read.
import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { checkUrlList, rowCells } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { buildUrlListCsv, buildUrlListMd, buildCompareMd } from "../lib/compare-export.js";
import { buildReleaseMd } from "../lib/release.js";
import * as helpers from "../lib/popup-helpers.js";
import * as sitemaps from "../lib/sitemap-check.js";

const SITE = "https://www.example.com";
const AT = new Date(2027, 0, 10, 12);
const NONE = { dupTitles: [], dupDescs: [], lowText: [], notLoaded: [] };
let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });

/** An RFC 4180 reader for the tests: quoted cells, "" for a quote. */
function readCsv(text) {
  const lines = [];
  let line = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { line.push(cell); cell = ""; } else if (c === "\r" && text[i + 1] === "\n") { line.push(cell); lines.push(line); line = []; cell = ""; i++; } else cell += c;
  }
  line.push(cell);
  lines.push(line);
  return lines;
}

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const page = (p, title) => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="A description of this page, long enough to be shown whole in results, for ${p}.">
  <meta name="viewport" content="width=device-width"><link rel="canonical" href="${SITE}${p}"><meta property="og:image" content="${SITE}/i.png"></head><body><h1>Heading ${p}</h1><p>${words(200)}</p></body></html>`;
const answer = (url, text, { status = 200, finalUrl = url, state } = {}) => ({ ok: status < 400, status, url: finalUrl, redirected: finalUrl !== url,
  text, truncated: false, ms: 1, headers: { "content-type": "text/html" }, ...(state && { state }) });
const list = (pages, more = {}) => checkUrlList(Object.keys(pages), {
  fetchPage: async (u) => pages[u],
  fetchRobots: async (o) => ({ ok: true, status: 200, url: `${o}/robots.txt`, redirected: false, text: "User-agent: *\nDisallow:\n", truncated: false, ms: 1, headers: { "content-type": "text/plain" } }),
  parse: (h, u) => serverOnpage(h, u, Parser), measure: {}, at: AT, pause: () => Promise.resolve(), ...more
});

describe("F2: a row that redirected never gives the final page's code as its own", () => {
  let res;
  beforeAll(async () => {
    res = await list({
      [`${SITE}/a`]: answer(`${SITE}/a`, page("/a", "Page A, which answers itself")),
      [`${SITE}/old`]: answer(`${SITE}/old`, page("/new", "The new page"), { finalUrl: `${SITE}/new` }),
      [`${SITE}/moved`]: answer(`${SITE}/moved`, "", { status: 404, finalUrl: `${SITE}/gone` }),
      [`${SITE}/missing`]: answer(`${SITE}/missing`, "", { status: 404 }),
      [`${SITE}/shop`]: answer(`${SITE}/shop`, "", { finalUrl: "https://shop.example.net/x", state: "other-site" })
    });
  });

  it("the Status cell names where it ends and what that page answers", () => {
    const [a, old, moved, missing, shop] = res.rows;
    expect(rowCells(a, NONE).status).toEqual(["OK (200)", "good"]);
    expect(rowCells(old, NONE).status).toEqual(["Redirects to /new, which answers 200", "warn"]);
    expect(rowCells(moved, NONE).status).toEqual(["Redirects to /gone, which answers 404", "bad"]);
    expect(rowCells(missing, NONE).status).toEqual(["Error (404)", "bad"]);
    expect(rowCells(shop, NONE).status).toEqual(["Redirects to another site (shop.example.net)", "warn"]);
    expect(res.rows.map((r) => r.redirected)).toEqual([false, true, true, false, true]);
  });

  it("CSV: Status code is 3xx for an address that redirected, and Final status code is the answer it ended on", () => {
    const [head, ...rows] = readCsv(buildUrlListCsv(res));
    expect(head.slice(0, 5)).toEqual(["Page URL", "Final URL", "Status code", "Final status code", "Status"]);
    const at = (r) => Object.fromEntries(head.map((h, i) => [h, r[i]]));
    expect(rows.map(at).map((r) => [r["Page URL"], r["Final URL"], r["Status code"], r["Final status code"], r.Status])).toEqual([
      [`${SITE}/a`, `${SITE}/a`, "200", "200", "OK (200)"],
      [`${SITE}/old`, `${SITE}/new`, "3xx", "200", "Redirects to /new, which answers 200"],
      [`${SITE}/moved`, `${SITE}/gone`, "3xx", "404", "Redirects to /gone, which answers 404"],
      [`${SITE}/missing`, `${SITE}/missing`, "404", "404", "Error (404)"],
      [`${SITE}/shop`, "https://shop.example.net/x", "3xx", "200", "Redirects to another site (shop.example.net)"]
    ]);
    // Every line has as many cells as the header.
    expect(rows.every((r) => r.length === head.length)).toBe(true);
  });

  it("a redirect into the local network keeps where it went, not what the device there answered (as the link check)", async () => {
    const r = await list({ [`${SITE}/router`]: answer(`${SITE}/router`, "", { finalUrl: "http://192.168.1.1/admin", state: "local-redirect" }) });
    expect(r.rows[0]).toMatchObject({ state: "local-redirect", status: 0, redirected: true, finalUrl: "http://192.168.1.1/admin" });
    const [head, line] = readCsv(buildUrlListCsv(r));
    expect(line.slice(0, 5)).toEqual([`${SITE}/router`, "http://192.168.1.1/admin", "3xx", "", "Redirects to a local address"]);
    expect(head).toHaveLength(line.length);
  });

  it("Markdown: the table's Status says the same", () => {
    const md = buildUrlListMd(res, { host: "www.example.com" });
    expect(md).toContain("| /old | Redirects to /new, which answers 200 |");
    expect(md).toContain("| /moved | Redirects to /gone, which answers 404 |");
    expect(md).not.toMatch(/\(200\)[^\n]*\/new|Redirects to \/new \(/);
  });
});

describe("F3: one Markdown escaper for the list of pages, Compare and the release check", () => {
  const HOSTILE = "Page A | pipe <img src=/u1/title.png> [x](y) **star** _under_ `tick` ~~gone~~ back\\slash https://evil.example/x <https://evil.example/y> HTTP://evil.example/z www.evil.example/w ftp://evil.example/v\nnext line";
  const ESCAPED = "Page A \\| pipe &lt;img src=/u1/title.png> \\[x\\](y) \\*\\*star\\*\\* \\_under\\_ \\`tick\\` \\~\\~gone\\~\\~ back\\\\slash https\\://evil.example/x &lt;https\\://evil.example/y> HTTP\\://evil.example/z www\\.evil.example/w ftp\\://evil.example/v next line";
  // A bare address GitHub-flavoured Markdown would turn into a link: a scheme right before "://", or "www." .
  const LIVE_LINK = /(?:https?|ftp):\/\/|(?:^|[^\\\w])www\./i;

  it("mdText escapes Markdown's characters, keeps HTML out, joins lines and breaks bare addresses", () => {
    expect(typeof helpers.mdText).toBe("function");
    expect(helpers.mdText(HOSTILE)).toBe(ESCAPED);
    expect(helpers.mdText(null)).toBe("");
    expect(helpers.mdText(42)).toBe("42");
    expect(helpers.mdText(HOSTILE)).not.toMatch(LIVE_LINK);
  });

  it("the list of pages: a hostile title is plain text in its table cell, and every table line keeps 8 real pipes", async () => {
    const res = await list({
      [`${SITE}/a`]: answer(`${SITE}/a`, page("/a", HOSTILE.replace("\n", " ").replace(/</g, "&lt;"))),
      [`${SITE}/b`]: answer(`${SITE}/b`, page("/b", "A plain title for the second page"))
    });
    const md = buildUrlListMd(res, { host: "www.example.com" });
    const row = md.split("\n").find((l) => l.startsWith("| /a |"));
    expect(row).toContain("\\*\\*star\\*\\* \\_under\\_ \\`tick\\` \\~\\~gone\\~\\~ back\\\\slash https\\://evil.example/x &lt;https\\://evil.example/y>");
    for (const l of md.split("\n").filter((x) => x.startsWith("| "))) expect(l.match(/(?<!\\)\|/g)).toHaveLength(8);
    expect(md).not.toMatch(LIVE_LINK);
    expect(md).not.toMatch(/<img/);
  });

  it("Compare's Markdown uses the same escaper", () => {
    const source = (isMe, title, url) => ({ isMe, label: isMe ? "You" : "Comp 1",
      data: { url, title, description: "", h1s: [title], h1Count: 1, h2Count: 0, h3Count: 0, wordCount: 10, links: 0, images: 0, imagesWithoutAlt: 0, schemaTypes: [] } });
    const md = buildCompareMd([source(true, "Shoes", "https://www.example.be/"), source(false, HOSTILE, "https://rival.example/")], null, "");
    expect(md).toContain(ESCAPED);
    expect(md).not.toMatch(LIVE_LINK);
  });

  it("the release check's Markdown uses the same escaper", () => {
    const m = { path: "/a_b/", liveHost: "www.example.com", stagingHost: "staging.example.com", verdict: { text: "1 SEO field differs" },
      trouble: [], leaks: [{ title: "Live's canonical points at staging", values: ["https://staging.example.com/x"], fix: "Make the canonical name the live address." }],
      rows: [{ label: "Title", live: HOSTILE, staging: "Staging title", state: "differs" }] };
    const md = buildReleaseMd(m, { date: AT });
    expect(md.split("\n").find((l) => l.startsWith("| Title |"))).toBe(`| Title | ${ESCAPED} | Staging title | differs |`);
    expect(md).toContain("1. Live's canonical points at staging: https\\://staging.example.com/x. Fix: Make the canonical name the live address.");
    expect(md).not.toMatch(LIVE_LINK);
  });
});

describe("F4: Needle's limit of 15 sitemap files", () => {
  const index = (n) => `<sitemapindex>${Array.from({ length: n }, (_, i) => `<sitemap><loc>${SITE}/s${i + 1}.xml</loc></sitemap>`).join("")}</sitemapindex>`;
  const urlset = `<urlset><url><loc>${SITE}/other/</loc></url></urlset>`;
  /** An index of n sitemap files; s1.xml answers 404 (as heise.de's own did), the others list another page. */
  const fetcherFor = (files) => async (reqs) => reqs.map((r) => {
    const text = files[r.url];
    return text == null ? { ok: false, status: 404 } : { ok: true, status: 200, text, headers: { "content-type": "application/xml" } };
  });
  const files = (n) => ({ [`${SITE}/index.xml`]: index(n), ...Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [`${SITE}/s${i + 2}.xml`, urlset])) });

  it("findInSitemaps says how many listed files it didn't read, and the search is not complete", async () => {
    const r = await sitemaps.findInSitemaps(`${SITE}/p`, [`${SITE}/index.xml`], fetcherFor(files(20)));
    expect(r).toMatchObject({ found: false, filesRead: 15, unread: 1, partial: 0, skipped: 6, complete: false, unreadable: false });
  });

  it("a file listed twice counts once, and one already read isn't left over: then the search is complete", async () => {
    const twice = { [`${SITE}/index.xml`]: `<sitemapindex><sitemap><loc>${SITE}/s1.xml</loc></sitemap><sitemap><loc>${SITE}/s1.xml</loc></sitemap></sitemapindex>`, [`${SITE}/s1.xml`]: urlset };
    const r = await sitemaps.findInSitemaps(`${SITE}/p`, [`${SITE}/index.xml`], fetcherFor(twice), { maxFiles: 2 });
    expect(r).toMatchObject({ found: false, filesRead: 2, complete: true });
    expect(r.skipped).toBeUndefined();
  });

  it("the result line: 'not found in the first 15 sitemap files', how many more weren't read, and never 'not listed'", async () => {
    expect(typeof sitemaps.sitemapCheckLine).toBe("function");
    const r = await sitemaps.findInSitemaps(`${SITE}/p`, [`${SITE}/index.xml`], fetcherFor(files(20)));
    expect(sitemaps.sitemapCheckLine(r)).toEqual({
      tag: "not found in the first 15 sitemap files", kind: "neutral",
      note: "6 more weren't read (Needle's limit), 1 could not be read",
      said: "This page was not found in the first 15 sitemap files"
    });
    expect(sitemaps.sitemapCheckHint(r).text).toBe("Needle stops after 15 sitemap files, and 6 more are listed, so this page may be in one it didn't read.");
    // One more, in the singular; and with thousands as the popup writes them.
    const one = { found: false, filesRead: 15, unread: 0, partial: 0, skipped: 1, complete: false, unreadable: false, unreadBy: {} };
    expect(sitemaps.sitemapCheckLine(one).note).toBe("1 more wasn't read (Needle's limit)");
    expect(sitemaps.sitemapCheckHint(one).text).toBe("Needle stops after 15 sitemap files, and 1 more is listed, so this page may be in one it didn't read.");
    expect(sitemaps.sitemapCheckLine({ ...one, skipped: 1199, partial: 2 }).note).toBe("1,199 more weren't read (Needle's limit), 2 read in part");
  });

  it("every file read: 'not listed', as before; one found: 'listed'; none readable: 'could not read the sitemap'", () => {
    const base = { found: false, sitemap: null, filesRead: 3, unread: 0, partial: 0, complete: true, unreadable: false, unreadBy: {} };
    expect(sitemaps.sitemapCheckLine(base)).toEqual({ tag: "not listed", kind: "warn", note: "checked 3 sitemap files", said: "This page is not listed in the sitemap" });
    expect(sitemaps.sitemapCheckLine({ ...base, complete: false, unread: 1, unreadBy: { httpError: 1 } }).note).toBe("1 of 3 sitemap files could not be read");
    expect(sitemaps.sitemapCheckLine({ ...base, complete: false, partial: 1 }).note).toBe("checked 3 sitemap files, 1 in part");
    expect(sitemaps.sitemapCheckLine({ ...base, filesRead: 1, complete: false, partial: 1 }).note).toBe("checked 1 sitemap file in part");
    expect(sitemaps.sitemapCheckLine({ ...base, found: true, sitemap: `${SITE}/s.xml` })).toEqual({ tag: "listed", kind: "good", note: "", said: "This page is listed in the sitemap" });
    expect(sitemaps.sitemapCheckLine({ ...base, complete: false, unread: 3, unreadable: true })).toEqual({ tag: "could not read the sitemap", kind: "neutral", note: "", said: "Could not read the sitemap" });
  });
});
