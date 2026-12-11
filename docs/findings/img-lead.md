# Main image for large Discover previews

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `img-lead` · **Area** Images · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*A narrow main image, large previews allowed*

> **Main image is only 800 px wide**
>
> Google recommends at least 1200 px for large previews in Discover.
>
> **Fix:** Use a main image of at least 1200 px wide.

*A narrow main image, large previews not allowed*

> **Main image is only 800 px wide**
>
> Google recommends at least 1200 px for large previews in Discover.
>
> **Fix:** Use a main image of at least 1200 px wide, and allow large previews with max-image-preview:large in the robots meta tag.

*Large previews limited by the page*

> **Large image previews aren't turned on**
>
> Discover shows a large image only with max-image-preview:large (or AMP). This page sets max-image-preview:standard.
>
> **Fix:** If you want large previews in Discover, add `<meta name="robots" content="max-image-preview:large">`.

*Large previews not turned on*

> **Large image previews aren't turned on**
>
> Discover shows a large image only with max-image-preview:large (or AMP). This page doesn't set it.
>
> **Fix:** If you want large previews in Discover, add `<meta name="robots" content="max-image-preview:large">`.

<!-- /generated -->

## When Needle shows it

Not written yet. <!-- TODO: the exact condition, what Needle can't see, and the findings next to it. -->

## How to fix it

Not written yet. <!-- TODO: the steps, with an example. -->

## Sources

Not written yet. <!-- TODO: one bullet per source: the page title as a link, a quote word for word and "Checked D Month YYYY"; or "No official source: this is Needle's own rule, because …". -->
