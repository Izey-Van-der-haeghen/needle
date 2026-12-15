// @vitest-environment jsdom
// Final check of 1.1.0, R1-1: the fix tracker compares only the page, the page after JavaScript and the AI
// checks. When neither audit found anything there, its line said "Nothing to fix, as in your audit …" even with
// a finding from a check that isn't compared listed right under it: a saved link check (applied again on a
// reopen), a heavy image (read on every audit) or the home page check. "Nothing to fix" is now said only when
// Fix this first lists nothing; otherwise the line says what it compared: nothing changed there. The same holds
// for the summary in the popup and the side panel, its announcement, the report and Copy for a developer.
import { describe, it, expect, vi, afterEach } from "vitest";
import { fixTrackerHtml, fixTrackerReportHtml, trackerLine } from "../lib/views/fix-tracker.js";
import { findingsCardHtml } from "../lib/views/findings.js";
import { compareRun, trackerLead, trackerSentence, FX_VERSION, FX_INPUTS } from "../lib/changes.js";
import { buildHtmlReport } from "../lib/export.js";
import { buildIssuesMarkdown } from "../lib/handoff.js";

const T0 = new Date(2027, 1, 1, 12).getTime();
const MIN = 60 * 1000;
const ALL = ["page", "rendered", "ai", ...FX_INPUTS];
const rec = (ids, at) => ({ at, nv: "1.1.0", cfg: "k", ran: ALL, ids });
/** Two clean audits, 10 minutes apart: nothing found in the compared checks either time. */
const clean = () => compareRun({ v: FX_VERSION, prev: rec({}, T0 - 10 * MIN), cur: rec({}, T0) });
const linkBroken = { id: "link-broken", severity: "high", area: "Links", title: "2 broken links", why: "w", fix: "x" };
const imgHeavy = { id: "img-heavy", severity: "low", area: "Images", title: "1 image over 100 KB", why: "w", fix: "x" };
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
const spoken = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const SAME = "No change in the compared checks since your audit";
const NOTHING = "Nothing to fix, as in your audit";

afterEach(() => vi.useRealTimers());
const at = (ms) => { vi.useFakeTimers(); vi.setSystemTime(ms); };

describe("the lead says Nothing to fix only when Fix this first lists nothing", () => {
  it("trackerLead and the sentence: listEmpty decides; without it, the line never says Nothing to fix", () => {
    at(T0);
    const t = clean();
    expect(trackerLead(t, { listEmpty: true })).toBe(NOTHING);
    expect(trackerLead(t, { listEmpty: false })).toBe(SAME);
    expect(trackerLead(t)).toBe(SAME);
    expect(trackerSentence(t, { listEmpty: true })).toBe(`${NOTHING} 10 min ago`);
    expect(trackerSentence(t, { listEmpty: false })).toBe(`${SAME} 10 min ago`);
    // The other leads don't depend on the list.
    const same = compareRun({ v: FX_VERSION, prev: rec({ lang: 1 }, T0 - 10 * MIN), cur: rec({ lang: 1 }, T0) });
    expect(trackerLead(same, { listEmpty: false })).toBe("Same findings as your audit");
    const fixed = compareRun({ v: FX_VERSION, prev: rec({ "h1-missing": 1 }, T0 - 10 * MIN), cur: rec({}, T0) });
    expect(trackerLead(fixed, { listEmpty: false })).toBe("Since your audit");
    expect(trackerLead(fixed, { listEmpty: true })).toBe("Since your audit");
  });

  it("a recheck that moved nothing still says No change since the audit before, once", () => {
    at(T0);
    const t = { ...clean(), unchangedSince: T0 - 2 * MIN };
    expect(trackerLine(t, { recheck: true, listEmpty: false })).toBe("No change since your audit 2 min ago");
    expect(trackerLine(t, { recheck: true, listEmpty: true })).toBe("No change since your audit 2 min ago");
  });

  for (const [name, found] of [["a broken link from a saved link check", linkBroken], ["a heavy image, read on every audit", imgHeavy]]) {
    it(`Fix this first in the popup and the side panel, with ${name} listed`, () => {
      at(T0);
      const t = clean();
      const card = parse(findingsCardHtml({ findings: [found], open: true, showAll: false, openWhy: new Set(), issuesShown: false, tracker: { state: "ready", model: t } }));
      const sum = spoken(card.querySelector("#fix-tracker-summary"));
      expect(sum).not.toContain("Nothing to fix");
      expect(sum).toBe(`${SAME} 10 min ago`);
      // What popup.js announces when focus can't go to the line is what the line reads.
      expect(trackerLine(t, { listEmpty: false })).toBe(sum);
      expect(card.querySelector("#finding-items").textContent).toContain(found.title);
    });
  }

  it("Fix this first with nothing listed keeps Nothing to fix", () => {
    at(T0);
    const t = clean();
    const card = parse(findingsCardHtml({ findings: [], open: true, showAll: false, openWhy: new Set(), issuesShown: false, tracker: { state: "ready", model: t } }));
    expect(spoken(card.querySelector("#fix-tracker-summary"))).toBe(`${NOTHING} 10 min ago`);
    expect(spoken(parse(fixTrackerHtml({ state: "ready", model: t })).querySelector("summary"))).toBe(`${SAME} 10 min ago`);
  });
});

describe("the report and Copy for a developer say the same", () => {
  const h = { esc: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), tag: (text) => `<span class="tag">${text}</span>` };
  const when = new Date(T0 - 10 * MIN).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });

  it("the report's part: Nothing to fix only above an empty list", () => {
    const t = clean();
    const listed = parse(fixTrackerReportHtml({ tracker: t, findings: [linkBroken] }, h)).textContent;
    expect(listed).not.toContain("Nothing to fix");
    expect(listed).toContain(`${SAME} of ${when}`);
    expect(parse(fixTrackerReportHtml({ tracker: t, findings: [] }, h)).textContent).toContain(`${NOTHING} of ${when}`);
  });

  it("the whole report, with a broken link listed under the line", () => {
    const t = clean();
    const onpage = { url: "https://e.com/p", title: "T", description: "D", headings: [{ level: 1, text: "H" }], canonical: "https://e.com/p", robots: "", images: [], links: { details: [] }, schema: [], hreflang: [] };
    const html = buildHtmlReport({ url: onpage.url, onpage, technical: null, offpage: null, geo: null, health: null, verdict: null, findings: [linkBroken], tracker: t });
    const section = parse(html).querySelector("#fix-first").textContent;
    expect(section).not.toContain("Nothing to fix");
    expect(section).toContain(SAME);
    expect(section).toContain("2 broken links");
  });

  it("Copy for a developer: Nothing to fix only with No problems found under it", () => {
    const t = clean();
    const page = { url: "https://e.com/p", title: "T", description: "D", headings: [{ level: 1, text: "H" }], canonical: "https://e.com/p", robots: "", images: [], links: { details: [] } };
    const listed = buildIssuesMarkdown(page, null, { findings: [linkBroken], now: new Date(T0), tracker: t });
    expect(listed).not.toContain("Nothing to fix");
    expect(listed).toMatch(new RegExp(`^${SAME} of \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d\\.$`, "m"));
    expect(listed).toContain("**2 broken links**");
    const empty = buildIssuesMarkdown(page, null, { findings: [], now: new Date(T0), tracker: t });
    expect(empty).toMatch(new RegExp(`^${NOTHING} of \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d\\.$`, "m"));
    expect(empty).toContain("No problems found.");
  });
});
