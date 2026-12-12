# content.js test harness

`content-harness.js` runs the real `content.js` in jsdom, the way Chrome injects it into a tab. A test then talks to it with the same messages the popup sends.

## Writing a test

```js
import { analyze, html, loadContentScript } from "./helpers/content-harness.js";

// One analysis: analyze() loads the page, sends ANALYZE_ONPAGE and closes the window again.
const res = await analyze(html("<main><h1>Fietsherstel</h1></main>"), { url: "https://www.example.be/fr-be/" });
expect(res.headings).toEqual([{ level: 1, text: "Fietsherstel" }]);

// Anything else: keep the page and send messages yourself.
const page = await loadContentScript(html("<h1>Titel</h1>"), { viewport: { width: 375, height: 667 } });
await page.send({ type: "HIGHLIGHT_HEADINGS" });
page.window.close(); // in afterEach, so jsdom timers stop
```

`html(body, head)` wraps a fragment in a standards-mode page. `loadContentScript(html, options)` resolves to `{ window, document, send, reinject }`.

| Option | Default | Use |
| --- | --- | --- |
| `url` | `https://www.example.be/nl-be/page/` | `location.href`; matters for internal links and `isHomepage` |
| `viewport` | `{ width: 1366, height: 768 }` | `window.innerWidth/innerHeight`, so above-the-fold logic |
| `runtimeHandlers` | `{}` | replies to `chrome.runtime.sendMessage`, keyed by `msg.type`; other types get no answer (`undefined`), as in Chrome when nobody responds |
| `resourceEntries` | `[]` | what `performance.getEntriesByType("resource")` returns (image bytes) |
| `media` | `{}` | media queries that match, e.g. `{ "(prefers-reduced-motion: reduce)": true }` |
| `setup` | `null` | `(window) => …`, runs before the page parses: set what jsdom can't, such as `devicePixelRatio` or a loaded image's `naturalWidth`, `width` and `currentSrc` on `HTMLImageElement.prototype` |
| `perf` | `null` | `{ supported, entries(document), now }`: a `PerformanceObserver` with `supported` as its `supportedEntryTypes`, serving `entries(document)[type]` as the buffered entries, with their nodes taken from the page; `now` (optional) is the page's clock, `performance.now()`, when the window is made, which then runs on. `tests/helpers/vitals-fixtures.js` builds it from a page measured in Chrome (`tests/fixtures/vitals/`), with the time Chrome was read |

`send(msg)` behaves like the popup's `await chrome.tabs.sendMessage(tabId, msg)`:

- The message and the reply both cross as JSON, so `undefined` fields are dropped and an empty reply becomes `null`.
- The first listener to reply or throw decides the result. A thrown error rejects with that error, as Chrome 146+ does.
- If no listener replies synchronously or returns a literal `true`, the channel closes and `send` resolves `undefined`. A returned promise does not keep the channel open, because that only works from Chrome 148, which is still rolling out.
- If a listener returned `true` and never replies, `send` rejects after 2 s with a clear error.

`reinject()` runs `content.js` again in the same window, the way `chrome.scripting.executeScript` would.

Fixtures live in `tests/fixtures/`:

- `pages/landing-nl-be.html` is a well-formed page.
- `pages/edge-cases-fr-be.html` must be loaded at `https://www.example.be/fr-be/atelier/velo/`.
- `pages/nearly-empty.html` is close to empty.
- `chrome-innertext.json` holds the `innerText` Chrome 155 returned for each case; `content-harness.test.js` checks the polyfill against it. Measure a new case in Chrome, never write its expected string by hand.
- `vitals/n1-*.json` hold what Chrome 158 recorded for eight pages (an image, a text and a background as the largest element, shifts with a Text-node source, a shadow root, a prerendered page, a background tab): each page's HTML and its performance entries, read from the isolated world. `tests/helpers/vitals-fixtures.js` loads a page with its entries (`loadMeasured(name)`), with the recording's origin replaced by the test's. Never edit an entry: measure a new case.

All pages are synthetic. Only pin behaviour that is correct. When behaviour looks wrong, add an `it.todo` instead of pinning it, and leave the fix open: don't pin values that only hold until a todo is fixed.

## The environment

- jsdom runs with scripting on (`runScripts: "dangerously"`), so `<noscript>` parses as text, as it does in Chrome. Inline page `<script>` elements in your HTML run too, and share the global with `content.js`; Chrome would isolate them. Nothing external is fetched: scripts, stylesheets, images and iframes stay empty.
- `content.js` runs through `vm.Script` after the load event (`run_at: document_idle`). That gives classic-script semantics: top-level functions become globals on `window`, top-level `const` and `let` do not, and stack traces name `content.js`. Prefer `send()` to calling functions directly, because the overhaul may rename them.
- `vi.useFakeTimers()` also drives the page's `setTimeout`, provided you install it before the code schedules the timer.
- jsdom has no `CSS.escape`, `IntersectionObserver`, `ResizeObserver`, `PerformanceObserver` (unless `perf` is given), `requestIdleCallback`, `structuredClone` or `fetch`, which Chrome has. Code that uses them throws a `ReferenceError` here; stub what you need in the test.

## Polyfills and their limits

Each polyfill fills a gap jsdom has that `content.js` needs. They are approximations, not layout.

| API | Needed for | Approximation |
| --- | --- | --- |
| `HTMLElement.innerText` | word counts, main-content choice, schema signals | Follows Chrome's line structure, using jsdom's computed style: block-level boxes (floats, absolute and fixed boxes, flex and grid items included) start a new line, `<p>` adds a blank line, `<br>` is `"\n"`, table cells are separated by `"\t"` and rows by `"\n"`. It skips `display: none` (stylesheet rules included), `visibility: hidden` text, `<textarea>`, media fallback content, SVG `<title>`, `<desc>` and `<metadata>`, and a closed `<details>` apart from its first `<summary>`. An element that is not rendered, or not in the document, returns its `textContent`. Not modelled: `text-transform`, `white-space: pre`, and some spaces Chrome keeps, such as those around an image or a form field. |
| `Element.getBoundingClientRect` | above the fold, background-image size, position fallback | `data-test-rect="x,y,width,height"` (viewport coordinates) on the element itself, otherwise 0×0 at 0,0. Ancestors and scrolling have no effect. A malformed value throws. |
| `Element.scrollHeight` | page height for the position fallback | the element's own `data-test-rect` height, otherwise 0 (put it on `<body>`) |
| `HTMLImageElement.width/height` | displayed size, `downscaled` | `data-test-rect` width and height when present (Chrome gives the content box), otherwise jsdom's value: the attribute, or 0 |
| `window.innerWidth/innerHeight` | above the fold | `options.viewport` |
| `window.matchMedia` | reduced motion and other media checks | matches only the queries `options.media` sets to `true`, ignoring case and spaces; listeners never fire |
| `Element.scrollIntoView` | `HIGHLIGHT` | a no-op; spy on it with `vi.spyOn(page.window.Element.prototype, "scrollIntoView")` |
| `HTMLImageElement.loading` | lazy detection | reflects the attribute: `"lazy"` in any case, any other value `"eager"`; without the attribute `"auto"`, as Chrome 158 said (measured) |
| `performance.getEntriesByType` (with `perf`) | Core Web Vitals from this visit | also serves `navigation` and `visibility-state`, as Chrome does; never `largest-contentful-paint` or `layout-shift`, for which Chrome 158 returned `[]` |
| `PerformanceObserver` (with `perf`) | Core Web Vitals from this visit | as measured in Chrome 158: `observe({ type, buffered: true })` puts every buffered entry of that type in the observer's buffer at once, `takeRecords()` returns and empties it, and the callback gets nothing. Without `buffered: true`, or with `entryTypes`, it sees no past entries. Nothing new is recorded after load, so a reader that waits for its callback gets nothing here; in Chrome it would only get the same entries later |
| `performance.getEntriesByType` | image bytes, `oversized` | `options.resourceEntries` for `"resource"`, `[]` for anything else |
| `getComputedStyle(el, "::before" / "::after")` | generated content in accessible names (icon fonts) | `data-test-before` / `data-test-after` on the element give the computed `content`, quotes included (`'""'`, `'"Menu"'`); without one it is `"none"`. Every other property of a pseudo-element is `""`. Calls without a pseudo-element go to jsdom. |

`data-test-rect` attributes are part of the HTML, so they add a little to `htmlLen` and lower `textRatio` slightly.

## Not emulated: set these up in the test

- **Image loading.** jsdom never decodes images, so any `<img>` with a `src` has `complete === false` and `naturalWidth/Height === 0`, like an image still loading in Chrome. To simulate a loaded or a broken image (or a 2x screen), define those properties with the `setup` option, for example `Object.defineProperty(w.HTMLImageElement.prototype, "naturalWidth", { get() { return 320; } })` and `w.devicePixelRatio = 2`.
- **`img.currentSrc`** is `""` unless `setup` defines it, because jsdom does not pick from `srcset`. `content.js` then uses `img.src`, while Chrome may report the candidate it picked.
- **Scrolled pages.** Set `page.window.scrollY` and give viewport-relative rects: an element above the viewport has a negative y.
- **Position fallback.** It only runs when the page has a height, so put a `data-test-rect` on `<body>`. Without one, links and images outside any landmark come back `"other"`, where Chrome places them by position (the edge page's tracking pixel is `"header"` in Chrome). Never pin `"other"` without setting that rect.
- **CSS.** jsdom ignores `@media` rules, specificity and `!important`: the rule that comes last wins, and content hidden only inside a media query still counts as visible. Chrome resolves all of these.
- **Background images.** jsdom computes `""` for a `background` shorthand with a position and size (`center/cover`), several layers, or a gradient plus `url()`, even in an inline style. Use a plain `background-image: url(/…)` in a rule or an inline style.
- **Computed `url()` values.** `getComputedStyle` keeps `url()` as written, so `content.js` resolves it against `location.href`; Chrome resolves it against the `<base href>`. Under a `<base href>`, use absolute background URLs, or root-relative ones when the base has the page's origin.

## The popup harness

`tests/helpers/popup-harness.js` loads the real `popup.html`, `theme-boot.js` and `popup.js` into a jsdom test file (`// @vitest-environment jsdom`), with a `chrome` stub and the demo fixture. One popup per test file, because `popup.js` is a module and runs once.

| Option | Default | What it sets |
|---|---|---|
| `panel` | `false` | behave as the side panel (`getViews` doesn't list the window) |
| `activeTab` | `null` | a tab saved from an earlier visit (`"technical"`, `"ai"` …) |
| `local` | `{}` | more `chrome.storage.local` data, e.g. `{ whatsNew: { from: "1.0.0" } }` or `{ dfsLogin, dfsPassword }` |
| `sync` | `{}` | more `chrome.storage.sync` data (Settings) |
| `onpage` | `{}` | fields to change in the demo page's `ANALYZE_ONPAGE` answer |
| `unreadable` | `""` | a Chrome error text, to act as a tab Needle can't read |
| `tabHandlers` | `{}` | more answers to `chrome.tabs.sendMessage`, by `msg.type`: `(msg) => answer` or a promise; a throw makes the message fail. The demo page answers `ANALYZE_ONPAGE`, `GET_RENDERED`, `GET_MAIN_TEXT` and `GET_VITALS` (a good reading, its hero image the largest element) already; other types answer `undefined` |
| `runtime` | `{}` | answers from the service worker (`chrome.runtime.sendMessage`), by `msg.type`, e.g. `CHECK_LINKS`, `RUN_DFS`; return a promise the test resolves to keep a run going. Other types answer `{ error }` |
| `scripting` | `null` | replaces `chrome.scripting.executeScript`; the server check reads the page through it, so a promise that waits keeps the check pending |
| `allSites` | `false` | access to websites is granted (`permissions.contains` answers `true`) |
| `deferChanges` | `false` | `chrome.storage.local.onChanged` waits for `deliverChanges()`, the way another view's change can arrive after this view saved |

It resolves once the On-page tab shows something, to:

- `markedBeforePopupJs`: whether `theme-boot.js` marked the side panel;
- `storage`: the stubbed `chrome.storage`, to read what the popup saved, or to write as another view or Settings would (`storage.sync.set(…)` reaches an open popup);
- `chrome`: the whole stub. Fire tab events through its listener sets, e.g. `chrome.tabs.onUpdated._all.forEach((f) => f(tab.id, { url }))`;
- `tab`: the active tab. Change it (`Object.assign(tab, { id: 2, url })`) before an event: `tabs.query` and `tabs.get` answer with it;
- `tabMessages`: every `chrome.tabs.sendMessage`, as `{ tabId, msg }`, in order;
- `deliverChanges()`: delivers the held `onChanged` events (with `deferChanges`).

Wait for later content (the AI tab, a saved state) with `vi.waitFor`, never a fixed wait. For timers that are part of the behaviour (the side panel waits 400 ms after a tab event), install `vi.useFakeTimers()` after `loadPopup` and step with `vi.advanceTimersByTimeAsync`.

## The Settings harness

`tests/helpers/options-harness.js` loads the real `options.html`, `theme-boot.js` and `options.js` the same way. `loadOptions({ local, sync, allowed })` resolves to `{ storage }` once `options.js` has filled the form; `allowed` (default `true`) is Chrome's answer to the host access Settings asks for. Nothing is fetched: stub `fetch` with `vi.stubGlobal`, and honour `signal` in the stub when a deadline matters.

## Announcements

`tests/helpers/announce.js` checks what a screen reader hears against what the screen shows. Result areas are not live regions: each result says one short sentence in `#sr-status`, and it must be the headline on the screen.

- `said()`: what `#sr-status` says now.
- `shown(box)`: the headline in a result box as a screen reader reads it (the first `p .tag` or `.notice strong`, without its `aria-hidden` symbol).
- `wait(expected)`: waits until `#sr-status` says `expected` (a string exactly, or a RegExp), and resolves to it.

`tests/popup-announcements.test.js` is frozen since 1.1.0. A new feature checks its own announcements in `tests/popup-announce-<feature>.test.js` with these helpers.

## Stale answers

An answer that arrives after Refresh, or after the side panel moved to another tab, belongs to an audit that is over. `popup.js` takes a ticket (`auditTicket()`) before a check's first await, and drops the answer when `ticket.stale` is true. `tests/helpers/stale.js` holds the test pattern; its header shows it in full:

- `holdNext(obj, method, value)` holds the next call of `obj[method]` until `release()`, or `fail(error)`. A check has two places to hold: its first await (`chrome.permissions.contains`), and its answer once the request is out (a `runtime` handler given to `loadPopup`, such as `CHECK_LINKS`, or `globalThis.fetch`);
- `startNewAudit()` presses Refresh and waits until the new audit has finished and said its result;
- `settle()` lets released answers arrive.

Prove each guard once by dropping its `ticket.stale` check: the test must fail. `tests/plumbing-stale-1.1.0.test.js` holds both places for every check there is today.

## The audit's hooks

`popup.js` runs `onAuditStart`, `afterOnpage` and `afterTechnical` hooks in every audit, and `findingInputs()` gathers what Fix this first is built from. A feature adds a hook with `.add(fn)` or an input to `findingInputs()`; `tests/popup-hooks-1.1.0.test.js` shows how to test that it runs, in the real popup.

## The hostile page

`tests/helpers/hostile-page.js` gives the popup a page whose every text is an injection attempt; `tests/popup-hostile-page.test.js` is the one test that visits everything and finds no element made from page text. A feature adds a file instead of editing the helper:

- `tests/helpers/boxes/<feature>.js`: `export const boxes = ["<box id>", …]` (they join `RESULT_BOXES`, which the test reads) and `export async function visit(kit)`, which fills them. It runs after every `…-check` button was pressed.
- `tests/helpers/report-parts/<feature>.js`: `export function reportInput(kit)`, which returns the feature's fields of `buildHtmlReport`'s input with hostile values. They merge into the hostile report's input, which already has the hostile page, its server check (`technical`, from `analyzeTechnical`), the AI checks and Fix this first, so every section is drawn. The AI product verdicts (`geo.verdicts`), the usage preferences (`geo.prefs`) and Fix this first are worked out after the merge, from the merged input and for its day (`now`), unless a registration gives its own. A field inside an object adds to it: `{ technical: { raw: { view } } }` keeps the rest of `technical`.
- Either file may also `export function onpage(kit)`: fields the tab's page gains (as `content.js` will read them), for the popup's hostile run and the report alike.

Two files can't set the same field, or a field inside another file's: the harness throws and names both.

Either file may also add to the hostile server. What it adds reaches the popup's run (`hostileOptions`, `hostileFetch`) and the report's server check alike:

- `export function serve(pages, kit)` changes the server's pages in place. `pages` maps an address to `{ status, headers, text }`: the page, robots.txt and sitemap.xml, plus what the files before it added (in file-name order, `boxes/` first). Add a page at a new address, or add to a page: a group to robots.txt, a tag to the page's head, a header. Never take an attempt away: the harness throws when a page holds fewer attempts after a file than before, and when a new page holds none. The tab's `pageFetchAll` reads these pages.
- `export function fetch(url, kit)` returns a new answer for an address it handles (`kit.answer(…)`, or a `Response`), and `undefined` for any other. It must answer at once, not with a promise. `hostileFetch` asks it before its own answers, so it serves the popup's own requests: another host, the release check, an extension fetch. In the tab, an address it answers goes through the real `pageFetchAll` (lib/page-fetch.js, run from its source with that answer as its `fetch`), so the final address, a redirect, the cut at `maxBytes` and decoding are Needle's own. Use it for an address no page has (a made-up address, a file sent as bytes). Two files answering the same address throw.

`kit` holds `PAYLOAD`, `PAYLOAD_NO_SPACE`, `hostile(value)` (the payload in every string), the demo fixture `FX`, `SITE`, `COMPETITOR`, `drawn(id, selector)`, which waits until a box shows its result, and for the server `answer(url, text, { status, headers, redirected })`, `escapeXml(text)` and `escapeAttr(text)`. Both folders are knip entries in `dev/check/knip.json`. `tests/hostile-registrations-1.1.0.test.js` checks that every file is loaded.

`hostileReport(regs)` is async, because it runs the server check on the same server the popup gets: `const doc = await hostileReport()`.
