# Many pages of one site

"Many pages of one site" is Compare's third mode. Paste up to 50 addresses on one host, with or without www: full addresses, or paths like /contact, read on the host of the first full address or, without one, of the page in your tab. Addresses that differ only in tracking parameters (utm_ and click parameters such as gclid or fbclid) are one page: the address without them is checked when you typed it, otherwise the first one typed, and the others are skipped as duplicates. Needle checks each page's HTML as the server sends it, a few pages at a time. It stops when the site answers HTTP 429 (too many requests) or 503, after repeated refusals, or when you press Stop. Nothing is requested before you press the button. The first time, Needle asks for access to websites to read them.

The list doesn't open the pages in a tab. So it runs only the rules that need nothing more than the server's answer, its HTML and the site's robots.txt, and it can't see what JavaScript adds. Google renders pages later, so the server HTML isn't all Google sees: check a page in On-page for the full audit. On a page set to noindex, the list leaves out the findings that only matter in search results, as On-page does.

Redirects are followed, so Needle sees the answer of the page a redirect ends on, but not the redirect's own code (301, 302 and so on). A page that redirects says where it ends and what that page answers, such as "Redirects to /new/, which answers 200". In the CSV, its Status code is 3xx and its Final status code is the answer of the page it ends on. A redirect into your local network keeps only where it went, not what the device there answered.

## What the list checks

<!-- generated:list-rules (node tools/docs.mjs) -->

Needle checks up to 50 pages of one site. It reads each page as the server sends it, before JavaScript, with the site's robots.txt, and runs these 46 of Needle's rules on it:

### Indexing

- [Canonical link outside `<head>`](findings/canonical-body.md)
- [The canonical points to another URL](findings/canonical-elsewhere.md)
- [No canonical URL](findings/canonical-missing.md): not on a page with little server text
- [Several different canonical URLs](findings/canonical-multiple.md)
- [The page answers with an HTTP error](findings/http-error.md): also on a redirect or an error page
- [The page points at a local address](findings/local-refs.md): also on a page that moves on at once
- [The page redirects with a meta refresh or Refresh header](findings/meta-refresh.md): also on a page that moves on at once
- [The page tells Bing not to index it](findings/noindex-bing.md): also on a page that moves on at once
- [The X-Robots-Tag header keeps the page out of search](findings/noindex-header.md): also on a page that moves on at once
- [The robots meta tag keeps the page out of search](findings/noindex-meta.md)
- [This URL redirects](findings/redirect.md): also on a redirect or an error page
- [robots.txt blocks Google from this page](findings/robots-blocked.md): also on a redirect or an error page
- [robots.txt blocks Bing from this page](findings/robots-blocked-bing.md): also on a redirect or an error page
- [robots.txt is too complex to check fully](findings/robots-too-complex.md): once per site, under Site
- [Needle couldn't read robots.txt](findings/robots-unchecked.md): once per site, under Site
- [robots.txt answers with an error](findings/robots-unreachable.md): once per site, under Site

### Content

- [Meta description outside `<head>`](findings/desc-body.md)
- [Meta description may be cut off](findings/desc-long.md): not on a page with little server text
- [No meta description](findings/desc-missing.md): not on a page with little server text
- [Meta description is short](findings/desc-short.md): not on a page with little server text
- [No H1 heading](findings/h1-missing.md): not on a page with little server text
- [Several H1 headings](findings/h1-multiple.md): not on a page with little server text
- [Headings that skip a level](findings/heading-skips.md): not on a page with little server text
- [No language on `<html>`](findings/lang.md)
- [Title may be cut off in results](findings/title-long.md): not on a page with little server text
- [No title](findings/title-missing.md): not on a page with little server text
- [Title is short in results](findings/title-short.md): not on a page with little server text

### Structured data

- [Repeated FAQ questions](findings/schema-faq-dupes.md)
- [Structured data that can't be read](findings/schema-invalid.md)
- [Placeholders left in structured data](findings/schema-placeholder.md)
- [Required properties missing in structured data](findings/schema-required.md)

### International

- [Hreflang problems](findings/hreflang.md)
- [Hreflang links outside `<head>`](findings/hreflang-body.md)

### Technical

- [The page reloads itself with a meta refresh or Refresh header](findings/meta-refresh-reload.md): also on a page that moves on at once
- [Files loaded over http](findings/mixed-content.md)
- [The page isn't served over HTTPS](findings/no-https.md): also on a redirect or an error page
- [No viewport meta tag](findings/viewport.md)

### AI search

- [robots.txt blocks AI answer bots](findings/ai-blocked.md): also on a page that moves on at once
- [Cloudflare may also block AI bots](findings/ai-cloudflare.md): once per site, under Site
- [Google-Extended is blocked](findings/ai-google-extended.md): also on a page that moves on at once
- [Kept out of Microsoft Copilot answers (ai-grounding)](findings/copilot-grounding.md): also on a page that moves on at once
- [Bing no longer reads noarchive or nocache for Copilot](findings/copilot-legacy.md): also on a page that moves on at once
- [Kept out of Microsoft Copilot answers (noarchive)](findings/copilot-noarchive.md): also on a page that moves on at once
- [Copilot shows only the link (nocache)](findings/copilot-nocache.md): also on a page that moves on at once
- [Snippets are limited](findings/nosnippet.md): also on a page that moves on at once

### Social

- [No og:image](findings/og-image.md): not on a page with little server text

A page with fewer than 50 words in its server HTML is probably built with JavaScript, so the rules marked "not on a page with little server text" don't judge it. On a page that redirects or answers with an error, only the rules marked "also on a redirect or an error page" run: they are about the server's answer, not the page.

A page that moves on at once, with a meta refresh or Refresh header at 0 seconds (also one that reloads itself), sent a stub, not the page: its row says where it goes, only the server's answer, the refresh and local addresses are checked (the rules marked "also on a redirect or an error page" or "also on a page that moves on at once"), and it never counts among duplicate titles or descriptions. A refresh after a delay leaves the page to judge.

<!-- /generated -->

## What it leaves out

<!-- generated:list-excluded (node tools/docs.mjs) -->

| Finding | Why the list leaves it out |
|---|---|
| [ARIA references to a missing ID](findings/a11y-aria-ref.md) | Scripts often add the elements ARIA references name, so a missing ID needs the page drawn in a tab. |
| [Buttons without a name](findings/a11y-button-name.md) | A button's name can come from text that CSS adds (::before or ::after) or from a script, so it needs the page drawn in a tab. |
| [Form fields without a label](findings/a11y-field-label.md) | Whether a field has a label or is hidden needs the page drawn in a tab, with its styles and the elements scripts add. |
| [Links without text](findings/a11y-link-name.md) | A link's name can come from text that CSS adds (::before or ::after) or from a script, so it needs the page drawn in a tab. |
| [Elements with a positive tabindex](findings/a11y-tabindex.md) | Only elements the keyboard can reach count, and whether one is hidden needs the page drawn in a tab with its styles. |
| [JavaScript changes the canonical](findings/canonical-js.md) | It compares the server HTML with the page after JavaScript, which the list doesn't run. |
| [Dates that disagree or lie in the future](findings/dates-conflict.md) | The dates a page shows are read from the page drawn in a tab, where hidden ones are left out. |
| [Trust signals missing or weak](findings/eeat.md) | Trust signals are read from the page drawn in a tab and the pages it links to. |
| [Home page: the favicon doesn't follow Google's guidelines](findings/favicon.md) | It reads the site's home page and its favicon, which Check the home page under the Google preview does. |
| [An H1 is hidden on the page](findings/h1-hidden.md) | Whether an H1 is hidden needs the page's stylesheets, which the server HTML check doesn't apply. |
| [Hreflang alternates with problems](findings/hreflang-alternates.md) | It requests every alternate of the page, which the hreflang check in On-page does. |
| [Images without an alt attribute](findings/img-alt.md) | Images are read from the page drawn in a tab, where lazy and script-added images are present. |
| [Alt texts that don't describe the image](findings/img-alt-quality.md) | Like img-alt, it judges content images by their size on screen, which needs the page drawn in a tab. |
| [Images shown larger than the file](findings/img-blurry.md) | The size an image is shown at needs the page drawn. |
| [Images that don't load](findings/img-broken.md) | Whether an image loads needs the page drawn in a tab. |
| [Images without width and height](findings/img-dims.md) | Whether CSS reserves an image's space needs the page drawn. |
| [Images over your file-size limit](findings/img-heavy.md) | File sizes need each image requested, which the list doesn't do. |
| [Images lazy-loaded above the fold](findings/img-lazy-top.md) | Which images are above the fold needs the page drawn at a screen size. |
| [Main image for large Discover previews](findings/img-lead.md) | The main image and its width need the page drawn. |
| [Images that don't match your size rule](findings/img-rule.md) | Image sizes need the page drawn and each image loaded. |
| [Much of the text needs JavaScript](findings/js-content.md) | It compares the server HTML with the page after JavaScript, which the list doesn't run. |
| [Broken links](findings/link-broken.md) | It requests the links on the page; the link check in On-page does that for one page, up to 2,000 links. |
| [Links with an empty href](findings/link-empty.md) | Links are read from the page drawn in a tab, where script-added links are present. |
| [Links that redirect](findings/link-redirect.md) | It requests the links on the page; the link check in On-page does that for one page, up to 2,000 links. |
| [Missing pages answer with a server error](findings/missing-page-error.md) | It asks the site for a made-up address, which Check how a missing page answers in Technical does once for the whole site. |
| [Server HTML says noindex; JavaScript removes it](findings/noindex-js.md) | It compares the server HTML with the page after JavaScript, which the list doesn't run. |
| [The server check failed](findings/not-verified.md) | A page that didn't answer says so in its status; it isn't a finding. |
| [Structured data worth adding](findings/schema-suggest.md) | Suggestions read what the drawn page shows. |
| [Home page: the site name differs between WebSite data and og:site\_name](findings/site-name.md) | It reads the site's home page, which Check the home page under the Google preview does. |
| [No valid sitemap found](findings/sitemap.md) | The sitemap is the site's, not a page's, and the list doesn't read it. |
| [Missing pages answer as if they exist](findings/soft-404.md) | It asks the site for a made-up address, which Check how a missing page answers in Technical does once for the whole site. |
| [Missing pages redirect to another page](findings/soft-404-redirect.md) | It asks the site for a made-up address, which Check how a missing page answers in Technical does once for the whole site. |
| [The live page points at the staging site](findings/staging-refs.md) | It needs a staging host next to a live one, which the release check in Compare does. |
| [Little main content](findings/thin.md) | The main content needs the page drawn, and the server HTML of a JavaScript page has little text. |
| [Google may show a different title](findings/title-rewrite.md) | It comes from the Title in Google block, which also reads the earlier audits saved in this browser; the list shows Same title on several pages instead. |

<!-- /generated -->

## Across pages

Two results compare the pages with each other. A title or description is shared when two or more pages have the same text, ignoring case and spacing. Only pages that answer 200 with HTML, have enough server text, aren't kept out of search and are their own canonical (or name none; tracking parameters such as utm_source don't count) are compared: a page whose canonical points elsewhere leaves the choice of address to Google.

<!-- generated:list-across (node tools/docs.mjs) -->

| Result | Severity |
|---|---|
| Same title on several pages | Medium |
| Same description on several pages | Low |

<!-- /generated -->

## Sources

- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link): "Avoid repeated or boilerplate text in `<title>` elements." Checked 12 December 2026.
- Google Search Central, [Control your snippets in search results](https://developers.google.com/search/docs/appearance/snippet): "Identical or similar descriptions on every page of a site aren't helpful when individual pages appear in search results." Checked 12 December 2026.
- Google Search Central, [Understand the JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): "Googlebot queues all pages with a 200 HTTP status code for rendering, unless a robots meta tag or header tells Google not to index the page." Checked 12 December 2026.
- Google Crawling Infrastructure, [Reduce the Google crawl rate](https://developers.google.com/crawling/docs/crawlers-fetchers/reduce-crawl-rate): "return a 500, 503, or 429 HTTP response status code instead of 200 to the crawl requests." Checked 12 December 2026.
- Needle's own rule: the size of the list, the line of words below which a page counts as built with JavaScript, and the severities of the two results across pages.
