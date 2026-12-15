// The canonical Needle suggests for a page without one (final check of 1.1.0, R1-2): the page's own address
// without its #fragment and without campaign tracking parameters (utm_…, gclid, fbclid, msclkid, srsltid and the
// like, lib/urls.js withoutTracking). A page opened from a newsletter, an ad or a Google result that adds srsltid
// would otherwise be told to make the tracking address its canonical. Fix this first (canonical-missing) and the
// indexing verdict's hint build it with one helper, selfCanonicalTag.
import { describe, it, expect } from "vitest";
import { computeIndexability, selfCanonicalTag } from "../lib/popup-compute.js";
import { collectFindings } from "../lib/findings.js";

const page = (url) => ({
  url, title: "A good title for this page, about forty chars", description: "A description long enough to pass the length check without any trouble at all here.",
  canonical: "", robots: "", lang: "en", viewport: "width=device-width", headings: [{ level: 1, text: "Main" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { title: "T", image: "https://www.example.com/og.jpg" }
});
const tech = (url) => ({ status: 200, finalUrl: url, redirected: false, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } });
/** The suggested tag, as Fix this first and the verdict's hint give it. */
function suggested(url) {
  const fix = collectFindings({ onpage: page(url), tech: tech(url) }).find((f) => f.id === "canonical-missing").fix;
  const hint = computeIndexability(page(url), tech(url)).issues.find((i) => i.msg === "No canonical declared").hint;
  return { fix, hint };
}
const tagFor = (href) => `Add <link rel="canonical" href="${href}"> in <head>.`;

describe("the suggested self-canonical leaves out tracking parameters", () => {
  it.each([
    ["https://www.example.com/guide/?utm_source=newsletter&utm_medium=email&gclid=abc123#top", "https://www.example.com/guide/"],
    ["https://www.example.com/shoes/red-sneaker?srsltid=AfmBOoq123", "https://www.example.com/shoes/red-sneaker"],
    ["https://www.example.com/list?page=2&fbclid=y", "https://www.example.com/list?page=2"],
    ["https://www.example.com/p?msclkid=1&lang=fr&utm_campaign=x", "https://www.example.com/p?lang=fr"],
    ["https://www.example.com/guide/", "https://www.example.com/guide/"],
    ["https://www.example.com/guide/#section", "https://www.example.com/guide/"]
  ])("%s → %s, in Fix this first and in the verdict's hint", (url, href) => {
    expect(suggested(url)).toEqual({ fix: tagFor(href), hint: tagFor(href) });
  });

  it("one helper builds both", () => {
    expect(selfCanonicalTag("https://www.example.com/guide/?utm_source=n&gclid=x#top")).toBe('<link rel="canonical" href="https://www.example.com/guide/">');
    // Without an address, each keeps what it showed before: nothing, or "...".
    expect(selfCanonicalTag("")).toBe('<link rel="canonical" href="">');
    expect(selfCanonicalTag("...")).toBe('<link rel="canonical" href="...">');
  });
});
