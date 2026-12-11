# Hreflang problems

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `hreflang` · **Area** International · **Severity** High or Medium · **Left out on noindex pages** Yes

As Needle shows it, case by case, for example:

*An error* (High)

> **1 hreflang problem**
>
> Google ignores hreflang tags it can't trust.
>
> **Fix:** Use a language code (en, nl) with an optional country code (en-GB, nl-BE), or "x-default".

*Warnings only* (Medium)

> **1 hreflang problem**
>
> Google ignores hreflang tags it can't trust.
>
> **Fix:** Each page should include a hreflang tag pointing to itself; without it Google may ignore the cluster.

The fix names the first problem Needle finds, so it differs from page to page.

<!-- /generated -->

## When Needle shows it

Needle reads the `<link rel="alternate" hreflang="…">` tags in `<head>` and shows this finding when one of them has a problem. The fix names the first problem; the finding lists them all.

Errors (the finding is high):

- a language that isn't a two-letter ISO 639-1 code, a region that isn't a two-letter ISO 3166-1 country code, or a code of another shape: for example a country code where the language should be, an old language code, or a region such as `es-419`. A script between the language and the region, as in `zh-Hant-TW`, is fine, and so is `x-default`;
- the same hreflang value for two different addresses;
- an address that isn't a full URL with `https://` or `http://`.

Warnings only (the finding is medium): the page doesn't list itself, or the addresses mix http and https.

A missing `x-default`, or the same link listed twice, is a note in the hreflang card, not a problem. Tags outside `<head>` give [hreflang links outside `<head>`](hreflang-body.md); whether the other versions link back is checked by [hreflang alternates with problems](hreflang-alternates.md).

## How to fix it

Give every version a full address and a valid code, and list every version on every version, this page included:

```html
<link rel="alternate" hreflang="en-GB" href="https://www.example.com/en-gb/guide/">
<link rel="alternate" hreflang="nl-BE" href="https://www.example.com/nl-be/gids/">
<link rel="alternate" hreflang="x-default" href="https://www.example.com/guide/">
```

## Sources

- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “Only language codes listed in ISO 639-1 and region codes listed in ISO 3166-1 Alpha 2 are supported” Checked 11 December 2026.
- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “You can also specify the script itself explicitly using ISO 15924” Checked 11 December 2026.
- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “Each language version must list itself as well as all other language versions.” Checked 11 December 2026.
- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “Alternate URLs must be fully-qualified, including the transport method (http/https)” Checked 11 December 2026.
