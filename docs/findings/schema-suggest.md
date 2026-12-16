# Structured data worth adding

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `schema-suggest` · **Area** Structured data · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it, for example:

> **Structured data worth adding: WebSite**
>
> Home page of the site. Add WebSite schema (name, url) here so Google can show your site name in results.
>
> **Fix:** Add it as JSON-LD (Needle's Structured data card has a starter to copy) and test it with the Rich Results Test.

The title names the structured data worth adding, and the explanation gives the reason for the first type, so both differ from page to page.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page lacks structured data that it treats as high priority for the kind of page:

- **WebSite** on the site's root address, so Google can show the site name;
- **Organization or Person** on the home page, when neither says who runs the site. Any schema.org type under Organization counts, such as LocalBusiness, HairSalon, AccountingService, MedicalClinic or GovernmentOrganization. One the page only names as another party, nested in that property, doesn't (a node of its own in the page's `@graph` counts wherever the page names it): an event's performers, teams, attendees or venue, an album's artist, a film's or a play's cast and music, a product's brand, maker or certifier, a sponsor or funder, a business the page reviews, a person's employer, workplace or school, what the page is about or mentions, or the publisher of a work it cites or of an interview with someone on it. A band that plays at a venue doesn't run the venue's site, and a brand a shop sells doesn't run the shop. One whose `url` is the home page of the site itself does count, and so does an event's or a work's party with a full `@id` at that home (`https://example.com/#venue`): a venue's site that gives the venue as its events' location, or a band's site that names the band as an album's artist. So does what the home page or the website itself is about (`about` on its WebPage, ProfilePage or WebSite), since a home page is about the one who runs the site, unless its `url` or `@id` is on another site, as on a fan site's home page about a club. Who writes, publishes, organises, provides, sells or hires does count, since that is often the site itself. In microdata and RDFa, Needle reads only which types the page has, not where they are nested, so there a type under Organization counts wherever it is;
- **BreadcrumbList** when readers see a breadcrumb trail of 2 to 12 crumbs (more is a menu), the trail its starter is filled from, and the page isn't the home page. A trail hidden at the window's width, a single back link, and a wrapper around the whole page with "breadcrumb" in its class name don't count;
- **Article** when an `<article>` element has a date or a byline, no Article markup of any kind is there, and the page isn't marked as a profile, about, contact, collection, list or search-results page. Any type under Article in schema.org counts, such as BlogPosting, NewsArticle, TechArticle, LiveBlogPosting or ScholarlyArticle, in JSON-LD or microdata: a second Article block would make two articles of one page. A work the page only cites or mentions isn't the page's own.

The title names what is worth adding and the explanation gives the reason for the first one. Lower-priority ideas (VideoObject, LocalBusiness, AggregateRating, Recipe) are in the Structured data card only. LocalBusiness is suggested only when no type under Organization is there, other than one the page names as another party, and no type under LocalBusiness is there at all, not even a restaurant the page reviews or the stadium of a match on it, since the address and phone are then most likely that business's. AggregateRating is suggested only when no kind of review or rating is. When the page's text shows opening hours and its markup has a LocalBusiness of the site's own, or a type under it (not one the page names as another party), that gives none, the card suggests `openingHoursSpecification`, as Google recommends; hours given as `openingHours`, as schema.org allows, count too, also in a business nested as the page's `mainEntity`. The hours of another party, such as an event's venue or a restaurant the page reviews, don't count. In microdata and RDFa, an OpeningHoursSpecification item anywhere on the page counts; the plain `openingHours` property there isn't read yet.

## How to fix it

Add the type as JSON-LD in the page, for example on the home page:

```html
<script type="application/ld+json">
{"@context": "https://schema.org", "@type": "WebSite", "name": "Example Shop", "url": "https://www.example.com/"}
</script>
```

Then test it with the Rich Results Test. Structured data makes a page eligible for a feature; Google decides whether to show it.

For WebSite, Organization, BreadcrumbList and Article, the Structured data card has a JSON-LD starter to copy under "Worth adding". It holds only what the page shows, such as the H1 as the headline or the visible breadcrumb trail, and says where each value comes from. A value Needle can't read from the page is a `REPLACE:` placeholder to fill in; one left in the published page is [a finding of its own](schema-placeholder.md). A date the page shows is filled in only when [Needle's date check](dates-conflict.md) would find nothing wrong once the starter is in the page: the date isn't two days or more after today, the page's `article:` meta tags and structured data agree with it, and filling it leaves no other date the page shows without a match. Otherwise the starter says why it left the date to you. When the only date the page shows has no label and matches the modified date there but not a published date, it is taken as the update date, not the publication date. Needle's validator checks each starter, and one it finds a problem in can't be copied. Check every value before you publish.

## Sources

- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): “Using structured data enables a feature to be present, it does not guarantee that it will be present.” Checked 11 December 2026.
- Google Search Central, [Optimizing your website for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): “Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add.” Checked 11 December 2026.
- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): “Try to use the most specific applicable type and property names defined by schema.org for your markup.” Checked 12 December 2026.
- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): “Don't mark up content that is not visible to readers of the page.” Checked 12 December 2026.
- Google Search Central, [Organization (Organization) structured data](https://developers.google.com/search/docs/appearance/structured-data/organization): “We recommend using the most specific schema.org subtype of Organization that matches your organization.” Checked 15 December 2026.
- Google Search Central, [Local business (LocalBusiness) structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business), its recommended property `openingHoursSpecification`: “Hours during which the business location is open.” Checked 16 December 2026.
- Schema.org, [TechArticle](https://schema.org/TechArticle), one of the types under Article: “Thing > CreativeWork > Article > TechArticle” Checked 12 December 2026.
- Needle's own rule: which types Needle suggests, and when, is its own choice of what helps most pages. The finding is low because none of them is required.
