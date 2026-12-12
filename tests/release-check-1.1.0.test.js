// Step 23 of 1.1.0 (C2, reduced): the release check (this page's path on a staging or other host, against
// live) and the automatic local-refs finding. notes/design-1.1.0/PLAN.md step 23; release-technical.md
// sections 5 and 6, with the review's corrections (review/release-technical.md m10, m11, M8 and the
// "smaller version"): the leak list plus the indexing fields, no counting per host, no snapshot fallback,
// and no typed local host until Chrome's Local Network Access is checked for extensions.
// lib/release.js is read through a namespace import, so a missing export fails only the tests that need it.
import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import * as findings from "../lib/findings.js";
import { normaliseImageRules } from "../lib/image-rules.js";

const R = await import("../lib/release.js").catch(() => ({}));
const V = await import("../lib/views/release.js").catch(() => ({}));

let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });

const LIVE = "https://www.example.com";
const STAGING = "https://staging.example.com";
const PATH = "/offerte/dakwerken/?page=2";
const TAB = `${LIVE}${PATH}`;
const NOW = new Date(2026, 11, 11, 12);

/** A page as a server sends it: a clean live page unless a part is given. */
const page = ({ head = "", body = "", lang = "en" } = {}) => `<!doctype html><html lang="${lang}"><head><title>Roof repairs in a day</title>
  <meta name="description" content="Roof repairs in a day, by trained roofers.">
  <link rel="canonical" href="${LIVE}${PATH}">
  <link rel="alternate" hreflang="nl" href="${LIVE}/nl/dakwerken/">
  <meta property="og:url" content="${LIVE}${PATH}">
  <link rel="stylesheet" href="/s.css"><script src="https://cdn.example.net/a.js"></script>
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","url":"${LIVE}/","logo":"${LIVE}/logo.png"}</script>
  ${head}</head><body><h1>Roof repairs</h1><a href="/contact/">Contact</a><img src="/a.jpg" alt="">${body}</body></html>`;
const ROBOTS = `User-agent: *\nDisallow: /checkout/\nSitemap: ${LIVE}/sitemap.xml\n`;

/**
 * A fetcher for one host: the page and robots.txt, as pageFetchAll answers. `over` changes the page's
 * answer (status, headers, text, url), `robots` robots.txt's text. Every request is kept in `seen`.
 */
function host(origin, { over = {}, robots = ROBOTS, robotsStatus = 200 } = {}) {
  const seen = [];
  const fetcher = async (requests) => {
    seen.push(...requests);
    return requests.map((r) => {
      if (r.url === `${origin}/robots.txt`) return { ok: robotsStatus < 400, status: robotsStatus, url: r.url, headers: { "content-type": "text/plain" }, text: robots };
      if (r.url.startsWith(origin)) {
        const status = over.status ?? 200;
        return { ok: status < 400, status, url: over.url || r.url, redirected: !!over.url, headers: { "content-type": "text/html; charset=utf-8", ...(over.headers || {}) }, text: over.text ?? page() };
      }
      return { ok: false, status: 404, url: r.url, headers: {}, text: "" };
    });
  };
  return { fetcher, seen };
}
const side = (origin, opts) => R.readReleaseSide(`${origin}${PATH}`, host(origin, opts).fetcher, { Parser });
/** Live's page with staging addresses where staging's own page has its own: the live page made from staging's template. */
const stagingPage = (o = {}) => page({ ...o }).replaceAll(LIVE, STAGING);

describe("parseOtherHost: the host typed in the release form", () => {
  it.each([
    ["staging.example.com", "https://staging.example.com", ""],
    ["  STAGING.Example.com  ", "https://staging.example.com", ""],
    ["https://staging.example.com/x", "https://staging.example.com", "/x"],
    ["staging.example.com/foo?x=1#y", "https://staging.example.com", "/foo?x=1#y"],
    ["http://staging.example.com", "http://staging.example.com", ""],
    ["staging.example.com:8443", "https://staging.example.com:8443", ""],
    ["staging.example.com.", "https://staging.example.com", ""],
    ["bücher-staging.example", new URL("https://bücher-staging.example").origin, ""],
    // Another port on the tab's own host is another site.
    ["www.example.com:8443", "https://www.example.com:8443", ""]
  ])("%j → %s", (input, origin, droppedPath) => {
    expect(R.parseOtherHost(input, TAB)).toEqual({ origin, host: new URL(origin).host, droppedPath });
  });

  it("takes the tab's scheme when none is typed", () => {
    expect(R.parseOtherHost("staging.example.com", "http://www.example.com/x/").origin).toBe("http://staging.example.com");
  });

  it.each([
    ["", "Type the other host"],
    ["   ", "Type the other host"],
    ["www.example.com", "That's this tab's host"],
    ["http://WWW.example.com/other/", "That's this tab's host"],
    ["user:pw@staging.example.com", "Leave out the user name and password"],
    ["https://user@staging.example.com/", "Leave out the user name and password"],
    ["ftp://staging.example.com", "Only http and https sites can be compared"],
    ["javascript:alert(1)", "Only http and https sites can be compared"],
    ["data:text/html,<b>x</b>", "Only http and https sites can be compared"],
    ["exa mple.com", "That isn't a host Needle can read"],
    ["https://", "That isn't a host Needle can read"],
    ["https://[bad/", "That isn't a host Needle can read"]
  ])("%j: %s", (input, title) => {
    const r = R.parseOtherHost(input, TAB);
    expect(r.error?.title).toBe(title);
    expect(r.origin).toBeUndefined();
  });

  // Local Network Access for extensions is unverified (PLAN 5.1 check #11 comes after 1.1.0): no typed local host.
  it.each(["localhost:3000", "http://127.0.0.1:8080/", "192.168.1.20:8080", "10.0.0.5", "staging.local", "intranet", "[::1]:3000", "https://nas.home.arpa/"])(
    "refuses the local host %j with a plain sentence", (input) => {
      const r = R.parseOtherHost(input, TAB);
      expect(r.error?.title).toBe("Needle can't check a local host yet");
      expect(r.error?.detail).toMatch(/^Needle doesn't yet request addresses on your own network, such as localhost or 192\.168\.1\.20\./);
    });

  it("a tab that isn't a web page has no path to compare", () => {
    expect(R.parseOtherHost("staging.example.com", "chrome://newtab/").error?.title).toBe("Open a web page first");
    expect(R.parseOtherHost("staging.example.com", "").error?.title).toBe("Open a web page first");
  });

  it("a public host typed while the tab itself is local is allowed", () => {
    expect(R.parseOtherHost("www.example.com", "http://localhost:3000/x/").origin).toBe("http://www.example.com");
  });
});

describe("sameHostPath: the tab's path on the other host", () => {
  it("keeps the path and query, drops tracking parameters and the fragment", () => {
    expect(R.sameHostPath(`${TAB}&utm_source=mail#top`, STAGING)).toBe(`${STAGING}${PATH}`);
    expect(R.sameHostPath(`${LIVE}/?gclid=1`, "https://staging.example.com:8443")).toBe("https://staging.example.com:8443/");
  });
});

describe("stagingTarget: which addresses are on the other host", () => {
  const isStaging = () => R.stagingTarget(STAGING);
  it.each([
    ["http://staging.example.com/a", true], // the scheme doesn't matter
    ["https://STAGING.example.com./a", true], // nor case or a trailing dot
    ["https://staging.example.com:8443/a", false], // another port is another host
    ["https://www.staging.example.com/", false],
    ["https://staging.example.com.evil.example/", false],
    ["mailto:me@staging.example.com", false],
    ["ftp://staging.example.com/a", false],
    ["not an address", false]
  ])("%s → %s", (url, want) => {
    expect(isStaging()(url)).toBe(want);
  });
  it("with a port, only that port", () => {
    expect(R.stagingTarget("https://staging.example.com:8443")("http://staging.example.com:8443/x")).toBe(true);
    expect(R.stagingTarget("https://staging.example.com:8443")("https://staging.example.com/x")).toBe(false);
  });
});

describe("readReleaseSide: one host's answer, read from the HTML its server sends", () => {
  it("asks for exactly the page and robots.txt on that host, each with a cap", async () => {
    const h = host(STAGING);
    await R.readReleaseSide(`${STAGING}${PATH}`, h.fetcher, { Parser });
    expect(h.seen.map((r) => r.url)).toEqual([`${STAGING}${PATH}`, `${STAGING}/robots.txt`]);
    expect(h.seen.every((r) => r.maxBytes > 0 && r.maxBytes <= 5 * 1024 * 1024)).toBe(true);
  });

  it("reads the indexing fields", async () => {
    const s = await side(LIVE, { over: { headers: { "x-robots-tag": "noarchive" } }, robots: "User-agent: *\nDisallow: /offerte/\n" });
    expect(s).toMatchObject({
      url: `${LIVE}${PATH}`, status: 200, finalUrl: `${LIVE}${PATH}`, xRobotsTag: "noarchive", robots: "",
      canonical: `${LIVE}${PATH}`, title: "Roof repairs in a day", description: "Roof repairs in a day, by trained roofers.", h1: "Roof repairs",
      ogUrl: `${LIVE}${PATH}`, robotsSitemaps: []
    });
    expect(s.robotsPath).toMatchObject({ allowed: false, rule: "Disallow: /offerte/" });
    expect(s.robotsRoot).toMatchObject({ allowed: true });
    expect(s.hreflang).toEqual([{ lang: "nl", href: `${LIVE}/nl/dakwerken/` }]);
  });

  it("takes the canonical from the Link header when the HTML has none, made absolute", async () => {
    const s = await side(LIVE, { over: { text: page().replace(/<link rel="canonical"[^>]*>/, ""), headers: { link: '</x/>; rel="canonical"' } } });
    expect(s.canonical).toBe(`${LIVE}/x/`);
  });

  it("an error page, a bot wall or no answer leaves the page fields unknown (null), never empty", async () => {
    const e404 = await side(LIVE, { over: { status: 404 } });
    expect(e404).toMatchObject({ status: 404, title: null, canonical: null, robots: null, h1: null });
    expect(e404.robotsRoot).toMatchObject({ allowed: true });
    const wall = await side(LIVE, { over: { text: "<html><head><title>Just a moment...</title></head><body><script>_cf_chl_opt={}</script></body></html>" } });
    expect(wall).toMatchObject({ challenge: true, title: null });
    const none = await R.readReleaseSide(`${LIVE}${PATH}`, async (rs) => rs.map((r) => ({ ok: false, status: 0, url: r.url, error: "Timed out" })), { Parser });
    expect(none).toMatchObject({ status: 0, error: "Timed out", title: null, robotsPath: null, robotsRoot: null });
  });

  it("a fetcher that throws gives an answer without a status, not an exception", async () => {
    const s = await R.readReleaseSide(`${LIVE}${PATH}`, async () => { throw new Error("Needle may not read this tab"); }, { Parser });
    expect(s).toMatchObject({ status: 0, error: "Needle may not read this tab" });
  });

  it("caps what a hostile page can send: 50 hreflang links, 100 hosts per kind, 300 characters per value", async () => {
    const many = Array.from({ length: 80 }, (_, i) => `<link rel="alternate" hreflang="x${i}" href="https://h${i}.example/">`).join("");
    const links = Array.from({ length: 300 }, (_, i) => `<a href="https://l${i}.example/">x</a>`).join("");
    const long = `https://staging.example.com/${"a".repeat(5000)}`;
    const s = await side(LIVE, { over: { text: page({ head: many, body: `${links}<a href="${long}">x</a>` }).replace("<title>Roof repairs in a day", `<title>${"T".repeat(5000)}`) } });
    expect(s.hreflang.length).toBe(50);
    expect(Object.keys(s.refs.links).length).toBe(100);
    expect([...s.title].length).toBeLessThanOrEqual(300);
  });

  it("reads JSON-LD values however deep, without overflowing", async () => {
    let deep = `"${STAGING}/deep.png"`;
    for (let i = 0; i < 10000; i++) deep = `{"a":${deep}}`;
    const s = await side(LIVE, { over: { text: page({ head: `<script type="application/ld+json">${deep}</script>` }) } });
    expect(s.status).toBe(200);
    expect(s.refs.jsonLd["staging.example.com"]).toBe(`${STAGING}/deep.png`);
    expect(R.releaseLeaks(s, { stagingOrigin: STAGING }).map((l) => l.id)).toEqual(["json-ld"]);
  });

  it("reads the JSON-LD up to 20,000 values: one at value 1,001 is found, one past the cap is not", async () => {
    const values = (n, url) => `[${Array.from({ length: n }, (_, i) => i).join(",")},"${url}"]`;
    const within = await side(LIVE, { over: { text: page({ head: `<script type="application/ld+json">{"a":${values(1000, `${STAGING}/mid.png`)}}</script>` }) } });
    expect(within.refs.jsonLd["staging.example.com"]).toBe(`${STAGING}/mid.png`);
    const past = await side(LIVE, { over: { text: page({ head: `<script type="application/ld+json">{"a":${values(30000, `${STAGING}/late.png`)}}</script>` }) } });
    expect(past.refs.jsonLd["staging.example.com"]).toBeUndefined();
  });

  it("a JSON-LD sentence that starts with an address is text, not an address", async () => {
    const prose = `<script type="application/ld+json">{"@type":"HowTo","description":"${STAGING}/ is where the preview runs","text":"http://localhost:3000/ is where the dev server runs"}</script>`;
    const s = await side(LIVE, { over: { text: page({ head: prose }) } });
    expect(s.refs.jsonLd).toEqual({ "schema.org": "https://schema.org", "www.example.com": `${LIVE}/` });
    expect(R.releaseLeaks(s, { stagingOrigin: STAGING })).toEqual([]);
  });

  it("joins several H1s, and reads only an HTML answer as a page", async () => {
    expect((await side(LIVE, { over: { text: page({ body: "<h1>Second</h1>" }) } })).h1).toBe("Roof repairs | Second");
    const pdf = await side(LIVE, { over: { headers: { "content-type": "application/pdf" } } });
    expect(pdf).toMatchObject({ status: 200, title: null, canonical: null, refs: null });
  });

  it("caps the rest too: 5 http files, 100 Sitemap lines, a 40-character hreflang code, a 200-character error, a 200-character robots.txt rule", async () => {
    const http = Array.from({ length: 8 }, (_, i) => `<script src="http://cdn.example.net/${i}.js"></script>`).join("");
    const sitemaps = Array.from({ length: 150 }, (_, i) => `Sitemap: ${LIVE}/s${i}.xml\n`).join("");
    const s = await side(LIVE, { over: { text: page({ head: `<link rel="alternate" hreflang="${"x".repeat(500)}" href="${LIVE}/x/">`, body: http }) }, robots: `User-agent: *\nDisallow: /${"*".repeat(300000)}\n${sitemaps}` });
    expect(s.httpFiles.length).toBe(5);
    expect(s.robotsSitemaps.length).toBe(100);
    expect(s.hreflang.every((h) => [...h.lang].length <= 40)).toBe(true);
    expect(s.robotsRoot.allowed).toBe(false);
    expect([...s.robotsRoot.rule].length).toBeLessThanOrEqual(200);
    expect([...s.robotsPath.rule].length).toBeLessThanOrEqual(200);
    const none = await R.readReleaseSide(`${LIVE}${PATH}`, async (rs) => rs.map((r) => ({ ok: false, status: 0, url: r.url, error: "e".repeat(5000) })), { Parser });
    expect([...none.error].length).toBeLessThanOrEqual(200);
  });

  it("parsed images are never loaded or judged: only their addresses are read", async () => {
    // probes/RESULTS.md, U1: a DOMParser document loads nothing; the side holds strings only.
    const s = await side(LIVE);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe("releaseLeaks: what live still says or names that belongs to staging (the planted-failure proof)", () => {
  const leaks = async (opts) => R.releaseLeaks(await side(LIVE, opts), { stagingOrigin: STAGING }).map((l) => l.id);

  it("a clean live page has none", async () => {
    expect(await leaks()).toEqual([]);
  });

  it.each([
    ["noindex-meta", { over: { text: page({ head: '<meta name="robots" content="noindex">' }) } }],
    ["noindex-header", { over: { headers: { "x-robots-tag": "noindex" } } }],
    ["robots-root", { robots: "User-agent: *\nDisallow: /\n" }],
    ["robots-path", { robots: "User-agent: *\nDisallow: /offerte/\n" }],
    ["error", { over: { status: 404 } }],
    ["redirect", { over: { url: `${STAGING}${PATH}` } }],
    ["canonical", { over: { text: page().replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`) } }],
    ["hreflang", { over: { text: page().replace(`href="${LIVE}/nl/`, `href="${STAGING}/nl/`) } }],
    ["sitemap-line", { robots: `User-agent: *\nDisallow:\nSitemap: ${STAGING}/sitemap.xml\n` }],
    ["og-url", { over: { text: page().replace(`content="${LIVE}${PATH}"`, `content="${STAGING}${PATH}"`) } }],
    ["links", { over: { text: page({ body: `<a href="${STAGING}/contact/">Contact</a>` }) } }],
    ["files", { over: { text: page({ body: `<img src="${STAGING}/a.jpg" alt="">` }) } }],
    ["json-ld", { over: { text: page().replace(`"logo":"${LIVE}`, `"logo":"${STAGING}`) } }],
    ["http-files", { over: { text: page({ body: '<script src="http://cdn.example.net/b.js"></script>' }) } }]
  ])("%s is found", async (id, opts) => {
    expect(await leaks(opts)).toEqual([id]);
  });

  it.each([
    ["a <base href> on staging makes relative links and files staging's", { over: { text: page({ head: `<base href="${STAGING}/">` }) } }, ["links", "files"]],
    ["a stylesheet on staging is a file", { over: { text: page({ head: `<link rel="stylesheet" href="${STAGING}/s.css">` }) } }, ["files"]],
    ["an <area href> on staging is a link", { over: { text: page({ body: `<map name="m"><area href="${STAGING}/x/" alt="x"></map>` }) } }, ["links"]],
    ["a protocol-relative og:url on staging", { over: { text: page().replace(`content="${LIVE}${PATH}"`, `content="//staging.example.com${PATH}"`) } }, ["og-url"]],
    ["a staging image inside <noscript> isn't loaded with JavaScript on", { over: { text: page({ body: `<noscript><img src="${STAGING}/n.jpg" alt=""></noscript>` }) } }, []],
    ["an hreflang link in <body> isn't read", { over: { text: page({ body: `<link rel="alternate" hreflang="de" href="${STAGING}/de/">` }) } }, []],
    ["an ftp:// og:url on the staging host isn't a web address", { over: { text: page().replace(`content="${LIVE}${PATH}"`, `content="ftp://staging.example.com${PATH}"`) } }, []],
    ["a passed unavailable_after date isn't a noindex", { over: { text: page({ head: '<meta name="robots" content="unavailable_after: 2020-01-01">' }) } }, []]
  ])("%s", async (_name, opts, want) => {
    expect(await leaks(opts)).toEqual(want);
  });

  it("http files on an http page are not a problem", async () => {
    const origin = "http://www.example.com";
    const s = await R.readReleaseSide(`${origin}${PATH}`, host(origin, { over: { text: page({ body: '<script src="http://cdn.example.net/b.js"></script>' }) } }).fetcher, { Parser });
    expect(s.httpFiles).toEqual([]);
    expect(R.releaseLeaks(s, { stagingOrigin: STAGING })).toEqual([]);
  });

  it("names the first address per host, and counts hreflang links with their first 3", async () => {
    const two = R.releaseLeaks(await side(LIVE, { over: { text: page({ body: `<a href="${STAGING}/first/">1</a><a href="${STAGING}/second/">2</a>` }) } }), { stagingOrigin: STAGING });
    expect(two[0].values).toEqual([`${STAGING}/first/`]);
    const four = ["de", "fr", "it", "es"].map((l) => `<link rel="alternate" hreflang="${l}" href="${STAGING}/${l}/">`).join("");
    const [leak] = R.releaseLeaks(await side(LIVE, { over: { text: page({ head: four }) } }), { stagingOrigin: STAGING });
    expect(leak.title).toBe("4 hreflang links on live point at staging");
    expect(leak.values).toEqual([`${STAGING}/de/`, `${STAGING}/fr/`, `${STAGING}/it/`]);
  });

  it.each([
    ["User-agent: *\nDisallow: /\n", "Live's robots.txt blocks the whole site for Googlebot", "Disallow: /"],
    ["User-agent: *\nDisallow: /*\n", "Live's robots.txt blocks the whole site for Googlebot", "Disallow: /*"],
    // An Allow rule opens part of the site: only what was checked is claimed.
    ["User-agent: *\nDisallow: /\nAllow: /offerte/\n", "Live's robots.txt blocks the home page for Googlebot", "Disallow: /"],
    ["User-agent: *\nDisallow: /$\n", "Live's robots.txt blocks the home page for Googlebot", "Disallow: /$"]
  ])("robots.txt %j: %s", async (robots, title, rule) => {
    const list = R.releaseLeaks(await side(LIVE, { robots }), { stagingOrigin: STAGING });
    expect(list.map((l) => [l.id, l.title, l.values])).toEqual([["robots-root", title, [rule]]]);
  });

  it("each leak has a title, a kind and its value, in the order of the table", async () => {
    const text = page({ head: '<meta name="robots" content="noindex">', body: `<a href="${STAGING}/a/">a</a>` }).replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`);
    const list = R.releaseLeaks(await side(LIVE, { over: { text } }), { stagingOrigin: STAGING });
    expect(list.map((l) => [l.id, l.kind, l.title])).toEqual([
      ["noindex-meta", "bad", "Live says noindex in the robots meta tag"],
      ["canonical", "bad", "Live's canonical points at staging"],
      ["links", "warn", "Links on live point at staging"]
    ]);
    expect(list[1].values).toEqual([`${STAGING}${PATH}`]);
    expect(list[2].values).toEqual([`${STAGING}/a/`]);
    expect(list.every((l) => typeof l.fix === "string")).toBe(true);
  });

  it("also names local addresses on a public live page, with their host", async () => {
    const list = R.releaseLeaks(await side(LIVE, { over: { text: page().replace(`rel="canonical" href="${LIVE}`, 'rel="canonical" href="http://localhost:3000') } }), { stagingOrigin: STAGING });
    expect(list.map((l) => [l.id, l.title])).toEqual([["canonical", "Live's canonical points at a local address (localhost:3000)"]]);
  });

  it("a local staging host that live names is listed once per place, as staging", async () => {
    const LOCAL = "http://localhost:3000";
    const text = page({ body: `<a href="${LOCAL}/c">c</a>` }).replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${LOCAL}`);
    const list = R.releaseLeaks(await side(LIVE, { over: { text } }), { stagingOrigin: LOCAL });
    expect(list.map((l) => l.title)).toEqual(["Live's canonical points at staging", "Links on live point at staging"]);
    // Another local host is still named as one.
    const other = R.releaseLeaks(await side(LIVE, { over: { text: page({ body: '<a href="http://192.168.1.5/c">c</a>' }) } }), { stagingOrigin: LOCAL });
    expect(other.map((l) => l.title)).toEqual(["Links on live point at a local address (192.168.1.5)"]);
    const m = R.buildRelease({ tabSide: await side(LOCAL, { over: { text: page().replaceAll(LIVE, LOCAL) } }), otherSide: await side(LIVE, { over: { text } }), role: "staging" });
    expect(m.verdict).toEqual({ text: "2 problems on live", kind: "bad" });
  });

  it("a live page that is itself local gets no local-address leaks", async () => {
    const LOCAL = "http://localhost:3000";
    expect(R.releaseLeaks(await side(LOCAL, { over: { text: page().replaceAll(LIVE, LOCAL) } }), { stagingOrigin: STAGING })).toEqual([]);
  });

  it("a login, a refusal or 'slow down' on live is said once, as live's trouble, not as a problem", async () => {
    for (const status of [401, 403, 429]) expect(await leaks({ over: { status } }), String(status)).toEqual([]);
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { status: 401 } }), otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    expect(m).toMatchObject({ trouble: ["Live asked for a login (HTTP 401)"], verdict: { text: "Live asked for a login (HTTP 401)", kind: "neutral" } });
  });

  it("when live redirects to staging, only the redirect and live's robots.txt count: the page read is staging's", async () => {
    const list = await leaks({ over: { url: `${STAGING}${PATH}`, headers: { "x-robots-tag": "noindex" }, text: stagingPage({ head: '<meta name="robots" content="noindex">' }) } });
    expect(list).toEqual(["redirect"]);
  });

  it("finds nothing on a live page that didn't answer", async () => {
    const none = await R.readReleaseSide(`${LIVE}${PATH}`, async (rs) => rs.map((r) => ({ ok: false, status: 0, url: r.url, error: "Could not connect" })), { Parser });
    expect(R.releaseLeaks(none, { stagingOrigin: STAGING })).toEqual([]);
  });
});

describe("compareSides: the indexing fields, side by side", () => {
  const rows = async (liveOpts, stagingOpts) => R.compareSides(await side(LIVE, liveOpts), await side(STAGING, { over: { text: stagingPage() }, robots: ROBOTS.replaceAll(LIVE, STAGING), ...stagingOpts }), { liveOrigin: LIVE, stagingOrigin: STAGING });
  const state = (list) => Object.fromEntries(list.map((r) => [r.key, r.state]));

  it("lists the fields in a fixed order, and host mapping makes staging's own addresses the same", async () => {
    const list = await rows();
    expect(list.map((r) => r.label)).toEqual(["HTTP status", "Ends on", "X-Robots-Tag", "Robots meta", "robots.txt: this page (Googlebot)",
      "robots.txt: home page (Googlebot)", "Canonical", "Title", "Meta description", "H1"]);
    expect(list.every((r) => r.state === "same")).toBe(true);
    expect(list.find((r) => r.key === "canonical")).toMatchObject({ live: `${LIVE}${PATH}`, staging: `${STAGING}${PATH}` });
  });

  it("staging's noindex, Disallow: / and login are expected on staging, never counted as differences", async () => {
    expect(state(await rows({}, { over: { text: stagingPage({ head: '<meta name="robots" content="noindex">' }), headers: { "x-robots-tag": "noindex" } } }))).toMatchObject({ robots: "expected", xRobotsTag: "expected" });
    expect(state(await rows({}, { robots: "User-agent: *\nDisallow: /\n" }))).toMatchObject({ robotsPath: "expected", robotsRoot: "expected" });
    const login = state(await rows({}, { over: { status: 401 } }));
    expect(login).toMatchObject({ status: "expected", title: "unknown", canonical: "unknown" });
  });

  it("the reverse differs: live noindex while staging isn't", async () => {
    expect(state(await rows({ over: { text: page({ head: '<meta name="robots" content="noindex">' }) } }))).toMatchObject({ robots: "differs" });
    expect(state(await rows({ robots: "User-agent: *\nDisallow: /\n" }))).toMatchObject({ robotsRoot: "differs" });
  });

  it("a changed title, description or H1 differs; a canonical to another path differs", async () => {
    const s = state(await rows({}, { over: { text: stagingPage().replace("<h1>Roof repairs</h1>", "<h1>New roofs</h1>").replace(`rel="canonical" href="${STAGING}${PATH}`, `rel="canonical" href="${STAGING}/other/`) } }));
    expect(s).toMatchObject({ h1: "differs", canonical: "differs", title: "same" });
  });

  it.each([
    ["a local staging server against https live", "http://localhost:3000", "https://www.example.com", "https://www.example.com"],
    ["a public staging host on a port", "https://staging.example.com:8443", "https://www.example.com", "https://www.example.com"],
    ["live typed without a scheme from an http tab, ending on https", "http://staging.example.com", "http://www.example.com", "https://www.example.com"]
  ])("host mapping, %s: matching canonicals and end addresses are the same", async (_name, stagingOrigin, liveAsked, liveEnds) => {
    const live = await R.readReleaseSide(`${liveAsked}${PATH}`, host(liveAsked, { over: { url: `${liveEnds}${PATH}` } }).fetcher, { Parser });
    const staging = await side(stagingOrigin, { over: { text: page().replaceAll(LIVE, stagingOrigin) } });
    expect(state(R.compareSides(live, staging, { liveOrigin: liveAsked, stagingOrigin }))).toMatchObject({ finalUrl: "same", canonical: "same" });
  });

  it("host mapping hides no difference on live: live's own canonical on http still differs", async () => {
    const s = state(await rows({ over: { text: page().replace(`rel="canonical" href="${LIVE}`, 'rel="canonical" href="http://www.example.com') } }));
    expect(s).toMatchObject({ canonical: "differs", finalUrl: "same" });
  });

  it("a field the page doesn't set reads 'not set', never 'none' (robots 'none' means noindex, nofollow)", async () => {
    const list = await rows({}, { over: { text: stagingPage({ head: '<meta name="robots" content="noindex">' }) } });
    expect(list.find((r) => r.key === "robots")).toMatchObject({ live: "not set", staging: "noindex", state: "expected" });
    expect(list.find((r) => r.key === "xRobotsTag")).toMatchObject({ live: "not set", staging: "not set", state: "same" });
    const none = await rows({ over: { text: page({ head: '<meta name="robots" content="none">' }) } });
    expect(none.find((r) => r.key === "robots")).toMatchObject({ live: "none", staging: "not set", state: "differs" });
  });

  it.each([
    ["staging 403 is expected", {}, { over: { status: 403 } }, { status: "expected" }],
    ["staging 401 while live fails differs", { over: { status: 500 } }, { over: { status: 401 } }, { status: "differs" }],
    ["robots rules compare without case", { over: { text: page({ head: '<meta name="robots" content="NOINDEX, follow">' }) } }, { over: { text: stagingPage({ head: '<meta name="robots" content="noindex, follow">' }) } }, { robots: "same" }],
    ["noindex on both, in other words, differs", { over: { text: page({ head: '<meta name="robots" content="noindex">' }) } }, { over: { text: stagingPage({ head: '<meta name="robots" content="noindex, nofollow">' }) } }, { robots: "differs" }],
    ["tracking parameters in a canonical don't count", {}, { over: { text: stagingPage().replace(`rel="canonical" href="${STAGING}${PATH}`, `rel="canonical" href="${STAGING}${PATH}&amp;utm_source=mail`) } }, { canonical: "same" }]
  ])("%s", async (_name, liveOpts, stagingOpts, want) => {
    expect(state(await rows(liveOpts, stagingOpts))).toMatchObject(want);
  });

  it("a field one side couldn't give is not known", async () => {
    const none = await R.readReleaseSide(`${STAGING}${PATH}`, async (rs) => rs.map((r) => ({ ok: false, status: 0, url: r.url, error: "Timed out" })), { Parser });
    const list = R.compareSides(await side(LIVE), none, { liveOrigin: LIVE, stagingOrigin: STAGING });
    expect(list.filter((r) => r.key !== "status").every((r) => r.state === "unknown")).toBe(true);
  });
});

describe("sideTrouble and releaseVerdict: a side that didn't load, and the headline", () => {
  const trouble = async (opts, role = "Staging") => R.sideTrouble(await side(STAGING, opts), { role, liveOrigin: LIVE, stagingOrigin: STAGING });

  it.each([
    [{ over: { status: 401 } }, "Staging asked for a login (HTTP 401)"],
    [{ over: { status: 403 } }, "Staging refused the check (HTTP 403)"],
    [{ over: { status: 429 } }, "Staging asked Needle to slow down (HTTP 429)"],
    [{ over: { url: "https://accounts.example-auth.com/sso?next=x" } }, "Staging redirected to accounts.example-auth.com"],
    [{ over: { url: `${STAGING}/wp-login.php?redirect_to=x` } }, "Staging redirected to a login page"],
    [{ over: { url: `${LIVE}${PATH}` } }, "Staging redirects to live: there is nothing separate to compare."],
    [{ over: { text: "<title>Just a moment...</title><script>_cf_chl_opt={}</script>" } }, "Staging answered with a bot check"],
    [{}, null],
    [{ over: { status: 404 } }, null]
  ])("%j → %s", async (opts, want) => {
    expect(await trouble(opts)).toBe(want);
  });

  it("a staging host that redirected into your network, and live ending on staging (a leak, not trouble)", async () => {
    const refused = { ...(await side(STAGING)), status: 0, finalUrl: null, error: "redirected to a local-network address, not read", refused: "redirect" };
    expect(R.sideTrouble(refused, { role: "Staging", liveOrigin: LIVE, stagingOrigin: STAGING })).toBe("Staging redirected to an address on your own network, which Needle doesn't read");
    expect(R.sideTrouble(await side(LIVE, { over: { url: `${STAGING}${PATH}` } }), { role: "Live", liveOrigin: LIVE, stagingOrigin: STAGING })).toBeNull();
  });

  it("no answer names the error", async () => {
    const none = await R.readReleaseSide(`${STAGING}${PATH}`, async (rs) => rs.map((r) => ({ ok: false, status: 0, url: r.url, error: "Timed out" })), { Parser });
    expect(R.sideTrouble(none, { role: "Staging", liveOrigin: LIVE, stagingOrigin: STAGING })).toBe("Staging didn't answer: Timed out");
  });

  it("leaks beat differences, a side in trouble beats differences, and nothing gives a match", () => {
    const leak = { id: "canonical", kind: "bad" };
    const differs = { state: "differs" };
    const same = { state: "same" };
    expect(R.releaseVerdict({ leaks: [leak, leak], rows: [differs], trouble: [] })).toEqual({ text: "2 problems on live", kind: "bad" });
    expect(R.releaseVerdict({ leaks: [leak], rows: [], trouble: ["Staging asked for a login (HTTP 401)"] })).toEqual({ text: "1 problem on live", kind: "bad" });
    expect(R.releaseVerdict({ leaks: [], rows: [differs], trouble: ["Staging asked for a login (HTTP 401)"] })).toEqual({ text: "Staging asked for a login (HTTP 401)", kind: "neutral" });
    expect(R.releaseVerdict({ leaks: [], rows: [differs, differs, differs, same, { state: "expected" }], trouble: [] })).toEqual({ text: "3 SEO fields differ", kind: "warn" });
    expect(R.releaseVerdict({ leaks: [], rows: [differs, same], trouble: [] })).toEqual({ text: "1 SEO field differs", kind: "warn" });
    expect(R.releaseVerdict({ leaks: [], rows: [same, { state: "expected" }, { state: "unknown" }], trouble: [] })).toEqual({ text: "The SEO fields match", kind: "good" });
  });
});

describe("buildRelease: the result, whichever side the tab shows", () => {
  const sides = async (tabOrigin, otherOrigin, tabOpts = {}, otherOpts = {}) => ({ tabSide: await side(tabOrigin, tabOpts), otherSide: await side(otherOrigin, otherOpts) });

  it("the tab is live: leaks on the tab's page, and the places for Fix this first", async () => {
    const leaky = page({ body: `<a href="${STAGING}/a/">a</a>` }).replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`);
    const m = R.buildRelease({ ...(await sides(LIVE, STAGING, { over: { text: leaky } }, { over: { text: stagingPage() } })), role: "live" });
    expect(m).toMatchObject({ liveHost: "www.example.com", stagingHost: "staging.example.com", path: PATH, verdict: { text: "2 problems on live", kind: "bad" } });
    expect(m.forFindings).toEqual({ stagingHost: "staging.example.com", refs: [{ place: "canonical", value: `${STAGING}${PATH}` }, { place: "links", value: `${STAGING}/a/` }] });
  });

  it("the tab is staging: live is the other host, and nothing goes to this tab's Fix this first", async () => {
    const leaky = page().replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`);
    const m = R.buildRelease({ ...(await sides(STAGING, LIVE, { over: { text: stagingPage() } }, { over: { text: leaky } })), role: "staging" });
    expect(m).toMatchObject({ liveHost: "www.example.com", stagingHost: "staging.example.com", verdict: { text: "1 problem on live" } });
    expect(m.forFindings).toBeNull();
  });

  it("staging behind a login: the notice says Needle sends no passwords or cookies, and live's leaks are still found", async () => {
    const leaky = page().replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`);
    const m = R.buildRelease({ ...(await sides(LIVE, STAGING, { over: { text: leaky } }, { over: { status: 401 } })), role: "live" });
    expect(m.trouble).toEqual(["Staging asked for a login (HTTP 401)"]);
    expect(m.noCookies).toBe(true);
    expect(m.leaks.map((l) => l.id)).toEqual(["canonical"]);
  });

  it("live redirects to staging: Fix this first gets nothing, the page read is staging's own", async () => {
    const tabSide = await side(LIVE, { over: { url: `${STAGING}${PATH}`, text: stagingPage({ body: `<a href="${STAGING}/c/">c</a>` }) } });
    const m = R.buildRelease({ tabSide, otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    expect(m.leaks.map((l) => l.id)).toEqual(["redirect"]);
    expect(m.trouble).toEqual([]);
    expect(m.forFindings).toBeNull();
  });

  it("caps the path from the tab", async () => {
    const long = `/${"p".repeat(100000)}/`;
    const at = (o) => R.readReleaseSide(`${o}${long}`, host(o).fetcher, { Parser });
    const m = R.buildRelease({ tabSide: await at(LIVE), otherSide: await at(STAGING), role: "live" });
    expect([...m.path].length).toBeLessThanOrEqual(300);
    // Where each side ends on is that address too, without a redirect.
    expect(m.rows.every((r) => [r.live, r.staging].every((v) => v == null || [...v].length <= 300))).toBe(true);
    expect(R.buildReleaseMd(m, { date: NOW }).length).toBeLessThan(10000);
    expect([...R.tabPath(`${LIVE}${long}?utm_source=mail`)].length).toBeLessThanOrEqual(300);
    expect(R.tabPath(`${TAB}&utm_source=mail#top`)).toBe(PATH);
  });

  it("says when some differences are expected on staging", async () => {
    const m = R.buildRelease({ ...(await sides(LIVE, STAGING, {}, { over: { text: stagingPage({ head: '<meta name="robots" content="noindex">' }) } })), role: "live" });
    expect(m.verdict).toEqual({ text: "The SEO fields match", kind: "good" });
    expect(m.expected).toBe(true);
  });
});

describe("buildReleaseMd: Copy as Markdown", () => {
  it("has the verdict, the leaks and the fields, with third-party text escaped", async () => {
    const hostile = page().replace("<title>Roof repairs in a day", "<title>a | b <img src=x onerror=1> [link](javascript:x)\nnext");
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { text: hostile } }), otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    const md = R.buildReleaseMd(m, { date: NOW });
    expect(md).toContain("# Release check: /offerte/dakwerken/?page=2");
    expect(md).toContain("| What | Live | Staging | Status |");
    expect(md).toContain("**1 SEO field differs**");
    const titleLine = md.split("\n").find((l) => l.startsWith("| Title |"));
    expect(titleLine).toContain("a \\| b &lt;img src=x onerror=1> \\[link\\](javascript:x) next");
    expect(md).not.toMatch(/<img/);
  });

  // A path the tab can have: percent-escapes, which displayUrl decodes, and Markdown's own characters.
  const HPATH = "/%3Cimg/src=x/onerror=1/data-needle-xss%3E/a_b*c|d[e]/";
  const at = (origin, opts) => R.readReleaseSide(`${origin}${HPATH}`, host(origin, opts).fetcher, { Parser });

  it("lists the problems, a side's notice and the path, each escaped", async () => {
    const leaky = page().replace(`rel="canonical" href="${LIVE}${PATH}`, `rel="canonical" href="${STAGING}/a|b/%3Cimg%20src%3Dx%3E/[y](z)_*/`);
    const m = R.buildRelease({ tabSide: await at(LIVE, { over: { text: leaky } }), otherSide: await at(STAGING, { over: { status: 401 } }), role: "live" });
    const md = R.buildReleaseMd(m, { date: NOW });
    const lines = md.split("\n");
    expect(lines[0]).toBe("# Release check: /%3Cimg/src=x/onerror=1/data-needle-xss%3E/a\\_b\\*c\\|d\\[e\\]/");
    expect(md).toContain("**1 problem on live**");
    expect(lines).toContain("- Staging asked for a login (HTTP 401)");
    expect(lines).toContain("Needle sends no passwords or cookies in this check.");
    expect(md).toContain("## Problems on live");
    const problem = lines.find((l) => l.startsWith("1. "));
    expect(problem).toBe("1. Live's canonical points at staging: https\\://staging.example.com/a\\|b/&lt;img%20src%3Dx>/\\[y\\](z)\\_\\*/. Fix: Make the canonical name the live address.");
    expect(md).not.toMatch(/<img/);
    // The card shows no fields for a side in trouble, and neither does the copy.
    expect(md).not.toContain("## SEO fields");
  });

  it("staging redirecting to live: the notice, no cookies line, no fields", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE), otherSide: await side(STAGING, { over: { url: `${LIVE}${PATH}` } }), role: "live" });
    const md = R.buildReleaseMd(m, { date: NOW });
    expect(md).toContain("- Staging redirects to live: there is nothing separate to compare.");
    expect(md).not.toContain("passwords");
    expect(md).not.toContain("## SEO fields");
  });

  it("each field on one line, with 'not set' for what a page doesn't set", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { text: page({ head: '<meta name="robots" content="index,\nfollow">' }) } }), otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    const md = R.buildReleaseMd(m, { date: NOW });
    expect(md.split("\n")).toContain("| Robots meta | index, follow | not set | differs |");
    expect(md).toContain("| X-Robots-Tag | not set | not set | same |");
  });
});

describe("collectFindings: staging-refs from the release check, local-refs on every audit", () => {
  const URL_ = "https://www.example.com/guide/";
  const onpage = (over = {}) => ({ url: URL_, title: "A clear title for this guide, about forty chars", description: "A description long enough to pass the length check, saying what the reader gets here.",
    canonical: URL_, robots: "", lang: "en", viewport: "width=device-width", headings: [{ level: 1, text: "Main" }], images: [], schema: [], hreflang: [],
    links: { details: [] }, mainContentWordCount: 600, og: { title: "T", image: "https://www.example.com/s.jpg" }, ...over });
  const tech = (over = {}) => ({ status: 200, finalUrl: URL_, headers: {}, robotsTxt: { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } }, sitemap: { ok: true }, ...over });
  const run = (over = {}, t = {}, rest = {}) => findings.collectFindings({ onpage: onpage(over), tech: tech(t), imageRules: normaliseImageRules({}), now: NOW, ...rest });
  const ids = (list) => [...list, ...(list.leftOut || [])].map((f) => f.id);
  const release = (refs) => ({ stagingHost: "staging.example.com", refs });

  it("staging-refs only when the release check gave places; one example per place", () => {
    expect(ids(run())).toEqual([]);
    const list = run({}, {}, { release: release([{ place: "canonical", value: `${STAGING}/guide/` }, { place: "links", value: `${STAGING}/a/` }]) });
    const f = list.find((x) => x.id === "staging-refs");
    expect(f).toMatchObject({ severity: "high", area: "Indexing", title: "The live page points at staging (staging.example.com)",
      why: "It names staging in: canonical, links. Staging isn't the page you want found, and search engines may follow these.",
      fix: "Replace staging addresses with live ones in the template or CMS settings." });
    expect(f.examples).toEqual([`canonical: ${STAGING}/guide/`, `links: ${STAGING}/a/`]);
    expect(ids(run({}, {}, { release: release([]) }))).toEqual([]);
  });

  it("folds canonical-elsewhere when this page's canonical is on staging, keeps it otherwise", () => {
    const ref = release([{ place: "canonical", value: `${STAGING}/guide/` }]);
    expect(ids(run({ canonical: `${STAGING}/guide/` }, {}, { release: ref }))).toEqual(["staging-refs"]);
    expect(ids(run({ canonical: "https://www.example.com/other/" }, {}, { release: ref })).sort()).toEqual(["canonical-elsewhere", "staging-refs"]);
    // The canonical is on staging, but the release check didn't name it: nothing is folded.
    expect(ids(run({ canonical: `${STAGING}/guide/` }, {}, { release: release([{ place: "links", value: `${STAGING}/a/` }]) })).sort()).toEqual(["canonical-elsewhere", "staging-refs"]);
  });

  it.each([
    ["canonical", { canonical: "http://localhost:3000/guide/" }, {}, "canonical: http://localhost:3000/guide/"],
    ["the Link header canonical", { canonical: "" }, { headers: { link: "<http://localhost:3000/guide/>; rel=canonical" } }, "canonical: http://localhost:3000/guide/"],
    ["hreflang (relative hrefs resolved)", { hreflang: [{ lang: "en", href: "/guide/" }, { lang: "nl", href: "http://192.168.1.5/nl/" }] }, {}, "hreflang: http://192.168.1.5/nl/"],
    ["a protocol-relative hreflang", { hreflang: [{ lang: "nl", href: "//192.168.1.5/nl/" }] }, {}, "hreflang: https://192.168.1.5/nl/"],
    ["a protocol-relative og:url", { og: { title: "T", image: "https://www.example.com/s.jpg", url: "//staging.local/guide/" } }, {}, "og:url: https://staging.local/guide/"],
    ["og:url", { og: { title: "T", image: "https://www.example.com/s.jpg", url: "http://staging.local/guide/" } }, {}, "og:url: http://staging.local/guide/"],
    ["JSON-LD", { schema: [{ type: "Organization", raw: { "@type": "Organization", logo: { "@type": "ImageObject", url: "http://intranet/logo.png" } } }] }, {}, "structured data: http://intranet/logo.png"],
    ["the robots.txt Sitemap line", {}, { robotsTxt: { ok: true, status: 200, text: "", sitemaps: ["http://10.0.0.2/sitemap.xml"], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } } }, "robots.txt Sitemap line: http://10.0.0.2/sitemap.xml"]
  ])("local-refs, high, for %s", (_name, over, t, example) => {
    const f = run(over, t).find((x) => x.id === "local-refs");
    expect(f).toMatchObject({ severity: "high", area: "Indexing" });
    expect(f.examples).toEqual([example]);
    expect(f.title).toMatch(/^The page points at a local address \(/);
  });

  it("names the first local host and every place, once", () => {
    const f = run({ canonical: "http://localhost:3000/guide/", og: { title: "T", image: "https://www.example.com/s.jpg", url: "http://localhost:3000/guide/" } }).find((x) => x.id === "local-refs");
    expect(f.title).toBe("The page points at a local address (localhost:3000)");
    expect(f.why).toBe("It names an address on a local network, which no visitor or search engine can reach, in: canonical, og:url. This is usually left over from development.");
    expect(f.fix).toBe("Replace local addresses with the live ones.");
  });

  // review m10: links and images alone are left to the release check (developer docs link localhost on purpose).
  it("not for links or images", () => {
    const list = run({ links: { details: [{ index: 0, href: "http://192.168.1.5/", text: "router" }] }, images: [{ src: "http://localhost:3000/a.png", domIndex: 0, alt: "a", displayedWidth: 800, displayedHeight: 600, naturalWidth: 800, naturalHeight: 600 }] });
    expect(ids(list)).not.toContain("local-refs");
  });

  it("not for a JSON-LD sentence that starts with a local address", () => {
    expect(ids(run({ schema: [{ type: "HowTo", raw: { "@type": "HowTo", description: "http://localhost:3000/ is where the dev server runs" } }] }))).not.toContain("local-refs");
  });

  it("nothing on a page that is itself local", () => {
    expect(ids(run({ url: "http://localhost:3000/guide/", canonical: "http://localhost:3000/guide/" }, { finalUrl: "http://localhost:3000/guide/" }))).not.toContain("local-refs");
  });

  it("one finding, not two, when the canonical is local: canonical-elsewhere is folded", () => {
    expect(ids(run({ canonical: "http://localhost:3000/guide/" }))).toEqual(["local-refs"]);
  });

  it("hostile values stay short: a long host and address are cut", () => {
    const long = `http://${"a".repeat(3000)}.local/${"b".repeat(5000)}`;
    const f = run({ canonical: long }).find((x) => x.id === "local-refs");
    expect([...f.title].length).toBeLessThanOrEqual(200);
    expect(f.examples.every((e) => [...e].length <= 400)).toBe(true);
    const s = run({}, {}, { release: { stagingHost: "s".repeat(5000), refs: [{ place: "canonical", value: `${STAGING}/${"x".repeat(5000)}` }] } }).find((x) => x.id === "staging-refs");
    expect([...s.title].length).toBeLessThanOrEqual(200);
    expect(s.examples.every((e) => [...e].length <= 400)).toBe(true);
  });
});

describe("lib/views/release.js: the result as HTML", () => {
  const MARK = "data-needle-xss";
  const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;

  it("escapes every value, and draws the verdict first, the leaks, then only the fields that differ", async () => {
    const hostile = page({ body: `<a href="${STAGING}/?q=${encodeURIComponent(PAYLOAD)}">a</a>` }).replace("<title>Roof repairs in a day", `<title>${PAYLOAD.replace(/</g, "&lt;")}`);
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { text: hostile } }), otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    const doc = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document;
    expect(doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`).length).toBe(0);
    expect(doc.body.textContent).toContain(MARK);
    const card = doc.getElementById("release-card");
    expect(card.firstElementChild.tagName).toBe("H2");
    expect(card.querySelector(".verdict-counts").textContent.trim()).toBe("✗1 problem on live");
    expect([...card.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Problems on live", "What differs"]);
    // Only Title differs; the rest is listed in one line.
    expect([...card.querySelectorAll(".meta-field .meta-label")].map((l) => l.firstChild.textContent.trim())).toEqual(["Title"]);
    expect(card.textContent).toContain("The same on both: HTTP status, Ends on, X-Robots-Tag, Robots meta");
    expect(card.querySelector('[data-copy-fn="releaseMarkdown"]')?.textContent).toBe("Copy Markdown");
  });

  const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };

  it("says each problem's weight in words, and shows addresses readable", async () => {
    const leaky = page({ body: `<a href="${STAGING}/r%C3%A9paration/">a</a>` }).replace(`rel="canonical" href="${LIVE}`, `rel="canonical" href="${STAGING}`);
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { text: leaky } }), otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    const card = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document.getElementById("release-card");
    expect([...card.querySelectorAll(".finding-list .finding-head .tag")].map(word)).toEqual(["High", "Medium"]);
    expect(card.textContent).toContain(`${STAGING}/réparation/`);
  });

  it("names the fields one side couldn't give", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE), otherSide: await side(STAGING, { over: { text: stagingPage() }, robotsStatus: 503 }), role: "live" });
    const card = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document.getElementById("release-card");
    expect(card.textContent).toContain("Not known: robots.txt: this page (Googlebot), robots.txt: home page (Googlebot). One side couldn't say.");
  });

  it("a hostile path in the tab stays text", async () => {
    const HPATH = "/%3Cimg/src=x/onerror=1/data-needle-xss%3E/";
    const at = (o) => R.readReleaseSide(`${o}${HPATH}`, host(o).fetcher, { Parser });
    const m = R.buildRelease({ tabSide: await at(LIVE), otherSide: await at(STAGING), role: "live" });
    const doc = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document;
    expect(doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`).length).toBe(0);
    expect(doc.body.textContent).toContain("Path: /<img/src=x/onerror=1/data-needle-xss>/");
  });

  it("staging redirecting to live: the notice without the cookies line", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE), otherSide: await side(STAGING, { over: { url: `${LIVE}${PATH}` } }), role: "live" });
    const doc = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document;
    expect(doc.querySelector(".notice").textContent.trim()).toBe("Staging redirects to live: there is nothing separate to compare.");
  });

  it("a robots.txt rule of 300,000 characters on both hosts keeps the card and the Markdown small", async () => {
    const robots = `User-agent: *\nDisallow: /${"*".repeat(300000)}\n`;
    const m = R.buildRelease({ tabSide: await side(LIVE, { robots }), otherSide: await side(STAGING, { over: { text: stagingPage() }, robots }), role: "live" });
    expect(m.leaks.map((l) => l.id)).toEqual(["robots-root"]);
    expect(V.releaseHtml(m).length).toBeLessThan(10000);
    expect(R.buildReleaseMd(m, { date: NOW }).length).toBeLessThan(10000);
  });

  // A server picks its redirect target, and Chrome allows addresses up to 2 MB: where a side ends on is
  // capped where it is shown, and compared in full.
  const FAR = "r".repeat(1000000);
  const small = (m) => {
    expect(V.releaseHtml(m).length).toBeLessThan(10000);
    expect(R.buildReleaseMd(m, { date: NOW }).length).toBeLessThan(10000);
    expect(m.rows.every((r) => [r.live, r.staging].every((v) => v == null || [...v].length <= 300))).toBe(true);
    expect(m.leaks.every((l) => l.values.every((v) => [...v].length <= 300))).toBe(true);
  };

  it("a redirect of 1,000,000 characters on each host, to its own host, keeps the card and the Markdown small", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { url: `${LIVE}/${FAR}` } }), otherSide: await side(STAGING, { over: { url: `${STAGING}/${FAR}`, text: stagingPage() } }), role: "live" });
    expect(m.trouble).toEqual([]);
    expect(m.rows.find((r) => r.key === "finalUrl").state).toBe("same");
    small(m);
  });

  it("live redirecting to staging at 1,000,000 characters keeps the card and the Markdown small", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE, { over: { url: `${STAGING}/${FAR}`, text: stagingPage() } }), otherSide: await side(STAGING, { over: { text: stagingPage() } }), role: "live" });
    expect(m.leaks.map((l) => l.id)).toEqual(["redirect"]);
    expect(m.rows.find((r) => r.key === "finalUrl").state).toBe("differs");
    small(m);
  });

  it("a side in trouble: its notice, no field list", async () => {
    const m = R.buildRelease({ tabSide: await side(LIVE), otherSide: await side(STAGING, { over: { status: 401 } }), role: "live" });
    const doc = new JSDOM(`<body>${V.releaseHtml(m)}</body>`).window.document;
    expect(doc.querySelector(".notice strong").textContent).toBe("Staging asked for a login (HTTP 401)");
    expect(doc.querySelector(".notice").textContent).toContain("Needle sends no passwords or cookies in this check.");
    expect(doc.querySelector(".meta-field")).toBeNull();
  });
});
