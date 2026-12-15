// Final check of 1.1.0, SEC2: router and other local-only names counted as public, so from a public page the
// link check requested them, the popup loaded images from them and a robots.txt Sitemap line to them was
// requested, while privacy.html says Needle doesn't request "your router's address and names that only work on
// your local network". Decided name by name (sources checked 15 December 2026):
//  - local now: the private top-level names of RFC 6762 Appendix G that weren't yet (.home, .corp, .intranet,
//    .private; .internal and .lan already were); ICANN Board resolution 2018.02.04.12 also keeps .home and .corp
//    out of the root zone. .test (RFC 6761, 6.2: only a private network's own server answers for it), .localdomain
//    and .localdomain6 (localhost.localdomain in /etc/hosts), and .ip (Telekom's Speedport routers answer at
//    speedport.ip; a two-letter top-level name is a country code, and IP is none): none of these is in IANA's root
//    zone list. fritz.box and the names under it: AVM's FRITZ!Box router answers there, and names its home
//    network's devices under it. .box itself is a delegated top-level domain: other .box names stay public.
//  - left public: .example and .invalid (RFC 6761: never answered anywhere, so a request reaches no device and
//    the link check rightly calls the link broken), and every delegated top-level domain.
import { describe, it, expect, vi, afterEach } from "vitest";
import { isLocalUrl, isOneWordHost } from "../lib/url-safety.js";
import { checkLinks } from "../lib/link-checker.js";
import { mayLoadPageImage } from "../lib/export.js";
import { analyzeTechnical } from "../lib/technical.js";

afterEach(() => vi.unstubAllGlobals());

const PAGE = "https://www.example.com/post";
const LOCAL_NAMES = [
  "http://router.home/", "http://router.home./", "http://hitronhub.home/admin", "http://speedport.ip/", "http://SPEEDPORT.IP/html/login/",
  "http://fritz.box/", "https://fritz.box:443/", "http://laptop.fritz.box/", "http://Fritz.Box./",
  "http://localhost.localdomain/", "http://localhost6.localdomain6/", "http://dc1.contoso.corp/", "http://wiki.intranet/",
  "http://nas.private/", "http://app.test/", "https://shop.test:8443/"
];
const PUBLIC_NAMES = [
  "https://example.homes/", "https://www.home.com/", "https://shop.box/", "https://notfritz.box/", "https://fritz.box.example.com/",
  "https://a.zip/", "https://corp.com/", "https://www.ip.com/", "https://contest.com/", "https://www.example/", "https://x.invalid/",
  "https://example.com/", "https://my.homedepot.com/", "https://shop.ipa.example/"
];

describe("isLocalUrl: router and other local-only names", () => {
  it.each(LOCAL_NAMES)("%s is local", (u) => expect(isLocalUrl(u)).toBe(true));
  it.each(PUBLIC_NAMES)("%s stays public", (u) => expect(isLocalUrl(u)).toBe(false));
  it("they are not one-word hosts: the link check skips them instead of calling them broken", () => {
    for (const u of LOCAL_NAMES) expect(isOneWordHost(u), u).toBe(false);
  });
});

describe("from a public page, nothing is requested from them", () => {
  it("the link check sends no request and reports each as skipped", async () => {
    const asked = [];
    vi.stubGlobal("fetch", async (url, init) => { asked.push(`${init?.method} ${url}`); return { status: 200, url, redirected: false, type: "basic" }; });
    const results = await checkLinks([...LOCAL_NAMES, "https://www.example.com/about"], undefined, PAGE);
    expect(asked).toEqual(["HEAD https://www.example.com/about"]);
    expect(results.filter((r) => r.kind === "skipped").map((r) => r.url).sort()).toEqual([...LOCAL_NAMES].sort());
  });

  it("their images are not loaded, unless the audited page is on the local network too", () => {
    for (const u of LOCAL_NAMES) expect(mayLoadPageImage(`${u}logo.png`, PAGE), u).toBe(false);
    expect(mayLoadPageImage("http://fritz.box/logo.png", "http://fritz.box/")).toBe(true);
    expect(mayLoadPageImage("https://shop.box/logo.png", PAGE)).toBe(true);
  });

  it("a robots.txt Sitemap line to one is not requested", async () => {
    const asked = [];
    const fetcher = async (requests) => requests.map((r) => {
      asked.push(r.url);
      if (r.url === PAGE) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/html" }, text: "<!doctype html><title>Page</title>" };
      if (r.url.endsWith("/robots.txt")) return { ok: true, status: 200, url: r.url, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\nSitemap: http://speedport.ip/sitemap.xml\nSitemap: http://router.home/s.xml\n" };
      return { ok: false, status: 404, url: r.url, headers: {}, text: "" };
    });
    const tech = await analyzeTechnical(PAGE, fetcher);
    expect(asked.filter((u) => /speedport|router\.home/.test(u))).toEqual([]);
    expect(tech.sitemap).toMatchObject({ ok: false, url: "http://speedport.ip/sitemap.xml" });
  });
});
