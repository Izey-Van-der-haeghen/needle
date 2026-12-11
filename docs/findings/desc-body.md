# Meta description outside `<head>`

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `desc-body` · **Area** Content · **Severity** High · **Left out on noindex pages** Yes

As Needle shows it:

> **Meta description outside `<head>`**
>
> An element that isn't allowed in `<head>` closed it early; search engines ignore metadata after that point.
>
> **Fix:** Move the invalid element (often an img, div or tracking pixel) out of `<head>`, or the meta tags above it.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has a `<meta name="description">`, but not in `<head>` as the browser parsed the page.

Usually the description was written in `<head>`, but an element that isn't allowed there (an image, an iframe, a `<div>` or stray text) came before it. The browser then closes `<head>` early and reads everything after it as `<body>`, and Google does the same. Other tags after that point are lost too: see [Canonical link outside `<head>`](canonical-body.md) and [hreflang links outside `<head>`](hreflang-body.md).

## How to fix it

1. Open the page source and look at the first element in `<head>` that doesn't belong there. Only `<title>`, `<meta>`, `<link>`, `<script>`, `<style>`, `<base>`, `<noscript>` and `<template>` do; an `<img>` or `<iframe>` (often a tracking pixel) is the usual culprit.
2. Move that element into `<body>`, or move the meta tags above it.
3. Check again: the finding goes away once the description is in `<head>`.

## Sources

- Google Search Central, [Use valid HTML to specify page metadata](https://developers.google.com/search/docs/crawling-indexing/valid-page-metadata): “If you use an invalid element in the `<head>` element, Google ignores any elements that appear after the invalid element.” Checked 11 December 2026.
- Google Search Central, [Use valid HTML to specify page metadata](https://developers.google.com/search/docs/crawling-indexing/valid-page-metadata): “Once Google detects one of these invalid elements, it assumes the end of the `<head>` element and stops reading any further elements in the `<head>` element.” Checked 11 December 2026.
