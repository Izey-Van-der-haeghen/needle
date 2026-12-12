// @vitest-environment jsdom
// Step 9 of 1.1.0, X10: lib/views/title-link.js draws "Title in Google" under the Google preview, and its row
// in the report. The verdict comes first, as a word with its symbol; each cause and best practice names its
// source; the agreement row is information; the same-title row says what it compared, or why it didn't.
// Page text reaches the title, the H1, og:title, the site name and the addresses of other pages, so every
// one of them must arrive as text. tests/views-title-link-proof-1.1.0.test.js shows these checks fail when
// escaping breaks.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { titleLinkHtml, titleLinkReportRows } from "../lib/views/title-link.js";
import { titleRewriteRisk } from "../lib/title-link.js";
import { buildHtmlReport } from "../lib/export.js";
import { escapeHtml } from "../lib/popup-helpers.js";

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
const injected = (root) => [...root.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };

const SITE = "https://www.riverside.example";
const URL_ = `${SITE}/fietsen/herstelling/`;
const page = (over = {}) => ({
  url: URL_, title: "Fietsherstelling in Gent | Riverside", description: "Laat je fiets snel herstellen in Gent.",
  headings: [{ level: 1, text: "Fietsherstelling in Gent" }], og: { title: "", siteName: "Riverside" }, schema: [], canonical: URL_, robots: "", ...over
});
const model = (over, sameTitle = { audited: 0, same: [] }) => titleRewriteRisk({ onpage: page(over), sameTitle });
const block = (m, opts) => parse(titleLinkHtml(m, opts));
const sameRow = (root) => [...root.querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === "Same title on other pages");
const agreeRow = (root) => [...root.querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === "Title, H1 and description");

describe("the block: verdict first, as a word with its symbol", () => {
  it("a cause Google names: may be rewritten (!), and the block opens itself", () => {
    const root = block(model({ title: "| Riverside" }), { open: true });
    const d = root.querySelector("details#title-link");
    expect(d.open).toBe(true);
    expect(d.dataset.fid).toBe("title-link");
    expect(d.dataset.finding).toBe("1");
    const summary = d.querySelector("summary#title-link-summary");
    expect(words(summary)).toBe("Title in Google may be rewritten");
    expect(summary.querySelector(".tag.warn .tag-sym").textContent).toBe("!");
    expect(d.querySelector("summary + p").textContent).toBe("Google may show a different title for this page.");
  });

  it("none found: no known cause (✓), closed unless the reader opened it", () => {
    const root = block(model({}), {});
    const d = root.querySelector("details#title-link");
    expect(d.open).toBe(false);
    expect(d.dataset.finding).toBeUndefined();
    expect(words(d.querySelector("summary"))).toBe("Title in Google no known cause");
    expect(d.querySelector("summary .tag.good .tag-sym").textContent).toBe("✓");
    expect(d.querySelector("summary + p").textContent).toBe("None of the causes for which Google writes its own title were found.");
    expect(block(model({}), { open: true }).querySelector("details").open).toBe(true);
  });

  it("no title: nothing drawn", () => {
    expect(titleLinkHtml(null)).toBe("");
  });
});

describe("each cause and best practice names its source", () => {
  it("causes, with Google's names and Needle's reading", () => {
    const root = block(model({ title: "Riverside", headings: [{ level: 1, text: "Fietsen" }, { level: 1, text: "Winkel" }] }, { audited: 4, same: [`${SITE}/a/`, `${SITE}/b/`] }));
    const items = [...root.querySelectorAll("ul.title-causes > li")].map((li) => li.textContent.replace(/\s+/g, " ").trim());
    expect(items).toEqual([
      'On a page that isn\'t the home page, the title is only the site name ("Riverside"). (Needle\'s reading of a half-empty title)',
      "2 other pages you audited on this site in the last 90 days have exactly this title. (Google: repeated boilerplate)",
      "The page has 2 H1 headings with different text, so it isn't clear which one is the main title. (Google: no clear main title)"
    ]);
    expect(root.querySelector("ul.title-causes .muted").textContent).toBe("(Needle's reading of a half-empty title)");
    // The page's own words, in their own direction.
    expect(root.querySelector("ul.title-causes bdi").textContent).toBe("Riverside");
  });

  it("best practices, as information under a cause-free verdict", () => {
    const root = block(model({ title: "Riverside | Fiets herstellen | fiets herstellen | RIVERSIDE" }));
    expect(words(root.querySelector("summary"))).toBe("Title in Google no known cause");
    const items = [...root.querySelectorAll("ul.title-practices > li")].map((li) => li.textContent.replace(/\s+/g, " ").trim());
    expect(items).toEqual([
      'The site name "Riverside" appears 2 times in the title. (Google best practice: brand your titles concisely)',
      'The title repeats "Fiets herstellen". (Google best practice: avoid repeating words)'
    ]);
    expect(root.querySelector("ul.title-causes")).toBeNull();
  });

  it("the text Google may use instead, only when a cause was found, wrapping anywhere (an unbroken H1 fits a 320 px panel)", () => {
    const over = { og: { title: "Fietsherstelling Gent", siteName: "Riverside" } };
    const line = block(model({ ...over, title: "| Riverside" })).querySelector(".title-candidates");
    expect(line.textContent.replace(/\s+/g, " ").trim())
      .toBe('If Google rewrites it, it may use text such as: H1 "Fietsherstelling in Gent" · og:title "Fietsherstelling Gent"');
    expect(line.classList.contains("wrap-anywhere")).toBe(true);
    expect(block(model(over)).querySelector(".title-candidates")).toBeNull();
  });

  it("the site name in the title: Google's duplication of the site name, as information under the verdict", () => {
    const root = block(model({}));
    expect(words(root.querySelector("summary"))).toBe("Title in Google no known cause");
    const items = [...root.querySelectorAll("ul.title-notes > li")].map((li) => li.textContent.replace(/\s+/g, " ").trim());
    expect(items).toEqual(['The site name "Riverside" is in the title. If it\'s the site name of a whole domain, Google may leave it out of the title link, as the result already shows it. (Google: duplication of the site name)']);
    expect(root.querySelector("ul.title-notes bdi").textContent).toBe("Riverside");
    expect(root.querySelector("ul.title-notes .tag")).toBeNull();
  });

  it("what Needle doesn't check, and Google's guide", () => {
    const root = block(model({}));
    expect(root.querySelector(".title-not-checked").textContent).toBe("Not checked: whether the title is out of date, inaccurate, or in another language or writing system than the page. Google names these causes too.");
    // Without a declared site name, the duplication of the site name isn't checked either.
    expect(block(model({ og: { siteName: "" } })).querySelector(".title-not-checked").textContent)
      .toBe("Not checked: whether the title is out of date, inaccurate, or in another language or writing system than the page, and whether it repeats the site name (the page declares none). Google names these causes too.");
    const guide = root.querySelector("a#title-link-guide");
    expect(guide.getAttribute("href")).toBe("https://developers.google.com/search/docs/appearance/title-link");
    expect(guide.getAttribute("target")).toBe("_blank");
    expect(guide.getAttribute("rel")).toBe("noopener noreferrer");
    expect(guide.textContent.trim()).toBe("Google's title link guide");
  });
});

describe("the agreement row: information only, Microsoft's advice", () => {
  it("agree (✓) with the shared words", () => {
    const row = agreeRow(block(model({})));
    expect(words(row.querySelector(".v"))).toBe("agree shared words: fietsherstelling, gent");
    expect(row.querySelector(".tag.good")).not.toBeNull();
  });

  it("different words: an info tag, no warning", () => {
    const row = agreeRow(block(model({ headings: [{ level: 1, text: "Onze openingsuren" }] })));
    expect(words(row.querySelector(".v"))).toBe("different words The H1 shares no words with the title.");
    expect(row.querySelector(".tag.info")).not.toBeNull();
    expect(row.querySelector(".tag.warn, .tag.bad")).toBeNull();
  });

  it("not checked, with the reason", () => {
    expect(words(agreeRow(block(model({ headings: [] }))).querySelector(".v"))).toBe("not checked: no H1");
  });

  it("Microsoft's words, with its post", () => {
    const root = block(model({}));
    expect(root.querySelector(".title-agreement-hint").textContent.replace(/\s+/g, " ").trim()).toBe("Microsoft advises a title, H1 and description that agree, for AI search answers. Microsoft's advice");
    const a = root.querySelector("a#title-link-ms");
    expect(a.getAttribute("href")).toBe("https://about.ads.microsoft.com/en/blog/post/october-2025/optimizing-your-content-for-inclusion-in-ai-search-answers");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });
});

describe("the same-title row says what it compared, or why it didn't", () => {
  const row = (sameTitle) => words(sameRow(block(model({}, sameTitle))).querySelector(".v"));

  it("none, one, several (with the pages behind a fold)", () => {
    expect(row({ audited: 3, same: [] })).toBe("none of the 3 other pages you audited on www.riverside.example in the last 90 days");
    expect(row({ audited: 3, same: [`${SITE}/a/`] })).toBe("1 other page of the 3 you audited on www.riverside.example in the last 90 days Show them /a/");
    const root = block(model({}, { audited: 3, same: [`${SITE}/a/`, `${SITE}/b/?p=1`] }));
    expect(sameRow(root).querySelector(".tag.warn")).not.toBeNull();
    const fold = sameRow(root).querySelector("details#title-link-same");
    expect(fold.querySelector("summary#title-link-same-summary").textContent).toBe("Show them");
    expect([...fold.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["/a/", "/b/?p=1"]);
    expect(sameRow(block(model({}, { audited: 3, same: [`${SITE}/a/`] }))).querySelector(".tag.info")).not.toBeNull();
  });

  it("not checked yet, a skipped check, and each state of the snapshot read", () => {
    expect(row({ audited: 1, same: [] })).toBe("not checked yet: audit at least 2 other pages of this site first (1 so far)");
    expect(row({ audited: 0, same: [] })).toBe("not checked yet: audit at least 2 other pages of this site first (0 so far)");
    // 2 other pages are enough; 1 page with the same title is a result, however few were audited.
    expect(row({ audited: 2, same: [] })).toBe("none of the 2 other pages you audited on www.riverside.example in the last 90 days");
    expect(row({ audited: 1, same: [`${SITE}/a/`] })).toBe("1 other page of the 1 you audited on www.riverside.example in the last 90 days Show them /a/");
    expect(row({ skipped: "canonical" })).toBe("not checked: this page's canonical points to another URL");
    expect(row({ unchecked: "waiting" })).toBe("waiting for the server check");
    expect(row({ unchecked: "reading" })).toBe("reading your earlier audits…");
    expect(row({ unchecked: "failed" })).toBe("not checked: the server check failed");
    expect(row({ unchecked: "unreadable" })).toBe("not checked: Needle couldn't read your earlier audits");
  });

  it("lists at most 20 pages, then says how many more", () => {
    const same = Array.from({ length: 25 }, (_, i) => `${SITE}/p${i}/`);
    const fold = sameRow(block(model({}, { audited: 30, same }))).querySelector("details");
    expect(fold.querySelectorAll("li")).toHaveLength(20);
    expect(fold.querySelector("p.muted").textContent).toBe("…and 5 more");
  });

  it("names the host as people read it, in its own direction", () => {
    const root = block(titleRewriteRisk({ onpage: page({ url: "https://www.xn--fietsenhrstel-brssel-i2b04b.example/a/" }), sameTitle: { audited: 3, same: [] } }));
    expect(words(sameRow(root).querySelector(".v"))).toBe("none of the 3 other pages you audited on www.fietsenhérstel-brüssel.example in the last 90 days");
    expect(sameRow(root).querySelector(".v bdi").textContent).toBe("www.fietsenhérstel-brüssel.example");
  });

  it("keeps the fold open when the reader had it open", () => {
    const root = block(model({}, { audited: 3, same: [`${SITE}/a/`, `${SITE}/b/`] }), { sameOpen: true });
    expect(root.querySelector("details#title-link-same").open).toBe(true);
  });
});

describe("page text stays text, in the block and in the report", () => {
  const hostilePage = {
    url: `${SITE}/fietsen/?q=${PAYLOAD}`, title: `${PAYLOAD}Riverside`, description: `${PAYLOAD} fiets`,
    headings: [{ level: 1, text: `${PAYLOAD} H1` }, { level: 1, text: `${PAYLOAD} other` }],
    og: { title: `${PAYLOAD} og`, siteName: `${PAYLOAD}Riverside` }, schema: [], canonical: "", robots: ""
  };
  const sameTitle = { audited: 4, same: [`${SITE}/${encodeURIComponent(PAYLOAD)}/`, `${SITE}/x/?q=${PAYLOAD}`] };
  const m = titleRewriteRisk({ onpage: hostilePage, sameTitle });

  it("in every part of the block", () => {
    const root = block(m, { open: true, sameOpen: true });
    expect(injected(root).map((el) => el.outerHTML.slice(0, 80))).toEqual([]);
    for (const part of ["ul.title-causes", ".title-candidates", "#title-link-same ul"]) expect(root.querySelector(part)?.textContent, part).toContain(MARK);
  });

  it("in a best practice and the agreement row's shared words", () => {
    const root = block(titleRewriteRisk({ onpage: { ...hostilePage, title: `${PAYLOAD}Riverside | x | ${PAYLOAD}Riverside`, headings: [] } }));
    expect(injected(root)).toEqual([]);
    expect(root.querySelector("ul.title-practices").textContent).toContain(MARK);
  });

  it("in the report's Title in Google row", () => {
    const rows = titleLinkReportRows({ titleLink: m }, { esc: escapeHtml, tag: (t, k) => `<span class="tag ${k}">${escapeHtml(t)}</span>` });
    expect(rows).toHaveLength(1);
    expect(rows[0][0]).toBe("Title in Google");
    const cell = parse(rows[0][1]);
    expect(injected(cell)).toEqual([]);
    expect(cell.textContent).toContain(MARK);
    expect(titleLinkReportRows({}, { esc: escapeHtml, tag: () => "" })).toEqual([]);
  });
});

describe("the report: Title in Google under the description, in the popup's words", () => {
  const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dev/preview/fixtures/riverside.json"), "utf8"));
  const onpage = { ...FX.onpage, title: "| Riverside", og: { ...FX.onpage.og, siteName: "Riverside" } };
  const report = (titleLink) => new DOMParser().parseFromString(buildHtmlReport({ url: FX.url, onpage, technical: null, offpage: null, geo: null, health: null,
    verdict: null, theme: "light", version: "0.0.0", titleLink, now: new Date(2027, 0, 15, 12) }), "text/html");

  it("the verdict word with its symbol, each cause with its source, the same-title count and the agreement", () => {
    const doc = report(titleRewriteRisk({ onpage, sameTitle: { audited: 4, same: [`${new URL(FX.url).origin}/a/`] } }));
    const th = [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === "Title in Google");
    expect(th.parentElement.previousElementSibling.querySelector("th").textContent).toBe("Description");
    const cell = th.nextElementSibling;
    expect(words(cell.querySelector(".tag.warn"))).toBe("may be rewritten");
    expect(cell.querySelector(".tag.warn").textContent).toContain("!");
    const text = cell.textContent.replace(/\s+/g, " ");
    expect(text).toContain('The title starts with a separator ("| Riverside"), as if part of it is missing. (Google: half-empty title)');
    expect(text).toContain("Same title on other pages: 1 other page of the 4 you audited on www.riverside-bikes.example in the last 90 days");
    expect(text).toContain("Title, H1 and description: not checked: the title has no words besides the site name");
  });

  it("the other pages as a count only: their addresses (and queries such as a preview link's) stay in the popup", () => {
    const origin = new URL(FX.url).origin;
    const same = [`${origin}/a/`, `${origin}/?p=123&preview=true&preview_nonce=abc`];
    const cell = [...report(titleRewriteRisk({ onpage, sameTitle: { audited: 4, same } })).querySelectorAll("#meta th")].find((t) => t.textContent === "Title in Google").nextElementSibling;
    const text = cell.textContent.replace(/\s+/g, " ");
    expect(text).toContain("Same title on other pages: ! 2 other pages of the 4 you audited on www.riverside-bikes.example in the last 90 days Title");
    expect(text).not.toContain("/a/");
    expect(text).not.toContain("preview");
  });

  it("best practices and the site-name note with their sources; the text Google may use instead only with a cause", () => {
    const cellOf = (title, og = { ...FX.onpage.og, siteName: "Riverside" }) => {
      const p = { ...FX.onpage, title, og };
      const doc = report(titleRewriteRisk({ onpage: p, sameTitle: { audited: 4, same: [] } }));
      return [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === "Title in Google").nextElementSibling.textContent.replace(/\s+/g, " ");
    };
    const practices = cellOf("Riverside | Fiets herstellen | fiets herstellen | Riverside");
    expect(practices).toContain('The site name "Riverside" appears 2 times in the title. (Google best practice: brand your titles concisely)');
    expect(practices).toContain('The title repeats "Fiets herstellen". (Google best practice: avoid repeating words)');
    expect(practices).toContain("(Google: duplication of the site name)");
    expect(practices).not.toContain("If Google rewrites it");
    expect(cellOf("| Riverside")).toContain('If Google rewrites it, it may use text such as: H1 "Bike repairs and servicing in Riverside"');
  });

  it("no row without the block's model", () => {
    expect([...report(undefined).querySelectorAll("#meta th")].map((t) => t.textContent)).not.toContain("Title in Google");
  });
});
