# Several different canonical URLs

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `canonical-multiple` · **Area** Indexing · **Severity** High · **Left out on noindex pages** Yes

As Needle shows it:

> **2 different canonical URLs**
>
> With conflicting canonicals Google may ignore all of them.
>
> **Fix:** Keep exactly one canonical link.

<!-- /generated -->

## When Needle shows it

Needle counts the different addresses named by `<link rel="canonical">` tags in `<head>`, ignoring `#fragments`. It shows this finding when there are two or more. The same address twice doesn't count.

This usually happens when a theme and an SEO plugin both add a canonical. Only the first canonical in `<head>` is used for [The canonical points to another URL](canonical-elsewhere.md); Google may ignore all of them.

## How to fix it

1. View the page source and search for `rel="canonical"`.
2. Keep exactly one canonical link and remove the others, usually by turning off the feature in either the theme or the plugin.

## Sources

- Google Search Central, [5 common mistakes with rel=canonical](https://developers.google.com/search/blog/2013/04/5-common-mistakes-with-relcanonical): “In cases of multiple declarations of rel=canonical, Google will likely ignore all the rel=canonical hints.” Checked 11 December 2026.
- Google Search Central, [Understand the JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “Conflicting or multiple rel="canonical" link tags may lead to unexpected results.” Checked 11 December 2026.
