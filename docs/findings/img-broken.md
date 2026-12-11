# Images that don't load

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-broken` · **Area** Images · **Severity** High · **Left out on noindex pages** No

As Needle shows it, case by case:

*One image*

> **1 image doesn't load**
>
> Broken images look careless and can't be found in image search.
>
> **Fix:** Fix the file path or remove the image.

*Several images*

> **2 images don't load**
>
> Broken images look careless and can't be found in image search.
>
> **Fix:** Fix the file path or remove the image.

<!-- /generated -->

## When Needle shows it

Needle looks at the content images on the page: not those in the header, menu, footer or sidebar, not CSS backgrounds or SVG icons, and only images of at least 200 by 200 pixels. It shows this finding for each one that finished loading without any pixels: the browser tried and the file didn't come. A data: image and a lazy-load placeholder that is still waiting don't count.

The finding lists the files, and Needle can mark them on the page. Small images and images in the header or footer aren't checked here.

## How to fix it

1. Open the image address from the finding in a new tab to see what the server answers.
2. Fix the path, upload the missing file, or remove the image from the page.
3. If the file is on another domain, check that it is still there and that the site allows it to be shown elsewhere.

## Sources

- Google Search Central, [Google image SEO best practices](https://developers.google.com/search/docs/appearance/google-images): “Google can find images in src attribute of `<img>` element (even when it's a child of other elements, such as the `<picture>` element).” Checked 11 December 2026.
- Needle's own rule: an image that loads without pixels is reported as broken, because readers then see a gap or an icon instead. No search engine documents a rule for broken images on a page. The line of 200 by 200 pixels for a content image is Needle's own too.
