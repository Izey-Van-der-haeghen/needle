// Step 21 of 1.1.0, X14 "Date consistency", through the real content.js (tests/helpers/content-harness.js):
// visibleDates, the one definition X16's starters share (docs-schema review M2: X14's exclusions plus a
// `visible` flag), and metaDates, the article: meta tags alone. publishedMeta and modifiedMeta stay as they
// were. A date target ({kind: "date", index, datetime}) puts the crosshair on its element. The spec's tests
// 17 to 22.
import { describe, it, expect, afterEach } from "vitest";
import { analyze, html, loadContentScript } from "./helpers/content-harness.js";
import { analyzeEEAT } from "../lib/geo.js";

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const LONG = "We ride all winter, so here is what we check before every ride in the cold: the tyres, the brakes, the chain and the lights on the bike.";
const pick = (list) => (list || []).map(({ datetime, text, role, label, visible }) => ({ datetime, text, role, label, visible }));
let open = null;
afterEach(() => { open?.window.close(); open = null; });

describe("visibleDates reads the dates an article shows", () => {
  it("reads <time datetime> at the top of an article, with its text and its role from class or itemprop (test 17)", async () => {
    const res = await analyze(html(`<main><article><header><h1>Winter riding</h1>
      <p class="byline">By Jan Peeters · <time class="entry-date published" datetime="2026-11-03T09:00:00+01:00">3 November 2026</time>
      <time class="updated" datetime="2026-11-20T10:00:00+01:00">20&nbsp;November   2026</time></p></header>
      <p>${LONG}</p></article></main>`));
    expect(pick(res.visibleDates)).toEqual([
      { datetime: "2026-11-03T09:00:00+01:00", text: "3 November 2026", role: "published", label: "", visible: true },
      { datetime: "2026-11-20T10:00:00+01:00", text: "20 November 2026", role: "modified", label: "", visible: true }
    ]);
    // i: the element's place among the page's date elements, for the crosshair.
    expect(res.visibleDates.map((d) => d.i)).toEqual([0, 1]);

    const micro = await analyze(html(`<main><article><h1>Winter riding</h1>
      <p><span itemprop="datePublished" content="2026-11-03">3 Nov</span> · <time itemprop="dateModified" datetime="2026-11-20">20 Nov</time> · <time pubdate datetime="2026-11-04">4 Nov</time></p>
      <p>${LONG}</p></article></main>`));
    expect(pick(micro.visibleDates)).toEqual([
      { datetime: "2026-11-03", text: "3 Nov", role: "published", label: "", visible: true },
      { datetime: "2026-11-20", text: "20 Nov", role: "modified", label: "", visible: true },
      { datetime: "2026-11-04", text: "4 Nov", role: "published", label: "", visible: true }
    ]);
  });

  it("takes the role from a label just before the date, in Needle's languages (test 18)", async () => {
    const res = await analyze(html(`<main><article><h1>Winter riding</h1>
      <p>Updated <time datetime="2026-11-20">20 Nov</time></p>
      <p><span>Laatst bijgewerkt op</span> <time datetime="2026-11-21">21 nov</time></p>
      <p>Mis à jour le <strong><time datetime="2026-11-22">22 nov.</time></strong></p>
      <p>${LONG}</p></article></main>`));
    expect(pick(res.visibleDates)).toEqual([
      { datetime: "2026-11-20", text: "20 Nov", role: "modified", label: "Updated", visible: true },
      { datetime: "2026-11-21", text: "21 nov", role: "modified", label: "Laatst bijgewerkt op", visible: true },
      { datetime: "2026-11-22", text: "22 nov.", role: "modified", label: "Mis à jour le", visible: true }
    ]);
    const more = await analyze(html(`<main><article><h1>Winterfahren</h1>
      <p>Aktualisiert am <time datetime="2026-11-20">20. Nov.</time> · Gepubliceerd: <time datetime="2026-11-01">1 nov</time></p>
      <p>Last updated: <time datetime="2026-11-21">21 Nov</time></p>
      <p>${LONG}</p></article></main>`));
    expect(pick(more.visibleDates).map((d) => [d.role, d.label])).toEqual([["modified", "Aktualisiert am"], ["published", "Gepubliceerd:"], ["modified", "Last updated:"]]);
    // No label, no class, no itemprop: unknown.
    const bare = await analyze(html(`<main><article><h1>x</h1><p><time datetime="2026-11-20">20 Nov</time></p><p>${LONG}</p></article></main>`));
    expect(pick(bare.visibleDates)).toEqual([{ datetime: "2026-11-20", text: "20 Nov", role: "unknown", label: "", visible: true }]);
  });

  // The review of 12 December 2026: a consistent page whose update label Needle didn't know got "1 problem
  // with the page's dates", because an unknown date is compared with every date, datePublished too.
  describe("reads other common update labels as modified, so a page that agrees has no conflict", () => {
    const NOW = new Date(2026, 11, 12, 12);
    const URL_ = "https://www.example.com/blog/winter-riding/";
    const HEAD = `<meta property="og:type" content="article"><meta property="article:published_time" content="2026-11-01">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"Winter riding","datePublished":"2026-11-01"}</script>`;
    const read = async (label, more = "") => {
      const dates = await import(/* @vite-ignore */ new URL("../lib/dates.js", import.meta.url).href);
      const res = await analyze(html(`<main><article><h1>Winter riding</h1>
        <p>Published <time datetime="2026-11-01">1 Nov</time> · ${label} <time datetime="2026-11-20">20 Nov</time></p>
        <p>${LONG}</p></article></main>`, HEAD.replace("}</script>", `${more}}</script>`)));
      const onpage = { ...res, url: URL_ };
      return { shown: res.visibleDates[1], findings: dates.dateFindings(onpage, NOW), status: dates.datesView(onpage, NOW).status };
    };
    const LABELS = {
      en: ["Last update:", "Update:", "Modified:", "Modified on", "Date modified:", "Last modified on", "Revised:", "Edited:", "Last edited"],
      nl: ["Laatste update:", "Gewijzigd op", "Aangepast", "Aangepast op", "Geüpdatet:", "Geupdatet op", "Geactualiseerd op", "Laatste wijziging:"],
      fr: ["Modifié le", "Modifiée le", "Actualisé le", "Dernière modification :"],
      de: ["Geändert am", "Zuletzt geändert:", "Letzte Änderung:"]
    };
    for (const [lang, labels] of Object.entries(LABELS)) {
      it(lang, async () => {
        for (const label of labels) {
          const { shown, findings, status } = await read(label);
          expect([shown.role, shown.label], label).toEqual(["modified", label]);
          // No dateModified anywhere: the Modified date row says so; it is no conflict.
          expect(findings, label).toEqual([]);
          expect(status, label).toEqual(["no conflict found", "neutral"]);
        }
      });
    }

    it("still flags such a date when a modified date exists and differs, and an unlabelled date that differs from every date", async () => {
      const off = await read("Gewijzigd op", ',"dateModified":"2026-11-10"');
      expect(off.findings.map((f) => [f.id, f.examples])).toEqual([["dates-conflict",
        ["Shown on the page: 2026-11-20. Structured data: published 2026-11-01, modified 2026-11-10. Meta tags: published 2026-11-01."]]]);
      expect(off.findings[0].targets).toEqual([{ kind: "date", index: 1, datetime: "2026-11-20" }]);
      const bare = await read("");
      expect(bare.shown.role).toBe("unknown");
      expect(bare.findings.map((f) => f.id)).toEqual(["dates-conflict"]);
      expect(bare.status).toEqual(["1 problem", "warn"]);
    });

    it("doesn't take a word for a label when more text follows it before the date", async () => {
      const { shown } = await read("Edited by Jan Peeters");
      expect([shown.role, shown.label]).toEqual(["unknown", ""]);
    });
  });

  it("leaves out hidden dates, and those in comments, nav, footer, aside, a query loop or the site's header (test 19)", async () => {
    const res = await analyze(html(`<header class="site-header"><time datetime="2026-12-12">Saturday 12 December</time></header>
      <nav><time datetime="2026-01-01">menu</time></nav>
      <main><article><h1>Winter riding</h1>
      <header class="entry-header"><time datetime="2026-11-03">3 November 2026</time></header>
      <p hidden><time datetime="2026-01-02">hidden attribute</time></p>
      <p style="display:none"><time datetime="2026-01-03">display none</time></p>
      <span style="visibility:hidden"><time datetime="2026-01-04">invisible</time></span>
      <aside><time datetime="2026-01-05">aside</time></aside>
      <div class="comments"><time datetime="2026-01-06">a comment</time></div>
      <div class="wp-block-query"><time datetime="2026-01-07">another post</time></div>
      <p>${LONG}</p></article></main>
      <footer><time datetime="2026-01-08">footer</time></footer>`));
    expect(pick(res.visibleDates)).toEqual([{ datetime: "2026-11-03", text: "3 November 2026", role: "unknown", label: "", visible: true }]);
    // i counts every date element on the page, so the crosshair finds it again.
    expect(res.visibleDates[0].i).toBe(2);
  });

  it("leaves out dates in or after the main content's first paragraph of 20 words or more (related posts), and keeps at most 3 (test 20)", async () => {
    const res = await analyze(html(`<main><article><h1>Winter riding</h1>
      <p><time datetime="2026-11-01">1</time> <time datetime="2026-11-02">2</time> <time datetime="2026-11-03">3</time> <time datetime="2026-11-04">4</time></p>
      <p>Short intro, on <time datetime="2026-11-05">5 Nov</time>.</p>
      <p>${LONG} <time datetime="2027-03-01">1 March</time></p>
      <h2>Related posts</h2><ul><li><time datetime="2025-01-01">1 January 2025</time></li></ul></article></main>`));
    expect(res.visibleDates.map((d) => d.datetime)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    const later = await analyze(html(`<main><article><h1>Winter riding</h1><p>${LONG}</p><p>Updated <time datetime="2026-11-20">20 Nov</time></p></article></main>`));
    expect(later.visibleDates).toEqual([]);
  });

  it("keeps a microdata date on a <meta>, which readers never see, as visible: false, apart from the 3 shown", async () => {
    const res = await analyze(html(`<main><article itemscope itemtype="https://schema.org/Article"><h1>Winter riding</h1>
      <meta itemprop="datePublished" content="2026-11-03"><meta itemprop="dateModified" content="2026-11-20">
      <p><time datetime="2026-11-01">1</time> <time datetime="2026-11-02">2</time> <time datetime="2026-11-04">4</time> <time datetime="2026-11-05">5</time></p>
      <p>${LONG}</p></article></main>`));
    expect(pick(res.visibleDates)).toEqual([
      { datetime: "2026-11-03", text: "", role: "published", label: "", visible: false },
      { datetime: "2026-11-20", text: "", role: "modified", label: "", visible: false },
      ...["2026-11-01", "2026-11-02", "2026-11-04"].map((datetime) => ({ datetime, text: datetime.slice(-1), role: "unknown", label: "", visible: true }))
    ]);
  });

  it("takes the role from the classes the spec names, a label word, the date's own words or its wrapper's class", async () => {
    const roles = async (body) => pick((await analyze(html(`<main><article><h1>Winter riding</h1>${body}<p>${LONG}</p></article></main>`))).visibleDates).map((d) => [d.datetime, d.role, d.label]);
    expect(await roles(`<p><time class="entry-date" datetime="2026-11-03">3 Nov</time></p><p><time class="post-date" datetime="2026-11-04">4 Nov</time></p>
      <p><time class="date modified" datetime="2026-11-20">20 Nov</time></p>`))
      .toEqual([["2026-11-03", "published", ""], ["2026-11-04", "published", ""], ["2026-11-20", "modified", ""]]);
    expect(await roles(`<p>Last modified <time datetime="2026-11-21">21 Nov</time></p><p>Posted <time datetime="2026-11-01">1 Nov</time></p>
      <p><time datetime="2026-11-22">Bijgewerkt op 22 november</time></p>`))
      .toEqual([["2026-11-21", "modified", "Last modified"], ["2026-11-01", "published", "Posted"], ["2026-11-22", "modified", ""]]);
    expect(await roles(`<p>Geplaatst op <time datetime="2026-11-06">6 nov</time></p><p>Publié le <time datetime="2026-11-07">7 nov.</time></p>
      <p>Veröffentlicht am <time datetime="2026-11-08">8. Nov.</time></p>`))
      .toEqual([["2026-11-06", "published", "Geplaatst op"], ["2026-11-07", "published", "Publié le"], ["2026-11-08", "published", "Veröffentlicht am"]]);
    // A wrapper's class; a word in the block before isn't the date's label; the date's own class beats its label.
    expect(await roles(`<p><span class="posted-on"><time datetime="2026-11-02">2 Nov</time></span></p>
      <p>Updated</p>
      <p><time datetime="2026-11-23">23 Nov</time></p>
      <p>Updated <time class="published" datetime="2026-11-05">5 Nov</time></p>`))
      .toEqual([["2026-11-02", "published", ""], ["2026-11-23", "unknown", ""], ["2026-11-05", "published", "Updated"]]);
  });

  it("leaves out a footer, a query loop's post list and a banner inside the article, with no long paragraph to stop at", async () => {
    const res = await analyze(html(`<main><article><h1>Winter riding</h1>
      <footer class="entry-meta"><time datetime="2026-01-08">footer</time></footer>
      <div class="wp-block-post-template"><time datetime="2026-01-09">another post</time></div>
      <div role="banner"><time datetime="2026-01-10">banner</time></div>
      <div role="contentinfo"><time datetime="2026-01-11">content info</time></div>
      <p>Published <time datetime="2026-11-03">3 November 2026</time></p></article></main>`));
    expect(pick(res.visibleDates)).toEqual([{ datetime: "2026-11-03", text: "3 November 2026", role: "published", label: "Published", visible: true }]);
  });

  it("keeps a byline date in a post's header that holds its h1, in a layout without main, article or section", async () => {
    const res = await analyze(html(`<header class="site-header"><p class="site-title">Example</p><time datetime="2026-12-12">Saturday 12 December</time></header>
      <div class="post"><header class="entry-header"><h1>Winter riding</h1><p>Published <time datetime="2026-11-03">3 Nov 2026</time></p></header>
      <div class="entry-content"><p>${LONG}</p></div></div>`));
    expect(pick(res.visibleDates)).toEqual([{ datetime: "2026-11-03", text: "3 Nov 2026", role: "published", label: "Published", visible: true }]);
    // A header marked as the banner is the site's, h1 or not.
    const banner = await analyze(html(`<header role="banner"><h1>Example</h1><time datetime="2026-12-12">Saturday 12 December</time></header>
      <div class="entry-content"><p>${LONG}</p></div>`));
    expect(banner.visibleDates).toEqual([]);
  });

  it("leaves out the date in a site header with an h1 logo when the page has main or article (the review of 12 December 2026)", async () => {
    const MASTHEAD = `<header class="site-header"><h1 class="logo">De Krant</h1><p><time datetime="2026-12-12">Zaterdag 12 december 2026</time></p>
      <nav><a href="/">Home</a></nav></header>`;
    const POST = `<h1>Winter riding</h1><p>Published <time datetime="2026-11-01">1 Nov</time></p><p>${LONG}</p>`;
    const expected = [{ datetime: "2026-11-01", text: "1 Nov", role: "published", label: "Published", visible: true }];
    for (const body of [`<main><article>${POST}</article></main>`, `<main>${POST}</main>`, `<article>${POST}</article>`, `<div role="main">${POST}</div>`]) {
      const res = await analyze(html(`${MASTHEAD}${body}`));
      expect(pick(res.visibleDates), body.slice(0, 20)).toEqual(expected);
    }
    // Through the checks: the masthead date is no conflict, and the page's dates agree.
    const dates = await import(/* @vite-ignore */ new URL("../lib/dates.js", import.meta.url).href);
    const res = await analyze(html(`${MASTHEAD}<main><article>${POST}</article></main>`, `<meta property="og:type" content="article"><meta property="article:published_time" content="2026-11-01">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"Winter riding","datePublished":"2026-11-01"}</script>`));
    const onpage = { ...res, url: "https://www.example.com/blog/winter-riding/" };
    const NOW = new Date(2026, 11, 12, 12);
    expect(dates.dateFindings(onpage, NOW)).toEqual([]);
    expect(dates.datesView(onpage, NOW).status).toEqual(["agree", "good"]);
  });

  // The second review of 12 December 2026: the post's own header outside main or article, on a page that
  // has one, lost its byline date. A header with an h1 is the site's only when the content has an h1 too.
  it("keeps the byline date in a post's own h1 header outside main or article", async () => {
    const BODY = `<p>${LONG}</p>`;
    const expected = [{ datetime: "2026-11-01", text: "1 Nov", role: "published", label: "Published", visible: true }];
    const layouts = {
      hero: `<header class="post-hero"><h1>Winter riding</h1><p>Published <time datetime="2026-11-01">1 Nov</time></p></header><main>${BODY}</main>`,
      cleanBlog: `<header class="masthead"><div class="post-heading"><h1>Winter riding</h1><span class="meta">Published <time datetime="2026-11-01">1 Nov</time></span></div></header>
        <article>${BODY}</article>`,
      relatedCard: `<div class="post"><header class="entry-header"><h1>Winter riding</h1><p>Published <time datetime="2026-11-01">1 Nov</time></p></header>
        <div class="entry-content">${BODY}</div></div><div class="related"><article class="card"><h2>Summer riding</h2></article></div>`,
      commentList: `<div class="post"><header class="entry-header"><h1>Winter riding</h1><p>Published <time datetime="2026-11-01">1 Nov</time></p></header>
        <div class="entry-content">${BODY}</div></div>
        <ol class="comment-list"><li class="comment"><article class="comment-body"><p>Nice ride.</p></article></li></ol>`
    };
    for (const [name, body] of Object.entries(layouts)) {
      expect(pick((await analyze(html(body))).visibleDates), name).toEqual(expected);
    }
  });

  it("asks once per read whether the content has an h1, however many dates a header holds", async () => {
    const times = Array.from({ length: 50 }, (_, n) => `<li><time datetime="2026-10-${String((n % 28) + 1).padStart(2, "0")}">${n}</time></li>`).join("");
    open = await loadContentScript(html(`<header class="site-header"><h1 class="logo">De Krant</h1><ul class="ticker">${times}</ul></header>
      <main><article><h1>Winter riding</h1><p>Published <time datetime="2026-11-01">1 Nov</time></p><p>${LONG}</p></article></main>`));
    const doc = open.document;
    const asked = [];
    const own = doc.querySelector.bind(doc);
    doc.querySelector = (sel) => { asked.push(sel); return own(sel); };
    const res = await open.send({ type: "ANALYZE_ONPAGE" });
    expect(pick(res.visibleDates)).toEqual([{ datetime: "2026-11-01", text: "1 Nov", role: "published", label: "Published", visible: true }]);
    expect(asked.filter((sel) => /\bmain\b.*\bh1\b|\[role="main"\]/.test(sel)).length).toBeLessThanOrEqual(1);
  });

  it("skips values that aren't dates: a reading time, a time of day and an empty value", async () => {
    const res = await analyze(html(`<main><article><h1>Winter riding</h1>
      <p><time datetime="PT5M">5 min read</time> · <time datetime="09:30">9:30</time> · <time datetime="4h 18m">4 h</time> · <time datetime="">soon</time>
      · <span itemprop="datePublished" content="">a day</span> · Published <time datetime="2026-11-01">1 Nov</time></p>
      <p>${LONG}</p></article></main>`));
    expect(pick(res.visibleDates)).toEqual([{ datetime: "2026-11-01", text: "1 Nov", role: "published", label: "Published", visible: true }]);
    expect(res.visibleDates[0].i).toBe(5);
  });

  it("keeps at most 3 microdata dates readers never see", async () => {
    const res = await analyze(html(`<main><article itemscope itemtype="https://schema.org/Article"><h1>Winter riding</h1>
      ${["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"].map((d, i) => `<meta itemprop="${i % 2 ? "dateModified" : "datePublished"}" content="${d}">`).join("")}
      <p><time datetime="2026-11-05">5 Nov</time></p><p>${LONG}</p></article></main>`));
    expect(res.visibleDates.map((d) => [d.datetime, d.visible])).toEqual([["2026-11-01", false], ["2026-11-02", false], ["2026-11-03", false], ["2026-11-05", true]]);
  });

  it("marks a date that is itself microdata, so the Modified date row doesn't call it unreadable", async () => {
    // Google's Article microdata example: (last modified <span itemprop="dateModified" content="…">…</span>).
    const span = await analyze(html(`<main><article itemscope itemtype="https://schema.org/Article"><h1>Winter riding</h1>
      <p>(last modified <span itemprop="dateModified" content="2026-11-20">20 November 2026</span>)</p><p>${LONG}</p></article></main>`));
    expect(span.visibleDates.map((d) => [d.role, d.label, d.visible, d.itemprop])).toEqual([["modified", "last modified", true, true]]);
    expect(span.modifiedMeta).toBe("");
    const time = await analyze(html(`<main><article itemscope itemtype="https://schema.org/Article"><h1>Winter riding</h1>
      <p>Updated <time itemprop="dateModified" content="2026-11-20">20 November 2026</time> · <time class="updated" datetime="2026-11-21">21 Nov</time></p><p>${LONG}</p></article></main>`));
    expect(time.visibleDates.map((d) => [d.datetime, d.role, d.itemprop])).toEqual([["2026-11-20", "modified", true], ["2026-11-21", "modified", false]]);
    for (const res of [span, time]) {
      expect(analyzeEEAT(res).find((s) => s.label === "Modified date").hint).toBe("Add Article.dateModified in schema or article:modified_time");
    }
  });

  it("is an empty list without dates", async () => {
    expect((await analyze(html("<main><h1>Bikes</h1></main>"))).visibleDates).toEqual([]);
  });
});

describe("metaDates: the article: meta tags only (test 21)", () => {
  it("keeps article:published_time and article:modified_time apart; publishedMeta and modifiedMeta are as before", async () => {
    const res = await analyze(html(`<main><h1>x</h1><time itemprop="dateModified" datetime="2026-11-20">20 Nov</time></main>`,
      '<meta property="article:published_time" content="2026-11-03T08:00:00+00:00">'));
    expect(res.metaDates).toEqual({ published: "2026-11-03T08:00:00+00:00", modified: "" });
    expect(res.publishedMeta).toBe("2026-11-03T08:00:00+00:00");
    // modifiedMeta still falls back to a <time itemprop="dateModified">; metaDates doesn't.
    expect(res.modifiedMeta).toBe("2026-11-20");
    const none = await analyze(html("<h1>x</h1>"));
    expect(none.metaDates).toEqual({ published: "", modified: "" });
  });
});

describe("hostile dates (test 22)", () => {
  it("comes back as strings: datetime and text at most 60 characters, the label at most 40", async () => {
    const attr = PAYLOAD.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const text = PAYLOAD.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const huge = "😀".repeat(100) + "x".repeat(1024 * 1024);
    const res = await analyze(html(`<main><article><h1>x</h1>
      <p>Updated <time datetime="2026-11-03${attr}">${text}</time></p>
      <p>Last updated: <span itemprop="dateModified" content="${huge}">${huge}</span></p>
      <p>${LONG}</p></article></main>`, `<meta property="article:published_time" content="${attr}"><meta property="article:modified_time" content="${huge}">`));
    const [first, second] = res.visibleDates;
    expect(first.datetime).toBe(`2026-11-03${PAYLOAD}`);
    expect(first.text).toBe(PAYLOAD);
    for (const d of res.visibleDates) {
      for (const k of ["datetime", "text"]) expect(Array.from(d[k]).length, k).toBeLessThanOrEqual(60);
      expect(Array.from(d.label).length).toBeLessThanOrEqual(40);
      expect(typeof d.i).toBe("number");
    }
    expect(second.datetime).toBe("😀".repeat(60));
    expect(res.metaDates.published).toBe(PAYLOAD);
    expect(Array.from(res.metaDates.modified)).toHaveLength(60);
  });
});

describe("the crosshair finds a date", () => {
  const PAGE = html(`<main><article><h1>Winter riding</h1>
    <p><time datetime="2026-11-03" data-test-rect="0,40,120,20">3 November 2026</time> <time class="updated" datetime="2026-11-20" data-test-rect="0,60,120,20">20 November</time></p>
    <p>${LONG}</p></article></main>`);

  it("by its index and datetime, and by its datetime when the index moved", async () => {
    open = await loadContentScript(PAGE);
    const res = await open.send({ type: "ANALYZE_ONPAGE" });
    const target = { kind: "date", index: res.visibleDates[1].i, datetime: res.visibleDates[1].datetime };
    await expect(open.send({ type: "HIGHLIGHT", target })).resolves.toEqual({ ok: true });
    expect(open.document.querySelector("time.updated").style.outline).not.toBe("");
    // A date added above it: the index points elsewhere now, and the datetime finds it again.
    open.document.querySelector("article").insertAdjacentHTML("afterbegin", '<time datetime="2020-01-01" data-test-rect="0,0,50,20">x</time>');
    await expect(open.send({ type: "HIGHLIGHT_ISSUES", items: [{ target, label: "1 problem with the page's dates", severity: "low" }] })).resolves.toMatchObject({ shown: 1, missing: 0 });
    await expect(open.send({ type: "HIGHLIGHT", target: { kind: "date", index: 0, datetime: "1999-01-01" } })).resolves.toEqual({ ok: false });
  });

  it("from a saved result, without a new analysis", async () => {
    open = await loadContentScript(PAGE);
    await expect(open.send({ type: "HIGHLIGHT", target: { kind: "date", index: 1, datetime: "2026-11-20" } })).resolves.toEqual({ ok: true });
  });
});
