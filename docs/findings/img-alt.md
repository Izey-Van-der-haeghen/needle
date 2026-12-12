# Images without an alt attribute

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-alt` · **Area** Images · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*images on their own*

> **2 images without an alt attribute**
>
> Screen readers and image search rely on alt text.
>
> **Fix:** Describe each image in a short alt text; use alt="" for pure decoration.

*an image that is all a link or button holds*

> **2 images without an alt attribute**
>
> Screen readers and image search rely on alt text.
>
> **Fix:** Describe each image in a short alt text; use alt="" for pure decoration. An image in a link or button with no text needs an alt that says where the link goes or what the button does, never alt="".

*several images that are all a link or button holds*

> **2 images without an alt attribute**
>
> Screen readers and image search rely on alt text.
>
> **Fix:** Describe each image in a short alt text; use alt="" for pure decoration. An image in a link or button with no text needs an alt that says where the link goes or what the button does, never alt="". When a link or button holds several images, one such alt is enough and the others can be alt="".

<!-- /generated -->

## When Needle shows it

Needle looks at the content images on the page (not in the header, menu, footer or sidebar, at least 200 by 200 pixels) and shows this finding for each image without an `alt` attribute. An empty `alt=""` is fine: it says the image is decoration.

Without `alt`, a screen reader may read out the file name instead, and image search has less text to understand the image.

An image that is the only content of a link or button with no text gives that link or button its name. Needle marks such an image in the list ("in a link to … with no text", "in a button with no text"), and the fix then says it needs an alt text: an empty `alt=""` would leave the link or button without a name, which [Links without text](a11y-link-name.md) or [Buttons without a name](a11y-button-name.md) would then report. When a link or button holds several such images, Needle marks each as "one of several images in …": together their alt texts are its name, so one alt that says where the link goes or what the button does is enough, and the others can be `alt=""`. When all the link or button holds is content images without `alt`, it is counted once, here.

## How to fix it

Describe what the image shows, in a short sentence that fits the page:

```html
<img src="chain-tool.jpg" alt="A chain tool pushing a pin out of a bicycle chain" width="1200" height="800">
```

Use `alt=""` for images that are only decoration, never for an image that is the only content of a link or button. There, the alt text says where the link goes or what the button does:

```html
<a href="/bikes/"><img src="bikes-category.jpg" alt="Bikes"></a>
```

When the link or button holds several images, one such alt is enough:

```html
<a href="/bikes/"><img src="bikes-front.jpg" alt="Bikes"><img src="bikes-side.jpg" alt=""></a>
```

In a CMS, the "alternative text" field of the media library sets it.

## Sources

- Google Search Central, [Google image SEO best practices](https://developers.google.com/search/docs/appearance/google-images): “The most important attribute when it comes to providing more metadata for an image is the alt text (text that describes an image), which also improves accessibility for people who can't see images on web pages, including users who use screen readers or have low-bandwidth connections.” Checked 11 December 2026.
- HTML Standard, [Embedded content: images](https://html.spec.whatwg.org/multipage/images.html): “When an a element that creates a hyperlink, or a button element, has no textual content but contains one or more images, the alt attributes must contain text that together convey the purpose of the link or button.” Checked 12 December 2026.
- Needle's own rule: only content images are checked: at least 200 by 200 pixels, and not in the header, menu, footer or sidebar. That line is Needle's own; no search engine sets one.
