# Several H1 headings

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `h1-multiple` · **Area** Content · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **2 H1 headings**
>
> Several H1s blur what the page is mainly about.
>
> **Fix:** Keep one H1 and make the others H2.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has two or more visible `<h1>` elements. Hidden ones don't count here. The finding lists them, and Needle can mark them on the page.

Google says there is no ideal number of headings, and HTML allows several H1s. Needle shows this as a low finding because a page with several main headings makes it harder for readers, and for anyone who reads the outline, to see what the page is mainly about.

## How to fix it

Keep one H1 with the page's main topic, and make the others H2 (or lower, to fit the outline). A logo or a site name marked up as H1 in the header is the most common extra one.

## Sources

- Google Search Central, [Search Engine Optimization (SEO) Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide): “There's also no magical, ideal amount of headings a given page should have.” Checked 11 December 2026.
- W3C WAI, [Headings](https://www.w3.org/WAI/tutorials/page-structure/headings/): “The most important heading has the rank 1 (`<h1>`), the least important heading rank 6 (`<h6>`).” Checked 11 December 2026.
- Needle's own rule: one visible H1 per page is Needle's advice for a clear outline. Neither Google nor HTML requires it, which is why the finding is low.
