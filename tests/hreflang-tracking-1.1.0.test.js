// Step 9 review: a tab opened from a Google click (?srsltid=…) or a campaign link (?utm_source=…) is
// compared without that parameter. Some sites copy the requested query string into their hreflang
// links, so the alternates carry it too. The comparison must drop it on both sides, or the page
// seems to miss its own hreflang and every alternate seems not to link back.
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { validateHreflang } from "../lib/hreflang.js";
import { checkHreflangCluster, alternatesOf } from "../lib/hreflang-cluster.js";
import { collectFindings } from "../lib/findings.js";
import { withoutTracking } from "../lib/urls.js";
import { BASE_INPUT } from "./fixtures/finding-triggers.js";

const SITE = "https://www.example.com";
const PATHS = { "nl-be": "/nl/fietsen/", "fr-be": "/fr/velos/", en: "/en/bikes/", "x-default": "/en/bikes/" };
const parse = (html) => new JSDOM(html).window.document;

/**
 * A site with three language versions. `copies`: its hreflang links (and, with `canonicalCopies`,
 * its canonical) carry the query string the page was requested with.
 */
function site({ copies = true, canonicalCopies = false } = {}) {
  const head = (path, query) => {
    const q = copies ? query : "";
    const links = Object.entries(PATHS).map(([lang, p]) => `<link rel="alternate" hreflang="${lang}" href="${SITE}${p}${q}">`).join("");
    return `<html><head><link rel="canonical" href="${SITE}${path}${canonicalCopies ? query : ""}">${links}</head><body></body></html>`;
  };
  const hreflang = (query) => Object.entries(PATHS).map(([lang, p]) => ({ lang, href: `${SITE}${p}${copies ? query : ""}` }));
  const load = async (url) => {
    const u = new URL(url);
    return { status: 200, url, html: head(u.pathname, u.search), headers: {} };
  };
  return { hreflang, load };
}

/** What the popup does for a tab at `query`: the page's own hreflang, then "Check the alternates". */
async function audit(query, opts) {
  const { hreflang, load } = site(opts);
  const url = `${SITE}${PATHS["nl-be"]}${query}`;
  const tags = hreflang(query);
  const self = withoutTracking(url);
  const total = alternatesOf(self, tags).length;
  const rows = await checkHreflangCluster(self, tags, load, parse);
  const onpage = { ...BASE_INPUT.onpage, url, canonical: `${SITE}${PATHS["nl-be"]}`, hreflang: tags };
  const findings = collectFindings({ ...BASE_INPUT, onpage, hreflangCluster: { rows, total } });
  return { rows, total, ids: findings.map((f) => f.id), issues: validateHreflang(tags, self).map((i) => i.msg) };
}

const CLICKS = [`?srsltid=AfmBOo${"a".repeat(40)}`, "?utm_source=newsletter&utm_medium=email"];

describe("a site that copies the query string into its hreflang links", () => {
  for (const query of CLICKS) {
    it(`opened as ${query.slice(0, 20)}…: no hreflang or hreflang-alternates finding`, async () => {
      const r = await audit(query);
      expect(r.issues).not.toContain("Missing self-referencing hreflang");
      expect(r.total).toBe(2);
      expect(r.rows.map((row) => [row.lang, row.problems])).toEqual([["fr-be", []], ["en", []]]);
      expect(r.ids).not.toContain("hreflang");
      expect(r.ids).not.toContain("hreflang-alternates");
    });

    it(`opened as ${query.slice(0, 20)}…, with the canonical copying it too: still none`, async () => {
      const r = await audit(query, { canonicalCopies: true });
      expect(r.rows.every((row) => row.problems.length === 0 && row.selfCanonical === true && row.returnLink === true)).toBe(true);
      expect(r.ids).not.toContain("hreflang");
      expect(r.ids).not.toContain("hreflang-alternates");
    });
  }

  it("still sees ?page=2 as another page: tracking goes, other parameters stay (control)", async () => {
    // The tab is page 2, the alternates name page 1 of each version: this page is not in the cluster.
    const r = await audit("?page=2", { copies: false });
    expect(r.issues).toContain("Missing self-referencing hreflang");
    expect(r.ids).toContain("hreflang");
    expect(r.ids).toContain("hreflang-alternates");
    expect(r.rows.find((row) => row.lang === "fr-be").problems).toContain("no hreflang link back to this page");
  });

  it("still sees alternates at ?page=2 as other pages when the tab has no query (control)", async () => {
    const tags = Object.entries(PATHS).map(([lang, p]) => ({ lang, href: `${SITE}${p}?page=2` }));
    expect(validateHreflang(tags, `${SITE}${PATHS["nl-be"]}`).map((i) => i.msg)).toContain("Missing self-referencing hreflang");
    const { load } = site();
    const rows = await checkHreflangCluster(`${SITE}${PATHS["nl-be"]}`, tags, load, parse);
    expect(rows.map((row) => row.lang)).toEqual(["nl-be", "fr-be", "en"]);
    expect(rows.every((row) => row.problems.includes("no hreflang link back to this page"))).toBe(true);
  });

  it("drops the tracking from the alternates' keys only, and loads them as written", async () => {
    const query = "?srsltid=AfmBOoabc";
    const alts = alternatesOf(`${SITE}${PATHS["nl-be"]}`, site().hreflang(query));
    expect(alts.map((a) => [a.lang, a.href, a.key])).toEqual([
      ["fr-be", `${SITE}/fr/velos/${query}`, `${SITE}/fr/velos`],
      ["en", `${SITE}/en/bikes/${query}`, `${SITE}/en/bikes`]
    ]);
  });
});
