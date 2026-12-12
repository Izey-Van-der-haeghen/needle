// "How Needle decides": the generated parts of docs/. Each finding ID has a page,
// docs/findings/<id>.md. This tool keeps three things in step with the code and never touches the
// hand-written sections:
//  - each page's title (the name in FINDING_INFO, lib/findings.js);
//  - its facts block, between <!-- generated:facts … --> and <!-- /generated -->: ID, area, severity,
//    whether a noindex page leaves it out, and the text Needle shows for each trigger in
//    tests/fixtures/finding-triggers.js, as collectFindings writes it (marked as an example, with what
//    differs, when part of it comes from the page: VARIES there);
//  - the index in docs/README.md, between <!-- generated:index … --> and <!-- /generated -->;
//  - docs/scores.md: the checklist score's checks and weights (computeHealthScore) and the AI readiness
//    score's note and levels (lib/geo.js), in its generated:weights and generated:ai-score blocks;
//  - docs/url-list.md: the rules "Many pages of one site" runs and leaves out (lib/url-list.js), and its
//    results across pages, in its generated:list-rules, generated:list-excluded and generated:list-across
//    blocks.
// An ID without a page gets a stub with the hand-written sections marked "Not written yet"; so do
// scores.md and url-list.md when they are missing.
// Files are read with CRLF taken as LF (a Git for Windows checkout) and written with LF.
//
// The hand-written sections are checked too (pageGaps, incompleteDocs): each page has "When Needle
// shows it", "How to fix it" and "Sources", in that order and written; each source quotes an official
// page and gives the day it was checked, or says the rule is Needle's own.
//
// Run: node tools/docs.mjs             writes what is out of date
//      node tools/docs.mjs --check     lists what is out of date and exits 1 (writes nothing)
//      node tools/docs.mjs --complete  lists every page that isn't complete, with what it lacks, and exits 1
// tests/finding-registry.test.js fails while anything is out of date; tests/finding-docs.test.js and
// tests/docs-gate-1.1.0.test.js while any page is incomplete. npm run package (tools/package.mjs), which CI
// runs on every push, refuses to build while anything is out of date or incomplete: a new ID's page is
// written in the same change, and its stub is only where the writing starts.
import { readFileSync, writeFileSync, existsSync, mkdirSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { collectFindings, FINDING_INFO, FINDING_IDS, SEARCH_ONLY, SEVERITY_LABEL } from "../lib/findings.js";
import { computeHealthScore } from "../lib/popup-compute.js";
import { AI_SCORE_NOTE, aiReadinessScore } from "../lib/geo.js";
import { tag } from "../lib/popup-helpers.js";
import { URL_LIST_RULES, URL_LIST_EXCLUDED, TECH_ONLY_RULES, STUB_RULES, SITE_LEVEL_RULES, NEEDS_RENDERED_TEXT, LIST_MAX, LOW_TEXT_WORDS, listSummary } from "../lib/url-list.js";
import { TRIGGERS, VARIES, BASE_INPUT } from "../tests/fixtures/finding-triggers.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const INDEX = "docs/README.md";
const SCORES = "docs/scores.md";
const URL_LIST = "docs/url-list.md";
const pagePath = (id) => `docs/findings/${id}.md`;
const SEVERITIES = Object.keys(SEVERITY_LABEL);
/** The areas in the order Fix this first and the report use; an area not listed here comes after them. */
const AREAS = ["Indexing", "Content", "Images", "Links", "Structured data", "International", "Technical", "AI search", "Social", "Accessibility"];
const BLOCK = (name) => new RegExp(`<!-- generated:${name}\\b[^>]*-->[\\s\\S]*?<!-- /generated -->`);

/**
 * Needle's text as Markdown: tags become code (GitHub drops raw tags: "Add <link …> in <head>" would
 * read "Add  in ."), and the rest can't start emphasis, links or tags. In a table cell, | is escaped,
 * inside code too.
 * @param {string} s
 * @param {{cell?: boolean}} [opts]
 */
function mdText(s, { cell = false } = {}) {
  const parts = String(s ?? "").split(/(<[^<>\n]+>)/);
  const out = parts.map((p, i) => (i % 2 ? "`" + p.replace(/`/g, "'") + "`" : p.replace(/[\\`*_[\]<>|]/g, (c) => "\\" + c))).join("");
  return cell ? out.replace(/(?<!\\)\|/g, "\\|") : out;
}

/** "A, B or C". */
const either = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} or ${list.at(-1)}` : list[0] || "");

/**
 * What Needle shows for each trigger of an ID. A trigger that doesn't give its ID stops the tool: the
 * docs would otherwise quote a text Needle never shows.
 * @param {string} id
 * @returns {Array<{note: string, severity: string, area: string, title: string, why: string, fix: string}>}
 */
function shown(id) {
  if (!TRIGGERS[id]?.length) throw new Error(`${id} has no trigger in tests/fixtures/finding-triggers.js.`);
  return TRIGGERS[id].map(({ note, input }) => {
    const list = collectFindings(input);
    const f = [...list, ...(list.leftOut || [])].find((x) => x.id === id);
    if (!f) throw new Error(`The trigger "${note}" for ${id} doesn't give ${id} (tests/fixtures/finding-triggers.js).`);
    return { note, severity: f.severity, area: f.area, title: f.title, why: f.why, fix: f.fix };
  });
}

/** The facts block of one page. */
function facts(id) {
  const cases = shown(id);
  const areas = [...new Set(cases.map((c) => c.area))];
  const severities = SEVERITIES.filter((s) => cases.some((c) => c.severity === s));
  const quote = (c) => [`> **${mdText(c.title)}**`, ">", `> ${mdText(c.why)}`, ">", `> **Fix:** ${mdText(c.fix)}`].join("\n");
  // The same text from two triggers is shown once.
  const distinct = cases.filter((c, i) => cases.findIndex((d) => quote(d) === quote(c)) === i);
  const head = `**ID** \`${id}\` · **${areas.length > 1 ? "Areas" : "Area"}** ${either(areas)} · **Severity** ${either(severities.map((s) => SEVERITY_LABEL[s]))} · **Left out on noindex pages** ${SEARCH_ONLY.has(id) ? "Yes" : "No"}`;
  const lead = `As Needle shows it${distinct.length === 1 ? "" : ", case by case"}${VARIES[id] ? ", for example" : ""}:`;
  const body = distinct.length === 1
    ? [lead, "", quote(distinct[0])]
    : [lead, ...distinct.flatMap((c) => ["", `*${mdText(c.note)}*${severities.length > 1 ? ` (${SEVERITY_LABEL[c.severity]})` : ""}`, "", quote(c)])];
  const varies = VARIES[id] ? ["", mdText(VARIES[id])] : [];
  return ["<!-- generated:facts (node tools/docs.mjs) -->", head, "", ...body, ...varies, "", "<!-- /generated -->"].join("\n");
}

/** The hand-written sections of a new page, still to write. */
const todo = (what) => `Not written yet. <!-- TODO: ${what} -->`;
const STUB_SECTIONS = [
  "## When Needle shows it", "", todo("the exact condition, what Needle can't see, and the findings next to it."), "",
  "## How to fix it", "", todo("the steps, with an example."), "",
  "## Sources", "", todo("one bullet per source: the page title as a link, a quote word for word and \"Checked D Month YYYY\"; or \"Needle's own rule: …\" with what the limit is."), ""
].join("\n");

/** A new page: the title, the facts, and the hand-written sections still to write. */
function stub(id) {
  return [`# ${mdText(FINDING_INFO[id].name)}`, "", facts(id), "", STUB_SECTIONS].join("\n");
}

// ----- The hand-written sections -----

/** The sections every page has, in this order; "Further reading" may follow (studies, never sources). */
export const SECTIONS = Object.freeze(["When Needle shows it", "How to fix it", "Sources"]);
const FURTHER = "Further reading";
/**
 * Hosts a source may link to: the official documentation of Google, Chrome and the web platform (and
 * Chromium's own source, where only Chrome's code says what Chrome does), Bing and Microsoft, the AI
 * vendors and Cloudflare, and the standards. A study or an SEO blog is never a source; it can go under
 * "Further reading".
 */
export const SOURCE_HOSTS = Object.freeze([
  "developers.google.com", "support.google.com", "search.google.com", "blog.google",
  "developer.chrome.com", "web.dev", "chromium.googlesource.com",
  "blogs.bing.com", "www.bing.com", "learn.microsoft.com", "about.ads.microsoft.com",
  "developers.openai.com", "platform.openai.com", "help.openai.com", "support.claude.com", "docs.perplexity.ai",
  "developers.facebook.com", "developer.amazon.com", "support.apple.com", "duckduckgo.com",
  "developers.cloudflare.com",
  "www.rfc-editor.org", "datatracker.ietf.org", "www.ietf.org", "www.w3.org", "html.spec.whatwg.org", "schema.org", "ogp.me"
]);
/** The words a source without an official page starts with, followed by what the limit is. */
export const OWN_RULE = "Needle's own rule";
/**
 * An own rule that gives a vendor's page or help as its basis isn't Needle's own: quote that page, or
 * leave a TODO until it can be quoted.
 */
const VENDOR_BASIS = /\b(?:is|are|comes?|came|taken) from (?:the )?(?:Bing|Google|Microsoft|OpenAI|Anthropic|Perplexity|Apple|Amazon|Meta|Cloudflare|DuckDuckGo|W3C|WHATWG)\b|\bhelp (?:page|article|center|centre)\b/i;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHECKED = new RegExp(`\\bChecked (\\d{1,2}) (${MONTHS.join("|")}) (\\d{4})\\.`, "g");
/** Words a page must not use outside its quotes: Needle can't promise rankings or AI answers. */
const PROMISE = /\bguarantee|\bboosts?\b|\bwill rank\b|\brank(?:s|ing)? higher\b/i;
const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
/** Text without code spans (a quote mark in `content="noindex"` is code, not a quote). */
const withoutCode = (s) => s.replace(/`[^`\n]*`/g, " ");
/** Text without its quotations, for what the page says in its own words. */
const withoutQuotes = (s) => withoutCode(s).replace(/“[^”]*”|"[^"\n]*"/g, " ");

/**
 * The hand-written part of a page: what follows its facts block (or its first line, without one).
 * @param {string} text
 */
function handWritten(text) {
  const m = BLOCK("facts").exec(text);
  return m ? text.slice(m.index + m[0].length) : text.split("\n").slice(1).join("\n");
}

/**
 * Is this page still a stub as tools/docs.mjs writes it for a new ID: the three sections, each with
 * only "Not written yet." (and its TODO comment)? A page that is partly written is not.
 * @param {string} text - the page
 */
export function isStub(text) {
  const parts = handWritten(String(text ?? "").replace(/\r\n/g, "\n")).split(/^## +(.*)$/m);
  const names = parts.filter((_, i) => i % 2).map((s) => s.trim());
  const bodies = parts.filter((_, i) => i && i % 2 === 0).map((b) => b.replace(/<!--[\s\S]*?-->/g, "").trim());
  return !parts[0].trim() && names.join("|") === SECTIONS.join("|") && bodies.every((b) => b === "Not written yet.");
}

/**
 * What a source bullet lacks: an official page (one link, https, on SOURCE_HOSTS) with a quote and
 * "Checked D Month YYYY" (a real day, not after today); or, without a link, the words "Needle's own
 * rule" and what the limit is, with no vendor's page as its basis.
 * @param {string} bullet - the bullet's text, its lines joined
 * @param {Date} today
 * @returns {string[]}
 */
function sourceGaps(bullet, today) {
  const short = bullet.length > 70 ? `${bullet.slice(0, 70)}…` : bullet;
  const links = [...bullet.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);
  const bare = (bullet.replace(/\[[^\]]*\]\([^)\s]+\)/g, " ").match(/\bhttps?:\/\//g) || []).length;
  if (bare) return [`a web address outside a link in "${short}": link the page's title`];
  if (!links.length) {
    if (!bullet.includes(OWN_RULE)) return [`"${short}" has no link to an official page and doesn't say "${OWN_RULE}"`];
    if (VENDOR_BASIS.test(bullet)) return [`"${short}" says "${OWN_RULE}" but gives a vendor's page as its basis: quote that page, or leave a TODO`];
    return words(bullet) < 10 ? [`"${short}" says "${OWN_RULE}" but not what the rule or limit is`] : [];
  }
  const gaps = [];
  if (links.length > 1) gaps.push(`"${short}" links ${links.length} pages: one source per bullet, each with its own quote and date`);
  for (const href of links) {
    let url = null;
    try { url = new URL(href); } catch {}
    if (url?.protocol !== "https:") gaps.push(`"${href}" isn't an https:// address`);
    else if (!SOURCE_HOSTS.includes(url.hostname)) gaps.push(`${url.hostname} isn't an official source (SOURCE_HOSTS in tools/docs.mjs); a study goes under "${FURTHER}"`);
  }
  const prose = withoutCode(bullet.replace(/\[[^\]]*\]\([^)\s]+\)/g, " "));
  const quotes = [...prose.matchAll(/“([^”]*)”|"([^"\n]*)"/g)].map((m) => m[1] ?? m[2]);
  if (!quotes.some((q) => words(q) >= 3)) gaps.push(`"${short}" quotes nothing from the page (a quote in “…” or "…", word for word)`);
  const dates = [...bullet.matchAll(CHECKED)];
  if (dates.length !== 1) gaps.push(`"${short}" needs one "Checked D Month YYYY." (it has ${dates.length})`);
  for (const [whole, d, month, y] of dates) {
    const day = new Date(Number(y), MONTHS.indexOf(month), Number(d));
    if (day.getDate() !== Number(d)) gaps.push(`"${whole}" isn't a real day`);
    else if (day > today) gaps.push(`"${whole}" is after today`);
  }
  return gaps;
}

/**
 * What keeps a docs page from being complete, in words a writer can act on; [] when it is complete.
 *  - a title, the facts block, then exactly the sections in SECTIONS, in order ("Further reading" may
 *    follow), each written: no TODO, no "Not written yet", no comment;
 *  - each bullet under Sources is a source (sourceGaps), and there is at least one;
 *  - the page promises no rankings or AI answers in its own words.
 * @param {string} text - the page
 * @param {Date} [today] - a "Checked" day may not be after it
 * @returns {string[]}
 */
export function pageGaps(text, today = new Date()) {
  const page = String(text ?? "").replace(/\r\n/g, "\n");
  const gaps = [];
  if (!/^# \S/.test(page)) gaps.push("the page doesn't start with its title (# …)");
  if (!BLOCK("facts").test(page)) gaps.push("the facts block is missing: run node tools/docs.mjs");
  if (/\bTODO\b|Not written yet/.test(page)) gaps.push("a TODO or \"Not written yet\" is left");
  const own = handWritten(page);
  if (own.includes("<!--")) gaps.push("a comment is left in the hand-written sections");
  const parts = own.split(/^## +(.*)$/m);
  if (parts[0].trim()) gaps.push("text between the facts block and the first section");
  const names = parts.filter((_, i) => i % 2).map((s) => s.trim());
  const bodies = new Map(names.map((n, i) => [n, parts[2 * i + 2] || ""]));
  const expected = names.at(-1) === FURTHER ? [...SECTIONS, FURTHER] : SECTIONS;
  if (names.join("|") !== expected.join("|")) gaps.push(`the sections are ${names.length ? names.map((n) => `"${n}"`).join(", ") : "missing"}; a page has ${SECTIONS.map((n) => `"${n}"`).join(", ")} in that order`);
  for (const name of SECTIONS) {
    if (bodies.has(name) && words(withoutCode(bodies.get(name))) < 5) gaps.push(`"${name}" is empty or nearly so`);
  }
  for (const name of ["When Needle shows it", "How to fix it"]) {
    if (PROMISE.test(withoutQuotes(bodies.get(name) || ""))) gaps.push(`"${name}" promises a ranking or a result: Needle can't`);
  }
  if (bodies.has("Sources")) gaps.push(...sourcesGaps(bodies.get("Sources"), today));
  return gaps;
}

/**
 * What a Sources section lacks: one bullet per source (a bullet may go on over indented lines), each
 * sound (sourceGaps), and at least one.
 * @param {string} body - the section's text, without its heading
 * @param {Date} today
 * @returns {string[]}
 */
function sourcesGaps(body, today) {
  const gaps = [];
  const bullets = [];
  for (const line of body.split("\n")) {
    if (/^- /.test(line)) bullets.push(line.slice(2));
    else if (/^\s+\S/.test(line) && bullets.length) bullets[bullets.length - 1] += ` ${line.trim()}`;
    else if (line.trim()) gaps.push(`a line in Sources that isn't part of a bullet: "${line.trim().slice(0, 70)}"`);
  }
  if (!bullets.length) gaps.push("Sources lists no source");
  for (const b of bullets) gaps.push(...sourceGaps(b, today));
  return gaps;
}

/**
 * What keeps docs/scores.md or docs/url-list.md from being complete: its title, each of its generated
 * parts, no TODO, "Not written yet" or comment in the hand-written text, and, when it has a Sources
 * section, sound sources (as on a finding's page).
 * @param {string} text
 * @param {string[]} blocks - the names of its generated parts
 * @param {Date} today
 * @returns {string[]}
 */
function guideGaps(text, blocks, today) {
  const page = String(text ?? "").replace(/\r\n/g, "\n");
  const gaps = [];
  if (!/^# \S/.test(page)) gaps.push("the page doesn't start with its title (# …)");
  for (const name of blocks) if (!BLOCK(name).test(page)) gaps.push(`its generated part "${name}" is missing: run node tools/docs.mjs`);
  const own = blocks.reduce((t, name) => t.replace(BLOCK(name), " "), page);
  if (/\bTODO\b|Not written yet/.test(own)) gaps.push("a TODO or \"Not written yet\" is left");
  if (own.includes("<!--")) gaps.push("a comment is left in the hand-written text");
  const sources = own.split(/^## Sources$/m)[1];
  if (sources !== undefined) gaps.push(...sourcesGaps(sources.split(/^## /m)[0], today));
  return gaps;
}

/**
 * The latest day a "Checked" date may have when no day is given: tomorrow. CI runs in UTC, where a source
 * checked just after midnight in Brussels has a date that hasn't begun yet.
 * @param {Date} [now]
 */
function latestChecked(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/**
 * Every docs page that isn't complete, with its gaps: the page of each ID registered now (FINDING_IDS),
 * then docs/scores.md and docs/url-list.md. The release gate in `npm run package` refuses to build while
 * there is any.
 * @param {string} [root]
 * @param {Date} [today] - a "Checked" day may not be after it; by default tomorrow (latestChecked)
 * @returns {Array<{path: string, gaps: string[]}>}
 */
export function incompleteDocs(root = ROOT, today = latestChecked()) {
  const missing = ["the page is missing: run node tools/docs.mjs"];
  const pages = FINDING_IDS.map((id) => ({ path: pagePath(id), text: readText(join(root, pagePath(id))) }))
    .map(({ path, text }) => ({ path, gaps: text === null ? missing : pageGaps(text, today) }));
  const guides = Object.entries(GUIDES).map(([path, blocks]) => ({ path, text: readText(join(root, path)), blocks }))
    .map(({ path, text, blocks }) => ({ path, gaps: text === null ? missing : guideGaps(text, blocks, today) }));
  return [...pages, ...guides].filter((p) => p.gaps.length);
}

/** The index: every ID once, by area, linked to its page. */
function index() {
  const byArea = new Map();
  for (const id of FINDING_IDS) {
    const cases = shown(id);
    const area = cases[0].area;
    const severities = SEVERITIES.filter((s) => cases.some((c) => c.severity === s)).map((s) => SEVERITY_LABEL[s]);
    if (!byArea.has(area)) byArea.set(area, []);
    byArea.get(area).push(`| [${mdText(FINDING_INFO[id].name, { cell: true })}](findings/${id}.md) | \`${id}\` | ${either(severities)} |`);
  }
  const order = [...byArea.keys()].sort((a, b) => (AREAS.indexOf(a) + 1 || 99) - (AREAS.indexOf(b) + 1 || 99) || a.localeCompare(b));
  return ["<!-- generated:index (node tools/docs.mjs) -->",
    ...order.flatMap((area) => ["", `### ${area}`, "", "| Finding | ID | Severity |", "|---|---|---|", ...byArea.get(area)]),
    "", "<!-- /generated -->"].join("\n");
}

/** The opening of docs/README.md, under its title (hand-written there; this is what a new docs folder starts with). */
export const README_INTRO = [
  "Needle checks the page in your tab and lists what to fix first. Each finding it can show has a page here: the text Needle shows, taken from its code, when Needle shows it, how to fix it, and the sources it rests on.", "",
  "Where a rule rests on official documentation, its page quotes it with the date it was checked; where it is Needle's own rule or limit, the page says so.", "",
  "In Needle, severity orders the list, from critical to low. It is Needle's judgement of how much a problem can cost, not a measured effect. On a page set to noindex, Needle leaves out the findings that only matter in search results, and says so."
].join("\n");

/** The links to the two pages that aren't about one finding, under the intro of docs/README.md. */
export const README_LINKS = [
  "- [How the scores are computed](scores.md): the indexing verdict, the checklist score and the AI readiness score.",
  "- [Many pages of one site](url-list.md): which rules Compare runs on a list of pages, and which it leaves out."
].join("\n");

const README = () => [
  "# How Needle decides", "",
  README_INTRO, "",
  README_LINKS, "",
  "## Findings", "",
  index(), "",
  "Found a mistake on these pages? Please open an issue: https://github.com/Izey-Van-der-haeghen/needle/issues", ""
].join("\n");

// ----- docs/scores.md -----

const generated = (name, lines) => [`<!-- generated:${name} (node tools/docs.mjs) -->`, "", ...lines, "", "<!-- /generated -->"].join("\n");

/**
 * The checklist score's checks with their weights, as computeHealthScore gives them (on the clean trigger
 * page: the checks and weights don't depend on the page), and how they add up.
 */
function weights() {
  const { checks } = computeHealthScore(BASE_INPUT.onpage, BASE_INPUT.tech);
  const total = checks.reduce((s, c) => s + c.weight, 0);
  const share = (w) => `${(Math.round((w / total) * 1000) / 10).toFixed(1)}%`;
  return generated("weights", [
    "| Check | Weight | Share of the score |", "|---|---|---|",
    ...checks.map((c) => `| ${mdText(c.label, { cell: true })} | ${c.weight} | ${share(c.weight)} |`), "",
    `The weights add up to ${total}. Each check scores from 0 to 1. The score is the sum of each check's score times its weight, divided by ${total}: a number out of 100, rounded to a whole number.`
  ]);
}

/**
 * The AI readiness score: its note as the AI tab shows it (AI_SCORE_NOTE), and the score range of each
 * level, found by trying aiReadinessScore with every mix of its three costs (a score no mix gives belongs
 * to no range). The symbol is the one tag() draws for the level.
 */
function aiScore() {
  const misses = (n) => Array.from({ length: n }, () => ({ ok: false }));
  const levelOf = new Map();
  for (let bots = 0; bots <= 10; bots++) {
    for (let trust = 0; trust <= 20; trust++) {
      for (let quotable = 0; quotable <= 25; quotable++) {
        const { score, level } = aiReadinessScore({ blockedSearchCount: bots }, misses(trust), misses(quotable));
        levelOf.set(score, level);
      }
    }
  }
  const bands = ["good", "warn", "bad"].map((level) => {
    const scores = [...levelOf].filter(([, l]) => l === level).map(([s]) => s);
    return { level, min: Math.min(...scores), max: Math.max(...scores) };
  }).filter((b) => Number.isFinite(b.min)).sort((a, b) => b.max - a.max);
  const symbol = (level) => tag("", level).match(/aria-hidden="true">([^<]*)</)?.[1] || "";
  return generated("ai-score", [
    `> ${mdText(AI_SCORE_NOTE)}`, "",
    "The score starts at 100 and goes no lower than 0. Its tag in the AI tab shows the level with a symbol:", "",
    "| Score | Symbol |", "|---|---|",
    ...bands.map((b) => `| ${b.min} to ${b.max} | ${symbol(b.level)} |`)
  ]);
}

/** What a new docs/scores.md starts with: its generated parts, and the hand-written ones still to write. */
const SCORES_STUB = () => [
  "# How the scores are computed", "",
  todo("what the verdict and the two scores are, and that the weights are Needle's own."), "",
  "## The indexing verdict", "",
  todo("the three levels and what gives each verdict (computeIndexability in lib/popup-compute.js)."), "",
  "## The checklist score", "",
  weights(), "",
  "## The checks", "",
  todo("one line per check, \"- **Label:** …\", saying how it scores."), "",
  "## The AI readiness score", "",
  aiScore(), "",
  todo("what each cost counts."), ""
].join("\n");

// ----- docs/url-list.md -----

/** The rules the list runs, by area, each linked to its page, with where it runs when not on every page. */
function listRules() {
  const ids = FINDING_IDS.filter((id) => URL_LIST_RULES.has(id));
  const byArea = new Map();
  for (const id of ids) {
    const area = shown(id)[0].area;
    const where = [];
    if (SITE_LEVEL_RULES.has(id)) where.push("once per site, under Site");
    else if (TECH_ONLY_RULES.has(id)) where.push("also on a redirect or an error page");
    else if (STUB_RULES.has(id)) where.push("also on a page that moves on at once");
    if (NEEDS_RENDERED_TEXT.has(id)) where.push("not on a page with little server text");
    if (!byArea.has(area)) byArea.set(area, []);
    byArea.get(area).push(`- [${mdText(FINDING_INFO[id].name)}](findings/${id}.md)${where.length ? `: ${where.join("; ")}` : ""}`);
  }
  const order = [...byArea.keys()].sort((a, b) => (AREAS.indexOf(a) + 1 || 99) - (AREAS.indexOf(b) + 1 || 99) || a.localeCompare(b));
  return generated("list-rules", [
    `Needle checks up to ${LIST_MAX} pages of one site. It reads each page as the server sends it, before JavaScript, with the site's robots.txt, and runs these ${ids.length} of Needle's rules on it:`,
    ...order.flatMap((area) => ["", `### ${area}`, "", ...byArea.get(area)]), "",
    `A page with fewer than ${LOW_TEXT_WORDS} words in its server HTML is probably built with JavaScript, so the rules marked "not on a page with little server text" don't judge it. On a page that redirects or answers with an error, only the rules marked "also on a redirect or an error page" run: they are about the server's answer, not the page.`,
    "",
    `A page that moves on at once, with a meta refresh or Refresh header at 0 seconds (also one that reloads itself), sent a stub, not the page: its row says where it goes, only the server's answer, the refresh and local addresses are checked (the rules marked "also on a redirect or an error page" or "also on a page that moves on at once"), and it never counts among duplicate titles or descriptions. A refresh after a delay leaves the page to judge.`
  ]);
}

/** The rules the list leaves out, each with its reason from URL_LIST_EXCLUDED. */
function listExcluded() {
  const ids = FINDING_IDS.filter((id) => Object.hasOwn(URL_LIST_EXCLUDED, id));
  return generated("list-excluded", [
    "| Finding | Why the list leaves it out |", "|---|---|",
    ...ids.map((id) => `| [${mdText(FINDING_INFO[id].name, { cell: true })}](findings/${id}.md) | ${mdText(URL_LIST_EXCLUDED[id], { cell: true })} |`)
  ]);
}

/** The results across pages, with their names and severities, as listSummary gives them for two pages that share both. */
function listAcross() {
  const row = (url) => ({ url, finalUrl: url, canonical: url, state: "ok", status: 200, lowText: false, indexability: { level: "good" },
    title: "The same title", description: "The same description", findings: [] });
  const { lines } = listSummary({ rows: [row("https://www.example.com/a/"), row("https://www.example.com/b/")] });
  return generated("list-across", [
    "| Result | Severity |", "|---|---|",
    ...lines.map((l) => `| ${mdText(l.label, { cell: true })} | ${SEVERITY_LABEL[l.severity]} |`)
  ]);
}

/** What a new docs/url-list.md starts with. */
const URL_LIST_STUB = () => [
  "# Many pages of one site", "",
  todo("what the mode does, and what it doesn't."), "",
  "## What the list checks", "",
  listRules(), "",
  "## What it leaves out", "",
  listExcluded(), "",
  "## Across pages", "",
  todo("which pages are compared, and how."), "",
  listAcross(), "",
  "## Sources", "",
  todo("one bullet per source, as on a finding's page."), ""
].join("\n");

/** The pages that aren't about one finding: path → the names of their generated parts. */
const GUIDES = Object.freeze({ [SCORES]: ["weights", "ai-score"], [URL_LIST]: ["list-rules", "list-excluded", "list-across"] });
/** Each generated part by name. */
const PARTS = { weights, "ai-score": aiScore, "list-rules": listRules, "list-excluded": listExcluded, "list-across": listAcross };
const STUBS = { [SCORES]: SCORES_STUB, [URL_LIST]: URL_LIST_STUB };

/** A file's text with CRLF read as LF, or null when there is no file. */
const readText = (file) => (existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null);

/** Puts `block` in place of the generated block `name` in `text`, or after the first line when there is none. */
function withBlock(text, name, block) {
  if (BLOCK(name).test(text)) return text.replace(BLOCK(name), () => block);
  const [first, ...rest] = text.split("\n");
  return [first, "", block, ...rest].join("\n");
}

/**
 * What every generated page and block should hold: path (relative to root, with /) → full text. Pages
 * that exist keep their hand-written sections; an ID without a page gets a stub.
 * @param {string} [root]
 * @returns {Map<string, string>}
 */
export function renderDocs(root = ROOT) {
  const read = (p) => readText(join(root, p));
  const out = new Map();
  for (const id of FINDING_IDS) {
    const old = read(pagePath(id));
    if (old === null) { out.set(pagePath(id), stub(id)); continue; }
    const titled = old.replace(/^.*/, `# ${mdText(FINDING_INFO[id].name)}`);
    out.set(pagePath(id), withBlock(titled, "facts", facts(id)));
  }
  const readme = read(INDEX);
  out.set(INDEX, readme === null ? README() : withBlock(readme, "index", index()));
  for (const [path, blocks] of Object.entries(GUIDES)) {
    const old = read(path);
    out.set(path, old === null ? STUBS[path]() : blocks.reduce((text, name) => withBlock(text, name, PARTS[name]()), old));
  }
  return out;
}

/**
 * The paths whose text on disk differs from renderDocs(root).
 * @param {string} [root]
 * @returns {string[]}
 */
export function staleDocs(root = ROOT) {
  return [...renderDocs(root)].filter(([p, text]) => readText(join(root, p)) !== text).map(([p]) => p);
}

// Run as a script (not imported by the tests).
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stale = staleDocs(ROOT);
  if (process.argv.includes("--complete")) {
    const incomplete = incompleteDocs(ROOT);
    if (incomplete.length) {
      console.error(`Not complete:\n${incomplete.map((p) => `${p.path}: ${p.gaps.join("; ")}`).join("\n")}`);
      process.exit(1);
    }
    console.log("docs/ is complete.");
  } else if (process.argv.includes("--check")) {
    if (stale.length) {
      console.error(`Out of date (run node tools/docs.mjs):\n${stale.join("\n")}`);
      process.exit(1);
    }
    console.log("docs/ is up to date.");
  } else {
    const docs = renderDocs(ROOT);
    for (const p of stale) {
      mkdirSync(dirname(join(ROOT, p)), { recursive: true });
      writeFileSync(join(ROOT, p), docs.get(p));
    }
    console.log(stale.length ? `Wrote ${stale.length} file${stale.length === 1 ? "" : "s"}:\n${stale.join("\n")}` : "docs/ is up to date.");
  }
}
