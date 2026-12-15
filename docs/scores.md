# How the scores are computed

On-page opens with the indexing verdict and a checklist score out of 100. The AI tab has an AI readiness score out of 100. This page says how each is made, from Needle's code.

The checks and their weights are Needle's own judgement, and so are the costs in the AI readiness score: no Google, Bing or AI vendor documentation gives them. Neither score predicts rankings or AI answers. As the popup says: "A checklist score for this page, not a ranking prediction."

## The indexing verdict

The verdict says whether Google can index this address. Its symbol and colour show the level, its words the main reason, and the reasons under it say what Needle found and how to fix it.

- ✓ "Indexable": Needle found nothing that keeps the page out.
- ! A warning: "Redirected" (the address redirects, or a refresh moves on at once), "Canonical points elsewhere", or "Not verified": the server check failed, or the server sent Needle's check a bot check (such as Cloudflare's challenge), a 429 (slow down) or a 503 (unavailable for now) instead of the page. The status, redirects and `X-Robots-Tag` are then unknown, and so is what crawlers get ([The page answers with an HTTP error](findings/http-error.md)). A warning can also keep the words "Indexable", with its reason listed: several canonical URLs, a canonical outside `<head>`, or a robots.txt that answers with a server error or 429.
- ✗ "Not indexable" (any other HTTP status of 400 or higher, or noindex in the robots meta tag, the `X-Robots-Tag` header or the HTML the server sends, or an unavailable_after date that has passed) or "Blocked from crawling" (robots.txt blocks Googlebot from this page).

While the server check is still running, the verdict reads "Checking the server…". Noindex in the robots meta tag, or an unavailable_after date there that has passed, already reads "Not indexable"; a warning found on the page itself, such as a canonical that points elsewhere, reads "Check the details". A page without a canonical gets a note under the verdict, not a warning: Google says a canonical is optional.

## The checklist score

The score adds up the checks below, each with its weight. Under the verdict, "What the score is missing" lists each check that doesn't score full marks, with its own score in percent. While the server check runs, the score waits, and the list says which checks wait for it.

<!-- generated:weights (node tools/docs.mjs) -->

| Check | Weight | Share of the score |
|---|---|---|
| Indexability | 25 | 23.1% |
| Canonical | 5 | 4.6% |
| Technical basics | 8 | 7.4% |
| H1 structure | 8 | 7.4% |
| Heading hierarchy | 6 | 5.6% |
| Content depth | 10 | 9.3% |
| Images | 10 | 9.3% |
| Schema markup | 10 | 9.3% |
| Title length | 8 | 7.4% |
| Description length | 8 | 7.4% |
| OG / social tags | 5 | 4.6% |
| Hreflang | 5 | 4.6% |

The weights add up to 108. Each check scores from 0 to 1. The score is the sum of each check's score times its weight, divided by 108: a number out of 100, rounded to a whole number.

<!-- /generated -->

The downloaded report also gives the score a grade and a few words: grade A from 85, B from 70, C from 55, D from 40 and F below 40; "looking good" from 85, "room to improve" from 55 and "needs attention" below 55.

## The checks

- **Indexability:** the indexing verdict above. Full marks with ✓, half with !, none with ✗.
- **Canonical:** full marks when the page names a canonical, in a `<link rel="canonical">` tag or in the HTTP `Link` header, wherever it points; none without one. Where it points is judged by the verdict.
- **Technical basics:** starts at full marks. It loses half without a viewport meta tag, half when the page ends on an `http://` address, and 0.3 when the page loads files over `http://`.
- **H1 structure:** full marks with exactly one visible H1, 0.7 with more than one, half when the only H1 is hidden, none without an H1. Hidden headings don't count.
- **Heading hierarchy:** full marks when no visible heading skips a level (an H2 followed by an H4), half with one or two skips, none with three or more.
- **Content depth:** full marks with 150 words or more of main content, half with 50 to 149, none with fewer. A language chooser (a page that is its own `x-default` and links to the language versions) gets full marks: it is short on purpose. Google says length alone doesn't matter for ranking, so this only asks for more than a thin page, as the finding [Little main content](findings/thin.md) does.
- **Images:** the content images the Images card lists. Starts at full marks and loses the share of images without an `alt` attribute (at most half; an empty `alt` for a decoration is fine), a quarter for each image that doesn't load (at most half), 0.1 for each image over your file-size limit in Settings (at most 0.3), and 0.2 when an image near the top of the page is lazy-loaded.
- **Schema markup:** the share of JSON-LD blocks without an error. A page with no JSON-LD gets full marks when it has microdata or RDFa (Needle lists their types but doesn't check their properties), none otherwise.
- **Title length:** full marks when the title fits in a Google result, half when it is too long or too short, none without a title. Measured in pixels when Needle can measure the width, otherwise in characters, as for [the title findings](findings/title-long.md).
- **Description length:** the same for the meta description ([the description findings](findings/desc-long.md)).
- **OG / social tags:** full marks with both `og:title` and `og:image`, half with one of them, none without.
- **Hreflang:** full marks without hreflang (a site in one language needs none) or with hreflang that is right, 0.7 with warnings, none with errors ([the hreflang finding](findings/hreflang.md)).

## The AI readiness score

<!-- generated:ai-score (node tools/docs.mjs) -->

> Each blocked AI answer bot costs 10 points, each missing trust signal 5 and each missing quotable structure 4 (data tables don't count). Blocking training bots doesn't affect answers.

The score starts at 100 and goes no lower than 0. Its tag in the AI tab shows the level with a symbol:

| Score | Symbol |
|---|---|
| 80 to 100 | ✓ |
| 50 to 79 | ! |
| 0 to 49 | ✗ |

<!-- /generated -->

What each cost counts:

- **A blocked AI answer bot:** an AI bot that finds pages for answers (not one that only collects training data) and that robots.txt blocks from this page. See [robots.txt blocks AI answer bots](findings/ai-blocked.md).
- **A missing trust signal:** a row of the AI tab's "Trust signals (E-E-A-T)" that isn't met. A row shown as information, such as a byline on a page that isn't an article, doesn't count.
- **A missing quotable structure:** a row of the AI tab's "Easy to quote" that isn't met. Data tables are shown but don't count.

When robots.txt couldn't be read, or some bots couldn't be checked in time, the score's tag has no symbol and says so: the score doesn't count those bots. llms.txt and FAQ structured data are not part of the score.

## Sources

- Google Search Central, [Search Engine Optimization (SEO) Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide): "The length of the content alone doesn't matter for ranking purposes (there's no magical word count target, minimum or maximum, though you probably want to have at least one word)." Checked 12 December 2026.
- Google Search Central, [Optimizing your website for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): "You don't need to create new machine readable files, AI text files, markup, or Markdown to appear in Google Search (including its generative AI capabilities), as Google Search itself doesn't use them." Checked 12 December 2026.
- Google Search Central, [Optimizing your website for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): "Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add." Checked 12 December 2026.
- Needle's own rule: the checks of both scores, their weights and costs, and where the levels begin. They say how much of what Needle can see is in order, nothing more.
