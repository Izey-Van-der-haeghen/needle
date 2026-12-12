// Step 13 of 1.1.0 (X18): compressed sitemaps. pageFetchAll unpacks a gzip body when it is asked to, in
// slices of at most 1 KB, under two caps, in the tab or in the extension page; the readers report what
// they couldn't unpack as neutral (notes/design-1.1.0/release-technical.md 1.2 and 2.4, review M2, M3,
// m13, m16 and m17). The gzip bytes are real (node:zlib), and Node's DecompressionStream does the work.
import { describe, it, expect, vi, afterEach } from "vitest";
import vm from "node:vm";
import { gzipSync, inflateRawSync, createGunzip } from "node:zlib";
import * as pageFetch from "../lib/page-fetch.js";
import * as technical from "../lib/technical.js";
import * as sitemaps from "../lib/sitemap-check.js";
import { collectFindings } from "../lib/findings.js";
import { buildHtmlReport } from "../lib/export.js";
import { JSDOM } from "jsdom";

const { pageFetchAll } = pageFetch;
const RealDecompressionStream = globalThis.DecompressionStream;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const MB = 1024 * 1024;
const PAGE = "https://www.example.com/p";
const URLSET = (...locs) => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map((l) => `<url><loc>${l}</loc></url>`).join("")}</urlset>`;
const gz = (s) => new Uint8Array(gzipSync(typeof s === "string" ? Buffer.from(s, "utf8") : s));
/** A body that arrives in pieces of `size` bytes, handed out only when read, as a network body does. */
const body = (bytes, size = 64 * 1024) => {
  let at = 0;
  return new ReadableStream({
    pull(c) {
      if (at >= bytes.length) { c.close(); return; }
      c.enqueue(bytes.slice(at, at + size));
      at += size;
    }
  }, { highWaterMark: 0 });
};
const answer = (bytes, headers = { "content-type": "application/x-gzip" }, size) => new Response(body(bytes, size), { status: 200, headers });
const serve = (response) => vi.stubGlobal("fetch", vi.fn(async () => response));
const one = async (req) => (await pageFetchAll([{ url: "https://www.example.com/sitemap.xml.gz", ...req }], 20000))[0];

/**
 * DecompressionStream as the Compression Standard says and Chrome does: input left after the end of the
 * gzip data is a TypeError. Node's own reads a second gzip member instead, so two-member files need this.
 */
class StandardDecompressionStream {
  constructor() {
    const parts = [];
    const t = new TransformStream({
      transform(chunk) { parts.push(Buffer.from(chunk)); },
      flush(c) {
        const all = Buffer.concat(parts);
        // gzipSync writes a 10-byte header and an 8-byte trailer around the deflate data.
        const { buffer, engine } = inflateRawSync(all.subarray(10), { info: true });
        if (all.length > 10 + engine.bytesWritten + 8) throw new TypeError("Junk found after end of compressed data.");
        c.enqueue(new Uint8Array(buffer));
      }
    });
    this.writable = t.writable;
    this.readable = t.readable;
  }
}

/**
 * A DecompressionStream built as the Compression Standard builds it, a TransformStream: each piece is
 * unpacked whole, and the next piece waits until the unpacked side has been read (Chrome's works so).
 * Node's own reads its whole input ahead (its stream adapter buffers), so it can't show how much of a
 * file Needle hands out. This one counts the packed bytes it was given and the largest piece.
 */
const countingStandardDecompressionStream = (stats) => class {
  constructor() {
    const gunzip = createGunzip();
    let out;
    gunzip.on("data", (d) => { try { out.enqueue(new Uint8Array(d)); } catch {} });
    const t = new TransformStream({
      start(c) { out = c; },
      transform(chunk) {
        stats.fed += chunk.byteLength;
        stats.largest = Math.max(stats.largest, chunk.byteLength);
        return new Promise((resolve, reject) => gunzip.write(chunk, (e) => (e ? reject(new TypeError(e.message)) : resolve())));
      },
      flush() { return new Promise((resolve, reject) => { gunzip.once("error", (e) => reject(new TypeError(e.message))); gunzip.end(resolve); }); }
    });
    this.writable = t.writable;
    this.readable = t.readable;
  }
};

describe("pageFetchAll unpacks a gzip body when asked (X18)", () => {
  it("unpacks a .xml.gz sitemap, and reads it as UTF-8 whatever charset the packed file was sent with", async () => {
    const xml = URLSET("https://www.example.com/café");
    serve(answer(gz(xml), { "content-type": "application/x-gzip; charset=iso-8859-1" }));
    expect(await one({ unpack: true })).toMatchObject({ ok: true, status: 200, unpacked: true, truncated: false, text: xml });
  });

  it("unpacks a .txt.gz sitemap", async () => {
    const list = "https://www.example.com/a\nhttps://www.example.com/b\n";
    serve(answer(gz(list), { "content-type": "application/gzip" }));
    expect(await one({ url: "https://www.example.com/urls.txt.gz", unpack: true })).toMatchObject({ ok: true, unpacked: true, text: list });
  });

  it("tells gzip from text even when the first piece holds one byte (review n3)", async () => {
    const xml = URLSET(PAGE);
    serve(answer(gz(xml), undefined, 1));
    expect(await one({ unpack: true })).toMatchObject({ unpacked: true, text: xml });
  });

  it("without unpack, returns a gzip body as before", async () => {
    serve(answer(gz(URLSET(PAGE))));
    const r = await one({});
    expect(r.unpacked).toBeUndefined();
    expect(r.unpackError).toBeUndefined();
    expect(r.text.charCodeAt(0)).toBe(0x1f);
  });

  it("leaves a body the browser already decoded (Content-Encoding) alone", async () => {
    const xml = URLSET(PAGE);
    serve(answer(new TextEncoder().encode(xml), { "content-type": "application/xml" }));
    const r = await one({ unpack: true });
    expect(r).toMatchObject({ ok: true, text: xml, truncated: false });
    expect(r.unpacked).toBeUndefined();
  });

  it("a damaged file gives unpackError, keeps status and ok, and doesn't throw", async () => {
    serve(new Response(new Uint8Array([0x1f, 0x8b, ...new TextEncoder().encode("these bytes are not deflate data at all")]), { status: 200 }));
    const r = await one({ unpack: true });
    expect(r).toMatchObject({ ok: true, status: 200, text: "", truncated: false, unpackError: "could not be unpacked" });
    expect(r.unpacked).toBeUndefined();
  });

  it("bytes after the end of the gzip data are an error too (review M3): unpackError, not a crash", async () => {
    serve(answer(new Uint8Array([...gz(URLSET(PAGE)), ...new TextEncoder().encode("junk")])));
    expect(await one({ unpack: true })).toMatchObject({ ok: true, status: 200, text: "", unpackError: "could not be unpacked" });
  });

  it("a two-member gzip, under a DecompressionStream that follows the standard (review M3): unpackError", async () => {
    vi.stubGlobal("DecompressionStream", StandardDecompressionStream);
    serve(answer(new Uint8Array([...gz(URLSET(PAGE)), ...gz(URLSET(`${PAGE}2`))])));
    expect(await one({ unpack: true })).toMatchObject({ ok: true, status: 200, text: "", unpackError: "could not be unpacked" });
    // One member reads fine under the same decompressor.
    serve(answer(gz(URLSET(PAGE))));
    expect(await one({ unpack: true })).toMatchObject({ unpacked: true, text: URLSET(PAGE) });
  });

  it("a file cut at the packed cap is truncated, not damaged, with the part that was unpacked", async () => {
    const xml = URLSET(...Array.from({ length: 4000 }, (_, i) => `https://www.example.com/page-${i * 7919}`));
    const packed = gz(xml);
    expect(packed.length).toBeGreaterThan(8 * 1024);
    serve(answer(packed, undefined, 1000));
    const r = await one({ unpack: true, maxBytes: 4 * 1024, maxUnpackedBytes: 10 * MB });
    expect(r.unpackError).toBeUndefined();
    expect(r).toMatchObject({ ok: true, truncated: true, unpacked: true });
    expect(r.text.length).toBeGreaterThan(1000);
    expect(xml.startsWith(r.text)).toBe(true);
  });

  it("stops at maxUnpackedBytes when it is smaller than maxBytes", async () => {
    const xml = URLSET(...Array.from({ length: 2000 }, (_, i) => `https://www.example.com/p${i}`));
    serve(answer(gz(xml)));
    const r = await one({ unpack: true, maxBytes: 10 * MB, maxUnpackedBytes: 1000 });
    expect(r).toMatchObject({ truncated: true, unpacked: true, text: xml.slice(0, 1000) });
  });

  it("unpacks only a body whose first two bytes are 1F 8B: 1F then another byte is read as text (P2)", async () => {
    serve(answer(new Uint8Array([0x1f, 0x41, 0x62, 0x63]), { "content-type": "text/plain" }));
    const r = await one({ unpack: true });
    expect(r).toMatchObject({ ok: true, text: "\x1fAbc", truncated: false });
    expect(r.unpacked).toBeUndefined();
    expect(r.unpackError).toBeUndefined();
  });

  it("hands the inflater no more packed bytes than maxBytes, even mid-slice, and cancels the download there (P8, P19)", async () => {
    const xml = URLSET(...Array.from({ length: 4000 }, (_, i) => `https://www.example.com/page-${i * 7919}`));
    const stats = { fed: 0, largest: 0 };
    vi.stubGlobal("DecompressionStream", countingStandardDecompressionStream(stats));
    let cancelled = false;
    const packed = gz(xml);
    let at = 0;
    serve(new Response(new ReadableStream({
      pull(c) { if (at >= packed.length) { c.close(); return; } c.enqueue(packed.slice(at, at + 64 * 1024)); at += 64 * 1024; },
      cancel() { cancelled = true; }
    }, { highWaterMark: 0 }), { status: 200, headers: { "content-type": "application/x-gzip" } }));
    // 4,000 is no multiple of the 1 KB slice: the last slice is cut to fit.
    const r = await one({ unpack: true, maxBytes: 4000, maxUnpackedBytes: 10 * MB });
    expect(r).toMatchObject({ ok: true, truncated: true, unpacked: true });
    expect(stats.fed).toBe(4000);
    expect(cancelled).toBe(true);
  });

  it("without maxUnpackedBytes, the unpacked text stops at maxBytes (P11)", async () => {
    const xml = URLSET(...Array.from({ length: 2000 }, (_, i) => `https://www.example.com/p${i}`));
    serve(answer(gz(xml)));
    expect(await one({ unpack: true, maxBytes: 1000 })).toMatchObject({ truncated: true, unpacked: true, text: xml.slice(0, 1000) });
  });

  it("a file that fails after some of it was unpacked keeps none of that text (P16)", async () => {
    // A decompressor that hands out text for each piece it is given, then fails at the end, as one does on bytes
    // after the end of the gzip data.
    vi.stubGlobal("DecompressionStream", class {
      constructor() {
        const t = new TransformStream({
          transform(chunk, c) { c.enqueue(new TextEncoder().encode(`<url><loc>${PAGE}</loc></url>`)); },
          flush() { throw new TypeError("Junk found after end of compressed data."); }
        });
        this.writable = t.writable;
        this.readable = t.readable;
      }
    });
    const xml = URLSET(...Array.from({ length: 4000 }, (_, i) => `https://www.example.com/page-${i * 7919}`));
    serve(answer(gz(xml)));
    const r = await one({ unpack: true, maxBytes: 10 * MB, maxUnpackedBytes: 10 * MB });
    expect(r).toMatchObject({ ok: true, status: 200, text: "", truncated: false, unpackError: "could not be unpacked" });
  });

  it("unpacks one layer only: a file compressed twice still reads as compressed", async () => {
    serve(answer(gz(gz(URLSET(PAGE)))));
    const r = await one({ unpack: true });
    expect(r.unpacked).toBe(true);
    expect(r.text.charCodeAt(0)).toBe(0x1f);
    expect(sitemaps.sitemapKind(r.text, "https://www.example.com/sitemap.xml.gz", "application/x-gzip", { unpacked: true })).toBe("gzip");
  });

  it("a decompression bomb stops at the unpacked cap, after only a few kilobytes of it were unpacked (review m16)", async () => {
    // 32 MB of zeros packs into about 32 KB (about 1,030 to 1, deflate's limit).
    const bomb = gz(Buffer.alloc(32 * MB));
    expect(bomb.length).toBeGreaterThan(30 * 1024);
    const cap = 5 * MB;
    const stats = { fed: 0, largest: 0 };
    vi.stubGlobal("DecompressionStream", countingStandardDecompressionStream(stats));
    serve(answer(bomb));
    const r = await one({ unpack: true, maxBytes: cap, maxUnpackedBytes: cap });
    expect(r).toMatchObject({ ok: true, truncated: true, unpacked: true });
    expect(r.text.length).toBe(cap);
    // Slices of at most 1 KB, and no more of the bomb than the cap needs plus a few slices in flight.
    expect(stats.largest).toBeLessThanOrEqual(1024);
    expect(stats.fed).toBeLessThan(cap / 1000 + 4 * 1024);
    // Node's own DecompressionStream gives the same text.
    vi.stubGlobal("DecompressionStream", RealDecompressionStream);
    serve(answer(bomb));
    expect(await one({ unpack: true, maxBytes: cap, maxUnpackedBytes: cap })).toMatchObject({ truncated: true, unpacked: true, text: r.text });
  });

  it("a connection that breaks while unpacking is no damaged file", async () => {
    const packed = gz(URLSET(PAGE));
    let sent = false;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
      pull(c) {
        if (!sent) { sent = true; c.enqueue(packed.slice(0, 12)); return; }
        c.error(new TypeError("network error"));
      }
    }), { status: 200 })));
    const r = await one({ unpack: true });
    expect(r.unpackError).toBeUndefined();
    expect(r).toMatchObject({ ok: false, status: 0, error: "network error" });
  });

  it("the 20-second deadline covers the unpacking too", async () => {
    vi.useFakeTimers();
    const packed = gz(URLSET(PAGE));
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      let sent = false;
      return new Response(new ReadableStream({
        pull(c) {
          if (!sent) { sent = true; c.enqueue(packed.slice(0, 12)); return undefined; }
          // The rest never comes, until Needle gives up.
          return new Promise((resolve) => init.signal.addEventListener("abort", () => { c.error(new DOMException("The operation was aborted.", "AbortError")); resolve(); }));
        }
      }), { status: 200 });
    }));
    const pending = pageFetchAll([{ url: "https://www.example.com/sitemap.xml.gz", unpack: true }], 20000);
    await vi.advanceTimersByTimeAsync(20000);
    expect((await pending)[0]).toEqual({ ok: false, status: 0, url: "https://www.example.com/sitemap.xml.gz", error: "Timed out" });
  });
});

describe("pageFetchAll is self-contained (review m17)", () => {
  it("runs in a fresh context that has only the web APIs it names, and unpacks there", async () => {
    const xml = URLSET(PAGE);
    const context = vm.createContext({
      fetch: async () => answer(gz(xml)),
      AbortController, TextDecoder, ReadableStream, DecompressionStream: RealDecompressionStream, setTimeout, clearTimeout
    });
    const isolated = vm.runInContext(`(${pageFetchAll.toString()})`, context);
    const [r] = await isolated([{ url: "https://www.example.com/sitemap.xml.gz", unpack: true }, { url: "https://www.example.com/x" }], 20000);
    expect(r).toMatchObject({ ok: true, status: 200, unpacked: true, text: xml });
  });
});

describe("sitemapKind after unpacking (review M2)", () => {
  const GZ = "https://www.example.com/sitemap.xml.gz";
  it("a .txt.gz list of addresses is a text sitemap, though its type says gzip", () => {
    expect(sitemaps.sitemapKind("https://www.example.com/a\nhttps://www.example.com/b\n", "https://www.example.com/urls.txt.gz", "application/gzip", { unpacked: true })).toBe("text");
  });
  it("so is one the browser already decoded", () => {
    expect(sitemaps.sitemapKind("https://www.example.com/a\n", "https://www.example.com/urls.txt.gz", "application/gzip")).toBe("text");
  });
  it("RSS and XML read as themselves after unpacking", () => {
    const rss = '<?xml version="1.0"?><rss version="2.0"><channel><item><link>https://www.example.com/a</link></item></channel></rss>';
    expect(sitemaps.sitemapKind(rss, "https://www.example.com/feed.xml.gz", "application/x-gzip", { unpacked: true })).toBe("rss");
    expect(sitemaps.sitemapKind(URLSET(PAGE), GZ, "application/x-gzip", { unpacked: true })).toBe("urlset");
  });
  it("an empty answer at a .gz address is no compressed file", () => {
    expect(sitemaps.sitemapKind("", GZ, "application/x-gzip")).toBeNull();
    expect(sitemaps.sitemapKind("  \n", GZ, "")).toBeNull();
    expect(sitemaps.sitemapKind("", GZ, "application/x-gzip", { unpacked: true })).toBeNull();
  });
  it("an unpacked file of something else is no sitemap, not a compressed one", () => {
    expect(sitemaps.sitemapKind("plain words, no addresses", GZ, "application/x-gzip", { unpacked: true })).toBeNull();
  });
  it("after unpacking, a text/plain type doesn't make a list of addresses a text sitemap: only a .txt address does (S2)", () => {
    expect(sitemaps.sitemapKind("https://www.example.com/a\n", "https://www.example.com/s.gz", "text/plain", { unpacked: true })).toBeNull();
    expect(sitemaps.sitemapKind("https://www.example.com/a\n", "https://www.example.com/s", "text/plain")).toBe("text");
  });
  it("a body that arrived compressed and wasn't unpacked is still 'gzip'", () => {
    expect(sitemaps.sitemapKind("\x1f�\b\0\0", GZ, "application/x-gzip")).toBe("gzip");
    expect(sitemaps.sitemapKind("\x1f�\b\0\0", GZ, "application/x-gzip", { unpacked: true })).toBe("gzip");
  });
});

/** The server check's fetcher in the tab: the real pageFetchAll on a fetch() that serves these files. */
const filesServer = (files) => {
  const requests = [];
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    const f = files[url];
    if (f === undefined) return new Response("", { status: 404 });
    const { bytes, headers = {} } = f instanceof Uint8Array ? { bytes: f } : typeof f === "string" ? { bytes: new TextEncoder().encode(f), headers: { "content-type": "text/plain" } } : f;
    return new Response(bytes, { status: 200, headers });
  }));
  return { requests, fetcher: async (reqs) => { requests.push(...reqs); return pageFetchAll(reqs, 20000); } };
};
const site = (robots, files) => filesServer({ [PAGE]: { bytes: new TextEncoder().encode("<p>x</p>"), headers: { "content-type": "text/html" } }, "https://www.example.com/robots.txt": robots, ...files });
const onpage = { url: PAGE, canonical: PAGE, title: "T", description: "", headings: [], links: { details: [] }, images: [], schema: [] };
const sitemapFinding = (tech) => collectFindings({ onpage, tech }).find((f) => f.id === "sitemap");

describe("the server check reads compressed sitemaps", () => {
  it("a .xml.gz sitemap is valid, with its addresses counted, read with the 5 MB caps", async () => {
    const s = site("Sitemap: https://www.example.com/sitemap.xml.gz\n", { "https://www.example.com/sitemap.xml.gz": gz(URLSET(PAGE, `${PAGE}2`)) });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toEqual({ ok: true, status: 200, url: "https://www.example.com/sitemap.xml.gz", format: "xml", urlCount: 2, isIndex: false, truncated: false, compressed: true });
    expect(sitemapFinding(tech)).toBeUndefined();
    expect(s.requests.find((r) => r.url.endsWith(".gz"))).toMatchObject({ unpack: true, maxBytes: 5 * MB, maxUnpackedBytes: 5 * MB });
  });

  it("a .txt.gz sitemap is a valid text file", async () => {
    const s = site("Sitemap: https://www.example.com/urls.txt.gz\n", { "https://www.example.com/urls.txt.gz": { bytes: gz(`${PAGE}\n${PAGE}2\n`), headers: { "content-type": "application/gzip" } } });
    expect((await technical.analyzeTechnical(PAGE, s.fetcher)).sitemap).toMatchObject({ ok: true, format: "text", urlCount: 2, compressed: true });
  });

  it("'Needle couldn't unpack this compressed file' is neutral, with no finding (review M3)", async () => {
    const cases = {
      damaged: new Uint8Array([0x1f, 0x8b, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      twice: gz(gz(URLSET(PAGE)))
    };
    for (const [name, bytes] of Object.entries(cases)) {
      const s = site("Sitemap: https://www.example.com/sitemap.xml.gz\n", { "https://www.example.com/sitemap.xml.gz": bytes });
      const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
      expect(tech.sitemap, name).toEqual({ ok: false, status: 200, url: "https://www.example.com/sitemap.xml.gz", unchecked: true, reason: "Needle couldn't unpack this compressed file" });
      expect(sitemapFinding(tech), name).toBeUndefined();
    }
  });

  it("so is a two-member file under a decompressor that follows the standard", async () => {
    vi.stubGlobal("DecompressionStream", StandardDecompressionStream);
    const s = site("Sitemap: https://www.example.com/sitemap.xml.gz\n", { "https://www.example.com/sitemap.xml.gz": new Uint8Array([...gz(URLSET(PAGE)), ...gz(URLSET(`${PAGE}2`))]) });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toMatchObject({ ok: false, unchecked: true, reason: "Needle couldn't unpack this compressed file" });
    expect(sitemapFinding(tech)).toBeUndefined();
  });

  it("an empty answer at a .gz address is no sitemap, not a file Needle couldn't unpack (review M2)", async () => {
    const s = site("Sitemap: https://www.example.com/sitemap.xml.gz\n", { "https://www.example.com/sitemap.xml.gz": { bytes: new Uint8Array(0), headers: { "content-type": "application/x-gzip" } } });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toMatchObject({ ok: false, reason: "not a sitemap (HTML, empty or another kind of file)" });
    expect(tech.sitemap.unchecked).toBeUndefined();
  });

  // The browser round of 1.1.0, part 2 (F5): a file that unpacks to zeros is neither HTML nor empty.
  it("a gzip file that unpacks to zeros is no sitemap, and its reason covers a file of another kind", async () => {
    const s = site("Sitemap: https://www.example.com/sitemap.xml.gz\n", { "https://www.example.com/sitemap.xml.gz": { bytes: gz(new Uint8Array(4096)), headers: { "content-type": "application/x-gzip" } } });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toEqual({ ok: false, status: 200, url: "https://www.example.com/sitemap.xml.gz", reason: "not a sitemap (HTML, empty or another kind of file)" });
    expect(sitemapFinding(tech)).toMatchObject({ severity: "low", examples: ["https://www.example.com/sitemap.xml.gz: not a sitemap (HTML, empty or another kind of file)"],
      fix: "Make the sitemap address serve the sitemap itself (XML, RSS, Atom or a text list of URLs), not a web page." });
  });

  it("an unpacked HTML page sent as gzip is no sitemap, with the finding, not a file Needle couldn't unpack (T11)", async () => {
    const s = site("Sitemap: https://www.example.com/sitemap.xml.gz\n", { "https://www.example.com/sitemap.xml.gz": { bytes: gz("<!doctype html><html><head><title>Not found</title></head><body>Not found</body></html>"), headers: { "content-type": "application/x-gzip" } } });
    const tech = await technical.analyzeTechnical(PAGE, s.fetcher);
    expect(tech.sitemap).toEqual({ ok: false, status: 200, url: "https://www.example.com/sitemap.xml.gz", reason: "not a sitemap (HTML, empty or another kind of file)" });
    expect(sitemapFinding(tech)).toMatchObject({ severity: "low" });
  });

  it("the report says the sitemap was compressed", () => {
    const page = { url: PAGE, title: "A title", description: "", canonical: PAGE, robots: "", lang: "en", headings: [], images: [], schema: [], hreflang: [], links: { details: [] }, og: {} };
    const tech = { status: 200, finalUrl: PAGE, redirected: false, fetchError: null, headers: {},
      robotsTxt: { ok: true, status: 200, text: "", sitemaps: ["https://www.example.com/sitemap.xml.gz"], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } },
      sitemap: { ok: true, status: 200, url: "https://www.example.com/sitemap.xml.gz", format: "xml", urlCount: 2, isIndex: false, truncated: false, compressed: true }, raw: null };
    const doc = new JSDOM(buildHtmlReport({ url: PAGE, onpage: page, technical: tech, geo: null, health: null, verdict: null, theme: "light", version: "0.0.0", offpage: null })).window.document;
    const row = [...doc.querySelectorAll("tr")].find((tr) => tr.querySelector("th")?.textContent === "/sitemap.xml.gz");
    expect(row.querySelector("td").textContent.replace(/\s+/g, " ").trim()).toBe("✓ valid (compressed)");
  });
});

describe("'Is this page in the sitemap?' reads compressed sitemaps", () => {
  it("finds the page in a .gz file that a sitemap index lists, read with the 10 MB caps", async () => {
    const INDEX = "https://www.example.com/sitemap_index.xml";
    const s = filesServer({
      [INDEX]: { bytes: new TextEncoder().encode(`<sitemapindex><sitemap><loc>https://www.example.com/a.xml.gz</loc></sitemap></sitemapindex>`), headers: { "content-type": "application/xml" } },
      "https://www.example.com/a.xml.gz": gz(URLSET(PAGE))
    });
    const r = await sitemaps.findInSitemaps(PAGE, [INDEX], s.fetcher);
    expect(r).toMatchObject({ found: true, sitemap: "https://www.example.com/a.xml.gz", unread: 0 });
    expect(s.requests.map((q) => [q.unpack, q.maxBytes, q.maxUnpackedBytes])).toEqual([[true, 10 * MB, 10 * MB], [true, 10 * MB, 10 * MB]]);
  });

  it("counts a file it couldn't unpack as unread, by that cause", async () => {
    const s = filesServer({ "https://www.example.com/a.xml.gz": new Uint8Array([0x1f, 0x8b, 9, 9, 9, 9, 9, 9, 9, 9]) });
    const r = await sitemaps.findInSitemaps(PAGE, ["https://www.example.com/a.xml.gz"], s.fetcher);
    expect(r).toMatchObject({ found: false, unread: 1, unreadable: true, unreadBy: { compressed: 1 } });
  });

  it("an unpacked HTML page is counted as no sitemap (S13), and a file compressed twice as compressed (S12)", async () => {
    const s = filesServer({
      "https://www.example.com/a.xml.gz": { bytes: gz("<!doctype html><html><body>Not found</body></html>"), headers: { "content-type": "application/x-gzip" } },
      "https://www.example.com/b.xml.gz": gz(gz(URLSET(PAGE)))
    });
    expect(await sitemaps.findInSitemaps(PAGE, ["https://www.example.com/a.xml.gz"], s.fetcher)).toMatchObject({ unread: 1, unreadBy: { notSitemap: 1 } });
    expect(await sitemaps.findInSitemaps(PAGE, ["https://www.example.com/b.xml.gz"], s.fetcher)).toMatchObject({ unread: 1, unreadBy: { compressed: 1 } });
  });

  it("a .gz file that unpacks to more than 10 MB is read in part, not counted as unread", async () => {
    // About 11 MB of addresses, the page last: past the 10 MB Needle unpacks.
    const many = Array.from({ length: 180000 }, (_, i) => `<url><loc>https://www.example.com/products/item-${String(i).padStart(7, "0")}</loc></url>`).join("");
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${many}<url><loc>${PAGE}</loc></url></urlset>`;
    expect(xml.length).toBeGreaterThan(10 * MB);
    const s = filesServer({ "https://www.example.com/big.xml.gz": gz(xml) });
    const r = await sitemaps.findInSitemaps(PAGE, ["https://www.example.com/big.xml.gz"], s.fetcher);
    expect(r).toEqual({ found: false, sitemap: null, filesRead: 1, unread: 0, partial: 1, complete: false, unreadable: false, unreadBy: {} });
    expect(sitemaps.sitemapCheckHint(r).text).toBe("Pages you want in Google belong in the sitemap. Needle read only the first 10 MB of one sitemap file, and this page isn't in that part.");
  });
});
