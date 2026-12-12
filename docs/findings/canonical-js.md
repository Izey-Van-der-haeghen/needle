# JavaScript changes the canonical

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `canonical-js` · **Area** Indexing · **Severity** High · **Left out on noindex pages** Yes

As Needle shows it:

> **The canonical in the server HTML differs from the rendered one**
>
> The server HTML names https://www.example.com/server-guide/; after JavaScript the page names https://www.example.com/guide/. Google advises against changing the canonical with JavaScript: conflicting canonicals may lead to unexpected results.
>
> **Fix:** Put the right canonical in the HTML the server sends, and keep JavaScript from changing it.

<!-- /generated -->

## When Needle shows it

Needle compares the canonical in the HTML the server sends with the canonical in the page in your tab after JavaScript has run. It shows this finding when both have one and they name different addresses (tracking parameters and `#fragments` ignored).

Needle only compares when the server answered 2xx for the same address, without a redirect, without a bot check page and without a refresh that moves on at once (a meta refresh or Refresh header of 0 seconds). Google may read the canonical from the server HTML before it runs JavaScript, so two versions give it conflicting signals.

## How to fix it

- Put the right canonical in the HTML the server sends.
- Keep JavaScript, a tag manager or a client-side router from changing it. In a single-page app, render the canonical on the server or at build time for each address.

## Sources

- Google Search Central, [Understand the JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “you shouldn't use JavaScript to change the canonical URL to something else than the URL you specified as the canonical URL in the original HTML.” Checked 11 December 2026.
- Google Search Central, [Understand the JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “Conflicting or multiple rel="canonical" link tags may lead to unexpected results.” Checked 11 December 2026.
