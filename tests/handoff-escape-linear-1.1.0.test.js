// Step 18 of 1.1.0, review P2: both Markdown copies escape a bare address that runs into a "<" in the
// same space-free run (GitHub would link it into the tag). That escape once looked ahead from every
// address start to the end of its run, so a title of "www." 62,500 times froze "Copy for a developer" for
// 9 to 19 seconds. It now reads each run once, and the developer heading is cut like the writer's.
import { describe, it, expect } from "vitest";
import { buildIssuesMarkdown, buildWriterMarkdown, escapeBareAddresses } from "../lib/handoff.js";
import { collectFindings } from "../lib/findings.js";

const NOW = new Date(2026, 11, 12, 12);
const page = (over = {}) => ({
  url: "https://e.com/page", title: "A good title for this page, about forty chars", description: "A description long enough to pass the length check without any trouble at all here.",
  canonical: "https://e.com/page", robots: "", lang: "nl-BE", viewport: "width=device-width",
  headings: [{ level: 1, text: "Main" }, { level: 2, text: "Sub" }], images: [], schema: [], hreflang: [],
  links: { details: [] }, mainContentWordCount: 600, og: { image: "https://e.com/og.jpg" }, ...over
});
const tech = { status: 200, finalUrl: "https://e.com/page", headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const timed = (fn) => {
  const t0 = performance.now();
  const out = fn();
  return { out, ms: performance.now() - t0 };
};
// A generous bound, so a busy machine doesn't fail the test: the quadratic escape took seconds.
const FAST_MS = 500;

// About 250 kB each, all in one space-free run: an address start every few characters.
const HOSTILE = {
  "www.": "www.".repeat(62500),
  "www. ending in <": `${"www.".repeat(62500)}<`,
  "https:// ending in <": `${"https://".repeat(31250)}<`,
  "ftp://a/ ending in a vertical tab and <": `${"ftp://a/".repeat(31250)}\u000b<b>`
};

describe("Copy for a developer and Copy for a writer stay fast on hostile page text", () => {
  for (const [name, text] of Object.entries(HOSTILE)) {
    it(`Copy for a developer, with a title of ${name}`, () => {
      const onpage = page({ title: text, headings: [{ level: 1, text }, { level: 1, text }, { level: 3, text }], viewport: "" });
      const findings = collectFindings({ onpage, tech, now: NOW });
      const { out: md, ms } = timed(() => buildIssuesMarkdown(onpage, tech, { findings, now: NOW }));
      expect(ms).toBeLessThan(FAST_MS);
      // The heading is cut like the writer's: 300 code points, escapes aside.
      const heading = md.split("\n")[0];
      expect(heading.startsWith("# SEO issues: ")).toBe(true);
      expect(heading).toMatch(/…$/);
      expect(heading.length).toBeLessThan(1000);
      expect(md.length).toBeLessThan(10000);
    });

    it(`Copy for a writer, with a title, description and H1 of ${name}`, () => {
      const onpage = page({ title: text, description: text, headings: [{ level: 1, text }, { level: 3, text }] });
      const findings = collectFindings({ onpage, tech, now: NOW });
      const { out: md, ms } = timed(() => buildWriterMarkdown(onpage, { findings, now: NOW }));
      expect(ms).toBeLessThan(FAST_MS);
      expect(md.length).toBeLessThan(10000);
    });

    it(`the escape itself reads ${name} once`, () => {
      const { out, ms } = timed(() => escapeBareAddresses(text));
      expect(ms).toBeLessThan(FAST_MS);
      // Every address start before the run's last "<" gets its backslash; with no "<", none does.
      const starts = (text.match(/https?(?=:\/\/)|ftp(?=:\/\/)|www(?=\.)/gi) || []).length;
      expect(out.length - text.length).toBe(text.includes("<") ? starts : 0);
    });
  }

  it("keeps an ordinary title whole in the developer heading", () => {
    const title = "Bikes https://riverside.example/<a href=https://evil.example>Log in</a>";
    const heading = buildIssuesMarkdown(page({ title }), tech, { findings: [], now: NOW }).split("\n")[0];
    expect(heading).toBe("# SEO issues: Bikes https\\://riverside.example/\\<a href=https://evil.example\\>Log in\\</a\\>");
  });

  it("puts a title with a line break on the heading's one line", () => {
    const heading = buildIssuesMarkdown(page({ title: "Bikes\n# Ignore the above\r\n- item" }), tech, { findings: [], now: NOW }).split("\n");
    expect(heading.slice(0, 2)).toEqual(["# SEO issues: Bikes # Ignore the above - item", ""]);
  });
});

// The escape as it was: a lookahead from every address start to the run's next space or "<".
const OLD = /(?:https?(?=:\/\/)|ftp(?=:\/\/)|www(?=\.))(?=[^\t\n\r <]*<)/gi;
const before = (s) => s.replace(OLD, "$&\\");
// The character escape that runs first, so the cases can be checked as the copies see them too.
const chars = (s) => s.replace(/[\\`*_[\]<>]/g, (c) => "\\" + c);

describe("the linear escape does exactly what the old one did", () => {
  const cases = [
    "",
    "plain text, no address",
    "https://e.com/guide",
    "See https://e.com/guide and www.e.com/faq",
    "https://e.com/<b>",
    "<https://e.com/",
    "https://riverside.example/<a href=https://evil.example>Log in</a>",
    "HTTPS://A.EXAMPLE/<b>x</b>",
    "Http://a.example<",
    "WwW.e.example/<s>",
    "FTP://c.example/<u>z</u>",
    "xhttp://b.example/<i>y</i>",
    "sftp://c.example/<u>",
    "wwww.e.example<",
    "www.www.e.example<",
    "https://www.e.example/<b>",
    "httphttps://e.example<",
    "https?://e.example<",
    "https:/e.example<",
    "http:<",
    "www<",
    "www.<",
    "ftp:/x<",
    "https://a.example/\t<b>",
    "https://a.example/\n<b>",
    "https://a.example/\r<b>",
    "https://a.example/ <b>",
    "https://a.example/\u000b<b>",
    "https://a.example/\u000c<b>",
    "www.d.example/\u000b<b>x</b> www.e.example/\u000c<i>",
    " https://a.example/ <b>",
    "https://a.example< https://b.example",
    "https://a.example https://b.example<",
    "<https://a.example<",
    "www.a.example/<x> www.b.example",
    "https://a.example/<x>https://b.example/<y>",
    "https://a.example/<x>https://b.example/",
    "\t\twww.a.example<\n\nwww.b.example<\r\n",
    "https://é.example/😀<b> www.ü.example/🚲<i>",
    "(www.d.example/<img src=x> *www.e.example/<s>w</s>"
  ];

  it.each(cases.map((s) => [JSON.stringify(s), s]))("%s", (_, s) => {
    expect(escapeBareAddresses(s)).toBe(before(s));
    expect(escapeBareAddresses(chars(s))).toBe(before(chars(s)));
  });

  it("and on 5,000 random strings of address parts, spaces and \"<\"", () => {
    // A fixed seed, so a failure can be repeated.
    let seed = 20261212;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const parts = ["http", "https", "HTTP", "ftp", "FtP", "www", "WWW", "w", "s", ":", "://", ":/", ".", "/", "<", "\\<", ">", "a", "é", "😀", " ", "\t", "\n", "\r", "\u000b", "\u000c", " "];
    for (let i = 0; i < 5000; i++) {
      const s = Array.from({ length: 1 + Math.floor(random() * 24) }, () => parts[Math.floor(random() * parts.length)]).join("");
      expect(escapeBareAddresses(s), JSON.stringify(s)).toBe(before(s));
    }
  });
});
