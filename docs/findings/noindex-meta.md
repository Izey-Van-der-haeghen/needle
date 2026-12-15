# The robots meta tag keeps the page out of search

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `noindex-meta` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it, case by case:

*noindex in the robots meta tag*

> **The page tells search engines not to index it (meta robots)**
>
> "noindex" keeps this page out of Google. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits, trust signals, the title in Google, dates and starter placeholders.
>
> **Fix:** If the page should be found, remove noindex and none from the robots and googlebot meta tags.

*An unavailable\_after date that has passed*

> **The page's unavailable\_after date has passed (meta robots)**
>
> Google stopped showing this page after 2001-01-01. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits, trust signals, the title in Google, dates and starter placeholders.
>
> **Fix:** If the page should be found, remove unavailable\_after from the robots meta tag, or set a later date.

<!-- /generated -->

## When Needle shows it

Needle reads the robots meta tags in the page: `<meta name="robots">` for all crawlers and `<meta name="googlebot">` for Google. It shows this finding when one of them says `noindex` or `none`, or has an `unavailable_after` date that has passed on the day of the audit. The title says which. Needle reads RFC 822 and RFC 850 dates and ISO 8601 calendar dates, the formats Google names, and other widely used ones such as "December 31, 2027". A date without a year, or one Needle can't read, counts as no date, as Google ignores the rule without a valid date.

A noindex only for Bing (`<meta name="bingbot">` or `msnbot`) gives [The page tells Bing not to index it](noindex-bing.md) instead. The same rule in an HTTP header gives [noindex in the X-Robots-Tag header](noindex-header.md).

While the page says noindex, Needle leaves out the findings that only matter in search results, and says so; the explanation above lists them.

## How to fix it

- If the page should be found in search, remove `noindex` and `none` from the robots and googlebot meta tags. In a CMS this is often a "hide from search engines" or "discourage search engines" setting, for the page or for the whole site.
- If an `unavailable_after` date has passed and the page should stay, remove the rule or set a later date.
- If the page should stay out of search, leave it: the finding confirms the rule is there. Make sure robots.txt doesn't block the page, or Google can't read the noindex (see [robots.txt blocks Google](robots-blocked.md)).

## Sources

- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), on noindex: “Do not show this page, media, or resource in search results.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), on unavailable_after: “Do not show this page in search results after the specified date/time.” Checked 11 December 2026.
- Google Search Central, [Block Search indexing with noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing): “Google will drop that page entirely from Google Search results, regardless of whether other sites link to it.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), on unavailable_after: “The date/time must be specified in a widely adopted format including, but not limited to RFC 822, RFC 850, and ISO 8601. The rule is ignored if no valid date/time is specified.” Checked 15 December 2026.
