# Little main content

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `thin` · **Area** Content · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Some text*

> **Only 90 words of main content**
>
> Google says length alone doesn't matter, but a page this short may not answer what visitors come for.
>
> **Fix:** Check that the page answers what visitors come for, and add what they need to decide or act.

*No text*

> **No text in the main content**
>
> Google says length alone doesn't matter, but a page this short may not answer what visitors come for.
>
> **Fix:** Check that the page answers what visitors come for, and add what they need to decide or act.

<!-- /generated -->

## When Needle shows it

Needle counts the words in the page's main content and shows this finding below 150 words. The main content is `<main>` (or the element with `role="main"`) when it holds at least half the words of the largest candidate; otherwise the largest of `<main>`, the page's `<article>` elements and common content containers such as `#content`. Without any of them Needle counts the whole page. Text in closed `<details>` counts; menus, headers and footers outside the main content don't.

A language chooser is short on purpose, so Needle leaves it out: a page that is its own hreflang `x-default` and links to at least two language versions elsewhere.

Google says length alone doesn't matter. The finding is a prompt to check the page, not a target.

## How to fix it

Check that the page answers what visitors come for. Add what they need to decide or act: details, prices, steps, examples, answers to the questions they ask. If the page is short by design (a contact page, a form), it is fine as it is.

## Sources

- Google Search Central, [Search Engine Optimization (SEO) Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide): “The length of the content alone doesn't matter for ranking purposes (there's no magical word count target, minimum or maximum, though you probably want to have at least one word).” Checked 11 December 2026.
- Google Search Central, [Optimizing your website for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): “There's no ideal page length, and in the end, make pages for your audience, not just for generative AI search.” Checked 11 December 2026.
- Needle's own rule: 150 words of main content is Needle's line for asking whether a page says enough. It is not a Google threshold, which is why the finding is low.
