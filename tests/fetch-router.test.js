// Step 13 of 1.1.0 (X18): one router for addresses a page or its robots.txt chose (sitemaps, sitemap
// indexes), and the extension page's own fetcher (notes/design-1.1.0/release-technical.md 1.3, review
// m12 and m18). Step 0's local-network guard for sitemaps lives here now; its tests in
// tests/bing-copilot-1.1.0.test.js still run through lib/technical.js and lib/sitemap-check.js.
// The router is general: the missing-page probe (step 12) and the release check (step 23) use it too.
import { describe, it, expect, vi, afterEach } from "vitest";
import { gzipSync } from "node:zlib";
import * as router from "../lib/fetch-router.js";
import * as technical from "../lib/technical.js";
import * as sitemaps from "../lib/sitemap-check.js";
import { isLocalUrl } from "../lib/url-safety.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const PUBLIC_PAGE = "https://www.example.com/blog/p";
const LOCAL_PAGE = "http://192.168.1.5/p";
const URLSET = (...locs) => `<?xml version="1.0"?><urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join("")}</urlset>`;

/** A fetcher that answers every request with a page and remembers what it was asked. */
const recorder = (answer = (r) => ({ ok: true, status: 200, url: r.url, headers: {}, text: "ok" })) => {
  const asked = [];
  const calls = [];
  const fetcher = vi.fn(async (reqs) => {
    calls.push(reqs.map((r) => r.url));
    return reqs.map((r) => { asked.push(r.url); return answer(r); });
  });
  return { asked, calls, fetcher };
};

describe("localTarget: a page-chosen address on the local network, from a public page", () => {
  it("is true only when the page is public and the address local", () => {
    expect(router.localTarget(PUBLIC_PAGE)("http://192.168.1.1/s.xml")).toBe(true);
    expect(router.localTarget(PUBLIC_PAGE)("http://nas/s.xml")).toBe(true);
    expect(router.localTarget(PUBLIC_PAGE)("https://cdn.example.net/s.xml")).toBe(false);
    expect(router.localTarget(LOCAL_PAGE)("http://192.168.1.1/s.xml")).toBe(false);
  });
});

describe("routedFetcher: never a local-network, one-word-host or non-web address from a public page (review m12)", () => {
  const LOCAL = ["http://192.168.1.1/s.xml", "http://nas/s.xml", "http://printer.local/s.xml", "http://[::ffff:10.0.0.1]/s.xml",
    // Written without a scheme or with backslashes: fetch() in the tab would resolve them against the page.
    "//10.0.0.1/s.xml", "\\\\10.0.0.1\\s.xml", "/\\192.168.0.5/c.xml"];
  const NOT_WEB = ["file:///etc/x", "x:\"'><b/data-needle-xss>", "ftp://files.example.com/s.xml", "", "http://[bad/s.xml"];

  it.each(LOCAL)("%s is answered without a request, through either path", async (url) => {
    const inPage = recorder();
    const extension = recorder();
    const fetch = router.routedFetcher({ inPage: inPage.fetcher, extension: extension.fetcher, origin: new URL(PUBLIC_PAGE).origin, pageUrl: PUBLIC_PAGE });
    const [r] = await fetch([{ url, maxBytes: 100 }]);
    expect(inPage.asked).toEqual([]);
    expect(extension.asked).toEqual([]);
    expect(r).toMatchObject({ ok: false, status: 0, error: "local-network address, not requested", refused: "local" });
    expect(isLocalUrl(r.url)).toBe(true);
  });

  it.each(NOT_WEB)("%s is not a web address: not requested, and not called local", async (url) => {
    const inPage = recorder();
    const extension = recorder();
    const fetch = router.routedFetcher({ inPage: inPage.fetcher, extension: extension.fetcher, origin: new URL(PUBLIC_PAGE).origin, pageUrl: PUBLIC_PAGE });
    const [r] = await fetch([{ url }]);
    expect([...inPage.asked, ...extension.asked]).toEqual([]);
    expect(r).toMatchObject({ ok: false, status: 0, error: "not a web address, not requested", refused: "web" });
  });

  it("requests a local address when the audited page is local too, but never a non-web one", async () => {
    const inPage = recorder();
    const fetch = router.routedFetcher({ inPage: inPage.fetcher, origin: new URL(LOCAL_PAGE).origin, pageUrl: LOCAL_PAGE });
    const results = await fetch([{ url: "http://192.168.1.1/s.xml" }, { url: "http://nas/s.xml" }, { url: "file:///etc/x" }]);
    expect(inPage.asked).toEqual(["http://192.168.1.1/s.xml", "http://nas/s.xml"]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 0]);
  });

  it("lets exactly the origin the user typed through, even when it is local (the release check)", async () => {
    const extension = recorder();
    const fetch = router.routedFetcher({ inPage: null, extension: extension.fetcher, origin: "https://www.example.com", pageUrl: PUBLIC_PAGE, allowOrigin: "http://localhost:3000" });
    const results = await fetch([{ url: "http://localhost:3000/robots.txt" }, { url: "http://localhost:3001/robots.txt" }, { url: "http://192.168.1.1/s.xml" }]);
    expect(extension.asked).toEqual(["http://localhost:3000/robots.txt"]);
    expect(results.map((r) => r.refused || "")).toEqual(["", "local", "local"]);
  });
});

describe("routedFetcher: which path each address takes", () => {
  const ORIGIN = "https://www.example.com";

  it("the page's own origin through the tab, another origin through the extension page, one call each, answers in order", async () => {
    const inPage = recorder((r) => ({ ok: true, status: 200, url: r.url, text: `tab ${r.url}` }));
    const extension = recorder((r) => ({ ok: true, status: 200, url: r.url, text: `extension ${r.url}` }));
    const fetch = router.routedFetcher({ inPage: inPage.fetcher, extension: extension.fetcher, origin: ORIGIN, pageUrl: PUBLIC_PAGE });
    const urls = ["https://cdn.example.net/a.xml", "https://www.example.com/b.xml", "http://www.example.com/c.xml", "/d.xml", "https://cdn.example.net/e.xml"];
    const results = await fetch(urls.map((url) => ({ url, maxBytes: 7, unpack: true })));
    expect(inPage.calls).toEqual([["https://www.example.com/b.xml", "https://www.example.com/d.xml"]]);
    expect(extension.calls).toEqual([["https://cdn.example.net/a.xml", "http://www.example.com/c.xml", "https://cdn.example.net/e.xml"]]);
    expect(results.map((r) => r.text)).toEqual([
      "extension https://cdn.example.net/a.xml", "tab https://www.example.com/b.xml", "extension http://www.example.com/c.xml",
      "tab https://www.example.com/d.xml", "extension https://cdn.example.net/e.xml"
    ]);
    // The request's own fields pass through unchanged.
    expect(inPage.fetcher.mock.calls[0][0][0]).toEqual({ url: "https://www.example.com/b.xml", maxBytes: 7, unpack: true });
  });

  it("without the extension fetcher another origin goes through the tab, as today (CORS decides)", async () => {
    const inPage = recorder();
    const fetch = router.routedFetcher({ inPage: inPage.fetcher, origin: ORIGIN, pageUrl: PUBLIC_PAGE });
    await fetch([{ url: "https://cdn.example.net/a.xml" }]);
    expect(inPage.asked).toEqual(["https://cdn.example.net/a.xml"]);
  });

  it("with neither fetcher, an address gets no answer, and nothing throws (R8)", async () => {
    const fetch = router.routedFetcher({ inPage: null, extension: null, origin: ORIGIN, pageUrl: PUBLIC_PAGE });
    expect(await fetch([{ url: "https://cdn.example.net/a.xml" }])).toEqual([{ ok: false, status: 0, url: "https://cdn.example.net/a.xml", error: "Could not connect" }]);
  });

  it("without a tab fetcher everything goes through the extension page", async () => {
    const extension = recorder();
    const fetch = router.routedFetcher({ inPage: null, extension: extension.fetcher, origin: ORIGIN, pageUrl: PUBLIC_PAGE });
    await fetch([{ url: "https://www.example.com/robots.txt" }]);
    expect(extension.asked).toEqual(["https://www.example.com/robots.txt"]);
  });

  it("drops an answer that redirected into the local network, through either path: its text is not kept", async () => {
    const lan = () => ({ ok: true, status: 200, url: "http://192.168.1.1/admin", redirected: true, headers: { server: "router" }, text: "<html>router admin</html>" });
    for (const path of ["inPage", "extension"]) {
      const f = recorder(lan);
      const fetch = router.routedFetcher({ inPage: path === "inPage" ? f.fetcher : null, extension: path === "extension" ? f.fetcher : null, origin: ORIGIN, pageUrl: PUBLIC_PAGE });
      const [r] = await fetch([{ url: "https://www.example.com/sitemap.xml" }]);
      // Its own reason: the request was made, unlike a local address that is refused before it (review m1).
      expect(r, path).toEqual({ ok: false, status: 0, url: "https://www.example.com/sitemap.xml", error: "redirected to a local-network address, not read", refused: "redirect" });
    }
    // A local page may follow a redirect to its own network.
    const f = recorder(lan);
    const [kept] = await router.routedFetcher({ inPage: f.fetcher, origin: "http://192.168.1.5", pageUrl: LOCAL_PAGE })([{ url: "http://192.168.1.5/sitemap.xml" }]);
    expect(kept.text).toBe("<html>router admin</html>");
  });
});

describe("extensionFetcher: the same requests as pageFetchAll, made from the extension page", () => {
  it("sends no cookies, follows redirects, and returns pageFetchAll's result shape", async () => {
    const fetch = vi.fn(async () => new Response("<urlset></urlset>", { status: 200, headers: { "content-type": "application/xml" } }));
    vi.stubGlobal("fetch", fetch);
    const [r] = await router.extensionFetcher()([{ url: "https://cdn.example.net/s.xml", maxBytes: 1000 }]);
    expect(fetch.mock.calls[0][0]).toBe("https://cdn.example.net/s.xml");
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "omit", redirect: "follow", cache: "no-store" });
    expect(r).toMatchObject({ ok: true, status: 200, text: "<urlset></urlset>", truncated: false, headers: { "content-type": "application/xml" } });
  });

  it("unpacks a compressed body as the tab does", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(gzipSync(Buffer.from(URLSET("https://cdn.example.net/a"))), { status: 200, headers: { "content-type": "application/x-gzip" } })));
    const [r] = await router.extensionFetcher()([{ url: "https://cdn.example.net/s.xml.gz", unpack: true }]);
    expect(r).toMatchObject({ ok: true, unpacked: true, text: URLSET("https://cdn.example.net/a") });
  });

  it("gives up after the same 20 seconds as the tab", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
    })));
    const pending = router.extensionFetcher()([{ url: "https://slow.example.net/s.xml" }]);
    await vi.advanceTimersByTimeAsync(19999);
    let settled = false;
    pending.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((await pending)[0]).toEqual({ ok: false, status: 0, url: "https://slow.example.net/s.xml", error: "Timed out" });
  });
});

describe("the sitemap readers use the router, in both of today's paths (review m18)", () => {
  /** A fetcher that answers from a map; `asked` holds every address it was given. */
  const server = (pages) => {
    const asked = [];
    const fetcher = async (reqs) => reqs.map((r) => {
      asked.push(r.url);
      const p = pages[r.url];
      if (p === undefined) return { ok: false, status: 404, url: r.url, headers: {}, text: "" };
      return { ok: true, status: 200, url: r.url, headers: p.headers || {}, text: p.text ?? p };
    });
    return { asked, fetcher };
  };

  it("the server check sends no local address to the extension fetcher either", async () => {
    const PAGE = "https://www.example.com/p";
    const tab = server({ [PAGE]: "<p>x</p>", "https://www.example.com/robots.txt": { headers: { "content-type": "text/plain" },
      text: "Sitemap: http://192.168.1.1/s.xml\nSitemap: //10.0.0.1/t.xml\nSitemap: https://cdn.example.net/s.xml\n" } });
    const ext = server({ "https://cdn.example.net/s.xml": URLSET(PAGE) });
    const t = await technical.analyzeTechnical(PAGE, tab.fetcher, { crossFetcher: ext.fetcher });
    expect([...tab.asked, ...ext.asked].filter((u) => isLocalUrl(u))).toEqual([]);
    expect(ext.asked).toEqual(["https://cdn.example.net/s.xml"]);
    expect(t.sitemap).toMatchObject({ ok: true, urlCount: 1 });
  });

  it("a sitemap that redirects into the local network is reported as one search engines can't reach", async () => {
    const PAGE = "https://www.example.com/p";
    const fetcher = async (reqs) => reqs.map((r) => r.url.endsWith("robots.txt")
      ? { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: "Sitemap: https://www.example.com/s.xml\n" }
      : r.url.endsWith("/s.xml") ? { ok: true, status: 200, url: "http://10.0.0.9/s.xml", redirected: true, headers: {}, text: URLSET(PAGE) }
      : { ok: true, status: 200, url: r.url, headers: {}, text: "<p>x</p>" });
    const t = await technical.analyzeTechnical(PAGE, fetcher);
    expect(t.sitemap).toEqual({ ok: false, status: 0, url: "https://www.example.com/s.xml", reason: "redirects to a local network, which search engines can't reach" });
  });

  it("a sitemap that isn't a web address is named as such, with no request and no finding", async () => {
    const PAGE = "https://www.example.com/p";
    const tab = server({ [PAGE]: "<p>x</p>", "https://www.example.com/robots.txt": { headers: { "content-type": "text/plain" }, text: "Sitemap: ftp://files.example.com/s.xml\n" } });
    const t = await technical.analyzeTechnical(PAGE, tab.fetcher);
    expect(tab.asked).toEqual([PAGE, "https://www.example.com/robots.txt"]);
    expect(t.sitemap).toEqual({ ok: false, status: 0, url: "ftp://files.example.com/s.xml", unchecked: true, reason: "not a web address, not requested" });
  });

  it("'Is this page in the sitemap?' sends no local address to the extension fetcher either", async () => {
    const PAGE = "https://www.example.com/p";
    const INDEX = "https://cdn.example.net/index.xml";
    const tab = server({});
    const ext = server({ [INDEX]: `<sitemapindex><sitemap><loc>http://10.0.0.2/a.xml</loc></sitemap><sitemap><loc>https://cdn.example.net/b.xml</loc></sitemap></sitemapindex>`,
      "https://cdn.example.net/b.xml": URLSET(PAGE) });
    const r = await sitemaps.findInSitemaps(PAGE, ["//192.168.1.1/s.xml", INDEX], tab.fetcher, { crossFetcher: ext.fetcher });
    expect([...tab.asked, ...ext.asked].filter((u) => isLocalUrl(u))).toEqual([]);
    expect(tab.asked).toEqual([]);
    expect(r).toMatchObject({ found: true, sitemap: "https://cdn.example.net/b.xml", unread: 2, unreadBy: { local: 2 } });
  });
});
