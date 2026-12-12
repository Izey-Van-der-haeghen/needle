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

This finding is only for articles: pages with `og:type` "article", or with Article, BlogPosting or NewsArticle (or a subtype) in their JSON-LD. A forum or social media post (DiscussionForumPosting, SocialMediaPosting) isn't an article. Needle takes the main image: the largest content image in the first screen, or among the first three images when none is in the first screen. It then shows one of two findings:

- **Main image is only … px wide** when neither the image nor a larger file in its `srcset` is at least 1200 pixels wide, and no `og:image` with a declared width (`og:image:width`) of at least 1200 is there to stand in.
- **Large image previews aren't turned on** when the image is wide enough, but the robots meta tag or X-Robots-Tag doesn't allow large previews with `max-image-preview:large`. An AMP page without a `max-image-preview` setting counts as allowed.

Discover is the part of Google Search that shows people content related to their interests; these are Google's recommendations for images there. Meeting them makes a page eligible for a large image, not sure to get one.

## How to fix it

- Use a main image of at least 1200 pixels wide, or offer one in the `srcset`, and name it in `og:image`.
- Allow large previews in `<head>`:

```html
<meta name="robots" content="max-image-preview:large">
```

## Sources

- Google Search Central, [Discover and your website](https://developers.google.com/search/docs/appearance/google-discover): “At least 1200 px wide” Checked 11 December 2026.
- Google Search Central, [Discover and your website](https://developers.google.com/search/docs/appearance/google-discover): “Enabled by the max-image-preview:large setting, or by using AMP” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag): “large: A larger image preview, up to the width of the viewport, may be shown.” Checked 11 December 2026.
- Google Search Central, [Discover and your website](https://developers.google.com/search/docs/appearance/google-discover): “Discover is a part of Google Search that shows people content related to their interests, based on their Web and App Activity.” Checked 11 December 2026.
- Google Search Central, [Discussion forum (DiscussionForumPosting) structured data](https://developers.google.com/search/docs/appearance/structured-data/discussion-forum): “Discussion forum markup is designed for any forum-style site where people collectively share first-hand perspectives.” Checked 12 December 2026.
