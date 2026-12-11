# Images that don't match your size rule

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-rule` · **Area** Images · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*One image, an exact size rule*

> **1 image doesn't match your size rule**
>
> Your rule in Settings: exactly 1200×630.
>
> **Fix:** Export them in the expected size or shape.

*Several images, a shape rule*

> **2 images don't match your size rule**
>
> Your rule in Settings: the shape of 1200×630.
>
> **Fix:** Export them in the expected size or shape.

<!-- /generated -->

## When Needle shows it

This finding only appears when you have set a size rule in Settings, under Image checks: a width and a height, and either "Same shape (aspect ratio)" or "Exact size". Needle then shows it for each content image that doesn't match.

- Same shape: the file's proportions may differ by at most 2% from the rule's.
- Exact size: the file must be exactly that size. With a `srcset`, Needle checks the largest file the page offers.

Images whose size can't be known yet, such as lazy images that haven't loaded, aren't judged. The rule is about content images; for the image that social media show, see [No og:image](og-image.md).

## How to fix it

Export the images in the size or shape your site expects, or change the rule in Settings if the site's templates have changed.

## Sources

- Needle's own rule: the size rule is your own, set in Settings for your site's templates. No search engine requires a size for content images. The margin of 2% for the same shape is Needle's own.
