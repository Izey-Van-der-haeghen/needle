# Placeholders left in structured data

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `schema-placeholder` · **Area** Structured data · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it, case by case:

*One placeholder left in*

> **1 starter placeholder left in structured data**
>
> Search engines read a placeholder as the real value, so the markup no longer describes the page.
>
> **Fix:** Replace each REPLACE: value with the value shown on the page, or remove that property.

*Several placeholders left in*

> **4 starter placeholders left in structured data**
>
> Search engines read a placeholder as the real value, so the markup no longer describes the page.
>
> **Fix:** Replace each REPLACE: value with the value shown on the page, or remove that property.

<!-- /generated -->

## When Needle shows it

Needle's Structured data card offers a JSON-LD starter for WebSite, Organization, BreadcrumbList and Article when one is worth adding. A starter holds only what the page shows; a value Needle can't read from the page is written as a placeholder that starts with `REPLACE:`, such as `"REPLACE: the author's name, as the byline shows it"`.

Needle shows this finding when a JSON-LD block on the page still has a text value that starts with `REPLACE:`, at any depth, in a block of its own or in an `@graph`. Each example gives the path to the value and its first 60 characters, such as `Article › author › name: still says "REPLACE: the author's name, as the byline shows it". Put in the real value from the page, or remove the property.` Property names and types in the path are cut at 40 characters, and control characters, such as a direction mark, are shown escaped. Needle lists up to 20 per JSON-LD item. The Structured data card tags each one "placeholder".

Everywhere else, Needle treats a placeholder as an empty value: it isn't an author's name, a date, a site name, a logo, a profile link or a contact detail in Trust signals, "Dates on this page", [Dates that disagree or lie in the future](dates-conflict.md), the Google preview's "Site name and favicon" fold, "Title in Google" or [Check the home page](site-name.md). A missing required property is [a finding of its own](schema-required.md), so a placeholder is never counted twice. Needle reads JSON-LD only, not microdata or RDFa. While the page is noindex, this finding is left out.

## How to fix it

- Find each value the finding lists, and put in the real one from the page: the title as its H1 shows it, the author's name as the byline shows it, the date readers see.
- When the page doesn't show the value, remove the property instead of guessing. Structured data describes what readers can see.
- Test the page with the Rich Results Test before you publish it.

For example, in an Article:

```html
<script type="application/ld+json">
{"@context": "https://schema.org", "@type": "Article", "headline": "How to fix a slow puncture",
 "author": {"@type": "Person", "name": "Sam Rivers"}, "datePublished": "2026-11-03"}
</script>
```

## Sources

- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): "Your structured data must be a true representation of the page content." Checked 12 December 2026.
- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): "Don't mark up content that is not visible to readers of the page." Checked 12 December 2026.
- Google Search Central, [Introduction to structured data markup in Google Search](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data): "Be sure to check your structured data using the Rich Results Test during development" Checked 12 December 2026.
- Needle's own rule: the `REPLACE:` marker is Needle's own, so only Needle's starters write it. The finding is medium because a placeholder that is published says something false about the page, while the rest of the markup can still be read.
