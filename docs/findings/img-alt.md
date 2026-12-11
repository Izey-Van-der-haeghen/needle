# Images without an alt attribute

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-alt` · **Area** Images · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **2 images without an alt attribute**
>
> Screen readers and image search rely on alt text.
>
> **Fix:** Describe each image in a short alt text; use alt="" for pure decoration.

<!-- /generated -->

## When Needle shows it

Needle looks at the content images on the page (not in the header, menu, footer or sidebar, at least 200 by 200 pixels) and shows this finding for each image without an `alt` attribute. An empty `alt=""` is fine: it says the image is decoration.

Without `alt`, a screen reader may read out the file name instead, and image search has less text to understand the image.

## How to fix it

Describe what the image shows, in a short sentence that fits the page:

```html
<img src="chain-tool.jpg" alt="A chain tool pushing a pin out of a bicycle chain" width="1200" height="800">
```

Use `alt=""` for images that are only decoration. In a CMS, the "alternative text" field of the media library sets it.

## Sources

- Google Search Central, [Google image SEO best practices](https://developers.google.com/search/docs/appearance/google-images): “The most important attribute when it comes to providing more metadata for an image is the alt text (text that describes an image), which also improves accessibility for people who can't see images on web pages, including users who use screen readers or have low-bandwidth connections.” Checked 11 December 2026.
- Needle's own rule: only content images are checked: at least 200 by 200 pixels, and not in the header, menu, footer or sidebar. That line is Needle's own; no search engine sets one.
