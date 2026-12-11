# No og:image

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `og-image` · **Area** Social · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **No og:image**
>
> Shared links show without a picture.
>
> **Fix:** Add an og:image of at least 1200×630 px.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has no `<meta property="og:image">` with a value.

When someone shares the page on social media or in a chat app, the preview then shows without a picture, or with whatever image the app picks.

## How to fix it

Add an image that represents the page, with its full address and size:

```html
<meta property="og:image" content="https://www.example.com/images/chain-guide-1200x630.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
```

At least 1200 by 630 pixels shows well on high-resolution screens. Most CMSs and SEO plugins set it from the page's featured image.

## Sources

- The Open Graph protocol, [The Open Graph protocol](https://ogp.me/): “og:image - An image URL which should represent your object within the graph.” Checked 11 December 2026.
- Meta for Developers, [Images in Link Shares](https://developers.facebook.com/documentation/sharing/webmasters/images): “Use images that are at least 1200 x 630 pixels for the best display on high resolution devices.” Checked 11 December 2026.
