# No H1 heading

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `h1-missing` · **Area** Content · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **No H1 heading**
>
> The H1 tells readers and search engines what the page is about.
>
> **Fix:** Add one H1 with the page's main topic.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has no `<h1>` at all, visible or hidden. A hidden H1 gives [An H1 is hidden on the page](h1-hidden.md) instead.

Google doesn't require an H1, and it reads the other headings too. But the main heading is what a reader, and a screen reader user who jumps from heading to heading, looks for first to know they are on the right page.

## How to fix it

Add one H1 with the page's main topic, at the start of the main content:

```html
<h1>Repairing a bicycle chain</h1>
```

Use the H1 for the content, not for the logo or the site name. If the design shows the topic in large text without an `<h1>`, change that element into one.

## Sources

- W3C WAI, [Headings](https://www.w3.org/WAI/tutorials/page-structure/headings/): “the main heading is not the site name but the content heading, which is rank 1.” Checked 11 December 2026.
- Google Search Central, [Search Engine Optimization (SEO) Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide): “Break up long content into paragraphs and sections, and provide headings to help users navigate your pages.” Checked 11 December 2026.
- Needle's own rule: rating a missing H1 high is Needle's own judgement, for readers and screen reader users. Google doesn't require an H1.
