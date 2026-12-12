// "Core Web Vitals from this visit" (N1): the first card of Speed & keywords, and the report's This visit part
// (REPORT_PARTS.thisVisit), from lib/vitals.js's summary. Pure, as every lib/views/ module: ids, classes, the
// largest text, file names and the first page's path come from the page, so each is escaped here (through
// this module's escapeHtml, so tests/popup-hostile-page-proof.test.js breaks it here too). Status is a word
// with a symbol (tag), never colour alone. A crosshair only where Needle can point at the element.
import { escapeHtml, tag, row, plural, nameBit } from "../popup-helpers.js";
import { ICON } from "./icons.js";
import { summariseVitals, vitalsHints, VITALS_UNSUPPORTED } from "../vitals.js";
import { DEFAULT_IMAGE_RULES } from "../image-rules.js";

const VITALS_TITLE = "Core Web Vitals from this visit";
const LCP_LABEL = "Largest Contentful Paint (LCP)";
const CLS_LABEL = "Cumulative Layout Shift (CLS)";
const NOT_MEASURED = "Not measured before this export.";

/** Page text, escaped, in its own direction. */
const bdi = (t) => `<bdi>${escapeHtml(t)}</bdi>`;

/** A crosshair: HIGHLIGHT kind "vital" finds the element by its place in the last reading, checked by its description. */
const locate = (m, name, title) => `<button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify({ kind: "vital", index: m.index, desc: m.desc }))}" aria-label="${escapeHtml(name)}" title="${escapeHtml(title)}">${ICON.locate}</button>`;

/** The words after a value: what the largest element is, or what moved. Shared by the card and the report. */
function lcpLine(lcp) {
  if (lcp.element) return { label: lcp.element.label, where: lcp.element.index >= 0 ? lcp.element : null };
  if (lcp.why === "none") return { text: "Chrome reported no largest element for this page yet." };
  return null;
}
function clsLines(cls) {
  if (cls.text == null) return { lines: [] };
  if (cls.nothing) return { lines: ["Nothing moved."] };
  if (cls.recentOnly) return { lines: ["Something moved only right after a click, tap or key press, which CLS leaves out."] };
  const lines = [];
  // With elements past Needle's limit, the named ones are only some of those that moved.
  const of = cls.unlisted ? "of more than " : "of ";
  if (cls.moved.length) lines.push(`Moved most: ${cls.unlisted || cls.movedTotal > cls.moved.length ? `${cls.moved.length} ${of}${plural(cls.movedTotal, "element")}` : plural(cls.movedTotal, "element")}`);
  // No count for sources without an element: Chrome gives one for each shift, so one component that moved
  // three times would read as three elements.
  const after = [
    cls.unnamed ? "Some of the movement came from elements Needle can't show: inside a component, or gone from the page." : "",
    cls.unlisted ? "Some moved elements aren't named: Needle names at most 60 elements in one reading." : ""
  ].filter(Boolean);
  return { lines, moved: cls.moved, after };
}

/**
 * The card's result: the notes, LCP and CLS with their words, the largest element and what moved (each
 * with a crosshair), the hints, and the line on what one visit can tell.
 * @param {ReturnType<typeof summariseVitals>} summary
 * @param {{maxKB?: number}} [rules] - the image size limit from Settings
 * @returns {string} HTML
 */
export function vitalsHtml(summary, { maxKB = DEFAULT_IMAGE_RULES.maxKB } = {}) {
  if (summary?.state === "unsupported") return `<p class="muted">${escapeHtml(VITALS_UNSUPPORTED)}</p>`;
  if (summary?.state !== "ok") return "";
  const { lcp, cls, notes } = summary;
  const value = (m) => (m.text ? `${escapeHtml(m.text)} ${tag(...m.status)}` : tag(...m.status));

  const line = lcpLine(lcp);
  const lcpMore = !line ? "" : line.label
    ? `<div>Largest element: ${bdi(line.label)}${line.where ? ` ${locate(line.where, "Show the largest element on the page", "Show the largest element on the page")}` : ""}</div>`
    : `<div class="muted">${escapeHtml(line.text)}</div>`;
  const hints = vitalsHints(summary, { maxKB }).map((h) => `<div class="hint">${escapeHtml(h.text)}</div>`).join(" ");

  const c = clsLines(cls);
  const moved = c.moved?.length ? `<ul class="plain-list">${c.moved.map((m) => `<li><span class="mono">${bdi(m.desc || "element")}</span> ${
    locate(m, `Show this moved element on the page: ${nameBit(m.desc || "element")}`, "Show this moved element on the page")}</li>`).join("")}</ul>` : "";
  const clsMore = [...c.lines.map((l) => `<div>${escapeHtml(l)}</div>`), moved, ...(c.after || []).map((l) => `<div class="muted">${escapeHtml(l)}</div>`)].filter(Boolean).join(" ");

  // wrap-anywhere: the softNav note holds the first page's path, up to 300 characters without a break.
  return `${notes.map((n) => `<p class="muted wrap-anywhere">${escapeHtml(n.text)}</p>`).join("")}
    ${row(LCP_LABEL, [value(lcp), lcpMore, hints].filter(Boolean).join(" "))}
    ${row(CLS_LABEL, [value(cls), clsMore].filter(Boolean).join(" "))}
    <p class="muted">One visit on one device can differ a lot from what real visitors get.</p>`;
}

/**
 * The report's This visit part, first in Speed & keywords: the same rows as the card, with the time of the
 * reading (not of the export). input.vitals is {at, reply, maxKB?}, or null when nothing was read.
 * @param {{vitals?: {at: number, reply: unknown, maxKB?: number}|null}} input
 * @param {{esc: Function, tag: Function, kvTable: Function}} helpers - the report's own
 * @returns {string} HTML
 */
export function thisVisitReport(input, { esc, tag: reportTag, kvTable }) {
  const head = `<h3>${esc(VITALS_TITLE)}</h3>`;
  const v = input?.vitals;
  const summary = v ? summariseVitals(v.reply) : null;
  if (summary?.state === "unsupported") return `${head}\n<p>${esc(VITALS_UNSUPPORTED)}</p>`;
  if (summary?.state !== "ok") return `${head}\n<p class="muted">${esc(NOT_MEASURED)}</p>`;
  const { lcp, cls, notes } = summary;
  const value = (m) => (m.text ? `${esc(m.text)} ${reportTag(m.status[0], m.status[1])}` : reportTag(m.status[0], m.status[1]));

  const line = lcpLine(lcp);
  const lcpMore = !line ? "" : line.label ? `Largest element: ${esc(line.label)}` : esc(line.text);
  const hints = vitalsHints(summary, { maxKB: v.maxKB ?? DEFAULT_IMAGE_RULES.maxKB }).map((h) => `<div>${esc(h.text)}</div>`).join(" ");
  const c = clsLines(cls);
  const clsMore = [...c.lines.map((l) => `<div>${esc(l)}</div>`), c.moved?.length ? `<ul>${c.moved.map((m) => `<li>${esc(m.desc || "element")}</li>`).join("")}</ul>` : "", ...(c.after || []).map((l) => `<div>${esc(l)}</div>`)].filter(Boolean).join(" ");
  const at = typeof v.at === "number" && Number.isFinite(v.at) ? new Date(v.at) : null;
  const when = at ? `on ${at.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}` : "during this visit";

  return `${head}
    ${notes.map((n) => `<p class="muted">${esc(n.text)}</p>`).join("")}
    ${kvTable([[LCP_LABEL, [value(lcp), lcpMore, hints].filter(Boolean).join(" ")], [CLS_LABEL, [value(cls), clsMore].filter(Boolean).join(" ")]])}
    <p class="muted">${esc(`Measured by Chrome ${when}: this visit, on this device, not the real-user data Google uses.`)}</p>`;
}
