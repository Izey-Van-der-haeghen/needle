# Title is short in results

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `title-short` · **Area** Content · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Measured in pixels*

> **Title is short in Google results (60 px)**
>
> A short title leaves room unused to say what the page offers.
>
> **Fix:** Add the topic and what makes the page useful.

*Counted in characters, when the width can't be measured*

> **Title is only 5 characters**
>
> A short title leaves room unused to say what the page offers.
>
> **Fix:** Add the topic and what makes the page useful.

<!-- /generated -->

## When Needle shows it

Needle measures the title as Google shows it on a desktop: in 20 px Arial. It shows this finding when the title is narrower than 290 pixels, half the width Needle takes as ideal (580 pixels). When the width can't be measured, it counts characters instead and shows the finding below 30 characters.

A short title isn't an error. A title such as "Home" or "Products" just leaves unused room to say what the page offers and why someone would choose it. For a title that is too long, see [Title may be cut off](title-long.md).

## How to fix it

Add the topic and what makes the page useful. For example, instead of `<title>Services</title>`:

```html
<title>Bicycle repair and servicing in Ghent | Example Shop</title>
```

## Sources

- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link): “Write descriptive and concise text for your `<title>` elements. Avoid vague descriptors like "Home" for your home page, or "Profile" for a specific person's profile.” Checked 11 December 2026.
- Needle's own rule: the 290 pixel width (half of 580 pixels in 20 px Arial), and 30 characters when the width can't be measured, are Needle's own line. Google sets no minimum.
