// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5), tests 25 to 30: every page of a list is a page Needle didn't choose, and the list
// itself is pasted text. Page texts stay text in the view and in the exports, no address outside the one
// host is requested, a redirect to a local address reads nothing, and a hostile body can't overflow or
// flood anything.
import { describe, it, expect, vi, afterEach } from "vitest";
import { parseUrlList, checkUrlList, rowFor } from "../lib/url-list.js";
import { urlListHtml } from "../lib/views/url-list.js";
import { buildUrlListCsv, buildUrlListMd } from "../lib/compare-export.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { fetchPageText } from "../lib/fetch-helper.js";
import { readRobots } from "../lib/technical.js";
import { MARK } from "./helpers/hostile-page.js";

/** The attempt tests/helpers/hostile-page.js puts in every text (a module constant there, so copied). */
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const SITE = "https://www.example.com";
const AT = new Date(2027, 0, 10, 12);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
afterEach(() => vi.unstubAllGlobals());

const answer = (url, text, { status = 200, headers = {}, finalUrl = url, redirected = false } = {}) => ({
  ok: status < 400, status, url: finalUrl, redirected, text, truncated: false, ms: 1, headers: { "content-type": "text/html", ...headers } });
/** A page with the attempt in every text; /a and /c share their title (a duplicate group), /b's canonical points away. */
const hostilePage = (p, canonical = `${SITE}/${p}`) => `<!doctype html><html lang="${esc(PAYLOAD)}"><head><title>${esc(PAYLOAD)} title ${p === "b" ? "b" : "shared"}</title>
  <meta name="description" content="${esc(`${PAYLOAD} description ${p}`)}"><meta name="robots" content="${esc(`max-snippet:0 ${PAYLOAD}`)}">
  <link rel="canonical" href="${esc(canonical)}">
  <link rel="alternate" hreflang="${esc(PAYLOAD)}" href="${esc(`${SITE}/x/?q=${PAYLOAD}`)}">
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": PAYLOAD })}</script>
  </head><body><h1>${esc(PAYLOAD)} H1</h1><h3>${esc(PAYLOAD)}</h3><p>${words(80)}</p></body></html>`;

async function hostileResult() {
  const urls = [`${SITE}/a`, `${SITE}/b?q=${encodeURIComponent(PAYLOAD)}`, `${SITE}/c`, `${SITE}/d`];
  const pages = {
    [urls[0]]: answer(urls[0], hostilePage("a")),
    [urls[1]]: answer(urls[1], hostilePage("b", `${SITE}/elsewhere/?q=${PAYLOAD}`), { redirected: true, finalUrl: `${SITE}/b/?r=${PAYLOAD}` }),
    [urls[2]]: answer(urls[2], hostilePage("c")),
    [urls[3]]: answer(urls[3], "", { status: 404 })
  };
  const robots = answer(`${SITE}/robots.txt`, `User-agent: ${PAYLOAD}\nDisallow: /${PAYLOAD}\nSitemap: http://[${PAYLOAD}\nSitemap: http://localhost/${PAYLOAD}\n`, { headers: { "content-type": "text/plain" } });
  return checkUrlList(urls, {
    fetchPage: async (u) => pages[u], fetchRobots: async () => robots,
    parse: (h, u) => serverOnpage(h, u, DOMParser), measure: { titlePx: () => 0, descPx: () => 0 }, at: AT, pause: () => Promise.resolve()
  });
}

describe("hostile pages in a list", () => {
  it("25. the attempt in the title, description, H1, canonical, hreflang, JSON-LD type, final URL and robots.txt stays text in the view", async () => {
    const res = await hostileResult();
    const box = document.createElement("div");
    box.innerHTML = urlListHtml(res, { host: "www.example.com" });
    document.body.append(box);
    expect([...box.querySelectorAll(`[${MARK}], img, [onerror]`)].map((el) => el.outerHTML.slice(0, 100))).toEqual([]);
    expect(box.textContent).toContain(MARK);
    // The final URL of the redirect (spaces shown as %20, as displayUrl and Chrome's address bar show them)
    // and the shared title are drawn, as text.
    expect(box.textContent).toContain(`r=${PAYLOAD.replace(/ /g, "%20")}`);
    expect(box.textContent).toContain(`${PAYLOAD} title shared`);
    box.remove();
  });

  it("26. javascript:, data:, file:, local and other-site addresses are never requested, nor robots.txt outside the host", async () => {
    const asked = [];
    vi.stubGlobal("fetch", async (url) => {
      asked.push(String(url));
      const r = new Response(url.endsWith("robots.txt") ? "User-agent: *\nDisallow:\n" : `<title>Page</title><p>${words(80)}</p>`, { status: 200, headers: { "content-type": url.endsWith("robots.txt") ? "text/plain" : "text/html" } });
      Object.defineProperty(r, "url", { value: String(url) });
      return r;
    });
    const parsed = parseUrlList([`${SITE}/a`, "javascript:fetch('https://evil.example/')", "data:text/html,<img src=https://evil.example/>", "file:///etc/hosts",
      "http://localhost:8080/admin", "http://10.0.0.1/", "https://evil.example/b", "https://shop.example.com/c", "/d"].join("\n"));
    expect(parsed.urls).toEqual([`${SITE}/a`, `${SITE}/d`]);
    await checkUrlList(parsed.urls, {
      fetchPage: (u, signal) => fetchPageText(u, { signal }), fetchRobots: (o, signal) => fetchPageText(`${o}/robots.txt`, { signal }),
      parse: (h, u) => serverOnpage(h, u, DOMParser), measure: { titlePx: () => 0, descPx: () => 0 }, at: AT, pause: () => Promise.resolve()
    });
    expect(asked.sort()).toEqual([`${SITE}/a`, `${SITE}/d`, `${SITE}/robots.txt`]);
  });

  it("27. a redirect to a local address cancels the body; the row says so and nothing is parsed", async () => {
    let cancelled = false;
    vi.stubGlobal("fetch", async () => {
      const r = new Response(new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode("<title>router admin</title>")); }, cancel() { cancelled = true; } }), { status: 200, headers: { "content-type": "text/html" } });
      Object.defineProperty(r, "url", { value: "http://192.168.0.1/admin" });
      Object.defineProperty(r, "redirected", { value: true });
      return r;
    });
    const page = await fetchPageText(`${SITE}/go`);
    const parse = vi.fn();
    const row = rowFor(`${SITE}/go`, page, { origin: { robotsTxt: readRobots({ ok: true, status: 200, headers: {}, text: "" }), skipRobots: false, spent: 0 }, parse, measure: { titlePx: () => 0, descPx: () => 0 }, at: AT });
    expect(cancelled).toBe(true);
    expect(parse).not.toHaveBeenCalled();
    expect([row.state, row.findings, row.title]).toEqual(["local-redirect", [], ""]);
    const box = document.createElement("div");
    box.innerHTML = urlListHtml({ rows: [row], siteFindings: [], stopped: null, checkedAt: AT.getTime() }, { host: "www.example.com" });
    expect(box.querySelector("tbody").textContent).toContain("Redirects to a local address");
  });

  it("28. CSV cells starting with =, +, -, @ or a tab are neutralised; Markdown escapes |, [, ], <, newlines and bare addresses", async () => {
    const res = await hostileResult();
    res.rows[0].description = "=HYPERLINK(\"https://evil.example\",\"x\")";
    res.rows[2].description = "+1 -2 @3";
    res.rows[0].h1s = ["\tTab first", "-2"];
    // The shared title of /a and /c, in the Markdown's "Across pages".
    res.rows[0].title = res.rows[2].title = "[click](https://evil.example) | <img src=x>\nnext line";
    const csv = buildUrlListCsv(res, { separator: "," });
    const cells = csv.split("\r\n").slice(1).flatMap((line) => line.split(","));
    expect(cells.filter((c) => /^"?[=+\-@\t]/.test(c))).toEqual([]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+1 -2 @3");
    expect(csv).toContain("'\tTab first");
    const md = buildUrlListMd(res);
    expect(md).toContain("\\[click\\](https\\://evil.example) \\| &lt;img src=x> next line");
    expect(md).not.toMatch(/(^|[^\\])\[click\]/);
    // Every table row keeps its seven cells: no page text adds a column.
    const table = md.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| ---"));
    for (const l of table) expect(l.split(/(?<!\\)\|/).length - 2, l).toBe(7);
  });

  it("29. JSON-LD nested 10,000 levels deep gives schema-invalid 'Nested more than 64 levels deep', with no stack overflow", () => {
    let deep = "1";
    for (let i = 0; i < 10000; i++) deep = `{"a":${deep}}`;
    const html = `<!doctype html><html lang="en"><head><title>A deep page with nested data</title><script type="application/ld+json">${deep}</script></head><body><h1>x</h1><p>${words(80)}</p></body></html>`;
    const op = serverOnpage(html, `${SITE}/deep`, DOMParser);
    expect(op.schema).toEqual([{ type: "Invalid JSON", raw: { error: "Nested more than 64 levels deep", text: deep.slice(0, 200) } }]);
    const row = rowFor(`${SITE}/deep`, answer(`${SITE}/deep`, html), { origin: { robotsTxt: readRobots(null), skipRobots: false, spent: 0 }, parse: (h, u) => serverOnpage(h, u, DOMParser), measure: { titlePx: () => 0, descPx: () => 0 }, at: AT });
    expect(row.findings.map((f) => f.id)).toContain("schema-invalid");
  });

  it("30. a 5 MB body is cut at 2 MB and flagged as truncated", async () => {
    const big = new TextEncoder().encode(`<title>Big</title>${"a".repeat(5 * 1024 * 1024)}`);
    vi.stubGlobal("fetch", async () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < big.length; i += 65536) c.enqueue(big.slice(i, i + 65536)); c.close(); } }), { headers: { "content-type": "text/html" } }));
    const r = await fetchPageText(`${SITE}/big`);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(2 * 1024 * 1024 + 65536);
    expect(r.text.length).toBeGreaterThanOrEqual(2 * 1024 * 1024);
  });
});
