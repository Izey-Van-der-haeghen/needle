# No valid sitemap found

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `sitemap` · **Area** Technical · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*No sitemap found*

> **No valid sitemap found**
>
> A sitemap helps search engines find every page.
>
> **Fix:** Publish /sitemap.xml and list it in robots.txt.

*The sitemap address serves a web page*

> **No valid sitemap found**
>
> A sitemap helps search engines find every page.
>
> **Fix:** Make the sitemap address serve the sitemap itself (XML, RSS, Atom or a text list of URLs), not a web page.

<!-- /generated -->

## When Needle shows it

Needle looks for the site's sitemap: first the `Sitemap:` lines in robots.txt, otherwise `/sitemap.xml`. It accepts an XML sitemap or sitemap index, RSS, Atom or a text list of URLs. It shows this finding when none works: the sitemap answers with an HTTP error or isn't found, the address serves a web page or nothing, the request fails on the site's own domain, or the sitemap is on a local network address that search engines can't reach.

When Needle can't check a sitemap from the browser, it shows nothing rather than guess: for example a sitemap on another site it has no access to, or one listed in robots.txt that refuses the check (401, 403 or 429).

## How to fix it

- Publish a sitemap at `/sitemap.xml` (most CMSs and SEO plugins make one) and add it to robots.txt:

```text
Sitemap: https://www.example.com/sitemap.xml
```

- If the sitemap address shows a web page, make it serve the sitemap itself, not an HTML page or a redirect to the home page.
- Submit it in Google Search Console and Bing Webmaster Tools too.

## Sources

- Google Search Central, [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): “Google supports the sitemap formats defined by the sitemaps protocol.” Checked 11 December 2026.
- Google Search Central, [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): “Insert the following line anywhere in your robots.txt file, specifying the path to your sitemap.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec): “Google, Bing, and other major search engines support the sitemap field in robots.txt, as defined by sitemaps.org.” Checked 11 December 2026.
