/**
 * Where a request for a page-chosen address goes, and which ones are never made.
 *
 * Needle's own requests (the page, /robots.txt, /llms.txt) run in the audited tab: the page's origin can
 * read its own files without any permission (lib/page-fetch.js). Addresses the page or its robots.txt
 * chose (sitemaps and the files they list, later the missing-page probe and the other host in the
 * release check) go through routedFetcher: the page's own origin through the tab, another origin
 * through the extension page when the user granted access to websites (the tab can't read another site:
 * CORS), and none to the user's own network from a public page.
 */

import { pageFetchAll, PAGE_FETCH_TIMEOUT_MS } from "./page-fetch.js";
import { isLocalUrl } from "./url-safety.js";

/**
 * @typedef {import("./page-fetch.js").FetchRequest} FetchRequest
 * @typedef {import("./page-fetch.js").FetchResult} FetchResult
 * @typedef {(requests: FetchRequest[]) => Promise<FetchResult[]>} Fetcher
 */

/** Why an answer is given without a request, or dropped. */
const NOT_REQUESTED = {
  local: "local-network address, not requested",
  web: "not a web address, not requested",
  redirect: "redirected to a local-network address, not read"
};

/**
 * Is this address on the user's own network (a router, a NAS, http://intranet/) while the audited page
 * is public? Such an address, when a page chose it, is not requested. A local page may reach its own
 * network.
 * @param {string} pageUrl - the audited page
 * @returns {(url: string) => boolean}
 */
export const localTarget = (pageUrl) => (url) => !isLocalUrl(pageUrl) && isLocalUrl(url);

/**
 * The same requests as pageFetchAll, made from the extension page itself (the popup or the side panel):
 * the same result shape, caps, unpacking and deadline, and no cookies. Another site's answer is readable
 * only when the user granted access to websites (ALL_SITES in lib/permissions.js); check that first.
 * @param {number} [timeoutMs]
 * @returns {Fetcher}
 */
export function extensionFetcher(timeoutMs = PAGE_FETCH_TIMEOUT_MS) {
  return (requests) => pageFetchAll(requests, timeoutMs);
}

/**
 * A fetcher for addresses a page or its robots.txt chose:
 * - each address is first resolved against the page, as fetch() in the tab would ("//10.0.0.1/s.xml",
 *   "\\10.0.0.1\s.xml"), and the resolved address is what is judged and requested;
 * - an address that isn't http(s), or doesn't parse, is answered without a request:
 *   {ok: false, status: 0, error: "not a web address, not requested", refused: "web"};
 * - so is a local-network or one-word address from a public page (isLocalUrl), with refused: "local";
 * - the page's own origin goes through `inPage`, another origin through `extension` when given, else
 *   through `inPage` (CORS decides, as before 1.1.0); with no `inPage`, everything goes through `extension`;
 * - an answer that redirected into the local network is dropped, its text not kept (refused: "redirect").
 *   The request itself was made: an address can't be known to redirect before it is requested.
 * `allowOrigin` lets one origin the user typed through even when it is local (the release check).
 * Each fetcher is called once per batch; the answers come back in the order of the requests.
 * @param {{inPage: Fetcher|null, extension?: Fetcher|null, origin: string, pageUrl: string, allowOrigin?: string}} opts
 * @returns {Fetcher}
 */
export function routedFetcher({ inPage, extension = null, origin, pageUrl, allowOrigin = "" }) {
  const isLocal = localTarget(pageUrl);
  /** @param {"local"|"web"|"redirect"} why */
  const refused = (url, why) => ({ ok: false, status: 0, url, error: NOT_REQUESTED[why], refused: why });
  const allowed = (url) => { try { return !!allowOrigin && new URL(url).origin === allowOrigin; } catch { return false; } };
  return async (requests) => {
    const out = new Array(requests.length);
    /** @type {Map<Fetcher, Array<{i: number, req: FetchRequest}>>} */
    const groups = new Map();
    requests.forEach((req, i) => {
      let u = null;
      try { if (String(req.url ?? "").trim()) u = new URL(req.url, pageUrl); } catch {}
      if (!u || (u.protocol !== "http:" && u.protocol !== "https:")) { out[i] = refused(u?.href || String(req.url ?? ""), "web"); return; }
      if (!allowed(u.href) && isLocal(u.href)) { out[i] = refused(u.href, "local"); return; }
      const fetcher = u.origin === origin ? (inPage || extension) : (extension || inPage);
      if (!fetcher) { out[i] = { ok: false, status: 0, url: u.href, error: "Could not connect" }; return; }
      if (!groups.has(fetcher)) groups.set(fetcher, []);
      groups.get(fetcher).push({ i, req: { ...req, url: u.href } });
    });
    await Promise.all([...groups].map(async ([fetcher, items]) => {
      const answers = await fetcher(items.map((x) => x.req));
      items.forEach(({ i, req }, k) => {
        const r = answers?.[k];
        out[i] = r?.url && !allowed(r.url) && isLocal(r.url) ? refused(req.url, "redirect") : r;
      });
    }));
    return out;
  };
}
