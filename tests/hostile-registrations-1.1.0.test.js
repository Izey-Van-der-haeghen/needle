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
    expect(tagFor(await hostileReport(), "OAI-SearchBot")).toMatch(/allowed/);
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
