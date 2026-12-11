# Images over your file-size limit

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-heavy` · **Area** Images · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 image over 100 KB**
>
> Heavy images slow the page, especially on mobile.
>
> **Fix:** Compress them and serve WebP or AVIF in the size they are shown.

<!-- /generated -->

## When Needle shows it

Needle shows this finding for each content image whose file is larger than your limit: 100 KB unless you set another one in Settings, under Image checks. The size is the file as it came over the network, from the browser's own resource timing.

The browser doesn't report the size of every image, often not for images on another domain. Those are listed as unknown in the Images card until you use "Measure them" there.

## How to fix it

- Serve the image in the size it is shown, with a `srcset` for larger screens, instead of one large file for every screen.
- Use WebP or AVIF, and compress photos: most can lose much of their size without a visible change.
- Many CMSs and CDNs can do both for you.

## Sources

- Google Search Central, [Google image SEO best practices](https://developers.google.com/search/docs/appearance/google-images): “images are often the largest contributor to overall page size, which can make pages slow and expensive to load.” Checked 11 December 2026.
- Needle's own rule: 100 KB is Needle's default limit and you can change it in Settings. Google sets no file size limit for images, which is why the finding is low.
