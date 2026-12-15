// Final check of 1.1.0, R2G-D1: "1 problem with the page's dates" came from other posts' and events' dates. Only
// the page's own dates count, so Needle leaves out the dates of a list of other posts or events: the WordPress
// Latest Posts block, a table, and a list or a grid in which two or more items each show words of their own and a
// date of the same kind (each a published date, or each a date without a label), or three or more items each show
// only a date of the same kind. A byline list keeps its dates: "Published" and "Updated" are dates of different
// kinds, one or two items that show only their date (perhaps with an icon or a time of day) are lines of the byline,
// and the item that holds the page's h1 is always the page's own.
// Through the real content.js (tests/helpers/content-harness.js), then lib/dates.js as the popup runs it.
import { describe, it, expect } from "vitest";
import { analyze, html, loadContentScript } from "./helpers/content-harness.js";
import { dateFindings, datesView } from "../lib/dates.js";

const NOW = new Date(2026, 11, 15, 12);
const URL_ = "https://www.example.be/nieuws/";
const LONG = "We ride all winter, so here is what we check before every ride in the cold: the tyres, the brakes, the chain and the lights on the bike.";
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
// A WordPress Page as an SEO plugin writes it: og:type article, and a WebPage with its own two dates.
const PAGE_HEAD = `<meta property="og:type" content="article">${ld({ "@context": "https://schema.org", "@graph": [{ "@type": "WebPage", "@id": `${URL_}#webpage`, datePublished: "2023-05-01T08:00:00+00:00", dateModified: "2026-11-20T08:00:00+00:00" }] })}`;
const POST_HEAD = `<meta property="og:type" content="article">${ld({ "@context": "https://schema.org", "@type": "BlogPosting", headline: "Winter riding", datePublished: "2023-05-01", dateModified: "2026-11-20" })}`;
const LATEST = `<ul class="wp-block-latest-posts__list has-dates wp-block-latest-posts">
  <li><a class="wp-block-latest-posts__post-title" href="/a/">A</a><time datetime="2026-12-10T09:00:00+00:00" class="wp-block-latest-posts__post-date">10 december 2026</time></li>
  <li><a class="wp-block-latest-posts__post-title" href="/b/">B</a><time datetime="2026-12-01T09:00:00+00:00" class="wp-block-latest-posts__post-date">1 december 2026</time></li></ul>`;
const pick = (list) => (list || []).map(({ datetime, role, label }) => [datetime, role, label]);

/** The page read by content.js, then the date checks. */
async function check(body, head = PAGE_HEAD) {
  const res = await analyze(html(body, head));
  const onpage = { ...res, url: URL_ };
  return { shown: pick(res.visibleDates), findings: dateFindings(onpage, NOW).map((f) => f.title), status: datesView(onpage, NOW).status };
}

describe("dates of other posts and events aren't the page's", () => {
  const cases = {
    "the core Latest Posts block, with a short intro": `<main><article class="page"><header class="entry-header"><h1>Nieuws</h1></header>
      <div class="entry-content"><p>Het laatste nieuws van onze club.</p>${LATEST}<p>${LONG}</p></div></article></main>`,
    "the core Latest Posts block, first in the content": `<main><article><h1>Nieuws</h1><div class="entry-content">${LATEST}</div></article></main>`,
    "an events list": `<main><article><h1>Agenda</h1><div class="entry-content"><ul>
      <li>Opendeur <time datetime="2027-01-15">15 januari</time></li><li>Beurs <time datetime="2027-02-10">10 februari</time></li>
      <li>Workshop <time datetime="2027-03-05">5 maart</time></li></ul></div></article></main>`,
    "an events table with one row": `<main><article><h1>Agenda</h1><table><tr><td>Opendeur</td><td><time datetime="2027-01-15">15 januari</time></td></tr></table></article></main>`,
    "a grid of post cards": `<main><h1>Blog</h1><div class="kb-posts">
      <article class="post"><h2><a href="/a/">A</a></h2><time class="entry-date published" datetime="2026-12-10">10 dec</time><p>Kort.</p></article>
      <article class="post"><h2><a href="/b/">B</a></h2><time class="entry-date published" datetime="2026-12-01">1 dec</time></article></div></main>`,
    "a grid of post cards with a byline list in each": `<main><h1>Blog</h1><div class="grid">
      <article><h2>A</h2><ul class="meta"><li>By Jan</li><li><time datetime="2026-12-10">10 dec</time></li></ul></article>
      <article><h2>B</h2><ul class="meta"><li>By An</li><li><time datetime="2026-12-01">1 dec</time></li></ul></article></div></main>`,
    // Review of the merged fixes: a byline has at most a published and an updated date, so three or more items that
    // show only a date of one kind are other dates, such as the sessions of a course.
    "a list of a course's next sessions, each only a date": `<main><article><h1>Bike care course</h1><p>Next sessions:</p><ul>
      <li><time datetime="2027-01-15">15 January 2027</time></li><li><time datetime="2027-02-10">10 February 2027</time></li>
      <li><time datetime="2027-03-05">5 March 2027</time></li></ul><p>${LONG}</p></article></main>`,
    "a list of past sessions, each only a date": `<main><article><h1>Bike care course</h1><p>Past sessions:</p><ul>
      <li><time datetime="2025-01-15">15 January 2025</time></li><li><time datetime="2025-02-10">10 February 2025</time></li>
      <li><time datetime="2025-03-05">5 March 2025</time></li></ul><p>${LONG}</p></article></main>`,
    "a list of sessions, each a date and a time of day": `<main><article><h1>Bike care course</h1><ul>
      <li><time datetime="2027-01-15">15 January 2027</time>, 19:00</li><li><time datetime="2027-02-10">10 February 2027</time>, 19:00</li>
      <li><time datetime="2027-03-05">5 March 2027</time>, 19:00</li></ul><p>${LONG}</p></article></main>`,
    "an events list of two, each with a name": `<main><article><h1>Agenda</h1><ul><li>Open day <time datetime="2027-01-15">15 January</time></li>
      <li>Fair <time datetime="2027-02-10">10 February</time></li></ul></article></main>`
  };
  for (const [name, body] of Object.entries(cases)) {
    it(name, async () => {
      const { shown, findings, status } = await check(body);
      expect(shown).toEqual([]);
      expect(findings).toEqual([]);
      expect(status[1]).not.toBe("warn");
    });
  }

  it("a post with the Latest Posts block above its text keeps only its own date", async () => {
    const { shown, findings } = await check(`<main><article><h1>Winter riding</h1><time class="entry-date published" datetime="2023-05-01">1 mei 2023</time>
      <div class="entry-content">${LATEST}<p>${LONG}</p></div></article></main>`, POST_HEAD);
    expect(shown).toEqual([["2023-05-01", "published", ""]]);
    expect(findings).toEqual([]);
  });

  it("a post next to a card of another post, both with a published date: the post's own stays, the card's goes", async () => {
    const { shown } = await check(`<main><article class="post"><h1>Winter riding</h1><p>Published <time class="entry-date published" datetime="2023-05-01">1 mei 2023</time></p></article>
      <article class="post"><h2>Summer riding</h2><time class="entry-date published" datetime="2026-12-10">10 dec</time></article></main>`, POST_HEAD);
    expect(shown).toEqual([["2023-05-01", "published", "Published"]]);
  });
});

describe("the page's own dates stay", () => {
  it("a byline list: published and updated in their own items, with the author in another", async () => {
    const { shown, findings } = await check(`<main><article><h1>Winter riding</h1><ul class="post-meta">
      <li>By <a href="/author/jan/">Jan</a></li><li>Published <time datetime="2023-05-01">1 May 2023</time></li><li>Updated <time datetime="2026-11-20">20 Nov 2026</time></li></ul>
      <p>${LONG}</p></article></main>`, POST_HEAD);
    expect(shown).toEqual([["2023-05-01", "published", "Published"], ["2026-11-20", "modified", "Updated"]]);
    expect(findings).toEqual([]);
  });

  it("a byline list with three dates of three kinds", async () => {
    const { shown } = await check(`<main><article><h1>Winter riding</h1><ul class="post-meta">
      <li><time class="entry-date published" datetime="2023-05-01">1 May 2023</time></li><li><time class="updated" datetime="2026-11-20">20 Nov 2026</time></li>
      <li>Reviewed <time datetime="2026-11-21">21 Nov 2026</time></li></ul><p>${LONG}</p></article></main>`, POST_HEAD);
    expect(shown.map(([d, role]) => [d, role])).toEqual([["2023-05-01", "published"], ["2026-11-20", "modified"], ["2026-11-21", "unknown"]]);
  });

  // Merged review DIFF-2: a byline list whose items show only their dates, without a label Needle knows, gave two
  // dates of one kind and was read as a list of other posts. Items of other posts or events show words of their own
  // (a title, a name); a line of the page's byline shows only its date.
  const BYLINES = {
    "without labels": `<ul class="post-meta"><li><time datetime="2023-05-01">1 May 2023</time></li><li><time datetime="2026-11-20">20 Nov 2026</time></li></ul>`,
    "with the entry-date class on both": `<ul class="post-meta"><li><time class="entry-date" datetime="2023-05-01">1 May 2023</time></li><li><time class="entry-date" datetime="2026-11-20">20 Nov 2026</time></li></ul>`,
    "with icons, one an SVG with a title": `<ul class="post-meta"><li class="meta-date"><i class="icon-calendar" aria-hidden="true"></i> <time datetime="2023-05-01">1 May 2023</time></li>
      <li class="meta-mod-date"><svg aria-hidden="true"><title>Calendar</title><path d="M0 0h1"/></svg> · <time datetime="2026-11-20">20 Nov 2026</time></li></ul>`,
    // Review of the merged fixes: an icon font draws its icon from a word hidden from screen readers, and a time of
    // day has digits only; neither is a title or a name.
    "with icon-font icons drawn from words": `<ul class="post-meta"><li><span class="material-icons" aria-hidden="true">event</span><time datetime="2023-05-01">1 May 2023</time></li>
      <li><span class="material-icons" aria-hidden="true">history</span><time datetime="2026-11-20">20 Nov 2026</time></li></ul>`,
    "with a time of day after each date": `<ul class="post-meta"><li><time datetime="2023-05-01">1 May 2023</time>, 10:00</li>
      <li><time datetime="2026-11-20">20 Nov 2026</time>, 14:00</li></ul>`
  };
  for (const [name, list] of Object.entries(BYLINES)) {
    it(`a byline list ${name} keeps both dates`, async () => {
      const { shown } = await check(`<main><article><h1>Winter riding</h1>${list}<p>${LONG}</p></article></main>`, POST_HEAD);
      expect(shown.map(([d]) => d)).toEqual(["2023-05-01", "2026-11-20"]);
    });
  }

  it("a byline list without labels under an h1 in a hero, and its dates are compared with the structured data", async () => {
    const head = `<meta property="og:type" content="article">${ld({ "@context": "https://schema.org", "@type": "BlogPosting", headline: "Winter riding", datePublished: "2024-03-01", dateModified: "2024-06-01" })}`;
    const { shown, findings } = await check(`<header class="post-hero"><h1>Winter riding</h1></header><main><article>${BYLINES["without labels"]}<p>${LONG}</p></article></main>`, head);
    expect(shown).toEqual([["2023-05-01", "unknown", ""], ["2026-11-20", "unknown", ""]]);
    expect(findings).toEqual([expect.stringMatching(/problems? with the page's dates/)]);
  });

  it("a byline list with one date", async () => {
    const { shown } = await check(`<main><article><h1>Winter riding</h1><ul class="post-meta"><li>By Jan</li><li><time datetime="2023-05-01">1 May 2023</time></li></ul>
      <p>${LONG}</p></article></main>`, POST_HEAD);
    expect(shown).toEqual([["2023-05-01", "unknown", ""]]);
  });

  it("a page laid out in a table, which holds its h1 too", async () => {
    const { shown } = await check(`<table><tr><td><h1>Winter riding</h1><p>Published <time datetime="2023-05-01">1 May 2023</time></p><p>${LONG}</p></td></tr></table>`, POST_HEAD);
    expect(shown).toEqual([["2023-05-01", "published", "Published"]]);
  });

  it("a post in an article with its h1 in a hero above it, next to another article with an unlabelled date", async () => {
    const { shown } = await check(`<header class="post-hero"><h1>Winter riding</h1></header><main><article class="post"><p>Published <time datetime="2023-05-01">1 May</time></p><p>${LONG}</p></article>
      <article class="related"><h2>Next</h2><time datetime="2026-12-01">1 Dec</time></article></main>`, POST_HEAD);
    expect(shown).toEqual([["2023-05-01", "published", "Published"]]);
  });
});

describe("a long list of other posts", () => {
  it("is asked once: 500 dated items still give no date and no finding", async () => {
    const items = Array.from({ length: 500 }, (_, n) => `<li><a href="/p${n}/">Post ${n}</a> <time datetime="2026-${String((n % 12) + 1).padStart(2, "0")}-01">x</time></li>`).join("");
    const { shown, findings } = await check(`<main><article><h1>Archive</h1><ul>${items}</ul></article></main>`);
    expect(shown).toEqual([]);
    expect(findings).toEqual([]);
  });
});

// Merged review R-4: each date asked every li or article around it for an h1, and each miss searched that item's
// whole subtree again, so the work grew with dates times items, and worse with nested replies. The page's h1 is
// now looked for once per read. Counted here: the elements under every lookup of "h1" during one read, against the
// elements on the page.
describe("the read looks for the page's h1 once, however many dates and items", () => {
  async function h1Work(body) {
    let scanned = 0;
    const setup = (w) => {
      for (const proto of [w.Element.prototype, w.Document.prototype]) {
        for (const name of ["querySelector", "querySelectorAll"]) {
          const orig = proto[name];
          proto[name] = function (sel) {
            if (String(sel).trim() === "h1") scanned += this.getElementsByTagName("*").length;
            return orig.call(this, sel);
          };
        }
      }
    };
    const { window, document, send } = await loadContentScript(html(body), { setup });
    try {
      await send({ type: "ANALYZE_ONPAGE" });
      return scanned / document.getElementsByTagName("*").length;
    } finally {
      window.close();
    }
  }
  const words = "word ".repeat(30);

  it("600 dated items after the first long paragraph, in an article without the h1", async () => {
    const items = Array.from({ length: 600 }, (_, n) => `<li><span>${n % 2 ? "Updated" : "Published"}</span> <time datetime="2026-01-01">x</time></li>`).join("");
    expect(await h1Work(`<main><h1>Post</h1><p>${words}</p><article><ul>${items}</ul></article></main>`)).toBeLessThan(5);
  });

  it("a reply chain 120 deep, not marked as comments", async () => {
    let chain = "";
    for (let n = 0; n < 120; n++) chain += `<li><p>reply ${n}</p><time datetime="2026-01-01">x</time><ul>`;
    chain += "</ul></li>".repeat(120);
    expect(await h1Work(`<main><h1>Thread</h1><p>${words}</p><ul>${chain}</ul></main>`)).toBeLessThan(5);
  });
});
