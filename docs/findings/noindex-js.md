# Server HTML says noindex; JavaScript removes it

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `noindex-js` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it:

> **Server HTML says noindex; JavaScript removes it**
>
> The HTML the server sends says "noindex", but the page in this tab has no noindex. When Google finds noindex, it may skip running JavaScript, so it may never see the change. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits and trust signals.
>
> **Fix:** If the page should be found, remove noindex from the HTML the server sends. Don't rely on JavaScript to remove it.

<!-- /generated -->

## When Needle shows it

Not written yet. <!-- TODO: the exact condition, what Needle can't see, and the findings next to it. -->

## How to fix it

Not written yet. <!-- TODO: the steps, with an example. -->

## Sources

Not written yet. <!-- TODO: one bullet per source: the page title as a link, a quote word for word and "Checked D Month YYYY"; or "No official source: this is Needle's own rule, because …". -->
