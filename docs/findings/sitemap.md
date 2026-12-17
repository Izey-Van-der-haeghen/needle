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

*The sitemap robots.txt lists is on a local network, and no other finding names that line*

> **No valid sitemap found**
>
> A sitemap helps search engines find every page.
>
> **Fix:** Replace the local Sitemap address in robots.txt with the live sitemap's address.

*The sitemap address redirects to a local network*

> **No valid sitemap found**
>
> A sitemap helps search engines find every page.
>
> **Fix:** Make the sitemap address serve the sitemap on the live site, not redirect to a local address.

*The robots.txt Sitemap line isn't a full address*

> **No valid sitemap found**
>
> A sitemap helps search engines find every page.
>
> **Fix:** Write the sitemap's full address on the Sitemap line in robots.txt, with https:// and the domain, for example Sitemap: https://www.example.com/sitemap.xml. Google reads only full addresses there.

<!-- /generated -->

## When Needle shows it

Needle looks for the site's sitemap: first the `Sitemap:` lines in robots.txt, otherwise `/sitemap.xml`. It accepts an XML sitemap or sitemap index, RSS, Atom or a text list of URLs. It shows this finding when none works: the sitemap answers with an HTTP error or isn't found, the address serves a web page or nothing, the request fails on the site's own domain, or the sitemap is on a local network address that search engines can't reach, or redirects to one. A sitemap on the web that fails is named before one on a local network address.

A `Sitemap:` line must hold the sitemap's full address, with `https://` and the domain. Needle shows a line that is only a path, such as `Sitemap: /sitemap.xml` or `Sitemap: sitemap_index.xml`, as written, with "not a full address in robots.txt", and a line that is no address at all with "not a valid address in robots.txt". A character in the line that can't be seen or that changes the reading direction, such as a direction mark, is shown escaped, as in an address (`%E2%80%AE`). Needle doesn't request such a line's file, and it shows this finding only when no other `Sitemap:` line works; a line that fails with an HTTP error is named first. "Is this page in the sitemap?" still reads a path line from the site's root, as robots.txt names it. The Sitemap card names the sitemap by its path, and this finding by its line or address; past 200 characters either is cut with "…". "Sitemaps listed" shows each line whole up to 2,048 characters.

When the only problem is a `Sitemap:` line in robots.txt with a local address, such as `localhost` or `192.168.1.20`, the finding [The page points at a local address](local-refs.md) names that line instead: one cause, one finding. When robots.txt also lists a sitemap on the web that fails, Needle shows both findings, each with its own address.

When Needle can't check a sitemap from the browser, it shows nothing rather than guess: for example a sitemap on another site it has no access to, or one listed in robots.txt that refuses the check (401, 403 or 429).

## How to fix it

- Publish a sitemap at `/sitemap.xml` (most CMSs and SEO plugins make one) and add it to robots.txt:

```text
Sitemap: https://www.example.com/sitemap.xml
```

- If the sitemap address shows a web page, make it serve the sitemap itself, not an HTML page or a redirect to the home page.
- If the `Sitemap:` line is only a path, such as `/sitemap.xml`, write the full address instead: `Sitemap: https://www.example.com/sitemap.xml`.
- If the `Sitemap:` line names a local address, list the live sitemap's address instead.
- If the sitemap's address redirects to a local address, remove that redirect, so the address serves the sitemap on the live site.
- Submit it in Google Search Console and Bing Webmaster Tools too.

## Sources

- Google Search Central, [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): “Google supports the sitemap formats defined by the sitemaps protocol.” Checked 11 December 2026.
- Google Search Central, [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap): “Insert the following line anywhere in your robots.txt file, specifying the path to your sitemap.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec): “Google, Bing, and other major search engines support the sitemap field in robots.txt, as defined by sitemaps.org.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec), on the sitemap line: “It must be a fully qualified URL, including the protocol and host, and doesn't have to be URL-encoded.” Checked 15 December 2026.
