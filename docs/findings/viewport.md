# No viewport meta tag

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `viewport` · **Area** Technical · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **No viewport meta tag**
>
> Without it the page isn't mobile-friendly, and Google indexes the mobile version.
>
> **Fix:** Add `<meta name="viewport" content="width=device-width, initial-scale=1">`.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has no `<meta name="viewport">` tag with a value.

Without it, a phone shows the page as a shrunken desktop page that visitors have to zoom. Google indexes the mobile version of a page, as its smartphone crawler sees it.

## How to fix it

Add this line to `<head>`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

Then check the page on a phone, or in the device mode of your browser's developer tools: text should be readable without zooming, and nothing should scroll sideways.

## Sources

- web.dev, [Responsive web design basics](https://web.dev/articles/responsive-web-design-basics): “Pages optimized for a variety of devices must include a meta viewport tag in the head of the document.” Checked 11 December 2026.
- Google Search Central, [Mobile site and mobile-first indexing best practices](https://developers.google.com/search/docs/crawling-indexing/mobile/mobile-sites-mobile-first-indexing): “Google uses the mobile version of a site's content, crawled with the smartphone agent, for indexing and ranking.” Checked 11 December 2026.
