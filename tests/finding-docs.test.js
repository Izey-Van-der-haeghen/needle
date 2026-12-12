// Step 22a of 1.1.0: the hand-written sections of every finding's docs page. Each page says when Needle
// shows the finding, how to fix it, and the sources it rests on: a quote from an official page with the
// day it was checked, or "Needle's own rule" with what the limit is. tools/docs.mjs checks a page
// (pageGaps); these tests run it on every page, and prove that it catches a stub and each kind of gap.
//
// The pages of the 63 IDs registered before 22a must be complete, except for a source still to quote
// (SOURCE_TODO). A page added since may still be the stub tools/docs.mjs writes. Both can merge, but the
// release gate in npm run package (added in a later step) is to refuse them, through incompleteDocs.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FINDING_IDS, FINDING_ID_RENAMES, FINDING_ID_RETIRED, collectFindings } from "../lib/findings.js";
import { SNIPPET, snippetLength } from "../lib/snippet.js";
import { DEFAULT_IMAGE_RULES, LEAD_IMAGE_MIN_WIDTH } from "../lib/image-rules.js";
import { ROBOTS_MATCH_MS } from "../lib/robots.js";
import { validateHreflang } from "../lib/hreflang.js";
import { suggestMissingSchemas } from "../lib/schema-validator.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** A file's text, with CRLF line endings (a Git for Windows checkout) read as LF. */
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
/** Where an ID's page is under a root; a renamed ID's page is under its new name. */
const pageFile = (id, root = ROOT) => path.join(root, "docs", "findings", `${FINDING_ID_RENAMES[id] ?? id}.md`);
const page = (id) => read(pageFile(id));
/** A fixed day for the planted faults: noon local time, 11 December 2026. */
const DAY = new Date(2026, 11, 11, 12);
/**
 * The latest day a Checked date on the real pages may have: tomorrow. A source checked just after
 * midnight in Brussels has a date that hasn't begun yet in UTC, where CI runs. The package gate keeps
 * the strict "not after today".
 */
const LATEST = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return d; })();

/** The IDs whose pages were written in step 22a (every ID registered on 11 December 2026). */
const WRITTEN = [
  "ai-blocked", "ai-cloudflare", "ai-google-extended", "canonical-body", "canonical-elsewhere", "canonical-js",
  "canonical-missing", "canonical-multiple", "copilot-grounding", "copilot-legacy", "copilot-noarchive",
  "copilot-nocache", "desc-body", "desc-long", "desc-missing", "desc-short", "eeat", "h1-hidden", "h1-missing",
  "h1-multiple", "heading-skips", "hreflang", "hreflang-alternates", "hreflang-body", "http-error", "img-alt",
  "img-blurry", "img-broken", "img-dims", "img-heavy", "img-lazy-top", "img-lead", "img-rule", "js-content", "lang",
  "link-broken", "link-empty", "link-redirect", "mixed-content", "no-https", "noindex-bing", "noindex-header",
  "noindex-js", "noindex-meta", "nosnippet", "not-verified", "og-image", "redirect", "robots-blocked",
  "robots-blocked-bing", "robots-too-complex", "robots-unchecked", "robots-unreachable", "schema-faq-dupes",
  "schema-invalid", "schema-required", "schema-suggest", "sitemap", "thin", "title-long", "title-missing",
  "title-short", "viewport"
];
/**
 * Pages written in 22a with a source still to quote, and what it is. They can merge with a TODO in their
 * Sources; the release gate (incompleteDocs) refuses them until the source is quoted. A page leaves this
 * list when it is complete.
 */
const SOURCE_TODO = Object.freeze({
  "noindex-bing": "Bing's own words that it reads noindex in a bingbot or msnbot meta tag and in a bingbot rule of the X-Robots-Tag header: its help page on robots meta tags loads its text with JavaScript"
});

let docs;
let stubs;
beforeAll(async () => {
  docs = await import("../tools/docs.mjs");
  // The stub tools/docs.mjs writes for each ID: there is no docs/ folder under tests/.
  stubs = docs.renderDocs(path.join(ROOT, "tests"));
});
const stubOf = (id) => stubs.get(`docs/findings/${id}.md`);

/**
 * What the merge refuses: a page that isn't complete, unless it is the untouched stub of an ID added
 * since 22a or a page in SOURCE_TODO. The release gate refuses all of them.
 * @param {string} root
 * @param {Date} today
 * @param {string[]} [written] - the IDs written in 22a
 */
function mergeRefused(root, today, written = WRITTEN) {
  return docs.incompleteDocs(root, today).map((p) => path.basename(p.path, ".md"))
    .filter((id) => !Object.hasOwn(SOURCE_TODO, id))
    .filter((id) => written.includes(id) || !docs.isStub(existsSync(pageFile(id, root)) ? read(pageFile(id, root)) : ""));
}

/**
 * A folder with a page for every registered ID: `pages[id]` where given, a complete page otherwise.
 * @param {Record<string, string>} pages
 * @param {(root: string) => void} test
 */
function withRoot(pages, test) {
  const tmp = mkdtempSync(path.join(tmpdir(), "needle-docs-pages-"));
  try {
    mkdirSync(path.join(tmp, "docs", "findings"), { recursive: true });
    for (const id of FINDING_IDS) writeFileSync(pageFile(id, tmp), pages[id] ?? CLEAN_PAGE);
    test(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Puts `body` in place of the section `name`. */
const replaceSection = (text, name, body) => text.replace(new RegExp(`(^## ${name}\\n)[\\s\\S]*?(?=^## |(?![\\s\\S]))`, "m"), `$1\n${body}\n\n`);
const oneSource = (text, bullet) => replaceSection(text, "Sources", bullet);
const OK_SOURCE = "- Google Search Central, [How to specify a canonical URL](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): \"none of them are required\". Checked 11 December 2026.";
/**
 * A complete page to break, kept here and not read from docs/: re-checking the real page's source moves
 * its dates past DAY, which would break every planted fault.
 */
const CLEAN_PAGE = [
  "# No canonical URL", "",
  "<!-- generated:facts (node tools/docs.mjs) -->",
  "**ID** `canonical-missing` · **Area** Indexing · **Severity** Medium · **Left out on noindex pages** Yes", "",
  "> **No canonical URL**", "",
  "<!-- /generated -->", "",
  "## When Needle shows it", "",
  "Needle shows this finding when the page has no canonical, neither in a `<link rel=\"canonical\">` tag nor in the `Link` header.", "",
  "## How to fix it", "",
  "Add one line to `<head>` with the page's full address, such as `<link rel=\"canonical\" href=\"https://www.example.com/page/\">`.", "",
  "## Sources", "",
  OK_SOURCE, ""
].join("\n");
const FURTHER_OK = "## Further reading\n\n- Vercel, [The rise of the AI crawler](https://vercel.com/blog/the-rise-of-the-ai-crawler), 17 December 2024: a test by others, not a source.\n";

describe("5. every page has its three sections, in order, written", () => {
  it("the 63 IDs written in 22a are all still registered, renamed or retired", () => {
    expect(WRITTEN.length).toBe(63);
    expect(WRITTEN.filter((id) => !FINDING_IDS.includes(FINDING_ID_RENAMES[id] ?? id) && !Object.hasOwn(FINDING_ID_RETIRED, id))).toEqual([]);
    expect(Object.keys(SOURCE_TODO).filter((id) => !WRITTEN.includes(id))).toEqual([]);
  });

  it("each page written in 22a is complete: the sections in order, each written, no TODO, every source sound", () => {
    const gaps = Object.fromEntries(WRITTEN.filter((id) => !Object.hasOwn(SOURCE_TODO, id))
      .map((id) => [id, docs.pageGaps(page(id), LATEST)]).filter(([, g]) => g.length));
    expect(gaps).toEqual({});
  });

  it("a page with a source still to quote has only that gap, and the release gate refuses it", () => {
    for (const id of Object.keys(SOURCE_TODO)) {
      const gaps = docs.pageGaps(page(id), LATEST);
      expect(gaps.length, `${id} is complete now: take it out of SOURCE_TODO`).toBeGreaterThan(0);
      expect(gaps.filter((g) => !/TODO/.test(g) && !/comment is left/.test(g))).toEqual([]);
    }
    const refused = docs.incompleteDocs(ROOT, LATEST).map((p) => path.basename(p.path, ".md"));
    expect(Object.keys(SOURCE_TODO).filter((id) => !refused.includes(id))).toEqual([]);
  });

  it("every page is complete, or the untouched stub of an ID added since 22a", () => {
    expect(mergeRefused(ROOT, LATEST)).toEqual([]);
  });

  it("that rule refuses a half-written page, a written ID's stub and a day after today, and lets a new ID's untouched stub through", () => {
    // Four IDs written in 22a, in registry order; the first two play IDs added since. (FINDING_IDS itself
    // starts with IDs added after 22a: the a11y-* IDs sort first.)
    const [newStub, newHalf, dated, oldStub] = FINDING_IDS.filter((id) => WRITTEN.includes(id));
    withRoot({
      [newStub]: stubOf(newStub),
      [newHalf]: replaceSection(stubOf(newHalf), "How to fix it", "Add the canonical tag in the theme's header template."),
      [dated]: CLEAN_PAGE.replace("11 December 2026", "12 December 2026"),
      [oldStub]: stubOf(oldStub)
    }, (root) => {
      const refusedOn = (day) => docs.incompleteDocs(root, day).map((p) => path.basename(p.path, ".md"));
      // The release gate refuses every incomplete page, stubs too.
      expect(refusedOn(DAY)).toEqual([newStub, newHalf, dated, oldStub]);
      // The day is passed on: a day later, the dated page is complete.
      expect(refusedOn(new Date(2026, 11, 12, 12))).toEqual([newStub, newHalf, oldStub]);
      // The merge lets only the stub of an ID added since through.
      expect(mergeRefused(root, DAY, WRITTEN.filter((id) => id !== newStub && id !== newHalf))).toEqual([newHalf, dated, oldStub]);
    });
  });

  it("docs/README.md says what the pages rest on, and no longer that they are being written", () => {
    const readme = read(path.join(ROOT, "docs", "README.md"));
    expect(readme).toContain("Where a rule rests on official documentation, its page quotes it with the date it was checked; where it is Needle's own rule or limit, the page says so.");
    expect(readme).not.toMatch(/still being written|will quote|will say so/);
    // The intro tools/docs.mjs writes for a new docs folder is the same.
    expect(readme.split("<!-- generated:index")[0]).toContain(docs.README_INTRO);
  });
});

describe("6. every source quotes an official page and gives the day it was checked, or says the rule is Needle's own", () => {
  const sources = (text) => text.split(/^## Sources$/m)[1]?.split(/^## /m)[0] || "";
  const bullets = (text) => sources(text).split("\n").filter((l) => l.startsWith("- "));

  it("the allowed hosts are official documentation only", () => {
    expect([...docs.SOURCE_HOSTS].sort()).toEqual([
      "about.ads.microsoft.com", "blog.google", "blogs.bing.com", "datatracker.ietf.org", "developer.amazon.com",
      "developer.chrome.com", "developers.cloudflare.com", "developers.facebook.com", "developers.google.com",
      "developers.openai.com", "docs.perplexity.ai", "duckduckgo.com", "help.openai.com", "html.spec.whatwg.org",
      "learn.microsoft.com", "ogp.me", "platform.openai.com", "schema.org", "search.google.com", "support.apple.com",
      "support.claude.com", "support.google.com", "web.dev", "www.bing.com", "www.ietf.org", "www.rfc-editor.org",
      "www.w3.org"
    ]);
  });

  it("every written page lists at least one source, and most quote an official page", () => {
    const counts = WRITTEN.map((id) => bullets(page(id)));
    expect(counts.filter((b) => !b.length)).toEqual([]);
    const official = WRITTEN.filter((id) => bullets(page(id)).some((b) => /\]\(https:\/\//.test(b)));
    expect(official.length).toBeGreaterThanOrEqual(55);
  });

  it("a page with no official source says why: the rule is Needle's own", () => {
    const ownOnly = WRITTEN.filter((id) => !bullets(page(id)).some((b) => /\]\(https:\/\//.test(b)));
    // A comment (the stub's TODO names "Needle's own rule") doesn't count.
    expect(ownOnly.filter((id) => !sources(page(id)).replace(/<!--[\s\S]*?-->/g, "").includes(docs.OWN_RULE))).toEqual([]);
  });

  it("every Checked day is a real day, no later than tomorrow, and in the same format", () => {
    const all = WRITTEN.flatMap((id) => [...sources(page(id)).matchAll(/Checked ([^.\n]*)\./g)].map((m) => m[1]));
    expect(all.length).toBeGreaterThanOrEqual(WRITTEN.length);
    expect(all.filter((d) => !/^\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/.test(d))).toEqual([]);
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const asDay = (d) => { const [n, m, y] = d.split(" "); return new Date(Number(y), MONTHS.indexOf(m), Number(n)); };
    expect(all.filter((d) => asDay(d).getDate() !== Number(d.split(" ")[0]))).toEqual([]);
    expect(all.filter((d) => asDay(d) > LATEST)).toEqual([]);
  });
});

describe("the pages link to each other with working, named relative links", () => {
  it("every relative link from a finding page leads to a file in docs/, and its text isn't a bare ID", () => {
    const links = WRITTEN.flatMap((id) => [...page(id).matchAll(/\[([^\]]*)\]\((?!https?:)([^)\s#]+)(#[^)\s]*)?\)/g)].map((m) => [id, m[2], m[1]]));
    expect(links.length).toBeGreaterThanOrEqual(40);
    expect(links.filter(([, href]) => !existsSync(path.join(ROOT, "docs", "findings", href)))).toEqual([]);
    // No page links to itself.
    expect(links.filter(([id, href]) => href === `${id}.md`)).toEqual([]);
    // A link names the finding, not its ID (WCAG 2.4.4, link purpose).
    expect(links.filter(([, href, text]) => `${text}.md` === href)).toEqual([]);
  });
});

describe("what the pages advise follows the sources' dates", () => {
  /** "How to fix it" items on the way to keep a page out of Copilot (Bing's new rule) that say to remove the old rule. */
  const removesOldRule = (text) => (text.split(/^## How to fix it$/m)[1]?.split(/^## /m)[0] || "")
    .split(/\n(?=- |\d+\. )/)
    .filter((item) => item.includes("ai-grounding:disallow") && /\bremove\b[^.;]*`no(?:archive|cache)`/i.test(item));

  it("to keep a page out of Copilot, no page says to remove noarchive or nocache before Bing reads the new rule", () => {
    expect(["copilot-noarchive", "copilot-nocache"].flatMap((id) => removesOldRule(page(id)))).toEqual([]);
    // Bing honours the new rule from 1 February 2027 and reads noarchive until 1 March 2027.
    expect(page("copilot-noarchive")).toMatch(/keep `noarchive`[^.]*1 February 2027/);
    // The advice as first written is caught.
    const planted = page("copilot-noarchive").replace(/^## How to fix it\n/m, "## How to fix it\n\n- If you want to keep it out of Copilot answers after 1 March 2027, add Bing's new rule now, `<meta name=\"Bingbot\" content=\"ai-grounding:disallow\">`, and remove `noarchive`.\n");
    expect(removesOldRule(planted).length).toBe(1);
  });
});

describe("what a page says matches the code and its sources", () => {
  /** The hand-written part: what follows the facts block. */
  const handWritten = (text) => text.split("<!-- /generated -->")[1] ?? text;
  const ownRules = (text) => (text.split(/^## Sources$/m)[1]?.split(/^## /m)[0] || "").split("\n").filter((l) => l.startsWith(`- ${docs.OWN_RULE}`)).join("\n");

  it("robots-blocked-bing: shown too when Needle couldn't tell for Googlebot, and claiming no more than the finding", () => {
    const base = TRIGGERS["robots-blocked-bing"][0].input;
    const unknown = { ...base, tech: { ...base.tech, robotsTxt: { ...base.tech.robotsTxt, pathAllowed: { allowed: null, rule: null, unchecked: true } } } };
    expect(collectFindings(unknown).map((f) => f.id)).toContain("robots-blocked-bing");
    const text = handWritten(page("robots-blocked-bing"));
    expect(text).toMatch(/couldn't tell for Googlebot/);
    expect(text).not.toMatch(/missing from both/);
  });

  it("schema-suggest: no Article suggestion on a profile, about, contact, collection, list or search-results page", () => {
    const article = { url: "https://www.example.com/team/jan/", schema: [], schemaSignals: { hasArticleTag: true, hasPublishDate: true } };
    expect(suggestMissingSchemas(article).map((s) => s.type)).toContain("Article");
    expect(suggestMissingSchemas({ ...article, schema: [{ type: "ProfilePage", raw: { "@context": "https://schema.org", "@type": "ProfilePage" } }] }).map((s) => s.type)).not.toContain("Article");
    expect(handWritten(page("schema-suggest"))).toMatch(/profile, about, contact, collection, list or search-results page/);
  });

  it("hreflang: a script between language and region is accepted, and the page says so", () => {
    const url = "https://www.example.com/";
    const tags = [{ lang: "zh-Hant-TW", href: url }, { lang: "en", href: "https://www.example.com/en/" }, { lang: "x-default", href: "https://www.example.com/en/" }];
    expect(validateHreflang(tags, url).filter((i) => /zh-Hant-TW/.test(i.msg))).toEqual([]);
    expect(handWritten(page("hreflang"))).toContain("`zh-Hant-TW`");
  });

  it("no-https: Google's ranking remark is dated 2014, and its current page experience page is quoted", () => {
    const text = handWritten(page("no-https"));
    expect(text).not.toMatch(/Google uses HTTPS as a ranking signal/);
    expect(text).toMatch(/In 2014 Google/);
    expect(text).toContain("](https://developers.google.com/search/docs/appearance/page-experience)");
  });

  it("a finding that rests on tests by others lists them under Further reading, never under Sources", () => {
    const resting = WRITTEN.filter((id) => /tests by others/i.test(page(id).split("<!-- /generated -->")[0]));
    expect(resting.length).toBeGreaterThan(0);
    expect(resting.filter((id) => !/^## Further reading\n[\s\S]*\]\(https:\/\//m.test(page(id)))).toEqual([]);
  });

  it.each([
    ["img-alt", /200 by 200 pixels/],
    ["img-broken", /200 by 200 pixels/],
    ["mixed-content", /\b20\b/],
    ["img-rule", /2%/],
    ["canonical-elsewhere", /tracking parameters/],
    ["h1-missing", /\bhigh\b/]
  ])("%s says that its limit is Needle's own", (id, limit) => {
    expect(ownRules(page(id))).toMatch(limit);
  });

  it("no page copies the list a noindex page leaves out: the facts block shows it from the code", () => {
    expect(WRITTEN.filter((id) => handWritten(page(id)).includes("thin content, canonical"))).toEqual([]);
  });
});

describe("the limits a page states are the ones in the code", () => {
  /** Where a search stops: ten times the largest limit (990 pixels). */
  const SEARCH_CAP = 10000;
  /**
   * The first value from 1 up for which found(n) holds. With none below SEARCH_CAP, the test fails with
   * what it looked for: Vitest can't stop a loop that never ends, so a renamed field or a changed rule
   * would otherwise hang the suite.
   */
  const firstFrom1 = (found, what) => {
    let n = 1;
    while (n < SEARCH_CAP && !found(n)) n++;
    expect(n, `no ${what}, up to ${SEARCH_CAP}`).toBeLessThan(SEARCH_CAP);
    return n;
  };
  const length = (field, byPx, n) => snippetLength(field, byPx ? 10 : n, byPx ? n : 0);
  const unit = (field, byPx) => `${field} ${byPx ? "width" : "length"}`;
  /** The last value from 1 up that snippetLength doesn't call long: a width (px) or a number of characters. */
  const lastNotLong = (field, byPx) => firstFrom1((n) => length(field, byPx, n) === "long", `${unit(field, byPx)} that is long`) - 1;
  /** The first value from 1 up that snippetLength doesn't call short. */
  const firstNotShort = (field, byPx) => firstFrom1((n) => length(field, byPx, n) !== "short", `${unit(field, byPx)} that isn't short`);
  /** The first word count of the main content that doesn't give "thin". */
  const thinUntil = (collect = collectFindings) => {
    const base = TRIGGERS.thin[0].input;
    return firstFrom1((n) => !collect({ ...base, onpage: { ...base.onpage, mainContentWordCount: n } }).some((f) => f.id === "thin"),
      "word count of the main content that doesn't give thin");
  };
  const font = (f) => f.replace(/^(\d+)px/, "$1 px");

  it.each([
    ["title-long", () => [`in ${font(SNIPPET.titleFont)}`, `wider than ${lastNotLong("title", true)} pixels`, `above ${lastNotLong("title", false)} characters`]],
    ["title-short", () => [`narrower than ${firstNotShort("title", true)} pixels`, `(${SNIPPET.titleIdealPx} pixels)`, `below ${firstNotShort("title", false)} characters`]],
    ["desc-long", () => [`in ${font(SNIPPET.descFont)}`, `wider than ${lastNotLong("description", true)} pixels`, `above ${lastNotLong("description", false)} characters`]],
    ["desc-short", () => [`narrower than ${firstNotShort("description", true)} pixels`, `(${SNIPPET.descIdealPx} pixels)`, `below ${firstNotShort("description", false)} characters`]],
    ["thin", () => [`below ${thinUntil()} words`]],
    ["img-heavy", () => [`${DEFAULT_IMAGE_RULES.maxKB} KB unless you set another one`]],
    ["img-lead", () => [`at least ${LEAD_IMAGE_MIN_WIDTH} pixels wide`]],
    ["robots-too-complex", () => [`about ${["no time", "one second", "two seconds"][ROBOTS_MATCH_MS / 1000]}`]]
  ])("%s states the numbers Needle uses", (id, phrases) => {
    const text = page(id);
    expect(phrases().filter((p) => !text.includes(p))).toEqual([]);
  });

  it("a limit the code no longer reads fails with its name instead of hanging the suite", () => {
    // As if thin stopped reading mainContentWordCount: the trigger stays thin at every word count.
    expect(() => thinUntil(() => [{ id: "thin" }])).toThrow(/no word count of the main content that doesn't give thin, up to 10000/);
  });
});

describe("the checks catch a stub and every kind of gap (mutation proof)", () => {
  const gapsOf = (text) => docs.pageGaps(text, DAY);

  it("the clean page has no gap; nor with a known-good source, an own rule, a source over several lines or Further reading", () => {
    expect(gapsOf(CLEAN_PAGE)).toEqual([]);
    expect(gapsOf(oneSource(CLEAN_PAGE, OK_SOURCE))).toEqual([]);
    expect(gapsOf(oneSource(CLEAN_PAGE, "- Needle's own rule: the page has no canonical in the tag or the header, as Needle reads them."))).toEqual([]);
    // The example page's format: a bullet continued on indented lines.
    const lines = [
      "- Google Search Central, [How to specify a canonical URL](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls):",
      "  \"none of them are required; your site will likely do just fine without specifying a canonical",
      "  preference.\" Checked 11 December 2026."
    ].join("\n");
    expect(gapsOf(oneSource(CLEAN_PAGE, lines))).toEqual([]);
    // Studies go under Further reading, after Sources; they aren't checked as sources.
    expect(gapsOf(`${CLEAN_PAGE}\n${FURTHER_OK}`)).toEqual([]);
  });

  it("a stub from tools/docs.mjs is caught, and isStub tells it from a written or half-written page", () => {
    const stub = stubOf("canonical-missing");
    expect(stub).toContain("Not written yet.");
    expect(gapsOf(stub).join("\n")).toMatch(/"Not written yet"/);
    expect(docs.isStub(stub)).toBe(true);
    expect(docs.isStub(CLEAN_PAGE)).toBe(false);
    expect(docs.isStub(replaceSection(stub, "How to fix it", "Add the canonical tag in the theme's header template."))).toBe(false);
    expect(docs.isStub(stub.replace("## When Needle shows it", "A first draft.\n\n## When Needle shows it"))).toBe(false);
    expect(docs.isStub(stub.replace("## How to fix it", "## Fixing it"))).toBe(false);
  });

  it.each([
    ["a section left out", (t) => t.replace(/^## How to fix it\n[\s\S]*?(?=^## )/m, ""), /in that order/],
    ["sections in another order", (t) => t.replace("## When Needle shows it", "## TMP").replace("## How to fix it", "## When Needle shows it").replace("## TMP", "## How to fix it"), /in that order/],
    ["an extra section", (t) => t.replace("## Sources", "## What it means\n\nThe page names no main address for itself.\n\n## Sources"), /in that order/],
    ["Further reading before Sources", (t) => t.replace("## Sources", `${FURTHER_OK}\n## Sources`), /in that order/],
    ["another section after Sources", (t) => `${t}\n## Notes\n\nA note on canonical URLs that is not a source.\n`, /in that order/],
    ["an empty section", (t) => replaceSection(t, "How to fix it", ""), /"How to fix it" is empty or nearly so/],
    ["a section of four words", (t) => replaceSection(t, "How to fix it", "Add the canonical tag."), /"How to fix it" is empty or nearly so/],
    ["a TODO left", (t) => replaceSection(t, "How to fix it", "Add the tag in the head of the page. TODO: an example."), /TODO/],
    ["\"Not written yet\" left without a TODO", (t) => replaceSection(t, "How to fix it", "Not written yet. Will add later."), /"Not written yet"/],
    ["a comment left", (t) => replaceSection(t, "How to fix it", "Add the tag in the head of the page. <!-- check this -->"), /comment is left/],
    ["text before the first section", (t) => t.replace("## When Needle shows it", "A word first.\n\n## When Needle shows it"), /text between the facts block/],
    ["no source at all", (t) => replaceSection(t, "Sources", "See Google's documentation on canonical URLs for the details."), /lists no source/],
    ["a line in Sources outside a bullet", (t) => oneSource(t, `Google says:\n\n${OK_SOURCE}`), /isn't part of a bullet/],
    ["a source with no quote", (t) => oneSource(t, OK_SOURCE.replace(": \"none of them are required\"", "")), /quotes nothing/],
    ["a quote of two words", (t) => oneSource(t, OK_SOURCE.replace("\"none of them are required\"", "\"are required\"")), /quotes nothing/],
    ["a quote only in code", (t) => oneSource(t, OK_SOURCE.replace("\"none of them are required\"", "`<meta name=\"robots\" content=\"noindex, nofollow, noarchive\">`")), /quotes nothing/],
    ["a source with no date", (t) => oneSource(t, OK_SOURCE.replace(" Checked 11 December 2026.", "")), /needs one "Checked/],
    ["a date in another format", (t) => oneSource(t, OK_SOURCE.replace("11 December 2026", "2026-12-11")), /needs one "Checked/],
    ["a date without its full stop", (t) => oneSource(t, OK_SOURCE.replace("2026.", "2026")), /needs one "Checked/],
    ["a day that doesn't exist", (t) => oneSource(t, OK_SOURCE.replace("11 December 2026", "31 November 2026")), /isn't a real day/],
    ["a day after today", (t) => oneSource(t, OK_SOURCE.replace("11 December 2026", "12 December 2026")), /is after today/],
    ["two dates in one source", (t) => oneSource(t, `${OK_SOURCE} Checked 10 December 2026.`), /needs one "Checked/],
    ["a host that isn't official", (t) => oneSource(t, OK_SOURCE.replace("developers.google.com", "www.example-seo-blog.com")), /isn't an official source/],
    ["a look-alike host", (t) => oneSource(t, OK_SOURCE.replace("developers.google.com", "developers.google.com.example.net")), /isn't an official source/],
    ["a host that only ends like an official one", (t) => oneSource(t, OK_SOURCE.replace("developers.google.com", "xdevelopers.google.com")), /isn't an official source/],
    ["an http:// link", (t) => oneSource(t, OK_SOURCE.replace("https://developers", "http://developers")), /isn't an https:\/\/ address/],
    ["two pages in one source", (t) => oneSource(t, OK_SOURCE.replace(": \"none", " and [Fix canonicalization issues](https://developers.google.com/search/docs/crawling-indexing/canonicalization-troubleshooting): \"none")), /one source per bullet/],
    ["a bare web address", (t) => oneSource(t, OK_SOURCE.replace(/\[[^\]]*\]\(([^)]*)\)/, "$1")), /outside a link/],
    ["a bare web address next to a good link", (t) => oneSource(t, OK_SOURCE.replace(" Checked", " As https://www.example-seo-blog.com/study shows. Checked")), /outside a link/],
    ["a source without a link that isn't Needle's own rule", (t) => oneSource(t, "- Google says a canonical is optional: \"none of them are required\". Checked 11 December 2026."), /has no link to an official page/],
    ["Needle's own rule without what the rule is", (t) => oneSource(t, `${OK_SOURCE}\n- Needle's own rule.`), /not what the rule or limit is/],
    ["Needle's own rule in nine words", (t) => oneSource(t, `${OK_SOURCE}\n- Needle's own rule: the word line is Needle's own.`), /not what the rule or limit is/],
    ["a vendor's rule called Needle's own", (t) => oneSource(t, `${OK_SOURCE}\n- Needle's own rule: that Bing reads a noindex in a bingbot or msnbot meta tag and in the X-Robots-Tag header is from Bing Webmaster Tools' help on robots meta tags.`), /vendor's page/],
    ["a rule taken from Google called Needle's own", (t) => oneSource(t, `${OK_SOURCE}\n- Needle's own rule: the line of three is taken from Google's guide to helpful content, which lists the questions.`), /vendor's page/],
    ["no title", (t) => t.replace(/^# .*\n/, ""), /start with its title/],
    ["no facts block", (t) => t.replace(/<!-- generated:facts[\s\S]*?<!-- \/generated -->\n/, ""), /facts block is missing/]
  ])("%s is caught", (_name, plant, gap) => {
    const broken = plant(CLEAN_PAGE);
    expect(broken).not.toBe(CLEAN_PAGE);
    expect(gapsOf(broken).join("\n")).toMatch(gap);
  });

  const PROMISES = [
    "Fixing it guarantees that Google shows this address.",
    "The canonical gives the page a boost.",
    "With a canonical the page will rank.",
    "A page with a canonical ranks higher."
  ];
  it.each(["When Needle shows it", "How to fix it"].flatMap((section) => PROMISES.map((promise) => [section, promise])))("a promise in \"%s\" is caught: %s", (section, promise) => {
    const broken = replaceSection(CLEAN_PAGE, section, `Needle shows this when the page has no canonical. ${promise}`);
    expect(gapsOf(broken)).toEqual([`"${section}" promises a ranking or a result: Needle can't`]);
  });

  it("a promise word inside a quotation is the source's words, not a promise", () => {
    const quoted = replaceSection(CLEAN_PAGE, "When Needle shows it", "Needle shows this when the page has no canonical. Google says a good report \"doesn't guarantee that your pages will rank at the top of Google Search results\".");
    expect(gapsOf(quoted)).toEqual([]);
  });

  it("incompleteDocs reports a missing page by its path, for the package gate", () => {
    const gaps = docs.incompleteDocs(path.join(ROOT, "tests"), DAY);
    expect(gaps.length).toBe(FINDING_IDS.length);
    expect(gaps[0].path).toMatch(/^docs\/findings\/[a-z0-9-]+\.md$/);
    expect(gaps[0].gaps.join(" ")).toContain("missing");
  });
});
