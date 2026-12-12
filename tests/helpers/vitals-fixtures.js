// The pages the N1 spike measured in Chrome 158 (tests/fixtures/vitals/n1-*.json), for the content harness:
// each page's HTML, and the performance entries Chrome recorded for it, with their nodes found again in the
// page as it loads here. The recording ran on http://127.0.0.1:<port>; that origin is replaced by ORIGIN in
// every string, so no test depends on the run's port (probes/RESULTS.md). The entries themselves are never
// edited: a new case is measured in Chrome.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadContentScript } from "./content-harness.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/vitals");

/** The origin the measured pages are loaded at here. */
export const ORIGIN = "https://n1.example.be";

/** The measured cases, by file name without .json: "n1-lcp-image", … */
export const MEASURED = readdirSync(DIR).filter((f) => /^n1-.+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();

/** v with every string's `from` origin replaced by ORIGIN. Keys stay. */
function rebase(v, from) {
  if (typeof v === "string") return v.replaceAll(from, ORIGIN);
  if (Array.isArray(v)) return v.map((x) => rebase(x, from));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rebase(x, from)]));
  return v;
}

/**
 * One measured case: what it is, the page's address and HTML, and what Chrome recorded (`reply`, the probe
 * reader's words: lcp, layoutShift, navigation, visibilityState_entries, supportedEntryTypes …).
 * @param {string} name - "n1-lcp-image", …
 */
export function measured(name) {
  const raw = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const fx = rebase(raw, new URL(raw.reply.href).origin);
  return { name, case: fx.case, url: fx.reply.href, html: fx.page.html, reply: fx.reply };
}

/**
 * The node a recorded description names, found in `document`: an element by its tag, id, classes and text,
 * a Text node by its parent and its data (the probe recorded it trimmed). null stays null (Chrome gave none:
 * a shadow root, or removed).
 */
function nodeFor(d, document) {
  if (!d) return null;
  if (d.isText) {
    const parent = nodeFor(d.parentElement, document);
    const texts = [...parent.childNodes].filter((n) => n.nodeType === 3 && n.data.trim() === d.data.trim());
    if (texts.length !== 1) throw new Error(`Text node "${d.data}": ${texts.length} in the page`);
    return texts[0];
  }
  const found = [...document.getElementsByTagName(d.localName)].filter((el) => el.id === d.id
    && JSON.stringify([...el.classList]) === JSON.stringify(d.classList) && el.textContent === d.textContent);
  if (found.length !== 1) throw new Error(`${d.localName}#${d.id}: ${found.length} in the page`);
  return found[0];
}

/**
 * A node as an entry holds it: Chrome's element and node getters give null once the node has left the
 * document (LargestContentfulPaint.element: "exposed for paint timing"), so a removed hero reads as null.
 */
const held = (node) => () => (node?.isConnected ? node : null);

/**
 * The content harness's perf option for a measured case: Chrome's supported entry types, the entries it
 * recorded by type, each node found in the page loaded in the harness (once per page), and the page's clock
 * when it was read (2.5 s or more after its load, as each case's steps say).
 * @param {ReturnType<typeof measured>} m
 */
export function perfOf(m) {
  const r = m.reply;
  const built = new WeakMap();
  const build = (document) => ({
    "largest-contentful-paint": r.lcp.map(({ element, ...e }) => Object.defineProperty({ ...e }, "element", { get: held(nodeFor(element, document)), enumerable: true })),
    "layout-shift": r.layoutShift.map(({ sources, ...e }) => ({ ...e, sources: sources.map((s) => Object.defineProperty({}, "node", { get: held(nodeFor(s.node, document)), enumerable: true })) })),
    navigation: [r.navigation],
    "visibility-state": r.visibilityState_entries
  });
  return {
    supported: r.supportedEntryTypes,
    now: r.now,
    entries: (document) => {
      if (!built.has(document)) built.set(document, build(document));
      return built.get(document);
    }
  };
}

/**
 * A measured page loaded in the content harness, with its entries: {page, m}. Close page.window after.
 * @param {string} name
 * @param {Object} [options] - more content-harness options
 */
export async function loadMeasured(name, options = {}) {
  const m = measured(name);
  const page = await loadContentScript(m.html, { url: m.url, perf: perfOf(m), ...options });
  return { page, m };
}

/**
 * content.js's GET_VITALS answer for a measured page, as the popup would get it.
 * @param {string} name
 */
export async function vitalsOf(name) {
  const { page } = await loadMeasured(name);
  try {
    return await page.send({ type: "GET_VITALS" });
  } finally {
    page.window.close();
  }
}
