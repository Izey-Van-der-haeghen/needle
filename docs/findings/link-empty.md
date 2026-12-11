# Links with an empty href

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `link-empty` · **Area** Links · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 link with an empty href**
>
> They go nowhere for visitors and crawlers.
>
> **Fix:** Give them a real URL, or make them buttons.

<!-- /generated -->

## When Needle shows it

Needle shows this finding for each link whose `href` is empty or only spaces: `<a href="">`. A link to `#` doesn't count. The finding lists them, and Needle can mark them on the page.

An empty `href` points to the page itself, so clicking it reloads the page or does nothing. Such links are often buttons that run a script, or links whose address a template left empty.

## How to fix it

- If the link should go somewhere, give it the real address.
- If it runs a script (opens a menu, a dialog or a tab), make it a `<button type="button">`, which also works with the keyboard and screen readers.

## Sources

- Google Search Central, [Link best practices for Google](https://developers.google.com/search/docs/crawling-indexing/links-crawlable): “Google can't reliably extract URLs from `<a>` elements that don't have an href attribute or other tags that perform as links because of script events.” Checked 11 December 2026.
- Needle's own rule: Needle reports an empty href as a link that goes nowhere. Google's page is about links without a usable address in general; it doesn't name empty ones.
