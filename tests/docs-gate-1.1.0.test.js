// Step 22 of 1.1.0 (D2 and P3, the rest after 22a): the release gate and the pages that explain the scores
// and the list mode. notes/design-1.1.0/PLAN.md step 22, docs-schema.md section 2 and its review (B1, M10,
// M11).
//  - npm run package refuses while a registered ID's page is incomplete (tools/docs.mjs incompleteDocs) or
//    the generated parts of docs/ are out of date (staleDocs). It judges the IDs registered when it runs,
//    not a list fixed here. It builds on the real docs. CI runs it on every push, so a stub doesn't merge
//    (B1's "can merge" no longer holds: a step that adds an ID writes its page), and a "Checked" date may be
//    tomorrow (CI runs in UTC).
//  - docs/scores.md: the checklist score's checks and weights, generated from computeHealthScore, and the
//    AI readiness score's note and levels, generated from lib/geo.js. The weights are Needle's own. Every
//    number its hand-written lines state is probed in the code.
//  - docs/url-list.md: which rules "Many pages of one site" runs and which it leaves out, with the reasons,
//    generated from URL_LIST_RULES and URL_LIST_EXCLUDED, and the two results across pages.
//  - Texts that went further than their sources (M10): Cloudflare's block answers 403 or 402; Google-Extended
//    as Google's page describes it; js-content without a claim that rests only on tests by others; noindex-bing
//    quoting Bing's own words.
import { describe, it, expect, beforeAll, vi } from "vitest";
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { FINDING_IDS, FINDING_INFO, SEVERITY_LABEL, collectFindings } from "../lib/findings.js";
import { computeHealthScore, computeIndexability } from "../lib/popup-compute.js";
import { AI_SCORE_NOTE, aiReadinessScore, analyzeAIAccess } from "../lib/geo.js";
import { AI_BOTS } from "../lib/ai-bots.js";
import { URL_LIST_RULES, URL_LIST_EXCLUDED, SITE_LEVEL_RULES, TECH_ONLY_RULES, NEEDS_RENDERED_TEXT, LIST_MAX, LOW_TEXT_WORDS, listSummary, parseUrlList, rowFor } from "../lib/url-list.js";
import { buildHtmlReport } from "../lib/export.js";
import { INCLUDE } from "../tools/package-files.mjs";
import { BASE_INPUT, TRIGGERS } from "./fixtures/finding-triggers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = JSON.parse(readFileSync(path.join(ROOT, "manifest.json"), "utf8")).version;
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const doc = (name) => read(path.join(ROOT, "docs", name));
const page = (id) => doc(`findings/${id}.md`);
/** A page's section by its heading, up to the next one. */
const section = (text, name) => text.split(new RegExp(`^## ${name}$`, "m"))[1]?.split(/^## /m)[0] || "";
/** A generated block by its name. */
const block = (text, name) => text.match(new RegExp(`<!-- generated:${name}\\b[^>]*-->([\\s\\S]*?)<!-- /generated -->`))?.[1] || "";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Markdown text as read: escapes removed. */
const plain = (s) => s.replace(/\\(.)/g, "$1");

let docs;
beforeAll(async () => { docs = await import("../tools/docs.mjs"); });

describe("npm run package refuses while the docs are incomplete or out of date, and builds on the real docs", () => {
  let dir;
  const zip = () => path.join(dir, "dist", `needle-${VERSION}.zip`);
  const run = () => spawnSync(process.execPath, [path.join(dir, "tools", "package.mjs")], { cwd: dir, encoding: "utf8" });
  /** The copy's text of a docs file, and a way to put it back. */
  const file = (rel) => path.join(dir, "docs", rel);
  /** Breaks one file, runs the package, puts the file back; returns the run. */
  const refusal = (rel, plant) => {
    const before = read(file(rel));
    try {
      if (existsSync(zip())) rmSync(zip());
      plant(before);
      const r = run();
      return { ...r, zipped: existsSync(zip()) };
    } finally {
      writeFileSync(file(rel), before);
    }
  };

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "needle-gate-"));
    for (const f of [...INCLUDE, "tools", "package.json", "package-lock.json", "docs", "tests/fixtures/finding-triggers.js"]) {
      mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      cpSync(path.join(ROOT, f), path.join(dir, f), { recursive: true });
    }
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it("builds the zip on the real docs", () => {
    const r = run();
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(zip())).toBe(true);
  }, 60000);

  it("refuses a page whose sections aren't written, names it and what it lacks, and writes no zip", () => {
    const id = FINDING_IDS[0];
    const r = refusal(`findings/${id}.md`, (text) => writeFileSync(file(`findings/${id}.md`),
      text.replace(/^## How to fix it\n[\s\S]*?(?=^## )/m, "## How to fix it\n\nNot written yet. <!-- TODO: the steps. -->\n\n")));
    expect(r.status).toBe(1);
    expect(r.zipped).toBe(false);
    expect(r.stderr).toContain(`docs/findings/${id}.md`);
    expect(r.stderr).toMatch(/"Not written yet"/);
    expect(r.stderr).toMatch(/node tools\/docs\.mjs --complete/);
  }, 60000);

  it("judges every ID registered when it runs: a registered ID without a page is refused", () => {
    const id = FINDING_IDS.at(-1);
    const r = refusal(`findings/${id}.md`, () => rmSync(file(`findings/${id}.md`)));
    expect(r.status).toBe(1);
    expect(r.zipped).toBe(false);
    expect(r.stderr).toContain(`docs/findings/${id}.md`);
    expect(r.stderr).toMatch(/missing/);
  }, 60000);

  it("refuses a source checked on a day after today, and a source with no quote", () => {
    const id = "canonical-missing";
    const later = refusal(`findings/${id}.md`, (text) => writeFileSync(file(`findings/${id}.md`), text.replace(/Checked \d{1,2} \w+ \d{4}\./, "Checked 1 January 2099.")));
    expect(later.status).toBe(1);
    expect(later.stderr).toMatch(/"Checked 1 January 2099\." is after today/);
    const unquoted = refusal(`findings/${id}.md`, (text) => writeFileSync(file(`findings/${id}.md`), text.replace(/^(## Sources\n\n)[\s\S]*$/m,
      "$1- Google Search Central, [How to specify a canonical URL](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls). Checked 1 December 2026.\n")));
    expect(unquoted.status).toBe(1);
    expect(unquoted.stderr).toMatch(/quotes nothing/);
  }, 60000);

  it("builds when a source was checked on what is tomorrow here: in UTC, where CI runs, that day may have begun in Brussels", () => {
    const id = "canonical-missing";
    const t = new Date();
    const tomorrow = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12);
    const r = refusal(`findings/${id}.md`, (text) => writeFileSync(file(`findings/${id}.md`),
      text.replace(/Checked \d{1,2} \w+ \d{4}\./, `Checked ${tomorrow.getDate()} ${MONTHS[tomorrow.getMonth()]} ${tomorrow.getFullYear()}.`)));
    expect(r.status, r.stderr).toBe(0);
    expect(r.zipped).toBe(true);
  }, 60000);

  it("refuses docs whose generated parts no longer match the code: run node tools/docs.mjs", () => {
    const r = refusal("findings/canonical-missing.md", (text) => writeFileSync(file("findings/canonical-missing.md"), text.replace("Without one", "Without it")));
    expect(r.status).toBe(1);
    expect(r.zipped).toBe(false);
    expect(r.stderr).toMatch(/out of date/);
    expect(r.stderr).toContain("docs/findings/canonical-missing.md");
    expect(r.stderr).toContain("node tools/docs.mjs");
  }, 60000);

  it("refuses scores.md or url-list.md with a part still to write", () => {
    for (const name of ["scores.md", "url-list.md"]) {
      const r = refusal(name, (text) => writeFileSync(file(name), text.replace(/^(## [^\n]+\n\n)/m, "$1Not written yet. <!-- TODO: this part. -->\n\n")));
      expect(r.status, name).toBe(1);
      expect(r.stderr, name).toContain(`docs/${name}`);
    }
  }, 60000);

  it("node tools/docs.mjs --complete lists what isn't complete and exits 1; on the real docs it exits 0", () => {
    const cli = () => spawnSync(process.execPath, [path.join(dir, "tools", "docs.mjs"), "--complete"], { cwd: dir, encoding: "utf8" });
    const ok = cli();
    expect(ok.status, ok.stderr).toBe(0);
    const before = read(file("findings/thin.md"));
    try {
      writeFileSync(file("findings/thin.md"), before.replace(/^## When Needle shows it\n[\s\S]*?(?=^## )/m, "## When Needle shows it\n\nTODO\n\n"));
      const bad = cli();
      expect(bad.status).toBe(1);
      expect(bad.stderr).toContain("docs/findings/thin.md");
      expect(bad.stderr).toMatch(/TODO/);
    } finally {
      writeFileSync(file("findings/thin.md"), before);
    }
  }, 60000);
});

describe("the real docs are complete: every registered ID's page, scores.md and url-list.md", () => {
  it("incompleteDocs finds nothing today", () => {
    expect(docs.incompleteDocs(ROOT)).toEqual([]);
  });

  it("incompleteDocs also judges scores.md and url-list.md", () => {
    const missing = docs.incompleteDocs(path.join(ROOT, "tests")).map((p) => p.path);
    expect(missing).toEqual(expect.arrayContaining(["docs/scores.md", "docs/url-list.md"]));
  });

  it("by default a Checked date may be tomorrow: CI runs in UTC, where a day that began in Brussels hasn't begun yet", () => {
    // The last day a source on the real pages was checked, and 23:30 local time on the day before it.
    const texts = [doc("scores.md"), doc("url-list.md"), ...FINDING_IDS.map(page)];
    const days = texts.flatMap((t) => [...t.matchAll(/Checked (\d{1,2}) (\w+) (\d{4})\./g)])
      .map(([, d, m, y]) => new Date(Number(y), MONTHS.indexOf(m), Number(d), 12).getTime());
    const last = new Date(Math.max(...days));
    const eve = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 1, 23, 30);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(eve);
      expect(docs.incompleteDocs(ROOT)).toEqual([]);
      // Passing the day itself keeps the strict "not after today".
      expect(docs.incompleteDocs(ROOT, eve).map((p) => p.gaps.join(" ")).join(" ")).toMatch(/is after today/);
      // Two days before, the date is refused by default too.
      vi.setSystemTime(new Date(last.getFullYear(), last.getMonth(), last.getDate() - 2, 23, 30));
      expect(docs.incompleteDocs(ROOT).map((p) => p.gaps.join(" ")).join(" ")).toMatch(/is after today/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("CONTRIBUTING says a new finding's page must be complete in the same change, as CI builds the package on every push", () => {
    const text = read(path.join(ROOT, "CONTRIBUTING.md"));
    expect(text).toContain("node tools/docs.mjs --complete");
    expect(text).toMatch(/npm run package` refuses/);
    expect(text).toMatch(/must be complete in the same change/);
    expect(text).toMatch(/CI builds the store package on every push/);
    expect(text).not.toMatch(/can be merged/i);
    // The workflow does run the package after the tests.
    expect(read(path.join(ROOT, ".github", "workflows", "test.yml"))).toMatch(/run: npm run package/);
  });
});

describe("scores.md and url-list.md: each fault in them is caught on its own", () => {
  /** A day after every Checked date on the pages, so a date is never the fault. */
  const LATER = new Date(2030, 0, 1, 12);
  /** The first official source in a page's Sources. */
  const firstSource = (t) => section(t, "Sources").split("\n").find((l) => l.startsWith("- Google"));
  const onSource = (t, change) => t.replace(firstSource(t), change(firstSource(t)));
  const FAULTS = [
    ["a part still to write", (t) => t.replace(/^(## [^\n]+\n\n)/m, "$1Not written yet.\n\n"), /"Not written yet" is left/],
    ["a comment", (t) => t.replace(/^(## [^\n]+\n\n)/m, "$1<!-- x -->\n\n"), /a comment is left/],
    ["no title", (t) => t.replace(/^# /, ""), /doesn't start with its title/],
    ["a generated part removed", (t) => t.replace(/<!-- generated:[\s\S]*?<!-- \/generated -->/, ""), /its generated part "[a-z-]+" is missing/],
    ["a source without its date", (t) => onSource(t, (l) => l.replace(/ Checked \d{1,2} \w+ \d{4}\./, "")), /needs one "Checked D Month YYYY\."/],
    ["a source without a quote", (t) => onSource(t, (l) => l.replace(/: ".*"(?= Checked)/, ".")), /quotes nothing/],
    ["a source that isn't official", (t) => onSource(t, (l) => l.replace("(https://developers.google.com/", "(https://www.example.com/")), /isn't an official source/]
  ];
  let tmp;
  beforeAll(() => {
    tmp = mkdtempSync(path.join(tmpdir(), "needle-guides-"));
    cpSync(path.join(ROOT, "docs"), path.join(tmp, "docs"), { recursive: true });
    return () => rmSync(tmp, { recursive: true, force: true });
  });
  const gapsOf = (rel) => docs.incompleteDocs(tmp, LATER).filter((p) => p.path === rel).flatMap((p) => p.gaps);

  it.each(["scores.md", "url-list.md"].flatMap((name) => FAULTS.map(([fault, plant, says]) => [name, fault, plant, says])))("%s with %s", (name, fault, plant, says) => {
    const at = path.join(tmp, "docs", name);
    const real = read(at);
    expect(gapsOf(`docs/${name}`)).toEqual([]);
    try {
      const broken = plant(real);
      expect(broken, fault).not.toBe(real);
      writeFileSync(at, broken);
      expect(gapsOf(`docs/${name}`).join("; ")).toMatch(says);
    } finally {
      writeFileSync(at, real);
    }
  });
});

describe("docs/scores.md: how the scores are computed, with the weights taken from the code", () => {
  const health = computeHealthScore(BASE_INPUT.onpage, BASE_INPUT.tech);
  const total = health.checks.reduce((s, c) => s + c.weight, 0);
  const share = (w) => `${(Math.round((w / total) * 1000) / 10).toFixed(1)}%`;

  it("the README links to it, and it says the weights are Needle's own", () => {
    expect(doc("README.md")).toContain("](scores.md)");
    const text = doc("scores.md");
    expect(text).toMatch(/^# How the scores are computed$/m);
    expect(text).toContain("The checks and their weights are Needle's own judgement");
    // Only what can be checked: Google's Lighthouse does publish an SEO score, so the page doesn't say no one does.
    expect(text).toContain("no Google, Bing or AI vendor documentation gives them");
    expect(text).not.toMatch(/publishes such a score/);
    expect(text).toContain("A checklist score for this page, not a ranking prediction.");
    // The line the popup and the report show.
    expect(read(path.join(ROOT, "popup.js"))).toContain("A checklist score for this page, not a ranking prediction.");
    expect(read(path.join(ROOT, "lib", "export.js"))).toContain("A checklist score for this page, not a ranking prediction.");
  });

  it("lists every check of the checklist score with its weight and share, in the code's order, and the total", () => {
    const rows = block(doc("scores.md"), "weights").split("\n").filter((l) => /^\| (?!Check|---)/.test(l));
    expect(rows).toEqual(health.checks.map((c) => `| ${c.label} | ${c.weight} | ${share(c.weight)} |`));
    expect(block(doc("scores.md"), "weights")).toContain(`The weights add up to ${total}.`);
    expect(block(doc("scores.md"), "weights")).toContain(`divided by ${total}: a number out of 100`);
  });

  it("explains every check in a line of its own, by the label Needle shows", () => {
    const explained = section(doc("scores.md"), "The checks").split("\n").filter((l) => l.startsWith("- **")).map((l) => l.match(/^- \*\*(.+?):?\*\*/)[1]);
    expect(explained).toEqual(health.checks.map((c) => c.label));
  });

  /** A check's line under "## The checks", as read (escapes removed). */
  const checkLine = (label) => plain(section(doc("scores.md"), "The checks")).split("\n").find((l) => l.startsWith(`- **${label}:**`)) || "";
  /** A score in the page's words. */
  const say = (n) => ({ 1: "full marks", 0.5: "half", 0.25: "a quarter", 0: "none" })[Math.round(n * 100) / 100] ?? String(Math.round(n * 100) / 100);
  /** What a check loses, in the page's words. */
  const loses = (n) => say(1 - n);
  /** One check's score on the clean page with some fields changed. */
  const scoreOf = (label, onpage = {}, tech = {}) => computeHealthScore({ ...BASE_INPUT.onpage, ...onpage }, { ...BASE_INPUT.tech, ...tech })
    .checks.find((c) => c.label === label).score;
  const img = (n, over = {}) => ({ src: `https://www.example.com/img/${n}.jpg`, alt: `Photo ${n}`, displayedWidth: 800, displayedHeight: 600, ...over });
  /** Four content images, the first `k` with `over`. */
  const imgs = (k, over) => ({ images: Array.from({ length: 4 }, (_, i) => img(i, i < k ? over : {})) });
  const h = (...levels) => levels.map((level) => ({ level, text: `H${level}` }));
  const OK_LD = { type: "Organization", raw: { "@context": "https://schema.org", "@type": "Organization", name: "Example", url: "https://www.example.com/" } };

  // Each check's line holds every number the code gives it, in the page's words ("full marks", "half", "none", "a quarter"
  // or the number): a changed number in the code, or a hand edit of the line, fails here.
  const CASES = [
    ["Indexability", () => [
      `${say(scoreOf("Indexability"))} with ✓`,
      `${say(scoreOf("Indexability", {}, { redirected: true, finalUrl: "https://www.example.com/x/" }))} with !`,
      `${say(scoreOf("Indexability", {}, { status: 404 }))} with ✗`]],
    ["Canonical", () => {
      expect(scoreOf("Canonical", { canonical: "" }, { headers: { link: '<https://www.example.com/guide/>; rel="canonical"' } })).toBe(scoreOf("Canonical"));
      expect(scoreOf("Canonical", { canonical: "https://www.example.com/other/" })).toBe(scoreOf("Canonical"));
      return [`${say(scoreOf("Canonical"))} when the page names a canonical`, "or in the HTTP `Link` header, wherever it points",
        `${say(scoreOf("Canonical", { canonical: "" }))} without one`];
    }],
    ["Technical basics", () => [
      `starts at ${say(scoreOf("Technical basics"))}`,
      `loses ${loses(scoreOf("Technical basics", { viewport: "" }))} without a viewport meta tag`,
      `${loses(scoreOf("Technical basics", {}, { finalUrl: "http://www.example.com/guide/" }))} when the page ends on an \`http://\` address`,
      `${loses(scoreOf("Technical basics", { mixedContent: [{ url: "http://www.example.com/a.js" }] }))} when the page loads files over \`http://\``]],
    ["H1 structure", () => [
      `${say(scoreOf("H1 structure", { headings: h(1, 2) }))} with exactly one visible H1`,
      `${say(scoreOf("H1 structure", { headings: h(1, 1, 2) }))} with more than one`,
      `${say(scoreOf("H1 structure", { headings: [{ level: 1, text: "Menu", hidden: true }, ...h(2)] }))} when the only H1 is hidden`,
      `${say(scoreOf("H1 structure", { headings: h(2) }))} without an H1`]],
    ["Heading hierarchy", () => {
      const skips = (...levels) => scoreOf("Heading hierarchy", { headings: h(...levels) });
      expect(skips(1, 3, 1, 3)).toBe(skips(1, 3));
      return [`${say(skips(1, 2))} when no visible heading skips a level`, `${say(skips(1, 3))} with one or two skips`,
        `${say(skips(1, 3, 1, 3, 1, 3))} with three or more`];
    }],
    ["Content depth", () => {
      const depth = (n) => scoreOf("Content depth", { mainContentWordCount: n });
      expect(depth(149)).toBe(depth(50));
      return [`${say(depth(150))} with 150 words or more`, `${say(depth(149))} with 50 to 149`, `${say(depth(49))} with fewer`];
    }],
    ["Images", () => {
      const images = (k, over) => scoreOf("Images", imgs(k, over));
      // An image without alt costs the share of such images, 1 in 4 here.
      expect(1 - images(1, { alt: "", altMissing: true })).toBe(1 / 4);
      expect(images(4, { lazyAboveFold: true })).toBe(images(1, { lazyAboveFold: true }));
      return [`starts at ${say(images(0))}`, "loses the share of images without an `alt` attribute",
        `(at most ${loses(images(4, { alt: "", altMissing: true }))};`,
        `${loses(images(1, { brokenLoad: true }))} for each image that doesn't load (at most ${loses(images(4, { brokenLoad: true }))})`,
        `${loses(images(1, { oversized: true }))} for each image over your file-size limit in Settings (at most ${loses(images(4, { oversized: true }))})`,
        `${loses(images(1, { lazyAboveFold: true }))} when an image near the top of the page is lazy-loaded`];
    }],
    ["Schema markup", () => {
      const bad = TRIGGERS["schema-required"][0].input.onpage.schema[0];
      // The share of blocks without an error: 1 in 2 here.
      expect(scoreOf("Schema markup", { schema: [OK_LD, bad] })).toBe(1 / 2);
      return ["the share of JSON-LD blocks without an error",
        `${say(scoreOf("Schema markup", { schema: [], microdataTypes: ["Product"] }))} when it has microdata or RDFa`,
        `${say(scoreOf("Schema markup", { schema: [] }))} otherwise`];
    }],
    ["Title length", () => {
      const title = (t) => scoreOf("Title length", { title: t });
      expect(title("t".repeat(80))).toBe(title("Guide"));
      return [`${say(title(BASE_INPUT.onpage.title))} when the title fits in a Google result`, `${say(title("t".repeat(80)))} when it is too long or too short`,
        `${say(title(""))} without a title`];
    }],
    ["Description length", () => {
      // "The same" as the title: the same scores for a long, a short and no description.
      const desc = (d) => scoreOf("Description length", { description: d });
      const title = (t) => scoreOf("Title length", { title: t });
      expect([desc(BASE_INPUT.onpage.description), desc("d".repeat(300)), desc("A short one."), desc("")])
        .toEqual([title(BASE_INPUT.onpage.title), title("t".repeat(80)), title("Guide"), title("")]);
      return ["the same for the meta description"];
    }],
    ["OG / social tags", () => {
      const og = (o) => scoreOf("OG / social tags", { og: o });
      expect(og({ title: "A title" })).toBe(og({ image: "https://www.example.com/a.jpg" }));
      return [`${say(og({ title: "A title", image: "https://www.example.com/a.jpg" }))} with both`, `${say(og({ title: "A title" }))} with one of them`,
        `${say(og({}))} without`];
    }],
    ["Hreflang", () => [
      `${say(scoreOf("Hreflang"))} without hreflang`,
      `${say(scoreOf("Hreflang", TRIGGERS.hreflang[1].input.onpage))} with warnings`,
      `${say(scoreOf("Hreflang", TRIGGERS.hreflang[0].input.onpage))} with errors`]]
  ];
  it.each(CASES)("%s: the numbers in its line are the code's", (label, phrases) => {
    const line = checkLine(label).toLowerCase();
    expect(line, label).not.toBe("");
    for (const p of phrases()) expect(line, p).toContain(p.toLowerCase());
  });

  it("every check has a case above", () => {
    expect(CASES.map(([label]) => label)).toEqual(health.checks.map((c) => c.label));
  });

  it("gives the grades and words of the downloaded report where the code starts them", () => {
    const text = plain(section(doc("scores.md"), "The checklist score"));
    const g = text.match(/grade A from (\d+), B from (\d+), C from (\d+), D from (\d+) and F below (\d+);/);
    const w = text.match(/"looking good" from (\d+), "room to improve" from (\d+) and "needs attention" below (\d+)\./);
    expect(g, "the grade line").not.toBeNull();
    expect(w, "the words line").not.toBeNull();
    const [a, b, c, d, f] = g.slice(1).map(Number);
    const [good, warn, below] = w.slice(1).map(Number);
    expect([f, below]).toEqual([d, warn]);
    // Scores across the whole range, from the clean page with checks failed and a share of images without alt.
    const img = (n, altMissing) => ({ src: `https://www.example.com/i${n}.jpg`, alt: altMissing ? "" : "x", altMissing, displayedWidth: 800, displayedHeight: 600 });
    const seen = new Map();
    for (const tech of [{}, { status: 404 }]) for (const words of [600, 0]) for (const og of [BASE_INPUT.onpage.og, {}]) for (const title of [BASE_INPUT.onpage.title, ""])
      for (const description of [BASE_INPUT.onpage.description, ""]) for (const viewport of ["width=device-width", ""]) for (let k = 0; k <= 10; k++) {
        const op = { ...BASE_INPUT.onpage, mainContentWordCount: words, og, title, description, viewport, images: Array.from({ length: 20 }, (_, i) => img(i, i < k)) };
        const hs = computeHealthScore(op, { ...BASE_INPUT.tech, ...tech });
        seen.set(hs.score, hs);
      }
    // The scores on both sides of every boundary are among them.
    for (const edge of [a, b, c, d, good, warn]) expect([seen.has(edge), seen.has(edge - 1)], String(edge)).toEqual([true, true]);
    for (const [score, hs] of seen) {
      expect(hs.grade, String(score)).toBe(score >= a ? "A" : score >= b ? "B" : score >= c ? "C" : score >= d ? "D" : "F");
      expect(hs.level, String(score)).toBe(score >= good ? "good" : score >= warn ? "warn" : "bad");
    }
    // The words are the report's.
    const report = (hs) => buildHtmlReport({ url: "https://www.example.com/", onpage: BASE_INPUT.onpage, technical: BASE_INPUT.tech, geo: null, health: hs,
      verdict: null, theme: "light", version: "1.1.0", offpage: null });
    expect(report(seen.get(good))).toContain(`grade ${seen.get(good).grade} · looking good`);
    expect(report(seen.get(warn))).toContain(`grade ${seen.get(warn).grade} · room to improve`);
    expect(report(seen.get(warn - 1))).toContain(`grade ${seen.get(warn - 1).grade} · needs attention`);
  });

  it("the verdicts it names are the ones computeIndexability gives", () => {
    const verdict = (tech, onpage = {}) => computeIndexability({ ...BASE_INPUT.onpage, ...onpage }, { ...BASE_INPUT.tech, ...tech }).verdict;
    expect([verdict({}), verdict({ status: 404 }), verdict({ redirected: true, finalUrl: "https://www.example.com/x/" }), verdict({ status: 0 })])
      .toEqual(["Indexable", "Not indexable", "Redirected", "Not verified"]);
    expect(verdict({ robotsTxt: { ...BASE_INPUT.tech.robotsTxt, pathAllowed: { allowed: false, rule: "Disallow: /" } } })).toBe("Blocked from crawling");
    expect(verdict({}, { canonical: "https://www.example.com/other/" })).toBe("Canonical points elsewhere");
    const verdicts = section(doc("scores.md"), "The indexing verdict");
    for (const v of ["Indexable", "Not indexable", "Blocked from crawling", "Redirected", "Canonical points elsewhere", "Not verified", "Check the details"]) {
      expect(verdicts, v).toContain(`"${v}"`);
    }
  });

  it("says what the verdict reads while the server check runs, and which page problems read \"Not indexable\" or a warning", () => {
    const text = plain(section(doc("scores.md"), "The indexing verdict"));
    const pending = (onpage = {}) => computeIndexability({ ...BASE_INPUT.onpage, ...onpage }, { pending: true }).verdict;
    const running = text.split("\n").find((l) => l.startsWith("While the server check is still running")) || "";
    expect(running).toContain(`reads "${pending()}"`);
    // noindex on the page, or an unavailable_after date that has passed, is "Not indexable" at once.
    expect(pending({ robots: "noindex" })).toBe(pending({ robots: "unavailable_after: 2020-01-01" }));
    expect(running).toContain(`Noindex in the robots meta tag, or an unavailable_after date there that has passed, already reads "${pending({ robots: "noindex" })}"`);
    expect(running).toContain(`a canonical that points elsewhere, reads "${pending({ canonical: "https://www.example.com/other/" })}"`);
    // The ✗ line names the passed date, and the ! line a robots.txt that answers 429.
    const after = computeIndexability({ ...BASE_INPUT.onpage, robots: "unavailable_after: 2020-01-01" }, BASE_INPUT.tech);
    expect(after.level).toBe("bad");
    expect(text.split("\n").find((l) => l.startsWith("- ✗"))).toContain(`"${after.verdict}"`);
    expect(text.split("\n").find((l) => l.startsWith("- ✗"))).toContain("an unavailable_after date that has passed");
    const busy = computeIndexability(BASE_INPUT.onpage, { ...BASE_INPUT.tech, robotsTxt: { ...BASE_INPUT.tech.robotsTxt, ok: false, status: 429, pathAllowed: null } });
    expect(busy).toMatchObject({ level: "warn", verdict: "Indexable" });
    expect(text.split("\n").find((l) => l.startsWith("- !"))).toContain("a robots.txt that answers with a server error or 429");
  });

  it("gives the AI readiness note word for word, and the levels aiReadinessScore draws", () => {
    const ai = block(doc("scores.md"), "ai-score");
    expect(ai).toContain(AI_SCORE_NOTE);
    const level = (blockedSearchCount, misses) => aiReadinessScore({ blockedSearchCount }, Array.from({ length: misses }, () => ({ ok: false })), []);
    expect(level(2, 0)).toEqual({ score: 80, level: "good" });
    expect(level(1, 3)).toEqual({ score: 75, level: "warn" });
    expect(level(5, 0)).toEqual({ score: 50, level: "warn" });
    expect(level(4, 3)).toEqual({ score: 45, level: "bad" });
    // The score's tag carries the symbol of its level (tag() in lib/popup-helpers.js).
    expect(ai).toContain("| 80 to 100 | ✓ |");
    expect(ai).toContain("| 50 to 79 | ! |");
    expect(ai).toContain("| 0 to 49 | ✗ |");
    // From the highest band down.
    const at = ["| 80 to 100 |", "| 50 to 79 |", "| 0 to 49 |"].map((r) => ai.indexOf(r));
    expect(at).toEqual([...at].sort((x, y) => x - y));
  });

  it("is generated from the code: a hand-edited weight or note is out of date, and node tools/docs.mjs puts it back", () => {
    const tmp = mkdtempSync(path.join(tmpdir(), "needle-scores-"));
    try {
      cpSync(path.join(ROOT, "docs"), path.join(tmp, "docs"), { recursive: true });
      const at = path.join(tmp, "docs", "scores.md");
      const real = read(at);
      writeFileSync(at, real.replace(`| ${health.checks[0].label} | ${health.checks[0].weight} |`, `| ${health.checks[0].label} | 20 |`));
      expect(docs.staleDocs(tmp)).toEqual(["docs/scores.md"]);
      expect(docs.renderDocs(tmp).get("docs/scores.md")).toBe(real);
      writeFileSync(at, real.replace(AI_SCORE_NOTE, AI_SCORE_NOTE.replace("10 points", "12 points")));
      expect(docs.staleDocs(tmp)).toEqual(["docs/scores.md"]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("docs/url-list.md: which rules Many pages of one site runs, which it leaves out and why", () => {
  const text = () => doc("url-list.md");
  const runs = () => block(text(), "list-rules");
  const left = () => block(text(), "list-excluded");

  it("the README links to it; it names the mode, the list's size and the low-text line from the code", () => {
    expect(doc("README.md")).toContain("](url-list.md)");
    expect(text()).toMatch(/^# Many pages of one site$/m);
    expect(text()).toContain(`up to ${LIST_MAX} pages`);
    expect(runs()).toContain(`fewer than ${LOW_TEXT_WORDS} words`);
    expect(runs()).toContain(`runs these ${URL_LIST_RULES.size} of Needle's rules on it:`);
  });

  it("says the addresses are on any one host, paths go on the first full address's host, and access is asked for", () => {
    const intro = plain(text().split(/^## /m)[0]);
    expect(intro).toContain(`Paste up to ${LIST_MAX} addresses on one host, with or without www`);
    expect(intro).not.toMatch(/on the site in your tab/);
    // Any one host, not the tab's: the first full address sets it, and a path is read on it.
    const parsed = parseUrlList("https://shop.example.org/a\n/b\nhttps://www.example.com/c", { tabUrl: "https://www.example.com/" });
    expect(parsed.urls).toEqual(["https://shop.example.org/a", "https://shop.example.org/b"]);
    expect(intro).toContain("paths like /contact, read on the host of the first full address or, without one, of the page in your tab");
    expect(parseUrlList("/contact", { tabUrl: "https://www.example.com/x" }).urls).toEqual(["https://www.example.com/contact"]);
    // The popup asks for access to websites before it requests anything (tests/popup-url-list-1.1.0.test.js).
    expect(intro).toContain("The first time, Needle asks for access to websites to read them.");
    // It stops on the statuses the code stops on (checkUrlList stops on a rate-limit or busy row).
    const stateOf = (status) => rowFor("https://www.example.com/a", { status, url: "https://www.example.com/a", text: "" },
      { origin: { robotsTxt: null, skipRobots: true, spent: 0 }, parse: () => ({}) }).state;
    expect([stateOf(429), stateOf(503)]).toEqual(["rate-limit", "busy"]);
    expect(intro).toContain("It stops when the site answers HTTP 429 (too many requests) or 503");
  });

  it("lists every rule the list runs once, by its name and linked to its page", () => {
    const linked = [...runs().matchAll(/\]\(findings\/([a-z0-9-]+)\.md\)/g)].map((m) => m[1]);
    expect([...linked].sort()).toEqual([...URL_LIST_RULES].sort());
    // The link text is the finding's name; a code span such as `<head>` is the only markup it may add.
    const names = new Map([...runs().matchAll(/\[([^\]]+)\]\(findings\/([a-z0-9-]+)\.md\)/g)].map((m) => [m[2], plain(m[1]).replaceAll("`", "")]));
    for (const id of URL_LIST_RULES) expect(names.get(id), id).toBe(FINDING_INFO[id].name);
    for (const id of linked) expect(existsSync(path.join(ROOT, "docs", "findings", `${id}.md`)), id).toBe(true);
  });

  it("marks the rules shown once per site and those not judged on a page with little server text", () => {
    const line = (id) => plain(runs()).split("\n").find((l) => l.includes(`(findings/${id}.md)`));
    for (const id of SITE_LEVEL_RULES) if (URL_LIST_RULES.has(id)) expect(line(id), id).toContain("once per site");
    for (const id of NEEDS_RENDERED_TEXT) expect(line(id), id).toContain("not on a page with little server text");
    // The rules that also run on a redirect or an error page, and only those.
    const techOnly = [...URL_LIST_RULES].filter((id) => TECH_ONLY_RULES.has(id) && !SITE_LEVEL_RULES.has(id));
    expect(techOnly.length).toBeGreaterThan(0);
    for (const id of techOnly) expect(line(id), id).toContain("also on a redirect or an error page");
    const marked = [...URL_LIST_RULES].filter((id) => line(id)?.includes("also on a redirect or an error page"));
    expect(marked.sort()).toEqual(techOnly.sort());
  });

  it("lists every rule it leaves out, with the code's reason word for word", () => {
    const rows = plain(left()).split("\n").filter((l) => l.startsWith("| ["));
    expect(rows.map((l) => l.match(/\(findings\/([a-z0-9-]+)\.md\)/)[1]).sort()).toEqual(Object.keys(URL_LIST_EXCLUDED).sort());
    for (const [id, reason] of Object.entries(URL_LIST_EXCLUDED)) expect(rows.find((l) => l.includes(`(findings/${id}.md)`)), id).toContain(`| ${reason} |`);
    // Together they are every registered ID.
    expect([...URL_LIST_RULES, ...Object.keys(URL_LIST_EXCLUDED)].sort()).toEqual([...FINDING_IDS].sort());
  });

  it("explains the two results across pages with their names and severities from the code", () => {
    const row = (url) => ({ url, finalUrl: url, state: "ok", status: 200, lowText: false, indexability: { level: "good" }, canonical: url,
      title: "The same title", description: "The same description", findings: [] });
    const lines = listSummary({ rows: [row("https://www.example.com/a/"), row("https://www.example.com/b/")] }).lines;
    expect(lines.map((l) => l.id)).toEqual(["dup-title", "dup-desc"]);
    const across = block(text(), "list-across");
    for (const l of lines) expect(plain(across), l.id).toContain(`| ${l.label} | ${SEVERITY_LABEL[l.severity]} |`);
  });

  it("is generated from the code: a changed reason is out of date", () => {
    const tmp = mkdtempSync(path.join(tmpdir(), "needle-url-list-"));
    try {
      cpSync(path.join(ROOT, "docs"), path.join(tmp, "docs"), { recursive: true });
      const at = path.join(tmp, "docs", "url-list.md");
      const [id, reason] = Object.entries(URL_LIST_EXCLUDED)[0];
      writeFileSync(at, read(at).replace(reason.slice(0, 20), "Something else"));
      expect(docs.staleDocs(tmp), id).toEqual(["docs/url-list.md"]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("Cloudflare's AI Crawl Control answers a blocked bot with 403 or 402 (its documentation), in all four places", () => {
  const SAYS = /HTTP 403 or 402/;
  const NARROW = /HTTP 403\)/;

  it("the ai-cloudflare finding", () => {
    const f = collectFindings(TRIGGERS["ai-cloudflare"][0].input).find((x) => x.id === "ai-cloudflare");
    expect(f.why).toMatch(SAYS);
    expect(f.why).not.toMatch(NARROW);
  });

  it("the report's AI section and the popup's AI tab", () => {
    const geo = { aiAccess: { bots: [], blockedCount: 0, blockedSearchCount: 0, totalCount: 0, cloudflareManaged: true }, eeat: [], citability: [], robotsKnown: true };
    const html = buildHtmlReport({ url: "https://www.example.com/", onpage: BASE_INPUT.onpage, technical: BASE_INPUT.tech, geo, health: null, verdict: null, theme: "light", version: "1.1.0", offpage: null });
    const hint = html.match(/<p class="hint">Cloudflare manages[^<]*<\/p>/)?.[0] || "";
    expect(hint).toMatch(SAYS);
    expect(hint).not.toMatch(NARROW);
    // The popup draws its hint from popup.js (tests/popup-cloudflare-1.1.0.test.js renders it).
    const popup = read(path.join(ROOT, "popup.js")).match(/Cloudflare manages this robots\.txt\.[^<]*/)?.[0] || "";
    expect(popup).toMatch(SAYS);
    expect(popup).not.toMatch(NARROW);
  });

  it("the comment where Needle reads Cloudflare's managed robots.txt", () => {
    const geoSrc = read(path.join(ROOT, "lib", "geo.js"));
    const comment = geoSrc.slice(0, geoSrc.indexOf("cloudflareManaged:")).split("\n").slice(-3).join("\n");
    expect(comment).toMatch(/403 or 402/);
    expect(comment).not.toMatch(NARROW);
  });

  it("the docs page quotes both answers from Cloudflare's page", () => {
    const sources = section(page("ai-cloudflare"), "Sources");
    expect(sources).toContain("403 Forbidden: Use this option if you wish to indicate that you do not want the AI crawler to access your content.");
    expect(sources).toContain("402 Payment Required: Use this option if you wish to indicate that the AI crawler must pay to access your content.");
  });
});

describe("ai-google-extended says what Google's own pages say", () => {
  const f = () => collectFindings(TRIGGERS["ai-google-extended"][0].input).find((x) => x.id === "ai-google-extended");
  const EXT_URL = "](https://developers.google.com/crawling/docs/google-extended)";
  const BLOG_URL = "](https://developers.google.com/search/blog/2026/10/ai-training-control)";

  it("the finding: training of the foundation models behind Google's generative AI products, and grounding them outside Search, such as Gemini apps; no Vertex AI, which the page no longer names", () => {
    // Google's page: "training future generations of foundation models that power commercially available Google generative
    // AI products", and it lists models the token doesn't cover (spam, specialised, accessibility), so not "its AI models".
    expect(f().why).toBe("Google won't use this site to train the future foundation models behind its generative AI products, or to ground those products outside Search, such as Gemini apps. Google Search, including AI Mode and AI Overviews, is not affected.");
    expect(f().fix).toBe("Allow Google-Extended in robots.txt if you want your pages eligible to appear in Gemini apps' answers; leave it blocked if you don't.");
    const bot = AI_BOTS.find((b) => b.ua === "Google-Extended");
    expect(bot.purpose).not.toMatch(/Vertex/);
    expect(bot.purpose).toMatch(/outside Search, such as Gemini apps/);
    expect(bot.purpose).toMatch(/future foundation models behind its generative AI products/);
    for (const text of [f().why, bot.purpose]) expect(text).not.toMatch(/its (?:future )?AI models/);
  });

  it("the docs page quotes Google-Extended's page and the blog post that names Gemini apps", () => {
    const sources = section(page("ai-google-extended"), "Sources");
    const bullet = (url, quote) => sources.split("\n").some((l) => l.includes(url) && l.includes(quote));
    expect(bullet(EXT_URL, "aside from Search and other Search services")).toBe(true);
    expect(bullet(EXT_URL, "Google-Extended doesn't impact a site's inclusion in Google Search")).toBe(true);
    expect(bullet(BLOG_URL, "Websites that specifically allow Google-Extended are eligible to appear in responses and receive clicks via grounding in Gemini Apps.")).toBe(true);
    // Blocking it doesn't stop a model from citing the site, so the page doesn't promise citations.
    expect(section(page("ai-google-extended"), "How to fix it")).not.toMatch(/\bcite\b/);
    expect(bullet(EXT_URL, "Models may still output references or links to domains that have disallowed Google-Extended.")).toBe(true);
  });

  it("the page says what the blog says (eligible, not \"only\"), and that a __usage_ai-training group doesn't give this finding", () => {
    const when = section(page("ai-google-extended"), "When Needle shows it");
    expect(when).not.toMatch(/\bonly sites\b/);
    expect(when).toContain("sites that allow Google-Extended are eligible to appear in their answers through grounding");
    expect(when).toContain("A `__usage_ai-training` group doesn't give this finding");
    // Needle reads only the Google-Extended group, or `*` without one.
    const blocked = (text) => collectFindings({ ...TRIGGERS["ai-google-extended"][0].input,
      geo: { ...TRIGGERS["ai-google-extended"][0].input.geo, aiAccess: analyzeAIAccess({ ok: true, status: 200, text }, "/guide/") } })
      .some((x) => x.id === "ai-google-extended");
    expect(blocked("User-agent: Google-Extended\nDisallow: /\n")).toBe(true);
    expect(blocked("User-agent: __usage_ai-training\nDisallow: /\n")).toBe(false);
    const sources = section(page("ai-google-extended"), "Sources");
    expect(sources.split("\n").some((l) => l.includes(EXT_URL) && l.includes("Google intends to support the shared machine-readable training preference signal (with `user-agent: __usage_ai-training`) in early 2027."))).toBe(true);
  });
});

describe("js-content rests on Google's words; what it assumes about AI crawlers is Needle's own rule", () => {
  const WHY = "Crawlers that don't run JavaScript miss it. Google says not all bots can run JavaScript, and several AI vendors don't say whether their crawlers do.";

  it("the Technical tab's notice under the same heading gives the finding's reason, not tests by others", async () => {
    const { serverView, crawlerModel } = await import("../lib/crawler-view.js");
    const { crawlerViewHtml } = await import("../lib/views/crawler-view.js");
    const at = "https://www.example.com/guide/";
    const html = "<!DOCTYPE html><html><head></head><body><p>A few words</p></body></html>";
    const tech = { status: 200, finalUrl: at, redirected: false, headers: {}, raw: { wordCount: 100, headings: 0, links: 0, schema: 0, htmlLen: html.length, htmlSnippet: "", challenge: false, view: serverView(html, at) } };
    const card = crawlerViewHtml(crawlerModel({ tech, rendered: { wordCount: 600, headings: 0, links: 0, schema: 0, htmlLen: 900 },
      onpage: { url: at, title: "Guide", headings: [], links: { details: [] }, schema: [] } }), { externalIcon: "" });
    const notice = card.match(/<div class="notice"><strong>Much of the text needs JavaScript<\/strong><div>([^<]*)<\/div>/)?.[1];
    expect(notice).toBe(WHY);
  });

  it("the finding no longer rests on tests by others", () => {
    for (const t of TRIGGERS["js-content"]) {
      const f = collectFindings(t.input).find((x) => x.id === "js-content");
      expect(f.why.startsWith(WHY), t.note).toBe(true);
      expect(f.why).not.toMatch(/tests by others/);
    }
  });

  it("the docs page quotes Google, says the rest is Needle's own rule, and keeps tests by others under Further reading", () => {
    const sources = section(page("js-content"), "Sources");
    expect(sources).toContain("not all bots can run JavaScript.");
    const own = sources.split("\n").filter((l) => l.startsWith(`- ${docs.OWN_RULE}`)).join("\n");
    expect(own).toMatch(/doesn't say/);
    expect(own).toMatch(/70%/);
    expect(sources).not.toMatch(/vercel\.com/);
    expect(section(page("js-content"), "Further reading")).toMatch(/vercel\.com/);
  });
});

describe("noindex-bing quotes Bing's own words, and its page is complete", () => {
  it("has no gap left: the TODO is gone", () => {
    expect(docs.pageGaps(page("noindex-bing"))).toEqual([]);
  });

  it("says that reading none in a bingbot or msnbot meta tag as noindex is Needle's own rule, as Bing's readable pages list only noindex", () => {
    const meta = collectFindings({ ...TRIGGERS["noindex-bing"][0].input, onpage: { ...TRIGGERS["noindex-bing"][0].input.onpage, robots: "bingbot: none" } })
      .find((x) => x.id === "noindex-bing");
    expect(meta.why).toMatch(/^"none" in a bingbot or msnbot meta tag keeps this page out of Bing/);
    const own = section(page("noindex-bing"), "Sources").split("\n").filter((l) => l.startsWith(`- ${docs.OWN_RULE}`)).join("\n");
    expect(own).toMatch(/`none` in a `bingbot` or `msnbot` meta tag counts as `noindex`/);
  });

  it("quotes Bing on noindex and on msnbot, and says that reading msnbot in a meta tag is Needle's own rule", () => {
    const sources = section(page("noindex-bing"), "Sources");
    expect(sources).toContain("](https://blogs.bing.com/webmaster/2025/10/Bing-Introduces-Support-for-the-data-nosnippet-HTML-Attribute/)");
    expect(sources).toContain("noindex: Prevents a page from being indexed.");
    expect(sources).toContain("If you have a specific set of directives for the msnbot user agent (but not for the bingbot user agent), BingBot will honor these.");
    const own = sources.split("\n").filter((l) => l.startsWith(`- ${docs.OWN_RULE}`)).join("\n");
    expect(own).toMatch(/msnbot/);
  });
});
