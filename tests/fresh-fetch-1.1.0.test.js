// Final check of 1.1.0, R1-NET-1: the checks that read the current state of a page ask the server, never the
// browser's HTTP cache. Without a cache mode, fetch answers from the cache while a stored response is still
// fresh (GitHub Pages sends max-age=600; a static robots.txt with only Last-Modified stays fresh for days; a
// permanent redirect without cache headers is kept with no time limit). Then a fix made since the last run
// doesn't show: the list of pages would date an old title, noindex or robots.txt rule as a new check, while
// On-page, whose server check (lib/page-fetch.js) already uses "no-store", shows the fix.
// Each request here must carry cache: "no-store", as pageFetchAll's does: nothing read from the cache, nothing
// stored in it. The hreflang alternates are loaded in popup.js: tests/popup-hreflang-fresh-1.1.0.test.js.
import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchPageText } from "../lib/fetch-helper.js";
import { fetchCompetitor } from "../lib/compare.js";
import { checkHostVariants } from "../lib/variants.js";
import { checkLinks } from "../lib/link-checker.js";
import { fetchImageSizes } from "../lib/image-sizer.js";

afterEach(() => vi.unstubAllGlobals());

/** A stubbed fetch that keeps "METHOD url cache-mode" for each request, and answers with respond(url, init). */
function record(respond) {
  const calls = [];
  vi.stubGlobal("fetch", async (url, init = {}) => {
    calls.push(`${init.method || "GET"} ${url} ${init.cache ?? "(default)"}`);
    return respond(url, init);
  });
  return calls;
}

const html = (url, text = "<title>Fixed</title>") => new Response(text, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

describe("the list of pages and its robots.txt (fetchPageText)", () => {
  it("loads a page past the browser's cache", async () => {
    const calls = record((url) => html(url));
    await fetchPageText("https://www.example.com/b");
    expect(calls).toEqual(["GET https://www.example.com/b no-store"]);
  });

  it("loads robots.txt past the browser's cache", async () => {
    const calls = record(() => new Response("User-agent: *\nDisallow:\n", { status: 200, headers: { "content-type": "text/plain" } }));
    await fetchPageText("https://www.example.com/robots.txt", { anyType: true });
    expect(calls).toEqual(["GET https://www.example.com/robots.txt no-store"]);
  });
});

describe("the other checks of a page's current state", () => {
  it("Compare loads a page past the browser's cache", async () => {
    const calls = record((url) => html(url, "<html><head><title>Rival</title></head><body><h1>Rival</h1></body></html>"));
    // Compare parses with DOMParser, which this test environment doesn't have: only the request counts here.
    await fetchCompetitor("https://rival.example/page").catch(() => {});
    expect(calls).toEqual(["GET https://rival.example/page no-store"]);
  });

  it("the http/https and www versions are requested past the browser's cache (a cached 301 would hide a redirect fix)", async () => {
    const calls = record((url) => ({ status: 200, url: "https://www.example.com/", body: null }));
    await checkHostVariants("https://www.example.com/page");
    expect(calls).toEqual([
      "GET http://example.com/ no-store", "GET http://www.example.com/ no-store",
      "GET https://example.com/ no-store", "GET https://www.example.com/ no-store"
    ]);
  });

  it("the link check asks the server for each request: HEAD, the GET after a 4xx, and the no-cors GET", async () => {
    const calls = record((url, init) => {
      if (url.endsWith("/gone")) return { status: init.method === "HEAD" ? 405 : 404, url, redirected: false, type: "basic" };
      if (url.endsWith("/cors") && init.mode !== "no-cors") throw new TypeError("Failed to fetch");
      return { status: init.mode === "no-cors" ? 0 : 200, url, redirected: false, type: init.mode === "no-cors" ? "opaque" : "basic" };
    });
    await checkLinks(["https://a.example/ok", "https://b.example/gone", "https://c.example/cors"], undefined, "https://www.example.com/post");
    expect(calls.sort()).toEqual([
      "GET https://b.example/gone no-store", "GET https://c.example/cors no-store",
      "HEAD https://a.example/ok no-store", "HEAD https://b.example/gone no-store", "HEAD https://c.example/cors no-store"
    ]);
  });

  it("image sizes are read past the browser's cache, for the HEAD and for the Range GET", async () => {
    const calls = record((url, init) => ({
      status: init.method === "HEAD" ? 200 : 206, ok: true, url,
      headers: new Headers(init.method === "HEAD" ? {} : { "content-range": "bytes 0-0/1234" }),
      body: { cancel: async () => {} }
    }));
    const sizes = await fetchImageSizes(["https://cdn.example/hero.jpg"], undefined, "https://www.example.com/");
    expect(sizes).toEqual({ "https://cdn.example/hero.jpg": 1234 });
    expect(calls).toEqual(["HEAD https://cdn.example/hero.jpg no-store", "GET https://cdn.example/hero.jpg no-store"]);
  });
});
