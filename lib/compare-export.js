import { localDate, fileSlug, displayUrl, mdText } from "./popup-helpers.js";
import { charCount } from "./snippet.js";
import { crossPageIssues, listVerdict, listSummary, stopNotice, rowCells, worstSeverity, problemCount } from "./url-list.js";
import { FINDING_INFO } from "./findings.js";
/**
 * Compare-tab export helpers — turn the matrix you see in the UI into CSV/MD
 * formats suitable for sharing with colleagues, dropping in tickets, or
 * pasting into an LLM prompt for "give me a competitive analysis".
 *
 * Both formats follow the same row layout as the on-screen matrix:
 *   - Each source is a column (You + competitors)
 *   - Each metric is a row
 *   - Schema coverage is a sub-table with one row per schema @type
 */

const SOURCES_HEADER = (sources) =>
  sources.map((s) => {
    const name = s.isMe ? "You" : (s.label || "Competitor");
    const u = s.data?.url || "";
    return u ? `${name} (${u})` : name;
  });

function safeStr(v) {
  if (v == null) return "";
  if (Array.isArray(v)) return v.join(" | ");
  return String(v);
}

function csvCell(v) {
  let s = safeStr(v);
  // A cell starting with = + - @ runs as a formula in spreadsheets: competitor titles
  // and H1s are third-party text, so neutralise it with a leading apostrophe.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  // RFC 4180: quote if it contains either separator (, or ;), a quote or a newline,
  // or starts/ends with whitespace.
  if (/[",;\n\r]/.test(s) || /^\s|\s$/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** One Markdown cell: page text adds no table break, HTML, link or formatting (mdText, shared with the release check). */
const mdCell = (v) => mdText(safeStr(v));

/**
 * Pull rows in the same order the popup shows them.
 * Returns an array of { metric, values: string[] } records — one per row.
 * search: the SERP tab's search the positions come from ("Belgium · Dutch · mobile"), or "" for Compare's own.
 */
function buildRows(sources, serpData, keyword, search = "") {
  const rows = [];

  if (keyword && serpData && !serpData.error) {
    rows.push({
      metric: `SERP position for "${keyword}"${search ? ` (your Google search: ${search})` : ""}`,
      values: sources.map((s) =>
        s.serpPosition != null ? `#${s.serpPosition}` : "not in top 20"
      ),
    });
  }

  // --- Meta ---
  rows.push({ metric: "Title", values: sources.map((s) => s.data?.title) });
  rows.push({
    metric: "Title length (chars)",
    values: sources.map((s) => charCount(s.data?.title)),
  });
  rows.push({ metric: "Description", values: sources.map((s) => s.data?.description) });
  rows.push({
    metric: "Description length (chars)",
    values: sources.map((s) => charCount(s.data?.description)),
  });
  rows.push({ metric: "Canonical", values: sources.map((s) => s.data?.canonical) });
  rows.push({ metric: "Robots meta", values: sources.map((s) => s.data?.robots) });
  rows.push({ metric: "Lang", values: sources.map((s) => s.data?.lang) });

  // --- Headings ---
  rows.push({
    metric: "H1(s)",
    values: sources.map((s) =>
      Array.isArray(s.data?.h1s) ? s.data.h1s.join(" | ") : s.data?.h1s
    ),
  });
  rows.push({ metric: "H1 count", values: sources.map((s) => s.data?.h1Count) });
  rows.push({ metric: "H2 count", values: sources.map((s) => s.data?.h2Count) });
  rows.push({ metric: "H3 count", values: sources.map((s) => s.data?.h3Count) });

  // --- Content / links ---
  rows.push({ metric: "Word count", values: sources.map((s) => s.data?.wordCount) });
  rows.push({ metric: "Links", values: sources.map((s) => s.data?.links) });
  rows.push({ metric: "Images", values: sources.map((s) => s.data?.images) });
  rows.push({
    metric: "Images without alt",
    values: sources.map((s) => s.data?.imagesWithoutAlt),
  });

  return rows;
}

function collectSchemaTypes(sources) {
  const all = new Set();
  sources.forEach((s) => {
    (s.data?.schemaTypes || []).forEach((t) => {
      all.add(Array.isArray(t) ? t.join(",") : String(t));
    });
  });
  return [...all].sort();
}

/**
 * @param {Array} sources
 * @param {Object|null} serpData
 * @param {string} keyword
 * @param {{forExcel?: boolean, separator?: "," | ";", search?: string}} [opts]
 *   forExcel: the downloaded file gets a UTF-8 BOM so Excel reads accents correctly.
 *   separator ";": Excel with European regional settings splits a double-clicked
 *   .csv on semicolons. The clipboard copy stays plain comma-separated RFC 4180.
 *   search: the SERP tab's search the positions come from, named in the position row.
 */
export function buildCompareCsv(sources, serpData, keyword, { forExcel = false, separator = ",", search = "" } = {}) {
  const sep = separator === ";" ? ";" : ",";
  const cols = ["Metric", ...SOURCES_HEADER(sources)];
  const rows = buildRows(sources, serpData, keyword, search);

  const lines = [cols.map(csvCell).join(sep)];
  rows.forEach((r) => {
    lines.push([csvCell(r.metric), ...r.values.map(csvCell)].join(sep));
  });

  const schemaTypes = collectSchemaTypes(sources);
  if (schemaTypes.length) {
    lines.push(""); // blank separator row
    lines.push(["Schema @type", ...SOURCES_HEADER(sources)].map(csvCell).join(sep));
    schemaTypes.forEach((type) => {
      const presence = sources.map((s) => {
        const has = (s.data?.schemaTypes || []).some((t) => {
          const norm = Array.isArray(t) ? t.join(",") : String(t);
          return norm === type;
        });
        return has ? "Yes" : "No";
      });
      lines.push([csvCell(type), ...presence.map(csvCell)].join(sep));
    });
  }

  return (forExcel ? "\uFEFF" : "") + lines.join("\r\n");
}

/** @param {{search?: string}} [opts] - search: as buildCompareCsv's */
export function buildCompareMd(sources, serpData, keyword, { search = "" } = {}) {
  const cols = ["Metric", ...SOURCES_HEADER(sources)];
  const rows = buildRows(sources, serpData, keyword, search);
  const out = [];

  const title = keyword
    ? `# Compare: keyword "${keyword}"`
    : `# Compare: ${mdCell(sources.find((s) => s.isMe)?.data?.url || "audit")}`;
  out.push(title);
  out.push(`Made with Needle · ${localDate()}`);
  out.push("");

  out.push(`| ${cols.map(mdCell).join(" | ")} |`);
  out.push(`| ${cols.map(() => "---").join(" | ")} |`);
  rows.forEach((r) => {
    out.push(`| ${[r.metric, ...r.values].map(mdCell).join(" | ")} |`);
  });

  const schemaTypes = collectSchemaTypes(sources);
  if (schemaTypes.length) {
    out.push("");
    out.push("## Schema coverage");
    out.push("");
    const schemaCols = ["@type", ...SOURCES_HEADER(sources)];
    out.push(`| ${schemaCols.map(mdCell).join(" | ")} |`);
    out.push(`| ${schemaCols.map(() => "---").join(" | ")} |`);
    schemaTypes.forEach((type) => {
      const presence = sources.map((s) => {
        const has = (s.data?.schemaTypes || []).some((t) => {
          const norm = Array.isArray(t) ? t.join(",") : String(t);
          return norm === type;
        });
        return has ? "✓" : "—";
      });
      out.push(`| ${[type, ...presence].map(mdCell).join(" | ")} |`);
    });
  }

  return out.join("\n");
}

/**
 * Suggested filename for downloads. Avoids slashes and forces .csv/.md ext.
 */
export function compareExportFilename(sources, keyword, ext) {
  const me = sources.find((s) => s.isMe);
  const host = (() => {
    try {
      return me?.data?.url ? new URL(me.data.url).hostname.replace(/^www\./, "") : "";
    } catch {
      return "";
    }
  })();
  const date = localDate();
  // vélo → velo, バイク stays バイク. A keyword with no letters or digits (🚲) adds nothing.
  const slug = fileSlug(keyword, 30);
  const kw = slug ? `-${slug}` : "";
  const base = host ? `compare-${host}${kw}` : `compare${kw}`;
  return `${base}-${date}.${ext}`;
}

// ---------------------------------------------------------------------------
// Many pages of one site (step 25 of 1.1.0, N5): one row per page.
// ---------------------------------------------------------------------------

// Status code is the listed address's own answer: "3xx" when it redirected, since a followed redirect's code isn't
// known (lib/url-list.js rowFor). Final status code is the answer of the page it ended on.
const LIST_COLUMNS = ["Page URL", "Final URL", "Status code", "Final status code", "Status", "Indexable", "Title", "Title characters", "Title problem",
  "Same title on (pages)", "Description", "Description characters", "Description problem", "Same description on (pages)", "H1 count",
  "First H1", "Canonical", "Meta robots", "X-Robots-Tag", "hreflang links", "Structured data types", "Words in server HTML",
  "AI answer bots allowed", "AI answer bots blocked", "Problems", "Worst severity", "Problem list"];

/** A cell's word as a problem: "" when it is fine or wasn't judged. */
const problem = ([text, kind]) => (kind === "good" || kind === "info" ? "" : text);

/**
 * The list of pages as CSV, one line per page, the columns of LIST_COLUMNS.
 * @param {{rows: Object[]}} result - checkUrlList's
 * @param {{forExcel?: boolean, separator?: "," | ";"}} [opts] - as buildCompareCsv's
 */
export function buildUrlListCsv(result, { forExcel = false, separator = "," } = {}) {
  const sep = separator === ";" ? ";" : ",";
  const cross = crossPageIssues(result.rows);
  const sharedOn = (groups, url) => groups.find((g) => g.urls.includes(url))?.urls.length || "";
  const lines = [LIST_COLUMNS.map(csvCell).join(sep)];
  for (const r of result.rows) {
    const c = rowCells(r, cross);
    const ok = r.state === "ok";
    lines.push([
      r.url, r.finalUrl, r.redirected ? "3xx" : r.status || "", r.status || "", c.status[0], r.indexability?.verdict || "",
      r.title, ok ? r.titleChars : "", problem(c.title), sharedOn(cross.dupTitles, r.url),
      r.description, ok ? r.descChars : "", problem(c.description), sharedOn(cross.dupDescs, r.url),
      ok ? r.h1Count : "", r.h1s[0] || "", r.canonical, r.robots, r.xRobotsTag, ok ? r.hreflang : "", r.schemaTypes.join("; "),
      ok ? r.words : "", r.ai && !r.ai.unchecked ? r.ai.allowed : "", r.ai ? r.ai.blocked.join("; ") : "",
      // A page the rules didn't run on has no count, as the matrix's "Not checked": never 0, which reads as clean.
      problemCount(r, cross), worstSeverity(r, cross), r.findings.map((f) => FINDING_INFO[f.id]?.name || f.title).join("; ")
    ].map(csvCell).join(sep));
  }
  return (forExcel ? "\uFEFF" : "") + lines.join("\r\n");
}

/** A page's address in the Markdown: its path on the list's host, else the whole address. */
function listPath(url, host) {
  try {
    const u = new URL(url);
    return displayUrl(u.host === host ? `${u.pathname}${u.search}` : url);
  } catch {
    return String(url ?? "");
  }
}

/**
 * The list of pages as Markdown: the verdict, the problems across pages, the table and each page's problems.
 * @param {{rows: Object[], siteFindings: Object[], stopped: Object|null}} result
 * @param {{host?: string}} [opts] - the list's host; else the first page's
 */
export function buildUrlListMd(result, { host = "" } = {}) {
  const h = host || (() => { try { return new URL(result.rows[0].url).host; } catch { return ""; } })();
  const cross = crossPageIssues(result.rows);
  const verdict = listVerdict(result, cross);
  const summary = listSummary(result, cross);
  const notice = stopNotice(result, h);
  const out = [`# Pages on ${mdCell(h)}`, `Made with Needle · ${localDate()} · Server HTML, without JavaScript.`, ""];
  if (notice) out.push(`**${mdCell(notice)}**`, "");
  out.push(`${mdCell(verdict.text)}.${verdict.note ? ` ${mdCell(verdict.note)}` : ""}`, "");
  out.push("## Across pages", "");
  if (!summary.lines.length && !cross.lowText.length && !cross.notLoaded.length) out.push("Nothing these checks flag on several pages.");
  for (const l of summary.lines) {
    if (l.groups) {
      out.push(`- **${mdCell(l.label)}** (${l.severity}):`);
      for (const g of l.groups) out.push(`  - "${mdCell(g.text)}": ${g.urls.map((u) => mdCell(listPath(u, h))).join(", ")}`);
    } else out.push(`- **${mdCell(l.label)}** (${l.severity}): ${l.urls.map((u) => mdCell(listPath(u, h))).join(", ")}`);
  }
  if (cross.lowText.length) out.push(`- **Little text in the server HTML** (not judged): ${cross.lowText.map((u) => mdCell(listPath(u, h))).join(", ")}`);
  if (cross.notLoaded.length) out.push(`- **Didn't load** (not checked): ${cross.notLoaded.map((p) => mdCell(listPath(p.url, h))).join(", ")}`);
  if (summary.site.length) {
    out.push("", "### Site", "");
    for (const f of summary.site) out.push(`- **${mdCell(f.title)}** (${f.severity}, ${mdCell(f.origin)}): ${mdCell(f.fix)}`);
  }
  const cols = ["Page", "Status", "Indexable", "Title", "Description", "H1", "Problems"];
  out.push("", "## Pages", "", `| ${cols.join(" | ")} |`, `| ${cols.map(() => "---").join(" | ")} |`);
  for (const r of result.rows) {
    const c = rowCells(r, cross);
    const title = r.state === "ok" ? `${r.title}${problem(c.title) ? ` (${problem(c.title)})` : ""}` : c.title[0];
    out.push(`| ${[listPath(r.url, h), c.status[0], c.indexable[0], title, c.description[0], c.h1[0], c.problems[0]].map(mdCell).join(" | ")} |`);
  }
  // The hand-off: each page's findings, each with its fix.
  const withProblems = result.rows.filter((r) => r.findings.length);
  if (withProblems.length) {
    out.push("", "## Problems by page", "");
    for (const r of withProblems) {
      out.push(`- ${mdCell(listPath(r.url, h))}`);
      for (const f of r.findings) out.push(`  - **${mdCell(f.title)}** (${f.severity}): ${mdCell(f.fix)}`);
    }
  }
  return out.join("\n");
}

/** needle-pages-{host without www}-{date}.{ext} */
export function urlListFilename(host, ext) {
  const name = String(host || "").toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9.-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");
  return `needle-pages-${name || "site"}-${localDate()}.${ext}`;
}
