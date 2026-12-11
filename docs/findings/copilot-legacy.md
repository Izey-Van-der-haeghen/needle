# Bing no longer reads noarchive or nocache for Copilot

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `copilot-legacy` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*noarchive, after 1 March 2027*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead.
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

*nocache, after 1 March 2027*

> **nocache no longer limits what Copilot shows of this page**
>
> Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead.
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

*After 1 March 2027, with ai-grounding:disallow on the page*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing stopped reading noarchive and nocache for Copilot after 1 March 2027; it reads ai-grounding instead.
>
> **Fix:** Remove the old rule: Bingbot ai-grounding:disallow on this page already asks Bing to keep it out of Copilot answers.

*From 1 February 2027, with a new rule on the page*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. This page has one.
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

*From 1 February 2027, with an ai-training group in robots.txt*

> **noarchive no longer keeps this page out of Copilot**
>
> Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. This site's robots.txt has an ai-training group (\_\_usage\_ai-training).
>
> **Fix:** Remove the old rule, or add `<meta name="Bingbot" content="ai-grounding:disallow">` if you want to keep the page out of Copilot.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page still says `noarchive` or `nocache` (for all crawlers, bingbot or msnbot) on a day Bing no longer reads them for Copilot:

- **After 1 March 2027:** Bing stopped reading both for training and grounding. If the page also says Bingbot `ai-grounding:disallow`, the fix says that rule already keeps it out.
- **From 1 February 2027, on a site that uses the new rules:** this page has a Bingbot `ai-grounding` or `ai-training` rule, or the site's robots.txt has an `__usage_ai-training` group. Bing then ignores `noarchive` and `nocache` on the whole site.

Days are counted in your own time zone. Before those days, Needle shows [Kept out of Microsoft Copilot answers](copilot-noarchive.md) or [Copilot shows only this page's link, title and snippet](copilot-nocache.md) instead.

## How to fix it

- Remove the old rule; Google doesn't use either.
- If you want to keep the page out of Copilot answers, add Bing's new rule:

```html
<meta name="Bingbot" content="ai-grounding:disallow">
```

## Sources

- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “after that date, NoArchive and NoCache will no longer be read as a preference for training or grounding.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “If we detect new AI Training or AI Grounding preferences on a site, we will disregard any NoArchive and NoCache preferences that may remain on that site.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “Starting February 1, 2027, Microsoft will honor the new preferences as it crawls” Checked 11 December 2026.
