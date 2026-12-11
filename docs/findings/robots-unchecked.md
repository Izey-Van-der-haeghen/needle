# Needle couldn't read robots.txt

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `robots-unchecked` · **Area** Indexing · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **Needle could not read robots.txt**
>
> The request failed. A common cause is a /robots.txt that redirects to another domain, which Google follows but this check can't.
>
> **Fix:** Open /robots.txt in a tab: it should answer 200 (or 404 if you have none), ideally without redirecting.

<!-- /generated -->

## When Needle shows it

Needle requests `/robots.txt` on the page's site. It shows this finding when the request gets no HTTP answer at all, while the page itself did answer. Needle then doesn't know whether robots.txt blocks Googlebot, Bingbot or the AI bots.

A common cause is a `/robots.txt` that redirects to another domain: Google follows that redirect, but a browser extension's request to another site can be refused. If robots.txt answers with a server error instead, Needle shows [robots.txt answers HTTP …](robots-unreachable.md).

## How to fix it

1. Open `/robots.txt` in a tab. It should answer 200 with its rules, or 404 if you have none.
2. If it redirects to another domain, serve the file on the page's own domain instead.
3. If it doesn't load at all, check the server, the CDN and any bot protection in front of it.

## Sources

- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec): “Google follows at least five redirect hops as defined by RFC 1945 and then stops and treats it as a 404 for the robots.txt file.” Checked 11 December 2026.
- Needle's own rule: Needle requests robots.txt from inside the page's tab, where the browser lets it read answers from the page's own site only, so a redirect to another domain fails. Needle then reports that it couldn't read the file instead of guessing.
