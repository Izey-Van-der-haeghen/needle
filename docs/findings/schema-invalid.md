# Structured data that can't be read

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `schema-invalid` · **Area** Structured data · **Severity** High · **Left out on noindex pages** Yes

As Needle shows it:

> **1 JSON-LD block can't be read**
>
> Search engines skip structured data with a syntax error.
>
> **Fix:** Fix the JSON (often a trailing comma or an HTML comment around it).

<!-- /generated -->

## When Needle shows it

Needle reads every `<script type="application/ld+json">` block on the page and shows this finding for each one that isn't valid JSON. The title gives how many.

The usual causes are a trailing comma after the last item, an HTML comment around the JSON, straight quotes that a CMS turned into curly ones, or a template that left a value empty. Search engines can't use a block they can't read, so the other structured data findings don't see it either. Microdata and RDFa are listed in the Structured data card but not checked.

## How to fix it

1. Copy the block from the page source into a JSON validator, or test the page in the Rich Results Test.
2. Fix the error it points to, often on the line before the one it names.
3. Fix it in the template or plugin that writes the block, so every page gets the fix.

## Sources

- Search Console Help, [Unparsable structured data report](https://support.google.com/webmasters/answer/9166415): “This report lists structured data found on your site that could not be parsed because of a serious syntax error.” Checked 11 December 2026.
- Google Search Central, [Introduction to structured data markup in Google Search](https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data): “all 3 formats are equally fine for Google, as long as the markup is valid and properly implemented per the feature's documentation.” Checked 11 December 2026.
