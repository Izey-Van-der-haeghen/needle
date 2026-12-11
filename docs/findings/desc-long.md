# Meta description may be cut off

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `desc-long` · **Area** Content · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Measured in pixels*

> **Meta description may be cut off in Google results (1200 px)**
>
> Google cuts long descriptions to fit the screen. Needle measures them against about 990 pixels (160 characters when the width can't be measured), about what a desktop result shows.
>
> **Fix:** Put the key message in the first 120 characters.

*Counted in characters, when the width can't be measured*

> **Meta description is 200 characters and may be cut off**
>
> Google cuts long descriptions to fit the screen. Needle measures them against about 990 pixels (160 characters when the width can't be measured), about what a desktop result shows.
>
> **Fix:** Put the key message in the first 120 characters.

<!-- /generated -->

## When Needle shows it

Needle measures the meta description as Google shows it on a desktop: in 14 px Arial. It shows this finding when the description is wider than 990 pixels, about two lines of a desktop result. When the width can't be measured, it counts characters instead and shows the finding above 160 characters.

Google may still show the whole description on some screens, or use other text from the page instead. Needle's line is an estimate; Google doesn't publish one. For a description that is too short, see [Meta description is short](desc-short.md).

## How to fix it

- Put the key message in the first 120 characters, so a cut doesn't hide it.
- Remove repetition and lists of keywords.

## Sources

- Google Search Central, [Control your snippets in search results](https://developers.google.com/search/docs/appearance/snippet): “There's no limit on how long a meta description can be, but the snippet is truncated in Google Search results as needed, typically to fit the device width.” Checked 11 December 2026.
- Needle's own rule: the 990 pixel width in 14 px Arial, and 160 characters when the width can't be measured, are Needle's estimate of a desktop result. Google publishes no number.
