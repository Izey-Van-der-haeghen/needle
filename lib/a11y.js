// N2 with X12 "Accessibility basics" (step 20): content.js's `a11y` reply and the page's images, turned into
// the On-page card's rows and notes, the report's section and six findings. It finds common problems a
// script can spot, never whether a page is fit for everyone: the words for that never appear here.
// An older saved result without `a11y` gives no row and no finding (the card isn't drawn).
import { isContentImage } from "./image-rules.js";
import { hasUncleanFilename, plural, fmtNum, inlineImageLabel, displayUrl } from "./popup-helpers.js";
import { CONTEXT_NAME } from "./labels.js";

export const A11Y_TITLE = "Accessibility basics";
export const A11Y_INTRO = "Finds common problems a script can spot. A script can't find every barrier: also use the page with only a keyboard, and try a full checker.";
/** The three full checkers the card points to, each by its own home page (no page address). */
export const A11Y_TOOLS = Object.freeze([
  Object.freeze({ name: "WAVE", url: "https://wave.webaim.org/" }),
  Object.freeze({ name: "axe DevTools", url: "https://www.deque.com/axe/devtools/" }),
  Object.freeze({ name: "Accessibility Insights", url: "https://accessibilityinsights.io/" })
]);

/**
 * The card's and the report's rows, in order. noun: what one item is ("Show the 3 form fields"); locate:
 * what the crosshair shows ("Show this form field on the page"); checked: content.js's count of what was read.
 */
export const A11Y_ROWS = Object.freeze([
  { key: "fieldsNoLabel", label: "Form fields without a label", noun: "form field", locate: "form field", checked: "fields" },
  { key: "linksNoName", label: "Links without text", noun: "link", locate: "link", checked: "links" },
  { key: "buttonsNoName", label: "Buttons without a name", noun: "button", locate: "button", checked: "buttons" },
  { key: "imagesNoAlt", label: "Images without an alt attribute", see: "Content images" },
  { key: "altQuality", label: "Alt texts that don't describe the image", noun: "alt text", locate: "image" },
  { key: "positiveTabindex", label: "Positive tabindex", noun: "element", locate: "element", checked: "tabindex" },
  { key: "ariaMissingRefs", label: "ARIA references to missing IDs", noun: "reference", locate: "element", checked: "aria" },
  { key: "lang", label: "Page language" }
].map((r) => Object.freeze(r)));

/** content.js's scan caps (A11Y_CAP there): past these, a very large page says so. */
const CAPS = { fields: [2000, "form fields"], links: [5000, "links"], buttons: [2000, "buttons"], tabindex: [2000, "elements with a tabindex"], aria: [2000, "elements with ARIA references"] };

// ----- Alt texts -----

const IMAGE_EXT = /\.(?:jpe?g|png|gif|webp|avif|svg|bmp|tiff?|heic|ico)$/i;
/** Words that stand in for a description (WCAG technique F30's "spacer", "image", "picture"), in en, nl, fr and de. */
const PLACEHOLDERS = new Set(["image", "img", "picture", "pic", "photo", "foto", "photograph", "graphic", "spacer", "placeholder", "untitled", "alt",
  "alt text", "featured image", "thumbnail", "afbeelding", "plaatje", "beeld", "uitgelichte afbeelding", "bild", "grafik", "image à la une", "illustration"]);
/** "Image of …", "Foto van …", "Image d'…", "Bild von …": a description that also says it is an image. A note only (C5). */
const IMAGE_OF = /^\s*(?:(?:image|picture|photo|photograph|graphic)\s+of\b|(?:afbeelding|foto|beeld)\s+van\b|(?:image|photo|illustration)\s+(?:de\b|d['’])|(?:bild|foto|abbildung)\s+von\b)/i;

/** A file's name without its folder or query, decoded, as written. */
function fileOf(src) {
  let f = String(src ?? "").split(/[?#]/)[0].split("/").pop() || "";
  try { f = decodeURIComponent(f); } catch { /* kept as written */ }
  return f;
}
/** The file name an image list shows: the last part of its address, or what an inline image is. */
function fileName(src) {
  const s = String(src ?? "");
  if (/^data:/i.test(s)) return inlineImageLabel(s);
  let f = s.split(/[?#]/)[0].split("/").pop() || s;
  try { f = decodeURIComponent(f); } catch { /* kept as written */ }
  return f;
}

/**
 * Whether an alt text says nothing about its image: a file name or a placeholder word (F30). A missing or
 * empty alt is img-alt's (or decorative), and a one-word alt that matches the file ("Antwerpen" for
 * antwerpen.jpg) is a fine description. So is a name with a hyphen written as a name ("Mercedes-Benz" for
 * mercedes-benz.jpg): a hyphenated alt is the file's slug only as written, an underscore one in any case.
 * An image extension makes a file name only of an alt without spaces, or of the file's whole name.
 * @param {{alt?: string, altMissing?: boolean, src?: string}} img
 * @returns {null|"file name"|"placeholder"}
 */
export function altQuality(img) {
  if (!img || img.altMissing) return null;
  const alt = String(img.alt ?? "").slice(0, 400).trim();
  if (!alt) return null;
  const lower = alt.toLowerCase();
  const bare = lower.replace(/[\s.,;:!?…]+$/u, "");
  const numbered = /^(.*?)[\s_-]*\d+$/u.exec(bare);
  if (PLACEHOLDERS.has(bare) || (numbered && PLACEHOLDERS.has(numbered[1]))) return "placeholder";
  const file = fileOf(img.src);
  if (IMAGE_EXT.test(lower) && (!/\s/u.test(alt) || lower === file.toLowerCase())) return "file name";
  if (!/\s/u.test(alt) && /[\p{L}\p{N}]/u.test(alt) && hasUncleanFilename(alt)) return "file name";
  const stem = file.replace(/\.[a-z0-9]+$/i, "");
  if (/_/.test(alt) ? lower === stem.toLowerCase() : /-/.test(alt) && alt === stem) return "file name";
  return null;
}

const REASON = { "file name": "a file name", placeholder: "a placeholder word" };
const contentImages = (images) => (Array.isArray(images) ? images : []).filter((i) => i && typeof i === "object" && isContentImage(i));
const hasAlt = (i) => !i.altMissing && !!String(i.alt ?? "").trim();
/** Text from the page for a note or an example: n code points at most. */
const cut = (s, n) => {
  const c = Array.from(String(s ?? "").slice(0, 4 * n).replace(/\s+/g, " ").trim());
  return c.length > n ? `${c.slice(0, n - 1).join("")}…` : c.join("");
};

/**
 * Content images with an alt text that says nothing about them.
 * @param {Object[]} images
 * @returns {Array<{img: Object, reason: "file name"|"placeholder"}>}
 */
export function altQualityIssues(images) {
  return contentImages(images).filter(hasAlt).map((img) => ({ img, reason: altQuality(img) })).filter((x) => x.reason);
}

/** Content images whose alt text starts with "image of" or its like. */
export function imageOfAlts(images) {
  return contentImages(images).filter((i) => hasAlt(i) && IMAGE_OF.test(String(i.alt)));
}

/**
 * One alt text on several different image files (min or more): a note, never a finding.
 * @param {Object[]} images
 * @param {number} [min]
 * @returns {Array<{alt: string, count: number}>} most first
 */
export function repeatedAlts(images, min = 3) {
  const byAlt = new Map();
  for (const i of contentImages(images).filter(hasAlt)) {
    const key = String(i.alt).trim().toLowerCase();
    if (!byAlt.has(key)) byAlt.set(key, { alt: String(i.alt).trim(), files: new Set() });
    byAlt.get(key).files.add(String(i.src ?? ""));
  }
  return [...byAlt.values()].filter((g) => g.files.size >= min).map((g) => ({ alt: g.alt, count: g.files.size })).sort((a, b) => b.count - a.count);
}

// ----- Rows -----

const n0 = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
const where = (context) => (typeof context === "string" && context !== "other" && Object.hasOwn(CONTEXT_NAME, context) ? `in the ${CONTEXT_NAME[context]}` : "");
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

/** The content images img-alt counts (no alt attribute), by their index on the page. */
const inImgAlt = (onpage) => new Set(contentImages(onpage.images).filter((i) => i.altMissing ?? !i.alt).map((i) => i.domIndex));
/** Each nameless link's or button's images, as content.js lists them; [] for a result without the list. */
const imageLists = (a, key) => (Array.isArray(a?.[key]) ? a[key].filter(Array.isArray) : []);

/**
 * Image links counted under img-alt (C10): a nameless link whose only content is content images without
 * an alt attribute is one problem, in img-alt alone. Image buttons are folded the same way (seam review 2,
 * findings-2): a nameless <button> or role=button element holding only such images. Works on the full list
 * content.js sends (imageLinks, imageButtons), so the count is exact past the 100 items; a result saved
 * before imageButtons existed folds no button.
 * @param {Object} onpage
 * @param {"imageLinks"|"imageButtons"} key
 */
function imageFold(onpage, key) {
  const has = inImgAlt(onpage);
  const folded = (imgs) => Array.isArray(imgs) && imgs.length > 0 && imgs.every((i) => has.has(i));
  return { folded, count: imageLists(onpage.a11y, key).filter(folded).length };
}

/**
 * The images that are all a nameless link or button holds (findings-6): their alt text is its name, so alt=""
 * on all of them would leave it nameless. By image index: { kind: "link", href } (href "" for a link past the
 * 100 content.js lists, whose address it doesn't send) or { kind: "button", href: "" }, with `several` when
 * the link or button holds more than one such image: then one alt that names it is enough (HTML Standard: the
 * alt texts "together convey the purpose"). Empty for a result without `a11y`.
 * @param {Object|null} onpage
 * @returns {Map<number, {kind: "link"|"button", href: string, several: boolean}>}
 */
export function nameImages(onpage) {
  const a = onpage?.a11y;
  const out = new Map();
  if (!a || typeof a !== "object") return out;
  const hrefs = new Map();
  for (const it of list(a.items?.linksNoName)) {
    if (!Array.isArray(it.imgs) || typeof it.href !== "string") continue;
    for (const i of it.imgs) if (!hrefs.has(i)) hrefs.set(i, it.href);
  }
  for (const [key, kind] of [["imageLinks", "link"], ["imageButtons", "button"]]) {
    for (const imgs of imageLists(a, key)) {
      for (const i of imgs) if (Number.isSafeInteger(i) && !out.has(i)) out.set(i, { kind, href: kind === "link" ? hrefs.get(i) ?? "" : "", several: imgs.length > 1 });
    }
  }
  return out;
}

/** An element item as the card, the report and the findings use it. */
function elementItem(key, it) {
  const out = { target: { kind: "a11y", index: it.i, tag: String(it.tag ?? ""), desc: String(it.desc ?? "") }, text: String(it.desc ?? ""), where: where(it.context), detail: "" };
  if (key === "linksNoName" && it.href) out.detail = displayUrl(String(it.href));
  if (key === "buttonsNoName" && it.image) out.detail = "image button without alt text";
  if (key === "positiveTabindex") out.detail = `tabindex="${String(it.value ?? "")}"`;
  if (key === "ariaMissingRefs") out.detail = `${String(it.attr ?? "")}: ${(Array.isArray(it.ids) ? it.ids : []).map(String).join(", ")}`;
  out.raw = it;
  return out;
}

/**
 * The card's and the report's rows, their problem count and the notes. The problem count is the sum of
 * the rows' counts: every form field, link, button, image, alt text, tabindex and ARIA reference with a
 * problem, plus 1 when the page names no language. Notes never count. A row with a count and no element
 * listed draws no list; the links and buttons rows then say why in `unlisted`.
 * @param {Object|null} onpage - content.js's result
 * @returns {{rows: Array<Object>, problems: number, notes: string[]}|null} null for a result without `a11y`
 */
export function a11ySummary(onpage) {
  const a = onpage?.a11y;
  if (!a || typeof a !== "object") return null;
  const counts = a.counts || {};
  const checked = a.checked || {};
  const items = a.items || {};
  const fold = imageFold(onpage, "imageLinks");
  const buttonFold = imageFold(onpage, "imageButtons");
  const content = contentImages(onpage.images);
  const issues = altQualityIssues(onpage.images);
  const lang = typeof onpage.lang === "string" ? onpage.lang.trim() : "";
  const rows = A11Y_ROWS.map((def) => {
    const row = { ...def, count: 0, checked: 0, items: [] };
    if (def.key === "imagesNoAlt") return Object.assign(row, { count: content.filter((i) => i.altMissing ?? !i.alt).length, checked: content.length });
    if (def.key === "altQuality") {
      return Object.assign(row, { count: issues.length, checked: content.filter(hasAlt).length,
        items: issues.map(({ img, reason }) => ({ target: { kind: "image", index: img.domIndex, src: img.src }, text: cut(fileName(img.src), 120), where: "",
          detail: cut(String(img.alt ?? ""), 200), reason: REASON[reason], raw: img })) });
    }
    if (def.key === "lang") return Object.assign(row, { count: lang ? 0 : 1, lang });
    let its = list(items[def.key]);
    let count = n0(counts[def.key]);
    const f = def.key === "linksNoName" ? fold : def.key === "buttonsNoName" ? buttonFold : null;
    if (f) {
      const listed = its.length;
      its = its.filter((it) => !f.folded(it.imgs));
      count = Math.max(0, count - f.count);
      // content.js lists the first 100: when they are all image links (or buttons), the ones counted here come after them.
      if (count && listed && !its.length) row.unlisted = `None listed: Needle lists the first ${fmtNum(listed)} ${def.key === "linksNoName" ? "links without text" : "buttons without a name"}, and those all hold only images without an alt attribute.`;
    }
    return Object.assign(row, { count, checked: n0(checked[def.checked]), items: its.map((it) => elementItem(def.key, it)) });
  });
  return { rows, problems: rows.reduce((s, r) => s + r.count, 0), notes: a11yNotes(onpage, fold.count, buttonFold.count) };
}

/** Information under the rows: never a problem, never a finding. */
function a11yNotes(onpage, foldedLinks, foldedButtons) {
  const a = onpage.a11y;
  const notes = repeatedAlts(onpage.images).slice(0, 3)
    .map((r) => `The same alt text on ${fmtNum(r.count)} different images: "${cut(r.alt, 100)}". Check that each describes its own image.`);
  const imageOf = imageOfAlts(onpage.images).length;
  if (imageOf) notes.push(`${plural(imageOf, "alt text")} ${imageOf === 1 ? "starts" : "start"} with "image of" or "photo of": screen readers already say it's an image.`);
  if (foldedLinks) {
    notes.push(foldedLinks === 1
      ? "1 link holds only an image without an alt attribute: it is counted once, under Images without an alt attribute."
      : `${plural(foldedLinks, "link")} hold only images without an alt attribute: they are counted once, under Images without an alt attribute.`);
  }
  if (foldedButtons) {
    notes.push(foldedButtons === 1
      ? "1 button holds only an image without an alt attribute: it is counted once, under Images without an alt attribute."
      : `${plural(foldedButtons, "button")} hold only images without an alt attribute: they are counted once, under Images without an alt attribute.`);
  }
  const notChecked = n0(a.counts?.notChecked);
  if (notChecked) {
    notes.push(notChecked === 1
      ? "1 element wasn't checked: it contains custom elements, whose name Needle can't work out."
      : `${plural(notChecked, "element")} weren't checked: they contain custom elements, whose names Needle can't work out.`);
  }
  for (const [kind, [cap, what]] of Object.entries(CAPS)) {
    if (a.capped?.[kind] === true) notes.push(`Very large page: Needle checked the first ${fmtNum(cap)} ${what}.`);
  }
  return notes;
}

// ----- Findings -----

const verb = (n, one, many) => (n === 1 ? one : many);
const BUTTON_TEXT = {
  plain: { title: (n) => `${plural(n, "button")} without a name`, why: 'A screen reader announces these only as "button", so people can\'t tell what they do.',
    fix: "Give each button text. For an icon-only button, add an aria-label that says what it does." },
  image: { title: (n) => `${plural(n, "image button")} without alt text`, why: "Without alt text, a screen reader can't say what an image button does.",
    fix: 'Give each image button an alt text that says what it does, such as alt="Search".' },
  mixed: { title: (n) => `${plural(n, "button")} without a name or alt text`, why: "A screen reader can't say what these buttons do: some have no text, and the image buttons have no alt text.",
    fix: "Give each button text, or an aria-label for an icon-only button. Give each image button an alt text that says what it does." }
};

/**
 * The accessibility findings, for collectFindings to add last (after every SEO and GEO finding of the same
 * severity, C10): a11y-field-label, a11y-link-name, a11y-button-name, a11y-tabindex, a11y-aria-ref and
 * img-alt-quality. None for a result without `a11y`. Each carries its row's count: content.js lists at most
 * 100 elements, and the image links and buttons are left out of them, so the targets and examples can be fewer (even
 * none). Its size follows the count (fixInfo in lib/findings.js).
 * @param {Object|null} onpage
 * @returns {Object[]} findings, unsorted
 */
export function a11yFindings(onpage) {
  const s = a11ySummary(onpage);
  if (!s) return [];
  const row = (key) => s.rows.find((r) => r.key === key);
  const out = [];
  const add = (key, f, example = (it) => it.text) => {
    const r = row(key);
    if (!r.count) return;
    out.push({ ...f(r.count, r.items), count: r.count, targets: r.items.map((it) => it.target), examples: r.items.map(example) });
  };
  add("fieldsNoLabel", (n) => ({ id: "a11y-field-label", severity: "medium", area: "Accessibility", title: `${plural(n, "form field")} without a label`,
    why: "A screen reader announces such a field without saying what to enter.",
    fix: 'Give each field a visible <label for="…">. Where a visible label isn\'t possible, add an aria-label.' }));
  add("linksNoName", (n) => ({ id: "a11y-link-name", severity: "medium", area: "Accessibility", title: `${plural(n, "link")} without text`,
    why: "A screen reader announces these as a link without saying where it leads. Often it is an image or icon link without alt text.",
    fix: "Give each link text, or alt text on the image inside it. For an icon-only link, add an aria-label." }),
  (it) => (it.detail ? `${it.text} (${cut(it.detail, 300)})` : it.text));
  add("buttonsNoName", (n, its) => {
    const images = its.filter((it) => it.raw.image).length;
    const kind = images && images === its.length && its.length === n ? "image" : images ? "mixed" : "plain";
    const t = BUTTON_TEXT[kind];
    return { id: "a11y-button-name", severity: "medium", area: "Accessibility", title: t.title(n), why: t.why, fix: t.fix };
  });
  add("positiveTabindex", (n) => ({ id: "a11y-tabindex", severity: "low", area: "Accessibility", title: `${plural(n, "element")} with a positive tabindex`,
    why: "A tabindex above 0 moves an element ahead of the rest of the page in the keyboard order, which is easy to get wrong.",
    fix: 'Remove it or use tabindex="0", and put the elements in the right order in the HTML.' }),
  (it) => `${it.text} (${it.detail})`);
  add("ariaMissingRefs", (n) => ({ id: "a11y-aria-ref", severity: "low", area: "Accessibility", title: `${plural(n, "ARIA reference")} to a missing ID`,
    why: "aria-labelledby and aria-describedby take a name or description from the elements whose ids they list. These ids aren't on the page, so that text is missing.",
    fix: "Point them to an id that exists, or remove them." }),
  (it) => `${it.text} (${it.detail})`);
  add("altQuality", (n) => ({ id: "img-alt-quality", severity: "low", area: "Images", title: `${plural(n, "alt text")} ${verb(n, "doesn't", "don't")} describe the image`,
    why: "A file name or a placeholder word tells screen reader users nothing about the image. Google also reads alt text to understand images.",
    // Never for an image that is all a link or button holds: its alt is that link's or button's name (img-alt says so too).
    fix: 'Say what the image shows or does, in a few words. Use alt="" for pure decoration, never for an image that is all a link or button holds.' }),
  (it) => `${cut(inlineImageLabel(it.raw.src), 300)}: "${cut(it.detail, 100)}" (${it.reason})`);
  return out;
}
