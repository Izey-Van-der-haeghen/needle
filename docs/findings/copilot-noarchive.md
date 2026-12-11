# Kept out of Microsoft Copilot answers (noarchive)

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `copilot-noarchive` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*Before 1 February 2027*

> **Kept out of Microsoft Copilot answers**
>
> Bing doesn't use or link a noarchive page in its Copilot answers. Google no longer uses noarchive, so it is often left over. Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot.
>
> **Fix:** Remove noarchive if you want this page in Copilot answers.

*Before 1 February 2027, on a site that uses the new rules*

> **Kept out of Microsoft Copilot answers**
>
> Bing doesn't use or link a noarchive page in its Copilot answers. Google no longer uses noarchive, so it is often left over. Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot. From 1 February 2027 Bing ignores it on this site, which already uses the new rules.
>
> **Fix:** Remove noarchive if you want this page in Copilot answers.

*From 1 February to 1 March 2027*

> **May be kept out of Microsoft Copilot answers**
>
> Bing doesn't use or link a noarchive page in its Copilot answers. Google no longer uses noarchive, so it is often left over. Bing has announced that noarchive and nocache stop controlling this after 1 March 2027; the new rule is ai-grounding:disallow for Bingbot. Bing ignores noarchive once any page on the site uses the new rules; Needle sees only this page.
>
> **Fix:** Remove noarchive if you want this page in Copilot answers.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the robots meta tag or X-Robots-Tag header says `noarchive` for all crawlers, for bingbot or for msnbot, and not `nocache` (both together give [Copilot shows only this page's link, title and snippet](copilot-nocache.md)). Google no longer uses `noarchive`, so it is often left over from older advice. Since 2023 Bing has used it to keep a page out of its chat answers, which Microsoft now calls Copilot. On 30 October 2026 Bing announced new rules that replace it.

What the finding says depends on the day, counted in your own time zone:

- **Before 1 February 2027:** the page is kept out of Copilot answers. If this page or the site's robots.txt already uses the new rules, the explanation adds that Bing will ignore `noarchive` on this site from 1 February.
- **From 1 February to 1 March 2027:** the page may be kept out. Bing ignores `noarchive` on a site once it finds the new rules on any page there, and Needle sees only this page.
- **After 1 March 2027,** or from 1 February when this page or robots.txt uses the new rules: Bing no longer reads `noarchive` for Copilot, and Needle shows [noarchive no longer keeps this page out of Copilot](copilot-legacy.md) instead.

## How to fix it

- If you want this page in Copilot answers, remove `noarchive`.
- If you want to keep it out of Copilot answers after 1 March 2027, add Bing's new rule now, `<meta name="Bingbot" content="ai-grounding:disallow">` (see [Kept out of Microsoft Copilot answers](copilot-grounding.md)), and keep `noarchive` until Bing reads the new rule: Bing honours it from 1 February 2027, page by page as it crawls, and reads `noarchive` until 1 March 2027.
- If your site uses `noarchive` or `nocache` on 15 December 2026, also record the temporary setting in Bing Webmaster Tools before 1 March 2027, because Bing may not crawl the page again before then. Needle can't see that setting.

## Sources

- Bing Webmaster Blog, [Announcing new options for webmasters to control usage of their content in Bing Chat](https://blogs.bing.com/webmaster/2023/9/Announcing-new-options-for-webmasters-to-control-usage-of-their-content-in-Bing-Chat/): “Content tagged NOARCHIVE will not be included in Bing Chat answers, not be linked to in the answers.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “Microsoft was the first company to provide publisher controls for AI training and grounding in 2023 with NoArchive and NoCache tags.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “If we detect new AI Training or AI Grounding preferences on a site, we will disregard any NoArchive and NoCache preferences that may remain on that site.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “Starting February 1, 2027, Microsoft will honor the new preferences as it crawls” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “we may not retrieve your new preferences until we recrawl your site; an activity that may not take place between February and March 1.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “after that date, NoArchive and NoCache will no longer be read as a preference for training or grounding.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “December 15, 2026 – temporary grounding transition preferences open in Bing Webmaster Tools: this transition applies only to and is only available for sites using NoArchive or NoCache as of that date.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag): “The noarchive rule is no longer used by Google Search to control whether a cached link is shown in search results, as the cached link feature no longer exists.” Checked 11 December 2026.
