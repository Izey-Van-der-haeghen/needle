/*
 * Preview harness: stands in for the chrome.* APIs so popup.html and
 * options.html run in a normal browser tab, on the fictional demo page in
 * fixtures/riverside.json. serve.js injects this classic script first in <head>.
 *
 * Query parameters:
 *   theme=light|dark|auto   saved theme (default light)
 *   access=0|1              optional site access granted (default 0)
 *   panel=1                 behave as the side panel instead of the popup
 *   welcome=1               show the first-run welcome note
 *   whatsnew=1              show "Needle was updated" (as after an update from 1.0.0)
 *   delay=<ms>              latency of every message (default 150)
 *   tab=<name>              open that tab, as a saved popupState would
 *
 * The 1.1.0 views' states (PLAN 2.7), one full-check view each (dev/check/fullcheck.mjs): see STATES.
 * A parameter the stub doesn't know throws, so a misspelt state can't draw the plain demo unnoticed.
 *
 * The preview never fabricates PageSpeed or DataForSEO results: those buttons
 * answer the way the real extension does without an API key or login. The one
 * exception is serp=1, which stands for a reader's own DataForSEO login and
 * answers Search Google with a made-up result on .example hosts.
 */
(() => {
  const q = new URLSearchParams(location.search);
  // Each state draws the demo with one new view filled. The step that builds the view fills in its
  // state here (seed data, tab handlers); until then the state draws the plain demo.
  const STATES = {
    fx: "fx=1: Fix this first with a tracker from an earlier audit (step 17)",
    filter: "filter=quick: Fix this first's Quick wins filter pressed on a page with more findings, Show all on, each Why and how and the Links card open (step 18)",
    vitals: "vitals=1: Core Web Vitals from this visit with an LCP that needs work and its three hints, three moved elements and the 150-shift note (step 19)",
    a11y: "a11y=1: Accessibility basics with counts and examples (step 20)",
    release: "release=1: Compare's release check against a staging copy of the demo page, with one problem on live; needs access=1 (step 23)",
    starters: "starters=1: the Structured data card open, with a JSON-LD starter that is ready and one with a value to fill in (step 24)",
    list: "list=1: many pages of one site, 50 rows (step 25)",
    serp: "serp=1: the SERP tab with a made-up Google result for the demo page, as with the reader's own DataForSEO login, and the top 3 other sites picked for Compare (step 15)",
    skip: "skip=1: the Links card open, so the Tab walk reaches the skip button before its 13 links (step 3)",
    missing: "missing=1: the Technical tab with \"Check how a missing page answers\" pressed; a made-up address redirects to the home page (step 12)",
    robots: "robots=1: the Technical tab with robots.txt's \"Try a change\" open, GPTBot allowed in the edit, /checkout/ added and the change tested (step 6); robots=worst also adds a 300-letter right-to-left rule with no place to break, a path past 2,048 characters and a line that is no web address (the full check's worst case)"
  };
  const KNOWN = new Set(["theme", "access", "panel", "welcome", "whatsnew", "delay", "tab", ...Object.keys(STATES)]);
  for (const k of q.keys()) {
    if (!KNOWN.has(k)) throw new Error(`Needle preview: unknown parameter "${k}". Known: ${[...KNOWN].join(", ")}`);
  }
  const DELAY = Math.max(0, Number(q.get("delay") ?? 150) || 0);
  const getSync = (url) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, false);
    xhr.send();
    return xhr.status === 200 ? xhr.responseText : null;
  };
  const FX = JSON.parse(getSync("/__preview/fixtures/riverside.json"));
  const MANIFEST = JSON.parse(getSync("/manifest.json"));
  const MESSAGES = JSON.parse(getSync("/_locales/en/messages.json"));
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const later = (fn) => new Promise((resolve, reject) => setTimeout(() => { try { resolve(clone(fn())); } catch (e) { reject(e); } }, DELAY));
  const listeners = () => { const s = new Set(); return { addListener: (f) => s.add(f), removeListener: (f) => s.delete(f), hasListener: (f) => s.has(f), _all: s }; };

  // ----- storage -----
  const globalOnChanged = listeners();
  function area(name, seed) {
    const data = clone(seed) || {};
    const onChanged = listeners();
    const pick = (keys) => {
      if (keys == null) return clone(data);
      if (typeof keys === "string") keys = [keys];
      if (Array.isArray(keys)) return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, clone(data[k])]));
      return Object.fromEntries(Object.entries(keys).map(([k, d]) => [k, k in data ? clone(data[k]) : d]));
    };
    const emit = (changes) => { onChanged._all.forEach((f) => f(changes, name)); globalOnChanged._all.forEach((f) => f(changes, name)); };
    return {
      get: async (keys) => pick(keys),
      set: async (obj) => { const ch = {}; for (const [k, v] of Object.entries(obj)) { ch[k] = { oldValue: data[k], newValue: clone(v) }; data[k] = clone(v); } emit(ch); },
      remove: async (keys) => { const ch = {}; [].concat(keys).forEach((k) => { if (k in data) { ch[k] = { oldValue: data[k] }; delete data[k]; } }); emit(ch); },
      clear: async () => { Object.keys(data).forEach((k) => delete data[k]); },
      setAccessLevel: async () => {},
      onChanged
    };
  }
  // release=1: the release check's staging host, a copy of the demo site on another host.
  const LIVE = new URL(FX.url);
  const STAGING_HOST = `staging.${LIVE.hostname.replace(/^www\./, "")}`;
  const STAGING = `https://${STAGING_HOST}`;
  const release = q.has("release");
  // ?tab=ai opens that tab, as a saved popupState would (the check pages use it). release=1 opens Compare
  // on "This page on another host" with the staging host typed, as a reader left it.
  const releaseState = release ? { activeTab: "compare", compareMode: "release", release: { role: "live", host: STAGING_HOST } } : {};
  // serp=1: the SERP tab with a keyword typed, and a DataForSEO login saved (a made-up one: nothing is sent).
  const serp = q.has("serp");
  const SERP_KEYWORD = "bike repairs riverside";
  const serpState = serp ? { activeTab: "serp", serp: { "serp-keyword": SERP_KEYWORD } } : {};
  // list=1: Compare on "Many pages of one site" with 50 addresses of the demo site typed, as a reader pasted them.
  const list = q.has("list");
  const LIST_PATHS = ["/repairs/", "/servicing/", "/e-bike-repairs/", "/puncture-repair/", "/brake-service/", "/gear-tuning/", "/wheel-truing/",
    "/chain-replacement/", "/bike-fitting/", "/rentals/", "/rentals/e-bikes/", "/rentals/kids/", "/shop/", "/shop/helmets/", "/shop/locks/",
    "/shop/lights/", "/shop/tyres/", "/shop/saddles/", "/shop/pumps/", "/shop/bags/", "/about/", "/contact/", "/opening-hours/", "/prices/",
    "/old-prices/", "/blog/", "/blog/winter-riding/", "/blog/commuting-tips/", "/blog/choosing-an-e-bike/", "/blog/tyre-pressure/",
    "/blog/cleaning-your-chain/", "/blog/riverside-routes/", "/blog/kids-first-bike/", "/he/", "/ar/", "/events/", "/events/group-rides/",
    "/workshops/", "/workshops/basic-maintenance/", "/gift-cards/", "/faq/", "/warranty/", "/careers/", "/privacy/", "/terms/",
    "/staff-only/", "/sale/", "/trade-in/", "/corporate/", "/discontinued/"];
  const listState = list ? { activeTab: "compare", compareMode: "list", urlList: { text: LIST_PATHS.map((p) => `${new URL(FX.url).origin}${p}`).join("\n") } } : {};
  // missing=1 and robots=1 open the Technical tab, where the missing-page check and robots.txt's tester are.
  const missingState = q.has("missing") || q.has("robots") ? { activeTab: "technical" } : {};
  // missing=1: the made-up address is the same in every render (/needle-404-check-000000000000), so the
  // snapshots and the spelling check see one text, not a new random word each time.
  if (q.has("missing")) crypto.getRandomValues = (bytes) => bytes.fill(0);
  // fx=1: the demo page was audited two days ago, as lib/changes.js keeps an audit: its snapshot then had no
  // H1 and three images without alt text, and its findings the same (no H1, three images without alt) and no
  // link with an empty href. The audit now finds 1 fixed, 1 new and 6 still open, one of them with fewer images.
  const fx = q.has("fx");
  const FX_AT = Date.now() - 2 * 24 * 3600 * 1000;
  const fxState = fx ? { snapshots: { [FX.url]: {
    snap: { v: 3, title: FX.onpage.title, description: FX.onpage.description, h1: "", canonical: FX.onpage.canonical, robots: "", lang: "en-GB", status: 200,
      xRobotsTag: "", schemaTypes: "BikeStore, BreadcrumbList, Service", hreflangCount: 3, headingCount: 6, wordCount: 148, imagesWithoutAlt: 3, score: 70 },
    ts: FX_AT, prev: null, prevTs: null,
    fx: { v: 1, prev: null, cur: { at: FX_AT, nv: MANIFEST.version, cfg: "preview", ran: ["page", "rendered", "ai", "robots", "sitemap"],
      ids: { "h1-missing": 1, "img-alt": 3, "title-long": 1, "desc-long": 1, "img-lazy-top": 1, "heading-skips": 1, "thin": 1 } } }
  } } } : {};
  const local = area("local", { popupState: { onboardingDismissed: q.get("welcome") !== "1", ...releaseState, ...serpState, ...listState, ...missingState, ...(q.get("tab") ? { activeTab: q.get("tab") } : {}) },
    ...(q.get("whatsnew") === "1" ? { whatsNew: { from: "1.0.0", at: Date.now() } } : {}),
    ...(serp ? { dfsLogin: "preview@example.com", dfsPassword: "preview" } : {}), ...fxState });
  const sync = area("sync", { theme: q.get("theme") || "light" });

  // ----- the demo page as the active tab -----
  const TAB = { id: 1, windowId: 1, url: FX.url, title: FX.title, active: true, status: "complete" };
  let access = q.get("access") === "1";

  // release=1: live's page still links to staging once, so the release check finds a problem on live.
  const PAGES = !release ? FX.pages : { ...FX.pages, [FX.url]: { ...FX.pages[FX.url],
    text: FX.pages[FX.url].text.replace("</main>", `<p><a href="${STAGING}/contact/">Contact us</a></p></main>`) } };

  // filter=<value>: the demo page has 5 quick wins and nothing high, too few for the filter's full view.
  // This state's page also has no viewport and its description outside <head> (high, for a developer), no
  // language, canonical, description or share image, an image that doesn't load, one shown larger than the
  // file and two more without alt text. Quick wins then holds 10 and hides 2 high findings, so "Show all",
  // the list's skip button and "Hidden by this filter" are all drawn. Only this state's page changes: the
  // screenshots keep the demo page.
  // starters=1: the demo page without its BreadcrumbList block, as an article with a visible trail and byline,
  // so Worth adding suggests BreadcrumbList (its starter ready) and Article (its date to fill in: the page
  // shows none). Only this state's page changes: the screenshots keep the demo page. A fixture with its own
  // trail and byline keeps them, and its dates (the full check's worst case, dev/check/fixtures/worst.json:
  // long, right-to-left and hostile crumbs); a BreadcrumbList inside another block goes too.
  const starters = q.has("starters");
  const ONPAGE = q.has("filter") ? (() => {
    const p = clone(FX.onpage);
    const noAlt = p.images.find((i) => i.altMissing);
    const photo = (n, more) => ({ ...noAlt, domIndex: 10 + n, src: `${noAlt.src}?photo=${n}`, ...more });
    p.images.push(photo(1, { altMissing: false, alt: "Wheel", upscaled: true }), photo(2, { altMissing: false, alt: "Chain", brokenLoad: true }), photo(3), photo(4));
    return Object.assign(p, { viewport: "", lang: "", canonical: "", description: "", descriptionOutsideHead: true, og: { ...p.og, image: "" } });
  })() : q.has("a11y") ? a11yPage() : starters ? (() => {
    const p = clone(FX.onpage);
    const own = Array.isArray(p.breadcrumbTrail) && p.breadcrumbTrail.length > 0;
    return Object.assign(p, {
      schema: p.schema.filter((s) => !JSON.stringify(s.raw ?? null).includes("BreadcrumbList")),
      schemaSignals: { ...p.schemaSignals, hasArticleTag: true, hasAuthorByline: true },
      breadcrumbTrail: own ? p.breadcrumbTrail : [{ text: "Home", href: `${LIVE.origin}/` }, { text: "Repairs", href: "" }],
      authorByline: own && p.authorByline ? p.authorByline : "By Sam Rivers", bylineHidden: false, visibleDates: own ? p.visibleDates || [] : []
    });
  })() : FX.onpage;

  // a11y=1: Accessibility basics with something in every row (step 20). The demo page has no form, and every
  // link and button on it has a name (C14), so this state's page adds content.js's a11y reply: 24 form
  // fields without a label (a list long enough for its skip button and "…and 4 more."), an icon link and a link around the
  // photo without alt text (counted once, under images without an alt attribute), an icon button and an image
  // button, a positive tabindex and a missing aria-describedby id; and photos whose alt texts are a file
  // name, a placeholder word, one shared by three files and one that starts with "Photo of". Every kind of
  // note shows. The elements aren't on the demo page: the crosshairs answer as if they were.
  function a11yPage() {
    const p = clone(FX.onpage);
    const hero = p.images.find((i) => i.context === "main" && !i.altMissing);
    const noAlt = p.images.find((i) => i.altMissing);
    const photo = (n, alt) => ({ ...hero, domIndex: 20 + n, src: `${hero.src}?photo=${n}`, alt, altMissing: false });
    p.images.push(photo(1, "IMG_5120.jpg"), photo(2, "Photo"), photo(3, "Bike on the stand"), photo(4, "Bike on the stand"), photo(5, "Bike on the stand"), photo(6, "Photo of the workshop door"));
    const el = (i, desc, more = {}) => ({ i, tag: desc.match(/^[a-z]+/)[0], desc, context: "main", ...more });
    const FIELDS = ["email", "phone", "postcode", "street", "city", "bike-brand", "bike-model", "frame-size", "repair-date", "repair-time", "notes", "voucher"];
    // 24 fields: the list draws 20 and says how many more.
    const fields = [...FIELDS, ...FIELDS.map((f) => `second-${f}`)].map((name, i) => el(i, `input[type=text][name=${name}]`));
    const links = [el(24, "a.social-icon", { href: `${new URL(FX.url).origin}/instagram/`, context: "footer" }), el(25, "a.photo-link", { href: FX.url, imgs: [noAlt.domIndex] })];
    p.a11y = {
      v: 1,
      checked: { fields: 26, links: 5000, buttons: 4, tabindex: 2, aria: 3 },
      counts: { fieldsNoLabel: fields.length, linksNoName: links.length, buttonsNoName: 2, positiveTabindex: 1, ariaMissingRefs: 1, notChecked: 1 },
      items: {
        fieldsNoLabel: fields,
        linksNoName: links,
        buttonsNoName: [el(26, "button.menu-toggle", { context: "header" }), el(27, "input[type=image][name=search]", { context: "header", image: true })],
        positiveTabindex: [el(28, "a.book-now", { value: "1" })],
        ariaMissingRefs: [el(29, "input#email", { attr: "aria-describedby", ids: ["email-hint"] })]
      },
      imageLinks: [[noAlt.domIndex]],
      capped: { fields: false, links: true, buttons: false, tabindex: false, aria: false }
    };
    return p;
  }

  // The demo site's home page and favicon, for "Check the home page" (step 11): one site name in WebSite
  // data and og:site_name, and a 32×32 PNG favicon. The favicon is asked for its headers only, so it has
  // no bytes; the popup can't draw it here (the demo host doesn't exist), so it isn't measured.
  const SITE = new URL(FX.url).origin;
  const HOME_PAGES = {
    [`${SITE}/`]: { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, text: `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Riverside Bikes</title>
<meta property="og:site_name" content="Riverside Bikes">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Riverside Bikes","url":"${SITE}/"}</script>
<link rel="icon" href="/favicon.png" type="image/png" sizes="32x32"></head><body><h1>Riverside Bikes</h1></body></html>` },
    [`${SITE}/favicon.png`]: { status: 200, headers: { "content-type": "image/png" }, text: "" }
  };

  // GET_VITALS (step 19): what content.js would answer on the demo page. The plain demo: a good reading,
  // the heading painted first and then the hero image as the largest element, nothing moved. vitals=1: the
  // lazy, heavy hero (as the demo page has it) needs work and gets all three hints, and the paragraph,
  // heading and list under it moved, in the 150 shifts Chrome keeps. A fixture with its own reading
  // (`vitals`, dev/check/fixtures/worst.json's worst case) gets that one.
  // The hero is the page's largest image file, by the fixture's own sizes, not by its address: the full
  // check points every image at one local icon. A page without images gets its heading only.
  const HERO = FX.onpage.images.reduce((a, i) => ((i.bytes || 0) > (a ? a.bytes || 0 : -1) ? i : a), null);
  function vitalsReading(slow) {
    const el = (tag, more = {}) => ({ tag, desc: tag, text: "", imgDomIndex: -1, lazy: false, fetchpriority: "", ...more });
    const moved = [[2, 0.08], [3, 0.05], [4, 0.03]];
    const heading = el("h1", { text: FX.onpage.headings.find((h) => h.level === 1)?.text || "" });
    const lcps = [{ t: slow ? 640 : 420, size: 13400, url: "", bytes: 0, el: 1 }];
    if (HERO) lcps.push({ t: slow ? 3120 : 1840, size: 79125, url: HERO.src, bytes: HERO.bytes || 0, el: 0 });
    return {
      v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
      navPath: LIVE.pathname, path: LIVE.pathname, vis: [{ name: "visible", t: 0 }],
      lcps: HERO ? lcps : lcps.map((c) => ({ ...c, t: slow ? 3120 : 1840 })),
      shifts: slow ? Array.from({ length: 150 }, (_, i) => ({ t: 2900 + i * 4, value: moved[i]?.[1] ?? 0.0001, recent: false, src: [moved[i]?.[0] ?? 4] })) : [],
      shiftCount: slow ? 150 : 0,
      els: [HERO ? el("img", { imgDomIndex: HERO.domIndex, lazy: !!HERO.lazy }) : el("img"), heading, ...(slow ? [el("p"), el("h2"), el("ul")] : [])]
    };
  }

  // missing=1: a made-up address (/needle-404-check-…) ends on the home page with 200, a soft 404.
  const MADE_UP = new RegExp(`^${LIVE.origin.replace(/[.]/g, "\\.")}/needle-404-check-[0-9a-z]+$`);
  const HOME_PAGE = "<!doctype html><html lang=\"en\"><head><title>Riverside Bikes Workshop</title></head><body><h1>Riverside Bikes Workshop</h1><p>Repairs, servicing and parts for every kind of bike.</p></body></html>";

  function pageFetchAll(requests) {
    return (requests || []).map((r) => {
      if (q.has("missing") && MADE_UP.test(r.url)) return { ok: true, status: 200, url: `${LIVE.origin}/`, redirected: true, headers: { "content-type": "text/html; charset=utf-8" }, text: HOME_PAGE, truncated: false, ms: 30 };
      const p = PAGES[r.url] || HOME_PAGES[r.url];
      if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "<!doctype html><title>Not found</title>", truncated: false, ms: 20 };
      const max = r.maxBytes || 3 * 1024 * 1024;
      return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: (p.text || "").slice(0, max), truncated: (p.text || "").length > max, ms: 40 };
    });
  }

  const tabHandlers = {
    ANALYZE_ONPAGE: () => ONPAGE,
    GET_RENDERED: () => FX.rendered,
    GET_MAIN_TEXT: () => FX.main,
    HIGHLIGHT: () => ({ ok: true }),
    HIGHLIGHT_LINKS: () => ({ ok: true, matched: FX.onpage.links.total }),
    UNHIGHLIGHT_LINKS: () => ({ ok: true }),
    HIGHLIGHT_HEADINGS: () => ({ ok: true, count: FX.onpage.headings.length }),
    UNHIGHLIGHT_HEADINGS: () => ({ ok: true }),
    HIGHLIGHT_ISSUES: (m) => ({ ok: true, shown: (m?.items || []).length, hidden: 0, missing: 0 }),
    UNHIGHLIGHT_ISSUES: () => ({ ok: true }),
    GET_VITALS: () => FX.vitals || vitalsReading(q.has("vitals"))
  };

  // serp=1: Google's top results for the demo keyword, made up on .example hosts, with the demo page at #2.
  // The shape is lib/serp.js fetchSerp's answer; the search's own country, language and device come back.
  const serpResult = (params) => {
    const result = (position, url, title, snippet) => ({ position, url, domain: new URL(url).hostname, title, snippet, breadcrumb: "", isFeaturedSnippet: false, rating: null, isAmp: false, hasSitelinks: false });
    return { ...params, aiOverview: { present: false, references: [] }, features: {}, cost: null, organic: [
      result(1, "https://www.wheelhouse-cycles.example/repairs/", "Bike repairs in Riverside | Wheelhouse Cycles", "Repairs for every kind of bike, most done the same week. Book online or drop in."),
      result(2, FX.url, FX.title, FX.onpage.description),
      result(3, "https://www.wheelhouse-cycles.example/servicing/", "Bike servicing | Wheelhouse Cycles", "Three service levels, from a safety check to a full strip-down."),
      result(4, "https://cycle-doctor.example/riverside/", "Mobile bike repair in Riverside | Cycle Doctor", "We come to your home or work and fix your bike on the spot."),
      result(5, "https://www.riverside-guide.example/shops/bike-repair/", "The best bike repair shops in Riverside", "Six local workshops compared: prices, waiting times and what people say."),
      result(6, "https://www.spokes-and-chains.example/", "Spokes & Chains: bike shop and workshop", "New and used bikes, parts and a repair workshop by the river."),
      result(7, "https://forum.cyclists.example/t/riverside-repairs/", "Where do you get your bike fixed in Riverside?", "Local riders share the workshops they trust.")
    ] };
  };

  const runtimeHandlers = {
    RUN_PSI: () => ({ error: "PageSpeed Insights needs a free API key. Add one in Settings." }),
    RUN_DFS: () => ({ error: "Add your DataForSEO login in Settings first." }),
    FETCH_SERP: (msg) => (serp ? { data: serpResult(msg?.params || {}) } : { error: "Add your DataForSEO login in Settings first." }),
    CHECK_LINKS: () => (access ? { data: FX.onpage.links.details.filter((l) => /^https?:/.test(l.href)).map((l) => ({ url: l.href, status: 200, kind: "ok", finalUrl: l.href, ms: 80 })) } : { error: "needs-permission" }),
    FETCH_IMAGE_SIZES: () => (access ? { data: {} } : { error: "needs-permission" }),
    POPUP_CLOSING: () => ({ ok: true })
  };

  window.chrome = {
    runtime: {
      id: "needle-preview",
      lastError: undefined,
      getURL: (p) => `${location.origin}/${String(p).replace(/^\//, "")}`,
      getManifest: () => clone(MANIFEST),
      openOptionsPage: () => window.open("/options.html", "_blank"),
      sendMessage: (msg) => later(() => (runtimeHandlers[msg?.type] || (() => ({ error: "Unknown message type" })))(msg)),
      onMessage: listeners(),
      onInstalled: listeners(),
      onStartup: listeners()
    },
    tabs: {
      query: async () => [clone(TAB)],
      sendMessage: (_id, msg) => later(() => (tabHandlers[msg?.type] || (() => undefined))(msg)),
      create: async (o) => { window.open(o.url, "_blank"); return { id: 2 }; },
      update: async () => clone(TAB),
      get: async () => clone(TAB),
      // "I've fixed it, check again" (step 17): the demo page loads again, as a reload past the cache would.
      reload: async () => {
        setTimeout(() => {
          TAB.status = "loading";
          window.chrome.tabs.onUpdated._all.forEach((f) => f(TAB.id, { status: "loading" }, clone(TAB)));
          setTimeout(() => {
            TAB.status = "complete";
            window.chrome.tabs.onUpdated._all.forEach((f) => f(TAB.id, { status: "complete" }, clone(TAB)));
          }, DELAY);
        }, DELAY);
      },
      onActivated: listeners(),
      onUpdated: listeners()
    },
    scripting: {
      executeScript: ({ func, args, files }) => later(() => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }])
    },
    storage: { local, sync, onChanged: globalOnChanged },
    permissions: {
      contains: async () => access,
      request: async () => { access = true; return true; },
      remove: async () => { access = false; return true; },
      onAdded: listeners(),
      onRemoved: listeners()
    },
    extension: { getViews: ({ type } = {}) => (type === "popup" && q.get("panel") !== "1" ? [window] : []) },
    commands: { getAll: async () => [{ name: "_execute_action", shortcut: "⌥⇧N" }] },
    i18n: { getMessage: (k) => MESSAGES[k]?.message || "", getUILanguage: () => "en" },
    action: { setPopup: async () => {}, openPopup: async () => {} },
    sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
    contextMenus: { create: () => {}, removeAll: (cb) => cb && cb(), onClicked: listeners() }
  };

  // filter=<value>: press Fix this first's filter button (#filter-findings-<value>) once, when the popup
  // first draws it, the way a reader would. A redraw keeps the filter, so it is never pressed again.
  // Then "Show all" (when the filtered list has more than the top 8) and every "Why and how", so the full
  // check reads the whole filtered list and each finding's owner and size line (step 18). The popup keeps
  // open folds through its redraws. The Links card opens too (below), as PLAN step 18 asks.
  if (q.has("filter")) {
    const id = `filter-findings-${q.get("filter")}`;
    const watch = new MutationObserver(() => {
      const btn = document.getElementById(id);
      if (!btn) return;
      watch.disconnect();
      btn.click();
      const more = document.getElementById("findings-more");
      if (more && /^Show all/.test(more.textContent)) more.click();
      document.querySelectorAll("#finding-items details.sub").forEach((d) => { d.open = true; });
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // release=1: the staging host answers the extension's own fetch() (the release check's other side) with
  // the demo page on its own addresses, noindex and another H1, and robots.txt with Disallow: /. Other
  // addresses go to the real fetch(). Once the audit has drawn the page, the check's button is pressed
  // once, the way a reader would.
  if (release) {
    const realFetch = window.fetch?.bind(window);
    const STAGING_PAGE = FX.pages[FX.url].text.replaceAll(LIVE.origin, STAGING)
      .replace("<head>", '<head>\n  <meta name="robots" content="noindex">')
      .replace(/<h1>([^<]*) and servicing in /, "<h1>$1 in ");
    const STAGING_ANSWERS = { [`${STAGING}${LIVE.pathname}`]: [STAGING_PAGE, "text/html; charset=utf-8"], [`${STAGING}/robots.txt`]: ["User-agent: *\nDisallow: /\n", "text/plain"] };
    window.fetch = (input, init) => {
      const url = String(input?.url ?? input);
      if (!url.startsWith(`${STAGING}/`)) return realFetch ? realFetch(input, init) : Promise.reject(new TypeError("Failed to fetch"));
      const [text, type] = STAGING_ANSWERS[url] || ["<!doctype html><title>Not found</title>", "text/html; charset=utf-8"];
      return new Promise((resolve) => setTimeout(() => resolve(new Response(text, { status: STAGING_ANSWERS[url] ? 200 : 404, headers: { "content-type": type } })), DELAY));
    };
    const watch = new MutationObserver(() => {
      const btn = document.getElementById("run-release");
      if (!btn || !document.getElementById("verdict-slot")) return;
      watch.disconnect();
      btn.click();
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // list=1: the demo site answers the popup's own fetch() for the 50 pages of the list and its robots.txt:
  // ordinary pages with the worst cases among them (right-to-left titles, a 170-character title, text that
  // looks like markup, a 404, a redirect, a noindex page, two H1s, a missing description and a shared
  // title). Two more redirects end on long right-to-left paths, one with text that looks like markup in its
  // query: the matrix shows where a redirect ends, so the drawn view holds them. Other addresses go to the
  // real fetch(). Once the audit has drawn the page, "Check pages" is pressed once, the way a reader would.
  if (list) {
    const realFetch = window.fetch?.bind(window);
    const ORIGIN = LIVE.origin;
    const words = (n, from = 0) => Array.from({ length: n }, (_, i) => ["bike", "repair", "service", "riverside", "workshop", "wheel", "brake", "chain", "ride", "shop"][(i + from) % 10]).join(" ");
    const name = (p) => p.split("/").filter(Boolean).pop()?.replace(/-/g, " ") || "home";
    const pageHtml = (p) => {
      const cap = name(p).replace(/^./, (c) => c.toUpperCase());
      const special = {
        "/he/": { lang: "he", dir: "rtl", title: "תיקון אופניים בריברסייד | Riverside Bikes", h1: "תיקון אופניים", desc: "תיקון ושירות אופניים באותו יום, במחירים קבועים, עם בדיקת בטיחות חינם בכל ביקור." },
        "/ar/": { lang: "ar", dir: "rtl", title: "إصلاح الدراجات في ريفرسايد | Riverside Bikes", h1: "إصلاح الدراجات", desc: "إصلاح وصيانة الدراجات في نفس اليوم بأسعار ثابتة وفحص أمان مجاني مع كل زيارة." },
        "/shop/": { title: "Riverside Bikes shop: helmets, locks, lights, tyres, saddles, pumps, bags and everything else you need to keep riding through every season of the year in Riverside" },
        "/blog/tyre-pressure/": { title: "Tyre pressure: why &lt;img src=x&gt; isn't a tyre size | Riverside Bikes" },
        "/staff-only/": { robots: '<meta name="robots" content="noindex">' },
        "/events/": { h1: "Events</h1><h1>Group rides" },
        "/careers/": { desc: "" },
        "/privacy/": { title: "Riverside Bikes" },
        "/terms/": { title: "Riverside Bikes" }
      }[p] || {};
      const title = special.title ?? `${cap} in Riverside | Riverside Bikes`;
      const desc = special.desc ?? `${cap} at Riverside Bikes: same-day service, fixed prices and a free safety check.`;
      return `<!doctype html><html lang="${special.lang || "en"}"${special.dir ? ` dir="${special.dir}"` : ""}><head><meta charset="utf-8"><title>${title}</title>
  ${desc ? `<meta name="description" content="${desc}">` : ""}${special.robots || ""}<meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="${ORIGIN}${p}"><meta property="og:image" content="${ORIGIN}/img/workshop.jpg"></head>
<body><main><h1>${special.h1 || cap}</h1><h2>What we do</h2><p>${words(120, p.length)}</p></main></body></html>`;
    };
    const answer = (p) => {
      if (p === "/robots.txt") return [200, FX.pages[`${ORIGIN}/robots.txt`].text, "text/plain"];
      if (p === "/discontinued/") return [404, "<!doctype html><title>Not found</title><h1>Not found</h1>", "text/html; charset=utf-8"];
      if (`${ORIGIN}${p}` === FX.url) return [200, FX.pages[FX.url].text, "text/html; charset=utf-8"];
      if (LIST_PATHS.includes(p)) return [200, pageHtml(p === "/old-prices/" ? "/prices/" : p), "text/html; charset=utf-8"];
      return [404, "<!doctype html><title>Not found</title>", "text/html; charset=utf-8"];
    };
    // Where each redirect ends, as fetch() follows it (encoded, as response.url gives it).
    const REDIRECTS = {
      "/old-prices/": "/prices/",
      "/trade-in/": `/he/${encodeURIComponent("תיקון-אופניים-ושירות-באותו-יום-במחירים-קבועים-עם-בדיקת-בטיחות-חינם")}/?ref=${encodeURIComponent("<img src=x>")}`,
      "/corporate/": `/ar/${encodeURIComponent("إصلاح-وصيانة-الدراجات-في-نفس-اليوم-بأسعار-ثابتة")}/`
    };
    window.fetch = (input, init) => {
      const url = String(input?.url ?? input);
      if (!url.startsWith(`${ORIGIN}/`)) return realFetch ? realFetch(input, init) : Promise.reject(new TypeError("Failed to fetch"));
      const path = new URL(url).pathname;
      const [status, text, type] = answer(path);
      return new Promise((resolve) => setTimeout(() => {
        const r = new Response(text, { status, headers: { "content-type": type } });
        if (REDIRECTS[path]) {
          Object.defineProperty(r, "url", { value: `${ORIGIN}${REDIRECTS[path]}` });
          Object.defineProperty(r, "redirected", { value: true });
        }
        resolve(r);
      }, DELAY));
    };
    const watch = new MutationObserver(() => {
      const btn = document.getElementById("run-list");
      if (!btn || !document.getElementById("verdict-slot")) return;
      watch.disconnect();
      btn.click();
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // missing=1: press "Check how a missing page answers" once, when the Technical tab first draws it, the way
  // a reader would. The tab is drawn again by Refresh only, which the full check doesn't press.
  if (q.has("missing")) {
    const watch = new MutationObserver(() => {
      const btn = document.getElementById("missing-page-check");
      if (!btn) return;
      watch.disconnect();
      btn.click();
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // serp=1: once the audit has drawn the page, press Search Google once, then "Pick the top 3 other sites"
  // once, the way a reader would: the results show their Compare boxes, three ticked and the rest off.
  if (serp) {
    let searched = false;
    const watch = new MutationObserver(() => {
      if (!searched) {
        const run = document.getElementById("run-serp");
        if (!run || !document.getElementById("verdict-slot")) return;
        searched = true;
        run.click();
        return;
      }
      const top3 = document.getElementById("serp-top3");
      if (!top3) return;
      watch.disconnect();
      top3.click();
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // a11y=1: open every list in the Accessibility basics card once, when the popup first draws it, the way a
  // reader would, so the full check reads each crosshair and the skip button. The card opens itself.
  if (q.has("a11y")) {
    const watch = new MutationObserver(() => {
      const card = document.getElementById("a11y-card");
      if (!card) return;
      watch.disconnect();
      card.querySelectorAll("details.sub").forEach((d) => { d.open = true; });
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // robots=1: open robots.txt's "Try a change" once the Technical tab draws it, then as a reader would: allow GPTBot
  // in the edit (the demo file blocks it), add /checkout/ to the paths and press "Test the change". The tab is
  // drawn again by Refresh only, which the full check doesn't press. robots=worst (the full check's worst case)
  // also gives Googlebot a rule of 300 right-to-left letters with no place to break, and tests a path it blocks,
  // a path past the 2,048 characters the tester reads and a long line that is no web address.
  if (q.has("robots")) {
    const worst = q.get("robots") === "worst";
    const RTL = "\u0627\u0644\u0628\u062d\u062b".repeat(60);
    const watch = new MutationObserver(() => {
      const btn = document.getElementById("robots-try");
      const text = document.getElementById("robots-try-text");
      const paths = document.getElementById("robots-try-paths");
      if (!btn || !text || !paths) return;
      watch.disconnect();
      btn.click();
      const type = (field, value) => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); };
      type(text, text.value.replace("User-agent: GPTBot\nDisallow: /", "User-agent: GPTBot\nAllow: /")
        + (worst ? `\nUser-agent: Googlebot\nDisallow: /${RTL}\n` : ""));
      type(paths, `${paths.value}\n/checkout/${worst ? `\n/${RTL}\n/${"x".repeat(2100)}\nftp://files.example/${"a".repeat(120)}` : ""}`);
      document.getElementById("robots-try-run")?.click();
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // fx=1: open the tracker's fold once, when the popup first draws it, the way a reader would: the full check
  // reads its lists and notes. A redraw keeps what the reader left open or closed.
  if (fx) {
    const watch = new MutationObserver(() => {
      const fold = document.getElementById("fix-tracker");
      if (!fold) return;
      watch.disconnect();
      fold.open = true;
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // starters=1: open the Structured data card and each starter once the popup has drawn them, the way a reader
  // would, so the full check reaches the status tags, the blocks, the lists and Copy.
  if (starters) {
    const watch = new MutationObserver(() => {
      const card = document.getElementById("schema-card");
      const shown = card ? [...card.querySelectorAll("details.starter")] : [];
      if (!shown.length) return;
      watch.disconnect();
      card.open = true;
      shown.forEach((d) => { d.open = true; });
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }

  // skip=1 and filter=<value>: open the Links card once, when the popup first draws it, the way a reader
  // would. The full check's Tab walk then reaches "Skip past the 13 links" and sees it show when it has focus.
  if (q.has("skip") || q.has("filter")) {
    const watch = new MutationObserver(() => {
      const card = document.getElementById("links-card");
      if (!card) return;
      watch.disconnect();
      card.open = true;
    });
    watch.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
