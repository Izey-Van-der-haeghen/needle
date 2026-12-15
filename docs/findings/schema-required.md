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

Needle checks each JSON-LD item, and the item that is its `mainEntity`, against the properties Google lists as required for the rich result of its type, and shows this finding when one is missing. The finding lists each gap, such as Product without `offers`, `review` or `aggregateRating`, or Event without `startDate`.

A more specific schema.org type is checked as the type above it whose rules Google documents, and the message names the type the page uses: a Dentist, a Plumber or a HairSalon as a LocalBusiness (it needs `name` and `address`), a ClothingStore as a Store, a MusicEvent or a Festival as an Event, and a MobileApplication as a SoftwareApplication. Needle follows schema.org's own type tree (version 30.1). A type with rules of its own keeps them, such as Restaurant, Hotel and Recipe. When several types of one item bring the same rules, as in Google's own example `["Electrician", "Plumber", "Locksmith"]`, each gap is listed once. These get no rules from the types above them: a VideoGame on its own, a broadcast, a course's instance, a series of events, kinds of Product such as ProductGroup or Car, and kinds of Review such as ClaimReview.

Types that no longer give a rich result in Google (FAQPage, HowTo and the sitelinks search box) are left out here: a gap there is only a note in the Structured data card. Recommended properties are notes too. For JSON-LD that can't be read at all, see [JSON-LD block can't be read](schema-invalid.md).

## How to fix it

Add the missing properties, then test the page with the Rich Results Test. Google's documentation for each rich result lists what is required and what is only recommended.

## Sources

- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): “Specify all required properties listed in the documentation for your specific rich result type. Items that are missing required properties are not eligible for rich results.” Checked 11 December 2026.
- Google Search Central, [Local business (LocalBusiness) structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business): “Use the most specific LocalBusiness sub-type possible; for example, Restaurant, DaySpa, HealthClub, and so on.” Checked 15 December 2026.
- Google Search Central, [Event (Event) structured data](https://developers.google.com/search/docs/appearance/structured-data/event): “The target page must contain structured data items from event types on schema.org.” Checked 15 December 2026.
- Google Search Central, [Software app (SoftwareApplication) structured data](https://developers.google.com/search/docs/appearance/structured-data/software-app): “For mobile applications and web applications, Google also supports MobileApplication and WebApplication” and “Google doesn't show a rich result for Software Apps that only have the VideoGame type.” Checked 15 December 2026.
- Schema.org, [HairSalon](https://schema.org/HairSalon), one of the types under LocalBusiness: “Thing > Organization > LocalBusiness > HealthAndBeautyBusiness > HairSalon” Checked 15 December 2026.
- Needle's own rule: which types pass their rules to the types under them (LocalBusiness, Store, Organization, Event, SoftwareApplication and Offer) and which types under them get none, and listing a shared gap once.
- Google Search Central, [Introduction to structured data markup in Google Search](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data): “Be sure to check your structured data using the Rich Results Test during development” Checked 11 December 2026.
