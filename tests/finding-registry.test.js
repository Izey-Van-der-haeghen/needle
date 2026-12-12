// Step 1 of 1.1.0: one registry of finding IDs (FINDING_INFO in lib/findings.js) and the docs scaffold
// (docs/, tools/docs.mjs, docUrl in lib/links.js). notes/design-1.1.0/PLAN.md, step 1 and section 2.4.
//
// No test reads lib/findings.js as text. Instead:
//  - tests/fixtures/finding-triggers.js makes collectFindings give every ID;
//  - the strict guard (tests/helpers/strict-ids.js, a Vitest setupFile) makes an unregistered ID throw;
//  - a pinned literal list catches a rename.
// New exports are read through namespace imports and tools/docs.mjs is imported by its own tests, so a
// missing piece fails only the tests that need it.
import { describe, it, expect, vi, afterEach, beforeAll } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, cpSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import * as findings from "../lib/findings.js";
import * as links from "../lib/links.js";
import { normaliseImageRules } from "../lib/image-rules.js";
import { analyzeEEAT } from "../lib/geo.js";
import * as fixture from "./fixtures/finding-triggers.js";
import { analyze } from "./helpers/content-harness.js";

const { TRIGGERS, BASE_INPUT, TRIGGER_NOW } = fixture;
// Read before any test runs: what tests/helpers/strict-ids.js (vitest setupFiles) set for this file.
const STRICT_AT_LOAD = globalThis.NEEDLE_STRICT_IDS;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = path.join(ROOT, "docs");
const PAGES = path.join(DOCS, "findings");
/** A file's text, with CRLF line endings (a Git for Windows checkout) read as LF. */
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
/** Paths and file names the public docs must never hold. */
const PRIVATE = [/\bnotes\//, /LESSONS/, /PUBLISHING/, /rules\.md/, /CLAUDE\.md/, /forbidden\.local/, /\/Users\//, /\/private\/tmp\//];
/** A copy of docs/ in a temporary folder, for the tests that change it. */
function withDocsCopy(test) {
  const tmp = mkdtempSync(path.join(tmpdir(), "needle-docs-"));
  try {
    cpSync(DOCS, path.join(tmp, "docs"), { recursive: true });
    return test(tmp, (id) => path.join(tmp, "docs", "findings", `${id}.md`));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The findings in the list and the ones a noindex page leaves out. */
const all = (list) => [...list, ...(list.leftOut || [])];
const emit = (input) => all(findings.collectFindings(input)).map((f) => f.id);
const triggerCases = Object.entries(TRIGGERS).flatMap(([id, list]) => list.map((t) => [id, t.note || "the one case", t.input]));

/**
 * Every finding ID there has been: 63 on 8 December 2026 (the 59 of 1.0.3 and step 0's four). Append
 * new IDs; never remove one, not even a renamed or retired one.
 */
const PINNED = [
  "http-error", "noindex-meta", "noindex-header", "noindex-bing", "robots-blocked", "robots-unreachable", "robots-unchecked",
  "robots-blocked-bing", "robots-too-complex", "not-verified", "redirect", "canonical-elsewhere", "canonical-missing",
  "canonical-multiple", "canonical-body", "noindex-js", "canonical-js",
  "title-missing", "title-long", "title-short", "desc-missing", "desc-long", "desc-short", "desc-body",
  "h1-missing", "h1-multiple", "heading-skips", "h1-hidden", "viewport", "lang", "thin",
  "img-broken", "img-alt", "img-lazy-top", "img-heavy", "img-blurry", "img-dims", "img-rule", "img-lead",
  "link-empty", "link-broken", "link-redirect",
  "schema-invalid", "schema-required", "schema-faq-dupes", "schema-suggest",
  "hreflang-body", "hreflang", "hreflang-alternates",
  "no-https", "mixed-content", "sitemap", "js-content",
  "nosnippet", "copilot-grounding", "copilot-legacy", "copilot-noarchive", "copilot-nocache",
  "ai-blocked", "ai-google-extended", "ai-cloudflare", "eeat",
  "og-image",
  "local-refs", "staging-refs",
  "meta-refresh", "meta-refresh-reload",
  "title-rewrite",
  // Step 11's Check the home page.
  "favicon", "site-name",
  // Step 20's Accessibility basics.
  "a11y-field-label", "a11y-link-name", "a11y-button-name", "a11y-tabindex", "a11y-aria-ref", "img-alt-quality",
  // Step 12's Check how a missing page answers.
  "soft-404", "soft-404-redirect", "missing-page-error",
  // Step 21's Dates on this page.
  "dates-conflict",
  // Step 24's JSON-LD starters.
  "schema-placeholder"
];

/** The findings a noindex page left out before they became a flag on each entry (lib/findings.js at 32a9914),
 *  then each 1.1.0 addition (PLAN 2.4). */
const PINNED_SEARCH_ONLY = ["title-long", "title-short", "desc-missing", "desc-long", "desc-short", "desc-body", "thin",
  "canonical-missing", "canonical-multiple", "canonical-body", "canonical-js", "schema-invalid", "schema-required",
  "schema-suggest", "schema-faq-dupes", "hreflang", "hreflang-body", "hreflang-alternates", "img-lead", "nosnippet", "eeat",
  // Added since: step 9's Title in Google, step 21's Dates on this page, step 24's JSON-LD starters.
  "title-rewrite", "dates-conflict", "schema-placeholder"];

/**
 * What doesn't add up between a registry's IDs, the triggers and what they give. Empty when all is well.
 * @param {string[]} ids
 * @param {Record<string, Array<{note: string, input: Object}>>} triggers
 * @param {(input: Object) => string[]} give
 */
function registryProblems(ids, triggers, give) {
  const known = new Set(ids);
  const given = new Set();
  const problems = ids.filter((id) => !triggers[id]?.length).map((id) => `${id} has no trigger`);
  for (const [id, list] of Object.entries(triggers)) {
    if (!known.has(id)) problems.push(`a trigger for ${id}, which isn't registered`);
    for (const t of list) {
      const got = give(t.input);
      got.forEach((g) => given.add(g));
      if (!got.includes(id)) problems.push(`${id}'s trigger "${t.note}" doesn't give ${id}`);
    }
  }
  for (const g of given) if (!known.has(g)) problems.push(`${g} is given but not registered`);
  for (const id of ids) if (!given.has(id)) problems.push(`${id} is registered but no trigger gives it`);
  return problems;
}

/**
 * What breaks the rule that an ID is permanent: every pinned ID is pinned once and still exists, is
 * renamed to one that does, or is retired; every ID is pinned; a rename maps a gone ID to a current
 * one; a retired ID was an ID and is no longer registered.
 * @param {string[]} pinned
 * @param {readonly string[]} ids
 * @param {Record<string, string>} renames - FINDING_ID_RENAMES
 * @param {Record<string, string>} [retired] - FINDING_ID_RETIRED
 */
function pinProblems(pinned, ids, renames, retired = {}) {
  const current = new Set(ids);
  const problems = pinned.filter((p, i) => pinned.indexOf(p) !== i).map((p) => `${p} is pinned twice`);
  problems.push(...pinned.filter((p) => !current.has(p) && !current.has(renames[p]) && !Object.hasOwn(retired, p))
    .map((p) => `${p} is gone: an ID is permanent; map a rename in FINDING_ID_RENAMES or retire it in FINDING_ID_RETIRED`));
  problems.push(...ids.filter((id) => !pinned.includes(id)).map((id) => `${id} isn't in the pinned list`));
  for (const [from, to] of Object.entries(renames)) {
    if (current.has(from)) problems.push(`${from} is renamed but still registered`);
    if (!current.has(to)) problems.push(`${from} is renamed to ${to}, which isn't registered`);
  }
  for (const id of Object.keys(retired)) {
    if (current.has(id)) problems.push(`${id} is retired but still registered`);
    if (!pinned.includes(id)) problems.push(`${id} is retired but was never a finding ID`);
  }
  return problems;
}

/** The line under the H1 of a retired ID's page: "Needle no longer shows this (since 1 March 2027)." */
const retiredLine = (day) => `Needle no longer shows this (since ${day}).`;
const RETIRED = /^Needle no longer shows this \(since [^)\n]*\)\.$/m;

/**
 * Every ID has a page, and a retired one keeps its page with the line that says so; every page is a
 * current or a retired ID's, and only a retired ID's page says Needle no longer shows it.
 * @param {readonly string[]} ids
 * @param {Map<string, string>} pages - name → text
 * @param {Record<string, string>} [retired] - FINDING_ID_RETIRED
 */
function pageProblems(ids, pages, retired = {}) {
  const problems = ids.filter((id) => !pages.has(id)).map((id) => `${id} has no page in docs/findings`);
  for (const [id, day] of Object.entries(retired)) {
    if (!pages.has(id)) problems.push(`${id} is retired but has no page: a retired ID keeps its page`);
    else if (!pages.get(id).split("\n").includes(retiredLine(day))) problems.push(`docs/findings/${id}.md needs the line "${retiredLine(day)}"`);
  }
  for (const [name, text] of pages) {
    if (ids.includes(name)) {
      if (RETIRED.test(text)) problems.push(`docs/findings/${name}.md says Needle no longer shows it, but ${name} is registered`);
    } else if (!Object.hasOwn(retired, name)) problems.push(`docs/findings/${name}.md belongs to no finding ID: a retired one is listed in FINDING_ID_RETIRED`);
  }
  return problems;
}
const readPages = () => (existsSync(PAGES)
  ? new Map(readdirSync(PAGES).filter((f) => f.endsWith(".md")).map((f) => [f.slice(0, -3), read(path.join(PAGES, f))]))
  : new Map());
/** Every file under docs/, relative to the project. */
const docsFiles = () => {
  const out = [];
  const walk = (dir) => readdirSync(dir).forEach((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : out.push(path.join(dir, f))));
  if (existsSync(DOCS)) walk(DOCS);
  return out.map((f) => path.relative(ROOT, f));
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  globalThis.NEEDLE_STRICT_IDS = STRICT_AT_LOAD;
});

describe("the registry: FINDING_INFO", () => {
  it("FINDING_IDS are its keys, frozen, one line each, sorted", () => {
    expect(findings.FINDING_IDS).toEqual(Object.keys(findings.FINDING_INFO));
    expect(Object.isFrozen(findings.FINDING_IDS)).toBe(true);
    expect([...findings.FINDING_IDS].sort()).toEqual([...findings.FINDING_IDS]);
  });

  it("every ID is safe in a URL path", () => {
    expect(findings.FINDING_IDS.filter((id) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))).toEqual([]);
  });

  it("the registry and each entry are frozen", () => {
    expect(Object.isFrozen(findings.FINDING_INFO)).toBe(true);
    expect(findings.FINDING_IDS.filter((id) => !Object.isFrozen(findings.FINDING_INFO[id]))).toEqual([]);
  });

  it("each entry has a static name, a source, an owner and a size, and flags that are true when set", () => {
    const KEYS = ["name", "src", "site", "cfg", "owner", "size", "searchOnly"];
    const wrong = findings.FINDING_IDS.flatMap((id) => {
      const e = findings.FINDING_INFO[id];
      return [
        Object.keys(e).filter((k) => !KEYS.includes(k)).map((k) => `${id}: unknown field ${k}`),
        // Static: no count ("3 images"), no template, no page text.
        typeof e.name === "string" && e.name.length > 3 && e.name.length <= 80 && !/(^|\s)\d|\$\{|undefined/.test(e.name) ? [] : [`${id}: name "${e.name}"`],
        ["page", "rendered", "ai", "links", "sizes", "alternates", "release", "home", "missing-page"].includes(e.src) ? [] : [`${id}: src ${e.src}`],
        ["writer", "cms", "developer", "server", "seo"].includes(e.owner) ? [] : [`${id}: owner ${e.owner}`],
        ["quick", "some", "release", "count"].includes(e.size) ? [] : [`${id}: size ${e.size}`],
        ["site", "cfg", "searchOnly"].filter((k) => k in e && e[k] !== true).map((k) => `${id}: ${k} is ${e[k]}`)
      ].flat();
    });
    expect(wrong).toEqual([]);
  });

  it("names are distinct", () => {
    const names = findings.FINDING_IDS.map((id) => findings.FINDING_INFO[id].name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  // Owner and size are Needle's own estimate (fix-workflow.md 2.2). The review's points
  // (review/fix-workflow.md item 16, PLAN step 18) as decided in step 1:
  it("the fix-workflow review's points: robots-too-complex comes from the page read, h1-multiple is a theme matter, the Copilot rules are a decision", () => {
    const info = findings.FINDING_INFO;
    // Its Googlebot and Bingbot cases come from the server check, before the AI checks.
    expect(info["robots-too-complex"].src).toBe("page");
    // Often the theme: a logo or site name in an H1.
    expect(info["h1-multiple"]).toMatchObject({ owner: "developer", size: "some" });
    // noarchive, nocache and ai-grounding come from a meta tag or the X-Robots-Tag header; who fixes
    // them depends on which, but whether to keep the page out of Copilot is the same decision. A
    // retired ID (FINDING_ID_RETIRED) drops out of this list.
    const decided = ["copilot-grounding", "copilot-legacy", "copilot-noarchive", "copilot-nocache", "noindex-bing"];
    for (const id of decided.filter((d) => !Object.hasOwn(findings.FINDING_ID_RETIRED, d))) {
      expect(info[id], id).toMatchObject({ owner: "seo", size: "quick" });
    }
    // Its fix starts with the reader's own connection, but a check that keeps failing points at the server.
    expect(info["not-verified"]).toMatchObject({ owner: "server", src: "page" });
  });

  it("a counted finding carries its items, so its size can be counted", () => {
    const counted = findings.FINDING_IDS.filter((id) => findings.FINDING_INFO[id].size === "count");
    expect(counted.length).toBeGreaterThan(0);
    const without = counted.flatMap((id) => TRIGGERS[id].map((t) => all(findings.collectFindings(t.input)).find((f) => f.id === id))
      .filter((f) => !(f.targets?.length || f.examples?.length)).map(() => id));
    expect(without).toEqual([]);
  });
});

// src and cfg follow from what a finding needs, so they are derived here from the triggers. Owner and
// size are Needle's own estimate, and site is a fact about the whole site: neither can be derived from
// what collectFindings gives, so step 18 reviews them by hand.
describe("src and cfg match what each finding needs", () => {
  /** Each check's input, taken out of a collectFindings input. */
  const WITHOUT = {
    rendered: (i) => ({ ...i, rendered: null }),
    ai: (i) => ({ ...i, geo: null }),
    links: (i) => ({ ...i, onpage: { ...i.onpage, links: { ...i.onpage.links, details: (i.onpage.links?.details || []).map(({ checkedStatus, ...l }) => l) } } }),
    sizes: (i) => ({ ...i, onpage: { ...i.onpage, images: (i.onpage.images || []).map(({ bytes, ...img }) => img) } }),
    alternates: (i) => ({ ...i, hreflangCluster: null }),
    release: (i) => ({ ...i, release: null }),
    home: (i) => ({ ...i, homeSignals: null }),
    "missing-page": (i) => ({ ...i, missingPage: null })
  };

  it("src is the one check without whose input no trigger gives the finding, or the page read", () => {
    const wrong = findings.FINDING_IDS.flatMap((id) => {
      const needs = Object.keys(WITHOUT).filter((src) => TRIGGERS[id].every((t) => !emit(WITHOUT[src](t.input)).includes(id)));
      const { src } = findings.FINDING_INFO[id];
      return needs.join() === (src === "page" ? "" : src) ? [] : [`${id}: src is ${src}, but it needs ${needs.join(" and ") || "the page read only"}`];
    });
    expect(wrong).toEqual([]);
  });

  // The defaults, a size rule with a small file-size limit, and a large limit.
  const RULE_SETS = [{}, { imgWidth: "1200", imgHeight: "630", imgMode: "exact", imgMaxKB: "50" }, { imgMaxKB: "5000" }].map(normaliseImageRules);

  it("cfg is set exactly when the image rules in Settings change what Needle shows", () => {
    const shownWith = (input, id, rules) => JSON.stringify(all(findings.collectFindings({ ...input, imageRules: rules })).find((f) => f.id === id) ?? null);
    const wrong = findings.FINDING_IDS.filter((id) => {
      const changes = TRIGGERS[id].some((t) => new Set(RULE_SETS.map((rules) => shownWith(t.input, id, rules))).size > 1);
      return changes !== Boolean(findings.FINDING_INFO[id].cfg);
    });
    expect(wrong).toEqual([]);
  });
});

describe("1 and 2. the triggers give every ID, and only registered IDs", () => {
  it("the clean input gives no finding", () => {
    expect(findings.collectFindings(BASE_INPUT)).toEqual([]);
  });

  it.each(triggerCases)("%s: %s", (id, _note, input) => {
    const got = emit(input);
    expect(got).toContain(id);
    expect(got.filter((g) => !findings.FINDING_IDS.includes(g))).toEqual([]);
  });

  it("together they give exactly FINDING_IDS, and every ID has a trigger", () => {
    expect(registryProblems(findings.FINDING_IDS, TRIGGERS, emit)).toEqual([]);
  });

  it("each trigger carries its own now, so the findings are the same on any day", () => {
    const run = () => triggerCases.map(([, , input]) => findings.collectFindings(input));
    const today = run();
    vi.useFakeTimers({ toFake: ["Date"] });
    for (const d of [new Date(2027, 1, 1, 12), new Date(2027, 2, 2, 12), new Date(2031, 0, 1, 12)]) {
      vi.setSystemTime(d);
      expect(run()).toEqual(today);
    }
  });
});

describe("3. every page fixture gives only registered IDs", () => {
  const dir = path.join(ROOT, "tests", "fixtures", "pages");
  const files = readdirSync(dir).filter((f) => f.endsWith(".html"));
  // The edge-case page has a <base href> and a relative canonical (tests/content.test.js).
  const urlOf = (f) => (f === "edge-cases-fr-be.html" ? "https://www.example.be/fr-be/atelier/velo/" : "https://www.example.be/nl-be/page/");

  it("through the content harness, with and without a server check", async () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
    const given = [];
    for (const f of files) {
      const onpage = await analyze(read(path.join(dir, f)), { url: urlOf(f) });
      const tech = { ...BASE_INPUT.tech, finalUrl: onpage.url };
      for (const t of [null, tech]) given.push(...emit({ onpage, tech: t, now: TRIGGER_NOW }).map((id) => [f, id]));
    }
    expect(given.length).toBeGreaterThan(0);
    expect(given.filter(([, id]) => !findings.FINDING_IDS.includes(id))).toEqual([]);
  });
});

describe("4. addFinding: an unregistered ID throws while the tests run", () => {
  const finding = (id) => ({ id, severity: "low", area: "Content", title: "T", why: "W", fix: "F" });

  it("the strict flag is set for every test file (vitest setupFiles)", () => {
    expect(STRICT_AT_LOAD).toBe(true);
    expect(globalThis.NEEDLE_STRICT_IDS).toBe(true);
  });

  it("throws on an unknown ID, the names of Object's own properties included", () => {
    for (const id of ["not-a-finding", "", "constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(() => findings.addFinding([], finding(id)), id).toThrow(`Unregistered finding ID "${id}"`);
    }
  });

  it("adds a registered finding to the list", () => {
    const list = [];
    expect(findings.addFinding(list, finding("canonical-missing"))).toBe(list);
    expect(list.map((f) => f.id)).toEqual(["canonical-missing"]);
  });

  it("in the extension (no flag) keeps the finding and logs a warning, so nothing is hidden", () => {
    globalThis.NEEDLE_STRICT_IDS = undefined;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const list = findings.addFinding([], finding("not-a-finding"));
    expect(list.map((f) => f.id)).toEqual(["not-a-finding"]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/Unregistered finding ID "not-a-finding"/);
  });

  // A check's line at its anchor may add its findings in any way (add or out.push): each still passes
  // the guard. Here the guard sees no ID as registered, so it warns once for every finding it checks.
  it("collectFindings passes every finding it gives through the guard, once", () => {
    globalThis.NEEDLE_STRICT_IDS = undefined;
    const hasOwn = Object.hasOwn;
    vi.spyOn(Object, "hasOwn").mockImplementation((obj, key) => (obj === findings.FINDING_INFO ? false : hasOwn(obj, key)));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const wrong = [];
    for (const [id, note, input] of triggerCases) {
      warn.mockClear();
      const given = all(findings.collectFindings(input)).length;
      const checked = warn.mock.calls.filter(([msg]) => /Unregistered finding ID/.test(msg)).length;
      if (checked !== given) wrong.push(`${id} (${note || "the one case"}): ${checked} checked of ${given}`);
    }
    expect(triggerCases.length).toBeGreaterThan(60);
    expect(wrong).toEqual([]);
  });
});

describe("5. the pinned ID list: IDs are permanent", () => {
  it("FINDING_IDS are the pinned IDs (a rename fails here unless FINDING_ID_RENAMES maps it, a removal unless FINDING_ID_RETIRED lists it)", () => {
    expect(pinProblems(PINNED, findings.FINDING_IDS, findings.FINDING_ID_RENAMES, findings.FINDING_ID_RETIRED)).toEqual([]);
  });

  it("FINDING_ID_RENAMES and FINDING_ID_RETIRED are frozen and hold IDs; a retired ID's day reads like 1 March 2027", () => {
    const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
    expect(Object.isFrozen(findings.FINDING_ID_RENAMES)).toBe(true);
    expect(Object.isFrozen(findings.FINDING_ID_RETIRED)).toBe(true);
    const named = [...Object.entries(findings.FINDING_ID_RENAMES).flat(), ...Object.keys(findings.FINDING_ID_RETIRED)];
    expect(named.filter((id) => typeof id !== "string" || !ID.test(id))).toEqual([]);
    const DAY = /^([1-9]|[12]\d|3[01]) (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/;
    expect(Object.entries(findings.FINDING_ID_RETIRED).filter(([, day]) => typeof day !== "string" || !DAY.test(day))).toEqual([]);
  });
});

describe("SEARCH_ONLY is a flag on each entry", () => {
  it("SEARCH_ONLY holds exactly the flagged IDs: the 21 of 32a9914, then each 1.1.0 addition", () => {
    expect(findings.SEARCH_ONLY).toBeInstanceOf(Set);
    expect([...findings.SEARCH_ONLY].sort()).toEqual(findings.FINDING_IDS.filter((id) => findings.FINDING_INFO[id].searchOnly));
    expect([...findings.SEARCH_ONLY].sort()).toEqual([...PINNED_SEARCH_ONLY].sort());
  });

  it("on a noindex page, exactly the search-only findings are left out", () => {
    const cases = triggerCases.filter(([id, , input]) => input.tech && !input.tech.headers["x-robots-tag"] && !id.startsWith("noindex"));
    expect(cases.length).toBeGreaterThan(60);
    const wrong = [];
    for (const [id, note, input] of cases) {
      // The case's own headers stay (a Refresh header is the case): noindex is added to them.
      const list = findings.collectFindings({ ...input, tech: { ...input.tech, headers: { ...input.tech.headers, "x-robots-tag": "noindex" } } });
      const shown = list.some((f) => f.id === id);
      const leftOut = (list.leftOut || []).some((f) => f.id === id);
      if (findings.SEARCH_ONLY.has(id) ? shown || !leftOut : !shown || leftOut) wrong.push(`${id} (${note})`);
    }
    expect(wrong).toEqual([]);
  });

  it("the noindex note names what is left out, word for word, with each 1.1.0 addition last", () => {
    const [{ why }] = findings.collectFindings(TRIGGERS["noindex-meta"][0].input);
    expect(why).toBe('"noindex" keeps this page out of Google. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits, trust signals, the title in Google, dates and starter placeholders.');
  });
});

describe("6. docs: a page per ID, an index, and generated blocks that are current", () => {
  let docs;
  beforeAll(async () => {
    docs = await import("../tools/docs.mjs");
  });

  it("every ID has a page in docs/findings, and every page there is an ID's or a retired one", () => {
    const pages = readPages();
    expect(pages.size).toBeGreaterThanOrEqual(findings.FINDING_IDS.length);
    expect(pageProblems(findings.FINDING_IDS, pages, findings.FINDING_ID_RETIRED)).toEqual([]);
    expect(readdirSync(PAGES).filter((f) => !f.endsWith(".md"))).toEqual([]);
  });

  // The text of these names what the page lacks, so a trigger's text is one example of many.
  it("a finding whose text depends on the page says so on its docs page, and quotes its text as an example", () => {
    const shown = (input, id) => all(findings.collectFindings(input)).find((f) => f.id === id);
    const onpage = (over) => ({ ...BASE_INPUT, onpage: { ...BASE_INPUT.onpage, ...over } });
    const article = { ...BASE_INPUT.onpage, og: { type: "article", title: "A clear title", image: "https://www.example.com/share.jpg" }, authorMeta: "Jo Writer" };
    // For each, an input that gives a text no trigger shows.
    const OTHER = {
      "eeat": { ...BASE_INPUT, onpage: article, geo: { eeat: analyzeEEAT(article) } },
      "hreflang": onpage({ hreflang: [{ lang: "en", href: BASE_INPUT.onpage.url }, { lang: "fr", href: "/fr/guide/" }] }),
      "js-content": { ...TRIGGERS["js-content"][1].input, onpage: onpage({ headings: [{ level: 1, text: "Main topic" }, { level: 2, text: "A section" }, { level: 2, text: "Prices" }] }).onpage },
      "schema-suggest": onpage({ schemaSignals: { hasBreadcrumb: true } })
    };
    expect(Object.keys(fixture.VARIES ?? {}).sort()).toEqual(Object.keys(OTHER).sort());
    const pages = readPages();
    for (const [id, input] of Object.entries(OTHER)) {
      const other = shown(input, id);
      expect(other, id).toBeDefined();
      const quoted = TRIGGERS[id].map((t) => shown(t.input, id)).map((f) => `${f.why}\n${f.fix}`);
      expect(quoted, id).not.toContain(`${other.why}\n${other.fix}`);
      expect(pages.get(id), id).toMatch(/^As Needle shows it(, case by case)?, for example:$/m);
      expect(pages.get(id), id).toContain(`\n\n${fixture.VARIES[id]}\n\n<!-- /generated -->`);
    }
    // The other pages quote the one text Needle shows.
    const marked = findings.FINDING_IDS.filter((id) => /, for example:$/m.test(pages.get(id)));
    expect(marked.sort()).toEqual(Object.keys(OTHER).sort());
  });

  it("each page opens with the registry's name, then the text Needle shows, from the triggers", () => {
    const pages = readPages();
    const plain = findings.FINDING_IDS.filter((id) => !/[<>*_`|[\]\\]/.test(findings.FINDING_INFO[id].name));
    expect(plain.length).toBeGreaterThan(50);
    expect(plain.filter((id) => pages.get(id).split("\n")[0] !== `# ${findings.FINDING_INFO[id].name}`)).toEqual([]);
    expect(pages.get("canonical-body").split("\n")[0]).toBe("# Canonical link outside `<head>`");
    const page = pages.get("canonical-missing");
    expect(page).toContain("**ID** `canonical-missing` · **Area** Indexing · **Severity** Medium · **Left out on noindex pages** Yes");
    expect(page).toContain("> **No canonical URL**\n>\n> Without one, Google picks the version it thinks is best, which may not be the one you want.\n>\n> **Fix:** Add `<link rel=\"canonical\" href=\"https://www.example.com/guide/\">` in `<head>`.");
    // A finding with several cases shows each, with its note.
    expect(pages.get("hreflang")).toContain("**Severity** High or Medium");
    expect(pages.get("title-long")).toContain("*Counted in characters, when the width can't be measured*");
  });

  it("the generated blocks, names and index are current: run node tools/docs.mjs", () => {
    expect(docs.staleDocs(ROOT)).toEqual([]);
  });

  it("the generated text is the same on any day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    expect(docs.staleDocs(ROOT)).toEqual([]);
  });

  it("the index in docs/README.md lists every ID once, with a working relative link", () => {
    const readme = read(path.join(DOCS, "README.md"));
    const block = readme.match(/<!-- generated:index[^>]*-->([\s\S]*?)<!-- \/generated -->/)?.[1] || "";
    const linked = [...block.matchAll(/\]\(findings\/([^)]+)\.md\)/g)].map((m) => m[1]);
    expect([...linked].sort()).toEqual([...findings.FINDING_IDS].sort());
    expect(linked.filter((id) => !existsSync(path.join(PAGES, `${id}.md`)))).toEqual([]);
  });

  it("docUrl points at each ID's page in this folder", () => {
    const base = `${links.REPO_URL}/blob/main/`;
    const missing = findings.FINDING_IDS.filter((id) => {
      const url = links.docUrl(id);
      return !url?.startsWith(base) || !existsSync(path.join(ROOT, url.slice(base.length)));
    });
    expect(missing).toEqual([]);
  });

  it("staleDocs finds a changed facts block, a changed name and a missing page, and never touches the hand-written sections", () => {
    withDocsCopy((tmp, at) => {
      writeFileSync(at("canonical-missing"), read(at("canonical-missing")).replace("Without one", "Without it"));
      writeFileSync(at("viewport"), read(at("viewport")).replace(/^# .*/, "# Another name"));
      rmSync(at("og-image"));
      const handWritten = "## How to fix it\n\nAdd the tag in the theme's header template.\n";
      writeFileSync(at("lang"), read(at("lang")).replace(/## How to fix it\n[\s\S]*?(?=\n## )/, handWritten));
      expect(docs.staleDocs(tmp).sort()).toEqual(["docs/findings/canonical-missing.md", "docs/findings/og-image.md", "docs/findings/viewport.md"]);
      expect(docs.renderDocs(tmp).get("docs/findings/lang.md")).toContain(handWritten);
    });
  });

  it("renderDocs puts back a facts block lost in hand-editing, keeps README's own text, and starts a new page with every section", () => {
    withDocsCopy((tmp, at) => {
      writeFileSync(at("viewport"), read(at("viewport")).replace(/<!-- generated:facts[\s\S]*?<!-- \/generated -->\n\n/, ""));
      const readme = path.join(tmp, "docs", "README.md");
      const own = "These pages follow the code of the version on GitHub.";
      writeFileSync(readme, read(readme).replace("## Findings", `${own}\n\n## Findings`));
      rmSync(at("og-image"));
      expect(docs.staleDocs(tmp).sort()).toEqual(["docs/findings/og-image.md", "docs/findings/viewport.md"]);
      const out = docs.renderDocs(tmp);
      expect(out.get("docs/findings/viewport.md")).toBe(read(path.join(PAGES, "viewport.md")));
      expect(out.get("docs/README.md")).toBe(read(readme));
      const stub = out.get("docs/findings/og-image.md");
      expect(stub.startsWith("# No og:image\n\n<!-- generated:facts")).toBe(true);
      expect(stub.match(/^## .*/gm)).toEqual(["## When Needle shows it", "## How to fix it", "## Sources"]);
      expect(PRIVATE.filter((re) => re.test(stub))).toEqual([]);
    });
  });

  it("a checkout with CRLF line endings (Git for Windows) is current, and a page rewritten there gets LF only", () => {
    withDocsCopy((tmp, at) => {
      const files = docsFiles().map((f) => path.join(tmp, f));
      for (const f of files) writeFileSync(f, read(f).replace(/\n/g, "\r\n"));
      expect(docs.staleDocs(tmp)).toEqual([]);
      writeFileSync(at("canonical-missing"), readFileSync(at("canonical-missing"), "utf8").replace("Without one", "Without it"));
      expect(docs.staleDocs(tmp)).toEqual(["docs/findings/canonical-missing.md"]);
      expect(docs.renderDocs(tmp).get("docs/findings/canonical-missing.md")).toBe(read(path.join(PAGES, "canonical-missing.md")));
    });
  });

  it("node tools/docs.mjs --check exits 1 on stale docs and writes nothing; without --check it writes them", () => {
    const tmp = mkdtempSync(path.join(tmpdir(), "needle-docs-cli-"));
    try {
      for (const f of ["package.json", "lib", "docs", "tools/docs.mjs", "tests/fixtures/finding-triggers.js"]) {
        mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
        cpSync(path.join(ROOT, f), path.join(tmp, f), { recursive: true });
      }
      const run = (...args) => spawnSync(process.execPath, [path.join(tmp, "tools", "docs.mjs"), ...args], { cwd: tmp, encoding: "utf8" });
      expect(run("--check").status).toBe(0);
      const page = path.join(tmp, "docs", "findings", "canonical-missing.md");
      const changed = read(page).replace("Without one", "Without it");
      writeFileSync(page, changed);
      const check = run("--check");
      expect(check.status).toBe(1);
      expect(check.stderr).toContain("docs/findings/canonical-missing.md");
      expect(read(page)).toBe(changed);
      expect(run().status).toBe(0);
      expect(read(page)).toBe(read(path.join(PAGES, "canonical-missing.md")));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("7. docUrl: the GitHub page of a finding, with no page address", () => {
  it("builds the address of the finding's page from its ID", () => {
    expect(links.DOCS_URL).toBe("https://github.com/Izey-Van-der-haeghen/needle/blob/main/docs");
    expect(links.docUrl("canonical-missing")).toBe("https://github.com/Izey-Van-der-haeghen/needle/blob/main/docs/findings/canonical-missing.md");
  });

  it("carries the ID only: no query, no fragment, no page address", () => {
    const wrong = findings.FINDING_IDS.filter((id) => {
      const url = new URL(links.docUrl(id));
      return url.host !== "github.com" || url.search || url.hash || url.pathname !== `/Izey-Van-der-haeghen/needle/blob/main/docs/findings/${id}.md`
        || links.docUrl(id, "https://shop.example/private?order=1") !== links.docUrl(id);
    });
    expect(findings.FINDING_IDS.length).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  });

  const BAD = ["../x", "javascript:", "", "https://shop.example/page", "Canonical-Missing", "a/b", "a--b", "-a", "x.md", "a b", undefined, null, 42];
  it.each(BAD)("gives no link for %j", (bad) => {
    expect(links.docUrl(bad)).toBeNull();
  });
});

describe("8. the public docs hold no private paths (checked in CI too)", () => {
  it("no docs file names the private notes or a local path", () => {
    const files = docsFiles();
    expect(files.length).toBeGreaterThanOrEqual(findings.FINDING_IDS.length + 1);
    expect(files.flatMap((f) => PRIVATE.filter((re) => re.test(read(path.join(ROOT, f)))).map((re) => `${f}: ${re}`))).toEqual([]);
  });

  // tools/forbidden.local.txt is git-ignored, so this one runs only where it exists (as it does for
  // npm run package, which checks the zip; docs/ isn't in the zip).
  const local = path.join(ROOT, "tools", "forbidden.local.txt");
  it.skipIf(!existsSync(local))("no docs file holds a word from tools/forbidden.local.txt", () => {
    const words = read(local).split(/\r?\n/).map((w) => w.trim()).filter(Boolean);
    const files = docsFiles();
    expect(files.length).toBeGreaterThanOrEqual(findings.FINDING_IDS.length + 1);
    expect(files.flatMap((f) => words.filter((w) => read(path.join(ROOT, f)).toLowerCase().includes(w.toLowerCase())).map(() => f))).toEqual([]);
  });
});

describe("the checks above fail on a broken registry (mutation proof)", () => {
  const without = (obj, key) => Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

  it.each([
    ["a missing registry entry", () => registryProblems(findings.FINDING_IDS.filter((id) => id !== "og-image"), TRIGGERS, emit)],
    ["an extra registry entry", () => registryProblems([...findings.FINDING_IDS, "made-up"], TRIGGERS, emit)],
    ["a missing trigger", () => registryProblems(findings.FINDING_IDS, without(TRIGGERS, "og-image"), emit)],
    ["a trigger that gives another ID", () => registryProblems(findings.FINDING_IDS, { ...TRIGGERS, "og-image": TRIGGERS.viewport }, emit)]
  ])("%s is caught", (_name, check) => {
    expect(check().length).toBeGreaterThan(0);
  });

  // The cases below plant one fault, in og-image or a made-up ID, on top of the registry's own renames,
  // retired IDs and pages. So each must catch its fault and nothing else, whatever those hold: as they
  // are, and once an ID is retired as CONTRIBUTING.md says (copilot-nocache, after 1 March 2027).
  const DAY = "1 March 2027";
  /** The pages, with the "no longer shows" line under the title of id's. */
  const markRetired = (pages, id, day) => new Map([...pages].map(([name, text]) => [name, name === id ? text.replace("\n", `\n\n${retiredLine(day)}\n`) : text]));
  const asItIs = () => ({ ids: findings.FINDING_IDS, renames: findings.FINDING_ID_RENAMES, retired: findings.FINDING_ID_RETIRED, pages: readPages() });
  const nocacheRetired = () => {
    const s = asItIs();
    return { ...s, ids: s.ids.filter((id) => id !== "copilot-nocache"), retired: { ...s.retired, "copilot-nocache": DAY }, pages: markRetired(s.pages, "copilot-nocache", DAY) };
  };
  /** pinProblems and pageProblems with the registry's own renames and retired IDs, plus the case's. */
  const pins = (s, pinned, ids, renames = {}, retired = {}) => pinProblems(pinned, ids, { ...s.renames, ...renames }, { ...s.retired, ...retired });
  const pagesOk = (s, ids, pages, retired = {}) => pageProblems(ids, pages, { ...s.retired, ...retired });
  const renamed = (s) => s.ids.map((id) => (id === "og-image" ? "share-image" : id));
  const withoutOg = (s) => s.ids.filter((id) => id !== "og-image");
  const pagesWithoutOg = (s) => new Map([...s.pages].filter(([id]) => id !== "og-image"));

  describe.each([["as it is", asItIs], ["once copilot-nocache is retired", nocacheRetired]])("with the registry %s", (_state, state) => {
    it.each([
      ["a rename without FINDING_ID_RENAMES", (s) => pins(s, PINNED, renamed(s))],
      ["a rename whose new ID isn't pinned", (s) => pins(s, PINNED, renamed(s), { "og-image": "share-image" })],
      ["a rename that keeps the old ID registered", (s) => pins(s, [...PINNED, "share-image"], [...s.ids, "share-image"], { "og-image": "share-image" })],
      ["an ID pinned twice", (s) => pins(s, [...PINNED, "og-image"], s.ids)],
      ["a removal without FINDING_ID_RETIRED", (s) => pins(s, PINNED, withoutOg(s))],
      ["a retired ID that is still registered", (s) => pins(s, PINNED, s.ids, {}, { "og-image": DAY })],
      ["a retired ID that was never an ID", (s) => pins(s, PINNED, s.ids, {}, { "made-up": DAY })],
      ["a missing docs page", (s) => pagesOk(s, s.ids, pagesWithoutOg(s))],
      ["a docs page for an unknown ID", (s) => pagesOk(s, s.ids, new Map([...s.pages, ["made-up", "# Made up\n"]]))],
      ["a page that says it is retired, for an ID not in FINDING_ID_RETIRED", (s) => pagesOk(s, withoutOg(s), markRetired(s.pages, "og-image", DAY))],
      ["a retired ID whose page doesn't say so", (s) => pagesOk(s, withoutOg(s), s.pages, { "og-image": DAY })],
      ["a retired ID whose page gives another day", (s) => pagesOk(s, withoutOg(s), markRetired(s.pages, "og-image", "2 March 2027"), { "og-image": DAY })],
      ["a retired ID without its page", (s) => pagesOk(s, withoutOg(s), pagesWithoutOg(s), { "og-image": DAY })],
      ["a registered ID whose page says Needle no longer shows it", (s) => pagesOk(s, s.ids, markRetired(s.pages, "og-image", DAY))]
    ])("%s is caught, and nothing else", (_name, check) => {
      const problems = check(state());
      expect(problems.length).toBeGreaterThan(0);
      expect(problems.filter((p) => !/\b(og-image|share-image|made-up)\b/.test(p))).toEqual([]);
    });

    it("and what is allowed passes: a mapped and pinned rename, a retired ID with its page that says so", () => {
      const s = state();
      expect(pins(s, [...PINNED, "share-image"], renamed(s), { "og-image": "share-image" })).toEqual([]);
      expect(pins(s, PINNED, withoutOg(s), {}, { "og-image": DAY })).toEqual([]);
      expect(pagesOk(s, withoutOg(s), markRetired(s.pages, "og-image", DAY), { "og-image": DAY })).toEqual([]);
    });
  });
});
