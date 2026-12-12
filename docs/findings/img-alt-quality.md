# Alt texts that don't describe the image

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-alt-quality` · **Area** Images · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 alt text doesn't describe the image**
>
> A file name or a placeholder word tells screen reader users nothing about the image. Google also reads alt text to understand images.
>
> **Fix:** Say what the image shows or does, in a few words. Use alt="" for pure decoration, never for an image that is all a link or button holds.

<!-- /generated -->

## When Needle shows it

Needle looks at the content images on the page (not in the header, menu, footer or sidebar, at least 200 by 200 pixels) that have alt text, and shows this finding for each alt text that is:

- **a file name:** one word ending in an image extension (`IMG_4512.jpg`) or the image's whole file name, one word that looks like a camera or CMS file name (`DSC_0042`, `1200x630`), or the file's own name with its hyphens or underscores (`hero-banner-2` for `hero-banner-2.jpg`; with hyphens, only when written exactly as in the file name);
- **a placeholder word:** the whole alt is a word such as image, photo, picture, graphic, spacer, placeholder, untitled, thumbnail or featured image, in English, Dutch, French or German, or such a word with a number ("picture 1").

A one-word alt that happens to match the file name ("Antwerpen" for `antwerpen.jpg`) is a fine description and isn't flagged, and so is a name written with its hyphen ("Mercedes-Benz" for `mercedes-benz.jpg`). A sentence that mentions a file ("Download the map as map.png") isn't a file name. A missing alt is [Images without an alt attribute](img-alt.md); an empty `alt=""` marks decoration and is fine.

Two things are notes on the Accessibility basics card, never this finding:

- an alt text that starts with "image of" or "photo of": it still describes the image;
- the same alt text on three or more different images: each may need its own.

## How to fix it

Say what the image shows or does, in a few words that fit the page:

Before:

```html
<img src="IMG_4512.jpg" alt="IMG_4512.jpg">
```

After:

```html
<img src="IMG_4512.jpg" alt="A mechanic truing a wheel in the workshop">
```

Use `alt=""` for pure decoration, never for an image that is all a link or button holds: there, the alt text is its name and says where the link goes or what the button does. Many CMSs fill the alt text with the file name on upload: change it in the media library, or turn that setting off.

## Sources

- HTML Standard, [Embedded content: images](https://html.spec.whatwg.org/multipage/images.html): “Markup generators should generally avoid using the image's own filename as the alternative text.” Checked 12 December 2026.
- HTML Standard, [Embedded content: images](https://html.spec.whatwg.org/multipage/images.html): “Except where otherwise specified, the alt attribute must be specified and its value must not be empty; the value must be an appropriate replacement for the image.” Checked 12 December 2026.
- Google Search Central, [Google image SEO best practices](https://developers.google.com/search/docs/appearance/google-images): “Google uses alt text along with computer vision algorithms and the contents of the page to understand the subject matter of the image.” Checked 12 December 2026.
- web.dev, [Images](https://web.dev/learn/accessibility/images), for the "image of" note: “Avoid using words like "image of" or "photo of" in the description, as the screen reader will identify these file types for you.” Checked 12 December 2026.
- Needle's own rule: the list of placeholder words, and what looks like a file name. No standard gives a list.
