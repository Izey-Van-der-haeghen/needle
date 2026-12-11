# Hreflang links outside `<head>`

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `hreflang-body` · **Area** International · **Severity** High · **Left out on noindex pages** Yes

As Needle shows it:

> **2 hreflang links outside `<head>`**
>
> Google only reads hreflang in `<head>`.
>
> **Fix:** Move them into `<head>`.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has `<link rel="alternate" hreflang="…">` tags outside `<head>`, as the browser parsed the page. The title gives how many.

Often they were written in `<head>`, but an element that isn't allowed there (an image, an iframe or stray text) came before them and closed `<head>` early. The same cause can move the description and the canonical: see [Meta description outside `<head>`](desc-body.md) and [Canonical link outside `<head>`](canonical-body.md). Needle checks the codes of the tags in `<head>` only.

## How to fix it

1. Open the page source and look at what comes before the hreflang tags in `<head>`.
2. Move any element that doesn't belong in `<head>` into `<body>`, or move the hreflang tags above it.
3. If the tags are in `<body>` on purpose, move them into `<head>`, or list the versions in your sitemap instead.

## Sources

- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “The `<link>` tags must be inside a well-formed `<head>` section of the HTML.” Checked 11 December 2026.
