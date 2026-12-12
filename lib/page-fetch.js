import { readablePageError } from "./errors.js";
/**
 * Fetch URLs from inside the audited tab.
 *
 * Needle has no standing access to websites. When the user opens the popup,
 * Chrome grants `activeTab` for that tab, which lets the extension run a
 * function in the page. Requests made there come from the page's own origin,
 * so same-site files (the page itself, /robots.txt, /sitemap.xml, /llms.txt)
 * can be read without any host permission. Cross-site URLs only work when the
 * other server allows it (CORS); everything else needs the optional
 * "all sites" permission and is fetched by the popup or the background worker.
 */

/** How long one request may take, unpacking included. */
export const PAGE_FETCH_TIMEOUT_MS = 20 * 1000;

/**
 * @typedef {Object} FetchRequest
 * @property {string} url
 * @property {number} [maxBytes] - stop reading the body after this many bytes (packed bytes, when unpacking)
 * @property {boolean} [body=true] - false: headers and status only
 * @property {boolean} [unpack] - a gzip body (first bytes 1F 8B) is unpacked once, in the page, and read as UTF-8
 * @property {number} [maxUnpackedBytes] - stop after this many unpacked bytes (default: maxBytes)
 * @property {"follow"|"manual"} [redirect="follow"] - "manual": a redirect is not followed; it answers as an
 *   opaque redirect (status 0, opaqueRedirect), which tells a redirect from no answer when the target can't be read
 */

/**
 * @typedef {Object} FetchResult
 * @property {boolean} ok
 * @property {number} status - 0 on network error or timeout
 * @property {string} url - final URL after redirects
 * @property {boolean} [redirected]
 * @property {Record<string,string>} [headers] - lower-case names
 * @property {string} [text]
 * @property {boolean} [truncated]
 * @property {number} [ms]
 * @property {string} [error]
 * @property {true} [unpacked] - the body was gzip and was unpacked
 * @property {string} [unpackError] - "could not be unpacked": the gzip reader refused it (damaged, or bytes after
 *   its end, such as a second gzip member, which the Compression Standard doesn't read). text is then "".
 * @property {true} [opaqueRedirect] - redirect "manual" only: the server answered with a redirect, which the
 *   browser doesn't show (where it leads, its status and its headers stay hidden)
 */

/**
 * Run fetches inside the tab. Requires activeTab (granted when the popup opens).
 * @param {number} tabId
 * @param {FetchRequest[]} requests
 * @param {number} [timeoutMs]
 * @returns {Promise<FetchResult[]>}
 */
export async function fetchInPage(tabId, requests, timeoutMs = PAGE_FETCH_TIMEOUT_MS) {
  let res;
  try {
    [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: pageFetchAll,
      args: [requests, timeoutMs]
    });
  } catch (e) {
    // Chrome's own text ("Frame with ID 0 is showing error page") means nothing to a reader.
    throw new Error(readablePageError(e?.message), { cause: e });
  }
  if (!res || !Array.isArray(res.result)) throw new Error(readablePageError());
  return res.result;
}

/**
 * Make a fetcher bound to one tab, for lib functions that take `fetcher(requests)`.
 * @param {number} tabId
 * @returns {(requests: FetchRequest[]) => Promise<FetchResult[]>}
 */
export function pageFetcher(tabId) {
  return (requests) => fetchInPage(tabId, requests);
}

/**
 * Executed in the page's isolated world by chrome.scripting. Must be
 * self-contained: no imports, no closures over module scope.
 * Exported only so tests can run it directly.
 * @param {FetchRequest[]} requests
 * @param {number} timeoutMs
 * @returns {Promise<FetchResult[]>}
 */
export async function pageFetchAll(requests, timeoutMs) {
  async function readCapped(response, req) {
    const maxBytes = req.maxBytes || 3 * 1024 * 1024;
    const type = response.headers.get("content-type") || "";
    // The list of pages reads robots.txt's label alike (fileCharsetOf in lib/fetch-helper.js): change both together.
    const charset = (type.match(/charset=([^;\s]+)/i) || [])[1];
    let decoder;
    try { decoder = new TextDecoder(charset || "utf-8"); } catch { decoder = new TextDecoder("utf-8"); }
    if (!response.body || !response.body.getReader) {
      const t = await response.text();
      return { text: t.slice(0, maxBytes), truncated: t.length > maxBytes };
    }
    const reader = response.body.getReader();
    // Pieces read before deciding how to read the rest: a gzip body is told by its first two bytes,
    // which may come in two pieces.
    const first = [];
    if (req.unpack) {
      let have = 0;
      while (have < 2) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.byteLength) { first.push(value); have += value.byteLength; }
      }
      const byteAt = (i) => (first[0].byteLength > i ? first[0][i] : first[1]?.[i - first[0].byteLength]);
      if (have >= 2 && byteAt(0) === 0x1f && byteAt(1) === 0x8b) return unpack(reader, first, maxBytes, req.maxUnpackedBytes || maxBytes);
    }
    let text = "";
    let bytes = 0;
    let truncated = false;
    for (;;) {
      const { done, value } = first.length ? { done: false, value: first.shift() } : await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
      if (bytes >= maxBytes) {
        truncated = true;
        try { await reader.cancel(); } catch {}
        break;
      }
    }
    text += decoder.decode();
    return { text, truncated };
  }

  // A gzip body, unpacked with the browser's own DecompressionStream. The packed bytes go in slices of
  // at most 1 KB, each only when the unpacked side asks for more: deflate packs at most about 1,030 to 1,
  // so a file that unpacks to gigabytes (a "decompression bomb") never holds more than one slice's
  // output, about 1 MB, beyond what is kept. Packed bytes count against maxBytes, unpacked ones against
  // maxUnpacked; at either cap the reading stops and the result is truncated. The text is UTF-8, as
  // sitemaps must be: the Content-Type's charset describes the packed file. One layer only.
  async function unpack(reader, first, maxBytes, maxUnpacked) {
    const SLICE = 1024;
    let piece = null;
    let at = 0;
    let packed = 0;
    let cut = false; // Needle stopped feeding at maxBytes: the inflater then misses the end, which is no damage
    let failed = null; // the network failed or timed out while reading the packed bytes
    const source = new ReadableStream({
      async pull(controller) {
        while (!piece || at >= piece.byteLength) {
          let next;
          if (first.length) next = first.shift();
          else {
            try { next = await reader.read(); } catch (e) { failed = e; throw e; }
            if (next.done) { controller.close(); return; }
            next = next.value;
          }
          piece = next;
          at = 0;
        }
        if (packed >= maxBytes) {
          cut = true;
          controller.close();
          try { await reader.cancel(); } catch {}
          return;
        }
        const n = Math.min(SLICE, piece.byteLength - at, maxBytes - packed);
        controller.enqueue(piece.subarray(at, at + n));
        at += n;
        packed += n;
      },
      cancel() { return reader.cancel().catch(() => {}); }
    }, { highWaterMark: 0 });
    const out = source.pipeThrough(new DecompressionStream("gzip")).getReader();
    const decoder = new TextDecoder("utf-8");
    let text = "";
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await out.read();
        if (done) break;
        const keep = Math.min(value.byteLength, maxUnpacked - bytes);
        text += decoder.decode(value.subarray(0, keep), { stream: true });
        bytes += keep;
        if (bytes >= maxUnpacked) {
          try { await out.cancel(); } catch {}
          return { text: text + decoder.decode(), truncated: true, unpacked: true };
        }
      }
    } catch {
      if (failed) throw failed;
      // The gzip reader throws a TypeError both for damaged data and for data that ends early: only
      // Needle's own cut is "truncated".
      if (cut) return { text: text + decoder.decode(), truncated: true, unpacked: true };
      return { text: "", truncated: false, unpackError: "could not be unpacked" };
    }
    return { text: text + decoder.decode(), truncated: cut, unpacked: true };
  }

  async function one(req) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = Date.now();
    try {
      const response = await fetch(req.url, {
        method: "GET",
        credentials: "omit",
        redirect: req.redirect === "manual" ? "manual" : "follow",
        cache: "no-store",
        signal: ctrl.signal
      });
      const headers = {};
      response.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      let read = { text: "", truncated: false };
      if (req.body !== false) {
        read = await readCapped(response, req);
      } else {
        try { await response.body?.cancel(); } catch {}
      }
      return {
        ok: response.ok,
        status: response.status,
        url: response.url || req.url,
        redirected: response.redirected,
        headers,
        ...read,
        ...(response.type === "opaqueredirect" ? { opaqueRedirect: true } : {}),
        ms: Date.now() - t0
      };
    } catch (e) {
      return {
        ok: false,
        status: 0,
        url: req.url,
        // Plain words: the browser's own "Failed to fetch" means nothing to a reader.
        error: e && e.name === "AbortError" ? "Timed out" : /failed to fetch|networkerror|load failed/i.test(String(e && e.message)) ? "Could not connect" : String((e && e.message) || e)
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return Promise.all((requests || []).map(one));
}
