// Step 9 review (confirm-2, P2): Google adds srsltid (Merchant Center) and gad_source and gad_campaignid
// (Google Ads) to the links people click. They don't make the page another URL, so the canonical check,
// the indexing verdict, hreflang's self-reference and the title-rewrite check must all read them as this page.
import { describe, it, expect } from "vitest";
import { withoutTracking } from "../lib/urls.js";
import { collectFindings } from "../lib/findings.js";
import { computeIndexability } from "../lib/popup-compute.js";
import { validateHreflang } from "../lib/hreflang.js";
import { sameTitlePages } from "../lib/title-link.js";
import { BASE_INPUT } from "./fixtures/finding-triggers.js";

const PAGE = "https://www.example.com/products/bakfiets-cargo-pro";
const CLICKS = [
  `?srsltid=AfmBOo${"a".repeat(40)}`,
  "?gad_source=1&gclid=Cj0KCQiA",
  "?gad_source=1&gad_campaignid=21345678901&gclid=x",
  "?gad_campaignid=21345678901",
  "?SRSLTID=A",
];

describe("withoutTracking and Google's click parameters", () => {
  it("drops srsltid, gad_source and gad_campaignid", () => {
    for (const q of CLICKS) expect(withoutTracking(`${PAGE}${q}`), q).toBe(PAGE);
  });

  it("keeps the other parameters, and names that only start the same", () => {
    expect(withoutTracking(`${PAGE}?page=2&srsltid=A`)).toBe(`${PAGE}?page=2`);
    expect(withoutTracking(`${PAGE}?gad_sourcex=1&srsltid2=A`)).toBe(`${PAGE}?gad_sourcex=1&srsltid2=A`);
  });
});

describe("a self-canonical page opened from a Google click", () => {
  const onpage = (url) => ({ ...BASE_INPUT.onpage, url, canonical: PAGE });
  const ids = (url) => collectFindings({ ...BASE_INPUT, onpage: onpage(url) }).map((f) => f.id);
  const tech = { status: 200, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true } } };

  it("doesn't say the canonical points to another URL", () => {
    for (const q of CLICKS) expect(ids(`${PAGE}${q}`), q).not.toContain("canonical-elsewhere");
  });

  it("keeps the indexing verdict green", () => {
    for (const q of CLICKS) {
      const r = computeIndexability(onpage(`${PAGE}${q}`), tech);
      expect(r.issues.map((i) => i.msg).join("\n"), q).not.toMatch(/Canonical points elsewhere/);
      expect(r.verdict, q).not.toBe("Canonical points elsewhere");
    }
  });

  it("finds its own hreflang", () => {
    const tags = [{ lang: "nl", href: PAGE }, { lang: "fr", href: `${PAGE}-fr` }];
    for (const q of CLICKS) {
      expect(validateHreflang(tags, withoutTracking(`${PAGE}${q}`)).map((i) => i.msg), q).not.toContain("Missing self-referencing hreflang");
    }
  });

  it("still flags a canonical to another URL (control)", () => {
    expect(ids(`${PAGE}?page=2`)).toContain("canonical-elsewhere");
    expect(computeIndexability(onpage(`${PAGE}?page=2`), tech).verdict).toBe("Canonical points elsewhere");
  });
});

describe("the title-rewrite check and the canonical check agree", () => {
  // With srsltid on both the tab and the canonical's other spellings, neither check reads another page.
  const now = new Date(2027, 1, 1, 12).getTime();
  const snap = (title) => ({ snap: { title, canonical: "", robots: "", status: 200 }, ts: now - 1000 });

  it("a srsltid spelling of this page is this page in both", () => {
    const url = `${PAGE}?srsltid=AfmBOoabc`;
    expect(ids(url)).not.toContain("canonical-elsewhere");
    const r = sameTitlePages({ [PAGE]: snap("Bakfiets Cargo Pro") }, { url, title: "Bakfiets Cargo Pro", canonical: PAGE, now });
    expect(r.skipped).toBeUndefined();
    expect(r.same).toEqual([]);
  });

  function ids(url) {
    return collectFindings({ ...BASE_INPUT, onpage: { ...BASE_INPUT.onpage, url, canonical: PAGE } }).map((f) => f.id);
  }
});
