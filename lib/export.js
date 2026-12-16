import { charCount } from "./snippet.js";
import { validateHreflang } from "./hreflang.js";
import { withoutTracking } from "./urls.js";
import { escapeHtml as esc, pageText, exampleHtml, fmtNum, fmtKB, plural, snippetWidthVerdict, SNIPPET, localDate, inlineImageLabel, displayUrl } from "./popup-helpers.js";
import { isContentImage } from "./image-rules.js";
import { REPO_URL } from "./links.js";
import { SEVERITY_LABEL, examplesLeft } from "./findings.js";
import { AI_SCORE_NOTE } from "./geo.js";
import { CONTEXT_NAME, SEV_KIND, BOT_KIND_LABEL, botStatus, signalStatus, llmsStatus, cwvStatus, HREFLANG_LEVEL, h1Status, leftOutNote, copilotRow,
  AI_VERDICT_LABEL, AI_PRODUCTS_TITLE, AI_PRODUCTS_INTRO, verdictCounts, aiSourcesTitle, aiListCheckedLine } from "./labels.js";
import { copilotUse, checkTurnedAway, pageRobotsHeader, notVerifiedNote } from "./popup-compute.js";
import { usagePrefsText } from "./ai-prefs.js";
import { isLocalUrl, isSafeHttpUrl } from "./url-safety.js";
import { readableHost } from "./idn.js";
import { lineAsWritten } from "./technical.js";
import { reportFixInfo, reportFixInfoLegend } from "./fix-info.js";
import { crawlerReportHtml } from "./views/crawler-view.js";
import { refreshReportRows } from "./views/refresh.js";
import { platformReportHtml } from "./views/platform.js";
import { titleLinkReportRows } from "./views/title-link.js";
import { siteReportRows } from "./views/serp-preview.js";
import { a11yReportHtml } from "./views/a11y.js";
import { thisVisitReport } from "./views/vitals.js";
import { missingPageReportRows } from "./views/missing-page.js";
import { fixTrackerReportHtml } from "./views/fix-tracker.js";
import { datesReportHtml } from "./views/dates.js";

/** Where an image is left out (see mayLoadPageImage), the popup and the report say why in these words. */
export const LOCAL_NOT_LOADED = "Local-network address, not loaded";
export const LOCAL_NO_THUMB = "no preview: local-network address";

/** Googlebot's verdict when robots.txt had too many rules to check this address in time (lib/robots.js). */
export const ROBOTS_NOT_CHECKED_NOTE = "too many rules to check in time";

/**
 * May the popup or a downloaded report load this page-chosen image (a content image, the og:image or
 * the twitter:image)? An <img> may carry the browser's cookies, so a page could make Needle send a GET
 * to a router or NAS on the user's network. An address written as local loads only when the audited
 * page is local too.
 * Not covered, an accepted risk: an <img> follows redirects and only the address as written is checked,
 * so a public image address that redirects to the local network still leads the request there, with
 * whatever cookies the browser sends for it. The same goes for a public name that leads to the local
 * network (192.168.1.1.nip.io): isLocalUrl can't look a name up. Loading previews with fetch() and no
 * credentials would drop the cookies (not the request), and needs the site access Needle asks for only
 * when a check needs it.
 * @param {string} src
 * @param {string} pageUrl - the audited page
 * @returns {boolean}
 */
export function mayLoadPageImage(src, pageUrl) {
  return isSafeHttpUrl(src) && (isLocalUrl(pageUrl) || !isLocalUrl(src));
}

/** Length labels for the title or description: the width decides when it was measured, else the count. */
function lengthTags(len, px, minChars, maxChars, idealPx, maxPx) {
  if (!len) return "";
  if (!px) return tag(plural(len, "character"), len >= minChars && len <= maxChars ? "good" : "warn");
  const v = snippetWidthVerdict(px, idealPx, maxPx);
  return `${tag(plural(len, "character"), "info")} ${tag(v.label, v.kind)}`;
}

/** Status word with a symbol, so the meaning never rests on colour alone. */
function tag(text, kind = "neutral") {
  const sym = { good: "✓", warn: "!", bad: "✗" }[kind] || "";
  return `<span class="tag ${kind}">${sym ? `<span aria-hidden="true">${sym}</span> ` : ""}${esc(text)}</span>`;
}

function statusKind(s) {
  if (!s) return "neutral";
  if (s >= 200 && s < 300) return "good";
  if (s >= 300 && s < 400) return "warn";
  return "bad";
}

/**
 * The HTTP status, as the Technical tab shows it: a bot check, 429 or 503 on Needle's check (checkTurnedAway) is
 * a warning with a note in words, as the verdict says "Not verified" for it, not an error.
 */
function statusCell(technical) {
  if (!technical.status) return tag("not reachable", "warn");
  const away = checkTurnedAway(technical);
  return away ? `${tag(String(technical.status), "warn")} <span class="muted">${esc(away.note)}</span>` : tag(String(technical.status), statusKind(technical.status));
}

/** Rows of [label, valueHtml]. Labels are text; values are trusted HTML built here. */
function kvTable(rows) {
  return `<table><tbody>${rows
    .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v ?? "—"}</td></tr>`)
    .join("")}</tbody></table>`;
}

/** What each REPORT_PARTS part gets after the input: the report's escaping, status tag and table. */
const PART_HELPERS = Object.freeze({ esc, tag, kvTable });

const pct = (n) => Math.round((Number(n) || 0) * 100);
const cwvKind = (c) => cwvStatus(c)[1];
const cwvWord = (c) => cwvStatus(c)[0];

/**
 * "Can AI products use this page?" as the popup drew it (geo.verdicts, from lib/ai-verdict.js): the counts,
 * one row per product with its verdict, reasons and notes, the card's notes and the dated sources.
 * Every text is escaped: a reason can quote the site's robots.txt.
 */
function aiProductsSection(v) {
  const seen = new Map();
  for (const p of v.products) for (const d of p.docs || []) if (!seen.has(d.url) && /^https:\/\//i.test(d.url)) seen.set(d.url, d);
  return `<h3>${esc(AI_PRODUCTS_TITLE)}</h3>
    <p class="ai-products-counts">${verdictCounts(v.counts).map((c) => tag(...c)).join(" ")}</p>
    <p class="muted">${esc(AI_PRODUCTS_INTRO)}</p>
    <table class="ai-products"><tbody>${v.products.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td>${tag(...AI_VERDICT_LABEL[p.status])}${
      p.reasons.map((r) => `<div>${esc(r.text)}</div>`).join("")}${p.notes.map((n) => `<div class="muted">${esc(n)}</div>`).join("")}</td></tr>`).join("")}</tbody></table>
    ${v.pageNotes.map((n) => `<p class="muted">${esc(n)}</p>`).join("")}
    <p class="muted">${esc(aiSourcesTitle(v.checked))}:</p>
    <ul class="ai-products-sources">${[...seen.values()].map((d) => `<li><a href="${esc(d.url)}">${esc(d.label)}</a></li>`).join("")}</ul>`;
}

/**
 * "Usage preferences (information only)" as the popup drew it (geo.prefs, from lib/ai-prefs.js), with the
 * same words. The line, the agent names and the rule come from robots.txt: every text is escaped.
 */
function usagePrefsSection(prefs) {
  const t = usagePrefsText(prefs);
  const muted = (s) => (s ? `<p class="muted">${esc(s)}</p>` : "");
  return `<div id="usage-prefs-report">
    <h3>${esc(t.title)} <span class="muted">${esc(t.note)}</span></h3>
    ${muted(t.empty)}${t.signals.map((s) => `
    <p><strong>${esc(s.title)}</strong>: <span class="code">${esc(s.raw)}</span></p>
    ${s.unreadable ? `<p class="hint">${esc(s.unreadable)}</p>` : ""}
    <ul>${s.values.map((v) => `<li>${esc(v)}</li>`).join("")}</ul>
    ${muted(s.unknownKeys)}${muted([s.applies, s.notFor].filter(Boolean).join(" "))}`).join("")}
    ${muted(t.more)}${muted(t.cut)}
    ${t.training ? `<p><strong>${esc(t.training.title)}</strong>: ${esc(t.training.value)}${t.training.rule ? ` <span class="code">${esc(t.training.rule)}</span>` : ""}</p>${muted(t.training.note)}` : ""}
    ${muted(t.footer)}
  </div>`;
}

/** GEO rows from lib/geo.js ({label, ok, value, hint}), printed like the popup prints them. */
function geoRows(rows, failText) {
  return kvTable((rows || []).map(s => [s.label,
    `${tag(...signalStatus(s, failText))} ${esc(s.value)}${!s.ok && s.hint ? `<div class="hint">${esc(s.hint)}</div>` : ""}`]));
}

function psiTable(p) {
  if (!p) return "<p class=\"muted\">Not run.</p>";
  if (p.error) return `<p>${tag("error", "bad")} ${esc(p.error)}</p>`;
  const score = p.performanceScore;
  return kvTable([
    ["Performance", score == null ? "—" : tag(`${score}/100`, score >= 90 ? "good" : score >= 50 ? "warn" : "bad")],
    ...(p.seoScore != null ? [["SEO", `${p.seoScore}/100`]] : []),
    ...(p.accessibilityScore != null ? [["Accessibility", `${p.accessibilityScore}/100`]] : []),
    ...(p.bestPracticesScore != null ? [["Best practices", `${p.bestPracticesScore}/100`]] : []),
    ...(p.originFallback ? [["Field data", "Whole site: not enough real-user data for this page alone"]] : []),
    ["LCP", p.lcp != null ? `${fmtNum(p.lcp)} ms ${tag(cwvWord(p.lcpCategory), cwvKind(p.lcpCategory))}` : "no field data"],
    ["INP", p.inp != null ? `${fmtNum(p.inp)} ms ${tag(cwvWord(p.inpCategory), cwvKind(p.inpCategory))}` : "no field data"],
    ["CLS", p.cls != null ? `${p.cls.toFixed(2)} ${tag(cwvWord(p.clsCategory), cwvKind(p.clsCategory))}` : "no field data"]
  ]);
}

/** The same content images the popup and "Fix this first" report on. */
function contentImages(images) {
  return (images || []).filter(isContentImage);
}

/**
 * An image as the image list shows it: the address with its letters, or an inline image by its type and size.
 * "Fix this first" keeps the raw address in its examples (inlineImageLabel alone).
 */
function imageLabel(src) {
  return /^data:/i.test(String(src)) ? inlineImageLabel(src) : displayUrl(src);
}

/**
 * A content image's thumbnail in the report: an inline (data:) image as it is, a web address by
 * mayLoadPageImage. Any other address (file:, blob: …) is not loaded: a report opened from disk would
 * otherwise reach for it, and a file://server/ address can make Windows contact that server.
 * @returns {{html: string, note: string}} the thumbnail, and why it is left out when it is local
 */
function reportThumb(src, pageUrl) {
  const s = String(src ?? "");
  if (/^data:image\//i.test(s) || mayLoadPageImage(s, pageUrl)) return { html: `<img src="${esc(s)}" alt="" loading="lazy" referrerpolicy="no-referrer">`, note: "" };
  return { html: '<span class="thumb-empty" aria-hidden="true"></span>', note: isSafeHttpUrl(s) ? LOCAL_NO_THUMB : "" };
}

/** A social preview's image in the report, or why there is none when its address is local. */
function reportSocialImage(src, pageUrl) {
  if (!src) return "";
  if (mayLoadPageImage(src, pageUrl)) return `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">`;
  return isSafeHttpUrl(src) ? `<div class="muted">${esc(LOCAL_NOT_LOADED)}</div>` : "";
}


/** Section titles: the popup's card and tab titles, the same in the contents and on each section. */
const SECTION = {
  "fix-first": "Fix this first",
  health: "Checklist score",
  verdict: "Indexability",
  meta: "Title and description",
  headings: "Headings",
  content: "Content and keywords",
  links: "Links",
  images: "Content images",
  schema: "Structured data",
  hreflang: "Hreflang",
  social: "Social previews",
  ai: "AI search readiness",
  technical: "Technical",
  a11y: "Accessibility basics",
  offpage: "Speed & keywords"
};
const navLink = (id) => `<a href="#${id}">${esc(SECTION[id])}</a>`;

/**
 * The report's 1.1.0 anchors (PLAN 2.6), in the report's order. The template calls each from one line
 * at its place; a feature's step points its own entry at a function in its own module (a one-line
 * change), so features never edit the same lines of the template. A part gets the report's input, then
 * the report's own helpers ({esc, tag, kvTable}: the status word with its symbol and the table are the
 * report's, not the popup's), and fixInfo then the finding. It returns HTML in which every value went
 * through esc(); a …Rows part returns [label, valueHtml] rows for the table it sits in. Each is empty
 * until its step. The AI section has no anchors here: its step owns that section (PLAN 2.6, item 6).
 */
export const REPORT_PARTS = {
  fixTracker: fixTrackerReportHtml, // X3: "Since your audit of …", under Fix this first's heading
  fixInfoLegend: reportFixInfoLegend, // X2: the owner and size legend
  fixInfo: reportFixInfo, // X2: a finding's owner and size, after its title line
  titleInGoogleRows: titleLinkReportRows, // X10: rows in the meta table, after Description
  serpPreviewRows: siteReportRows, // X11: site name and favicon address, as text
  a11y: (input, h) => a11yReportHtml(input.onpage, h), // N2: its own section (id "a11y") after Social previews, with a contents link
  refreshRows: (input, h) => refreshReportRows(input.technical, h), // X5: the Refresh header and meta refresh, in the server answer's table
  missingPageRows: missingPageReportRows, // X19: the missing-page result, in the server answer's table
  crawlerView: (input, h) => crawlerReportHtml(input, h), // X1: after Response headers (reads input.rendered)
  sitemapNote: () => "", // X18: words after the sitemap row's status, such as " (compressed)"
  platform: (input, h) => platformReportHtml(input.onpage, h), // N4: the generator tags, last in Technical
  thisVisit: thisVisitReport // N1: first in Speed & keywords
};

/**
 * Build a standalone HTML audit report.
 * @param {{url: string, onpage: Object, technical: Object|null, offpage: Object|null,
 *          geo: Object|null, health: Object|null, verdict: Object|null, theme?: string,
 *          version?: string, storeLink?: string|null, rendered?: Object|null,
 *          vitals?: {at: number, reply: Object, maxKB?: number}|null}} input - rendered: the page
 *   after JavaScript (GET_RENDERED), for "What crawlers without JavaScript get"; vitals: the last
 *   "Core Web Vitals from this visit" reading and the Settings image limit, for REPORT_PARTS.thisVisit
 * @returns {string}
 */
export function buildHtmlReport(input) {
  const { url, onpage, technical, offpage, geo, health, verdict, theme, version, storeLink = null, fontCss = "", findings = null, titlePx = 0, descPx = 0, now = new Date() } = input;
  const dateText = now.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
  const hostname = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
  // The report has no access to the extension's settings, so the theme is baked in.
  const resolvedTheme = theme === "dark" || theme === "light"
    ? theme
    : (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  const headings = onpage.headings || [];
  const titleLen = charCount(onpage.title);
  const descLen = charCount(onpage.description);
  const hreflangTags = onpage.hreflang || [];
  const part = (name, ...more) => REPORT_PARTS[name](input, PART_HELPERS, ...more);
  const a11y = part("a11y");
  // A bot check, 429 or 503 on Needle's check: the note beside that answer's redirect and X-Robots-Tag.
  const away = technical ? checkTurnedAway(technical) : null;
  const awayNote = away ? ` <span class="muted">${esc(notVerifiedNote(away))}</span>` : "";

  // Lines that held only an empty condition keep no spaces (html-validate: no-trailing-whitespace).
  return `<!DOCTYPE html>
<html lang="en" data-theme="${resolvedTheme}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>SEO audit: ${esc(hostname)} (${localDate(now)})</title>
  <style>
    ${fontCss}
    :root {
      /* The same names and values as base.css (tests/site-round-fixes checks they stay equal). */
      --paper: #FAFAF7; --surface: #F1EFEA; --ink: #141312; --ink-2: #4D4945; --line: #8C8780; --rule: rgba(20, 19, 18, .14);
      --accent: #FF6A55; --on-accent: #141312;
      --good: #1E6B43; --good-bg: #E4F1E8; --warn: #7A4A00; --warn-bg: #FAEED5; --bad: #A8241C; --bad-bg: #FBE5E2;
      --text: "Atkinson Hyperlegible Next", "Atkinson Hyperlegible", system-ui, -apple-system, "Segoe UI", sans-serif;
      --mono: "Martian Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color-scheme: light;
    }
    :root[data-theme="dark"] {
      --paper: #121110; --surface: #1C1A18; --ink: #F2EFE9; --ink-2: #B6B0A7; --line: #6E6962; --rule: rgba(242, 239, 233, .16);
      --accent: #FF7862; --on-accent: #121110;
      --good: #86D6A8; --good-bg: #15291E; --warn: #F0C266; --warn-bg: #2C2312; --bad: #FF9F95; --bad-bg: #361816;
      color-scheme: dark;
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--paper); color: var(--ink); font: 400 16px/1.6 var(--text); -webkit-font-smoothing: antialiased; }
    /* About 75 characters per line, no one-word last lines. */
    main p, main li { max-width: 40em; text-wrap: pretty; }
    /* Page text can be one long word or address, anywhere in the report: it wraps instead of widening the page.
       td.lang and .tag stay on one line. */
    main { max-width: 920px; margin: 0 auto; padding: 48px 24px 72px; overflow-wrap: anywhere; }
    a { color: inherit; text-decoration-color: var(--accent); text-decoration-thickness: .12em; text-underline-offset: .2em; }
    header.report { border-bottom: 3px solid var(--ink); padding-bottom: 20px; margin-bottom: 28px; }
    .brand { font: 700 13px/1 var(--mono); letter-spacing: .02em; text-transform: lowercase; }
    .brand::before { content: ""; display: inline-block; width: .7em; height: .7em; border-radius: 50%; background: var(--accent); margin-right: .45em; vertical-align: -.05em; }
    h1 { font: 700 30px/1.2 var(--text); margin: 14px 0 8px; }
    h2 { font: 700 20px/1.3 var(--text); margin: 0 0 12px; }
    h3 { font: 700 16px/1.4 var(--text); margin: 22px 0 8px; }
    .meta { color: var(--ink-2); font-size: 14px; }
    section { padding: 24px 0; border-top: 1px solid var(--rule); }
    nav.toc { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0 0 8px; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { text-align: left; vertical-align: top; padding: 7px 10px 7px 0; border-bottom: 1px solid var(--rule); }
    td.lang { white-space: nowrap; overflow-wrap: normal; }
    tbody th { width: 34%; font-weight: 700; color: var(--ink-2); }
    thead th { font: 700 11px/1.4 var(--mono); text-transform: uppercase; letter-spacing: .04em; color: var(--ink-2); }
    .tag { display: inline-block; font-size: 13px; font-weight: 700; padding: 0 6px; border-radius: 3px; white-space: nowrap; }
    .tag.good { color: var(--good); background: var(--good-bg); }
    .tag.warn { color: var(--warn); background: var(--warn-bg); }
    .tag.bad { color: var(--bad); background: var(--bad-bg); }
    .tag.neutral { color: var(--ink-2); background: var(--surface); }
    /* Information only, nothing to do: outlined, so it never looks like a "Low" finding. */
    .tag.info { color: var(--ink-2); background: transparent; box-shadow: inset 0 0 0 1px var(--rule); }
    .code, code, pre { font-family: var(--mono); font-size: 12px; }
    pre { background: var(--surface); padding: 12px; margin: 0; white-space: pre-wrap; }
    /* A long JSON-LD block scrolls inside its own section, which keyboard users can reach by name. */
    .code-block { overflow: auto; max-height: 420px; margin: 8px 0 16px; }
    .muted { color: var(--ink-2); }
    .hint { color: var(--ink-2); font-size: 13px; margin-top: 2px; }
    .hint::before { content: "→ "; }
    .score { display: flex; align-items: baseline; gap: 14px; margin-bottom: 14px; }
    .score b { font: 700 48px/1 var(--text); }
    .bar { width: 96px; height: 8px; background: var(--surface); display: inline-block; vertical-align: middle; margin-right: 8px; }
    .bar i { display: block; height: 100%; background: var(--ink); }
    .verdict { border-left: 6px solid var(--ink-2); padding: 4px 0 4px 14px; }
    .verdict.good { border-color: var(--good); } .verdict.warn { border-color: var(--warn); } .verdict.bad { border-color: var(--bad); }
    .verdict-title { font-weight: 700; font-size: 18px; margin-bottom: 6px; }
    .issue { margin: 6px 0; }
    .findings { padding-left: 22px; }
    .findings li { margin: 0 0 14px; }
    .findings p { margin: 2px 0; }
    .h-row { padding: 3px 0; font-size: 14px; }
    /* Page text in any direction: Arabic or Hebrew keeps its punctuation on the right side. */
    .h-row, td, .issue, .findings li p { unicode-bidi: plaintext; }
    .h-level { font: 700 11px/1 var(--mono); background: var(--ink); color: var(--paper); padding: 2px 5px; margin-right: 6px; }
    .img-row { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--rule); font-size: 13px; }
    .img-row img, .img-row .thumb-empty { width: 64px; height: 48px; object-fit: cover; background: var(--surface); }
    .bots { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 6px 16px; font-size: 14px; }
    .social { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
    .card { border: 1px solid var(--rule); }
    .card img { display: block; width: 100%; aspect-ratio: 1.91 / 1; object-fit: cover; background: var(--surface); }
    .card div { padding: 10px 12px; font-size: 14px; }
    footer { margin-top: 32px; padding-top: 16px; border-top: 3px solid var(--ink); color: var(--ink-2); font-size: 13px; }
    /* Print and PDF always in light colours, also for a report saved in dark theme. */
    @media print {
      :root, :root[data-theme="dark"] {
        --paper: #FFFFFF; --surface: #F1EFEA; --ink: #141312; --ink-2: #4D4945; --line: #8C8780; --rule: rgba(20, 19, 18, .14);
        --good: #1E6B43; --good-bg: #E4F1E8; --warn: #7A4A00; --warn-bg: #FAEED5; --bad: #A8241C; --bad-bg: #FBE5E2;
        color-scheme: light;
      }
      section { break-inside: avoid-page; }
      /* The fix list can be longer than a page: let it break between items, not before it. */
      #fix-first { break-inside: auto; }
      .findings li { break-inside: avoid; }
    }
  </style>
</head>
<body>
<main>
  <header class="report">
    <div class="brand">needle</div>
    <h1>SEO audit</h1>
    <div class="meta"><a href="${esc(url)}">${esc(displayUrl(url))}</a><br>${esc(dateText)}</div>
  </header>

  <nav class="toc" aria-label="Sections">
    ${Array.isArray(findings) ? navLink("fix-first") : ""}
    ${health ? navLink("health") : ""}
    ${verdict ? navLink("verdict") : ""}
    ${navLink("meta")}
    ${navLink("headings")}
    ${navLink("content")}
    ${navLink("links")}
    ${navLink("images")}
    ${navLink("schema")}
    ${hreflangTags.length ? navLink("hreflang") : ""}
    ${navLink("social")}
    ${a11y ? navLink("a11y") : ""}
    ${geo ? navLink("ai") : ""}
    ${technical ? navLink("technical") : ""}
    ${navLink("offpage")}
  </nav>

  ${Array.isArray(findings) ? `
  <section id="fix-first">
    <h2>${esc(SECTION["fix-first"])}</h2>
    ${part("fixTracker")}
    ${part("fixInfoLegend")}
    ${findings.leftOut?.length ? `<p class="muted">${esc(leftOutNote(findings.leftOut.length))}</p>
    <details><summary>Left out while noindex (${findings.leftOut.length})</summary><ul>${findings.leftOut.map(f => `<li>${esc(f.title)}</li>`).join("")}</ul></details>` : ""}
    ${findings.length ? `<ol class="findings">${findings.map(f => `
      <li>
        <p>${tag(SEVERITY_LABEL[f.severity] || f.severity, SEV_KIND[f.severity] || "neutral")} <strong>${esc(f.title)}</strong> <span class="muted">${esc(f.area || "")}</span></p>
        ${part("fixInfo", f)}
        <p class="muted">${esc(f.why)}</p>
        <p><strong>Fix:</strong> ${esc(f.fix)}</p>
        ${f.examples?.length ? `<ul class="code">${f.examples.slice(0, 3).map((e, i) => `<li>${exampleHtml(e, f.targets?.[i])}</li>`).join("")}</ul>${examplesLeft(f, 3) ? `<p class="muted">…and ${fmtNum(examplesLeft(f, 3))} more</p>` : ""}` : ""}
      </li>`).join("")}</ol>` : "<p>The automated checks found nothing to fix. Still read the page as a visitor would.</p>"}
  </section>` : ""}

  ${health ? `
  <section id="health">
    <h2>${esc(SECTION.health)}</h2>
    <div class="score"><b>${health.score}</b><span>grade ${esc(health.grade)} · ${health.level === "good" ? "looking good" : health.level === "warn" ? "room to improve" : "needs attention"}</span></div>
    <p class="muted">A checklist score for this page, not a ranking prediction.</p>
    <table>
      <thead><tr><th>Check</th><th>Score</th></tr></thead>
      <tbody>
        ${health.checks.map(c => `<tr><td>${esc(c.label)}</td><td><span class="bar" aria-hidden="true"><i style="width:${pct(c.score)}%"></i></span>${pct(c.score)}%</td></tr>`).join("")}
      </tbody>
    </table>
  </section>` : ""}

  ${verdict ? `
  <section id="verdict">
    <h2>${esc(SECTION.verdict)}</h2>
    <div class="verdict ${esc(verdict.level)}">
      <div class="verdict-title">${esc(verdict.verdict)}</div>
      ${(verdict.issues || []).map(iss => `<div class="issue">${esc(iss.msg === "All checks passed" ? "No indexing problems found." : iss.msg)}${iss.hint ? `<div class="hint">${esc(iss.hint)}</div>` : ""}</div>`).join("")}
    </div>
  </section>` : ""}

  <section id="meta">
    <h2>${esc(SECTION.meta)}</h2>
    ${kvTable([
      // As in the popup card: the pixel width gives the verdict when it is known; the count is information.
      ["Title", `${esc(onpage.title) || "<em>missing</em>"} ${lengthTags(titleLen, titlePx, 30, 60, SNIPPET.titleIdealPx, SNIPPET.titleMaxPx)}`],
      ["Description", `${esc(onpage.description) || "<em>missing</em>"} ${lengthTags(descLen, descPx, 70, 160, SNIPPET.descIdealPx, SNIPPET.descMaxPx)}`],
      ...part("titleInGoogleRows"),
      ...part("serpPreviewRows"),
      ["Canonical", `<span class="code">${esc(displayUrl(onpage.canonical)) || "—"}</span>`],
      ["Robots meta", esc(onpage.robots) || "—"],
      ["Language", esc(onpage.lang) || "—"],
      ["Viewport", esc(onpage.viewport) || "—"]
    ])}
    <h3>Open Graph</h3>
    ${kvTable([
      ["og:title", esc(onpage.og?.title) || "—"],
      ["og:description", esc(onpage.og?.description) || "—"],
      ["og:type", esc(onpage.og?.type) || "—"],
      ["og:url", `<span class="code">${esc(displayUrl(onpage.og?.url)) || "—"}</span>`],
      ["og:image", `<span class="code">${esc(displayUrl(onpage.og?.image)) || "—"}</span>`],
      ["og:site_name", esc(onpage.og?.siteName) || "—"]
    ])}
    <h3>X (Twitter) card</h3>
    ${kvTable([
      ["twitter:card", esc(onpage.twitter?.card) || "—"],
      ["twitter:title", esc(onpage.twitter?.title) || "—"],
      ["twitter:description", esc(onpage.twitter?.description) || "—"],
      ["twitter:image", `<span class="code">${esc(displayUrl(onpage.twitter?.image)) || "—"}</span>`],
      ["twitter:site", esc(onpage.twitter?.site) || "—"]
    ])}
  </section>

  <section id="headings">
    <h2>${esc(SECTION.headings)} (${fmtNum(headings.length)})</h2>
    <p class="muted">${[1, 2, 3, 4, 5, 6].map(l => `H${l}: ${fmtNum(headings.filter(h => h.level === l).length)}`).join(" · ")}</p>
    ${h1Status(headings)[1] !== "good" ? `<p>${tag(...h1Status(headings))}</p>` : ""}
    <div>${headings.map(h => `<div class="h-row" style="margin-left:${(h.level - 1) * 16}px"><span class="h-level">H${h.level}</span>${esc(h.text)}</div>`).join("")}</div>
  </section>

  <section id="content">
    <h2>${esc(SECTION.content)}</h2>
    ${kvTable([
      ["Words on the page (incl. menus and footer)", fmtNum(onpage.wordCount || 0)],
      onpage.mainContentWordCount != null
        ? [`Main content (${onpage.mainContentSelector || "detected"})`,
           `${fmtNum(onpage.mainContentWordCount)} <span class="muted">(${Math.round(onpage.mainContentWordCount / Math.max(onpage.wordCount || 0, 1) * 100)}% of all words)</span>`]
        : ["Main content", "<em>not detected</em>"],
      ["Text to HTML ratio", `${onpage.textRatio ?? 0}%`]
    ])}
  </section>

  <section id="links">
    <h2>${esc(SECTION.links)} (${fmtNum(onpage.links?.total ?? 0)})</h2>
    ${kvTable([
      ["Total", fmtNum(onpage.links?.total ?? 0)],
      ["Internal", fmtNum(onpage.links?.internal ?? 0)],
      ["External", fmtNum(onpage.links?.external ?? 0)],
      ["Nofollow", fmtNum(onpage.links?.nofollow ?? 0)],
      ["Empty href", fmtNum(onpage.links?.broken ?? 0)],
      ...(onpage.links?.byContext ? Object.entries(onpage.links.byContext).filter(([, v]) => v).map(([k, v]) => [k === "other" ? "Elsewhere" : `In the ${CONTEXT_NAME[k] || k}`, fmtNum(v)]) : [])
    ])}
  </section>

  <section id="images">
    <h2>${esc(SECTION.images)}</h2>
    ${(() => {
      const imgs = contentImages(onpage.images);
      if (!imgs.length) return "<p><em>No content images found. Images in the header, menu, sidebar and footer, SVGs, backgrounds and images under 200 px are left out.</em></p>";
      const missingAlt = imgs.filter(i => i.altMissing ?? !i.alt).length;
      const oversized = imgs.filter(i => i.oversized).length;
      const totalBytes = imgs.reduce((s, i) => s + (i.bytes || 0), 0);
      return `
        <p>${plural(imgs.length, "image")} · ${tag(`${fmtNum(missingAlt)} without alt`, missingAlt ? "warn" : "good")} ${tag(`${fmtNum(oversized)} over the size limit`, oversized ? "warn" : "good")} <span class="muted">${totalBytes ? `${fmtKB(totalBytes)} known` : "sizes not measured"}</span></p>
        ${imgs.slice(0, 100).map(i => {
          const thumb = reportThumb(i.src, url);
          return `
          <div class="img-row">
            ${thumb.html}
            <div><span class="code">${esc(imageLabel(i.src))}</span><br>${(i.altMissing ?? !i.alt) ? "<em>no alt attribute</em>" : i.alt ? `alt: ${pageText(i.alt)}` : "<span class=\"muted\">empty alt (decorative)</span>"}${thumb.note ? `<br><span class="muted">${esc(thumb.note)}</span>` : ""}</div>
            <div class="code" style="text-align:right">${i.naturalWidth ? `${i.naturalWidth}×${i.naturalHeight}` : "?"}<br>${i.bytes && !i.brokenLoad ? fmtKB(i.bytes) : "—"}</div>
          </div>`;
        }).join("")}
        ${imgs.length > 100 ? `<p class="muted">First 100 of ${fmtNum(imgs.length)} images.</p>` : ""}`;
    })()}
  </section>

  <section id="schema">
    <h2>${esc(SECTION.schema)} (${plural((onpage.schema || []).length, "block")})</h2>
    ${(onpage.schema || []).length === 0
      ? "<p><em>No JSON-LD structured data found.</em></p>"
      : (onpage.schema || []).map((s, i) => `
          <h3>${esc(s.type || "Unknown")} <span class="muted">#${i + 1}</span></h3>
          <section class="code-block" tabindex="0" aria-label="${esc(`JSON-LD #${i + 1}: ${s.type || "Unknown"}`)}"><pre>${esc(JSON.stringify(s.raw ?? s, null, 2))}</pre></section>`).join("")}
  </section>

  ${hreflangTags.length ? (() => {
    const issues = validateHreflang(hreflangTags, withoutTracking(url));
    return `
  <section id="hreflang">
    <h2>${esc(SECTION.hreflang)} (${fmtNum(hreflangTags.length)})</h2>
    ${issues.some(iss => iss.level !== "info") ? "" : `<p>${tag("All hreflang checks passed", "good")}</p>`}
    ${issues.map(iss => `<div class="issue">${tag(...HREFLANG_LEVEL[iss.level])} ${esc(iss.msg)}${iss.hint ? `<div class="hint">${esc(iss.hint)}</div>` : ""}</div>`).join("")}
    <table>
      <thead><tr><th>hreflang</th><th>URL</th></tr></thead>
      <tbody>${hreflangTags.map(h => `<tr><td class="lang">${esc(h.lang)}</td><td class="code">${esc(displayUrl(h.href))}</td></tr>`).join("")}</tbody>
    </table>
  </section>`;
  })() : ""}

  <section id="social">
    <h2>${esc(SECTION.social)}</h2>
    <div class="social">
      <div>
        <h3>Facebook, LinkedIn, Slack</h3>
        <div class="card">
          ${reportSocialImage(onpage.og?.image, url)}
          <div><span class="muted">${esc(hostname)}</span><br><strong>${pageText(onpage.og?.title || onpage.title, "<em>no title</em>")}</strong><br>${pageText(onpage.og?.description || onpage.description, "<em>no description</em>")}</div>
        </div>
      </div>
      <div>
        <h3>X (${esc(onpage.twitter?.card || "no card type")})</h3>
        <div class="card">
          ${reportSocialImage(onpage.twitter?.image || onpage.og?.image, url)}
          <div><span class="muted">${esc(hostname)}</span><br><strong>${pageText(onpage.twitter?.title || onpage.og?.title || onpage.title, "<em>no title</em>")}</strong></div>
        </div>
      </div>
    </div>
  </section>

  ${a11y}

  ${geo ? `
  <section id="ai">
    <h2>${esc(SECTION.ai)}: ${geo.score?.score ?? "—"}/100${(geo.aiAccess?.bots || []).some((b) => b.unchecked) ? ` <span class="muted">(${plural(geo.aiAccess.bots.filter((b) => b.unchecked).length, "bot")} not checked)</span>` : ""}</h2>
    ${geo.verdicts ? aiProductsSection(geo.verdicts) : ""}
    ${geo.aiAccess?.cloudflareManaged ? '<p class="hint">Cloudflare manages this robots.txt. Its AI Crawl Control may also block AI bots at the network level (HTTP 403 or 402), even ones allowed below.</p>' : ""}
    ${geo.robotsKnown === false ? '<p class="muted">robots.txt could not be read, so the bots below are unknown and the score does not count them.</p>' : ""}
    <p class="muted">${esc(AI_SCORE_NOTE)}</p>
    <h3>AI crawler access (robots.txt)</h3>
    <div class="bots">
      ${(geo.aiAccess?.bots || []).map(b => `<div>${tag(...botStatus(b, geo.robotsKnown !== false))} <strong>${esc(b.ua)}</strong> <span class="muted">${esc(b.vendor)}, ${BOT_KIND_LABEL[b.kind] || b.kind}</span></div>`).join("")}
    </div>
    <p class="muted">${esc(aiListCheckedLine())}</p>
    ${geo.prefs ? usagePrefsSection(geo.prefs) : ""}
    <h3>llms.txt</h3>
    <p>${geo.llmsTxt?.summary?.ok ? `${tag("found", "good")} /llms.txt${geo.llmsTxt.summary.size ? ` · ${fmtKB(geo.llmsTxt.summary.size)}` : ""}` : `${tag(...llmsStatus(geo.llmsTxt?.summary))} /llms.txt`}
      <span class="muted">Information only: Google says no special file is needed for AI features.</span></p>
    <h3>Trust signals (E-E-A-T)</h3>
    ${geoRows(geo.eeat, "missing")}
    ${datesReportHtml(onpage, PART_HELPERS, now)}
    <h3>Easy to quote</h3>
    ${geoRows(geo.citability, "low")}
  </section>` : ""}

  ${technical ? `
  <section id="technical">
    <h2>${esc(SECTION.technical)}</h2>
    ${kvTable([
      ["HTTP status", statusCell(technical)],
      // As in the popup: a turned-away answer's redirect, where it ended and its header are its own, with a note.
      ["Final URL", `<span class="code">${esc(displayUrl(technical.finalUrl))}</span>${technical.redirected ? awayNote : ""}`],
      ["Redirects", technical.redirected ? `${tag("this URL redirects", away ? "info" : "warn")}${awayNote}` : "none"],
      ["X-Robots-Tag", technical.headers?.["x-robots-tag"] ? `${esc(technical.headers["x-robots-tag"])}${awayNote}` : "not set"],
      // As in the popup's "Snippet and AI controls": the page's own rules for Copilot, dated.
      ...(() => {
        const copilot = copilotRow(copilotUse(onpage.robots, pageRobotsHeader(technical), technical.robotsTxt, now));
        return copilot ? [["Microsoft Copilot", `${copilot.status ? tag(...copilot.status) : ""}${copilot.notes.map((n) => `<div class="hint">${esc(n)}</div>`).join("")}`]] : [];
      })(),
      ...part("refreshRows"),
      ...part("missingPageRows")
    ])}
    <h3>Response headers</h3>
    ${kvTable(Object.entries(technical.headers || {}).map(([k, v]) => [k, `<span class="code">${esc(v)}</span>`]))}
    ${part("crawlerView")}
    <h3>robots.txt</h3>
    ${kvTable([
      ["Status", technical.robotsTxt?.ok ? tag("found", "good") : technical.robotsTxt?.status >= 400 && technical.robotsTxt.status < 500 && technical.robotsTxt.status !== 429 ? "none (everything allowed)" : tag(technical.robotsTxt?.status ? `HTTP ${technical.robotsTxt.status}` : "not reachable", "warn")],
      // allowed null: the rules were too many to check in time, so there is no verdict either way.
      ...[["This URL for Googlebot", technical.robotsTxt?.pathAllowed], ["This URL for Bingbot", technical.robotsTxt?.bingAllowed]].filter(([, v]) => v).map(([label, v]) => [label,
        v.allowed === null ? `${tag("not checked", "neutral")} <span class="muted">${esc(ROBOTS_NOT_CHECKED_NOTE)}</span>`
          : v.allowed ? tag("allowed", "good")
          : `${tag("blocked", "bad")} <span class="code">${esc(v.rule || "")}</span>`]),
      ["Sitemaps listed", fmtNum((technical.robotsTxt?.sitemaps || []).length)]
    ])}
    ${(technical.robotsTxt?.sitemaps || []).length ? `<ul class="code">${technical.robotsTxt.sitemaps.map(s => `<li>${esc(lineAsWritten(s))}</li>`).join("")}</ul>` : ""}
    <h3>Sitemap</h3>
    ${kvTable([
      [typeof technical.sitemap?.line === "string" ? technical.sitemap.line : technical.sitemap?.url ? (() => { try { return new URL(technical.sitemap.url).pathname; } catch { return "/sitemap.xml"; } })() : "/sitemap.xml",
        `${technical.sitemap?.ok ? `${tag("valid", "good")}${technical.sitemap.compressed ? " (compressed)" : ""}` : tag(technical.sitemap?.reason || "not found", technical.sitemap?.unchecked ? "neutral" : "warn")}${
          technical.sitemap?.host ? ` <span class="muted">on ${esc(readableHost(technical.sitemap.host))}</span>` : ""}${part("sitemapNote")}`],
      ...(technical.sitemap?.urlCount != null ? [["URLs listed", `${fmtNum(technical.sitemap.urlCount)}${technical.sitemap.isIndex ? " (sitemap index)" : ""}${technical.sitemap.truncated ? " (first 5 MB only)" : ""}`]] : [])
    ])}
    ${part("platform")}
  </section>` : ""}

  <section id="offpage">
    <h2>${esc(SECTION.offpage)}</h2>
    ${part("thisVisit")}
    ${offpage?.psi || offpage?.psiError ? `
      <h3>PageSpeed Insights: mobile</h3>
      ${offpage.psiError ? `<p>${tag("error", "bad")} ${esc(offpage.psiError)}</p>` : psiTable(offpage.psi?.mobile)}
      <h3>PageSpeed Insights: desktop</h3>
      ${offpage.psiError ? "" : psiTable(offpage.psi?.desktop)}`
      : `<p class="muted">PageSpeed Insights was not run before this export.</p>`}
    ${offpage?.dfsError ? `<h3>DataForSEO</h3><p>${tag("error", "bad")} ${esc(offpage.dfsError)}</p>`
      : offpage?.dfs ? `
      <h3>DataForSEO: domain overview</h3>
      ${kvTable([
        ["Organic keywords (whole site)", fmtNum(offpage.dfs.organicKeywords)],
        ["Estimated monthly organic visits", fmtNum(offpage.dfs.organicTraffic)],
        ["Market", `${esc(offpage.dfs.locationCode)} / ${esc(offpage.dfs.languageCode)}`]
      ])}
      <h3>Top keywords for this page</h3>
      ${(offpage.dfs.topKeywords || []).length === 0
        ? "<p><em>DataForSEO has no rankings for this exact URL in this market.</em></p>"
        : `<table><thead><tr><th>Keyword</th><th>Position</th><th>Volume</th><th>CPC</th></tr></thead><tbody>
            ${offpage.dfs.topKeywords.map(k => `<tr><td>${esc(k.keyword)}</td><td>${k.pos ? `#${k.pos}${k.isFeaturedSnippet ? " (featured snippet)" : ""}` : "—"}</td><td>${fmtNum(k.volume)}</td><td>${k.cpc != null ? "$" + Number(k.cpc).toFixed(2) : "—"}</td></tr>`).join("")}
          </tbody></table>`}`
      : `<p class="muted">No DataForSEO lookup was run before this export.</p>`}
  </section>

  <footer>Made with <a href="${esc(storeLink || REPO_URL)}">Needle</a>${version ? ` ${esc(version)}` : ""}, a free and open-source SEO audit extension · ${esc(dateText)}</footer>
</main>
</body>
</html>`.replace(/^[ \t]+$/gm, "");
}
