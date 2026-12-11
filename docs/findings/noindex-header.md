# The X-Robots-Tag header keeps the page out of search

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `noindex-header` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it, case by case:

*noindex in the X-Robots-Tag header*

> **The server tells search engines not to index this page (X-Robots-Tag)**
>
> The HTTP header says "noindex". While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits and trust signals.
>
> **Fix:** Remove noindex from the X-Robots-Tag header at the server or CDN.

*An unavailable\_after date that has passed*

> **The page's unavailable\_after date has passed (X-Robots-Tag)**
>
> The HTTP header says "unavailable\_after: 2001-01-01": Google stopped showing this page after 2001-01-01. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits and trust signals.
>
> **Fix:** Remove unavailable\_after from the X-Robots-Tag header, or set a later date.

<!-- /generated -->

## When Needle shows it

Not written yet. <!-- TODO: the exact condition, what Needle can't see, and the findings next to it. -->

## How to fix it

Not written yet. <!-- TODO: the steps, with an example. -->

## Sources

Not written yet. <!-- TODO: one bullet per source: the page title as a link, a quote word for word and "Checked D Month YYYY"; or "No official source: this is Needle's own rule, because …". -->
