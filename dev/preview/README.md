# Preview harness

Opens Needle's real popup and settings page in a normal browser tab, without installing the extension. A stub of the `chrome.*` APIs (`chrome-stub.js`) answers with data from a fictional demo page, so nothing is fetched from real sites.

```
node dev/preview/serve.js
```

Then open http://localhost:5178/popup.html (add `?theme=dark`, `?access=1` for granted site access, `?panel=1` for side-panel mode, `?welcome=1` for the first-run note, `?whatsnew=1` for the note after an update, `?tab=ai` to open a tab). Open it at 560 px wide to match the popup.

The 1.1.0 views have a state each: `?fx=1`, `?filter=quick`, `?vitals=1`, `?a11y=1`, `?release=1`, `?starters=1`, `?list=1`, `?skip=1`, `?serp=1`, `?missing=1` and `?robots=1` (`STATES` in `chrome-stub.js`, which says the step that fills each; until then a state draws the plain demo). `?robots=worst` is `?robots=1` with worst-case lines added; the full check draws it on its worst-case fixture. `?release=1` and `?list=1` show their results only with `&access=1`, because the real checks ask for access to websites first; without it, they show that question. `?list=1` checks 50 made-up pages of the demo site, with the worst cases among them (right-to-left titles, a long title, text that looks like markup, a 404, redirects that end on long right-to-left paths and a noindex page). `?serp=1` is the only state with DataForSEO data: it stands for the reader's own login, answers Search Google with made-up results on `.example` hosts, and picks the top 3 other sites for Compare. The full check draws every state in light and dark. A parameter the stub doesn't know stops the page with an error that names it.

## Demo data

`demo-site/` holds a fictional page (Riverside Bikes does not exist), its robots.txt and sitemap. `fixtures/riverside.json` is built from it by running the real `content.js` in jsdom:

```
npx vite-node dev/preview/build-fixture.mjs
```

PageSpeed and DataForSEO are never faked: in the preview they answer as the real extension does without an API key or login.

## Store images

With the server running:

```
node dev/preview/shots.mjs
```

writes five 1280 × 800 screenshots to `store/screenshots/` and the 440 × 280 promo tile to `store/promo-440x280.png`, using headless Chrome (`CHROME_PATH` to override). `node dev/preview/shots.mjs --promo` renders only the promo tile.
