# robots.txt is too complex to check fully

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `robots-too-complex` · **Areas** Indexing or AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*For Googlebot*

> **robots.txt is too complex to check fully**
>
> Matching its rules to this address took longer than Needle allows, so Needle doesn't know whether Googlebot may read this page.
>
> **Fix:** For Googlebot, URL Inspection in Google Search Console shows whether robots.txt blocks this page. Fewer wildcard (\*) rules make the file quicker to check.

*For Bingbot*

> **robots.txt is too complex to check fully**
>
> Matching its rules to this address took longer than Needle allows, so Needle doesn't know whether Bingbot may read this page.
>
> **Fix:** Fewer wildcard (\*) rules make the file quicker to check.

*For several crawlers*

> **robots.txt is too complex to check fully**
>
> Matching its rules to this address took longer than Needle allows, so Needle doesn't know whether these 2 crawlers may read this page.
>
> **Fix:** For Googlebot, URL Inspection in Google Search Console shows whether robots.txt blocks this page. Fewer wildcard (\*) rules make the file quicker to check.

*For an AI crawler only*

> **robots.txt is too complex to check fully**
>
> Matching its rules to this address took longer than Needle allows, so Needle doesn't know whether GPTBot may read this page.
>
> **Fix:** Fewer wildcard (\*) rules make the file quicker to check.

<!-- /generated -->

## When Needle shows it

Matching a robots.txt with many wildcard rules to a long address can take a long time. Needle stops matching after a time limit and shows this finding for each crawler it didn't finish for: Googlebot, Bingbot or one of the AI bots it checks. The explanation names them.

For those crawlers Needle has no answer: it doesn't say they are blocked and doesn't say they are allowed. Other findings that depend on robots.txt, such as [robots.txt blocks Google](robots-blocked.md) or [robots.txt blocks AI answer bots](ai-blocked.md), are left out for them.

## How to fix it

- For Googlebot, URL Inspection in Google Search Console shows whether robots.txt blocks this page.
- Simplify robots.txt: fewer rules with `*` wildcards make it quicker to check, for Needle and for anyone who reads it. Rules that repeat the same pattern can often be merged.

## Sources

- Needle's own rule: matching stops after about one second for all crawlers together, so that a hostile or very large robots.txt can't freeze the extension. The finding reports that limit; it is not a search engine rule.
