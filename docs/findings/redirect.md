# This URL redirects

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `redirect` · **Area** Indexing · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **This URL redirects**
>
> It ends on https://www.example.com/new-guide/; Google indexes that one.
>
> **Fix:** Link to the final URL everywhere and put the canonical and content there.

<!-- /generated -->

## When Needle shows it

Needle requests the page's address again and follows its redirects. It shows this finding when the request ended on another address than the one in your tab. The explanation names that final address.

A redirect is often right: an old address that moved, or http that goes to https. The finding is there so you know that search engines index the final address, not this one. If the final address answers with an error, [The page answers HTTP …](http-error.md) appears too. When the answer at the end is a bot check, a 429 or a 503, Needle's check was turned away and the redirect may be part of that, so this finding doesn't appear: [The page answers HTTP …](http-error.md) says what the server did. Language redirects are not treated differently here; for links on the page, see [links that redirect](link-redirect.md).

## How to fix it

- If the redirect is meant, link to the final address everywhere: in your menus, in your content, in your sitemap and in hreflang. Give the final page its own canonical.
- If it isn't meant, find what redirects (the server, a plugin, the CDN) and remove the rule.
- Keep redirect chains short: send the old address straight to the final one, not through several steps.

## Sources

- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes), on 301 and 308: “Google follows the redirect, and Google systems use the redirect as a strong signal that the redirect target should be processed.” Checked 11 December 2026.
- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “Redirects: A strong signal that the target of the redirect should become canonical.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “By default, Google's crawlers follow up to 10 redirect hops.” Checked 11 December 2026.
