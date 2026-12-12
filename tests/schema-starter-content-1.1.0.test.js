// Step 24 of 1.1.0, X16, through the real content.js (tests/helpers/content-harness.js): breadcrumbTrail, the
// breadcrumb trail a reader sees, for the BreadcrumbList starter, and bylineHidden, for the Article starter's
// author (a byline hidden with CSS still has text: cleanText removes [hidden] only). The spec's tests 36 to
// 38 and 40, with the review's minor 14: an explicit order (a nav labelled as a breadcrumb, then the
// BreadcrumbList microdata, then a class or id), the innermost element that holds the crumbs rather than a
// page wrapper, one selector list shared with detectSchemaSignals, and WooCommerce's, Rank Math's and
// Yoast's current crumb written as bare text or a span without aria-current. The step's review added: a list
// item, or an element inside another trail's list item, is never a trail; a page wrapper with a header, main
// or footer is none; a crumb's sub-menu is no crumb; a crumb's name is the text readers see, without
// separators of any kind at its ends, read in one pass however long.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { analyze, html } from "./helpers/content-harness.js";

const URL = "https://www.example.be/fietsen/herstellen/";
const trail = async (body, head = "") => (await analyze(html(body, head), { url: URL })).breadcrumbTrail;
const HOME = { text: "Home", href: "https://www.example.be/" };
const FIETSEN = { text: "Fietsen", href: "https://www.example.be/fietsen/" };
const HERE = { text: "Herstellen", href: "" };

describe("breadcrumbTrail reads the visible trail in order (spec test 36)", () => {
  it("a nav labelled Breadcrumb: three items, the current page last without href", async () => {
    expect(await trail(`<nav aria-label="Breadcrumb"><ol><li><a href="/">Home</a> ›</li><li><a href="/fietsen/">Fietsen</a> ›</li><li aria-current="page">Herstellen</li></ol></nav><main><h1>Herstellen</h1></main>`))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("no breadcrumb gives an empty list, and so does one crumb", async () => {
    expect(await trail("<main><h1>Herstellen</h1><p>Text.</p></main>")).toEqual([]);
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/">Home</a></nav>')).toEqual([]);
  });

  it("links resolve against the page, and only http(s) links keep their address", async () => {
    expect(await trail('<nav aria-label="breadcrumbs"><a href="javascript:void(0)">Home</a> / <a href="fietsen/?a=1">Fietsen</a> / <a href="mailto:x@example.be">Mail</a></nav>'))
      .toEqual([{ text: "Home", href: "" }, { text: "Fietsen", href: "https://www.example.be/fietsen/herstellen/fietsen/?a=1" }, { text: "Mail", href: "" }]);
  });

  it("a home crumb that is only an icon takes its accessible name", async () => {
    expect(await trail('<ol class="breadcrumb"><li><a href="/" aria-label="Home"><svg aria-hidden="true"></svg></a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });
});

describe("breadcrumbTrail takes the trail itself, not a hidden copy or a wrapper (spec test 37, review minor 14)", () => {
  it("a display:none mobile copy comes first; li.breadcrumb-item inside .breadcrumb doesn't start a trail of its own", async () => {
    expect(await trail(`<div class="breadcrumb mobile" style="display:none"><a href="/">Home</a> / <a href="/m/">Mobile</a> / Hidden</div>
      <ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a></li><li class="breadcrumb-item"><a href="/fietsen/">Fietsen</a></li><li class="breadcrumb-item active" aria-current="page">Herstellen</li></ol>`))
      .toEqual([HOME, FIETSEN, HERE]);
    // Hidden by a stylesheet, and by [hidden].
    expect(await trail(`<nav class="crumbs-mobile breadcrumbs"><a href="/">Home</a> / <a href="/x/">X</a></nav><nav hidden class="breadcrumbs"><a href="/">Home</a> / <a href="/y/">Y</a></nav>
      <nav class="breadcrumbs desktop"><a href="/">Home</a> / <a href="/fietsen/">Fietsen</a> / Herstellen</nav>`, "<style>.crumbs-mobile { display: none }</style>")).toEqual([HOME, FIETSEN, HERE]);
  });

  it("a page wrapper named after the breadcrumb is skipped for the element that holds the crumbs", async () => {
    const menu = Array.from({ length: 15 }, (_, i) => `<li><a href="/m${i}/">Menu ${i}</a></li>`).join("");
    expect(await trail(`<div class="page has-breadcrumbs"><header><ul class="menu">${menu}</ul></header>
      <div class="breadcrumbs"><a href="/">Home</a> » <a href="/fietsen/">Fietsen</a> » <span class="current">Herstellen</span></div><main><h1>Herstellen</h1></main></div>`))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("the innermost element wins: a wrapper whose own list or links would make a trail of 2 to 12 is passed over", async () => {
    // The wrapper holds no header, main or footer, so only the innermost rule keeps its 3-item menu out.
    const menu = Array.from({ length: 3 }, (_, i) => `<li><a href="/m${i}/">Menu ${i}</a></li>`).join("");
    expect(await trail(`<div class="layout has-breadcrumbs"><ul class="menu">${menu}</ul>
      <div class="breadcrumbs"><a href="/">Home</a> » <a href="/fietsen/">Fietsen</a> » <span class="current">Herstellen</span></div><div class="content"><p>Text.</p></div></div>`))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail(`<div class="layout has-breadcrumbs"><a href="/shop/">Shop</a> <a href="/blog/">Blog</a>
      <div class="breadcrumbs"><a href="/">Home</a> » <a href="/fietsen/">Fietsen</a> » Herstellen</div></div>`)).toEqual([HOME, FIETSEN, HERE]);
  });

  it("a page wrapper with a header, main or footer and no trail inside gives none (review: has-breadcrumbs)", async () => {
    expect(await trail(`<div id="page" class="site has-breadcrumbs"><header><nav><a href="/">Home</a> <a href="/shop/">Shop</a> <a href="/over/">Over ons</a> <a href="/contact/">Contact</a></nav></header>
      <main><h1>Herstellen</h1><p>Text.</p></main><footer><a href="/privacy/">Privacy</a></footer></div>`)).toEqual([]);
    expect(await trail(`<div class="has-breadcrumbs"><ul class="menu"><li><a href="/">Home</a></li><li><a href="/shop/">Shop</a></li></ul><main><h1>Herstellen</h1></main></div>`)).toEqual([]);
  });

  it("a page header named after the breadcrumb that holds the H1 and the trail still gives the trail", async () => {
    // Many themes wrap the page title and the trail in one "breadcrumb-area": the H1 is no sign of a page wrapper.
    expect(await trail('<section class="breadcrumb-area"><h1>Herstellen</h1><ul><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ul></section>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("a list item never starts a trail of its own, even one that holds a link and more text", async () => {
    for (const sep of ["❯", "▸", "\\", "›", "»", "→", "⟩", "/"]) {
      expect(await trail(`<ul class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a> ${sep} </li><li class="breadcrumb-item"><a href="/fietsen/">Fietsen</a> ${sep} </li><li class="breadcrumb-item active">Herstellen</li></ul>`), sep)
        .toEqual([HOME, FIETSEN, HERE]);
    }
    // Bootstrap's current crumb with "(current)" for screen readers only.
    expect(await trail('<ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a></li><li class="breadcrumb-item"><a href="/fietsen/">Fietsen</a></li><li class="breadcrumb-item active"><a>Herstellen</a> <span class="sr-only">(current)</span></li></ol>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // A Material icon's ligature as the separator.
    expect(await trail('<ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a><i class="material-icons">chevron_right</i></li><li class="breadcrumb-item"><a href="/fietsen/">Fietsen</a><i class="material-icons">chevron_right</i></li><li class="breadcrumb-item">Herstellen</li></ol>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // A crumb's own wrapper inside its list item.
    expect(await trail('<ol class="breadcrumb"><li><span class="breadcrumb-link"><a href="/">Home</a> ❯</span></li><li><span class="breadcrumb-link"><a href="/fietsen/">Fietsen</a> ❯</span></li><li>Herstellen</li></ol>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("a crumb with a dropdown of sibling pages is one crumb: its sub-menu is no part of the trail", async () => {
    expect(await trail(`<ul class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a></li><li class="breadcrumb-item breadcrumb-dropdown"><a href="/fietsen/">Fietsen</a>
      <ul class="dropdown-menu"><li><a href="/stad/">Stadsfietsen</a></li><li><a href="/race/">Racefietsen</a></li></ul></li><li class="breadcrumb-item active">Herstellen</li></ul>`))
      .toEqual([HOME, FIETSEN, HERE]);
    // The dropdown in a wrapper named after the breadcrumb: an element inside another trail's list item is no trail.
    expect(await trail(`<ul class="breadcrumb"><li><a href="/">Home</a></li><li><div class="breadcrumb-dropdown"><a href="/fietsen/">Fietsen</a>
      <ul class="dropdown-menu"><li><a href="/stad/">Stadsfietsen</a></li><li><a href="/race/">Racefietsen</a></li></ul></div></li><li>Herstellen</li></ul>`))
      .toEqual([HOME, FIETSEN, HERE]);
    // The current crumb with a switcher to its sibling pages keeps no address: the sub-menu's links are not its own.
    expect(await trail(`<ol class="breadcrumb"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li>
      <li class="active">Herstellen<ul class="dropdown-menu"><li><a href="/onderhoud/">Onderhoud</a></li></ul></li></ol>`)).toEqual([HOME, FIETSEN, HERE]);
  });

  it("a nav labelled as a breadcrumb comes before the microdata, which comes before a class", async () => {
    expect(await trail(`<div class="breadcrumbs"><a href="/">Start</a> / <a href="/a/">A</a></div>
      <div itemscope itemtype="https://schema.org/BreadcrumbList"><a href="/">Micro</a> / <a href="/b/">B</a></div>
      <nav aria-label="Kruimelpad"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen</nav>`)).toEqual([HOME, FIETSEN, HERE]);
    expect(await trail(`<div class="breadcrumbs"><a href="/">Start</a> / <a href="/a/">A</a></div>
      <ol itemscope itemtype="https://schema.org/BreadcrumbList"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol>`)).toEqual([HOME, FIETSEN, HERE]);
  });

  it("detectSchemaSignals' hasBreadcrumb is this trail (seam review 2, reading-3): each kind of the one selector list with a trail, none with one link", async () => {
    const has = async (body) => (await analyze(html(body), { url: URL })).schemaSignals.hasBreadcrumb;
    const CRUMBS = '<a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen';
    for (const open of ['<div id="breadcrumb">', '<div class="kruimelpad">', '<div class="brotkrumen">', '<nav aria-label="Broodkruimels">', '<div role="navigation" aria-label="Breadcrumb">',
      '<div itemscope itemtype="https://schema.org/BreadcrumbList">', '<div itemprop="breadcrumb">']) {
      const close = open.startsWith("<nav") ? "</nav>" : "</div>";
      expect(await has(`${open}${CRUMBS}${close}`), open).toBe(true);
      expect(await has(`${open}<a href="/">Home</a>${close}`), `${open} one link`).toBe(false);
    }
    expect(await has('<div class="breadcrumb">No link</div><nav aria-label="Main"><a href="/">Home</a></nav>')).toBe(false);
  });
});

describe("the current crumb as WordPress plugins write it (review minor 14)", () => {
  it("WooCommerce: bare text after the last link, slashes between", async () => {
    expect(await trail('<nav class="woocommerce-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a>&nbsp;&#47;&nbsp;<a href="/fietsen/">Fietsen</a>&nbsp;&#47;&nbsp;Herstellen</nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("Rank Math: a span.last without aria-current, separators in spans", async () => {
    expect(await trail('<nav aria-label="breadcrumbs" class="rank-math-breadcrumb"><p><a href="/">Home</a><span class="separator"> - </span><a href="/fietsen/">Fietsen</a><span class="separator"> - </span><span class="last">Herstellen</span></p></nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("Yoast: nested spans, a prefix before the first link is no crumb", async () => {
    expect(await trail('<p id="breadcrumbs">You are here: <span><span><a href="/">Home</a></span> » <span><a href="/fietsen/">Fietsen</a></span> » <span class="breadcrumb_last" aria-current="page">Herstellen</span></span></p>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("a repeated crumb (an icon link and a text link to the home page) is kept once", async () => {
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/">Home</a><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen</nav>')).toEqual([HOME, FIETSEN, HERE]);
  });
});

describe("breadcrumbTrail: limits, and texts kept as text (spec test 38)", () => {
  it("more than 12 items gives none: that is a menu", async () => {
    const items = Array.from({ length: 13 }, (_, i) => `<li><a href="/c${i}/">Crumb ${i}</a></li>`).join("");
    expect(await trail(`<nav aria-label="Breadcrumb"><ol>${items}</ol></nav>`)).toEqual([]);
    const twelve = Array.from({ length: 12 }, (_, i) => `<li><a href="/c${i}/">Crumb ${i}</a></li>`).join("");
    expect(await trail(`<nav aria-label="Breadcrumb"><ol>${twelve}</ol></nav>`)).toHaveLength(12);
  });

  it("a long text is cut at 100 characters and marked cut; a very long address is dropped", async () => {
    const long = "Lange categorie ".repeat(20);
    const res = await trail(`<nav aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/${"a".repeat(2100)}/">${long}</a> › Herstellen</nav>`);
    expect(res[1]).toEqual({ text: Array.from(long.trim()).slice(0, 100).join(""), href: "", cut: true });
    expect(res[0]).toEqual(HOME);
  });

  it("markup in a crumb's text stays text", async () => {
    const res = await trail('<nav aria-label="Breadcrumb"><a href="/">&lt;img src=x onerror=1&gt; Home</a> › <a href="/fietsen/">Fietsen</a> › <span>Her<b>stellen</b><script>void 0</script></span></nav>');
    expect(res).toEqual([{ text: "<img src=x onerror=1> Home", href: "https://www.example.be/" }, FIETSEN, HERE]);
  });

  it("a hidden crumb and an empty one are skipped", async () => {
    expect(await trail('<nav aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li style="display:none"><a href="/x/">Hidden</a></li><li> › </li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol></nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // Links without list items: a hidden one ("Mobile", hidden itself or by its wrapper) is no crumb either.
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/m/" style="display:none">Mobile</a><a href="/fietsen/">Fietsen</a> › Herstellen</nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/">Home</a> › <span class="mobile-only" style="display:none"><a href="/m/">Mobile</a></span><a href="/fietsen/">Fietsen</a> › Herstellen</nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("an icon link takes its image's alt", async () => {
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/"><img src="/home.svg" alt="Home"></a> › <a href="/fietsen/">Fietsen</a> › Herstellen</nav>')).toEqual([HOME, FIETSEN, HERE]);
  });

  it("more than 40 list items or links is no breadcrumb, even when most are hidden", async () => {
    const items = (n, hidden) => Array.from({ length: n }, (_, i) => `<li${i < hidden ? ' style="display:none"' : ""}><a href="/c${i}/">Crumb ${i}</a></li>`).join("");
    expect(await trail(`<nav aria-label="Breadcrumb"><ol>${items(41, 39)}</ol></nav>`)).toEqual([]);
    expect(await trail(`<nav aria-label="Breadcrumb"><ol>${items(40, 38)}</ol></nav>`)).toHaveLength(2);
    const links = (n, hidden) => Array.from({ length: n }, (_, i) => `<a href="/c${i}/"${i < hidden ? ' style="display:none"' : ""}>Crumb ${i}</a>`).join(" › ");
    expect(await trail(`<nav aria-label="Breadcrumb">${links(41, 39)}</nav>`)).toEqual([]);
    expect(await trail(`<nav aria-label="Breadcrumb">${links(40, 38)}</nav>`)).toHaveLength(2);
  });
});

describe("a crumb's name is the text readers see (review: crumb names)", () => {
  it("separators outside the usual list are trimmed in a labelled nav too", async () => {
    expect(await trail('<nav aria-label="Breadcrumb"><ul class="breadcrumb"><li><a href="/">Home</a> ❯ </li><li><a href="/fietsen/">Fietsen</a> ❯ </li><li>Herstellen</li></ul></nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // Marks that belong to a name stay: a plus, a trade mark, a closing bracket, a currency.
    expect(await trail('<nav aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/c/">C++</a></li><li><a href="/n/">Needle™</a></li><li><a href="/f/">Fietsen (oud)</a></li><li>Onder 100 €</li></ol></nav>'))
      .toEqual([HOME, { text: "C++", href: "https://www.example.be/c/" }, { text: "Needle™", href: "https://www.example.be/n/" }, { text: "Fietsen (oud)", href: "https://www.example.be/f/" }, { text: "Onder 100 €", href: "" }]);
  });

  it("after the last link, the current crumb stops at a control or a block: no Share or Print", async () => {
    expect(await trail('<div class="breadcrumbs"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen <button>Share this page</button> <span>Print</span></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<div class="breadcrumbs"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › <strong>Herstellen</strong><div class="tools"><a>Print</a></div></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("text hidden with CSS, or there for screen readers only, is no part of a crumb", async () => {
    expect(await trail('<div class="breadcrumbs"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › <span>Herstellen</span><span style="display:none"> (hidden extra)</span></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/">Home<span class="visually-hidden"> (start page)</span></a> › <a href="/fietsen/">Fiets<span style="visibility:hidden">x</span>en</a> › Herstellen</nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // A crumb with nothing else to show keeps the text for screen readers: a home icon with "Home" for them.
    expect(await trail('<nav aria-label="Breadcrumb"><a href="/"><svg aria-hidden="true"><title>House</title></svg><span class="sr-only">Home</span></a> › <a href="/fietsen/">Fietsen</a> › Herstellen</nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("a long run of separators is read once (review: CRUMB_SEP backtracked over it)", async () => {
    const dashes = "-".repeat(100000);
    const res = await trail(`<nav aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/x/">a${dashes}b</a> › ${"›".repeat(50000)}Herstellen${"/".repeat(50000)}</nav>`);
    expect(res).toEqual([HOME, { text: `a${"-".repeat(99)}`, href: "https://www.example.be/x/", cut: true }, HERE]);
  });

  it("the trim looks at each character at most once (a step count, not a clock)", () => {
    const CONTENT = readFileSync(new globalThis.URL("../content.js", import.meta.url), "utf8");
    const sep = CONTENT.match(/const CRUMB_SEP_CHAR = (\/.+\/u);/)?.[1];
    expect(sep, "content.js has CRUMB_SEP_CHAR").toBeTruthy();
    const start = CONTENT.indexOf("function trimCrumb(");
    expect(start, "content.js has trimCrumb").toBeGreaterThan(0);
    const end = CONTENT.indexOf("\n  }\n", start);
    const real = new Function(`return ${sep};`)();
    let steps = 0;
    const counted = { test: (c) => { steps++; return real.test(c); } };
    const trimCrumb = new Function("CRUMB_SEP_CHAR", `${CONTENT.slice(start, end + 4)}; return trimCrumb;`)(counted);
    const cases = [["-".repeat(100000), ""], [`a${"-".repeat(100000)}`, "a"], [`${"-".repeat(100000)}b`, "b"],
      [`${"› ".repeat(50000)}Herstellen${" /".repeat(50000)}`, "Herstellen"], ["Herstellen", "Herstellen"], ["", ""]];
    for (const [text, want] of cases) {
      steps = 0;
      expect(trimCrumb(text)).toBe(want);
      expect(steps, text.slice(0, 12)).toBeLessThanOrEqual(text.length + 2);
    }
  });
});

// The confirm review of step 24: a wrapper named after the breadcrumb was still taken for the trail when it
// held no landmark, or when the breadcrumb inside it was hidden or too short. Its menu, its call to action
// or its social links then became a "ready" BreadcrumbList (Google: "must be a true representation").
describe("a wrapper is no trail, even without a landmark (confirm review: wrappers w1 to w4)", () => {
  it("a wrapper that holds a breadcrumb of one crumb, and a call to action next to it, gives none (w1)", async () => {
    expect(await trail('<div class="breadcrumb-wrap"><h1>Herstellen</h1><nav class="breadcrumbs"><a href="/">Home</a></nav><a href="/offerte/">Offerte aanvragen</a></div><main><p>x</p></main>')).toEqual([]);
    expect(await trail('<div class="breadcrumb-wrap"><h1>Herstellen</h1><div class="breadcrumbs"><a href="/">Home</a></div> <a href="/offerte/">Offerte aanvragen</a></div>')).toEqual([]);
    // The text after the short breadcrumb is no crumb of the wrapper either.
    expect(await trail('<div class="breadcrumb-wrap"><nav class="breadcrumbs"><a href="/">Home</a></nav> Vraag vandaag nog een offerte aan.</div>')).toEqual([]);
  });

  it("a wrapper that holds a hidden breadcrumb and other links gives none (w2)", async () => {
    expect(await trail('<section class="page-title-breadcrumbs"><h1>Herstellen</h1><div class="breadcrumbs" style="display:none"><a href="/">Home</a> / Herstellen</div><a href="https://facebook.com/x">Facebook</a> <a href="https://instagram.com/x">Instagram</a></section><main><p>x</p></main>')).toEqual([]);
    expect(await trail('<section class="page-title-breadcrumbs"><h1>Herstellen</h1><div class="breadcrumbs" hidden><a href="/">Home</a> / Herstellen</div><a href="/offerte/">Offerte</a> <a href="/bel-ons/">Bel ons</a></section>')).toEqual([]);
  });

  it("a wrapper with a header, footer or menu that is no landmark element gives none (w3, w4)", async () => {
    expect(await trail('<div id="wrapper" class="with-breadcrumbs"><div id="header"><div class="menu"><a href="/">Home</a> <a href="/diensten/">Diensten</a> <a href="/contact/">Contact</a></div></div><div id="content"><h1>Herstellen</h1><p>Text.</p></div><div id="footer">© 2026</div></div>')).toEqual([]);
    expect(await trail('<div id="wrapper" class="with-breadcrumbs"><div id="header"><a href="/">Home</a> <a href="/shop/">Shop</a> <a href="/over/">Over ons</a> <a href="/contact/">Contact</a></div><div id="content"><h1>Herstellen</h1></div><div id="footer"><a href="/privacy/">Privacy</a></div></div>')).toEqual([]);
    expect(await trail('<div class="layout-breadcrumbs"><nav class="menu"><ul><li><a href="/">Home</a></li><li><a href="/diensten/">Diensten</a></li><li><a href="/contact/">Contact</a></li></ul></nav><section><h1>Herstellen</h1></section></div>')).toEqual([]);
    for (const part of ['<div id="masthead">', '<div class="site-header">', '<div id="footer">', '<div id="colophon">', '<div class="site-footer">', '<nav aria-label="Hoofdmenu">', '<div role="navigation">']) {
      const close = part.startsWith("<nav") ? "</nav>" : "</div>";
      expect(await trail(`<div class="has-breadcrumbs">${part}<a href="/">Home</a> <a href="/shop/">Shop</a> <a href="/contact/">Contact</a>${close}<p>Text.</p></div>`), part).toEqual([]);
    }
  });

  it("the trail inside such a wrapper is still read", async () => {
    expect(await trail(`<div id="wrapper" class="with-breadcrumbs"><div id="header"><a href="/">Home</a> <a href="/shop/">Shop</a></div>
      <div class="breadcrumbs"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen</div><div id="footer">© 2026</div></div>`)).toEqual([HOME, FIETSEN, HERE]);
    expect(await trail(`<section class="breadcrumb-area"><div class="breadcrumbs mobile" style="display:none"><a href="/">Home</a> › Herstellen</div>
      <div class="breadcrumbs desktop"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen</div></section>`)).toEqual([HOME, FIETSEN, HERE]);
  });

  it("crumbs named after the breadcrumb are parts of the trail, not breadcrumbs of their own", async () => {
    // Inline crumbs (span.breadcrumb-item, a.breadcrumb-link), one of them hidden on a small screen.
    expect(await trail('<div class="breadcrumbs"><span class="breadcrumb-item"><a href="/">Home</a></span> › <span class="breadcrumb-item d-none" style="display:none"><a href="/m/">Mobile</a></span><a class="breadcrumb-link" href="/fietsen/">Fietsen</a> › <span class="breadcrumb-item active">Herstellen</span></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // AIOSEO.
    expect(await trail('<div class="aioseo-breadcrumbs"><span class="aioseo-breadcrumb"><a href="/">Home</a></span><span class="aioseo-breadcrumb-separator">»</span><span class="aioseo-breadcrumb"><a href="/fietsen/">Fietsen</a></span><span class="aioseo-breadcrumb-separator">»</span><span class="aioseo-breadcrumb">Herstellen</span></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // A labelled nav that holds the list named after the breadcrumb (Bootstrap), and a Drupal block that holds
    // a nav labelled by its own heading (stable9: no class on the nav).
    expect(await trail('<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a></li><li class="breadcrumb-item"><a href="/fietsen/">Fietsen</a></li><li class="breadcrumb-item active">Herstellen</li></ol></nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<div id="block-site-breadcrumbs"><nav role="navigation" aria-labelledby="system-breadcrumb"><h2 id="system-breadcrumb" class="visually-hidden">Breadcrumb</h2><ol><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol></nav></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("each element's crumbs are read once, however many roots hold it (a step count, not a clock)", async () => {
    // crumbsIn asks its element for its list items once per read: count that on the breadcrumb divs.
    const reads = new Map();
    const setup = (w) => {
      const all = w.Element.prototype.querySelectorAll;
      w.Element.prototype.querySelectorAll = function (sel) {
        if (sel === "li" && this.localName === "div" && /breadcrumb/.test(this.className)) reads.set(this, (reads.get(this) || 0) + 1);
        return all.call(this, sel);
      };
    };
    const inner = Array.from({ length: 20 }, (_, i) => `<div class="breadcrumb b${i}"><a href="/a${i}/">A${i}</a> › <a href="/b${i}/">B${i}</a></div>`).join("");
    const res = (await analyze(html(`<div class="breadcrumbs outer">${inner}</div>`), { url: URL, setup })).breadcrumbTrail;
    expect(res.map((c) => c.text)).toEqual(["A0", "B0"]);
    expect(reads.size).toBe(21);
    expect(Math.max(...reads.values())).toBe(1);
  });
});

describe("after the last link, elements that show nothing don't end the trail (confirm review: meta)", () => {
  it("Breadcrumb NavXT without a BreadcrumbList type on its wrapper: a meta after each crumb", async () => {
    expect(await trail('<div class="breadcrumbs"><span property="itemListElement" typeof="ListItem"><a property="item" typeof="WebPage" href="/" class="home"><span property="name">Home</span></a><meta property="position" content="1"></span> &gt; <span property="itemListElement" typeof="ListItem"><a property="item" typeof="WebPage" href="/fietsen/"><span property="name">Fietsen</span></a><meta property="position" content="2"></span> &gt; <span property="itemListElement" typeof="ListItem"><span property="name" class="post post-page current-item">Herstellen</span><meta property="url" content="https://www.example.be/fietsen/herstellen/"><meta property="position" content="3"></span></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("Genesis: a meta inside each crumb's wrapper, the current crumb as bare text", async () => {
    expect(await trail('<div class="breadcrumb">You are here: <span class="breadcrumb-link-wrap"><a class="breadcrumb-link" href="/"><span class="breadcrumb-link-text-wrap">Home</span></a><meta itemprop="position" content="1"></span> <span aria-label="breadcrumb separator">/</span> <span class="breadcrumb-link-wrap"><a class="breadcrumb-link" href="/fietsen/"><span class="breadcrumb-link-text-wrap">Fietsen</span></a><meta itemprop="position" content="2"></span> <span aria-label="breadcrumb separator">/</span> Herstellen</div>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("a home crumb with a meta, then the current crumb, is a trail of two; a script or a link element is skipped too", async () => {
    expect(await trail('<div class="breadcrumbs"><span><a href="/">Home</a><meta itemprop="position" content="1"></span> › <span>Herstellen</span></div>')).toEqual([HOME, HERE]);
    expect(await trail('<div class="breadcrumbs"><a href="/">Home</a><link itemprop="item" href="/"><script>void 0</script> › Herstellen</div>')).toEqual([HOME, HERE]);
    // A block still ends it: no Share or Print.
    expect(await trail('<div class="breadcrumbs"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a><meta itemprop="position" content="2"> › Herstellen<div class="tools"><a>Print</a></div></div>')).toEqual([HOME, FIETSEN, HERE]);
  });
});

// The second confirm review of step 24. A wrapper named after the breadcrumb whose header has no id or element
// Needle knows (a class, div.navbar, a ul.menu without a nav) still gave its menu as a "ready" trail. A wrapper
// shows the page's text, or links beside its list; a trail shows little beside its crumbs. A trail's own nav
// with a label in another language was taken for a menu. Sphinx's "View page source" was a crumb.
const LONG = "Wij herstellen fietsen van elk merk, snel en vakkundig, in ons atelier in Gent. ".repeat(3);
const MENU = '<ul class="main-menu"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li><a href="/herstellen/">Herstellingen</a></li><li><a href="/over-ons/">Over ons</a></li><li><a href="/contact/">Contact</a></li></ul>';

describe("a wrapper's menu is no trail, whatever its header is called (confirm review 2: page text and links)", () => {
  it("a wrapper whose menu sits next to a logo, a call to action and the page's text gives none", async () => {
    expect(await trail(`<div id="page-wrapper" class="page-wrapper has-breadcrumbs"><div class="top-header"><div class="container"><a class="logo" href="/"><img src="/logo.png" alt="Fietsen Peeters"></a>${MENU}</div></div>
      <div class="content-area"><h1>Herstellen</h1><p>${LONG}<a href="/offerte/">Vraag een offerte</a>.</p></div><div class="bottom"><p>© 2026 Fietsen Peeters · <a href="/privacy/">Privacy</a></p></div></div>`)).toEqual([]);
  });

  it("a header with a class, a div.menu or ul.menu without a nav element, or a div.navbar gives none", async () => {
    const content = `<div class="content"><h1>Herstellen</h1><p>${LONG}</p></div>`;
    for (const body of [
      `<div id="wrapper" class="with-breadcrumbs"><div class="header"><div class="menu"><a href="/">Home</a> <a href="/diensten/">Diensten</a> <a href="/contact/">Contact</a></div></div>${content}<div class="footer">© 2026</div></div>`,
      `<div class="page has-breadcrumbs"><div id="top"><a href="/">Home</a> <a href="/diensten/">Diensten</a> <a href="/over/">Over ons</a> <a href="/contact/">Contact</a></div>${content}</div>`,
      `<div class="with-breadcrumbs"><div class="menu">${MENU}</div>${content}</div>`,
      `<div class="layout has-breadcrumbs">${MENU.replace("main-menu", "menu")}${content}</div>`,
      `<div class="wrapper with-breadcrumb"><div class="navbar navbar-default"><div class="container">${MENU}</div></div><div class="container"><h1>Herstellen</h1><p>${LONG}</p></div></div>`,
      `<div class="has-breadcrumb"><div class="navbar"><ul class="navbar-nav"><li class="nav-item"><a class="nav-link" href="/">Home</a></li><li class="nav-item"><a class="nav-link" href="/diensten/">Diensten</a></li><li class="nav-item"><a class="nav-link" href="/contact/">Contact</a></li></ul></div>${content}</div>`
    ]) expect(await trail(body), body.slice(0, 70)).toEqual([]);
  });

  it("a list with a link beside it is a menu, even without page text: a logo", async () => {
    expect(await trail(`<div class="header-breadcrumbs"><a class="logo" href="/"><img src="/logo.png" alt="Fietsen Peeters"></a>${MENU}</div>`)).toEqual([]);
  });

  it("a trail's prefix, separators, icons and current crumb, and the page's H1, are no page text", async () => {
    expect(await trail('<section class="breadcrumb-area"><h1>Herstellingen van stads- en racefietsen, elk merk, in ons atelier in Gent</h1><span>U bevindt zich hier:</span><ul><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ul></section>'))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<div class="breadcrumbs">Sie befinden sich hier: <a href="/">Home</a> <span class="material-icons">chevron_right</span> <a href="/fietsen/">Fietsen</a> <span class="material-icons">chevron_right</span> Herstellen</div>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });

  it("the trail inside such a wrapper is still read", async () => {
    expect(await trail(`<div class="page-wrapper has-breadcrumbs"><div class="top-header"><a class="logo" href="/"><img alt="Fietsen Peeters"></a>${MENU}</div>
      <div class="content-area"><nav class="breadcrumbs"><a href="/">Home</a> › <a href="/fietsen/">Fietsen</a> › Herstellen</nav><h1>Herstellen</h1><p>${LONG}</p></div></div>`)).toEqual([HOME, FIETSEN, HERE]);
  });

  it("an element is walked only up to its first link, line of text or 200 nodes beside its crumbs (a step count, not a clock)", async () => {
    // 20 nested elements and 1,000 empty ones beside two links: count the style reads on the empty ones, with
    // and without names after the breadcrumb. Unbounded, each of the 20 would read all 1,000.
    const page = (name) => {
      let body = `<a href="/a/">A</a>${'<div class="filler"></div>'.repeat(1000)}<a href="/b/">B</a>`;
      for (let i = 0; i < 20; i++) body = `<div class="${name}${i}">${body}</div>`;
      return html(body);
    };
    const read = async (name) => {
      let calls = 0;
      const setup = (w) => {
        const real = w.getComputedStyle;
        w.getComputedStyle = function (el, ...rest) { if (el?.classList?.contains("filler")) calls++; return real.call(this, el, ...rest); };
      };
      const res = await analyze(page(name), { url: URL, setup });
      return { calls, trail: res.breadcrumbTrail };
    };
    const named = await read("breadcrumb-w");
    const plain = await read("w");
    expect(named.trail).toEqual([]);
    expect(named.calls - plain.calls).toBeLessThanOrEqual(20 * 200);
  });
});

describe("a trail ends at the crumb marked as current (confirm review 2: Sphinx and MkDocs)", () => {
  const docs = async (body) => (await analyze(html(body), { url: "https://docs.example.org/en/latest/install.html" })).breadcrumbTrail;
  const DOCS = { text: "Home", href: "https://docs.example.org/en/latest/index.html" };
  const GUIDE = { text: "Guide", href: "https://docs.example.org/en/latest/guide/index.html" };
  const INSTALL = { text: "Install", href: "" };

  it("sphinx_rtd_theme: 'View page source' after the active crumb is no crumb", async () => {
    expect(await docs('<div role="navigation" aria-label="Page navigation"><ul class="wy-breadcrumbs"><li><a href="index.html" class="icon icon-home" aria-label="Home"></a></li><li class="breadcrumb-item"><a href="guide/index.html">Guide</a></li><li class="breadcrumb-item active">Install</li><li class="wy-breadcrumbs-aside"><a href="_sources/install.rst.txt" rel="nofollow"> View page source</a></li></ul><hr/></div><div role="main"><h1>Install</h1></div>'))
      .toEqual([DOCS, GUIDE, INSTALL]);
  });

  it("an older theme labelled 'breadcrumbs navigation', without an active class: the aside is no crumb either", async () => {
    expect(await docs('<div role="navigation" aria-label="breadcrumbs navigation"><ul class="wy-breadcrumbs"><li><a href="index.html">Home</a> &raquo;</li><li><a href="guide/index.html">Guide</a> &raquo;</li><li>Install</li><li class="wy-breadcrumbs-aside"><a href="_sources/install.rst.txt" rel="nofollow"> View page source</a></li></ul><hr/></div>'))
      .toEqual([DOCS, GUIDE, INSTALL]);
    expect(await docs('<div role="navigation" aria-label="breadcrumbs navigation"><ul class="wy-breadcrumbs"><li><a href="index.html">Home</a> &raquo;</li><li><a href="guide/index.html">Guide</a> &raquo;</li><li>Install</li><li class="wy-breadcrumbs-aside"><a href="https://github.com/x/y/edit/main/docs/install.md" class="icon icon-github"> Edit on GitHub</a></li></ul><hr/></div>'))
      .toEqual([DOCS, GUIDE, INSTALL]);
  });

  it("aria-current or a class on the crumb's own element ends it too; a sub-menu's active item and aria-current=false don't", async () => {
    expect(await trail('<ol class="breadcrumb"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li><span aria-current="page">Herstellen</span></li><li><a href="/print/">Print</a></li></ol>')).toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<ol class="breadcrumb"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li class="trail-end">Herstellen</li><li><a href="/delen/">Delen</a></li></ol>')).toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<ol class="breadcrumb"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li><span class="current">Herstellen</span></li><li><a href="/delen/">Delen</a></li></ol>')).toEqual([HOME, FIETSEN, HERE]);
    expect(await trail(`<ul class="breadcrumb"><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a><ul class="dropdown-menu"><li class="active"><a href="/fietsen/herstellen/">Herstellen</a></li><li><a href="/fietsen/stad/">Stad</a></li></ul></li><li class="active">Herstellen</li></ul>`))
      .toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<ol class="breadcrumb"><li><a href="/" aria-current="false">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol>')).toEqual([HOME, FIETSEN, HERE]);
  });

  // The lane's last review (P2): the first crumb marked as current ended the trail, so a parent crumb that holds
  // a mark cut a correct trail short, still "ready". The last crumb marked as current ends it.
  it("the last crumb marked as current ends it: a parent crumb that holds a mark doesn't cut the trail", async () => {
    const HIDDEN_MENU = "<style>.dropdown-menu{display:none}</style>";
    // Bootstrap 4: a div dropdown of sibling pages, hidden with CSS, with aria-current="page" on the current page's link.
    expect(await trail(`<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a></li><li class="breadcrumb-item dropdown"><a href="/fietsen/">Fietsen</a> <button class="dropdown-toggle" aria-expanded="false"><span class="sr-only">Meer</span></button><div class="dropdown-menu"><a class="dropdown-item" href="/fietsen/verhuur/">Verhuur</a><a class="dropdown-item" aria-current="page" href="/fietsen/herstellen/">Herstellen</a></div></li><li class="breadcrumb-item active" aria-current="page">Herstellen</li></ol></nav>`, HIDDEN_MENU))
      .toEqual([HOME, FIETSEN, HERE]);
    // aria-current="true" on the current section's crumb, aria-current="page" on the page's.
    expect(await trail('<nav aria-label="breadcrumb"><ol><li><a href="/">Home</a></li><li aria-current="true"><a href="/fietsen/">Fietsen</a></li><li aria-current="page">Herstellen</li></ol></nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
    // An active-trail toggle: the parent crumb's own link marked active.
    expect(await trail(`<nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Home</a></li><li class="breadcrumb-item dropdown"><a class="dropdown-toggle active" href="/fietsen/">Fietsen</a><ul class="dropdown-menu"><li><a href="/fietsen/verhuur/">Verhuur</a></li></ul></li><li class="breadcrumb-item active">Herstellen</li></ol></nav>`, HIDDEN_MENU))
      .toEqual([HOME, FIETSEN, HERE]);
    // Joomla 3 with "Show You are here" off: an empty first li.active before the trail.
    expect(await trail('<div class="moduletable"><ul class="breadcrumb"><li class="active"><span class="divider icon-location"></span></li><li><a href="/" class="pathway">Home</a><span class="divider"><img src="/media/system/images/arrow.png" alt=""></span></li><li><a href="/fietsen/" class="pathway">Fietsen</a><span class="divider"><img src="/arrow.png" alt=""></span></li><li class="active"><span>Herstellen</span></li></ul></div>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });
});

describe("a trail's own nav is no menu, whatever its label (confirm review 2: inner nav)", () => {
  it("a nav labelled in German, French or English, or not at all, that holds the whole trail of an element named after the breadcrumb", async () => {
    for (const label of ['aria-label="Brotkrümelnavigation"', 'aria-label="Sie sind hier"', 'aria-label="Vous êtes ici"', 'aria-label="You are here"', ""]) {
      expect(await trail(`<div class="breadcrumb"><nav ${label}><ol><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol></nav></div><main><h1>Herstellen</h1></main>`), label)
        .toEqual([HOME, FIETSEN, HERE]);
    }
    expect(await trail('<div class="breadcrumbs-wrapper"><div role="navigation"><ol><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li>Herstellen</li></ol></div></div>')).toEqual([HOME, FIETSEN, HERE]);
    expect(await trail('<div class="breadcrumbs"><nav><a href="/">Home</a> / <a href="/fietsen/">Fietsen</a> / Herstellen</nav></div>')).toEqual([HOME, FIETSEN, HERE]);
  });

  it("a nav beside the page's title or other text is still a menu (w4)", async () => {
    expect(await trail('<div class="layout-breadcrumbs"><nav aria-label="Hauptmenü"><ul><li><a href="/">Home</a></li><li><a href="/diensten/">Diensten</a></li><li><a href="/contact/">Contact</a></li></ul></nav><section><h1>Herstellen</h1></section></div>')).toEqual([]);
    expect(await trail('<div class="has-breadcrumbs"><nav><ul><li><a href="/">Home</a></li><li><a href="/diensten/">Diensten</a></li></ul></nav><p>Text.</p></div>')).toEqual([]);
  });

  it("a nav labelled as a breadcrumb keeps its trail beside a hidden back link", async () => {
    expect(await trail('<nav aria-label="Breadcrumb" class="c-breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/fietsen/">Fietsen</a></li><li aria-current="page">Herstellen</li></ol><div class="c-breadcrumb__back" hidden><a href="/fietsen/">Terug naar Fietsen</a></div></nav>'))
      .toEqual([HOME, FIETSEN, HERE]);
  });
});

describe("bylineHidden (spec test 40)", () => {
  const read = async (body, head = "") => (await analyze(html(body, head), { url: URL })).bylineHidden;

  it("is true for a byline hidden by a stylesheet rule, though its text is still read", async () => {
    const res = await analyze(html('<article><h1>Herstellen</h1><p class="byline">Door Jan Peeters</p><p>Text.</p></article>', "<style>.byline { display: none }</style>"), { url: URL });
    expect(res.bylineHidden).toBe(true);
    expect(res.authorByline).toBe("Door Jan Peeters");
  });

  it("is false for a visible byline and when there is none", async () => {
    expect(await read('<article><h1>Herstellen</h1><p class="byline">Door Jan Peeters</p></article>')).toBe(false);
    expect(await read("<article><h1>Herstellen</h1><p>Text.</p></article>")).toBe(false);
    expect(await read('<article><div style="visibility:hidden"><a rel="author" href="/jan/">Jan Peeters</a></div></article>')).toBe(true);
  });
});
