# The canonical points to another URL

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `canonical-elsewhere` · **Area** Indexing · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **The canonical points to another URL**
>
> Google is asked to index https://www.example.com/other-guide/ instead.
>
> **Fix:** If this page should rank, make its canonical point to itself.

<!-- /generated -->

## When Needle shows it

Needle compares the page's canonical (the first `<link rel="canonical">` in `<head>`, or the `Link` header when there is none) with the address in your tab. It shows this finding when they differ. Tracking parameters such as `utm_source` and the `#fragment` are ignored on both sides, so a campaign link to the page doesn't count; other parameters such as `?page=2` do.

The canonical asks Google to index the other address instead of this one. That is right for a copy, a print version or a filtered list; it is a mistake on a page that should be found itself. Common causes are a template that copies the home page's canonical, or a trailing slash or http that differs.

## How to fix it

- If this page should be found, make its canonical point to itself, with the exact address (same protocol, host and trailing slash).
- If it really is a copy, leave it, and link to the canonical address in your menus and sitemap.

## Sources

- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “rel="canonical" link annotations: A strong signal that the specified URL should become canonical.” Checked 11 December 2026.
- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “Google prefers HTTPS pages over equivalent HTTP pages as canonical” Checked 11 December 2026.
- Needle's own rule: the tracking parameters it ignores (`utm_` parameters and click IDs such as `gclid`, `fbclid` and `msclkid`) are Needle's own list, so that a campaign link to the page doesn't count as another address.
