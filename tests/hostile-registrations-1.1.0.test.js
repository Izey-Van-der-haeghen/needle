// @vitest-environment jsdom
// Step 2 of 1.1.0: the hostile-page harness (tests/helpers/hostile-page.js) loads a registration per
// feature from two folders, so a feature adds a file instead of editing the shared helper, and
// tests/popup-hostile-page.test.js stays the one test that visits everything:
//   tests/helpers/boxes/<feature>.js         the result boxes a feature's button fills, and how to fill them
//   tests/helpers/report-parts/<feature>.js  the hostile input a feature's report section reads
import { describe, it, expect, afterEach, vi } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BOX_REGISTRATIONS, REPORT_PART_REGISTRATIONS, RESULT_BOXES, hostileReport, hostileOptions, hostileFetch, MARK } from "./helpers/hostile-page.js";
import { pageFetchAll } from "../lib/page-fetch.js";
import { REPORT_PARTS } from "../lib/export.js";
import { parseRobots } from "../lib/robots.js";
import { aiProductVerdicts } from "../lib/ai-verdict.js";
import { readUsagePrefs } from "../lib/ai-prefs.js";

const HELPERS = path.join(path.dirname(fileURLToPath(import.meta.url)), "helpers");
const filesIn = (dir) => readdirSync(path.join(HELPERS, dir)).filter((f) => f.endsWith(".js")).sort();

describe("the hostile-page harness loads every feature's registration", () => {
  it("one per file in tests/helpers/boxes: its boxes join RESULT_BOXES, and it says how to fill them", () => {
    expect(filesIn("boxes").length).toBeGreaterThan(0);
    expect(BOX_REGISTRATIONS.map((r) => r.file)).toEqual(filesIn("boxes"));
    for (const r of BOX_REGISTRATIONS) {
      expect(Array.isArray(r.boxes) && r.boxes.length, r.file).toBeTruthy();
      expect(typeof r.visit, r.file).toBe("function");
      for (const id of r.boxes) expect(RESULT_BOXES, r.file).toContain(id);
    }
    expect(new Set(RESULT_BOXES).size).toBe(RESULT_BOXES.length);
  });

  it("one per file in tests/helpers/report-parts: its hostile input reaches the report", async () => {
    expect(filesIn("report-parts").length).toBeGreaterThan(0);
    expect(REPORT_PART_REGISTRATIONS.map((r) => r.file)).toEqual(filesIn("report-parts"));
    for (const r of REPORT_PART_REGISTRATIONS) expect(typeof r.reportInput, r.file).toBe("function");
    // Not vacuous: the speed section shows the hostile error texts its registration gives.
    const offpage = (await hostileReport()).getElementById("offpage");
    expect(offpage.textContent).toContain(MARK);
    expect(offpage.querySelectorAll(`[${MARK}]`)).toHaveLength(0);
  });
});

describe("the hostile report: every section, and the fields of every registration", () => {
  const saved = { ...REPORT_PARTS };
  afterEach(() => Object.assign(REPORT_PARTS, saved));
  const elements = (doc) => [...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120));

  it("draws Fix this first and Technical from the hostile page and server, as text", async () => {
    const doc = await hostileReport();
    expect(elements(doc)).toEqual([]);
    for (const id of ["fix-first", "meta", "ai", "technical", "offpage"]) {
      expect(doc.getElementById(id)?.textContent, id).toContain(MARK);
    }
    // The server's answer: its headers and the sitemaps robots.txt names are the hostile ones.
    const header = [...doc.querySelectorAll("#technical th")].find((th) => th.textContent === "x-robots-tag");
    expect(header?.nextElementSibling.textContent).toContain(MARK);
    expect(doc.querySelector("#technical ul.code")?.textContent).toContain(MARK);
  });

  // Three features add their hostile input in three files: two to the server check, one to the page.
  // Each anchor draws its own field, as the features' steps will (crawler view, X5's refresh rows, N2).
  const regs = [
    { file: "report-parts/crawler-view.js", reportInput: ({ PAYLOAD }) => ({ technical: { raw: { view: { title: `${PAYLOAD}view` } } } }) },
    { file: "report-parts/refresh.js", reportInput: ({ PAYLOAD }) => ({ technical: { refresh: `${PAYLOAD}refresh` } }) },
    { file: "report-parts/a11y.js", reportInput: ({ PAYLOAD }) => ({ onpage: { a11y: { examples: [`${PAYLOAD}a11y`] } } }) },
    { file: "boxes/platform.js", onpage: ({ hostile }) => ({ generators: hostile(["WordPress 6.7"]) }) },
    // A value that is an object but not a plain one replaces what is there, as a whole.
    { file: "report-parts/this-visit.js", reportInput: () => ({ now: new Date(2027, 1, 1, 12) }) }
  ];
  const drawParts = () => {
    REPORT_PARTS.crawlerView = (i, h) => `<p data-part="view">${h.esc(i.technical.raw.view.title)} ${h.esc(i.technical.status)}</p>`;
    REPORT_PARTS.refreshRows = (i, h) => [["Refresh", `<span data-part="refresh">${h.esc(i.technical.refresh)}</span>`]];
    REPORT_PARTS.a11y = (i, h) => `<section id="a11y"><p data-part="a11y">${h.esc(i.onpage.a11y.examples[0])}</p></section>`;
    REPORT_PARTS.platform = (i, h) => `<p data-part="platform">${h.esc(i.onpage.generators.join(", "))}</p>`;
  };

  it("merges each registration's fields into the input: two extend technical, one onpage, one the page itself", async () => {
    drawParts();
    const doc = await hostileReport(regs);
    expect(elements(doc)).toEqual([]);
    const part = (k) => doc.querySelector(`[data-part="${k}"]`)?.textContent;
    expect(part("view")).toMatch(new RegExp(`${MARK}>view 200$`)); // the base server check is kept around it
    expect(part("refresh")).toContain(`${MARK}>refresh`);
    expect(part("a11y")).toContain(`${MARK}>a11y`);
    expect(part("platform")).toContain(`${MARK}>WordPress 6.7`);
    expect(doc.querySelector("footer").textContent).toMatch(/1 February 2027/);
    // The page's other fields stay hostile, and the page the popup reads gains the same field.
    expect(doc.querySelector("#meta").textContent).toContain(MARK);
    expect(hostileOptions(regs).onpage.generators).toEqual([expect.stringContaining(`${MARK}>WordPress 6.7`)]);
  });

  it("throws when two registrations set the same field, or one sets a field inside the other's", async () => {
    const twice = [regs[1], { file: "report-parts/other.js", reportInput: () => ({ technical: { refresh: "again" } }) }];
    await expect(hostileReport(twice)).rejects.toThrow("report-parts/other.js sets the report's technical.refresh, which report-parts/refresh.js sets already");
    const inside = [{ file: "report-parts/a.js", reportInput: () => ({ technical: { raw: { view: "text" } } }) }, regs[0]];
    await expect(hostileReport(inside)).rejects.toThrow("report-parts/crawler-view.js sets the report's technical.raw.view, which report-parts/a.js sets already");
    const page = [regs[3], { file: "boxes/other.js", onpage: () => ({ generators: [] }) }];
    expect(() => hostileOptions(page)).toThrow("boxes/other.js sets the page's generators, which boxes/platform.js sets already");
  });
});

// A feature's checks read pages the hostile server doesn't have yet (another host, a made-up address, a
// gzip file), or need a line in a page it has (an OAI-SearchBot group in robots.txt, a refresh tag in the
// page). Either file may export serve(pages, kit) and fetch(url, kit), so it needn't edit the helper.
describe("the hostile server: what a registration serves and answers", () => {
  const SITE = "https://www.riverside-bikes.example";
  const ROBOTS = `${SITE}/robots.txt`;
  const STAGING = "https://staging.riverside-bikes.example/repairs/";
  const MADE_UP = `${SITE}/needle-404-check-abc123def456`;
  /** What the tab's pageFetchAll answers, through the scripting stub loadPopup gets. */
  const tab = async (options, requests) => (await options.scripting({ func: pageFetchAll, args: [requests] }))[0].result;
  const tagFor = (doc, ua) => [...doc.querySelectorAll("#ai div")].find((d) => d.querySelector("strong")?.textContent === ua)?.querySelector(".tag")?.textContent;

  afterEach(() => { vi.unstubAllGlobals(); hostileOptions(); });

  const serving = [
    { file: "report-parts/ai-products.js", serve: (pages) => { pages[ROBOTS].text += "\nUser-agent: OAI-SearchBot\nDisallow: /\n"; } },
    { file: "report-parts/refresh.js", serve: (pages, { PAYLOAD }) => { pages[`${SITE}/repairs/`].headers.link = `<${SITE}/>; rel="${PAYLOAD}header"`; } },
    { file: "boxes/other-page.js", serve: (pages, { PAYLOAD, escapeXml }) => { pages[`${SITE}/other/`] = { status: 200, headers: { "content-type": "text/html" }, text: `<title>${escapeXml(PAYLOAD)}</title>` }; } }
  ];

  it("serve(pages, kit) adds to a page and adds a page: the tab reads both, and the helper's attempts stay", async () => {
    const [robots, other] = await tab(hostileOptions(serving), [{ url: ROBOTS }, { url: `${SITE}/other/` }]);
    expect(robots.text).toMatch(/\nUser-agent: OAI-SearchBot\nDisallow: \/\n$/);
    expect(robots.text).toContain(`User-agent: "'><img src=x onerror=1 ${MARK}>`);
    expect(other).toMatchObject({ ok: true, status: 200 });
    expect(other.text).toContain(MARK);
  });

  it("serve(pages, kit) reaches the report too: its server check and its AI check read the same server", async () => {
    // Without registrations: boxes/ai-products.js serves an OAI-SearchBot group of its own.
    expect(tagFor(await hostileReport([]), "OAI-SearchBot")).toMatch(/allowed/);
    const doc = await hostileReport(serving);
    expect(tagFor(doc, "OAI-SearchBot")).toMatch(/blocked/);
    const header = [...doc.querySelectorAll("#technical th")].find((th) => th.textContent === "link");
    expect(header?.nextElementSibling.textContent).toContain(`${MARK}>header`);
    expect(doc.querySelectorAll(`[${MARK}]`)).toHaveLength(0);
  });

  it("fetch(url, kit) answers the popup's own fetch() first; the addresses it leaves keep the helper's answers", async () => {
    const regs = [{ file: "boxes/release.js", fetch: (url, { answer, PAYLOAD }) => url === STAGING ? answer(`${STAGING}?q=${PAYLOAD}`, `<title>${PAYLOAD}</title>`, { redirected: true }) : undefined }];
    hostileOptions(regs);
    const staging = await hostileFetch(STAGING);
    expect(staging).toMatchObject({ ok: true, status: 200, redirected: true });
    expect(staging.url).toContain(MARK);
    expect(await staging.text()).toContain(MARK);
    expect(await (await hostileFetch("https://www.rival.example/")).text()).toContain("Rival Bikes");
    expect((await hostileFetch("https://nowhere.example/")).status).toBe(404);
  });

  it("an address fetch(url, kit) answers reaches the tab through the real pageFetchAll, never the global fetch()", async () => {
    const regs = [{ file: "boxes/missing-page.js", fetch: (url, { answer, PAYLOAD }) => url === MADE_UP ? answer(`${SITE}/?q=${PAYLOAD}`, `<p>${PAYLOAD}</p>`.repeat(20), { redirected: true }) : undefined }];
    const global = vi.fn();
    vi.stubGlobal("fetch", global);
    const [made, page] = await tab(hostileOptions(regs), [{ url: MADE_UP, maxBytes: 100 }, { url: `${SITE}/repairs/` }]);
    // The real one follows the answer's final address and stops reading at maxBytes; the stand-in does neither.
    expect(made).toMatchObject({ ok: true, status: 200, redirected: true, truncated: true });
    expect(made.url).toContain(MARK);
    expect(made.text).toHaveLength(100);
    expect(page.text).toContain(MARK); // the rest is still served by the helper
    expect(global).not.toHaveBeenCalled();
  });

  it("throws when two registrations answer the same address, or one takes an attempt away from the server", async () => {
    const a = { file: "boxes/a.js", fetch: (url, { answer }) => url === STAGING ? answer(url, "a") : undefined };
    const b = { file: "report-parts/b.js", fetch: (url, { answer }) => url === STAGING ? answer(url, "b") : undefined };
    hostileOptions([a, b]);
    await expect(hostileFetch(STAGING)).rejects.toThrow(`report-parts/b.js answers ${STAGING}, which boxes/a.js answers already`);
    hostileOptions([{ file: "boxes/later.js", fetch: async (url, { answer }) => answer(url, "late") }]);
    await expect(hostileFetch(STAGING)).rejects.toThrow(`boxes/later.js's fetch() answers ${STAGING} with a promise: give the answer itself`);
    expect(() => hostileOptions([{ file: "report-parts/x.js", serve: (pages) => { pages[ROBOTS].text = "User-agent: *\nDisallow:\n"; } }]))
      .toThrow(`report-parts/x.js takes an attempt away from ${ROBOTS}, which the helper serves`);
    expect(() => hostileOptions([serving[2], { file: "boxes/y.js", serve: (pages) => { pages[`${SITE}/other/`] = { status: 404, headers: {}, text: "" }; } }]))
      .toThrow(`boxes/y.js takes an attempt away from ${SITE}/other/, which boxes/other-page.js serves`);
    expect(() => hostileOptions([{ file: "boxes/z.js", serve: (pages) => { pages[`${SITE}/clean/`] = { status: 200, headers: {}, text: "<p>Fine</p>" }; } }]))
      .toThrow(`boxes/z.js serves ${SITE}/clean/ without an attempt in it`);
  });
});

// Step 4h of 1.1.0: C1 (one verdict per AI product) and X9 (usage preferences) in the shared harness.
// boxes/ai-products.js serves two robots.txt groups whose texts carry the attempt: OAI-SearchBot (also
// named by the attempt, with a Content-Signal line and a Disallow rule that carry it, and "Disallow: /")
// and __usage_ai-training (an Allow rule for the page's index.html that carries it, which Google's parser
// also reads as the page's directory, so it matches). The popup's hostile run draws both: its box
// "usage-prefs" joins RESULT_BOXES, and its visit waits for the AI products card to show ChatGPT search
// kept out by that group. hostileReport() draws the report's two sections from the same server.
describe("C1 and X9 in the hostile harness: the AI products card and the usage preferences", () => {
  const SITE = "https://www.riverside-bikes.example";
  const ROBOTS = `${SITE}/robots.txt`;
  const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
  const robotsServed = async (regs) => {
    const options = hostileOptions(regs);
    return (await options.scripting({ func: pageFetchAll, args: [[{ url: ROBOTS }]] }))[0].result[0].text;
  };
  const text = (el) => el.textContent.replace(/\s+/g, " ").trim();
  /** A tag as a screen reader reads it: its word, without the aria-hidden symbol. */
  const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };

  afterEach(() => hostileOptions());

  it("loads boxes/ai-products.js: its usage-preferences block joins RESULT_BOXES", () => {
    expect(filesIn("boxes")).toContain("ai-products.js");
    const reg = BOX_REGISTRATIONS.find((r) => r.file === "ai-products.js");
    expect(reg?.boxes).toEqual(["usage-prefs"]);
    expect(typeof reg?.serve).toBe("function");
    expect(RESULT_BOXES).toContain("usage-prefs");
  });

  it("serves an OAI-SearchBot group and a __usage_ai-training group whose texts carry the attempt, after the helper's", async () => {
    const base = await robotsServed([]);
    const robots = await robotsServed();
    expect(robots.startsWith(base)).toBe(true); // every attempt the helper serves stays
    const groups = parseRobots(robots, { extras: true });
    const oai = groups.find((g) => g.uas.includes("oai-searchbot"));
    expect(oai).toMatchObject({ names: ["OAI-SearchBot", PAYLOAD], allow: [], disallow: [`/${PAYLOAD}`, "/"],
      other: [{ key: "content-signal", val: `search=yes, ai-train=no, note=${PAYLOAD}"` }] });
    const training = groups.find((g) => g.uas.includes("__usage_ai-training"));
    expect(training).toMatchObject({ names: ["__usage_ai-training"], allow: [`/repairs/index.html${PAYLOAD}`], disallow: ["/"] });
  });

  it("draws the report's usage preferences from that robots.txt with the attempt as text, and its AI products section from the same file", async () => {
    const doc = await hostileReport();
    expect([...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120))).toEqual([]);

    // The AI products section: ten rows, ChatGPT search kept out by the rule that matched the page ("/"),
    // not by the one with the attempt, which matches no path.
    const rows = [...doc.querySelectorAll("#ai table.ai-products tr")];
    expect(rows).toHaveLength(10);
    const chatgpt = rows.find((tr) => tr.querySelector("th").textContent === "ChatGPT search");
    expect(word(chatgpt.querySelector(".tag"))).toBe("kept out");
    expect(chatgpt.querySelector("td > div").textContent).toMatch(/^robots\.txt blocks OAI-SearchBot \(Disallow: \/\)\. /);
    // The card quotes only rules that matched the page's path, and a path never holds < > or ". The day it
    // shows the attempt, it shows other page text: add "ai-products-slot" to boxes/ai-products.js's boxes.
    // (Its escaping in the report: the next test, with a registration's own verdicts.)
    expect(doc.querySelector("#ai table.ai-products").textContent).not.toContain(MARK);

    // The usage preferences: the group's names and its Content-Signal line, and the training group's rule.
    const prefs = doc.querySelector("#ai #usage-prefs-report");
    expect(prefs).not.toBeNull();
    expect(text(prefs)).toContain(`Content-Signal (Cloudflare), in the group for OAI-SearchBot and ${PAYLOAD}: search=yes, ai-train=no, note=${PAYLOAD}"`);
    expect(text(prefs)).toContain("Applies to 1 of the");
    expect(text(prefs)).toContain(`Training preference (User-agent: __usage_ai-training): wanted for this page Allow: /repairs/index.html${PAYLOAD}`);
  });

  // hostileReport() works out geo.verdicts, geo.prefs and Fix this first after the merge, from the merged
  // input, unless a registration gives its own (tests/helpers/README.md). A registration may: a cached
  // check, or a later step's rows.
  const ALL = [...BOX_REGISTRATIONS.map((r) => ({ ...r, file: `boxes/${r.file}` })),
    ...REPORT_PART_REGISTRATIONS.map((r) => ({ ...r, file: `report-parts/${r.file}` }))];
  const elements = (doc) => [...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120));
  const productRow = (doc, name) => [...doc.querySelectorAll("#ai table.ai-products tr")].find((tr) => tr.querySelector("th").textContent === name);
  const tagFor = (doc, ua) => [...doc.querySelectorAll("#ai div")].find((d) => d.querySelector("strong")?.textContent === ua)?.querySelector(".tag")?.textContent;

  it("draws a registration's own AI product verdicts, a rule with the attempt in it as text", async () => {
    // A cached check's model can quote any rule, even one no path matches.
    const model = aiProductVerdicts({ onpage: {}, tech: null, aiAccess: { bots: [] }, now: new Date(2026, 11, 11, 12) });
    const verdicts = { ...model, products: model.products.map((p) => (p.id === "chatgpt"
      ? { ...p, status: "out", reasons: [{ status: "out", text: `robots.txt blocks OAI-SearchBot (Disallow: /${PAYLOAD}).` }] } : p)) };
    const doc = await hostileReport([...ALL, { file: "report-parts/x.js", reportInput: () => ({ geo: { verdicts } }) }]);
    expect(elements(doc)).toEqual([]);
    expect(productRow(doc, "ChatGPT search").querySelector("td > div").textContent).toBe(`robots.txt blocks OAI-SearchBot (Disallow: /${PAYLOAD}).`);
    expect(word(productRow(doc, "ChatGPT search").querySelector(".tag"))).toBe("kept out");
    expect(text(productRow(doc, "Gemini apps"))).toContain("The server check failed"); // its model, not the served one
  });

  it("draws a registration's own usage preferences, and otherwise reads them from the merged robots.txt", async () => {
    const own = readUsagePrefs({ ok: true, status: 200, text: `User-agent: GPTBot\nContent-Signal: search=no, note=${PAYLOAD}own"\nDisallow: /\n` }, "/repairs/");
    const given = (await hostileReport([...ALL, { file: "report-parts/x.js", reportInput: () => ({ geo: { prefs: own } }) }])).querySelector("#usage-prefs-report");
    expect(text(given)).toContain(`Content-Signal (Cloudflare), in the group for GPTBot: search=no, note=${PAYLOAD}own"`);
    expect(text(given)).not.toContain("in the group for OAI-SearchBot");

    const merged = (await hostileReport([...ALL, { file: "report-parts/x.js",
      reportInput: () => ({ technical: { robotsTxt: { text: `User-agent: ClaudeBot\nContent-Signal: ai-train=no, note=${PAYLOAD}merged"\nDisallow: /\n` } } }) }]))
      .querySelector("#usage-prefs-report");
    expect(text(merged)).toContain(`Content-Signal (Cloudflare), in the group for ClaudeBot: ai-train=no, note=${PAYLOAD}merged"`);
    expect(text(merged)).not.toContain("in the group for OAI-SearchBot");
  });

  it("works out the AI product verdicts from the merged server check, even one a registration says failed", async () => {
    // A failed server check has no server HTML and no headers, so the registrations that add to them stay out:
    // the crawler view's (technical.raw.view) and the Refresh header's (technical.headers.refresh).
    const withoutView = ALL.filter((r) => !["report-parts/crawler-view.js", "report-parts/refresh.js"].includes(r.file));
    const doc = await hostileReport([...withoutView, { file: "report-parts/x.js", reportInput: () => ({ technical: null }) }]);
    expect(text(productRow(doc, "Gemini apps"))).toContain("The server check failed, so the HTTP status, X-Robots-Tag and robots.txt are unknown.");
    expect(text(doc.querySelector("#usage-prefs-report"))).toContain("robots.txt couldn't be read, so its usage preferences are unknown.");
  });

  it("dates the AI product verdicts and Fix this first by one day, the one a registration gives", async () => {
    // 2 March 2027: Bing no longer reads noarchive for Copilot. (The hostile header's 'noarchive "\'><img …'
    // isn't read as noarchive, so the registration sends a plain one.)
    const doc = await hostileReport([...ALL, { file: "report-parts/x.js",
      reportInput: () => ({ now: new Date(2027, 2, 2, 12), technical: { headers: { "x-robots-tag": "noarchive" } } }) }]);
    expect(text(productRow(doc, "Microsoft Copilot"))).toContain("Bing stopped reading noarchive and nocache for Copilot after 1 March 2027.");
    const fixFirst = doc.getElementById("fix-first").textContent;
    expect(fixFirst).toContain("noarchive no longer keeps this page out of Copilot");
    expect(fixFirst).not.toContain("Kept out of Microsoft Copilot answers");
  });

  it("reads robots.txt for the page's path and query, as the popup does: a rule for /repairs/ blocks the page", async () => {
    const doc = await hostileReport([...ALL, { file: "boxes/x.js", serve: (pages) => { pages[ROBOTS].text += "\nUser-agent: Bytespider\nDisallow: /repairs/\n"; } }]);
    expect(tagFor(doc, "Bytespider")).toMatch(/blocked/);
  });
});
