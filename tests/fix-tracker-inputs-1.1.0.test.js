// @vitest-environment jsdom
// Step 27a of 1.1.0, seam review 2 (notes/design-1.1.0/seam-review-2/report.md): what the fix tracker compares.
// A finding is fixed or new only when both audits read what it needs. Two seams let one through:
// - findings-1: the server sent a stub that moves on at once (a refresh at 0 s, a cookie bounce). The crawler card
//   then compares nothing, and "Server HTML says noindex; JavaScript removes it", "Much of the text needs
//   JavaScript" and "JavaScript changes the canonical" drop out, as they need the page the server sent. They read
//   as fixed. The rest of that audit is still true (the tab shows the page; the stub's refresh, headers and
//   robots.txt verdicts are this address's answer), so only these three aren't compared.
// - findings-3: robots.txt whose rules took too long to match gives a crawler no verdict ({allowed: null,
//   unchecked: true}). It counted as read, so "robots.txt blocks Google from this page" read as fixed. And
//   robots-too-complex also names AI bots, which only the AI checks match: without them it read as fixed.
// The step's review: the verdicts are kept per crawler, so a crawler without one hides only the findings that need
// its verdict, and robots.txt that stays too complex is still open, not "not compared".
import { describe, it, expect, vi, afterEach } from "vitest";
import { runOf, compareRun, recordSnapshot, recordFindings, snapshotOf, trackerSentence, trackerLead, FX_VERSION, FX_NEEDS, FX_INPUTS } from "../lib/changes.js";
import { collectFindings, FINDING_INFO } from "../lib/findings.js";
import { serverSentThePage } from "../lib/technical.js";
import { fixTrackerHtml } from "../lib/views/fix-tracker.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const DAY = 24 * 3600 * 1000;
const T0 = new Date(2027, 1, 1, 12).getTime();
const ALL = ["page", "rendered", "ai"];
const ids = (items) => items.map((x) => x.id);
const fxOf = (prev, cur) => ({ v: FX_VERSION, prev, cur });
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
/** The fold's "Not compared" items, as a screen reader reads them. */
const notComparedItems = (model) => {
  const fold = parse(fixTrackerHtml({ state: "ready", model, open: true })).querySelector("#fix-tracker");
  const head = [...fold.querySelectorAll("h3")].find((h) => h.textContent === "Not compared");
  return head ? [...head.nextElementSibling.querySelectorAll("li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()) : [];
};

afterEach(() => vi.useRealTimers());

// The page of seam review 2's probe p3-stub-fixed.mjs: its server HTML says noindex (JavaScript removes it), names
// another canonical and has little text; a later request without cookies gets a stub that reloads itself at once.
const URL_ = "https://www.example.com/guide/";
const onpage = { url: URL_, title: "A clear title for this guide, about forty chars",
  description: "A description long enough to pass the length check, saying what the reader gets here.",
  canonical: URL_, robots: "", lang: "en", viewport: "width=device-width", headings: [{ level: 1, text: "Main topic" }],
  images: [], schema: [], hreflang: [], links: { details: [] }, mainContentWordCount: 600, og: { image: "https://www.example.com/s.jpg" } };
const view = (refresh = null) => ({ text: "", textCut: false, headings: [], headingCount: 0, linkKeys: [], linkCount: 0, linksCut: false,
  types: [], invalidJsonLd: 0, refresh, refreshNoscript: null, truncated: false, garbled: false });
const robotsTxt = { ok: true, status: 200, text: "", sitemaps: [], pathAllowed: { allowed: true, rule: null }, bingAllowed: { allowed: true, rule: null } };
const answer = { status: 200, finalUrl: URL_, headers: {}, robotsTxt, sitemap: { ok: true } };
const served = { ...answer, raw: { robots: "noindex", canonical: "https://www.example.com/server-guide/", wordCount: 100, view: view() } };
const stub = { ...answer, raw: { robots: "", canonical: "", wordCount: 5, view: view({ delay: 0, url: URL_, self: true }) } };
const rendered = { wordCount: 600 };
/** One audit of that page at `at`: its findings and its record. */
const audit = (tech, at, page = onpage) => {
  const found = collectFindings({ onpage: page, tech, rendered, now: new Date(at) });
  return { found, run: runOf(found, { at, ran: ALL, cfg: "", nv: "1.1.0", tech }) };
};
const SERVER_HALF = ["canonical-js", "js-content", "noindex-js"];

describe("findings-1: an audit whose server sent a stub that moves on at once", () => {
  it("compares the rest of it, but not the three findings that need the page the server sent", () => {
    const before = audit(served, T0);
    const now = audit(stub, T0 + DAY);
    expect([serverSentThePage(served), serverSentThePage(stub)]).toEqual([true, false]);
    expect([...before.found, ...before.found.leftOut].map((f) => f.id)).toEqual(expect.arrayContaining(SERVER_HALF));
    const t = compareRun(fxOf(before.run, now.run));
    expect(ids(t.fixed)).toEqual([]);
    // The stub's own finding is this audit's true result: the server sent Needle a page that reloads itself.
    expect(ids(t.added)).toEqual(["meta-refresh-reload"]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual(SERVER_HALF.map((id) => [id, "server"]));
    // And back: the server sends the page again. The reload is gone; the three are not new.
    const back = compareRun(fxOf(now.run, audit(served, T0 + 2 * DAY).run));
    expect(ids(back.fixed)).toEqual(["meta-refresh-reload"]);
    expect(ids(back.added)).toEqual([]);
    expect(ids(back.notCompared)).toEqual(SERVER_HALF);
  });

  it("a fix in the page itself still reads as fixed in that audit: the tab shows the page, not the stub", () => {
    const before = audit(served, T0, { ...onpage, headings: [] });
    const t = compareRun(fxOf(before.run, audit(stub, T0 + DAY).run));
    expect(ids(t.fixed)).toEqual(["h1-missing"]);
  });

  it("the record names the page the server sent only when it didn't move on at once", () => {
    const ran = (tech) => runOf([], { at: T0, ran: ALL, tech }).ran;
    const withRefresh = (refresh) => ({ ...served, raw: { ...served.raw, view: view(refresh) } });
    expect(ran(served)).toContain("server");
    expect(ran(stub)).not.toContain("server");
    // To another address at once, by meta refresh or by Refresh header: a stub too.
    expect(ran(withRefresh({ delay: 0, url: "https://www.example.com/new-guide/", self: false }))).not.toContain("server");
    expect(ran({ ...served, headers: { refresh: "0; url=https://www.example.com/new-guide/" } })).not.toContain("server");
    // A refresh after a delay, or one that only scrolls to a #fragment, leaves the page to read.
    expect(ran(withRefresh({ delay: 5, url: "https://www.example.com/new-guide/", self: false }))).toContain("server");
    expect(ran(withRefresh({ delay: 0, url: `${URL_}#top`, self: true, scroll: true }))).toContain("server");
  });

  it("through the store, as the popup records it: one new, and the fold says why the three aren't compared", () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 + DAY);
    let store = recordSnapshot({}, URL_, snapshotOf(onpage, served, 90), T0).store;
    store = recordFindings(store, URL_, audit(served, T0).run, T0).store;
    const r = recordSnapshot(store, URL_, snapshotOf(onpage, stub, 90), T0 + DAY);
    const { tracker } = recordFindings(r.store, URL_, audit(stub, T0 + DAY).run, T0 + DAY, { lastAt: r.lastAt });
    expect(trackerSentence(tracker)).toBe("Since your audit 1 d ago: 1 new");
    const why = "the server sent a page that moves on at once in one of the audits.";
    expect(notComparedItems(tracker)).toEqual(SERVER_HALF.map((id) => `${FINDING_INFO[id].name}: ${why}`));
  });
});

/** A trigger's input as a compared audit: the server check of the page itself (raw). */
const asAudit = (input) => ({ ...input, tech: input.tech && { ...input.tech, raw: input.tech.raw || { wordCount: 600 } } });
/** Its record, as popup.js findingsRun makes it: with the AI checks unless they didn't finish (ai: false). */
const record = (input, at, { ai = true } = {}) => {
  const i = asAudit(ai ? input : { ...input, geo: null });
  return runOf(collectFindings(i), { at, ran: ai ? ALL : ["page", "rendered"], cfg: "", nv: "1.1.0", tech: i.tech, geo: i.geo });
};
const OUT_OF_TIME = { allowed: null, rule: null, unchecked: true };

describe("findings-3 (a): robots.txt whose rules took too long to match for a crawler", () => {
  it("Googlebot without a verdict: robots.txt blocks Google isn't fixed, and too complex isn't new", () => {
    const t = compareRun(fxOf(record(TRIGGERS["robots-blocked"][0].input, T0), record(TRIGGERS["robots-too-complex"][0].input, T0 + DAY)));
    expect(ids(t.fixed)).toEqual([]);
    expect(ids(t.added)).toEqual([]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual([["robots-blocked", "verdicts-google"], ["robots-too-complex", "verdicts-google"]]);
    expect(notComparedItems(t)).toEqual([
      "robots.txt blocks Google from this page: robots.txt couldn't be checked fully for Googlebot in both audits.",
      "robots.txt is too complex to check fully: robots.txt couldn't be checked fully for Googlebot in both audits."
    ]);
  });

  it("Bingbot without a verdict: robots.txt blocks Bing isn't fixed", () => {
    const t = compareRun(fxOf(record(TRIGGERS["robots-blocked-bing"][0].input, T0), record(TRIGGERS["robots-too-complex"][1].input, T0 + DAY)));
    expect(ids(t.fixed)).toEqual([]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual([["robots-blocked-bing", "verdicts-bing"], ["robots-too-complex", "verdicts-bing"]]);
    expect(notComparedItems(t)[0]).toBe("robots.txt blocks Bing from this page: robots.txt couldn't be checked fully for Bingbot in both audits.");
  });

  it("an AI bot without a verdict: robots.txt blocks AI answer bots doesn't count one bot fewer", () => {
    const two = TRIGGERS["ai-blocked"][0].input;
    const bots = two.geo.aiAccess.bots;
    const both = { ...two, geo: { ...two.geo, aiAccess: { bots: [...bots, { ...bots[0], ua: "PerplexityBot" }] } } };
    const oneOut = { ...two, geo: { ...two.geo, aiAccess: { bots: [{ ...bots[0], ...OUT_OF_TIME }, { ...bots[0], ua: "PerplexityBot" }] } } };
    const t = compareRun(fxOf(record(both, T0), record(oneOut, T0 + DAY)));
    expect(t.open).toEqual([]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual([["ai-blocked", "verdicts-ai"], ["robots-too-complex", "verdicts-ai"]]);
  });

  it("the record counts robots.txt's verdicts per crawler: Googlebot, Bingbot, the AI bots; the file itself and the sitemap still count as read", () => {
    const ran = (input) => record(input, T0).ran;
    const VERDICTS = ["verdicts-google", "verdicts-bing", "verdicts-ai"];
    expect(ran(TRIGGERS["robots-blocked"][0].input)).toEqual([...ALL, "robots", ...VERDICTS, "sitemap", "server"]);
    const missing = { "For Googlebot": ["verdicts-google"], "For Bingbot": ["verdicts-bing"], "For several crawlers": ["verdicts-google", "verdicts-bing"],
      "For an AI crawler only": ["verdicts-ai"] };
    for (const t of TRIGGERS["robots-too-complex"]) {
      expect(ran(t.input), t.note).toEqual([...ALL, "robots", ...VERDICTS.filter((v) => !missing[t.note].includes(v)), "sitemap", "server"]);
    }
    // robots.txt answered 503: nothing was read from it, the sitemap included (it is found through robots.txt).
    expect(ran(TRIGGERS["robots-unreachable"][0].input)).toEqual([...ALL, "server"]);
  });
});

describe("findings-3 (b): robots.txt too complex for an AI crawler only, with the AI checks in one audit only", () => {
  // Seam review 2's probe p5-too-complex-ai.mjs: GPTBot without a verdict, then the same page and robots.txt
  // before the AI checks finished.
  const withAi = TRIGGERS["robots-too-complex"][3].input;
  const noAi = { ...withAi, geo: null };

  it("isn't fixed when the AI checks didn't finish this time: not compared", () => {
    expect(collectFindings(asAudit(noAi)).map((f) => f.id)).not.toContain("robots-too-complex");
    const t = compareRun(fxOf(record(withAi, T0), record(withAi, T0 + DAY, { ai: false })));
    expect(ids(t.fixed)).toEqual([]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual([["robots-too-complex", "ai"]]);
    expect(notComparedItems(t)).toEqual(["robots.txt is too complex to check fully: the AI checks didn't finish in both audits."]);
  });

  it("nor new the other way round, and not compared even when a caller leaves the AI checks' verdicts out", () => {
    const t = compareRun(fxOf(record(withAi, T0, { ai: false }), record(withAi, T0 + DAY)));
    expect(ids(t.added)).toEqual([]);
    expect(ids(t.notCompared)).toEqual(["robots-too-complex"]);
    // Without geo, runOf can't see that GPTBot got no verdict: the AI checks' own presence still guards it.
    const blind = (input, at) => runOf(collectFindings(asAudit(input)), { at, ran: input.geo ? ALL : ["page", "rendered"], cfg: "", nv: "1.1.0", tech: asAudit(input).tech });
    const t2 = compareRun(fxOf(blind(withAi, T0), blind(noAi, T0 + DAY)));
    expect(ids(t2.fixed)).toEqual([]);
    expect(ids(t2.notCompared)).toEqual(["robots-too-complex"]);
  });

  it("keeps its registry entry: one finding for every crawler, read with the page", () => {
    expect(FINDING_INFO["robots-too-complex"].src).toBe("page");
    expect(TRIGGERS["robots-too-complex"].map((t) => t.note)).toEqual(["For Googlebot", "For Bingbot", "For several crawlers", "For an AI crawler only"]);
  });
});

// Step 27a's review: robots.txt's verdicts are kept per crawler (Googlebot, Bingbot, the AI bots), so one crawler
// running out of time hides only the findings that need that crawler's verdict. A real fix for another crawler
// still reads as fixed.
const withRobots = (input, over) => ({ ...input, tech: { ...input.tech, robotsTxt: { ...input.tech.robotsTxt, ...over } } });
const GPTBOT_OUT = { ua: "GPTBot", vendor: "OpenAI", kind: "training", ...OUT_OF_TIME };
/** The AI checks asked about GPTBot too, and ran out of time for it. */
const gptOut = (input) => ({ ...input, geo: { ...(input.geo || {}), aiAccess: { cloudflareManaged: false, ...(input.geo?.aiAccess || {}), bots: [...(input.geo?.aiAccess?.bots || []), GPTBOT_OUT] } } });
const ALLOWED = { allowed: true, rule: null };
const moved = (t) => ({ fixed: ids(t.fixed), added: ids(t.added), notCompared: t.notCompared.map((x) => [x.id, x.why]) });

describe("findings-3 (a), per crawler: one crawler without a verdict hides only the findings that need its verdict", () => {
  it("Google's block removed while GPTBot runs out of time in both audits: fixed, and too complex is still open", () => {
    const blocked = gptOut(TRIGGERS["robots-blocked"][0].input);
    const t = compareRun(fxOf(record(blocked, T0), record(withRobots(blocked, { pathAllowed: ALLOWED }), T0 + DAY)));
    expect(moved(t)).toEqual({ fixed: ["robots-blocked"], added: [], notCompared: [] });
    expect(t.open.map((x) => [x.id, x.before, x.after])).toEqual([["robots-too-complex", 1, 1]]);
    expect(trackerLead(t)).toBe("Since your audit");
  });

  it("Google's block removed while Bingbot runs out of time in both audits: fixed", () => {
    const blocked = withRobots(TRIGGERS["robots-blocked"][0].input, { bingAllowed: OUT_OF_TIME });
    const t = compareRun(fxOf(record(blocked, T0), record(withRobots(blocked, { pathAllowed: ALLOWED }), T0 + DAY)));
    expect(moved(t)).toEqual({ fixed: ["robots-blocked"], added: [], notCompared: [] });
  });

  it("the AI bots' blocks removed while Googlebot and Bingbot run out of time in both audits: fixed", () => {
    const bots = [...TRIGGERS["ai-blocked"][0].input.geo.aiAccess.bots, ...TRIGGERS["ai-google-extended"][0].input.geo.aiAccess.bots];
    const input = withRobots(TRIGGERS["ai-blocked"][0].input, { pathAllowed: OUT_OF_TIME, bingAllowed: OUT_OF_TIME });
    const blocked = { ...input, geo: { ...input.geo, aiAccess: { ...input.geo.aiAccess, bots } } };
    const allowed = { ...input, geo: { ...input.geo, aiAccess: { ...input.geo.aiAccess, bots: bots.map((b) => ({ ...b, allowed: true })) } } };
    const t = compareRun(fxOf(record(blocked, T0), record(allowed, T0 + DAY)));
    expect(moved(t)).toEqual({ fixed: ["ai-blocked", "ai-google-extended"], added: [], notCompared: [] });
  });

  it("Bing's block isn't fixed when Googlebot runs out of time: Google's verdict decides whether it is folded into Google's", () => {
    // Both blocked, then Googlebot without a verdict: robots-blocked-bing comes out of the fold, robots-blocked goes.
    const both = TRIGGERS["robots-blocked"][1].input;
    const t = compareRun(fxOf(record(both, T0), record(withRobots(both, { pathAllowed: OUT_OF_TIME }), T0 + DAY)));
    expect(moved(t)).toEqual({ fixed: [], added: [], notCompared: [["robots-blocked", "verdicts-google"], ["robots-blocked-bing", "verdicts-google"], ["robots-too-complex", "verdicts-google"]] });
  });
  it("the fold gives each input its own reason, never the catch-all", () => {
    for (const why of FX_INPUTS) {
      const model = { since: T0, updatedFrom: null, updatedTo: null, fixed: [], added: [], open: [], notCompared: [{ id: "robots-blocked", name: "A finding", why }] };
      expect(notComparedItems(model)[0], why).not.toMatch(/it wasn't checked in both audits\.$/);
    }
  });
});

describe("robots.txt that stays too complex to check: still open, as it is in both audits", () => {
  it.each(TRIGGERS["robots-too-complex"].map((t) => [t.note, t.input]))("%s, twice: still open, the same findings as your audit", (note, input) => {
    const t = compareRun(fxOf(record(input, T0), record(input, T0 + DAY)));
    const n = record(input, T0).ids["robots-too-complex"];
    expect(t.open.map((x) => [x.id, x.before, x.after])).toEqual([["robots-too-complex", n, n]]);
    expect(t.notCompared).toEqual([]);
    expect(trackerLead(t)).toBe("Same findings as your audit");
  });

  it("through the store: the line says the same findings, 1 still open", () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 + DAY);
    const input = TRIGGERS["robots-too-complex"][0].input;
    const snap = snapshotOf(onpage, asAudit(input).tech, 90);
    let store = recordSnapshot({}, URL_, snap, T0).store;
    store = recordFindings(store, URL_, record(input, T0), T0).store;
    const r = recordSnapshot(store, URL_, { ...snap, score: 80 }, T0 + DAY);
    const { tracker } = recordFindings(r.store, URL_, record(input, T0 + DAY), T0 + DAY, { lastAt: r.lastAt });
    expect(trackerSentence(tracker)).toBe("Same findings as your audit 1 d ago: 1 still open");
  });

  it("in one audit only, the reason names the crawler that had no verdict, even when the AI checks ran in one audit only", () => {
    // Googlebot without a verdict (and the AI checks in), then Googlebot in time without the AI checks.
    const tooComplex = { ...TRIGGERS["robots-too-complex"][0].input, geo: { aiAccess: { cloudflareManaged: false, bots: [{ ...GPTBOT_OUT, ...ALLOWED, unchecked: undefined }] } } };
    const clean = withRobots(TRIGGERS["robots-too-complex"][0].input, { pathAllowed: ALLOWED });
    const t = compareRun(fxOf(record(tooComplex, T0), record(clean, T0 + DAY, { ai: false })));
    expect(moved(t)).toEqual({ fixed: [], added: [], notCompared: [["robots-too-complex", "verdicts-google"]] });
  });

  it("with another count isn't compared: a crawler more or fewer without a verdict is no fix", () => {
    const t = compareRun(fxOf(record(TRIGGERS["robots-too-complex"][2].input, T0), record(TRIGGERS["robots-too-complex"][0].input, T0 + DAY)));
    expect(t.open).toEqual([]);
    expect(t.notCompared.map((x) => [x.id, x.why])).toEqual([["robots-too-complex", "verdicts-google"]]);
  });
});

describe("the findings that need only robots.txt's answer stay compared when matching runs out of time", () => {
  /** robots.txt answered, but matching ran out of time for Googlebot, Bingbot and the AI bots. */
  const allOut = (input) => gptOut(withRobots(input, { pathAllowed: OUT_OF_TIME, bingAllowed: OUT_OF_TIME }));
  const noRobotsMeta = (input) => ({ ...input, onpage: { ...input.onpage, robots: "" } });
  it.each([
    ["copilot-noarchive", TRIGGERS["copilot-noarchive"][0].input, noRobotsMeta],
    ["copilot-nocache", TRIGGERS["copilot-nocache"][0].input, noRobotsMeta],
    ["copilot-legacy", TRIGGERS["copilot-legacy"][0].input, noRobotsMeta],
    ["local-refs", TRIGGERS["local-refs"][1].input, (input) => withRobots(input, { sitemaps: [] })],
    ["ai-cloudflare", TRIGGERS["ai-cloudflare"][0].input, (input) => ({ ...input, geo: { ...input.geo, aiAccess: { ...input.geo.aiAccess, cloudflareManaged: false } } })]
  ])("%s: fixed, and new the other way round, though no crawler got a verdict in the later audit", (id, input, fix) => {
    expect(FX_NEEDS[id]).toEqual(["robots"]);
    const found = record(input, T0);
    const gone = record(allOut(fix(input)), T0 + DAY);
    expect(found.ids[id]).toBe(1);
    expect(gone.ids[id]).toBeUndefined();
    expect(gone.ran.filter((x) => x.startsWith("verdicts"))).toEqual([]);
    expect(ids(compareRun(fxOf(found, gone)).fixed)).toContain(id);
    expect(ids(compareRun(fxOf(gone, { ...found, at: T0 + 2 * DAY })).added)).toContain(id);
  });
});
