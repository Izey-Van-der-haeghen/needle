// "Copy prompt" for one finding (X20, notes/design-1.1.0/serp-writers.md section 5): a ready prompt for an
// AI assistant to help with that one fix, for the ten findings where a draft helps most. The task and the
// rules are Needle's own words and sit outside the fence; the page's text and Needle's finding (which
// quotes the page) sit inside it (fenceData, with a new nonce for every copy).
import { SEVERITY_LABEL } from "./findings.js";
import { fenceData, dataRule, newNonce, promptLang } from "./ai-prompt.js";
import { SNIPPET } from "./snippet.js";
import { CONTEXT_NAME } from "./labels.js";
import { inlineImageLabel } from "./popup-helpers.js";
import { nameImages } from "./a11y.js";

/** The task per finding ID; the numbers are the ones the findings use (lib/findings.js, lib/snippet.js). */
export const PROMPT_TASKS = Object.freeze({
  "desc-long": "Shorten this meta description to 120–155 characters, with the key message in the first 120. Give 3 options.",
  "desc-missing": "Write 3 options for this page's meta description, each 120–155 characters, saying what a reader gets on the page.",
  "desc-short": "Write 3 longer options for this meta description, of 120–155 characters.",
  "h1-missing": "Suggest 3 options for this page's main heading (H1): short, and naming the page's main topic.",
  "img-alt": "Draft an alt text for each image listed below. You can't see the images: base each draft on its file name and the page's title and headings, and mark every draft \"check against the image\". Use an empty alt (alt=\"\") for images that are pure decoration. An image listed as in a link or button with no text needs an alt that says where the link goes or what the button does, never an empty alt. When a line says it is one of several images there, one such alt is enough and the others can be empty.",
  "thin": "List what a visitor to this page may still need to decide or act, as an outline of sections to add. Don't write facts about the business; mark anything that needs the owner's input.",
  "title-long": `Shorten this page's title. Give 3 options of about 50–60 characters (at most about ${SNIPPET.titleIdealPx} pixels wide, Needle's measure for a desktop result), with the most important words first.`,
  "title-missing": `Write 3 options for this page's title: each about 50–60 characters (at most about ${SNIPPET.titleIdealPx} pixels wide, Needle's measure for a desktop result), the main topic first, the site name once at the end if it fits.`,
  "title-rewrite": "Write 3 options for this page's title that match its main heading and topic, with the site name at most once and no part missing.",
  "title-short": "Write 3 longer options for this page's title, of about 50–60 characters: add the topic and what makes the page useful."
});

/** At most this many code points per page value, in the whole prompt, images listed, headings shown. */
const FIELD_MAX = 300;
const PROMPT_MAX = 12_000;
const IMAGES_MAX = 20;
const DETAILS_MAX = 5;
const OUTLINE_MAX = 15;
const THIN_OUTLINE_MAX = 40;
const DESC_TEXT_MAX = 1200;
const THIN_TEXT_MAX = 2000;
const CUT = "(cut)";

/**
 * Whether a finding ID has a prompt.
 * @param {string} id
 * @returns {boolean}
 */
export function hasPrompt(id) {
  return typeof id === "string" && Object.hasOwn(PROMPT_TASKS, id);
}

/** The prompts that carry the page's main text (serp-writers.md 5.2). */
const MAIN_TEXT_IDS = new Set(["desc-long", "desc-missing", "desc-short", "thin"]);

/**
 * Whether a finding's prompt carries the page's main text, which the popup reads only on request: it
 * starts reading when the reader opens that finding's Why and how, so the text is there for the copy.
 * @param {string} id
 * @returns {boolean}
 */
export function promptUsesMainText(id) {
  return MAIN_TEXT_IDS.has(id);
}

/**
 * Whether "Copy prompt" can be offered for this finding: it has a prompt, and the data the prompt needs
 * is there (img-alt: at least one of its images in the page data). No button rather than a hollow prompt.
 * @param {Object|null} finding - from collectFindings
 * @param {Object|null} onpage - ANALYZE_ONPAGE result
 * @returns {boolean}
 */
export function canPrompt(finding, onpage) {
  if (!finding || !onpage || !hasPrompt(finding.id)) return false;
  return finding.id !== "img-alt" || altImages(finding, onpage).length > 0;
}

/**
 * The prompt for one finding, or null when canPrompt says no.
 * @param {{finding: Object, onpage: Object, mainText?: string|null, nonce?: string}} input
 *   mainText: the main text when the popup has read it (null: not read, and the prompt says so)
 * @returns {string|null}
 */
export function buildFindingPrompt({ finding, onpage: d, mainText = null, nonce = newNonce() }) {
  if (!canPrompt(finding, d)) return null;
  const lang = promptLang(d.lang);
  const head = [
    "You are helping fix one problem on a web page, found by the Needle browser extension.",
    "",
    `Task: ${PROMPT_TASKS[finding.id]}`,
    `- Write in ${lang ? `the page's own language (${lang})` : "the language of the page data below"}.`,
    "- Don't invent facts, prices, names or claims that aren't in the page data.",
    `- ${dataRule(nonce, "finding")}`,
    ""
  ].join("\n");
  const headings = (d.headings || []).filter((h) => !h.hidden);
  const h1s = headings.filter((h) => h.level === 1).slice(0, 5);
  const data = [
    `Problem: ${field(finding.title)} (${SEVERITY_LABEL[finding.severity] || field(finding.severity)}, ${field(finding.area)})`,
    `Why it matters: ${field(finding.why)}`,
    `Needle's suggested fix: ${field(finding.fix)}`,
    ...details(finding),
    "",
    `URL: ${field(d.url)}`,
    "",
    "Elements as Needle read them (rebuilt, not the page's source):",
    `Title: ${d.title ? `<title>${field(d.title)}</title>` : "(none)"}`,
    `Meta description: ${d.description ? `<meta name="description" content="${field(d.description)}">` : "(none)"}`,
    ...(h1s.length ? h1s.map((h) => `H1: <h1>${field(h.text)}</h1>`) : ["H1: (none)"]),
    ...detailLines(finding, d, headings, mainText)
  ].join("\n");
  // The whole prompt stays within PROMPT_MAX: the data is cut at the end, and says so. fenceData never
  // makes a text longer.
  const room = PROMPT_MAX - length(head) - 1 - length(fenceData("", nonce));
  const fitted = length(data) > room ? `${take(data, room - CUT.length - 1)}\n${CUT}` : data;
  return `${head}\n${fenceData(fitted, nonce)}`;
}

/** The finding's examples, at most 5, one line each: title-rewrite names its causes there. img-alt's are
 *  its images, listed with their sizes and places further on. */
function details(finding) {
  const examples = finding.id === "img-alt" ? [] : (finding.examples || []).slice(0, DETAILS_MAX);
  return examples.length ? ["Details:", ...examples.map((e) => `- ${field(e)}`)] : [];
}

/** What each prompt adds to the page's title, description and H1 (serp-writers.md 5.2). */
function detailLines(finding, d, headings, mainText) {
  const id = finding.id;
  if (id.startsWith("title-")) {
    return [
      `og:title: ${d.og?.title ? `<meta property="og:title" content="${field(d.og.title)}">` : "(none)"}`,
      `og:site_name: ${d.og?.siteName ? `<meta property="og:site_name" content="${field(d.og.siteName)}">` : "(none)"}`,
      "", `Headings (the first ${OUTLINE_MAX}, as an outline):`, ...outline(headings, OUTLINE_MAX)
    ];
  }
  if (id.startsWith("desc-")) {
    return ["", `Headings (the first ${OUTLINE_MAX}, as an outline):`, ...outline(headings, OUTLINE_MAX),
      "", `Main text (the first ${DESC_TEXT_MAX.toLocaleString("en")} characters):`, excerpt(mainText, DESC_TEXT_MAX)];
  }
  if (id === "h1-missing") {
    return ["", `H2 headings (the first ${OUTLINE_MAX}):`, ...outline(headings.filter((h) => h.level === 2), OUTLINE_MAX)];
  }
  if (id === "img-alt") {
    const images = altImages(finding, d);
    const names = nameImages(d);
    // The task names the title and the headings: the outline comes after the images, so a cut takes it first.
    return ["", `Images without an alt attribute (at most ${IMAGES_MAX}):`, ...images.slice(0, IMAGES_MAX).map((i) => imageLine(i, names.get(i.domIndex))),
      ...(images.length > IMAGES_MAX ? [`…and ${images.length - IMAGES_MAX} more ${CUT}`] : []),
      "", `Headings (the first ${OUTLINE_MAX}, as an outline):`, ...outline(headings, OUTLINE_MAX)];
  }
  if (id === "thin") {
    return ["", `Words in the main content: ${Number(d.mainContentWordCount ?? d.wordCount) || 0}`,
      "", `Headings (the first ${THIN_OUTLINE_MAX}, as an outline):`, ...outline(headings, THIN_OUTLINE_MAX),
      "", `Main text (the first ${THIN_TEXT_MAX.toLocaleString("en")} characters):`, excerpt(mainText, THIN_TEXT_MAX)];
  }
  return [];
}

/** The finding's images, from the page data: its targets matched by domIndex, in the finding's order. */
function altImages(finding, d) {
  const byIndex = new Map((d.images || []).map((i) => [i.domIndex, i]));
  return (finding.targets || []).filter((t) => t?.kind === "image").map((t) => byIndex.get(t.index)).filter(Boolean);
}

/**
 * `<img src="…"> file photo.jpg, shown 400×300 px, in the main content`, rebuilt from what Needle read. An image
 * that is all a link or button holds says so (lib/a11y.js nameImages): its alt is that link's or button's name,
 * shared with the others when it is one of several.
 * @param {Object} i - the image as content.js read it
 * @param {{kind: "link"|"button", href: string, several?: boolean}} [name]
 */
function imageLine(i, name) {
  const src = String(i.src ?? "");
  const w = Math.round(Number(i.displayedWidth));
  const h = Math.round(Number(i.displayedHeight));
  const size = w > 0 && h > 0 ? `, shown ${w}×${h} px` : "";
  const where = Object.hasOwn(CONTEXT_NAME, i.context) && i.context !== "other" ? `, in the ${CONTEXT_NAME[i.context]}` : "";
  const one = name?.several ? "one of several images in" : "in";
  const inName = !name ? "" : name.kind === "button" ? `, ${one} a button with no text` : `, ${one} a link${name.href ? ` to ${field(name.href)}` : ""} with no text`;
  // The type in a data: address is page text too: capped like every other field.
  if (/^data:/i.test(src)) return `${field(inlineImageLabel(src.slice(0, 2_000_000)))}${size}${where}${inName}`;
  const fname = fileName(src);
  return `<img src="${field(src)}">${fname ? ` file ${field(fname, 100)}` : ""}${size}${where}${inName}`;
}

/** The last part of an image address's path, decoded: what the file is called. */
function fileName(src) {
  try {
    const last = new URL(src.slice(0, 4000)).pathname.split("/").filter(Boolean).pop() || "";
    try { return decodeURIComponent(last); } catch { return last; }
  } catch {
    return "";
  }
}

/** Headings as an indented outline ("  H2 Prices"), at most n. */
function outline(headings, n) {
  if (!headings.length) return ["(no headings)"];
  return headings.slice(0, n).map((h) => `${"  ".repeat(Math.max(0, Math.min(5, (Number(h.level) || 1) - 1)))}H${Number(h.level) || 1} ${field(h.text)}`);
}

/** The start of the main text, at most n code points, or why it isn't there. */
function excerpt(text, n) {
  if (text == null) return "(main text not included)";
  const s = String(text).trim();
  if (!s) return "(none)";
  const c = [...s.slice(0, 2 * n)];
  return c.length > n || s.length > 2 * n ? `${c.slice(0, n).join("")}\n${CUT}` : s;
}

/** One line of page text, at most n code points, " (cut)" where cut. A megabyte title is cut before any work. */
function field(s, n = FIELD_MAX) {
  const raw = String(s ?? "").trimStart();
  const c = [...raw.slice(0, 4 * n).replace(/\s+/g, " ").trim()];
  return c.length > n || raw.length > 4 * n ? `${c.slice(0, n).join("")} ${CUT}` : c.join("");
}

const length = (s) => [...s].length;
const take = (s, n) => [...s].slice(0, Math.max(0, n)).join("");
