# The page isn't served over HTTPS

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `no-https` · **Area** Technical · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **The page isn't served over HTTPS**
>
> Browsers mark it as not secure, and Google's page experience guidance asks whether pages are served securely.
>
> **Fix:** Serve the site over HTTPS and redirect http to https.

<!-- /generated -->

## When Needle shows it

Needle requests the page's address and follows its redirects. It shows this finding when the address it ends on is not https. An http address that redirects to https is fine and doesn't count.

Browsers mark http pages as not secure. In 2014 Google said it had started to use HTTPS as a ranking signal, a very light one. Its current page on page experience asks whether pages are served securely, and says that, apart from Core Web Vitals, these aspects “don't directly help your website rank higher in search results”. Once the page is on https, check for [files loaded over http](mixed-content.md).

## How to fix it

1. Get a TLS certificate for the site; most hosts offer a free one.
2. Serve every page over https, and redirect each http address to the same address on https with a 301.
3. Update your own links, canonicals, hreflang and sitemap to https.

## Sources

- Google Search Central, [Understanding page experience in Google Search results](https://developers.google.com/search/docs/appearance/page-experience): “Are your pages served in a secure fashion?” and “Beyond Core Web Vitals, other page experience aspects don't directly help your website rank higher in search results.” Checked 15 December 2026.
- Google Search Central Blog, 7 August 2014, [HTTPS as a ranking signal](https://developers.google.com/search/blog/2014/08/https-as-ranking-signal): “we're starting to use HTTPS as a ranking signal. For now it's only a very lightweight signal” Checked 11 December 2026.
- web.dev, [Why HTTPS matters](https://web.dev/articles/why-https-matters): “Always protect all your websites with HTTPS, even if they don't handle sensitive communications.” Checked 11 December 2026.
