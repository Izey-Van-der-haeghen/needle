# Meta description is short

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `desc-short` · **Area** Content · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Measured in pixels*

> **Meta description is short in Google results (90 px)**
>
> Short descriptions are often replaced by Google.
>
> **Fix:** Expand it to about 120–155 characters.

*Counted in characters, when the width can't be measured*

> **Meta description is only 12 characters**
>
> Short descriptions are often replaced by Google.
>
> **Fix:** Expand it to about 120–155 characters.

<!-- /generated -->

## When Needle shows it

Needle measures the meta description as Google shows it on a desktop: in 14 px Arial. It shows this finding when the description is narrower than 460 pixels, half the width Needle takes as ideal (920 pixels). When the width can't be measured, it counts characters instead and shows the finding below 70 characters.

A very short description says little about the page, so Google is more likely to write its own snippet from the page text. For a description that is too long, see [Meta description may be cut off](desc-long.md).

## How to fix it

Expand it to about 120 to 155 characters: say what the page offers, for whom, and what makes it worth the click.

## Sources

- Google Search Central, [Control your snippets in search results](https://developers.google.com/search/docs/appearance/snippet): “A meta description tag generally informs and interests users with a short, relevant summary of what a particular page is about.” Checked 11 December 2026.
- Needle's own rule: the 460 pixel width (half of 920 pixels in 14 px Arial), and 70 characters when the width can't be measured, are Needle's own line. Google sets no minimum.
