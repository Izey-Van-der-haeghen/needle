# Dates that disagree or lie in the future

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `dates-conflict` · **Area** Structured data · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*One problem: the date the page shows is neither date in its structured data*

> **1 problem with the page's dates**
>
> Google estimates a page's date from several signals. It asks that the dates in structured data match the ones the page shows, and that none is in the future.
>
> **Fix:** Make the published and modified dates the same everywhere: on the page, in the structured data and in the article: meta tags.

*Several problems: article:published\_time and datePublished differ, and datePublished lies in the future*

> **2 problems with the page's dates**
>
> Google estimates a page's date from several signals. It asks that the dates in structured data match the ones the page shows, and that none is in the future.
>
> **Fix:** Make the published and modified dates the same everywhere: on the page, in the structured data and in the article: meta tags.

<!-- /generated -->

## When Needle shows it

Needle reads a page's published and modified dates from three places:

- the dates the page shows at the top of its content: `<time datetime>` elements and `itemprop="datePublished"` or `itemprop="dateModified"` values, up to three;
- the page's own node in its structured data: its Article (or BlogPosting, NewsArticle …), else its WebPage, at the top level or as the `mainEntity` of one. A comment's, review's or cited work's date is never the page's;
- the `article:published_time` and `article:modified_time` meta tags.

It compares them by the day as written, allowing one day for time zones. On article pages only, it shows this finding, with one example per problem, when:

- a date the page shows is two days or more from every date in the structured data and the meta tags (the crosshair shows that date on the page). A date labelled "Updated" is compared only when the structured data or the meta tags give a modified date, and one labelled "Published" only when they give a published date. Needle reads these labels in English, Dutch, French and German, such as "Last update", "Gewijzigd op", "Modifié le" or "Geändert am"; a date with another label, or none, is compared with every date;
- `article:published_time` and `datePublished`, or `article:modified_time` and `dateModified`, are two days or more apart;
- a date in the structured data or the meta tags is two days or more after today.

Needle can't see a date written only as text, such as "3 November 2026" without a `<time>` element: it doesn't guess the order of day and month or the language. It leaves out dates that are hidden, in the site's header, a menu, a sidebar, a footer or the comments, and the dates of other posts or events: in a WordPress Query Loop or Latest Posts block, in a table, and in a list or a grid in which two or more items each show words of their own, such as a title or a name, and a date of the same kind, such as a published date in each or a date without a label in each (a list of latest posts, an events list, a grid of post cards), or in which three or more items show only a date of the same kind (the sessions of a course). A list of the page's own dates keeps them: "Published" and "Updated" are dates of different kinds, one or two items that show only their date, perhaps with an icon or a time of day, are lines of the page's byline, and an article or a table that holds the page's H1 is always read as the page's own. Needle also leaves out dates in or after the first paragraph of 20 words or more, and `<time>` values that aren't dates, such as a reading time. A date the page shows is never "in the future", because an events list shows dates to come. Needle doesn't read the server's Last-Modified header or the sitemap's lastmod.

The AI tab shows every date it found under Trust signals, in "Dates on this page". A modified date before the published one is shown there as information only: a post scheduled in advance often does this. When the page shows an "Updated" date but its structured data and meta tags have no modified date, the Modified date row says so. While the page is noindex, this finding is left out.

## How to fix it

- Decide which date is right, then make every place say it: the date on the page, `datePublished` and `dateModified` in the structured data, and the `article:` meta tags. A theme often prints one date while an SEO plugin writes another; set both from the same field.
- Mark up the date the page shows with `<time datetime="2026-11-03">3 November 2026</time>`, and label it ("Published", "Updated"), so readers and Needle know which date it is.
- When you update an article, change the modified date everywhere at once, not only in one place.
- Never set a date after today. For a post scheduled in advance, check that the published date is the day it went live.
- Give a time zone with a time, such as `2026-11-03T09:00:00+01:00`, so the day doesn't shift.

## Sources

- Google Search Central, [Influence your byline dates in Google Search](https://developers.google.com/search/docs/appearance/publication-dates): "Google doesn't depend on a single date factor because all factors can be prone to issues." Checked 12 December 2026.
- Google Search Central, [Influence your byline dates in Google Search](https://developers.google.com/search/docs/appearance/publication-dates): "Ensure that the date (and optional time and timezone) match between the equivalent user-visible and structured values." Checked 12 December 2026.
- Google Search Central, [Influence your byline dates in Google Search](https://developers.google.com/search/docs/appearance/publication-dates): "Don't specify future dates, or the date of the action described on the page." Checked 12 December 2026.
- Google Search Central, [Article (Article, NewsArticle, BlogPosting) structured data](https://developers.google.com/search/docs/appearance/structured-data/article), on datePublished: "The date and time the article was first published, in ISO 8601 format." Checked 12 December 2026.
- Google Search Central, [Article (Article, NewsArticle, BlogPosting) structured data](https://developers.google.com/search/docs/appearance/structured-data/article), on dateModified: "The date and time the article was most recently modified, in ISO 8601 format." Checked 12 December 2026.
- Needle's own rule: dates are compared by the day as written, and two dates differ only when they are two days or more apart, so a time zone never makes a problem. A date counts as in the future from two days after the day of the audit. A modified date before the published one is information only, because no Google page says it is a problem. Comparing the `article:` meta tags with the structured data is Needle's own check too: Google's page speaks of the dates a page shows and its structured data.
