# The live page points at the staging site

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `staging-refs` · **Area** Indexing · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **The live page points at staging (staging.example.com)**
>
> It names staging in: canonical, links. Staging isn't the page you want found, and search engines may follow these.
>
> **Fix:** Replace staging addresses with live ones in the template or CMS settings.

<!-- /generated -->

## When Needle shows it

Needle shows this finding after you run the release check in Compare ("This page on another host") with "This tab shows: the live site". The check loads this page's path and robots.txt on live and on the staging host you typed, as each server sends them: without cookies and before JavaScript. The finding names each place where live's HTML still names the staging host, with its first address: the canonical, the refresh, hreflang links, a `Sitemap:` line in live's robots.txt, `og:url`, links, images, scripts or styles, and web addresses in the structured data. The refresh is read as [The page redirects with a meta refresh or Refresh header](meta-refresh.md) reads it: of live's `Refresh` header and its valid `<meta http-equiv="refresh">` tags outside `<noscript>`, the one Chrome follows (the soonest); one to a `javascript:` address doesn't count. The same host name on another port counts as another host; http or https doesn't matter. When live's own answer redirects to staging, the release check lists that redirect and this finding isn't added: the page Needle read there is staging's own.

The finding stays until the next audit of this page (Refresh, or another tab) or until you press Clear in the release check. When the tab shows staging, the release check lists what it finds on live in Compare, but adds nothing to the tab's own list. When the canonical points at staging, this finding takes the place of "The canonical points to another URL": one cause, one finding. A refresh to staging is also a redirect, so [The page redirects with a meta refresh or Refresh header](meta-refresh.md) is shown next to this one.

What JavaScript changes after the page loads isn't seen here. On-page shows the page as the browser has it.

## How to fix it

- Find where live takes the staging address from: usually the site address in the CMS, a setting in the build or the server's configuration, or an address written into a template or the content.
- Replace it with the live address, rebuild the site or clear its cache, and run the release check again.
- Keep noindex and robots.txt blocks on staging only. The release check lists them as problems when live has them.

## Sources

- Google Search Central, [Site moves with URL changes](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes): “Once the redirects are active, ensure that the rel="canonical" link annotations on the new site are using the new URLs.” Checked 11 December 2026.
- Google Search Central, [Site moves with URL changes](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes), on hreflang: “be sure to update the annotations to use the new URLs” Checked 11 December 2026.
- Google Search Central, [Site moves with URL changes](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes): “Be sure that your sitemaps are all updated with the new URLs.” Checked 11 December 2026.
- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), on `rel="canonical"`: “A strong signal that the specified URL should become canonical.” Checked 11 December 2026.
- The Open Graph protocol, [The Open Graph protocol](https://ogp.me/), on `og:url`: “The canonical URL of your object that will be used as its permanent ID in the graph” Checked 11 December 2026.
- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “Place the meta refresh redirect either in the `<head>` element in the HTML or in the HTTP header with server-side code.” Checked 12 December 2026.
- Needle's own rule: staging is the host you type, the finding gives one address per place, and the severity High is Needle's own choice. Links, files, structured data and the refresh count because a search engine or a visitor can follow them to staging.
