// Step 25 of 1.1.0 (N5), the review round: every word a list of pages shows, pinned. The matrix's cells for each
// state and each title, description and H1 rule; the verdict line and its note for each kind of list; the
// summary across pages; the sections of the drawn card; and the CSV and Markdown exports, column by column.
// The rows are built by hand where a cell's rule is the point, and by checkUrlList where the parser matters.
import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { checkUrlList, rowFor, rowCells, crossPageIssues, listVerdict, listSummary } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { readRobots } from "../lib/technical.js";
import { urlListHtml } from "../lib/views/url-list.js";
import { buildUrlListCsv, buildUrlListMd } from "../lib/compare-export.js";
import { AI_BOTS, keepsOutOfAnswers } from "../lib/geo.js";

const SITE = "https://www.example.com";
const AT = new Date(2027, 0, 10, 12);
let Parser;
beforeAll(() => { Parser = new JSDOM("").window.DOMParser; });

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
/** A row as rowFor makes it, for a page these checks find nothing on, with what the case changes. */
const row = (p, over = {}) => ({
  url: `${SITE}${p}`, finalUrl: `${SITE}${p}`, status: 200, state: "ok", indexability: { level: "good", verdict: "Indexable" },
  title: `Title of ${p}`, titleChars: 20, description: `Description of ${p}`, descChars: 30, h1s: ["H"], h1Count: 1, canonical: `${SITE}${p}`,
  robots: "", xRobotsTag: "", hreflang: 0, schemaTypes: [], words: 300, lowText: false, ai: null, findings: [], ...over
});
const f = (id, severity = "medium") => ({ id, severity, title: `The ${id} finding`, fix: `Fix the ${id} finding.` });
const NONE = { dupTitles: [], dupDescs: [], lowText: [], notLoaded: [] };
const result = (rows, more = {}) => ({ rows, siteFindings: [], stopped: null, checkedAt: AT.getTime(), ...more });

/** An RFC 4180 reader for the tests: quoted cells, "" for a quote. */
function readCsv(text, sep = ",") {
  const lines = [];
  let line = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { line.push(cell); cell = ""; } else if (c === "\r" && text[i + 1] === "\n") { line.push(cell); lines.push(line); line = []; cell = ""; i++; } else cell += c;
  }
  line.push(cell);
  lines.push(line);
  const [head, ...rest] = lines;
  return rest.map((l) => Object.fromEntries(head.map((h, i) => [h, l[i]])));
}

describe("rowCells: the matrix's words, each with its kind", () => {
  it("the Status cell for every state, and Problems 'Not checked' for each row the rules didn't run on", () => {
    const cases = [
      [{ state: "ok" }, ["OK (200)", "good"]],
      [{ state: "redirect", finalUrl: `${SITE}/new/`, redirected: true }, ["Redirects to /new/, which answers 200", "warn"]],
      [{ state: "error", status: 404, finalUrl: `${SITE}/gone/`, redirected: true }, ["Redirects to /gone/, which answers 404", "bad"]],
      [{ state: "other-site", finalUrl: "https://shop.example.net/x" }, ["Redirects to another site (shop.example.net)", "warn"]],
      [{ state: "error", status: 404 }, ["Error (404)", "bad"]],
      [{ state: "error", status: 500 }, ["Server error (500)", "bad"]],
      [{ state: "timeout", status: 0 }, ["Timed out", "bad"]],
      [{ state: "refused", status: 403 }, ["Refused (403)", "bad"]],
      [{ state: "rate-limit", status: 429 }, ["Asked to slow down (429)", "warn"]],
      [{ state: "busy", status: 503 }, ["Busy (503)", "warn"]],
      [{ state: "bot-check" }, ["Bot check", "warn"]],
      [{ state: "not-html" }, ["Not HTML", "warn"]],
      [{ state: "local-redirect", status: 302 }, ["Redirects to a local address", "bad"]],
      [{ state: "failed", status: 0 }, ["No answer", "bad"]],
      [{ state: "not-checked", status: 0 }, ["Not checked", "info"]]
    ];
    for (const [over, status] of cases) expect(rowCells(row("/p", over), NONE).status, over.state).toEqual(status);
    for (const state of ["timeout", "refused", "rate-limit", "busy", "bot-check", "not-html", "local-redirect", "failed", "not-checked", "other-site"]) {
      const c = rowCells(row("/p", { state, indexability: null }), NONE);
      expect([c.indexable, c.title, c.description, c.h1, c.problems], state).toEqual(Array(5).fill(["Not checked", "info"]));
    }
    // An error page's own finding is counted.
    expect(rowCells(row("/p", { state: "error", status: 404, findings: [f("http-error", "high")] }), NONE).problems).toEqual(["1 · High", "bad"]);
  });

  it("the Title cell: missing, shared, too long, too short, not judged, OK", () => {
    const title = (over, cross = NONE) => rowCells(row("/p", over), cross).title;
    expect(title({ findings: [f("title-missing", "critical")] })).toEqual(["Missing", "bad"]);
    expect(title({}, { ...NONE, dupTitles: [{ text: "T", urls: [`${SITE}/p`, `${SITE}/q`] }] })).toEqual(["Same on 2 pages", "warn"]);
    expect(title({ findings: [f("title-long")] })).toEqual(["Too long", "warn"]);
    expect(title({ findings: [f("title-short", "low")] })).toEqual(["Too short", "warn"]);
    expect(title({ lowText: true, findings: [] })).toEqual(["Not judged", "info"]);
    expect(title({})).toEqual(["OK", "good"]);
  });

  it("the Description cell: outside <head>, missing, shared, too long, too short, not judged, OK", () => {
    const desc = (over, cross = NONE) => rowCells(row("/p", over), cross).description;
    expect(desc({ findings: [f("desc-body", "high")] })).toEqual(["Outside <head>", "bad"]);
    expect(desc({ findings: [f("desc-missing")] })).toEqual(["Missing", "warn"]);
    expect(desc({}, { ...NONE, dupDescs: [{ text: "D", urls: [`${SITE}/p`, `${SITE}/q`, `${SITE}/r`] }] })).toEqual(["Same on 3 pages", "warn"]);
    expect(desc({ findings: [f("desc-long", "low")] })).toEqual(["Too long", "warn"]);
    expect(desc({ findings: [f("desc-short", "low")] })).toEqual(["Too short", "warn"]);
    expect(desc({ lowText: true })).toEqual(["Not judged", "info"]);
    expect(desc({})).toEqual(["OK", "good"]);
  });

  it("the H1 cell: none, several, one, not judged; an H1 hidden in the HTML is information, as no rule here judges it", () => {
    const h1 = (over) => rowCells(row("/p", over), NONE).h1;
    expect(h1({ h1Count: 0, findings: [f("h1-missing", "high")] })).toEqual(["Missing", "bad"]);
    expect(h1({ h1Count: 2 })).toEqual(["2 H1s", "warn"]);
    expect(h1({ h1Count: 1 })).toEqual(["One", "good"]);
    expect(h1({ lowText: true })).toEqual(["Not judged", "info"]);
    // Its only H1 is [hidden]: no finding, so the row's Problems says None, and the cell doesn't contradict it.
    const hidden = rowCells(row("/p", { h1Count: 0, h1s: [] }), NONE);
    expect([hidden.h1, hidden.problems]).toEqual([["Hidden", "info"], ["No problems", "good"]]);
  });

  it("the Problems cell: the count and the worst severity, with Needle's severity kinds (low has no symbol, review minor 10)", () => {
    const problems = (findings, cross = NONE) => rowCells(row("/p", { findings }), cross).problems;
    expect(problems([])).toEqual(["No problems", "good"]);
    expect(problems([f("og-image", "low")])).toEqual(["1 · Low", "neutral"]);
    expect(problems([f("og-image", "low"), f("lang")])).toEqual(["2 · Medium", "warn"]);
    expect(problems([f("og-image", "low"), f("title-missing", "critical"), f("lang")])).toEqual(["3 · Critical", "bad"]);
    // A shared title counts as a medium problem of the row.
    expect(problems([f("og-image", "low")], { ...NONE, dupTitles: [{ text: "T", urls: [`${SITE}/p`, `${SITE}/q`] }] })).toEqual(["2 · Medium", "warn"]);
  });

  it("a noindex page with no description and a 200-character title: Title and Description aren't judged, never OK", () => {
    const url = `${SITE}/private`;
    const html = `<!doctype html><html lang="en"><head><title>${"Long title words ".repeat(12)}</title><meta name="robots" content="noindex">
      <meta name="viewport" content="width=device-width"><link rel="canonical" href="${url}"></head><body><h1>x</h1><p>${words(200)}</p></body></html>`;
    const origin = { robotsTxt: readRobots({ ok: true, status: 200, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow:\n" }), skipRobots: false, spent: 0 };
    const r = rowFor(url, { ok: true, status: 200, url, redirected: false, headers: { "content-type": "text/html" }, text: html },
      { origin, parse: (h, u) => serverOnpage(h, u, Parser), measure: {}, at: AT });
    expect(r.findings.map((x) => x.id)).toContain("noindex-meta");
    const c = rowCells(r, crossPageIssues([r]));
    expect([c.title, c.description]).toEqual([["Not judged (noindex)", "info"], ["Not judged (noindex)", "info"]]);
    const csv = readCsv(buildUrlListCsv(result([r])))[0];
    expect([csv["Title problem"], csv["Description problem"]]).toEqual(["", ""]);
    // A missing title is still a problem on a noindex page.
    expect(rowCells(row("/p", { findings: [f("noindex-meta", "critical"), f("title-missing", "critical")] }), NONE).title).toEqual(["Missing", "bad"]);
  });
});

describe("listVerdict: the line and its note for each kind of list", () => {
  it("nothing checked, nothing readable, nothing answered", () => {
    expect(listVerdict(result([row("/a", { state: "not-checked", status: 0 }), row("/b", { state: "not-checked", status: 0 })])))
      .toEqual({ kind: "info", text: "No page was checked" });
    expect(listVerdict(result([row("/a", { state: "refused", status: 403 }), row("/b", { state: "refused", status: 403 })])))
      .toEqual({ kind: "warn", text: "None of these pages could be read", note: "The status of each page says why. Open one to see what happens." });
    expect(listVerdict(result([row("/a", { state: "failed", status: 0 })])).text).toBe("None of the pages answered");
  });

  it("names the pages that weren't read in its note, in the singular and the plural", () => {
    const one = listVerdict(result([row("/a"), row("/b", { state: "refused", status: 403 })]));
    expect(one).toEqual({ kind: "good", text: "No problems found by these checks on this page", note: "1 page wasn't read, so these checks didn't run on it: see its status." });
    const two = listVerdict(result([row("/a"), row("/b", { state: "timeout", status: 0 }), row("/c", { state: "bot-check" })]));
    expect(two.note).toBe("2 pages weren't read, so these checks didn't run on them: see their status.");
    // Pages not reached, and the answer that stopped the run, aren't counted as checked.
    expect(listVerdict(result([row("/a"), row("/b", { state: "rate-limit", status: 429 }), row("/c", { state: "not-checked", status: 0 })])))
      .toEqual({ kind: "good", text: "No problems found by these checks on this page" });
  });

  it("a page whose only problem is a title it shares with another is a smaller problem", () => {
    const rows = [row("/a", { title: "Same" }), row("/b", { title: "Same" })];
    expect(listVerdict(result(rows))).toEqual({ kind: "warn", text: "No critical or high problems; 2 of 2 pages have smaller ones" });
  });

  it("little server text on half of the pages or more: says so instead of judging them (review M4)", () => {
    const low = (p) => row(p, { lowText: true, words: 10 });
    expect(listVerdict(result([low("/a"), low("/b"), row("/c"), row("/d")])))
      .toEqual({ kind: "warn", text: "Half of these pages have little text in the server HTML, so this check can't judge them",
        note: "They are probably built with JavaScript, which Google runs later. Open a page for its full audit." });
    expect(listVerdict(result([low("/a"), low("/b"), low("/c"), row("/d")])).text).toBe("Most of these pages have little text in the server HTML, so this check can't judge them");
    // With a page not read: why first, then the pages not read.
    expect(listVerdict(result([low("/a"), low("/b"), row("/c"), row("/d", { state: "timeout", status: 0 })])).note)
      .toBe("They are probably built with JavaScript, which Google runs later. Open a page for its full audit. 1 page wasn't read, so these checks didn't run on it: see its status.");
    expect(listVerdict(result([low("/a"), row("/b"), row("/c")])).kind).toBe("good");
  });

  it("a ✗ the server HTML shows stays, and its note still says most pages couldn't be judged on their text", () => {
    const shell = (p) => row(p, { lowText: true, words: 10, findings: [f("viewport", "high")] });
    const v = listVerdict(result([shell("/a"), shell("/b"), shell("/c"), row("/d", { state: "refused", status: 403 })]));
    expect(v).toEqual({ kind: "bad", text: "3 of 3 pages have a critical or high problem",
      note: "1 page wasn't read, so these checks didn't run on it: see its status. Most of these pages have little text in the server HTML: title, description, headings, canonical and og:image weren't judged on them. They are probably built with JavaScript, which Google runs later. Open a page for its full audit." });
  });
});

describe("listSummary and crossPageIssues: what the pages share", () => {
  it("adds the shared descriptions, takes the worst severity of one ID, and sorts by severity, then pages, then name", () => {
    const rows = [
      row("/a", { description: "Shared", findings: [f("hreflang", "low"), f("og-image", "low"), f("lang"), f("title-long")] }),
      row("/b", { description: "Shared", findings: [f("hreflang", "high"), f("og-image", "low"), f("title-long")] }),
      row("/c", { findings: [f("og-image", "low"), f("viewport", "high")] }),
      row("/d", { state: "refused", status: 403 })
    ];
    const sum = listSummary(result(rows));
    expect(sum.lines.map((l) => [l.id, l.severity, l.count])).toEqual([
      ["hreflang", "high", 2], ["viewport", "high", 1], ["title-long", "medium", 2], ["lang", "medium", 1], ["og-image", "low", 3], ["dup-desc", "low", 1]
    ]);
    // Within a severity, more pages come first, even when the name sorts later ("Title may be cut off" after "No language").
    expect(sum.lines.find((l) => l.id === "title-long").label > sum.lines.find((l) => l.id === "lang").label).toBe(true);
    expect(sum.lines.find((l) => l.id === "dup-desc")).toMatchObject({ label: "Same description on several pages", groups: [{ text: "Shared", urls: [`${SITE}/a`, `${SITE}/b`] }] });
  });

  it("lists refused, failed, timed-out and bot-checked pages as not loaded", () => {
    const rows = ["timeout", "failed", "refused", "bot-check", "not-html", "not-checked"].map((state, i) => row(`/${i}`, { state, status: 0 }));
    expect(crossPageIssues(rows).notLoaded.map((p) => p.state)).toEqual(["timeout", "failed", "refused", "bot-check"]);
  });
});

describe("the drawn card's sections", () => {
  const html = (rows, more) => {
    const box = new JSDOM("").window.document.createElement("div");
    box.innerHTML = urlListHtml(result(rows, more), { host: "www.example.com" });
    return box;
  };

  it("draws the verdict's note, the stop notice, the low-text line and the site findings, all escaped", () => {
    const box = html([row("/a"), row("/a2"), row("/b", { lowText: true, words: 3 }), row("/c", { state: "refused", status: 403 })], {
      stopped: { reason: "user" },
      siteFindings: [{ origin: SITE, id: "robots-unreachable", severity: "high", title: "robots.txt <b>unreachable</b>", fix: "Fix <script>it</script>." }]
    });
    expect(box.querySelector(".notice strong").textContent).toBe("Stopped. 4 of 4 pages were checked.");
    expect([...box.querySelectorAll("p.muted")].map((p) => p.textContent)).toContain("1 page wasn't read, so these checks didn't run on it: see its status.");
    const low = [...box.querySelectorAll("details")].find((d) => d.querySelector("summary").textContent.includes("Little text in the server HTML"));
    expect(low.querySelector("summary .tag.info").textContent).toBe("Information");
    expect(low.textContent).toContain("/b");
    const site = box.querySelector("h4 + ul");
    expect(box.querySelector("h4").textContent).toBe("Site");
    expect(site.textContent).toContain("robots.txt <b>unreachable</b> (www.example.com)");
    expect(site.textContent).toContain("Fix <script>it</script>.");
    expect(site.querySelector("b, script")).toBeNull();
    expect(site.querySelector(".tag").className).toBe("tag bad");
  });

  it("a low severity line has no symbol, as in Fix this first", () => {
    const box = html([row("/a", { findings: [f("og-image", "low")] })]);
    const tagEl = box.querySelector(".list-across summary .tag");
    expect([tagEl.className, tagEl.textContent, tagEl.querySelector(".tag-sym")]).toEqual(["tag neutral", "Low", null]);
  });

  it("ten pages or more get a skip button past the table, as every other long list (03d09a8)", () => {
    const ten = html(Array.from({ length: 10 }, (_, i) => row(`/p${i}`)));
    const skip = ten.querySelector("[data-skip-list]");
    expect(skip.textContent).toBe("Skip past the 10 pages");
    expect(skip.dataset.skipList).toBe("list-pages");
    expect(ten.querySelector("#list-pages").classList.contains("list-scroll")).toBe(true);
    // The button comes before the region it skips.
    expect(skip.compareDocumentPosition(ten.querySelector("#list-pages")) & 4).toBe(4);
    expect(html(Array.from({ length: 9 }, (_, i) => row(`/p${i}`))).querySelector("[data-skip-list]")).toBeNull();
  });
});

describe("the exports, column by column", () => {
  const answer = (url, text, { status = 200, headers = {} } = {}) => ({ ok: status < 400, status, url, redirected: false, text, truncated: false, ms: 1,
    headers: { "content-type": "text/html", ...headers } });
  const page = (p, title) => `<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="The same description on two pages of this site, long enough to be shown whole in results.">
    <meta name="viewport" content="width=device-width"><link rel="canonical" href="${SITE}${p}"><meta property="og:image" content="${SITE}/i.png"></head><body><h1>Heading ${p}</h1><p>${words(200)}</p></body></html>`;
  let res;
  beforeAll(async () => {
    const urls = [`${SITE}/a`, `${SITE}/b`, `${SITE}/c`];
    const pages = {
      [urls[0]]: answer(urls[0], page("/a", "A title of exactly seventy characters, which is longer than sixty, ok.")),
      [urls[1]]: answer(urls[1], page("/b", "A good title for the second page here")),
      [urls[2]]: answer(urls[2], "", { status: 403 })
    };
    res = await checkUrlList(urls, {
      fetchPage: async (u) => pages[u], fetchRobots: async (o) => answer(`${o}/robots.txt`, "User-agent: *\nDisallow:\n", { headers: { "content-type": "text/plain" } }),
      parse: (h, u) => serverOnpage(h, u, Parser), measure: {}, at: AT, pause: () => Promise.resolve()
    });
    // As when robots.txt was too complex to check for this page's AI bots.
    res.rows[1].ai = { ...res.rows[1].ai, unchecked: true };
  });

  it("CSV: each column holds what the matrix and the row say; a page not read has no count", () => {
    const [a, b, c] = readCsv(buildUrlListCsv(res));
    const answerBots = AI_BOTS.filter(keepsOutOfAnswers).length;
    expect(a).toMatchObject({
      "Page URL": `${SITE}/a`, "Final URL": `${SITE}/a`, "Status code": "200", Status: "OK (200)", Indexable: res.rows[0].indexability.verdict,
      "Title characters": "70", "Title problem": "Too long", "Same title on (pages)": "", "Description problem": "Same on 2 pages", "Same description on (pages)": "2",
      "H1 count": "1", "First H1": "Heading /a", Canonical: `${SITE}/a`, "hreflang links": "0", "AI answer bots allowed": String(answerBots), "AI answer bots blocked": "",
      Problems: "2", "Worst severity": "Medium", "Problem list": "Title may be cut off in results"
    });
    expect(b).toMatchObject({ "Title problem": "", "AI answer bots allowed": "", Problems: "1", "Worst severity": "Low", "Problem list": "" });
    expect(c).toMatchObject({ "Status code": "403", Status: "Refused (403)", Indexable: "", Title: "", "Title characters": "", "Title problem": "",
      "H1 count": "", Problems: "", "Worst severity": "", "Problem list": "" });
  });

  it("CSV for Excel: a byte order mark, and the separator the reader chose", () => {
    const csv = buildUrlListCsv(res, { forExcel: true, separator: ";" });
    expect(csv.startsWith("﻿Page URL;Final URL;Status code;")).toBe(true);
    expect(readCsv(csv.slice(1), ";")[0]["Status code"]).toBe("200");
    expect(buildUrlListCsv(res).startsWith("Page URL,")).toBe(true);
  });

  it("Markdown: the stop notice, the site findings, and each page's problems with their fixes for the developer", () => {
    const md = buildUrlListMd({ ...res, stopped: { reason: "user" },
      siteFindings: [{ origin: SITE, id: "robots-unreachable", severity: "high", title: "robots.txt can't be reached", fix: "Make it answer [200](x)." }] }, { host: "www.example.com" });
    expect(md).toContain("**Stopped. 3 of 3 pages were checked.**");
    expect(md).toContain("### Site\n\n- **robots.txt can't be reached** (high, https\\://www\\.example.com): Make it answer \\[200\\](x).");
    const byPage = md.slice(md.indexOf("## Problems by page"));
    expect(byPage).toContain("- /a\n  - **Title is 70 characters and may be cut off** (medium): Shorten it, with the most important words first.");
  });
});
