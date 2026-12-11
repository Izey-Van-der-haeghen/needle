// "How Needle decides": the generated parts of docs/. Each finding ID has a page,
// docs/findings/<id>.md. This tool keeps three things in step with the code and never touches the
// hand-written sections:
//  - each page's title (the name in FINDING_INFO, lib/findings.js);
//  - its facts block, between <!-- generated:facts … --> and <!-- /generated -->: ID, area, severity,
//    whether a noindex page leaves it out, and the text Needle shows for each trigger in
//    tests/fixtures/finding-triggers.js, as collectFindings writes it (marked as an example, with what
//    differs, when part of it comes from the page: VARIES there);
//  - the index in docs/README.md, between <!-- generated:index … --> and <!-- /generated -->.
// An ID without a page gets a stub with the hand-written sections marked "Not written yet".
// Files are read with CRLF taken as LF (a Git for Windows checkout) and written with LF.
//
// Run: node tools/docs.mjs          writes what is out of date
//      node tools/docs.mjs --check  lists what is out of date and exits 1 (writes nothing)
// tests/finding-registry.test.js fails while anything is out of date.
import { readFileSync, writeFileSync, existsSync, mkdirSync, realpathSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { collectFindings, FINDING_INFO, FINDING_IDS, SEARCH_ONLY, SEVERITY_LABEL } from "../lib/findings.js";
import { TRIGGERS, VARIES } from "../tests/fixtures/finding-triggers.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const INDEX = "docs/README.md";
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

/** A new page: the title, the facts, and the hand-written sections still to write. */
function stub(id) {
  const todo = (what) => `Not written yet. <!-- TODO: ${what} -->`;
  return [
    `# ${mdText(FINDING_INFO[id].name)}`, "",
    facts(id), "",
    "## When Needle shows it", "", todo("the exact condition, what Needle can't see, and the findings next to it."), "",
    "## How to fix it", "", todo("the steps, with an example."), "",
    "## Sources", "", todo("one bullet per source: the page title as a link, a quote word for word and \"Checked D Month YYYY\"; or \"No official source: this is Needle's own rule, because …\"."), ""
  ].join("\n");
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

const README = () => [
  "# How Needle decides", "",
  "Needle checks the page in your tab and lists what to fix first. Each finding it can show has a page here, with the text Needle shows, taken from its code.", "",
  "The sections on when Needle shows a finding, how to fix it and the sources it rests on are still being written. Where a rule rests on official documentation, its page will quote it with the date it was checked; where it is Needle's own rule or limit, the page will say so.", "",
  "## Findings", "",
  index(), "",
  "Found a mistake on these pages? Please open an issue: https://github.com/Izey-Van-der-haeghen/needle/issues", ""
].join("\n");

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
  if (process.argv.includes("--check")) {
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
