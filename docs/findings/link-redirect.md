# Links that redirect

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `link-redirect` · **Area** Links · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*One link*

> **1 link that redirects**
>
> Each redirect adds a step for visitors and crawlers.
>
> **Fix:** Link straight to the final URL.

*Several links*

> **2 links that redirect**
>
> Each redirect adds a step for visitors and crawlers.
>
> **Fix:** Link straight to the final URL.

<!-- /generated -->

## When Needle shows it

This finding appears after you use "Check if links work" in the Links card, which requests up to the first 2,000 different links on the page. Needle shows it for each link that redirects: it answers with a 3xx status, or ends on another address after its redirects. A redirect to a language version of the same page on the same site (`/guide/` to `/en/guide/`) doesn't count, because that is how many multilingual sites work. A redirect from http to https does count.

A redirect is not an error. Each one adds a request before the visitor gets the page, and a crawler follows only a limited number of them.

## How to fix it

Change each link to the final address the finding shows. In a CMS, a search and replace of the old address in content and menus often fixes many links at once. For this page's own address, see [This URL redirects](redirect.md).

## Sources

- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “By default, Google's crawlers follow up to 10 redirect hops.” Checked 11 December 2026.
- Needle's own rule: a link that redirects is a low finding of Needle's own, because a direct link saves a step. Search engines follow redirects.
