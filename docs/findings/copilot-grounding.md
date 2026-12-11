# Kept out of Microsoft Copilot answers (ai-grounding)

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `copilot-grounding` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*Before 1 February 2027*

> **Will be kept out of Microsoft Copilot answers from 1 February 2027, once Bing recrawls it**
>
> Bingbot ai-grounding:disallow asks Bing not to use the page to inform generated answers.
>
> **Fix:** Remove it if you want this page in Copilot answers.

*From 1 February 2027*

> **Kept out of Microsoft Copilot answers**
>
> Bingbot ai-grounding:disallow asks Bing not to use the page to inform generated answers.
>
> **Fix:** Remove it if you want this page in Copilot answers.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page says `ai-grounding:disallow` for Bingbot: in `<meta name="Bingbot">` or as `X-Robots-Tag: Bingbot: ai-grounding:disallow`. Bing announced this rule on 30 October 2026.

- **Before 1 February 2027:** the title says the page will be kept out of Microsoft Copilot answers from that day, once Bing recrawls it.
- **From 1 February 2027:** the title says the page is kept out of Copilot answers.

The same rule for all crawlers or for msnbot gives only a note, because Bing documents it for Bingbot. `ai-grounding:disallowextended` still allows Copilot, so it gives a note too. The page stays in Bing's search results either way.

## How to fix it

- If you want this page in Copilot answers, remove the rule.
- If you want it kept out, leave it. Bing reads it when it recrawls the page, so the date it takes effect depends on Bing.

## Sources

- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/), on ai-grounding: “Disallow: content is not used to help inform generated responses.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “Starting February 1, 2027, Microsoft will honor the new preferences as it crawls” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “Publishing a setting is not the same as activating it. Microsoft must crawl the page to discover the setting.” Checked 11 December 2026.
