# No canonical URL

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `canonical-missing` · **Area** Indexing · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it:

> **No canonical URL**
>
> Without one, Google picks the version it thinks is best, which may not be the one you want.
>
> **Fix:** Add `<link rel="canonical" href="https://www.example.com/guide/">` in `<head>`.

<!-- /generated -->

## When Needle shows it

Needle looks for a `<link rel="canonical">` in the page's `<head>`, and for a canonical in the `Link` HTTP header when there is none in `<head>`. It shows this finding when it finds neither. The fix suggests the page's own address, without its `#` part and without campaign tracking parameters such as `utm_source`, `gclid`, `fbclid` or `srsltid`, which a link from a newsletter, an ad or a search result can add.

A canonical is not required: without one, Google picks the address it thinks is best among the copies of the page it knows. That can be an address with tracking parameters, or the http or www version. A canonical in `<body>` doesn't count and gives [Canonical link outside `<head>`](canonical-body.md) as well.

## How to fix it

Add one canonical link in `<head>`, with the full address you want in search results:

```html
<link rel="canonical" href="https://www.example.com/guide/">
```

Most CMSs and SEO plugins can add it to every page. For a PDF or another file without `<head>`, send it as an HTTP header: `Link: <https://www.example.com/guide.pdf>; rel="canonical"`.

## Sources

- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “none of them are required; your site will likely do just fine without specifying a canonical preference.” Checked 11 December 2026.
- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “rel="canonical" link annotations: A strong signal that the specified URL should become canonical.” Checked 11 December 2026.
