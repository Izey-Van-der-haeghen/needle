// Step 23 of 1.1.0: local-refs from what the real content.js reads (tests/helpers/content-harness.js), on
// every audit, without the release check: a canonical, hreflang, og:url or JSON-LD value that names a local
// address (localhost, a private IP, a .local host, a one-word host). Links and images alone don't count
// (PLAN section 1 cuts local-refs for images; review m10 leaves links to the release check).
// Dates are local (new Date(y, m, d, h)).
import { describe, it, expect } from "vitest";
import { analyze, html } from "./helpers/content-harness.js";
import { collectFindings } from "../lib/findings.js";

const URL_ = "https://www.example.be/nl-be/page/";
const NOW = new Date(2026, 11, 11, 12);
const ALLOWED = { allowed: true, rule: null };
const tech = (sitemaps = []) => ({ status: 200, finalUrl: URL_, redirected: false, headers: {}, robotsTxt: { ok: true, status: 200, text: "", sitemaps, pathAllowed: ALLOWED, bingAllowed: ALLOWED }, sitemap: { ok: true }, raw: { robots: "", canonical: "", wordCount: 600, challenge: false } });
const localRefs = (onpage, t = tech()) => collectFindings({ onpage, tech: t, imageRules: {}, now: NOW }).find((f) => f.id === "local-refs");

describe("local-refs on a page read by content.js", () => {
  it("a canonical, og:url, hreflang and JSON-LD on local addresses: one high finding naming each place", async () => {
    const head = `<link rel="canonical" href="http://localhost:3000/nl-be/page/">
      <meta property="og:url" content="http://staging.local/nl-be/page/">
      <link rel="alternate" hreflang="fr-be" href="http://192.168.1.5/fr-be/page/">
      <link rel="alternate" hreflang="nl-be" href="/nl-be/page/">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"X","url":"https://www.example.be/","logo":"http://intranet/logo.png"}</script>`;
    const d = await analyze(html("<h1>Page</h1><p>Text</p>", head), { url: URL_ });
    const f = localRefs(d);
    expect(f).toMatchObject({ severity: "high", area: "Indexing", title: "The page points at a local address (localhost:3000)" });
    expect(f.why).toContain("in: canonical, hreflang, og:url, structured data.");
    expect(f.examples).toEqual([
      "canonical: http://localhost:3000/nl-be/page/",
      "hreflang: http://192.168.1.5/fr-be/page/",
      "og:url: http://staging.local/nl-be/page/",
      "structured data: http://intranet/logo.png"
    ]);
  });

  it("the robots.txt Sitemap line counts too", async () => {
    const d = await analyze(html("<h1>Page</h1>"), { url: URL_ });
    expect(localRefs(d, tech(["http://10.0.0.2/sitemap.xml"]))?.examples).toEqual(["robots.txt Sitemap line: http://10.0.0.2/sitemap.xml"]);
  });

  it("a link or an image to a local address alone gives no finding", async () => {
    const d = await analyze(html('<h1>Page</h1><a href="http://192.168.1.1/">Your router</a><img src="http://localhost:3000/a.png" alt="A">'), { url: URL_ });
    expect(localRefs(d)).toBeUndefined();
  });

  it("a clean page gives none", async () => {
    const d = await analyze(html("<h1>Page</h1>", '<link rel="canonical" href="https://www.example.be/nl-be/page/"><meta property="og:url" content="https://www.example.be/nl-be/page/">'), { url: URL_ });
    expect(localRefs(d)).toBeUndefined();
  });

  it("a page that is itself on a local address gives none: that's development, not a leak", async () => {
    const local = "http://localhost:3000/nl-be/page/";
    const d = await analyze(html("<h1>Page</h1>", `<link rel="canonical" href="${local}">`), { url: local });
    expect(collectFindings({ onpage: d, tech: { ...tech(), finalUrl: local }, imageRules: {}, now: NOW }).some((f) => f.id === "local-refs")).toBe(false);
  });
});
