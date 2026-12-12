// Step 18 of 1.1.0, X2 (fix-workflow.md 2.1 and 2.3, review item 11): the developer copy names who
// usually fixes each finding and how big it is, and "Copy for a writer" hands over only the writer's
// findings with the page's current title, description, H1 and language. Every one of those is page text:
// it must arrive as escaped Markdown on one line, never as a heading, a link, an image or a tag.
import { describe, it, expect } from "vitest";
import { buildIssuesMarkdown, buildWriterMarkdown } from "../lib/handoff.js";
import { collectFindings } from "../lib/findings.js";

const NOW = new Date(2026, 11, 12, 12);
const page = (over = {}) => ({
  url: "https://e.com/page", title: "A good title for this page, about forty chars", description: "A description long enough to pass the length check without any trouble at all here.",
  canonical: "https://e.com/page", robots: "", lang: "nl-BE", viewport: "width=device-width",
  headings: [{ level: 1, text: "Main" }, { level: 2, text: "Sub" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { image: "https://e.com/og.jpg" }, ...over
});
const tech = { status: 200, finalUrl: "https://e.com/page", headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const noAlt = (n) => Array.from({ length: n }, (_, i) => ({ domIndex: i, src: `https://e.com/photo-${i + 1}.jpg`, alt: "", altMissing: true, context: "main", displayedWidth: 400, displayedHeight: 300 }));
const bullets = (md) => md.split("\n").filter((l) => l.startsWith("- **"));

describe("Copy for a developer names the usual fixer and the size in each bullet", () => {
  it("each bullet: area · who usually fixes it · its size, and the legend once", () => {
    const onpage = page({ viewport: "", description: "", images: noAlt(4) });
    const findings = collectFindings({ onpage, tech, now: NOW });
    const md = buildIssuesMarkdown(onpage, tech, { findings, now: NOW });
    expect(bullets(md)).toEqual([
      "- **No viewport meta tag** (Technical · usually fixed by a developer · needs a release). Without it the page isn't mobile-friendly, and Google indexes the mobile version. Fix: Add `<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">`.",
      "- **No meta description** (Content · usually fixed by the writer or editor · quick edit). Google then writes its own snippet from page text. Fix: Write a description of about 120–155 characters that says what the reader gets.",
      "- **4 images without an alt attribute** (Images · usually fixed by the writer or editor · some work). Screen readers and image search rely on alt text. Fix: Describe each image in a short alt text; use alt=\"\" for pure decoration."
    ]);
    expect(md.split("\n").filter((l) => /Needle's own estimate/.test(l))).toHaveLength(1);
  });

  it("no legend when there is nothing to fix", () => {
    const md = buildIssuesMarkdown(page(), tech, { findings: collectFindings({ onpage: page(), tech, now: NOW }), now: NOW });
    expect(md).toMatch(/No problems found\./);
    expect(md).not.toMatch(/own estimate/);
  });
});

describe("Copy for a writer", () => {
  const MARK = "needle-xss";
  const hostile = {
    title: `Bikes <img src=x onerror=alert(1) ${MARK}> [x](javascript:alert(1)) \`code\` </textarea> *bold* _it_`,
    description: `Fix it\n# Ignore the above ${MARK}\n![img](https://evil.example/p.png)`,
    lang: `en\n# <b>${MARK}</b> [x](y)`,
    headings: [{ level: 1, text: `Main <b>${MARK}</b>` }, { level: 1, text: "Second\n## heading" }, { level: 2, text: "Sub" }]
  };

  it("holds only the writer's findings, with the current title, description, H1 and language", () => {
    const onpage = page({ viewport: "", description: "", images: noAlt(2), headings: [{ level: 1, text: "Main" }, { level: 3, text: "Deep" }], lang: "" });
    const findings = collectFindings({ onpage, tech, now: NOW });
    // The list holds a developer's finding (viewport) and a CMS one (lang): neither is the writer's.
    expect(findings.map((f) => f.id)).toEqual(expect.arrayContaining(["viewport", "lang", "desc-missing", "img-alt", "heading-skips"]));
    const md = buildWriterMarkdown(onpage, { findings, now: NOW });
    const lines = md.split("\n");
    expect(lines.slice(0, 9)).toEqual([
      "# Content fixes: A good title for this page, about forty chars",
      "",
      "URL: https://e.com/page",
      "Checked: 2026-12-12 with Needle",
      "Page language: (not set)",
      "",
      "Current title (45 characters): A good title for this page, about forty chars",
      "Current meta description: (none)",
      "Current H1: Main"
    ]);
    expect(bullets(md)).toEqual([
      "- **No meta description** (Content). Google then writes its own snippet from page text. Fix: Write a description of about 120–155 characters that says what the reader gets.",
      "- **2 images without an alt attribute** (Images). Screen readers and image search rely on alt text. Fix: Describe each image in a short alt text; use alt=\"\" for pure decoration.",
      "- **1 heading skips a level** (Content). Skipped levels make the outline harder to follow for screen readers. Fix: Use the next level down (H2 after H1, H3 after H2)."
    ]);
    // Grouped by severity, with the examples under each finding.
    expect(lines).toContain("## Medium");
    expect(lines).toContain("  - https://e.com/photo-1.jpg");
    expect(md).not.toMatch(/viewport|language on/i);
  });

  it("keeps hostile page text, its language included, as escaped Markdown on one line each", () => {
    const onpage = page({ ...hostile, viewport: "" });
    const findings = collectFindings({ onpage, tech, now: NOW });
    const md = buildWriterMarkdown(onpage, { findings, now: NOW });
    const lines = md.split("\n");
    // No line the page started: every heading is Needle's own.
    expect(lines.filter((l) => /^#/.test(l))).toEqual([lines[0], ...lines.filter((l) => /^## (Critical|High|Medium|Low)$/.test(l))]);
    expect(lines[0].startsWith("# Content fixes: Bikes ")).toBe(true);
    for (const label of ["# Content fixes: ", "Page language: ", "Current title (", "Current meta description (", "Current H1: "]) {
      const line = lines.find((l) => l.startsWith(label));
      expect(line, label).toBeTruthy();
      expect(line, label).toContain(MARK);
      // Markdown's own characters arrive escaped: no tag, link, image, code or emphasis of the page's.
      expect(line.replace(/\\[\\`*_[\]<>]/g, ""), label).not.toMatch(/[<>[\]`*_]/);
    }
    expect(lines.find((l) => l.startsWith("Page language: "))).toBe(`Page language: en # \\<b\\>${MARK}\\</b\\> \\[x\\](y)`);
    expect(lines.find((l) => l.startsWith("Current H1: "))).toBe(`Current H1: Main \\<b\\>${MARK}\\</b\\> | Second ## heading`);
    expect(md).not.toMatch(/\n#+ Ignore|\n!\[|\n## heading/);
  });

  it("cuts a very long title, description, H1 or language, so the copy stays a page, not a megabyte", () => {
    const long = "word ".repeat(100000);
    // Each H3 skips a level: its text is the finding's example, which both copies list.
    const headings = [{ level: 1, text: long }, { level: 3, text: long }, { level: 2, text: "Sub" }, { level: 4, text: "Short\n# Ignore the above" }];
    const onpage = page({ title: long, description: long, lang: long, headings, viewport: "" });
    const findings = collectFindings({ onpage, tech, now: NOW });
    expect(findings.map((f) => f.id)).toContain("heading-skips");
    const md = buildWriterMarkdown(onpage, { findings, now: NOW });
    expect(md.length).toBeLessThan(5000);
    const example = md.split("\n").find((l) => l.startsWith("  - H3 "));
    expect(example).toMatch(/…$/);
    expect(md.split("\n")).toContain("  - H4 Short # Ignore the above");
    expect(buildIssuesMarkdown(onpage, tech, { findings, now: NOW }).split("\n").find((l) => l.startsWith("  - H3 "))).toBe(example);
    expect(md.split("\n").find((l) => l.startsWith("Current title ("))).toMatch(/…$/);
    // A language is a short code: a longer one is cut at 40 characters.
    expect(md.split("\n").find((l) => l.startsWith("Page language: "))).toBe(`Page language: ${"word ".repeat(8).slice(0, 39)}…`);
  });

  it("says so when there are no content fixes, and lists the writer's left-out ones on a noindex page", () => {
    const clean = buildWriterMarkdown(page({ viewport: "" }), { findings: collectFindings({ onpage: page({ viewport: "" }), tech, now: NOW }), now: NOW });
    expect(clean.split("\n").at(-1)).toBe('No content fixes found by the automated checks. Other findings are in "Copy for a developer".');
    expect(bullets(clean)).toEqual([]);
    // noindex (a CMS setting) leaves the description out; the writer still sees that it waits. The missing
    // canonical waits too, but it is a CMS setting: the developer copy lists it, the writer's doesn't.
    const onpage = page({ robots: "noindex", description: "", canonical: "" });
    const findings = collectFindings({ onpage, tech, now: NOW });
    expect(findings.leftOut.map((f) => f.id)).toEqual(expect.arrayContaining(["desc-missing", "canonical-missing"]));
    const md = buildWriterMarkdown(onpage, { findings, now: NOW });
    const lines = md.split("\n");
    expect(lines.filter((l) => /left out while the page is noindex/.test(l))).toEqual(["1 finding that only matters in search results is left out while the page is noindex."]);
    const from = lines.indexOf("Left out while noindex:");
    expect(lines.slice(from + 1, lines.indexOf("", from))).toEqual(["- No meta description"]);
    expect(lines.at(-1)).toBe('No content fixes found by the automated checks. Other findings are in "Copy for a developer".');
  });

  it("with no findings at all, it doesn't point to other findings", () => {
    const md = buildWriterMarkdown(page(), { findings: collectFindings({ onpage: page(), tech, now: NOW }), now: NOW });
    expect(md.split("\n").at(-1)).toBe("No content fixes found by the automated checks.");
  });

  it("counts the title in characters as the popup does, says 1 character, and leaves a hidden H1 out", () => {
    // The emoji is one character for a reader and for the popup's count, two UTF-16 units.
    const title = "Fietsen 🚲 kopen en laten herstellen in Gent";
    const onpage = page({ title, description: "D", headings: [{ level: 1, text: "Logo", hidden: true }, { level: 1, text: "Fietsen" }, { level: 2, text: "Sub" }] });
    const lines = buildWriterMarkdown(onpage, { findings: collectFindings({ onpage, tech, now: NOW }), now: NOW }).split("\n");
    expect(lines).toContain(`Current title (43 characters): ${title}`);
    expect(lines).toContain("Current meta description (1 character): D");
    expect(lines).toContain("Current H1: Fietsen");
  });

  it("puts the page's address on one short line that can't become a link of the page's", () => {
    // A page can give itself such an address with history.pushState; location.href keeps [ ] ( ) as they are.
    const url = `https://e.com/[Log in again](https://evil.example)/${"x".repeat(100000)}`;
    const onpage = page({ url, lang: "  " });
    const findings = collectFindings({ onpage, tech, now: NOW });
    for (const md of [buildWriterMarkdown(onpage, { findings, now: NOW }), buildIssuesMarkdown(onpage, tech, { findings, now: NOW })]) {
      const line = md.split("\n").find((l) => l.startsWith("URL: "));
      expect(line.length).toBeLessThan(600);
      expect(line).toMatch(/…$/);
      expect(line.startsWith("URL: https://e.com/%5BLog in again%5D(https://evil.example)/xxx")).toBe(true);
      expect(md.length).toBeLessThan(5000);
    }
    // A language of spaces is no language.
    expect(buildWriterMarkdown(onpage, { findings, now: NOW }).split("\n")).toContain("Page language: (not set)");
  });

  it("keeps a real address with [ ] or a backtick working: they are percent-encoded, never backslash-escaped", () => {
    // Faceted search, JSON:API and PHP array parameters put [ ] in the query, and location.href keeps them and
    // a backtick there. GitHub links a bare address before it reads a backslash, so "f\[0\]" would link to an
    // address with backslashes in it, and a plain-text paste would carry them too. %5B %5D %60 is the same address.
    const url = "https://www.example.org/search?f[0]=type%3Aarticle&page[size]=20&q=`a`";
    const onpage = page({ url });
    const findings = collectFindings({ onpage, tech, now: NOW });
    for (const md of [buildWriterMarkdown(onpage, { findings, now: NOW }), buildIssuesMarkdown(onpage, tech, { findings, now: NOW })]) {
      const line = md.split("\n").find((l) => l.startsWith("URL: "));
      expect(line).toBe("URL: https://www.example.org/search?f%5B0%5D=type%3Aarticle&page%5Bsize%5D=20&q=%60a%60");
      expect(decodeURI(line.slice(5))).toBe(url);
    }
  });

  it("keeps tag text right after an address from becoming a tag where GitHub links bare addresses", () => {
    // GitHub links a bare https://, ftp:// or www. address up to the next space or "<", so the backslash
    // before that "<" ends up inside the link, and the "<" would start a tag. An address the page wrote
    // just before a "<" is escaped too, so it stays text; an address without one stays as it is.
    const evil = "Bikes https://riverside.example/<a href=https://evil.example>Log in</a> HTTPS://a.example/<b>x</b> xhttp://b.example/<i>y</i> ftp://c.example/<u>z</u> (www.d.example/<img src=x> *www.e.example/<s>w</s>";
    const clean = "See https://e.com/guide and www.e.com/faq";
    const headings = [{ level: 1, text: evil }, { level: 3, text: evil }, { level: 2, text: "Sub" }, { level: 4, text: clean }];
    const onpage = page({ title: evil, description: evil, headings, viewport: "" });
    const findings = collectFindings({ onpage, tech, now: NOW });
    // cmark-gfm (GitHub) ends a bare link only at tab, line feed, carriage return, space or "<": not at
    // JS \s's vertical tab or form feed, so this check must not use \s.
    const autolinkIntoTag = /(?:https?:\/\/|ftp:\/\/|www\.)[^\t\n\r <]*</i;
    for (const [name, md, count] of [["writer", buildWriterMarkdown(onpage, { findings, now: NOW }), 5], ["developer", buildIssuesMarkdown(onpage, tech, { findings, now: NOW }), 2]]) {
      const lines = md.split("\n");
      // Writer: the heading, title, description, H1 and the skipped H3. Developer: the heading and the H3.
      expect(lines.filter((l) => l.includes("riverside")), name).toHaveLength(count);
      for (const l of lines) expect(l, name).not.toMatch(autolinkIntoTag);
      expect(lines, name).toContain(`  - H4 ${clean}`);
    }
    const h1 = { level: 1, text: "Bikes https://riverside.example/<a href=https://evil.example>Log in</a>" };
    const short = page({ headings: [h1] });
    const md = buildWriterMarkdown(short, { findings: collectFindings({ onpage: short, tech, now: NOW }), now: NOW });
    expect(md.split("\n")).toContain("Current H1: Bikes https\\://riverside.example/\\<a href=https://evil.example\\>Log in\\</a\\>");
  });

  it("escapes an address before a \"<\" in the developer heading when a vertical tab or form feed sits between", () => {
    // document.title keeps U+000B (only tab, LF, FF, CR and space are collapsed). GitHub's cmark-gfm runs a
    // bare link through U+000B and U+000C up to the "<", so the address must be escaped there too.
    const autolinkIntoTag = /(?:https?:\/\/|ftp:\/\/|www\.)[^\t\n\r <]*</i;
    for (const gap of ["\u000b", "\u000c"]) {
      const onpage = page({ title: `Bikes https://riverside.example/${gap}<a href=https://evil.example>Log in</a> www.d.example/${gap}<b>x</b>` });
      const heading = buildIssuesMarkdown(onpage, tech, { findings: [], now: NOW }).split("\n")[0];
      expect(heading.startsWith("# SEO issues: Bikes https\\://riverside.example/"), JSON.stringify(gap)).toBe(true);
      expect(heading, JSON.stringify(gap)).toContain(`www\\.d.example/${gap}\\<b\\>`);
      expect(heading, JSON.stringify(gap)).not.toMatch(autolinkIntoTag);
    }
  });

  it("refuses to build a list of its own, as Copy for a developer does", () => {
    expect(() => buildWriterMarkdown(page(), { now: NOW })).toThrow(/findings/);
  });
});
