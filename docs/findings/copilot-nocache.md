# Copilot shows only the link (nocache)

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `copilot-nocache` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*Before 1 February 2027*

> **Copilot shows only this page's link, title and snippet**
>
> With nocache, Bing's Copilot answers may cite the page but show only its URL, title and snippet. Google ignores nocache. Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot.
>
> **Fix:** Remove nocache if you want Copilot to quote more of the page.

*Before 1 February 2027, on a site that uses the new rules*

> **Copilot shows only this page's link, title and snippet**
>
> With nocache, Bing's Copilot answers may cite the page but show only its URL, title and snippet. Google ignores nocache. Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot. From 1 February 2027 Bing ignores it on this site, which already uses the new rules.
>
> **Fix:** Remove nocache if you want Copilot to quote more of the page.

*From 1 February to 1 March 2027*

> **Copilot may show only this page's link, title and snippet**
>
> With nocache, Bing's Copilot answers may cite the page but show only its URL, title and snippet. Google ignores nocache. Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot. Bing ignores nocache once any page on the site uses the new rules; Needle sees only this page.
>
> **Fix:** Remove nocache if you want Copilot to quote more of the page.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the robots meta tag or X-Robots-Tag header says `nocache` for all crawlers, for bingbot or for msnbot. A page with both `nocache` and `noarchive` gets this finding too, because Bing treats the pair as `nocache`. Google doesn't use `nocache`. Since 2023 Bing has used it to show only a page's link, title and snippet in its chat answers, which Microsoft now calls Copilot. On 30 October 2026 Bing announced new rules that replace it.

What the finding says depends on the day, counted in your own time zone:

- **Before 1 February 2027:** Copilot shows only the page's link, title and snippet. If this page or the site's robots.txt already uses the new rules, the explanation adds that Bing will ignore `nocache` on this site from 1 February.
- **From 1 February to 1 March 2027:** Copilot may show only those. Bing ignores `nocache` on a site once it finds the new rules on any page there, and Needle sees only this page.
- **After 1 March 2027,** or from 1 February when this page or robots.txt uses the new rules: Bing no longer reads `nocache` for Copilot, and Needle shows [nocache no longer limits what Copilot shows](copilot-legacy.md) instead.

## How to fix it

- If you want Copilot to use more of the page, remove `nocache`.
- To keep the page out of Copilot answers after 1 March 2027, use Bing's new rule, `<meta name="Bingbot" content="ai-grounding:disallow">` (see [Kept out of Microsoft Copilot answers](copilot-grounding.md)), and record the temporary setting in Bing Webmaster Tools before 1 March 2027 if your site uses `nocache` on 15 December 2026; Needle can't see that setting.

## Sources

- Bing Webmaster Blog, [Announcing new options for webmasters to control usage of their content in Bing Chat](https://blogs.bing.com/webmaster/2023/9/Announcing-new-options-for-webmasters-to-control-usage-of-their-content-in-Bing-Chat/), on NOCACHE: “We will only display URL/Snippet/Title in the answer;” Checked 11 December 2026.
- Bing Webmaster Blog, [Announcing new options for webmasters to control usage of their content in Bing Chat](https://blogs.bing.com/webmaster/2023/9/Announcing-new-options-for-webmasters-to-control-usage-of-their-content-in-Bing-Chat/): “If content has both NOCACHE and NOARCHIVE tags, we will treat it as NOCACHE.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “If we detect new AI Training or AI Grounding preferences on a site, we will disregard any NoArchive and NoCache preferences that may remain on that site.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “after that date, NoArchive and NoCache will no longer be read as a preference for training or grounding.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “December 15, 2026 – temporary grounding transition preferences open in Bing Webmaster Tools: this transition applies only to and is only available for sites using NoArchive or NoCache as of that date.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag): “The nocache rule isn't used by Google Search.” Checked 11 December 2026.
