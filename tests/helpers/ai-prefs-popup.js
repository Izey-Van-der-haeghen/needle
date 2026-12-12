// The real popup on the demo page, with robots.txt first served with usage preferences (Content-Signal
// lines, a __usage_ai-training group, and lines from a hostile site), then without them after a refresh.
// For the X9 tests (step 5 of 1.1.0): tests/popup-ai-prefs-1.1.0.test.js draws them and proves they are
// information only; tests/popup-ai-prefs-mutation-1.1.0.test.js proves that proof can fail. One popup per
// test file: popup.js is a module and runs once.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { vi, expect } from "vitest";
import { loadPopup } from "./popup-harness.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../dev/preview/fixtures/riverside.json"), "utf8"));
const ROBOTS_URL = "https://www.riverside-bikes.example/robots.txt";

/** Shown as text, the marker is harmless; parsed as HTML, it makes an element with this attribute. */
export const MARK = "data-needle-xss";
/** Without spaces: a robots.txt value ends at a space for some readers, and # would start a comment. */
export const PAYLOAD = `"'><b/${MARK}>`;

/**
 * The demo site's robots.txt (a * group, then GPTBot and CCBot blocked), plus a group for a hostile agent
 * name and the training group. The training group reads differently for the demo page (/repairs/, allowed)
 * and for "/" (blocked), so the drawn line shows which path was read.
 */
const WITHOUT = `${FX.pages[ROBOTS_URL].text}\nUser-agent: ${PAYLOAD}\nDisallow: /${PAYLOAD}\n\nUser-agent: __usage_ai-training\nDisallow: /\nAllow: /repairs/\n`;
/**
 * The same file with Content-Signal lines and nothing else: Cloudflare's managed signal in the * group (as
 * Cloudflare writes it), a line Needle can't read, and the hostile group's own signal. So every difference
 * between the two drawn outcomes comes from the Content-Signal lines.
 */
const WITH = WITHOUT.replace("User-agent: *\n", `User-agent: *\nContent-signal: search=yes, ai-train=no, use=reference\nContent-Signal: search=${PAYLOAD}\n`)
  .replace(`User-agent: ${PAYLOAD}\n`, `User-agent: ${PAYLOAD}\nContent-signal: ai-input=no\n`);

let served = WITH;
/** The demo site's answers, with robots.txt as it is served now. */
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = r.url === ROBOTS_URL ? { ...FX.pages[ROBOTS_URL], text: served } : FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

const $ = (id) => document.getElementById(id);
/** A tag as a screen reader reads it: its word, without the aria-hidden symbol. */
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const readiness = () => [...$("panel-ai").querySelectorAll(".card")].find((c) => c.querySelector("h2")?.textContent.startsWith("AI search readiness"));
const settle = () => new Promise((r) => setTimeout(r, 300));

/** Open the popup with WITH served, and wait until the AI tab and Fix this first are drawn with the AI checks. */
export async function openWithPrefs() {
  served = WITH;
  await loadPopup({
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => { if (!$("ai-products-card") || !readiness() || !$("findings-card")) throw new Error("AI tab not drawn"); }, { timeout: 5000 });
  await settle();
}

/** Serve robots.txt without the preferences and audit the page again, as "Try again" does. */
export async function refreshWithout() {
  served = WITHOUT;
  for (const el of [$("ai-products-card"), readiness(), $("findings-card")]) el.setAttribute("data-old", "");
  const again = document.createElement("button");
  again.dataset.refresh = "onpage";
  document.body.append(again);
  again.click();
  again.remove();
  await vi.waitFor(() => {
    if (!document.querySelector("#ai-products-card:not([data-old])") || readiness()?.hasAttribute("data-old")) throw new Error("not audited again");
  }, { timeout: 5000 });
  await settle();
}

/**
 * What the reader sees that a score or a finding could change: the AI score and the crawler heading, each
 * crawler's tag, every product verdict (Gemini's reads the preferences' training group, which both files
 * share), and the whole Fix this first card.
 */
export function drawnOutcome() {
  const card = readiness();
  const rows = [...$("ai-products-card").querySelectorAll("ul.verdict-list > li")];
  return {
    score: word(card.querySelector("h2 .tag")),
    crawlers: [...card.querySelectorAll("h3")].find((h) => h.textContent.startsWith("AI crawlers")).textContent.trim(),
    bots: [...card.querySelectorAll(".bot-list li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()),
    products: rows.map((li) => li.textContent.replace(/\s+/g, " ").trim()),
    findings: withoutTracker($("findings-card")).textContent.replace(/\s+/g, " ").trim()
  };
}

/** Fix this first without the fix tracker's line (X3): how this audit compares with the last one, not an outcome. */
function withoutTracker(card) {
  const copy = card.cloneNode(true);
  copy.querySelectorAll(".fix-tracker").forEach((el) => el.remove());
  return copy;
}

/** Information only: the preferences change none of what drawnOutcome() reads. */
export function expectInfoOnly(withPrefs, without) {
  expect(withPrefs.score).toBe(without.score);
  expect(withPrefs.crawlers).toBe(without.crawlers);
  expect(withPrefs.bots).toEqual(without.bots);
  expect(withPrefs.products).toEqual(without.products);
  expect(withPrefs.findings).toBe(without.findings);
}

/** The text of the report the popup downloads: download() makes a Blob URL and clicks a link to it. */
export async function downloadedReport() {
  let blob = null;
  URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  // The report's fonts are read from the extension; here they are missing, as offline.
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  $("export-audit-header").click();
  await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
  return new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
}
