# Home page: the favicon doesn't follow Google's guidelines

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `favicon` · **Area** Technical · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*The home page declares no favicon*

> **Home page: no favicon**
>
> Google can show a site's favicon next to its results. It reads it from a `<link>` tag on the home page, and the home page's HTML has none before JavaScript runs.
>
> **Fix:** Add `<link rel="icon" href="/favicon.png">` to the home page's `<head>`: a square PNG or ICO, larger than 48×48 px.

*robots.txt blocks Googlebot from the home page (on a deeper page)*

> **Home page: robots.txt blocks Google from the home page**
>
> The rule Disallow: /$ stops Googlebot from crawling the home page, where Google reads the favicon.
>
> **Fix:** Allow the home page (/) in robots.txt, so Google can read its favicon and site name.

*robots.txt blocks Googlebot-Image from the favicon*

> **Home page: robots.txt blocks Google from the favicon**
>
> The rule Disallow: /favicon.png stops Googlebot-Image from crawling the favicon file.
>
> **Fix:** Allow the favicon's path in robots.txt.

*The favicon answers an HTTP error*

> **Home page: the favicon doesn't load (HTTP 404)**
>
> Google can't show a favicon it can't fetch.
>
> **Fix:** Fix the link's address on the home page, or upload the file there.

*The favicon's address answers with a web page*

> **Home page: the favicon's address serves a web page**
>
> Its address answers with an HTML page instead of an image, often one that says the file wasn't found.
>
> **Fix:** Fix the link's address on the home page, or upload the file there.

*Its Content-Type is a format Google doesn't list*

> **Home page: the favicon's format isn't one Google lists (SVG)**
>
> Google Search supports favicons in BMP, GIF, ICO, PNG, JPEG, PPM and TIFF.
>
> **Fix:** Add a PNG or ICO favicon with its own `<link rel="icon">`.

*Not square, as measured*

> **Home page: the favicon isn't square (64×32 px)**
>
> Google requires a square favicon.
>
> **Fix:** Use an image as wide as it is high.

*Not square, as declared in sizes (when it couldn't be measured)*

> **Home page: the favicon isn't square (declared as 64×32 px)**
>
> Google requires a square favicon.
>
> **Fix:** Use an image as wide as it is high.

*Smaller than 8×8 px*

> **Home page: the favicon is smaller than 8×8 px (4×4 px)**
>
> Google requires a favicon of at least 8×8 px, and recommends one larger than 48×48 px.
>
> **Fix:** Use a larger square image, larger than 48×48 px.

<!-- /generated -->

## When Needle shows it

Google reads a site's favicon from its home page. Under the Google preview in the On-page tab, the "Site name and favicon" fold shows what this page declares; on a page that isn't the home page, Needle reads the home page only when you press "Check the home page". That is one request from the tab, without cookies, for the first 1 MB of the home page (`/` on the same host) as the server sends it, before JavaScript runs; then one request for the favicon file's headers (its status and Content-Type) when the file is on the same host. Then the popup draws the favicon once, without a referrer, to measure it; like the page's other images in the popup, that image may carry your cookies. On the home page itself Needle uses the page it already read, after JavaScript, and "Check the favicon" requests only the favicon file. The button waits until the server check has answered, because its robots.txt and X-Robots-Tag decide the result.

The favicon Needle checks is a `<link>` in the home page's `<head>` with `rel="icon"` (also `shortcut icon`), `apple-touch-icon` or `apple-touch-icon-precomposed`; a link elsewhere in the page is used only when `<head>` has none, and the fold says it is outside `<head>`. When there are several, it prefers one not declared as SVG, WebP, AVIF, JPEG XL, HEIC or HEIF, then a square size of 48 px or more in `sizes`, then the first `rel="icon"`.

Google follows redirects from the home page to the page where the favicon is. Needle follows the server's redirects on the same host, but not a meta refresh or a Refresh header: when the home page it read redirects that way and links no favicon, the fold says where it leads and that Needle didn't follow it, and there is no finding. Needle reads that refresh as the Server answer card in the Technical tab does: of a valid `Refresh` header and the valid `<meta http-equiv="refresh">` tags, the one Chrome follows (the soonest, and at the same delay the later one), except that a `<base href>` after the tag doesn't count for its address: the browser resolves the address when it reaches the tag. A refresh that only reloads the home page (also with a tracking parameter such as `?utm_source=`, or a `#fragment`), an invalid one and one to a `javascript:` address are no redirect, so the finding is shown as on a home page without a refresh. A redirect or a favicon link made with JavaScript isn't seen in the HTML Needle reads; audit the home page itself to see what JavaScript adds.

The finding's title gives the first of these causes, and its examples list every cause when there are more:

- robots.txt blocks Googlebot from the home page (`/`, or the address it redirects to on the same host). Only on another page: on the home page itself, the finding [robots.txt blocks Google from this page](robots-blocked.md) says it.
- The home page links no favicon (in its HTML before JavaScript runs, when Needle read it with the button). When Needle read only the first 1 MB of a longer home page and found no favicon link in it, the fold says so and there is no finding.
- robots.txt blocks the favicon file for Google's image crawler. Needle uses the robots.txt group for Googlebot-Image, else the one for Googlebot, else the one for all crawlers (`*`), because Google lists both tokens for that crawler. For a favicon on another host, such as a CDN, Needle doesn't read that host's robots.txt, and the fold says so.
- The favicon file answers an HTTP error (400 or higher), or answers with a web page (`text/html`) instead of an image.
- Its Content-Type is SVG, WebP, AVIF, JPEG XL, HEIC or HEIF, formats Google doesn't list, and the home page links no other favicon in a format Google lists. A type Needle doesn't recognise is never a cause.
- The favicon isn't square, or is smaller than 8×8 px, as the popup measured it. When it couldn't be measured, a single size in the link's `sizes` attribute counts, and the title says it was declared.

The fold also shows, without a finding: a favicon of 48×48 px or smaller (Google recommends a larger one), that an ICO file's size is the one Chrome draws, a favicon outside `<head>` or in a `data:` address, the robots.txt rule that blocks it, and a favicon request that got no answer in the tab. When Needle could neither request the favicon nor draw it, such as a file on another host that the popup couldn't load, the fold says so, and "no problems found" is information, not a green check. When robots.txt answered a server error, a 429 or nothing at all, or had too many rules to check in time, Needle doesn't know whether the favicon is blocked: the fold says robots.txt wasn't checked, and there is no finding for it. An image that doesn't show in the popup is never a finding: the popup isn't Googlebot-Image.

The finding is low, and it never changes a score. It is about the whole site, so it stays when this page is noindex; it is left out when the home page is noindex, in its robots meta tag or its X-Robots-Tag header. On the home page itself, a header that came with a bot check, a 429 or a 503 on Needle's check isn't the home page's, so it doesn't count. Needle can't see which favicon Google shows for the site now, and Google may show none even when all its guidelines are met.

## How to fix it

- No favicon: add a link to the home page's `<head>`, such as `<link rel="icon" href="/favicon.png">`. Use a square image larger than 48×48 px, in a format Google lists (PNG and ICO are the usual ones), at an address that doesn't change.
- Blocked: change the robots.txt rule that matches the home page or the favicon's path, in the group that applies (Googlebot-Image, Googlebot or `*`). For example, add `Allow: /favicon.png` to that group.
- Doesn't load: fix the link's address, or upload the file to it. Opened in a tab, the address should show the image.
- Format: keep an SVG favicon for browsers if you like, and add a PNG or ICO favicon with its own `<link rel="icon">`.
- Not square or too small: export the image square, larger than 48×48 px.
- Then press "Check the home page" again: the fold shows what remains.

## Sources

- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search): “Add a `<link>` tag to the header of your home page” Checked 12 December 2026.
- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search), on `shortcut icon`: “For historical reasons, we also support shortcut icon, which is an earlier, alternative version of icon.” Checked 12 December 2026.
- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search), on crawling: “Googlebot must be able to crawl the home page, follow any redirects from there to the page where the favicon is specified, and Googlebot-Image must be able to crawl the favicon file.” Checked 12 December 2026.
- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search), on the size: “Your favicon must be a square (1:1 aspect ratio) that's at least 8x8px.” Checked 12 December 2026.
- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search), on a larger favicon: “we recommend using a favicon that's larger than 48x48px so that it looks good on various surfaces” Checked 12 December 2026.
- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search), on formats: “Google Search supports the following favicon file formats: BMP, GIF, ICO, PNG, JPEG, PPM, and TIFF.” Checked 12 December 2026.
- Google Search Central, [Define a favicon to show in search results](https://developers.google.com/search/docs/appearance/favicon-in-search), on what Google shows: “A favicon isn't guaranteed to appear in Google Search results, even if all guidelines are met.” Checked 12 December 2026.
- Google Crawling Infrastructure, [List of Google's common crawlers and user agents](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), which gives Googlebot-Image and Googlebot as Googlebot Image's tokens: “Some crawlers have more than one user agent token; you need to match only one crawler token for a rule to apply.” Checked 12 December 2026.
- Google Crawling Infrastructure, [List of Google's common crawlers and user agents](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), on Googlebot Image: “Crawling preferences addressed to the Googlebot-Image user agent affect Google Images, Discover, Video mode, and all features in Google Search where images, logos, and favicons are presented.” Checked 12 December 2026.
- Needle's own rule: SVG, WebP, AVIF, JPEG XL, HEIC and HEIF count as formats Google doesn't list. An image type Needle doesn't recognise never counts, and no format counts when the home page also links a favicon in a listed format.
- Needle's own rule: when a page links several favicons, Needle checks one in `<head>`, preferring one not declared as SVG, WebP, AVIF, JPEG XL, HEIC or HEIF and a square declared size of 48 px or more. Google doesn't say which it uses.
- Needle's own rule: a single size in the `sizes` attribute stands in for the measured size only when the popup couldn't draw the favicon.
