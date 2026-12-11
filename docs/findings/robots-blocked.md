# robots.txt blocks Google from this page

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `robots-blocked` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it, case by case:

*Googlebot is blocked*

> **robots.txt blocks Google from this page**
>
> The rule Disallow: /guide/ stops Googlebot from reading it; Google can still list the bare URL.
>
> **Fix:** Allow the path in /robots.txt if the page should be found.

*Googlebot and Bingbot are blocked*

> **robots.txt blocks Google from this page**
>
> The rule Disallow: /guide/ stops Googlebot from reading it; Google can still list the bare URL. Bingbot is blocked too (Disallow: /guide/), so Bing and Copilot can't read it either.
>
> **Fix:** Allow the path in /robots.txt if the page should be found.

<!-- /generated -->

## When Needle shows it

Needle reads `/robots.txt` and matches its rules to this page's path the way Google's own parser does: the group for Googlebot if there is one, otherwise the group for `*`; the longest matching rule wins, and `Allow` wins a tie. It shows this finding when the result is that Googlebot may not read the page. The explanation quotes the rule that blocks it.

A blocked page can still be listed by Google with its bare address and no description, when other pages link to it. If Bingbot is blocked too, the explanation says so; if only Bingbot is blocked, Needle shows [robots.txt blocks Bing from this page](robots-blocked-bing.md) instead. Blocking also hides a noindex on the page from Google.

## How to fix it

1. Open `/robots.txt` and find the rule the finding quotes, for example `Disallow: /guide/`.
2. If the page should be found, remove or narrow the rule, or add a more specific `Allow:` rule for the path.
3. To keep a page out of search results, don't block it in robots.txt: let Google crawl it and use a noindex instead.
4. Check the result with the robots.txt report and URL Inspection in Google Search Console.

## Sources

- Google Search Central, [Introduction to robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/intro): “If your web page is blocked with a robots.txt file, its URL can still appear in search results, but the search result won't have a description.” Checked 11 December 2026.
- Google Search Central, [Block Search indexing with noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing): “If the page is blocked by a robots.txt file or the crawler can't access the page, the crawler will never see the noindex rule, and the page can still appear in search results, for example if other pages link to it.” Checked 11 December 2026.
