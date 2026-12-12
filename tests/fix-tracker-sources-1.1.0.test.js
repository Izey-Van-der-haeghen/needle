// Step 17 of 1.1.0, X3, as merged after steps 20 (Accessibility basics), 23b (refresh targets), 19 (Core Web
// Vitals from this visit), 12 (how a missing page answers), 6 (robots.txt's Try a change), 21 (Dates on this page)
// and 24 (JSON-LD starters): what the tracker
// compares, for every finding ID Needle has, through each ID's own trigger (tests/fixtures/finding-triggers.js).
// A finding is compared only when its check runs in every audit (FX_SOURCES); every other check is named in the
// line that says which aren't, so a new ID or a new check can't slip past either.
import { describe, it, expect } from "vitest";
import { runOf, compareRun, notComparedLine, FX_VERSION, FX_SOURCES } from "../lib/changes.js";
import { FINDING_INFO, FINDING_IDS, collectFindings } from "../lib/findings.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const T0 = new Date(2027, 1, 1, 12).getTime();
const DAY = 24 * 60 * 60 * 1000;
// The server check of a page that answered itself, with robots.txt and the sitemap read: nothing skips the record.
const OK_TECH = { status: 200, raw: {}, redirected: false, robotsTxt: { pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const record = (input, at) => {
  const found = collectFindings(input);
  return { found: [...found, ...(found.leftOut || [])].map((f) => f.id), run: runOf(found, { at, ran: FX_SOURCES, cfg: "100|0x0|ratio", nv: "1.1.0", tech: OK_TECH }) };
};
const compare = (prev, cur) => compareRun({ v: FX_VERSION, prev, cur });
const names = (items) => items.map((x) => x.name);

describe("every finding ID, through its own trigger", () => {
  it.each(FINDING_IDS)("%s is recorded only when its check runs in every audit", (id) => {
    const { found, run } = record(TRIGGERS[id][0].input, T0);
    expect(found).toContain(id);
    expect(Object.hasOwn(run.ids, id)).toBe(FX_SOURCES.includes(FINDING_INFO[id].src));
  });

  it("the line names each check that isn't compared, once: as many names as such checks", () => {
    const others = [...new Set(Object.values(FINDING_INFO).map((e) => e.src))].filter((src) => !FX_SOURCES.includes(src));
    const line = notComparedLine();
    expect(line).toMatch(/ aren't compared\.$/);
    const listed = line.replace(/ aren't compared\.$/, "").split(/, | and /);
    expect(listed).toHaveLength(others.length);
    expect(new Set(listed.map((n) => n.toLowerCase())).size).toBe(others.length);
  });
});

describe("the checks steps 12, 20, 21, 23b and 24 added", () => {
  it("how a missing page answers (step 12) runs on a click: its findings are never recorded, so never fixed or new", () => {
    for (const id of ["soft-404", "soft-404-redirect", "missing-page-error"]) {
      const input = TRIGGERS[id][0].input;
      expect(input.missingPage).toBeTruthy();
      const ran = record(input, T0);
      const { missingPage, ...withoutCheck } = input;
      const notRun = record(withoutCheck, T0 + DAY);
      expect(ran.found).toContain(id);
      expect(notRun.found).not.toContain(id);
      // Pressed in the first audit only, then in the second only: neither reads as fixed or new.
      for (const t of [compare(ran.run, notRun.run), compare(notRun.run, ran.run)]) {
        expect([...t.fixed, ...t.added, ...t.open, ...t.notCompared].map((x) => x.id)).not.toContain(id);
      }
    }
  });

  it("a stored record that claims the missing-page check ran still doesn't make its finding fixed", () => {
    const forged = { at: T0, nv: "1.1.0", cfg: "", ran: [...FX_SOURCES, "missing-page"], ids: { "soft-404": 1, "lang": 1 } };
    const now = { at: T0 + DAY, nv: "1.1.0", cfg: "", ran: [...FX_SOURCES], ids: { "lang": 1 } };
    const t = compare(forged, now);
    expect(t.fixed).toEqual([]);
    expect(t.open.map((x) => x.id)).toEqual(["lang"]);
  });

  it("Accessibility basics (step 20) is read with the page in every audit: its findings are compared", () => {
    const ids = ["a11y-aria-ref", "a11y-button-name", "a11y-field-label", "a11y-link-name", "a11y-tabindex", "img-alt-quality"];
    expect(ids.every((id) => FINDING_INFO[id].src === "page")).toBe(true);
    const clean = record(TRIGGERS.lang[0].input, T0 + DAY);
    for (const id of ids) {
      const before = record(TRIGGERS[id][0].input, T0);
      expect(before.run.ids[id]).toBeGreaterThan(0);
      const t = compare(before.run, { ...clean.run, ids: Object.fromEntries(Object.entries(before.run.ids).filter(([k]) => k !== id)) });
      expect(names(t.fixed)).toEqual([FINDING_INFO[id].name]);
    }
  });

  it("Dates on this page (step 21) and starter placeholders (step 24) are read with the page in every audit: compared", () => {
    const clean = record(TRIGGERS.lang[0].input, T0 + DAY);
    for (const id of ["dates-conflict", "schema-placeholder"]) {
      expect(FINDING_INFO[id].src).toBe("page");
      const before = record(TRIGGERS[id][0].input, T0);
      expect(before.run.ids[id]).toBeGreaterThan(0);
      const t = compare(before.run, { ...clean.run, ids: Object.fromEntries(Object.entries(before.run.ids).filter(([k]) => k !== id)) });
      expect(names(t.fixed)).toEqual([FINDING_INFO[id].name]);
    }
  });

  it("the release check (step 23b's staging refresh included) isn't compared; a local address in the refresh is, as the page's", () => {
    const staging = TRIGGERS["staging-refs"].map((t) => record(t.input, T0));
    expect(staging.every((r) => r.found.includes("staging-refs") && !Object.hasOwn(r.run.ids, "staging-refs"))).toBe(true);
    const local = TRIGGERS["local-refs"].map((t) => record(t.input, T0));
    expect(local.every((r) => r.run.ids["local-refs"] > 0)).toBe(true);
  });
});
