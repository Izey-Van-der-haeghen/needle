// @vitest-environment jsdom
// Step 2 of 1.1.0, shared plumbing: the copies and the report hold the findings Fix this first shows.
// The popup builds its list once from findingInputs() (the page read, the server check, the AI checks,
// the link check, the alternates, the image rules, the snippet widths and one `now`) and hands that list
// to every copy. lib/handoff.js used to build its own list when it got none, from fewer inputs: a second
// list that could differ from the screen (PLAN 2.1). Now it refuses to.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildIssuesMarkdown } from "../lib/handoff.js";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = "https://www.riverside-bikes.example";
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

const $ = (id) => document.getElementById(id);
const copied = [];
beforeAll(async () => {
  await loadPopup({
    allSites: true,
    // The link check finds a broken link: a finding only the popup's inputs can give.
    runtime: { CHECK_LINKS: ({ urls }) => ({ data: urls.map((url) => (url === `${SITE}/bikes/` ? { url, kind: "broken", status: 404 } : { url, kind: "ok", status: 200 })) }) },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await wait(/^Page analysed/);
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false));
});

/** Copy with a button and return what it copied. */
async function copy(id) {
  const before = copied.length;
  $(id).click();
  await vi.waitFor(() => expect(copied.length).toBe(before + 1));
  return copied.at(-1);
}
const strip = (s) => s.replace(/`/g, "");

describe("Handoff and popup produce identical findings for the same audit", () => {
  it("buildIssuesMarkdown refuses to build a list of its own", () => {
    const page = { url: "https://e.com/p", title: "", description: "", robots: "", headings: [], images: [], schema: [], hreflang: [], links: { details: [] }, og: {} };
    expect(() => buildIssuesMarkdown(page, null, { now: new Date(2026, 11, 11, 12) })).toThrow(/findings/);
  });

  it("buildIssuesMarkdown lists the findings it is given, in their order, and no others", () => {
    const page = { url: "https://e.com/p", title: "", description: "", robots: "", headings: [], images: [], schema: [], hreflang: [], links: { details: [] }, og: {} };
    const findings = [
      { id: "lang", severity: "medium", area: "Technical", title: "Second", why: "W2.", fix: "F2." },
      { id: "viewport", severity: "high", area: "Technical", title: "First", why: "W1.", fix: "F1." }
    ];
    const md = buildIssuesMarkdown(page, null, { findings, now: new Date(2026, 11, 11, 12) });
    expect(md.split("\n").filter((l) => l.startsWith("- **"))).toEqual(["- **First** (Technical). W1. Fix: F1.", "- **Second** (Technical). W2. Fix: F2."]);
    expect(md).not.toMatch(/No `<title>`|No H1/);
  });

  it("Copy for a developer and Copy for AI hold exactly the findings Fix this first shows, after the link check", async () => {
    $("check-broken").click();
    await wait(/links? checked/);
    if ($("findings-more")?.textContent.startsWith("Show all")) $("findings-more").click();
    const onScreen = [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.textContent);
    expect(onScreen.some((t) => /broken/i.test(t))).toBe(true);

    const dev = (await copy("copy-dev")).split("\n").filter((l) => l.startsWith("- **")).map((l) => strip(l.match(/^- \*\*(.*?)\*\* \(/)[1]));
    expect(dev).toEqual(onScreen.map(strip));
    const ai = (await copy("copy-ai")).split("\n").filter((l) => /^- \[(Critical|High|Medium|Low)\] /.test(l)).map((l) => l.replace(/^- \[\w+\] /, ""));
    expect(ai.map((l, i) => l.startsWith(`${onScreen[i]}. `))).toEqual(onScreen.map(() => true));
  });
});
