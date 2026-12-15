# The X-Robots-Tag header keeps the page out of search

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `noindex-header` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it, case by case:

*noindex in the X-Robots-Tag header*

> **The server tells search engines not to index this page (X-Robots-Tag)**
>
> The HTTP header says "noindex". While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits, trust signals, the title in Google, dates and starter placeholders.
>
> **Fix:** Remove noindex from the X-Robots-Tag header at the server or CDN.

*An unavailable\_after date that has passed*

> **The page's unavailable\_after date has passed (X-Robots-Tag)**
>
> The HTTP header says "unavailable\_after: 2001-01-01": Google stopped showing this page after 2001-01-01. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits, trust signals, the title in Google, dates and starter placeholders.
>
> **Fix:** Remove unavailable\_after from the X-Robots-Tag header, or set a later date.

<!-- /generated -->

## When Needle shows it

Needle requests the page again and reads its `X-Robots-Tag` HTTP header. It shows this finding when the header says `noindex` or `none` for all crawlers or for googlebot, or has an `unavailable_after` date that has passed on the day of the audit. The title says which. Needle reads RFC 822 and RFC 850 dates and ISO 8601 calendar dates, the formats Google names, and other widely used ones such as "December 31, 2027". A date without a year, or one Needle can't read, counts as no date, as Google ignores the rule without a valid date.

When the server sent Needle's check a bot check, a 429 or a 503 instead of the page, the header is that answer's, not the page's, so Needle doesn't read it ([The page answers HTTP …](http-error.md)).

The header doesn't show in the page source, so it is easy to miss: a server, CDN or security plugin can add it to every page. A noindex in the header for bingbot only gives [The page tells Bing not to index it](noindex-bing.md) instead; the same rule in a meta tag gives [noindex in the robots meta tag](noindex-meta.md).

While the header says noindex, Needle leaves out the findings that only matter in search results and says so.

## How to fix it

1. Check the header yourself: `curl -I https://www.example.com/guide/` lists it, as does the Network tab of your browser's developer tools.
2. Find where it is set: the server configuration (for example `Header set X-Robots-Tag` in Apache or `add_header` in nginx), the CDN's rules, or a plugin.
3. If the page should be found, remove `noindex` there. If an `unavailable_after` date has passed and the page should stay, remove the rule or set a later date.

## Sources

- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag): “The X-Robots-Tag can be used as an element of the HTTP header response for a given URL.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag): “Rules specified without a user agent are valid for all crawlers.” Checked 11 December 2026.
- Google Search Central, [Block Search indexing with noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing): “Google will drop that page entirely from Google Search results, regardless of whether other sites link to it.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), on unavailable_after: “The date/time must be specified in a widely adopted format including, but not limited to RFC 822, RFC 850, and ISO 8601. The rule is ignored if no valid date/time is specified.” Checked 15 December 2026.
