# No title

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `title-missing` · **Area** Content · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it:

> **No `<title>`**
>
> The title is the blue link in search results.
>
> **Fix:** Write a unique title of about 50–60 characters with the main topic first.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has no `<title>` element, or one without text.

Google then builds the title link in its results from other text on the page, such as the main heading, and the browser tab shows the address instead of a name. When the page has a title, Needle checks its length instead: see [Title may be cut off](title-long.md) and [Title is short](title-short.md).

## How to fix it

Add a `<title>` in `<head>` that says what this page offers, with the main topic first:

```html
<title>Repairing a bicycle chain: a guide for beginners | Example Shop</title>
```

Give every page its own title. About 50 to 60 characters fits a desktop result; in a CMS, the SEO title field of the page usually sets it.

## Sources

- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link): “Make sure every page on your site has a title specified in the `<title>` element.” Checked 11 December 2026.
- Google Search Central, [Search Engine Optimization (SEO) Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide): “There are a few sources that Google uses to generate this title link, including the words inside the `<title>` element (also called the title text) and other headings on the page.” Checked 11 December 2026.
