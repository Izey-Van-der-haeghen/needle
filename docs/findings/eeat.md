# Trust signals missing or weak

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `eeat` · **Area** AI search · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, for example:

> **7 trust signals missing or weak**
>
> Who wrote and who runs the page, its dates and sources, a way to reach the site and its privacy policy help readers and AI tools judge it.
>
> **Fix:** Name the author on the page, or add `<meta name="author">` or Article.author in schema

The fix names the first trust signal that is missing, so it differs from page to page.

<!-- /generated -->

## When Needle shows it

Needle checks the page for signals that help readers, and AI tools, judge who stands behind it. It shows this finding when at least three of them are missing or weak:

- **Author byline:** an author named on the page, in `<meta name="author">` or in the schema's `author`;
- **Author details:** for a person, a link to an author page, a short bio or profiles elsewhere (`sameAs`); for an organisation named as author, its About page, a description or profiles;
- **Published date** and **Modified date**, in the schema or in `article:published_time` and `article:modified_time`;
- **External citations:** at least three links to other sites in the main content, not counting share buttons, social profiles, sponsored links and comment links;
- **About & contact:** links to an About page and to a contact page, email address or phone number;
- **Privacy policy:** a link to it;
- **Person entity:** when the schema has a Person, at least one `sameAs` profile;
- **Organization entity:** Organization schema with a logo and `sameAs` profiles. Any type under Organization counts. One the page only names as another party isn't the site's: an employer, a brand, a reviewed business, an event's performers or venue, an album's artist, nested there or named there by `@id`. Nor is the publisher of a work the page cites or reviews, when the work and its publisher are both nested in the citation or the review; given as nodes of their own, they still count. One the page names as the publisher of the website, its blog, the page or an article on it is the site's own (the publisher of a book it reviews or sells isn't taken as that), and so is one whose `url` is the home page of the site itself. For an event's venue, performers or teams and an album's artist or a film's cast, a full `@id` at that home (`https://example.com/#venue`) counts too, as on a venue's site that gives the venue as its events' location. What an About page is about, and on the home page what the page or the website is about (`about` on its WebPage, ProfilePage or WebSite), is the site's own too, unless its `url` or `@id` is on another site, as on a fan site's home page about a club.

On pages that aren't articles, the byline, author details, dates and citations are notes and don't count. The fix names the first missing signal, so it differs from page to page.

## How to fix it

Add what applies to your site, starting with the signal the fix names: name the author and link to a page about them, show when the page was published and updated, link to the sources behind figures and claims, and link to About, contact and privacy pages from every page, for example in the footer.

## Sources

- Google Search Central, [Creating helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content): “Do pages carry a byline, where one might be expected?” Checked 11 December 2026.
- Google Search Central, [Creating helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content): “Do bylines lead to further information about the author or authors involved, giving background about them and the areas they write about?” Checked 11 December 2026.
- Google Search Central, [Creating helpful, reliable, people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content): “Does the content present information in a way that makes you want to trust it, such as clear sourcing, evidence of the expertise involved, background about the author or the site that publishes it, such as through links to an author page or a site's About page?” Checked 11 December 2026.
- Needle's own rule: the list of signals, and the line of three missing ones, are Needle's own. Google describes these as questions to ask about content, not as checks it runs, which is why the finding is low.
