// The list of pages in Compare ("Many pages of one site"), as HTML; lib/url-list.js builds the result. Pure, as
// every lib/views/ module: addresses and page texts come from servers, so each is escaped here, and popup.js
// draws the card with one rerender call. Status is a word with a symbol (tag), never colour alone; a cell
// with nothing to judge says so as information.
import { escapeHtml, tag, displayUrl, plural, skipButton } from "../popup-helpers.js";
import { SEV_KIND } from "../labels.js";
import { readableHost } from "../idn.js";
import { isSafeHttpUrl } from "../url-safety.js";
import { crossPageIssues, listVerdict, listSummary, stopNotice, rowCells } from "../url-list.js";

/** Text from a server, escaped, in its own direction. */
const bdi = (t) => `<bdi>${escapeHtml(t)}</bdi>`;
const cell = ([text, kind]) => tag(text, kind);
const SEVERITY = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

/** A page's address as the list shows it: the path on the list's host, else the whole address. */
function pathOf(url, host) {
  try {
    const u = new URL(url);
    return displayUrl(u.host === host ? `${u.pathname}${u.search}` : url);
  } catch { return String(url ?? ""); }
}

/** The pages a problem is on, as a list of their paths. */
const pageList = (urls, host) => `<ul class="plain-list mono">${urls.map((u) => `<li class="wrap-anywhere">${bdi(pathOf(u, host))}</li>`).join("")}</ul>`;

/** One line of "Across pages": what, how bad, how many pages; the pages behind a disclosure. */
function summaryLine(line, host) {
  const pages = line.groups ? `${plural(line.count, "group")}` : plural(line.count, "page");
  const body = line.groups
    ? line.groups.map((g) => `<p class="wrap-anywhere">${bdi(g.text)}</p>${pageList(g.urls, host)}`).join("")
    : pageList(line.urls, host);
  return `<li><details>
      <summary>${tag(SEVERITY[line.severity], SEV_KIND[line.severity])} ${escapeHtml(line.label)} <span class="muted">· ${escapeHtml(pages)}</span></summary>
      ${body}
    </details></li>`;
}

/** Checked {date, time}, in the reader's own format. */
const checkedAt = (ms) => {
  const d = new Date(ms || Date.now());
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}, ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}`;
};

/**
 * The card.
 * @param {{rows: Object[], siteFindings: Object[], stopped: Object|null, checkedAt: number}} result
 * @param {{host: string}} opts - the list's host (parseUrlList's)
 * @returns {string} HTML
 */
export function urlListHtml(result, { host }) {
  const rows = result.rows || [];
  const cross = crossPageIssues(rows);
  const verdict = listVerdict(result, cross);
  const notice = stopNotice(result, host);
  const summary = listSummary(result, cross);
  const name = readableHost(host);

  const across = [];
  if (summary.lines.length) across.push(`<ul class="plain-list list-across">${summary.lines.map((l) => summaryLine(l, host)).join("")}</ul>`);
  if (cross.lowText.length) {
    across.push(`<details><summary>${tag("Information", "info")} Little text in the server HTML <span class="muted">· ${escapeHtml(plural(cross.lowText.length, "page"))}</span></summary>
      <p class="muted">Title, description, headings, canonical and og:image aren't judged on these pages: JavaScript probably adds them.</p>${pageList(cross.lowText, host)}</details>`);
  }
  if (cross.notLoaded.length) {
    across.push(`<details><summary>${tag("Information", "info")} Didn't load <span class="muted">· ${escapeHtml(plural(cross.notLoaded.length, "page"))}</span></summary>
      <p class="muted">No answer in time, a refusal or a bot check: these checks didn't run on them. Their status below says which.</p>${pageList(cross.notLoaded.map((p) => p.url), host)}</details>`);
  }
  if (!summary.lines.length && !cross.lowText.length && !cross.notLoaded.length) across.push('<p class="muted">Nothing these checks flag on several pages.</p>');
  const site = summary.site.length
    ? `<h4>Site</h4><ul class="plain-list">${summary.site.map((f) => `<li class="wrap-anywhere">${tag(SEVERITY[f.severity], SEV_KIND[f.severity])} ${bdi(f.title)} <span class="muted">(${bdi(readableHost(new URL(f.origin).host))})</span><div class="muted">${escapeHtml(f.fix)}</div></li>`).join("")}</ul>`
    : "";

  const head = ["Page", "Status", "Indexable", "Title", "Description", "H1", "Problems"];
  const body = rows.map((r) => {
    const c = rowCells(r, cross);
    const path = bdi(pathOf(r.url, host));
    const page = isSafeHttpUrl(r.url) ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer" data-list-page>${path}</a>` : path;
    return `<tr><th scope="row" class="wrap-anywhere">${page}</th>${[c.status, c.indexable, c.title, c.description, c.h1, c.problems].map((x) => `<td>${cell(x)}</td>`).join("")}</tr>`;
  }).join("");

  return `<div class="card" id="list-card">
      <h2 id="list-result-h" tabindex="-1" data-focus-fallback>${escapeHtml(`${plural(rows.length, "page")} on ${name}`)}</h2>
      ${notice ? `<div class="notice"><strong>${escapeHtml(notice)}</strong></div>` : ""}
      <p class="verdict-counts">${tag(verdict.text, verdict.kind)}</p>
      ${verdict.note ? `<p class="muted">${escapeHtml(verdict.note)}</p>` : ""}
      <p class="muted">Server HTML, without JavaScript. Google runs JavaScript later, so a page that builds its content with JavaScript can show problems here that Google doesn't see. Open a page for its full audit.</p>
      <p class="muted">Checked ${escapeHtml(checkedAt(result.checkedAt))}</p>
      <section aria-labelledby="list-across-h">
        <h3 id="list-across-h">Across pages</h3>
        ${across.join("")}
        ${site}
      </section>
      <section aria-labelledby="list-pages-h">
        <h3 id="list-pages-h">Pages</h3>
        ${skipButton(rows.length, "pages", "list-pages")}
        <div class="list-scroll" id="list-pages" role="region" tabindex="0" aria-labelledby="list-pages-h">
          <table class="list-table">
            <thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
            <tbody>${body}</tbody>
          </table>
        </div>
      </section>
      <div class="actions">
        <button type="button" class="secondary-btn" data-copy-fn="listCsv">Copy CSV</button>
        <button type="button" class="secondary-btn" data-copy-fn="listMd">Copy Markdown</button>
        <button type="button" class="secondary-btn" id="list-download-csv">Download CSV</button>
        <button type="button" class="secondary-btn" id="list-download-md">Download Markdown</button>
      </div>
    </div>`;
}

/**
 * While the list runs: the loading line (a status region), the progress as plain text, and Stop.
 * @param {number} total
 * @param {string} loadingHtml - popup.js's loading() with urlListLoadingText
 * @returns {string} HTML
 */
export function urlListRunningHtml(total, loadingHtml) {
  return `<div class="card">
      ${loadingHtml}
      <p id="list-progress">0 of ${escapeHtml(String(total))}</p>
      <p class="muted">Keep Needle open until it finishes.</p>
      <div class="actions"><button type="button" class="secondary-btn" id="stop-list">Stop</button></div>
    </div>`;
}

/** The loading line's text. */
export function urlListLoadingText(total, host) {
  return `Checking ${plural(total, "page")} on ${readableHost(host)}…`;
}
