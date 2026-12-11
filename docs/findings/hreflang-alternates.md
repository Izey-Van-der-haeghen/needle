# Hreflang alternates with problems

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `hreflang-alternates` · **Area** International · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Every alternate checked*

> **1 hreflang alternate with problems**
>
> Google ignores hreflang pairs that don't link back to each other, and alternates that fail, redirect or can't be indexed.
>
> **Fix:** Each alternate should answer 200, be canonical to itself, be indexable and list this page in its own hreflang.

*Some alternates checked*

> **1 hreflang alternate with problems**
>
> Google ignores hreflang pairs that don't link back to each other, and alternates that fail, redirect or can't be indexed. Only the first 1 of 40 alternates were checked.
>
> **Fix:** Each alternate should answer 200, be canonical to itself, be indexable and list this page in its own hreflang.

<!-- /generated -->

## When Needle shows it

This finding appears after you use "Check the alternates" in the hreflang card. Needle loads each other version the page names in its hreflang, at most 20, and shows the finding for each one that:

- doesn't answer 200, or gets no answer;
- redirects, also when only the trailing slash differs;
- has a canonical that points elsewhere;
- says noindex, in its robots meta tag or X-Robots-Tag header;
- doesn't link back to this page in its own hreflang.

When the page names more than 20 versions, the explanation says how many were checked. Problems with the codes on this page itself are in [hreflang problems](hreflang.md).

## How to fix it

Each version should answer 200 at the exact address listed, have a canonical to itself, be indexable, and list this page (and every other version) in its own hreflang. Most often a version is missing from the others' lists, or is listed with an address that redirects.

## Sources

- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “If two pages don't both point to each other, the tags will be ignored.” Checked 11 December 2026.
- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “Each language version must list itself as well as all other language versions.” Checked 11 December 2026.
- Needle's own rule: that a version should answer 200, not redirect, be canonical to itself and be indexable is Needle's reading of how hreflang pairs work. The limit of 20 checked versions is Needle's own, to keep the check quick.
