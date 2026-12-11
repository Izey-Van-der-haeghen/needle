# Images shown larger than the file

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-blurry` · **Area** Images · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 image shown larger than the file**
>
> They look blurry.
>
> **Fix:** Use a larger file, or a srcset with larger versions.

<!-- /generated -->

## When Needle shows it

Needle compares each content image's file width with the width it is shown at on the page, in CSS pixels. It shows this finding when the image is shown more than 5% wider than its file: the browser stretches it. With a `srcset`, Needle uses the file the browser picked. SVG images and lazy images that haven't loaded yet aren't judged.

The check is at your current window size, so a narrow window can hide a problem a wide screen has.

## How to fix it

Use a larger file, or add a `srcset` with larger versions so each screen gets a file that fills the box:

```html
<img src="photo-800.jpg" srcset="photo-800.jpg 800w, photo-1600.jpg 1600w" sizes="(min-width: 900px) 800px, 100vw" alt="…" width="800" height="533">
```

## Sources

- Google Search Central, [Google image SEO best practices](https://developers.google.com/search/docs/appearance/google-images): “High-quality photos appeal to users more than blurry, unclear images.” Checked 11 December 2026.
- web.dev, [Responsive images](https://web.dev/learn/design/responsive-images): “Images with lower pixel densities can look fuzzy.” Checked 11 December 2026.
- Needle's own rule: the 5% margin is Needle's own, so that rounding doesn't count as stretching.
