# Headings that skip a level

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `heading-skips` · **Area** Content · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*One heading*

> **1 heading skips a level**
>
> Skipped levels make the outline harder to follow for screen readers.
>
> **Fix:** Use the next level down (H2 after H1, H3 after H2).

*Several headings*

> **2 headings skip a level**
>
> Skipped levels make the outline harder to follow for screen readers.
>
> **Fix:** Use the next level down (H2 after H1, H3 after H2).

<!-- /generated -->

## When Needle shows it

Needle reads the visible headings in order and shows this finding for each heading that is more than one level deeper than the heading before it: an H4 right after an H2, or an H3 right after an H1. Going back up any number of levels is fine, and the first heading on the page may have any level. Hidden headings don't count.

Google says the order of headings doesn't matter for search. The finding is about readers: people who use a screen reader move through a page by its headings, and a skipped level suggests a missing section.

## How to fix it

Use the next level down: H2 after H1, H3 after H2. If a heading is smaller only for its looks, give it the right level in HTML and set its size in CSS.

## Sources

- W3C WAI, [Headings](https://www.w3.org/WAI/tutorials/page-structure/headings/): “Skipping heading ranks can be confusing and should be avoided where possible” Checked 11 December 2026.
- Google Search Central, [Search Engine Optimization (SEO) Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide): “Having your headings in semantic order is fantastic for screen readers, but from Google Search perspective, it doesn't matter if you're using them out of order.” Checked 11 December 2026.
