// @vitest-environment jsdom
// Step 17 of 1.1.0, X3: the fix tracker's HTML (lib/views/fix-tracker.js), in Fix this first and in the report.
// The line is the <summary> of a closed fold; "fixed" is a ✓ tag, "new" a ! tag, "still open" plain words
// (status as word and symbol). The fold names findings by FINDING_INFO's names, never page text; a name such
// as "Canonical link outside <head>" is still escaped. The separators are hidden from screen readers, which
// read commas instead, so what is said (trackerSentence) is what the screen reads.
import { describe, it, expect, vi, afterEach } from "vitest";
import { fixTrackerHtml, fixCheckHtml, trackerMarkHtml, fixTrackerReportHtml, trackerLine, FIX_CHECK_HINT, FIX_CHECK_BUSY } from "../lib/views/fix-tracker.js";
import { findingsCardHtml } from "../lib/views/findings.js";
import { compareRun, trackerSentence, FX_VERSION, FX_INPUTS } from "../lib/changes.js";
import { buildHtmlReport } from "../lib/export.js";

const T0 = new Date(2027, 1, 1, 12).getTime();
const DAY = 24 * 3600 * 1000;
// The checks that ran and the files that were read (robots.txt, the sitemap).
const ALL = ["page", "rendered", "ai", ...FX_INPUTS];
const rec = (ids, over = {}) => ({ at: T0, nv: "1.1.0", cfg: "k", ran: ALL, ids, ...over });
const model = (prev, cur, opts) => compareRun({ v: FX_VERSION, prev: rec(prev, { at: T0 - 2 * DAY }), cur: rec(cur) }, opts);
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
/** Text as a screen reader gets it: aria-hidden parts left out, spaces joined. */
const spoken = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];

afterEach(() => vi.useRealTimers());
const at = (ms) => { vi.useFakeTimers(); vi.setSystemTime(ms); };

describe("the line in Fix this first", () => {
  it("is the summary of a closed fold: ✓ fixed, ! new, still open in words, read as the announcement says it", () => {
    at(T0);
    const t = model({ "h1-missing": 1, "img-alt": 5, "canonical-body": 1 }, { "img-alt": 2, "h1-multiple": 2 });
    const root = parse(fixTrackerHtml({ state: "ready", model: t }));
    const fold = root.querySelector("details.sub.fix-tracker#fix-tracker");
    expect(fold.open).toBe(false);
    expect(fold.dataset.fid).toBe("fix-tracker");
    const sum = fold.querySelector("summary#fix-tracker-summary");
    expect(sum.querySelector(".tag.good").textContent).toBe("✓2 fixed");
    expect(sum.querySelector(".tag.warn").textContent).toBe("!1 new");
    expect(spoken(sum)).toBe(trackerSentence(t));
    expect(spoken(sum)).toBe("Since your audit 2 d ago: 2 fixed, 1 new, 1 still open");
    // One inline child: the summary is a flex row (base.css), so the sentence flows and wraps as one.
    expect([...sum.children].map((c) => c.tagName)).toEqual(["SPAN"]);
    expect(sum.firstElementChild.querySelectorAll(".tag")).toHaveLength(2);
  });

  it("opened, lists by name what is fixed, new, fewer and more, with site-wide findings grouped, then what fixed means", () => {
    at(T0);
    const t = model({ "h1-missing": 1, "img-alt": 5, "ai-blocked": 1, "canonical-body": 1, "heading-skips": 1 },
      { "img-alt": 2, "h1-multiple": 2, "heading-skips": 3 });
    const fold = parse(fixTrackerHtml({ state: "ready", model: t, open: true })).querySelector("#fix-tracker");
    expect(fold.open).toBe(true);
    const sections = [...fold.querySelectorAll("h3")].map((h) => [h.textContent, [...h.nextElementSibling.querySelectorAll("li")].map(spoken)]);
    expect(sections).toEqual([
      ["Fixed", ["Canonical link outside <head>", "No H1 heading"]],
      ["Fixed, whole site: robots.txt, sitemap and server", ["robots.txt blocks AI answer bots"]],
      ["New", ["Several H1 headings (2)"]],
      ["Fewer than before", ["Images without an alt attribute: 5 → 2"]],
      ["More than before", ["Headings that skip a level: 1 → 3"]]
    ]);
    expect(fold.innerHTML).toContain("Canonical link outside &lt;head&gt;");
    const notes = [...fold.querySelectorAll(":scope > p")].map((p) => p.textContent);
    expect(notes).toContain("“Fixed” means Needle no longer finds it on this page. Google sees the change after it crawls the page again.");
    expect(notes).toContain("The link check, image sizes, hreflang alternates, the home page check, the release check and the missing-page check aren't compared.");
  });

  it("says what isn't compared and why, and names a Needle update", () => {
    at(T0);
    const t = compareRun({ v: FX_VERSION, prev: rec({ "img-rule": 2, "js-content": 1, "robots-blocked": 1, "sitemap": 1 }, { cfg: "a", nv: "1.1.0", at: T0 - DAY }), cur: rec({}, { cfg: "b", nv: "1.1.1", ran: ["page", "ai"] }) });
    const fold = parse(fixTrackerHtml({ state: "ready", model: t, open: true })).querySelector("#fix-tracker");
    const nc = [...fold.querySelectorAll("h3")].find((h) => h.textContent === "Not compared").nextElementSibling;
    expect([...nc.querySelectorAll("li")].map(spoken)).toEqual([
      "Images that don't match your size rule: your image rules in Settings changed.",
      "Much of the text needs JavaScript: the page after JavaScript wasn't read in both audits.",
      "robots.txt blocks Google from this page: robots.txt couldn't be read in both audits.",
      "No valid sitemap found: the sitemap couldn't be checked in both audits."
    ]);
    expect(spoken(fold.querySelector("summary"))).toBe("No other change since your audit 1 d ago");
    expect(fold.textContent).toContain("Needle was updated since that audit (1.1.0 → 1.1.1). Some changes may come from Needle's own rules.");
  });

  it("Same findings: the line says so, with what is still open", () => {
    at(T0 + 5 * 60 * 1000);
    const t = compareRun({ v: FX_VERSION, prev: rec({ "lang": 1 }), cur: rec({ "lang": 1 }) });
    expect(spoken(parse(fixTrackerHtml({ state: "ready", model: t })).querySelector("summary"))).toBe("Same findings as your audit 5 min ago: 1 still open");
  });

  it("everything fixed and the list is empty: Needle finds nothing else to fix", () => {
    at(T0);
    const t = model({ "h1-missing": 1 }, {});
    expect(spoken(parse(fixTrackerHtml({ state: "ready", model: t, listEmpty: true })).querySelector("summary"))).toBe("Since your audit 2 d ago: 1 fixed. Needle finds nothing else to fix.");
    expect(trackerLine(t, { listEmpty: true })).toBe("Since your audit 2 d ago: 1 fixed. Needle finds nothing else to fix.");
    expect(spoken(parse(fixTrackerHtml({ state: "ready", model: t, listEmpty: false })).querySelector("summary"))).toBe("Since your audit 2 d ago: 1 fixed");
  });

  it("a clean page audited twice: Nothing to fix, as in the audit before; never Same findings or nothing else", () => {
    at(T0 + 10 * 60 * 1000);
    const t = compareRun({ v: FX_VERSION, prev: rec({}), cur: rec({}) });
    const sum = parse(fixTrackerHtml({ state: "ready", model: t, listEmpty: true })).querySelector("summary");
    expect(spoken(sum)).toBe("Nothing to fix, as in your audit 10 min ago");
    expect(trackerLine(t, { listEmpty: true })).toBe("Nothing to fix, as in your audit 10 min ago");
  });

  it("the audit of a check-again or a Refresh that moved nothing says so first, on screen and in the sentence", () => {
    at(T0);
    const t = { ...model({ "h1-missing": 1, "lang": 1 }, { "lang": 1 }), unchangedSince: T0 - 5 * 60 * 1000 };
    const sum = parse(fixTrackerHtml({ state: "ready", model: t, recheck: true })).querySelector("summary");
    expect(spoken(sum)).toBe("No change since your audit 5 min ago. Since your audit 2 d ago: 1 fixed, 1 still open");
    expect(trackerLine(t, { recheck: true })).toBe(spoken(sum));
    expect(spoken(parse(fixTrackerHtml({ state: "ready", model: t })).querySelector("summary"))).toBe("Since your audit 2 d ago: 1 fixed, 1 still open");
  });

  it("while the comparison waits for the AI checks: a muted placeholder; nothing to compare: nothing", () => {
    const wait = parse(fixTrackerHtml({ state: "pending" }));
    expect(wait.textContent.trim()).toBe("Comparing with your last audit…");
    expect(wait.querySelector(".muted")).not.toBeNull();
    expect(wait.querySelector('[role="status"]')).toBeNull();
    expect(fixTrackerHtml({ state: "none" })).toBe("");
    expect(fixTrackerHtml({ state: "ready", model: null })).toBe("");
  });

  it("an audit that can't be compared: one plain line that says why", () => {
    const line = (skip) => parse(fixTrackerHtml({ state: "ready", model: { skip } })).textContent.trim();
    expect(line({ why: "status", status: 503 })).toBe("Not compared with your last audit: the page answered HTTP 503 this time.");
    expect(line({ why: "redirected" })).toBe("Not compared with your last audit: this URL redirected to another page.");
    expect(line({ why: "challenge" })).toBe("Not compared with your last audit: the server sent a bot check instead of the page.");
    expect(line({ why: "unchecked" })).toBe("Not compared with your last audit: the server check didn't answer.");
    expect(parse(fixTrackerHtml({ state: "ready", model: { skip: { why: "status", status: 503 } } })).querySelector("details")).toBeNull();
  });

  it("escapes whatever a forged model holds", () => {
    at(T0);
    const forged = { since: T0 - DAY, updatedFrom: PAYLOAD, updatedTo: PAYLOAD, fixed: [{ id: PAYLOAD, name: PAYLOAD, before: PAYLOAD, site: false }], added: [{ id: "x", name: PAYLOAD, after: 2 }],
      open: [{ id: "y", name: PAYLOAD, before: 1, after: PAYLOAD }], notCompared: [{ id: "z", name: PAYLOAD, why: PAYLOAD }] };
    const root = parse(fixTrackerHtml({ state: "ready", model: forged, open: true }) + fixTrackerHtml({ state: "ready", model: { skip: { why: "status", status: PAYLOAD } } }));
    expect(injected(root)).toEqual([]);
    expect(root.textContent).toContain(MARK);
  });
});

describe("in the list and under it", () => {
  it("a new finding gets a ! new tag after its title; one still open with another count a muted (was N)", () => {
    const t = model({ "img-alt": 5 }, { "img-alt": 2, "h1-multiple": 2 });
    expect(spoken(parse(trackerMarkHtml(t, { id: "h1-multiple", examples: ["a", "b"] })))).toBe("new");
    expect(parse(trackerMarkHtml(t, { id: "h1-multiple" })).querySelector(".tag.warn").textContent).toBe("!new");
    expect(spoken(parse(trackerMarkHtml(t, { id: "img-alt", examples: ["a", "b"] })))).toBe("(was 5)");
    // The count moved again since the record (a redraw): no stale "was".
    expect(trackerMarkHtml(t, { id: "img-alt", examples: ["a", "b", "c"] })).toBe("");
    expect(trackerMarkHtml(null, { id: "img-alt" })).toBe("");
    expect(trackerMarkHtml({ skip: { why: "redirected" } }, { id: "img-alt" })).toBe("");
  });

  it("the check-again button, its hint (resend a form, a cache or CDN) and the note when the reload didn't happen", () => {
    const row = parse(fixCheckHtml({ note: "" }));
    const btn = row.querySelector("button#fix-check-again");
    expect(btn.textContent).toBe("I've fixed it, check again");
    expect(btn.getAttribute("type")).toBe("button");
    expect(row.querySelector(`#${btn.getAttribute("aria-describedby")}`).textContent).toBe(FIX_CHECK_HINT);
    expect(FIX_CHECK_HINT).toBe("Reloads the page and audits it again, then shows what got fixed. Save your work in the page first, and clear your site's cache or CDN if it has one. If Chrome asks to resend a form, cancel and open the page's address again.");
    expect(row.querySelector("#fix-check-note")).toBeNull();
    const noted = parse(fixCheckHtml({ note: `The page wasn't reloaded. ${PAYLOAD}` }));
    expect(noted.querySelector("#fix-check-note").textContent).toContain("The page wasn't reloaded.");
    expect(injected(noted)).toEqual([]);
  });

  it("busy: the button is aria-disabled and says on screen what it does, in the words announced; no second live region", () => {
    const row = parse(fixCheckHtml({ busy: true }));
    expect(row.querySelector("#fix-check-again").getAttribute("aria-disabled")).toBe("true");
    expect(row.querySelector("#fix-check-busy").textContent).toBe(FIX_CHECK_BUSY);
    expect(FIX_CHECK_BUSY).toBe("Reloading the page to check it again…");
    expect(row.querySelector("[role], [aria-live]")).toBeNull();
    expect(parse(fixCheckHtml({ busy: false })).querySelector("#fix-check-busy")).toBeNull();
  });

  it("in the card: the line first, then the list with its marks, the check-again row under the list and above the copy buttons", () => {
    at(T0);
    const t = model({ "img-alt": 5 }, { "img-alt": 2, "h1-multiple": 2 });
    const f = (id, n) => ({ id, severity: "medium", area: "On-page", title: id, why: "w", fix: "x", examples: Array.from({ length: n }, () => "e") });
    const findings = [f("h1-multiple", 2), f("img-alt", 2)];
    const root = parse(findingsCardHtml({ findings, open: true, showAll: false, openWhy: new Set(), issuesShown: false, tracker: { state: "ready", model: t, note: "" } }));
    const body = root.querySelector(".card-body");
    expect(body.firstElementChild.id).toBe("fix-tracker");
    expect(spoken(root.querySelector("#ft-h1-multiple").parentElement)).toMatch(/h1-multiple new$/);
    expect(root.querySelector("#ft-img-alt").parentElement.textContent).toContain("(was 5)");
    const order = [...body.querySelectorAll("#finding-items, #fix-check-again, #copy-dev")].map((el) => el.id);
    expect(order).toEqual(["finding-items", "fix-check-again", "copy-dev"]);
    // Nothing to fix: no check-again button.
    const empty = parse(findingsCardHtml({ findings: [], open: true, showAll: false, openWhy: new Set(), issuesShown: false, tracker: { state: "none" } }));
    expect(empty.querySelector("#fix-check-again")).toBeNull();
    // Without a tracker the card is as before.
    const before = parse(findingsCardHtml({ findings, open: true, showAll: false, openWhy: new Set(), issuesShown: false }));
    expect(before.querySelector("#fix-tracker")).toBeNull();
    expect(before.querySelector("#fix-check-again")).not.toBeNull();
  });

  it("the fold stays open across a redraw: the card passes the reader's open folds (data-fid)", () => {
    at(T0);
    const t = model({ "img-alt": 5 }, { "img-alt": 2 });
    const root = parse(findingsCardHtml({ findings: [], open: true, showAll: false, openWhy: new Set(["fix-tracker"]), issuesShown: false, tracker: { state: "ready", model: t } }));
    expect(root.querySelector("#fix-tracker").open).toBe(true);
  });
});

describe("in the report", () => {
  const page = { url: "https://e.com/p", title: "T", description: "D", headings: [], images: [], links: { details: [] }, schema: [], hreflang: [], og: {} };
  it("under Fix this first's heading: since when, by date and time, then the Fixed and New lists", () => {
    at(T0);
    const t = model({ "h1-missing": 1, "ai-blocked": 1 }, { "h1-multiple": 2 });
    const findings = [{ id: "h1-multiple", severity: "medium", area: "On-page", title: "2 H1 headings", why: "w", fix: "x" }];
    const doc = parse(buildHtmlReport({ url: page.url, onpage: page, technical: null, offpage: null, geo: null, health: null, verdict: null, theme: "light", version: "t", findings, tracker: t, now: new Date(T0) }));
    const sec = doc.querySelector("#fix-first");
    const when = new Date(T0 - 2 * DAY).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
    expect(spoken(sec.querySelector(".fix-tracker-head"))).toBe(`Since your audit of ${when}: 2 fixed, 1 new`);
    expect([...sec.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Fixed since then", "New since then"]);
    const lists = Object.fromEntries([...sec.querySelectorAll("h3")].map((h) => [h.textContent, [...h.nextElementSibling.querySelectorAll("li")].map(spoken)]));
    expect(lists).toEqual({ "Fixed since then": ["No H1 heading", "Whole site: robots.txt blocks AI answer bots"], "New since then": ["Several H1 headings"] });
    expect(sec.textContent).toContain("Fixed” means Needle no longer finds it on this page.");
  });

  it("without a tracker, nothing changes", () => {
    expect(fixTrackerReportHtml({ tracker: null }, { esc: String, tag: String })).toBe("");
    expect(fixTrackerReportHtml({}, { esc: String, tag: String })).toBe("");
  });
});
