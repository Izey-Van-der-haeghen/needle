# The page tells Bing not to index it

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `noindex-bing` · **Area** Indexing · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*In a bingbot or msnbot meta tag*

> **The page tells Bing not to index it**
>
> "noindex" in a bingbot or msnbot meta tag keeps this page out of Bing and Microsoft Copilot. Google ignores it.
>
> **Fix:** If the page should be found in Bing, remove noindex and none from the bingbot and msnbot meta tags.

*In the X-Robots-Tag header*

> **The page tells Bing not to index it**
>
> "bingbot: noindex" keeps this page out of Bing and Microsoft Copilot. Google ignores it.
>
> **Fix:** If the page should be found in Bing, remove noindex for bingbot from the X-Robots-Tag header.

<!-- /generated -->

## When Needle shows it

Needle reads the robots rules that only Bing follows: `<meta name="bingbot">` and `<meta name="msnbot">` in the page, and rules for bingbot or msnbot in the `X-Robots-Tag` header (`X-Robots-Tag: bingbot: noindex`). It shows this finding when one of them says `noindex` or `none`, and no rule for all crawlers says noindex already (that gives [noindex in the robots meta tag](noindex-meta.md) or [in the header](noindex-header.md)).

Google ignores these rules, so the page can be in Google and still be missing from Bing. Microsoft Copilot answers draw on Bing, so they leave the page out too.

## How to fix it

- If the page should be found in Bing, remove `noindex` and `none` from the bingbot and msnbot meta tags, or the bingbot rule from the X-Robots-Tag header.
- If you want the page in Bing search but not in Copilot answers, use Bing's own rule for that instead of noindex: see [Kept out of Microsoft Copilot answers](copilot-grounding.md).

## Sources

- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag): “Google supports two user agent tokens in the robots meta tag; other values are ignored” Checked 11 December 2026.
- Bing Webmaster Blog, [Announcing new options for webmasters to control usage of their content in Bing Chat](https://blogs.bing.com/webmaster/2023/9/Announcing-new-options-for-webmasters-to-control-usage-of-their-content-in-Bing-Chat/): “Or webmasters can instruct Bing specifically to treat the content with NOCACHE”, followed by the example `<meta name="bingbot" content="nocache">`. Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “Grounding for a page. Add either a meta tag or an HTTP response header.”, followed by the example `X-Robots-Tag: Bingbot: ai-grounding:disallow`. Checked 11 December 2026.
<!-- TODO: quote Bing's own words that it reads noindex in a bingbot or msnbot meta tag and in a bingbot rule of the X-Robots-Tag header. Its help page on robots meta tags loads its text with JavaScript, so it couldn't be fetched and quoted on 11 December 2026. -->
