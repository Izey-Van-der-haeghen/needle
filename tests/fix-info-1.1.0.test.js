// Step 18 of 1.1.0, X2 (fix-workflow.md section 2, with its review): who usually fixes a finding and how
// big the fix is, from FINDING_INFO's owner and size (Needle's own estimate, step 1), and the filters of
// Fix this first. The order stays severity only: the review (item 17) and PLAN step 18 dropped the size
// tie-break, so every order-pinned test of earlier steps stays as it was.
import { describe, it, expect } from "vitest";
import { collectFindings, fixInfo, FINDING_IDS, FINDING_INFO } from "../lib/findings.js";
import { OWNER_TEXT, SIZE_LABEL, SIZE_LEGEND, FINDING_FILTERS, filterFindings, hiddenSeverities, fixInfoText, fixInfoInline, filterNote } from "../lib/fix-info.js";

const NOW = new Date(2026, 11, 12, 12);
const page = (over = {}) => ({
  url: "https://e.com/page", title: "A good title for this page, about forty chars", description: "A description long enough to pass the length check without any trouble at all here.",
  canonical: "https://e.com/page", robots: "", lang: "en", viewport: "width=device-width",
  headings: [{ level: 1, text: "Main" }, { level: 2, text: "Sub" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { image: "https://e.com/og.jpg" }, ...over
});
const tech = (over = {}) => ({ status: 200, finalUrl: "https://e.com/page", headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true }, ...over });
const noAlt = (n) => Array.from({ length: n }, (_, i) => ({ domIndex: i, src: `https://e.com/p${i}.jpg`, alt: "", altMissing: true, context: "main", displayedWidth: 400, displayedHeight: 300 }));
const collect = (onpage, t = tech()) => collectFindings({ onpage: page(onpage), tech: t, now: NOW });
const byId = (list, id) => list.find((f) => f.id === id);

describe("who usually fixes a finding, and how big the fix is (fixInfo)", () => {
  it("a counted finding is a quick edit up to 3 items and some work above", () => {
    expect(fixInfo({ id: "img-alt", targets: noAlt(3).map((i) => ({ kind: "image", index: i.domIndex })) })).toEqual({ owner: "writer", size: "quick" });
    expect(fixInfo({ id: "img-alt", targets: noAlt(4).map((i) => ({ kind: "image", index: i.domIndex })) })).toEqual({ owner: "writer", size: "some" });
    // Examples count when there are no places on the page (a broken link the check found, an image size).
    expect(fixInfo({ id: "link-redirect", examples: ["a", "b", "c", "d"] }).size).toBe("some");
    expect(fixInfo({ id: "heading-skips", targets: [{ kind: "heading", index: 1 }] }).size).toBe("quick");
    // Through collectFindings: the same rule on a real list.
    expect(byId(collect({ images: noAlt(3) }), "img-alt").size).toBe("quick");
    expect(byId(collect({ images: noAlt(4) }), "img-alt").size).toBe("some");
  });

  it("every ID gets one of the five owners and one of the three sizes, never 'count'", () => {
    const wrong = FINDING_IDS.flatMap((id) => {
      const { owner, size } = fixInfo({ id, targets: [{ kind: "image", index: 0 }] });
      return [OWNER_TEXT[owner] ? [] : [`${id}: owner ${owner}`], SIZE_LABEL[size] ? [] : [`${id}: size ${size}`]].flat();
    });
    expect(wrong).toEqual([]);
    expect(Object.keys(OWNER_TEXT)).toEqual(["writer", "cms", "developer", "server", "seo"]);
    expect(Object.keys(SIZE_LABEL)).toEqual(["quick", "some", "release"]);
    // A fixed size is the registry's.
    expect(fixInfo({ id: "viewport" })).toEqual({ owner: FINDING_INFO.viewport.owner, size: FINDING_INFO.viewport.size });
    // An ID the registry doesn't know (only possible in the extension, where addFinding lets it through)
    // gets the safe middle: a developer, some work. Never "What I can fix myself" or "Quick wins".
    expect(fixInfo({ id: "not-registered", targets: [{ kind: "image", index: 0 }] })).toEqual({ owner: "developer", size: "some" });
  });

  it("collectFindings gives every finding its owner and size, the left-out ones on a noindex page included", () => {
    const list = collect({ robots: "noindex", description: "", viewport: "", images: noAlt(5) });
    expect(list.leftOut.map((f) => f.id)).toContain("desc-missing");
    const missing = [...list, ...list.leftOut].filter((f) => !OWNER_TEXT[f.owner] || !SIZE_LABEL[f.size]).map((f) => f.id);
    expect(missing).toEqual([]);
    expect(byId(list.leftOut, "desc-missing")).toMatchObject({ owner: "writer", size: "quick" });
    expect(byId(list, "img-alt")).toMatchObject({ owner: "writer", size: "some" });
    expect(byId(list, "viewport")).toMatchObject({ owner: "developer", size: "release" });
  });

  it("the words: one phrase per owner with 'usually', three size words, and the legend that calls it Needle's own estimate", () => {
    expect(OWNER_TEXT).toEqual({
      writer: "Usually fixed by the writer or editor",
      cms: "Usually fixed in the CMS or SEO-plugin settings",
      developer: "Usually fixed by a developer",
      server: "Usually fixed in the server or CDN settings",
      seo: "Usually a decision for the SEO lead or site owner"
    });
    expect(SIZE_LABEL).toEqual({ quick: "Quick edit", some: "Some work", release: "Needs a release" });
    expect(Object.values(OWNER_TEXT).every((t) => /^Usually /.test(t))).toBe(true);
    expect(SIZE_LEGEND).toMatch(/Needle's own estimate/);
    // The count rule is for the counted findings only: one image without width and height is still some work.
    expect(SIZE_LEGEND).toMatch(/When a finding is the same edit on several items, such as images, links, headings or buttons, up to 3 of them count as a quick edit\.$/);
    expect(fixInfo({ id: "img-dims", targets: [{ kind: "image", index: 0 }] }).size).toBe("some");
    // No times anywhere: no invented minutes.
    expect(`${Object.values(SIZE_LABEL).join(" ")} ${SIZE_LEGEND}`).not.toMatch(/minute|hour|\bday/i);
    expect(fixInfoText({ id: "viewport", owner: "developer", size: "release" })).toBe("Usually fixed by a developer · Needs a release");
    expect(fixInfoInline({ id: "viewport", owner: "developer", size: "release" })).toBe("usually fixed by a developer · needs a release");
    // A finding that didn't come from collectFindings carries neither: no words rather than a guess.
    expect(fixInfoText({ id: "viewport" })).toBe("");
    expect(fixInfoInline({ id: "viewport" })).toBe("");
  });
});

describe("no re-sort: severity alone orders the list, the size breaks no tie", () => {
  it("a medium finding that needs a release stays before a medium quick edit found after it", () => {
    // canonical-body (medium, needs a release) is found before desc-missing and lang (medium, quick edits).
    const list = collect({ canonicalOutsideHead: 1, description: "", lang: "" });
    const medium = list.filter((f) => f.severity === "medium");
    expect(medium.map((f) => [f.id, f.size])).toEqual([["canonical-body", "release"], ["desc-missing", "quick"], ["lang", "quick"]]);
    // Severity still comes first: a critical that needs a release before a high quick edit.
    const mixed = collect({ title: "", viewport: "", robots: "" }, tech({ headers: { "x-robots-tag": "noindex" } }));
    expect(mixed.map((f) => [f.severity, f.size])).toEqual([["critical", "release"], ["critical", "quick"], ["high", "release"]]);
  });
});

describe("the filters: All, What I can fix myself, Quick wins", () => {
  const f = (id, severity, owner, size) => ({ id, severity, owner, size, area: "X", title: id, why: "", fix: "" });
  const all = [
    f("noindex-header", "critical", "server", "release"), f("noindex-meta", "critical", "cms", "quick"),
    f("viewport", "high", "developer", "release"), f("h1-missing", "high", "writer", "quick"),
    f("thin", "low", "writer", "some"), f("ai-blocked", "high", "seo", "quick"), f("lang", "medium", "cms", "quick")
  ];

  it("filterFindings: self keeps writer and CMS findings, quick keeps quick edits, all keeps everything, in their order", () => {
    expect(Object.keys(FINDING_FILTERS)).toEqual(["all", "self", "quick"]);
    expect(filterFindings(all, "all").map((x) => x.id)).toEqual(all.map((x) => x.id));
    expect(filterFindings(all, "self").map((x) => x.id)).toEqual(["noindex-meta", "h1-missing", "thin", "lang"]);
    expect(filterFindings(all, "quick").map((x) => x.id)).toEqual(["noindex-meta", "h1-missing", "ai-blocked", "lang"]);
    // A new array; the list itself is never changed.
    expect(filterFindings(all, "all")).not.toBe(all);
    // An unknown filter hides nothing.
    expect(filterFindings(all, "nope")).toHaveLength(all.length);
  });

  it("hiddenSeverities names the critical and high findings a filter hides, nothing else", () => {
    expect(hiddenSeverities(all, filterFindings(all, "self"))).toEqual([["critical", 1], ["high", 2]]);
    expect(hiddenSeverities(all, filterFindings(all, "quick"))).toEqual([["critical", 1], ["high", 1]]);
    expect(hiddenSeverities(all, all)).toEqual([]);
    expect(hiddenSeverities(all.filter((x) => x.severity === "low"), [])).toEqual([]);
  });

  it("filterNote: what a filter hides that matters, or that it leaves nothing; nothing for All", () => {
    expect(filterNote(all, "self")).toBe("Hidden by this filter: 1 critical, 2 high.");
    expect(filterNote(all, "all")).toBe("");
    const lows = [f("thin", "low", "writer", "some"), f("img-dims", "low", "developer", "some")];
    expect(filterNote(lows, "quick")).toBe("None of the 2 findings is a quick edit.");
    expect(filterNote(lows.slice(1), "self")).toBe("The one finding isn't usually fixed without a developer.");
    expect(filterNote(lows, "self")).toBe("");
    expect(FINDING_FILTERS.self.hint).toBe("Findings usually fixed in the page editor or the CMS's settings, without a developer.");
    expect(FINDING_FILTERS.quick.hint).toBe("Findings that usually take a quick edit: one field, tag or setting, or the same edit on up to 3 items, such as images, links, headings or buttons.");
  });
});
