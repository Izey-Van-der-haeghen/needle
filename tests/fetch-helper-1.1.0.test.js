// Step 25 of 1.1.0 (N5), tests 39 to 41: the popup's own page fetch for a list of pages. fetchPageText gives the
// FetchResult shape of lib/page-fetch.js (plus a state), without cookies, with a deadline and an external
// Stop; it never requests a local address and checks again after a redirect. readTextCapped decodes with the
// encoding of a byte order mark, else the charset of the Content-Type header, else of <meta charset> in the
// first 1,024 bytes (review minor 16), else UTF-8. The fake fetch() honours its signal, as Chrome's does; no
// wall-clock limits (fake timers).
import { describe, it, expect, vi, afterEach } from "vitest";
import { JSDOM } from "jsdom";
import { readTextCapped, fetchPageText } from "../lib/fetch-helper.js";
import { pageFetchAll } from "../lib/page-fetch.js";
import { readRobots, robotsPathVerdict } from "../lib/technical.js";
import { ROBOTS_MAX_BYTES } from "../lib/robots.js";
import { rowFor } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

/** A Response with a streamed body of these bytes, in chunks of `chunk` bytes. */
function streamed(bytes, { status = 200, headers = {}, url = "https://www.example.com/", redirected = false, chunk = 64 * 1024 } = {}) {
  const body = new ReadableStream({
    start(c) { for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk)); c.close(); }
  });
  const r = new Response(body, { status, headers });
  Object.defineProperty(r, "url", { value: url });
  Object.defineProperty(r, "redirected", { value: redirected });
  return r;
}
const latin1 = (s) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

describe("readTextCapped: the charset (test 39)", () => {
  it("39. decodes windows-1252 from the header's label, and falls back to UTF-8 for an unknown label", async () => {
    const bytes = latin1("<title>Caf\xe9 \x80 na\xefve</title>");
    expect((await readTextCapped(streamed(bytes), 1e6, "windows-1252")).text).toBe("<title>Café € naïve</title>");
    const utf8 = new TextEncoder().encode("<title>Café</title>");
    expect((await readTextCapped(streamed(utf8), 1e6, "x-no-such-charset")).text).toBe("<title>Café</title>");
    // Callers that name no charset keep UTF-8, as before (Compare).
    expect((await readTextCapped(streamed(utf8), 1e6)).text).toBe("<title>Café</title>");
  });

  it("without a charset in the header, reads <meta charset> or http-equiv in the first 1,024 bytes", async () => {
    for (const meta of ['<meta charset="windows-1252">', "<meta charset=iso-8859-1>", '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">']) {
      const bytes = latin1(`<!doctype html><head>${meta}<title>Caf\xe9</title>`);
      // Chunks of 7 bytes: the meta tag is spread over several of them.
      expect((await readTextCapped(streamed(bytes, { chunk: 7 }), 1e6, "")).text, meta).toBe(`<!doctype html><head>${meta}<title>Café</title>`);
    }
    // After the first 1,024 bytes a meta tag doesn't count; UTF-8 then.
    const late = new TextEncoder().encode(`${" ".repeat(1100)}<meta charset="windows-1252"><title>Café</title>`);
    expect((await readTextCapped(streamed(late), 1e6, "")).text).toContain("<title>Café</title>");
  });

  it("a byte order mark wins over the header's label and the meta tag, and is not part of the text (WHATWG decode)", async () => {
    const page = '<!doctype html><head><meta charset="iso-8859-1"><title>Café</title>';
    const utf8 = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(page)]);
    // Chunks of 1 byte: the mark is spread over three of them.
    for (const [label, chunk] of [["iso-8859-1", 1], ["windows-1252", 64], ["", 1], ["", 64], ["utf-8", 1]]) {
      expect((await readTextCapped(streamed(utf8, { chunk }), 1e6, label)).text, `${label || "meta"} ${chunk}`).toBe(page);
    }
    const utf16 = (le) => {
      const out = le ? [0xff, 0xfe] : [0xfe, 0xff];
      for (const ch of page) { const c = ch.charCodeAt(0); out.push(...(le ? [c & 255, c >> 8] : [c >> 8, c & 255])); }
      return new Uint8Array(out);
    };
    for (const le of [true, false]) {
      for (const label of ["", "utf-8", "windows-1252"]) {
        expect((await readTextCapped(streamed(utf16(le), { chunk: 1 }), 1e6, label)).text, `${le ? "LE" : "BE"} ${label || "meta"}`).toBe(page);
      }
    }
    // A body shorter than a mark is still read.
    expect((await readTextCapped(streamed(new TextEncoder().encode("ok")), 1e6, "utf-8")).text).toBe("ok");
    expect((await readTextCapped(streamed(new Uint8Array([0xef, 0xbb, 0xbf])), 1e6, "windows-1252")).text).toBe("");
  });

  it("a page that declares UTF-16 in its meta tag is read as UTF-8, as HTML says", async () => {
    const utf8 = new TextEncoder().encode('<meta charset="utf-16"><title>Café</title>');
    expect((await readTextCapped(streamed(utf8), 1e6, "")).text).toBe('<meta charset="utf-16"><title>Café</title>');
  });

  // A characterization: the cap was already there before step 25.
  it("stops after maxBytes and says so", async () => {
    const big = new TextEncoder().encode("a".repeat(300_000));
    const r = await readTextCapped(streamed(big), 100_000, "utf-8");
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThan(200_000);
  });
});

describe("fetchPageText (tests 40 and 41)", () => {
  it("40. sends no cookies, follows redirects, and gives page-fetch.js's FetchResult with the headers rules read", async () => {
    const calls = [];
    vi.stubGlobal("fetch", async (url, init) => {
      calls.push([url, init.credentials, init.redirect]);
      return streamed(new TextEncoder().encode("<title>Hi</title>"), { url: "https://www.example.com/b/", redirected: true,
        headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", link: '<https://www.example.com/b/>; rel="canonical"', refresh: "5; url=/c/", "retry-after": "5", "set-cookie": "a=b" } });
    });
    const r = await fetchPageText("https://www.example.com/b");
    expect(calls).toEqual([["https://www.example.com/b", "omit", "follow"]]);
    expect(r).toMatchObject({ ok: true, status: 200, url: "https://www.example.com/b/", redirected: true, text: "<title>Hi</title>", truncated: false });
    expect(r.headers).toEqual({ "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex", link: '<https://www.example.com/b/>; rel="canonical"', refresh: "5; url=/c/", "retry-after": "5" });
    expect(typeof r.ms).toBe("number");
    expect(r.state).toBeUndefined();
  });

  it("39. decodes with the charset of the Content-Type header: a windows-1252 page without a meta tag keeps its é and €", async () => {
    vi.stubGlobal("fetch", async () => streamed(latin1("<title>Caf\xe9 \x80</title>"), { headers: { "content-type": "text/html; charset=windows-1252" } }));
    expect((await fetchPageText("https://www.example.com/")).text).toBe("<title>Café €</title>");
  });

  it("39. a UTF-8 page with a byte order mark is read as UTF-8 even when its header says windows-1252", async () => {
    const page = "<!doctype html><title>Café €</title>";
    vi.stubGlobal("fetch", async () => streamed(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(page)]), { headers: { "content-type": "text/html; charset=windows-1252" } }));
    expect((await fetchPageText("https://www.example.com/")).text).toBe(page);
  });

  it("40. keeps at most 8,192 characters of a header, and never requests what isn't a web address", async () => {
    vi.stubGlobal("fetch", async () => streamed(new TextEncoder().encode("ok"), { headers: { "content-type": "text/html", "x-robots-tag": "n".repeat(20_000) } }));
    expect((await fetchPageText("https://www.example.com/")).headers["x-robots-tag"]).toHaveLength(8192);
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    for (const url of ["javascript:alert(1)", "data:text/html,x", "file:///etc/hosts"]) expect(await fetchPageText(url), url).toMatchObject({ ok: false, status: 0, state: "failed" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("40. refuses a local address without a request, and after a redirect to one cancels the body and reads nothing", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    for (const url of ["http://localhost/a", "http://192.168.1.1/", "http://intranet/x"]) {
      expect(await fetchPageText(url), url).toMatchObject({ ok: false, status: 0, state: "local" });
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    let cancelled = false;
    const body = new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode("<title>secret</title>")); }, cancel() { cancelled = true; } });
    vi.stubGlobal("fetch", async () => {
      const res = new Response(body, { status: 200, headers: { "content-type": "text/html" } });
      Object.defineProperty(res, "url", { value: "http://127.0.0.1/admin" });
      Object.defineProperty(res, "redirected", { value: true });
      return res;
    });
    const r = await fetchPageText("https://www.example.com/go");
    expect(r).toMatchObject({ state: "local-redirect", url: "http://127.0.0.1/admin", text: "" });
    expect(cancelled).toBe(true);
    // A local tab may list its own local pages.
    vi.stubGlobal("fetch", async () => streamed(new TextEncoder().encode("ok"), { url: "http://localhost/a" }));
    expect((await fetchPageText("http://localhost/a", { allowLocal: true })).text).toBe("ok");
  });

  it("40. a redirect to another site cancels the body and says where it went", async () => {
    let cancelled = false;
    const body = new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode("x")); }, cancel() { cancelled = true; } });
    vi.stubGlobal("fetch", async () => {
      const res = new Response(body, { status: 200, headers: { "content-type": "text/html" } });
      Object.defineProperty(res, "url", { value: "https://other.example/landing" });
      Object.defineProperty(res, "redirected", { value: true });
      return res;
    });
    const r = await fetchPageText("https://www.example.com/out", { sameSite: (u) => new URL(u).hostname.endsWith("example.com") });
    expect(r).toMatchObject({ state: "other-site", status: 200, url: "https://other.example/landing", text: "" });
    expect(cancelled).toBe(true);
  });

  it("40. times out after timeoutMs, as state timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))));
    const pending = fetchPageText("https://www.example.com/slow", { timeoutMs: 15_000 });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await pending).toMatchObject({ ok: false, status: 0, state: "timeout" });
  });

  it("40. reads no body for 429, 503 or a file that isn't HTML", async () => {
    for (const [status, type] of [[429, "text/html"], [503, "text/html"], [200, "application/pdf"]]) {
      // A body that never ends: reading it would never finish; it is cancelled instead.
      let cancelled = false;
      const body = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(10)); }, cancel() { cancelled = true; } });
      vi.stubGlobal("fetch", async () => new Response(body, { status, headers: { "content-type": type, "retry-after": "30" } }));
      const r = await fetchPageText("https://www.example.com/x");
      expect([r.status, r.text, r.headers["content-type"]], `${status} ${type}`).toEqual([status, "", type]);
      expect(cancelled, `${status} ${type}`).toBe(true);
    }
  });

  it("40. reads no body for a feed, a sitemap or an SVG: only text/html and XHTML are pages (as On-page)", async () => {
    for (const type of ["application/rss+xml; charset=UTF-8", "application/xml", "text/xml", "image/svg+xml"]) {
      let cancelled = false;
      const body = new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode("<rss>")); }, cancel() { cancelled = true; } });
      vi.stubGlobal("fetch", async () => new Response(body, { status: 200, headers: { "content-type": type } }));
      const r = await fetchPageText("https://www.example.com/feed/");
      expect([r.status, r.text, cancelled], type).toEqual([200, "", true]);
    }
    vi.stubGlobal("fetch", async () => streamed(new TextEncoder().encode("<html>"), { headers: { "content-type": "application/xhtml+xml" } }));
    expect((await fetchPageText("https://www.example.com/x")).text).toBe("<html>");
  });

  it("40. reads robots.txt (text/plain) when asked for any type; the default reads only HTML pages", async () => {
    vi.stubGlobal("fetch", async () => streamed(new TextEncoder().encode("User-agent: *\nDisallow: /x\n"), { url: "https://www.example.com/robots.txt", headers: { "content-type": "text/plain" } }));
    expect((await fetchPageText("https://www.example.com/robots.txt", { anyType: true })).text).toBe("User-agent: *\nDisallow: /x\n");
    expect((await fetchPageText("https://www.example.com/robots.txt")).text).toBe("");
  });

  // A confirm round: the byte order mark rule above is HTML's. robots.txt is read as On-page reads it (pageFetchAll:
  // the header's charset, else UTF-8), or a page would get one verdict in the list and another when opened. A UTF-16
  // file then has no valid lines, as for Google ("must be a UTF-8 encoded plain text file"; it skips a UTF-8 mark only).
  it("40. robots.txt is decoded as On-page decodes it: a UTF-16 byte order mark doesn't make its rules readable", async () => {
    const rules = "User-agent: *\r\nDisallow: /private/\r\n";
    const utf16 = (le) => {
      const out = le ? [0xff, 0xfe] : [0xfe, 0xff];
      for (const ch of rules) { const c = ch.charCodeAt(0); out.push(...(le ? [c & 255, c >> 8] : [c >> 8, c & 255])); }
      return new Uint8Array(out);
    };
    const files = [];
    for (const le of [true, false]) for (const type of ["text/plain", "text/plain; charset=utf-8"]) files.push([`UTF-16${le ? "LE" : "BE"} ${type}`, utf16(le), type, true]);
    // The UTF-8 mark is dropped by both, and a windows-1252 file keeps its é: the rules are read.
    files.push(["UTF-8 mark", new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(rules)]), "text/plain", false]);
    files.push(["windows-1252", latin1("# Caf\xe9\r\nUser-agent: *\r\nDisallow: /private/\r\n"), "text/plain; charset=windows-1252", false]);
    // A meta tag in a text file names no charset: UTF-8.
    files.push(["meta tag", latin1('# <meta charset="windows-1252"> caf\xc3\xa9\nUser-agent: *\nDisallow: /private/\n'), "text/plain", false]);
    const url = `https://www.example.com/robots.txt`;
    const parse = (h, u) => serverOnpage(h, u, new JSDOM("").window.DOMParser);
    const page = { ok: true, status: 200, url: "https://www.example.com/private/a", redirected: false, truncated: false,
      headers: { "content-type": "text/html" }, text: `<!doctype html><html lang="en"><title>A private page here</title><h1>Hi</h1><p>${"word ".repeat(80)}</p>` };
    for (const [name, bytes, type, allowed] of files) {
      vi.stubGlobal("fetch", async () => streamed(bytes, { url, headers: { "content-type": type }, chunk: 1 }));
      const list = await fetchPageText(url, { anyType: true, maxBytes: ROBOTS_MAX_BYTES });
      const [onPage] = await pageFetchAll([{ url, maxBytes: ROBOTS_MAX_BYTES }], 15_000);
      expect(list.text, name).toBe(onPage.text);
      const verdict = (r) => robotsPathVerdict(readRobots(r), "/private/a").allowed;
      expect([verdict(list), verdict(onPage)], name).toEqual([allowed, allowed]);
      if (!allowed) continue;
      const row = rowFor(page.url, page, { origin: { robotsTxt: readRobots(list), skipRobots: false, spent: 0 }, parse, measure: { titlePx: () => 0, descPx: () => 0 }, at: new Date(2027, 0, 10, 12) });
      expect(row.state, name).toBe("ok");
      expect(row.findings.map((f) => f.id).filter((id) => /^(robots-blocked|ai-)/.test(id)), name).toEqual([]);
    }
  });

  // The last review's P3: the list read the Content-Type's charset label more kindly than On-page does. On-page
  // (pageFetchAll) takes what follows "charset=" up to ";" or a space, quotes included; a quoted label, or one
  // after a space, is then no label TextDecoder knows, and the file is read as UTF-8. The list must read each
  // file the same way, or a page gets one robots.txt verdict in the list and another when opened.
  it("40. robots.txt's charset label is read as On-page reads it: quoted, spaced and unquoted labels give the same text and verdict", async () => {
    // The comment comes last, so a mark read as other characters lands on the User-agent line.
    const rules = "User-agent: *\r\nDisallow: /private/\r\n# Café\r\n";
    const utf8 = new TextEncoder().encode(rules);
    const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
    const utf16le = (bom) => {
      const out = bom ? [0xff, 0xfe] : [];
      for (const ch of rules) { const c = ch.charCodeAt(0); out.push(c & 255, c >> 8); }
      return new Uint8Array(out);
    };
    const cp1252 = latin1(rules);
    // [name, bytes, Content-Type, whether /private/a is allowed as On-page reads the file]
    const files = [
      // (a) The UTF-8 mark wins: the quoted label is no label, and UTF-8 drops its mark.
      ["(a) UTF-8 mark, quoted iso-8859-1", utf8Bom, 'text/plain; charset="iso-8859-1"', false],
      // (b) A plain UTF-8 file under a quoted UTF-16 label is read as UTF-8.
      ["(b) UTF-8, quoted utf-16le", utf8, 'text/plain; charset="utf-16le"', false],
      // (c) A UTF-16LE file with its mark under a quoted label is read as UTF-8 too: no rules.
      ["(c) UTF-16LE mark, quoted utf-16le", utf16le(true), 'text/plain; charset="utf-16le"', true],
      ["single quotes, utf-16le", utf16le(true), "text/plain; charset='utf-16le'", true],
      ["space before =", utf16le(true), "text/plain; charset =utf-16le", true],
      ["spaces around =", utf16le(true), "text/plain; charset = utf-16le", true],
      ["space after =", cp1252, "text/plain; charset= windows-1252", false],
      // Unquoted labels are read by both.
      ["unquoted utf-16le with its mark", utf16le(true), "text/plain; charset=utf-16le", false],
      ["unquoted UTF-16LE without a mark", utf16le(false), "text/plain;charset=UTF-16LE", false],
      ["unquoted iso-8859-1", cp1252, "text/plain; charset=iso-8859-1", false],
      ["unquoted, upper case, then a parameter", cp1252, "text/plain; CHARSET=Windows-1252; format=flowed", false],
      ["unquoted iso-8859-1, UTF-8 mark", utf8Bom, "text/plain; charset=iso-8859-1", true],
      ["unknown label", utf8, "text/plain; charset=x-no-such-charset", false]
    ];
    const url = "https://www.example.com/robots.txt";
    for (const [name, bytes, type, allowed] of files) {
      vi.stubGlobal("fetch", async () => streamed(bytes, { url, headers: { "content-type": type }, chunk: 3 }));
      const list = await fetchPageText(url, { anyType: true, maxBytes: ROBOTS_MAX_BYTES });
      const [onPage] = await pageFetchAll([{ url, maxBytes: ROBOTS_MAX_BYTES }], 15_000);
      expect(list.text, name).toBe(onPage.text);
      const verdict = (r) => robotsPathVerdict(readRobots(r), "/private/a").allowed;
      expect([verdict(list), verdict(onPage)], name).toEqual([allowed, allowed]);
    }
  });

  it("41. an external AbortSignal aborts the request: state aborted, not a timeout", async () => {
    const ctrl = new AbortController();
    vi.stubGlobal("fetch", (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))));
    const pending = fetchPageText("https://www.example.com/a", { signal: ctrl.signal });
    ctrl.abort();
    expect(await pending).toMatchObject({ ok: false, status: 0, state: "aborted" });
    // Aborted before it starts: no request.
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    expect(await fetchPageText("https://www.example.com/b", { signal: ctrl.signal })).toMatchObject({ state: "aborted" });
    expect(spy).not.toHaveBeenCalled();
  });
});
