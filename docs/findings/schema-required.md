# Required properties missing in structured data

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `schema-required` · **Area** Structured data · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it:

> **1 required property missing in structured data**
>
> Without them the markup isn't eligible for rich results.
>
> **Fix:** Add the missing properties; check with the Rich Results Test.

<!-- /generated -->

## When Needle shows it

Needle checks each JSON-LD item against the properties Google lists as required for the rich result of its type, and shows this finding when one is missing. The finding lists each gap, such as Product without `offers`, `review` or `aggregateRating`, or Event without `startDate`.

Types that no longer give a rich result in Google (FAQPage, HowTo and the sitelinks search box) are left out here: a gap there is only a note in the Structured data card. Recommended properties are notes too. For JSON-LD that can't be read at all, see [JSON-LD block can't be read](schema-invalid.md).

## How to fix it

Add the missing properties, then test the page with the Rich Results Test. Google's documentation for each rich result lists what is required and what is only recommended.

## Sources

- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): “Specify all required properties listed in the documentation for your specific rich result type. Items that are missing required properties are not eligible for rich results.” Checked 11 December 2026.
- Google Search Central, [Introduction to structured data markup in Google Search](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data): “Be sure to check your structured data using the Rich Results Test during development” Checked 11 December 2026.
