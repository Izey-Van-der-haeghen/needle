# Google may show a different title

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `title-rewrite` · **Area** Content · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*Half-empty: the title starts or ends with a separator, or is only the site name*

> **Google may show a different title**
>
> Google may replace a title link when it finds an issue it documents, such as a half-empty title or the same boilerplate title on several pages.
>
> **Fix:** Write the full title: what the page is about first, then the site name once.

*The same title on other pages you audited*

> **Google may show a different title**
>
> Google may replace a title link when it finds an issue it documents, such as a half-empty title or the same boilerplate title on several pages.
>
> **Fix:** Give each page its own title that says what is on it.

<!-- /generated -->

## When Needle shows it

Under the Google preview in the On-page tab, "Title in Google" lists which of the causes Google names for writing its own title link Needle found on the page. Two of them make this finding:

- A half-empty title: the title starts or ends with a separator (`|`, `·`, `•`, `»`, `~`, `–`, `—`, `:`, or a hyphen with a space beside it), as in Google's example `<title>| Site Name</title>`. A `»` that closes a quotation opened with `«` (French: `Exposition « Magritte »`), or opens one closed with `«` (German: `»Faust« – Goethe`), is a quote mark, not a separator. On a page that isn't a home page, a title that is only the site name counts too. Home pages are `/`, a language's home page (such as `/nl/` or `/fr-be/`), and `index`, `home`, `default` or `start` (with `.html`, `.htm`, `.php`, `.asp` or `.aspx`, or none) at the root or in a language folder, such as `/index.html` or `/nl/home`; a page whose canonical is one of these counts as a home page too. Needle knows the site name only from the page's WebSite structured data (its name, not its alternate names) or its `og:site_name`; it never guesses it from the address.
- Repeated boilerplate: 2 or more other pages on the same host, audited with Needle in this browser in the last 90 days, have exactly this title. Each page counts once, as its newest audit found it: its spellings with campaign parameters (such as `utm_source`) or with Google's click parameters (`srsltid`, `gad_source` and `gad_campaignid`), with or without the trailing slash, or on `http` and `https`, are one page, and this page's own spellings don't count. Pages that answered an error (400 or higher), pages with a noindex for Google, and pages with a canonical to another URL don't count, and the check is skipped when this page's own canonical (in the HTML or in an HTTP `Link` header) points to another URL. Of the other pages Needle keeps only the HTML canonical, so a page canonicalised by a `Link` header alone still counts. Addresses longer than 200 characters are kept cut short; a page whose cut address starts this page's address is taken for this page. Needle knows only the pages you audited, so the same title on pages you never opened isn't counted. The report gives the number of these pages; the popup also lists them.

The block also shows, as information without a finding: more than one H1 with different text (Google's "no clear main title", which the finding about several H1 headings covers), the site name in the title (Google's "duplication of the site name": Google may leave it out of the title link), the site name twice or a part of the title said twice (Google's best practices), the text Google may use instead (the first visible H1 and `og:title`), and whether the title, H1 and description share key words. Needle can't tell whether a title is out of date, inaccurate, or in another language or writing system than the page; Google names those causes too. When the page declares no site name, the block also says that Needle didn't check whether the title repeats it.

The finding is low: for these causes Google may replace the title link, not must. It is left out while the page is noindex, and it never changes a score.

## How to fix it

- A half-empty title: write the full title, with what the page is about first and the site name once. For example `<title>Bike repairs in Ghent | Riverside</title>`, not `<title>| Riverside</title>`. A template that leaves the first part empty is a common cause: check where it takes the page's name from.
- The same title on several pages: give each page a title that says what is on it. When pages differ in one detail (a season, a city, a size), put that detail in the title.
- Then audit the page again: the block shows the causes that remain.

## Sources

- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link): “If we've detected an issue on the page, we may try to generate an improved title link from anchors, on-page text, or other sources.” Checked 12 December 2026.
- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link), on half-empty titles: “When part of the title text is missing.” Checked 12 December 2026.
- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link), on micro-boilerplate: “When there are repeated boilerplate text in `<title>` elements for a subset of pages within a site.” Checked 12 December 2026.
- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link), on no clear main title: “When there's more than one large, prominent heading, and it isn't clear which text is the main title of the page.” Checked 12 December 2026.
- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link), on duplication of the site name: “In the case of domain-level site names, Google may omit the site name from the title link, if it's repetitive with the site name that's already shown in the search result.” Checked 12 December 2026.
- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link), among its best practices: “Avoid keyword stuffing. It's sometimes helpful to have a few descriptive terms in the `<title>` element, but there's no reason to have the same words or phrases appear multiple times.” Checked 12 December 2026.
- Google Search Central, [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link), on the site name: “consider including just your site name at the beginning or end of each `<title>` element, separated from the rest of the text with a delimiter such as a hyphen, colon, or pipe” Checked 12 December 2026.
- Needle's own rule: Needle reads a title that starts or ends with a separator as one with part of its text missing; Google's example starts with one. A title that is only the site name, on a page that isn't a home page, is Needle's reading of a half-empty title too, and the block says so.
- Needle's own rule: 2 or more other pages with exactly the same title, audited in this browser in the last 90 days, count as repeated boilerplate. Google gives no number of pages.
