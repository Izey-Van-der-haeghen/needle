# Snippets are limited

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `nosnippet` · **Area** AI search · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it:

> **Snippets are limited**
>
> "nosnippet" also limits what AI Overviews may quote.
>
> **Fix:** Remove the limit if you want this page quoted.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the robots meta tag or X-Robots-Tag header, for all crawlers or for googlebot, says `nosnippet` or `max-snippet` with a number from 0 to 99. A rule only for another crawler doesn't count, and neither does `data-nosnippet` on part of the page.

Besides the snippet under the title link, these rules limit what Google's AI Overviews and AI Mode may use from the page.

## How to fix it

- If you want the page quoted, remove `nosnippet`, or raise `max-snippet` (`-1` means no limit).
- To keep only one part out of snippets, put `data-nosnippet` on that `<span>`, `<div>` or `<section>` instead of limiting the whole page.

## Sources

- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), on nosnippet: “will also prevent the content from being used as a direct input for AI Overviews and AI Mode.” Checked 11 December 2026.
- Google Search Central, [Robots meta tag, data-nosnippet, and X-Robots-Tag specifications](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag), on max-snippet: “will also limit how much of the content may be used as a direct input for AI Overviews and AI Mode.” Checked 11 December 2026.
- Needle's own rule: a max-snippet under 100 characters counts as a limit worth reporting; a higher number doesn't. Google sets no such line.
