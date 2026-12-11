# Title may be cut off in results

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `title-long` · **Area** Content · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Measured in pixels*

> **Title may be cut off in Google results (720 px)**
>
> Google cuts long titles to fit the screen. Needle measures them against about 600 pixels, the width of a desktop result.
>
> **Fix:** Shorten it, with the most important words first.

*Counted in characters, when the width can't be measured*

> **Title is 80 characters and may be cut off**
>
> Google cuts long titles to fit the screen. Needle measures them against about 600 pixels, the width of a desktop result.
>
> **Fix:** Shorten it, with the most important words first.

<!-- /generated -->

## When Needle shows it

Needle measures the title as Google shows it on a desktop: in 20 px Arial. It shows this finding when the title is wider than 600 pixels. When the width can't be measured, it counts characters instead and shows the finding above 60 characters. The title of the finding gives the measured width or the count.

Google's limit depends on the screen, and a phone shows a different width, so a title just over the line may still fit. Needle's line is about what a desktop result shows; Google doesn't publish one.

## How to fix it

- Put the words that say what the page offers first, so a cut doesn't hide them.
- Remove what adds nothing: repeated keywords, a long slogan, or the site name twice.
- Keep the site name short and at the end, or leave it out where Google already shows it.

## Sources

- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link): “While there's no limit on how long a `<title>` element can be, the title link is truncated in Google Search results as needed, typically to fit the device width.” Checked 11 December 2026.
- Needle's own rule: the 600 pixel width in 20 px Arial, and 60 characters when the width can't be measured, are Needle's estimate of a desktop result. Google publishes no number.
