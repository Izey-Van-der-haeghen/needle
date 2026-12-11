# Canonical link outside `<head>`

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `canonical-body` · **Area** Indexing · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it:

> **Canonical link outside `<head>`**
>
> Google only reads rel=canonical in `<head>`.
>
> **Fix:** Move it into `<head>`.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has a `<link rel="canonical">` outside `<head>`, as the browser parsed the page.

Often the canonical was written in `<head>`, but an element that isn't allowed there (an image, a `<div>`, a tracking pixel or text) closed `<head>` early. The browser and Google then read everything after it as `<body>`. If there is no canonical left in `<head>`, Needle also shows [No canonical URL](canonical-missing.md). The same problem can push the meta description out: see [Meta description outside `<head>`](desc-body.md).

## How to fix it

1. Open the page source and look at what comes before the canonical in `<head>`.
2. Move any element that doesn't belong in `<head>` into `<body>`, or move the canonical above it.
3. If the canonical is in `<body>` on purpose, move it into `<head>`.

## Sources

- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “The rel="canonical" link element is only accepted if it appears in the `<head>` section of the HTML, so make sure at least the `<head>` section is valid HTML.” Checked 11 December 2026.
- Google Search Central, [Use valid HTML to specify page metadata](https://developers.google.com/search/docs/crawling-indexing/valid-page-metadata): “If you use an invalid element in the `<head>` element, Google ignores any elements that appear after the invalid element.” Checked 11 December 2026.
