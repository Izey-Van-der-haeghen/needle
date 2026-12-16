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

A more specific schema.org type is checked as the type above it whose rules Google documents, and the message names the type the page uses: a Dentist, a Plumber or a HairSalon as a LocalBusiness (it needs `name` and `address`), a ClothingStore as a Store, a MusicEvent or a Festival as an Event, and a MobileApplication as a SoftwareApplication. Needle follows schema.org's own type tree (version 30.1), including the medical specialties it puts under MedicalBusiness, such as Physiotherapy and Dermatology. A type with rules of its own keeps them, such as Restaurant, Hotel and Recipe. When several types of one item bring the same rules, as in Google's own example `["Electrician", "Plumber", "Locksmith"]`, each gap is listed once. These get no rules from the types above them: a VideoGame on its own, a broadcast, a course's instance, a series of events, kinds of Product such as ProductGroup or Car, and kinds of Review such as ClaimReview.

Offers, aggregate ratings and reviews are checked where real markup puts them, nested in the item they are about:

- an offer of a product or a software app needs `price` (or `priceSpecification.price`); one without a type is read as an Offer. An AggregateOffer needs `lowPrice` and `priceCurrency`. A gap that many offers share is listed once, as `Product › offers › Offer: missing required "price" or "priceSpecification.price"`;
- an aggregate rating needs `ratingValue` and `ratingCount` or `reviewCount`, in any item Needle checks;
- a nested review needs `author` and `reviewRating`, but not `itemReviewed`: the item it sits in is the one reviewed.

In a LocalBusiness or any other kind of Organization, a gap in a nested review or aggregate rating is only a note in the Structured data card, not this finding. Google shows no review stars for a business's reviews of itself, such as testimonials or a review widget on its own site, and Needle can't tell that site from one that reviews other businesses. Adding stars there gains nothing; never add made-up ratings.

An event's offer needs no price here: Google only recommends it. A nested item given only as an `@id` reference is checked where the page defines it. Other nested items, such as an event's location or the products in an ItemList, aren't checked yet; the Rich Results Test checks them.

Types that no longer give a rich result in Google (FAQPage, HowTo and the sitelinks search box) are left out here: a gap there is only a note in the Structured data card. Recommended properties are notes too. A LocalBusiness or a Restaurant gives its opening hours with `openingHoursSpecification`, which Google recommends, or with `openingHours`, which schema.org also defines: either one meets the recommendation, as one item, a list or an `@id` reference to a node in the `@graph`, and the note for neither names `openingHoursSpecification` first. For JSON-LD that can't be read at all, see [JSON-LD block can't be read](schema-invalid.md).

## How to fix it

Add the missing properties, then test the page with the Rich Results Test. Google's documentation for each rich result lists what is required and what is only recommended.

## Sources

- Google Search Central, [General structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies): “Specify all required properties listed in the documentation for your specific rich result type. Items that are missing required properties are not eligible for rich results.” Checked 11 December 2026.
- Google Search Central, [Local business (LocalBusiness) structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business): “Use the most specific LocalBusiness sub-type possible; for example, Restaurant, DaySpa, HealthClub, and so on.” Checked 15 December 2026.
- Google Search Central, [Event (Event) structured data](https://developers.google.com/search/docs/appearance/structured-data/event): “The target page must contain structured data items from event types on schema.org.” Checked 15 December 2026.
- Google Search Central, [Software app (SoftwareApplication) structured data](https://developers.google.com/search/docs/appearance/structured-data/software-app): “For mobile applications and web applications, Google also supports MobileApplication and WebApplication” and “Google doesn't show a rich result for Software Apps that only have the VideoGame type.” Checked 15 December 2026.
- Google Search Central, [Product snippet (Product, Review, Offer) structured data](https://developers.google.com/search/docs/appearance/structured-data/product-snippet): “When marking up offers within a product, use the following properties of the schema.org Offer type.” Checked 15 December 2026.
- Google Search Central, [Review snippet (Review, AggregateRating) structured data](https://developers.google.com/search/docs/appearance/structured-data/review-snippet): “if the review is nested into another schema.org type using the review property, omit the itemReviewed property (we assume the parent item is the reviewed item).” And: “If the entity that's being reviewed controls the reviews about itself, their pages that use LocalBusiness or any other type of Organization structured data are ineligible for star review feature.” Checked 15 December 2026.
- Google Search Central, [Local business (LocalBusiness) structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business), its recommended property `openingHoursSpecification`: “Array or single object (both supported) of OpeningHoursSpecification” and “Hours during which the business location is open.” Checked 16 December 2026.
- Schema.org, [openingHours](https://schema.org/openingHours), a property of LocalBusiness: “The general opening hours for a business.” Checked 16 December 2026.
- Schema.org, [HairSalon](https://schema.org/HairSalon), one of the types under LocalBusiness: “Thing > Organization > LocalBusiness > HealthAndBeautyBusiness > HairSalon” Checked 15 December 2026.
- Needle's own rule: which types pass their rules to the types under them (LocalBusiness, Store, Organization, Event, SoftwareApplication and Offer) and which types under them get none, listing a shared gap once, checking only offers, aggregate ratings and reviews among nested items, and making a gap in an organisation's own reviews and ratings a note.
- Google Search Central, [Introduction to structured data markup in Google Search](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data): “Be sure to check your structured data using the Rich Results Test during development” Checked 11 December 2026.
