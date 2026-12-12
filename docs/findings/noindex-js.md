# Server HTML says noindex; JavaScript removes it

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `noindex-js` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it:

> **Server HTML says noindex; JavaScript removes it**
>
> The HTML the server sends says "noindex", but the page in this tab has no noindex. When Google finds noindex, it may skip running JavaScript, so it may never see the change. While it is set, this list leaves out what only matters in search results: title, description, thin content, canonical, structured data, hreflang, the main image, snippet limits, trust signals, the title in Google, dates and starter placeholders.
>
> **Fix:** If the page should be found, remove noindex from the HTML the server sends. Don't rely on JavaScript to remove it.

<!-- /generated -->

## When Needle shows it

Needle compares the HTML the server sends with the page in your tab after JavaScript has run. It shows this finding when the server HTML has a robots meta tag with `noindex` (or `none`, or a passed `unavailable_after` date) and the page in your tab has none: JavaScript removed or changed it.

Needle only compares when the server answered 2xx for the same address, without a redirect, without a bot check page and without a refresh that moves on at once (a meta refresh or Refresh header of 0 seconds), because otherwise the server sent another document. If the page in your tab still says noindex, Needle shows [noindex in the robots meta tag](noindex-meta.md) instead.

## How to fix it

- If the page should be found, remove `noindex` from the HTML the server sends. Don't rely on JavaScript to remove it.
- In a single-page app or a framework, set the robots meta tag on the server or at build time, not after the page loads.
- If the page should stay out of search, keep the noindex in both versions.

## Sources

- Google Search Central, [Understand the JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “When Google encounters the noindex tag, it may skip rendering and JavaScript execution, which means using JavaScript to change or remove the robots meta tag from noindex may not work as expected.” Checked 11 December 2026.
