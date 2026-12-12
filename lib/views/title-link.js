// "Title in Google" (X10): the fold under the Google preview in the On-page tab, and its row in the report.
// Pure functions of plain data, as every lib/views/ module. The title, the H1, og:title, the site name and
// the other pages' addresses are page text: each is escaped here, and shown in <bdi> in the popup.
// lib/title-link.js builds the model.
import { escapeHtml, tag, row, pageText, plural, fmtNum, displayUrl } from "../popup-helpers.js";

const TITLE_LINK_GUIDE = "https://developers.google.com/search/docs/appearance/title-link";
const MICROSOFT_AI_ANSWERS = "https://about.ads.microsoft.com/en/blog/post/october-2025/optimizing-your-content-for-inclusion-in-ai-search-answers";
/** Pages listed under "Show them"; the rest are counted. */
const PAGES_SHOWN = 20;

/** What Needle can't check of the issues Google names; the duplication of the site name only without a declared site name. */
const notChecked = (m) => (m.siteNameKnown
  ? "Not checked: whether the title is out of date, inaccurate, or in another language or writing system than the page. Google names these causes too."
  : "Not checked: whether the title is out of date, inaccurate, or in another language or writing system than the page, and whether it repeats the site name (the page declares none). Google names these causes too.");
const AGREEMENT_HINT = "Microsoft advises a title, H1 and description that agree, for AI search answers.";

/** The verdict: [tag word, tag kind, sentence]. */
const verdict = (m) => (m.rewrite
  ? ["may be rewritten", "warn", "Google may show a different title for this page."]
  : ["no known cause", "good", "None of the causes for which Google writes its own title were found."]);

/** A sentence with its page-text quote ("…") in <bdi>; the rest escaped. */
function withQuote(text, quote) {
  const at = quote ? text.indexOf(`"${quote}"`) : -1;
  if (at < 0) return escapeHtml(text);
  return `${escapeHtml(text.slice(0, at + 1))}${pageText(quote)}${escapeHtml(text.slice(at + 1 + quote.length))}`;
}

/** Each listed item: its sentence, then its source in brackets. */
const itemHtml = (x) => `<li>${withQuote(x.text, x.quote)} <span class="muted">(${escapeHtml(x.label)})</span></li>`;

/** The notes under the verdict: Google's duplication of the site name, information only. */
const notesOf = (m) => m.notes || [];

/** An address of another page as its path and query, as people read it. */
function pathOf(address) {
  try {
    const u = new URL(address);
    return displayUrl(`${u.pathname}${u.search}`);
  } catch {
    return displayUrl(address);
  }
}

/** What the same-title row says when it compared nothing, or "" when it did. */
function sameTitleState(s) {
  if (!s) return "not checked";
  if (s.unchecked === "waiting") return "waiting for the server check";
  if (s.unchecked === "reading") return "reading your earlier audits…";
  if (s.unchecked === "failed") return "not checked: the server check failed";
  if (s.unchecked === "unreadable") return "not checked: Needle couldn't read your earlier audits";
  if (s.unchecked) return "not checked";
  if (s.skipped === "canonical") return "not checked: this page's canonical points to another URL";
  const same = s.same?.length || 0;
  if (!same && (s.audited || 0) < 2) return `not checked yet: audit at least 2 other pages of this site first (${fmtNum(s.audited || 0)} so far)`;
  return "";
}

/**
 * The same-title row's words: a state, or [text before the host, the host, text after it] with a count's tag.
 * The host is page-derived (an IDN can be right-to-left): the popup shows it in <bdi>.
 * @returns {{state: string, words?: [string, string, string], count?: [string, string], paths?: string[]}}
 */
function sameTitleWords(m) {
  const s = m.sameTitle;
  const state = sameTitleState(s);
  if (state) return { state };
  const after = " in the last 90 days";
  const same = s.same.length;
  if (!same) return { state: "", words: [`none of the ${fmtNum(s.audited)} other pages you audited on `, m.host, after] };
  return { state: "", count: [plural(same, "other page"), same >= 2 ? "warn" : "info"], words: [` of the ${fmtNum(s.audited)} you audited on `, m.host, after], paths: s.same.map(pathOf) };
}
/** The row's words as HTML: escaped, with the host in <bdi>. */
const sameWordsHtml = ([before, host, after]) => `${escapeHtml(before)}${pageText(host)}${escapeHtml(after)}`;

/** The agreement row's words: [tag word, tag kind] or null, then the text after it. */
function agreementWords(a) {
  if (a.status === "agree") return { tag: ["agree", "good"], lead: " shared words: ", words: a.shared };
  if (a.status === "different") return { tag: ["different words", "info"], lead: ` ${a.reason}`, words: [] };
  return { tag: null, lead: `not checked: ${a.reason}`, words: [] };
}

/**
 * The fold under the Google preview: the verdict first, the causes and best practices with their
 * sources, the text Google may use instead, the same-title and agreement rows, and what isn't checked.
 * @param {ReturnType<import("../title-link.js").titleRewriteRisk>} m
 * @param {{open?: boolean, sameOpen?: boolean, externalIcon?: string}} [opts] - open: the fold itself;
 *   sameOpen: the reader had "Show them" open; externalIcon: the popup's "opens in a new tab" icon (fixed SVG)
 * @returns {string} HTML; "" without a model
 */
export function titleLinkHtml(m, { open = false, sameOpen = false, externalIcon = "" } = {}) {
  if (!m) return "";
  const [word, kind, sentence] = verdict(m);
  const finding = m.causes.some((c) => c.finding);
  const same = sameTitleWords(m);
  const shown = (same.paths || []).slice(0, PAGES_SHOWN);
  const more = (same.paths || []).length - shown.length;
  const sameHtml = same.state ? `<span class="muted">${escapeHtml(same.state)}</span>`
    : !same.count ? sameWordsHtml(same.words)
    : `${tag(...same.count)}${sameWordsHtml(same.words)}
        <details class="sub" id="title-link-same" data-fid="title-link-same"${sameOpen ? " open" : ""}><summary id="title-link-same-summary">Show them</summary>
          <ul class="plain-list mono">${shown.map((p) => `<li>${pageText(p)}</li>`).join("")}</ul>${more > 0 ? `<p class="muted">…and ${fmtNum(more)} more</p>` : ""}
        </details>`;
  const a = agreementWords(m.agreement);
  const agreeHtml = a.tag ? `${tag(...a.tag)}${escapeHtml(a.lead)}${a.words.map((w) => pageText(w)).join(", ")}` : `<span class="muted">${escapeHtml(a.lead)}</span>`;
  const link = (id, href, text) => `<a id="${id}" href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)} ${externalIcon}</a>`;
  return `<details class="sub title-link" id="title-link" data-fid="title-link"${finding ? ' data-finding="1"' : ""}${open ? " open" : ""}>
        <summary id="title-link-summary" data-focus-fallback>Title in Google ${tag(word, kind)}</summary>
        <p>${escapeHtml(sentence)}</p>
        ${m.causes.length ? `<ul class="plain-list title-causes">${m.causes.map(itemHtml).join("")}</ul>` : ""}
        ${m.rewrite && m.candidates.length ? `<p class="title-candidates wrap-anywhere">If Google rewrites it, it may use text such as: ${m.candidates.map((c) => `${escapeHtml(c.label)} "${pageText(c.text)}"`).join(" · ")}</p>` : ""}
        ${m.practices.length ? `<ul class="plain-list title-practices">${m.practices.map(itemHtml).join("")}</ul>` : ""}
        ${notesOf(m).length ? `<ul class="plain-list title-notes">${notesOf(m).map(itemHtml).join("")}</ul>` : ""}
        ${row("Same title on other pages", sameHtml)}
        ${row("Title, H1 and description", agreeHtml)}
        <p class="muted title-agreement-hint">${escapeHtml(AGREEMENT_HINT)} ${link("title-link-ms", MICROSOFT_AI_ANSWERS, "Microsoft's advice")}</p>
        <p class="muted title-not-checked">${escapeHtml(notChecked(m))}</p>
        <p>${link("title-link-guide", TITLE_LINK_GUIDE, "Google's title link guide")}</p>
      </details>`;
}

/**
 * The report's "Title in Google" row in the meta table, after Description: the same words as the popup. The
 * other pages with the same title are a count only: their addresses come from the reader's earlier audits
 * (a preview link's query, say), and a report is sent on.
 * @param {{titleLink?: Object|null}} input - buildHtmlReport's input
 * @param {{esc: (s: string) => string, tag: (text: string, kind: string) => string}} helpers - the report's own
 * @returns {Array<[string, string]>}
 */
export function titleLinkReportRows(input, { esc, tag: reportTag }) {
  const m = input?.titleLink;
  if (!m) return [];
  const [word, kind, sentence] = verdict(m);
  const items = [...m.causes, ...m.practices, ...notesOf(m)].map((x) => `<li>${esc(x.text)} (${esc(x.label)})</li>`).join("");
  const candidates = m.rewrite && m.candidates.length
    ? `<div>If Google rewrites it, it may use text such as: ${m.candidates.map((c) => `${esc(c.label)} "${esc(c.text)}"`).join(" · ")}</div>` : "";
  const same = sameTitleWords(m);
  const [before, host, after] = same.words || [];
  const sameText = same.state ? esc(same.state) : `${same.count ? reportTag(...same.count) : ""}${esc(before)}${pageText(host)}${esc(after)}`;
  const a = agreementWords(m.agreement);
  const agreeText = `${a.tag ? reportTag(...a.tag) : ""}${esc(a.lead)}${esc(a.words.join(", "))}`;
  return [["Title in Google", `${reportTag(word, kind)} ${esc(sentence)}${items ? `<ul>${items}</ul>` : ""}${candidates}
      <div>Same title on other pages: ${sameText}</div>
      <div>Title, H1 and description: ${agreeText}</div>`]];
}
