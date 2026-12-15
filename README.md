<p align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="">
</p>

<h1 align="center">Needle</h1>

<p align="center">
  <strong>All-in-one SEO and GEO tool for Chrome.</strong><br>
  See what search engines and AI assistants see on any page, and what to fix first.
</p>

<p align="center">
  <a href="#get-it">Get it</a> ·
  <a href="#what-it-checks">What it checks</a> ·
  <a href="docs/README.md">How Needle decides</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/needle-all-in-one-seo-geo/khjcjeainolgjipkcjnfaoepnjomnfjc"><img src="https://img.shields.io/badge/Chrome%20Web%20Store-install-141312.svg" alt="Install from the Chrome Web Store"></a>
  <a href="https://github.com/Izey-Van-der-haeghen/needle/actions/workflows/test.yml"><img src="https://github.com/Izey-Van-der-haeghen/needle/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-1E6B43.svg" alt="Licence: MIT"></a>
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-141312.svg" alt="Chrome Manifest V3">
</p>

![Needle's popup on a demo page: an indexability verdict, a score and a "Fix this first" list](store/screenshots/1-onpage-1280x800.png)

- **One list of what to fix first.** Every check, from robots.txt to alt text, ends in one list, most important first, each with why it matters and how to fix it. Show them all on the page in one click.
- **Built for AI search too.** It covers classic SEO and optimising for AI search, whatever you call it: GEO, AEO, LLMO or AI SEO. See which AI bots may read the page and how easy it is to quote.
- **Private by default.** No server, no analytics, no account for the on-page, technical and AI checks. Needle installs with no access to websites. It reads the page you open it on and, in the side panel, the next pages you open on the same website in that tab. With access to websites, the side panel also reads each tab you switch to and each page you open in it.

## What it checks

**Fix this first.** The list on top of the On-page tab: mark every problem on the page in one click, see who usually fixes each one and how big the fix is, or copy the list for a developer, a writer or as a ready-made prompt for your AI assistant. It shows what you fixed since your last audit of the page, and "I've fixed it, check again" reloads the page and checks it again.

**On-page**
- Indexability verdict: HTTP status, redirects (also meta refresh), robots meta and googlebot tags, X-Robots-Tag, robots.txt and canonical, each with a plain-language fix
- Title and meta description with character count, pixel width and a Google result preview with favicon and site name, plus whether Google may rewrite the title, for the reasons Google names
- Headings outline with skipped levels, shown on the page if you want
- Links by page region (header, menu, breadcrumb, main content, sidebar, footer), nofollow, sponsored and ugc, and an optional check of whether the links work, up to 2,000 different links
- Content images: missing alt text, large files, lazy loading above the fold, missing width and height, unclear file names
- Structured data: JSON-LD checked against Google's required and recommended properties, microdata and RDFa types listed, with suggestions and starters to paste, filled from what the page shows
- Hreflang validation, Open Graph and X card previews, word counts, readability and keyword placement
- Accessibility basics: form fields without a label, links and buttons without a name, a positive tabindex, ARIA references to missing IDs and alt text that is a file name or a placeholder, with links to full accessibility tools

**Technical**
- Server answer, response headers, HTTPS, HSTS and mixed content
- robots.txt matched as Google's open-source parser does, for Google, Bing and AI crawlers, with a tester for changes before you publish them, and the XML sitemap, also compressed or on another website
- What crawlers without JavaScript get: the server's HTML compared with the page after JavaScript, by words, headings, links and JSON-LD types
- How the site answers an address that doesn't exist, such as a soft 404 or a redirect to the home page
- Snippet controls (nosnippet, max-snippet, data-nosnippet) that limit quotes in search and AI Overviews
- http, https, www and non-www versions: do they all end on one URL?

**AI search** (its own tab)
- One verdict per AI product (Google AI Overviews, ChatGPT search, Microsoft Copilot, Perplexity and more), with the rule behind it and what Needle can't see
- Which AI search bots, training bots and user-fetch bots robots.txt allows for this page, what each bot does, and the rule that blocks it; Content-Signal and AI training rules explained, for information
- Microsoft Copilot controls with their dates: noarchive and nocache until 1 March 2027, and Bing's new ai-grounding rule from 1 February 2027
- Trust signals (author and author details, dates and whether they agree, sources, About and contact pages, privacy policy, organisation) and how easy the page is to quote
- llms.txt, for information

![The AI tab: one verdict per AI product, such as Google AI Overviews, Gemini apps, ChatGPT search and Claude, with the rule behind it](store/screenshots/4-ai-1280x800.png)

**Speed**
- Core Web Vitals from this visit (largest paint and layout shifts), measured by Chrome on your device, without a key

**With your own keys** (optional)
- Google PageSpeed Insights for mobile and desktop, and the 25-week Core Web Vitals trend from the Chrome UX Report (free Google API key)
- Clicks, impressions, queries and last crawl from Bing Webmaster Tools (free Bing API key)
- Keywords a page ranks for, a site's organic traffic and Google's top 20 for a keyword with AI Overview sources, through your own [DataForSEO](https://dataforseo.com) account (pay per use; the cost is shown before every lookup). Tick up to 3 of those results to compare with your page. Side-by-side comparison with competitor pages works without it; DataForSEO only adds their Google positions.

Settings shows where to find each key.

**Compare** also checks a release (this page on a staging host against live) and up to 50 pages of one site at once.

**Work the way you like.** Popup or side panel (it follows your tabs once you allow access to websites), a right-click menu, keyboard shortcuts, light and dark theme, an HTML audit report, CSV and Markdown exports, and "what changed since your last audit".

**How Needle decides.** Every problem links to its page in [How Needle decides](docs/README.md): when Needle shows it and how to fix it. Where a rule rests on official documentation, its page quotes it with the date it was checked; where it is Needle's own rule or limit, the page says so.

## Get it

- **Chrome Web Store:** [install Needle](https://chromewebstore.google.com/detail/needle-all-in-one-seo-geo/khjcjeainolgjipkcjnfaoepnjomnfjc), free.
- **Load it from source:** see [Install from source](#install-from-source).
- **What's new:** every version's changes are in the [changelog](CHANGELOG.md).
- **Questions and bugs:** [GitHub issues](https://github.com/Izey-Van-der-haeghen/needle/issues) or hello@izey.dev.

## Privacy

- Needle reads the page in the tab you open it on, when you open it. In the side panel, it also audits the next pages you open on the same website in that tab. With access to websites allowed, the side panel also audits each tab you switch to and each page you open in it. It never reads tabs in the background, what is typed in form fields, or passwords.
- It loads other pages only when you start a check that says so, such as Compare or the link check, and without your cookies.
- Results, history and your API keys are stored in Chrome on your device. Keys are never synced. They leave your device only to go to the service they belong to, when you use it, or in a settings file you download yourself.
- A page address leaves your browser only when you start a check that sends it: to Google (PageSpeed, Chrome UX Report), Microsoft (Bing Webmaster Tools) or DataForSEO, each with your own key or login. Links to other tools open them with the page address, only when you click.
- The full policy: [izey.dev/needle/privacy](https://izey.dev/needle/privacy/).

## Permissions

| Permission | Why |
|---|---|
| `activeTab`, `scripting` | Read the tab you open Needle on and, in the side panel, the next pages you open on the same website in that tab, and mark headings, links or problems on that page when you ask. |
| `storage` | Keep results, history, change snapshots (what changed and what you fixed), settings and your API keys on this device. |
| `sidePanel`, `contextMenus` | Optional side panel mode, and "Audit this page" / "Compare this link's page" in the right-click menu. |
| Access to websites (optional) | Off until a feature asks for it: link checks, competitor pages, the release check, a list of pages of one site, sitemaps on another website, where a missing page's redirect to another website leads, hreflang alternates, image file sizes, the http/https/www check, and a side panel that follows each tab you switch to and each page you open in it. The DataForSEO and Bing checks ask only for their own API address. |

None of these shows a warning at install. There is no content script on every page.

## Accessibility

Built to WCAG 2.2 AA in light and dark: contrast, focus and keyboard use have been measured. Every status uses a word and a symbol, not colour alone. Single-key shortcuts can be turned off in Settings. Found a barrier? Please [open an issue](https://github.com/Izey-Van-der-haeghen/needle/issues).

## Install from source

1. `npm install`, then `npm test` to check that everything passes.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose this folder.
3. Pin Needle in the toolbar, open any web page and click the Needle button, or press Alt+Shift+N.

After changing files, click the reload icon on Needle's card in `chrome://extensions`.

## Development

Plain JavaScript ES modules, no build step and no runtime dependencies.

| Command | What it does |
|---|---|
| `npm test` | Runs the test suite ([Vitest](https://vitest.dev)); `content.js` runs in jsdom through `tests/helpers/content-harness.js`. |
| `npm run package` | Builds `dist/needle-<version>.zip` for the Chrome Web Store from an allow-list of files, and refuses to build when a placeholder or a forbidden word is left in them. |
| `npm run lint:extension` | Lints the store package with Mozilla's [addons-linter](https://github.com/mozilla/addons-linter), read for Chrome: Firefox-only notes are dropped, and a new unescaped HTML assignment fails until it is checked. `node tools/lint-extension.mjs --prove` first shows it catches planted problems. |
| `node dev/preview/serve.js` | Serves the real popup and settings page at http://localhost:5178, to open in a normal browser tab, with a stubbed `chrome` API and a fictional demo page. See [dev/preview/README.md](dev/preview/README.md). |
| `npm run icons` | Redraws the icons (needs Python with Pillow). |

```
manifest.json        Manifest V3, minimal permissions
background.js        Service worker: keyed lookups, link checks, image sizes, cache, side panel, right-click menu
content.js           Injected on demand: reads the page, marks headings, links and problems
popup.html/js/css    The popup, also used as the side panel
options.html/js/css  Settings
privacy.html         Privacy policy
base.css             Shared colour tokens and components, light and dark
lib/                 Analysis and helpers: robots, technical, findings, AI search, schema, hreflang, export…
tests/               Vitest suites and fixture pages
dev/preview/         Preview harness, demo site and store image scripts
store/               Chrome Web Store listing text and images
tools/               Packaging, lint and icon scripts
```

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first; security problems go to [SECURITY.md](SECURITY.md).

## Licence

MIT, see [LICENSE](LICENSE). The fonts in `fonts/` keep their own SIL Open Font License 1.1.

## Credits

Made by Izey Van der Haeghen. Typefaces: [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) and [Martian Mono](https://github.com/evilmartians/mono), both under the SIL Open Font License 1.1.
