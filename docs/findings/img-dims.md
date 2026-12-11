# Images without width and height

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-dims` · **Area** Images · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 image without width and height**
>
> The browser can't reserve space, so the layout jumps (CLS).
>
> **Fix:** Add width and height attributes with the image's real proportions.

<!-- /generated -->

## When Needle shows it

Needle shows this finding for each content image without both a `width` and a `height` attribute, unless the space is reserved another way: a `<source>` in its `<picture>` with both, a CSS `aspect-ratio`, or a width and height in its inline style. A width and height set in a stylesheet can't be told apart from the computed size, so Needle doesn't count them.

Without a size the browser can't reserve room for the image before it loads, so the text below jumps when it arrives (Cumulative Layout Shift).

## How to fix it

Add `width` and `height` with the image's real size in pixels, or at least its proportions; CSS can still make it responsive:

```html
<img src="photo.jpg" alt="…" width="1200" height="800">
```

```css
img { max-width: 100%; height: auto; }
```

## Sources

- web.dev, [Optimize Cumulative Layout Shift](https://web.dev/articles/optimize-cls): “Always include width and height size attributes on your images and video elements. Alternatively, reserve the required space with CSS aspect-ratio or similar.” Checked 11 December 2026.
- web.dev, [Browser-level image lazy loading for the web](https://web.dev/articles/browser-level-image-lazy-loading): “To let the browser reserve enough space on a page for images, and avoid disruptive layout shifts, we recommend adding width and height attributes to all `<img>` tags.” Checked 11 December 2026.
