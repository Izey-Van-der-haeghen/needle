# Images lazy-loaded above the fold

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-lazy-top` · **Area** Images · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **1 image lazy-loaded above the fold**
>
> The first visible image loads late, which slows Largest Contentful Paint.
>
> **Fix:** Remove loading="lazy" from images in the first screen.

<!-- /generated -->

## When Needle shows it

Needle shows this finding for each content image that is lazy-loaded and sits in the first screen of the page. Lazy means `loading="lazy"` or an attribute a lazy-load script uses, such as `data-src` or `data-srcset`. The first screen is the height of your browser window from the top of the page, whatever you have scrolled.

A lazy image waits until the browser has worked out the layout, so the first image a visitor sees arrives later. When it is the largest element on screen, that slows Largest Contentful Paint.

## How to fix it

Remove `loading="lazy"` (or the lazy-load class or attribute) from images in the first screen; keep it for images further down. For the main image, `fetchpriority="high"` can make it load sooner:

```html
<img src="hero.jpg" alt="…" width="1200" height="630" fetchpriority="high">
```

## Sources

- web.dev, [Browser-level image lazy loading for the web](https://web.dev/articles/browser-level-image-lazy-loading): “Don't lazy-load images that are likely to be in-viewport when the page loads, especially LCP images.” Checked 11 December 2026.
