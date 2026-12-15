# Home page: the site name differs between WebSite data and og:site\_name

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `site-name` · **Area** Structured data · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **Home page: the site name differs between WebSite data and og:site\_name**
>
> The home page's WebSite structured data says "Example Guides", and its og:site\_name says "Example Media". Google asks for the site name in structured data to be consistent with the other sources on the home page.
>
> **Fix:** Use the same name in both. Put a second name, such as a short form, in alternateName.

<!-- /generated -->

## When Needle shows it

Google reads a site's name from its home page. Once Needle knows the home page (after "Check the home page", or when the page you audit is the home page), it compares two of the places Google reads: the `name` in the home page's WebSite structured data and its `og:site_name`. The finding shows when both are there and they don't match.

They match when they are the same apart from case, accents and punctuation; when one holds the other as whole words, such as "Riverside" and "Riverside Bikes | Ghent" (in scripts written without spaces, such as Japanese, Chinese and Thai, anywhere in it); or when `og:site_name` matches one of the WebSite data's `alternateName` values in the same way. Without one of the two, Needle doesn't compare: the fold shows the name the Google preview uses, the WebSite name first, then `og:site_name`, else the host.

Needle reads WebSite data from JSON-LD only, not microdata or RDFa, and `og:site_name` from a `<meta>` tag's `name` or `property`, as it does on an audited page. A name that starts with `REPLACE:`, a JSON-LD starter's placeholder left in, is no name ([Placeholders left in structured data](schema-placeholder.md)). With "Check the home page" it reads the first 1 MB of the home page's HTML as the server sends it, before JavaScript runs, so a name that JavaScript adds isn't seen; audit the home page itself to see it. When the page is longer and no name was found, the fold says so; when the home page redirects with a meta refresh or a Refresh header, Needle doesn't follow it, and the fold says so. Google also reads the `<title>`, headings and other text on the home page, and may choose another name or show the domain; Needle compares only these two.

The finding is low, and it never changes a score. It is about the whole site, so it stays when this page is noindex; it is left out when the home page is noindex, in its robots meta tag or its X-Robots-Tag header. On the home page itself, a header that came with a bot check, a 429 or a 503 on Needle's check isn't the home page's, so it doesn't count.

## How to fix it

- Choose the name you want Google to show, and use it in both places: the WebSite JSON-LD's `name` and `<meta property="og:site_name" content="…">`.
- Put a second name, such as a short form or an acronym, in `alternateName`, for example `{"@context": "https://schema.org", "@type": "WebSite", "name": "Riverside Bikes", "alternateName": ["RB", "Riverside"], "url": "https://www.example.com/"}`.
- Refer to the site by the same name in the home page's title and headings, then press "Check the home page" again.

## Sources

- Google Search Central, [Provide a site name to Google Search](https://developers.google.com/search/docs/appearance/site-names): “To indicate your site name preference, add WebSite structured data to your home page. Our site name system will also consider content in og:site_name, `<title>`, heading elements, and other text on a home page.” Checked 12 December 2026.
- Google Search Central, [Provide a site name to Google Search](https://developers.google.com/search/docs/appearance/site-names), on consistency: “Use your site name consistently across your home page. Make sure whatever you use as the site name in structured data is consistent with how you refer to your site in other sources on your home page that our system considers.” Checked 12 December 2026.
- Google Search Central, [Provide a site name to Google Search](https://developers.google.com/search/docs/appearance/site-names), on alternate names: “Providing an alternative name using the alternateName property allows Google to consider other options if your preferred choice isn't selected.” Checked 12 December 2026.
- Google Search Central, [Provide a site name to Google Search](https://developers.google.com/search/docs/appearance/site-names), on where it goes: “The WebSite structured data must be on the home page of the site.” Checked 12 December 2026.
- Google Search Central, [Provide a site name to Google Search](https://developers.google.com/search/docs/appearance/site-names), on a blocked home page: “If we don't have access to the content on your home page because it is blocked, we may not be able to generate a site name.” Checked 12 December 2026.
- Needle's own rule: two names count as consistent when one holds the other as whole words, or when `og:site_name` matches an alternate name. Google gives no rule for how alike they must be.
