// Step 17 of 1.1.0, X3: the fix tracker on the real content.js output (tests/helpers/content-harness.js).
// content.js doesn't change in this step; this proves the tracker reads what the page read gives: a page
// before and after an edit, through collectFindings, runOf, recordSnapshot and recordFindings. And a page whose
// every text is an injection attempt records the same IDs and counts as a plain one: the tracker keeps no text.
import { describe, it, expect } from "vitest";
import { analyze, html } from "./helpers/content-harness.js";
import { collectFindings } from "../lib/findings.js";
import { runOf, recordSnapshot, recordFindings, snapshotOf } from "../lib/changes.js";

const URL1 = "https://www.example.be/nl-be/page/";
const T0 = new Date(2027, 1, 1, 12).getTime();
const NOW = new Date(2027, 1, 3, 12);
const tech = { status: 200, finalUrl: URL1, redirected: false, headers: {}, raw: { wordCount: 400 } };
const words = (n) => Array.from({ length: n }, (_, i) => `woord${i % 40}`).join(" ");
const img = (alt) => `<img src="/fiets-${Math.random().toString(36).slice(2)}.jpg" width="400" height="300"${alt == null ? "" : ` alt="${alt}"`}>`;
const pageHtml = ({ h1, alts }) => html(`<main>${h1 ? `<h1>${h1}</h1>` : ""}<h2>Werkplaats</h2><p>${words(400)}</p>${alts.map(img).join("")}</main>`,
  '<title>Fietsherstel in Gent, snel en vakkundig</title><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://www.example.be/nl-be/page/">');

async function audit(page, at) {
  const onpage = await analyze(page, { url: URL1 });
  const findings = collectFindings({ onpage, tech, now: NOW });
  return { onpage, findings, run: runOf(findings, { at, ran: ["page", "rendered", "ai"], cfg: "100|0x0|ratio", nv: "1.1.0", tech }) };
}

describe("the tracker on what content.js reads", () => {
  it("adding an H1 and one alt text: No H1 heading fixed; images without alt 2 → 1, still open; no meta description still open", async () => {
    const before = await audit(pageHtml({ h1: "", alts: [null, null, "Een fiets"] }), T0);
    const after = await audit(pageHtml({ h1: "Fietsherstel", alts: ["Een band", null, "Een fiets"] }), T0 + 2 * 24 * 3600 * 1000);
    expect(before.run.ids).toMatchObject({ "h1-missing": 1, "img-alt": 2, "desc-missing": 1 });
    // As popup.js records an audit: the snapshot, then the findings.
    const record = (store, onpage, r, now) => {
      const a = recordSnapshot(store, URL1, snapshotOf(onpage, tech, 0), now);
      return { ...a, ...recordFindings(a.store, URL1, r, now, { lastAt: a.lastAt }) };
    };
    let r = record({}, before.onpage, before.run, T0);
    r = record(r.store, after.onpage, after.run, T0 + 2 * 24 * 3600 * 1000);
    const t = r.tracker;
    expect(t.fixed.map((x) => x.name)).toEqual(["No H1 heading"]);
    expect(t.added).toEqual([]);
    expect(t.open.find((x) => x.id === "img-alt")).toMatchObject({ before: 2, after: 1 });
    expect(t.open.map((x) => x.id)).toContain("desc-missing");
    // The H1 also shows in "Changed since your audit", against the same time.
    expect(r.changes.map((c) => c.field)).toContain("h1");
    expect(t.since).toBe(r.since);
  });

  it("a hostile page (payloads in its title, headings, alt texts and address) records the same IDs and counts as the same page with plain text", async () => {
    const PAYLOAD = `"'><img src=x onerror=1 data-needle-xss>`;
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const build = (text) => html(`<main><h2>${esc(text)}</h2><p>${words(400)}</p><img src="/a.jpg" width="400" height="300"><img src="/b.jpg" width="400" height="300" alt="${esc(text)}"></main>`,
      `<title>${esc(text)}Fietsherstel in Gent</title><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://www.example.be/nl-be/page/?q=${encodeURIComponent(text)}">`);
    // The plain text has words and spaces as the payload has: a run of one letter reads as a file name in an
    // alt text (img-alt-quality, step 20), which the payload doesn't.
    const plain = await audit(build("Plain words for the bike shop ".repeat(3).slice(0, PAYLOAD.length)), T0);
    const hostile = await audit(build(PAYLOAD), T0);
    // The page text reached the findings (examples, titles), and none of it reached the record.
    expect(JSON.stringify(hostile.findings)).toContain("data-needle-xss");
    expect(JSON.stringify(hostile.run)).not.toMatch(/needle-xss|onerror|<img/);
    expect(JSON.stringify(plain.run)).not.toMatch(/Plain words|bike shop/);
    expect(hostile.run).toEqual(plain.run);
    expect(hostile.run.ids["img-alt"]).toBe(1);
  });
});
