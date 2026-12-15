# The page answers with an HTTP error

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `http-error` · **Area** Indexing · **Severity** Critical or Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*An error status, here 404* (Critical)

> **The page answers HTTP 404**
>
> Search engines drop pages that answer with an error.
>
> **Fix:** Make the server answer 200 for this URL, or redirect it to the right page.

*A bot check sent instead of the page, here at 403* (Medium)

> **The server sent Needle a bot check (HTTP 403)**
>
> Needle checks without cookies and got a bot check instead of the page, so the status, redirects and headers aren't the page's. Crawlers may be let through or shown the check too.
>
> **Fix:** URL Inspection in Google Search Console shows what Googlebot gets. If crawlers get the bot check too, let search engine crawlers through in the bot protection's settings.

*429 (too many requests)* (Medium)

> **The server asked Needle to slow down (HTTP 429)**
>
> Needle couldn't check the page's status, redirects and headers. Google treats 429 as a server error: it crawls more slowly and keeps pages it has already indexed, but drops them if the error lasts.
>
> **Fix:** Check again in a minute. If the page keeps answering 429, make sure the server's rate limit lets search engine crawlers through.

*503 (service unavailable)* (Medium)

> **The server answered Needle's check with HTTP 503 (unavailable for now)**
>
> Servers answer 503 when they are down for a while, and some bot checks answer it too. Google crawls more slowly and keeps pages it has already indexed, but drops them if the error lasts.
>
> **Fix:** Check again in a few minutes. If the page should be up and keeps answering 503, make the server answer 200.

<!-- /generated -->

## When Needle shows it

Needle requests the page's address again from the extension, without your cookies, and follows any redirects. It shows this finding when the last answer has an HTTP status of 400 or higher: 404 (not found), 410 (gone), 500 (server error) and so on. The title names the status.

A page can look fine in your tab and still answer with an error: some sites show real content on an error page, and some servers answer differently to a request without cookies. If the request gets no answer at all, Needle shows [The server check failed](not-verified.md) instead. If the address redirects first, [This URL redirects](redirect.md) appears too, and the status here is the one at the end of the redirects.

Three answers may be meant only for Needle's check, which sends no cookies: a bot check sent instead of the page (such as Cloudflare's challenge, DataDome's captcha or Akamai's Access Denied page with its reference, at any status of 400 or higher), 429 (too many requests) and 503 (service unavailable, which some bot checks answer too). For these the finding is Medium, not Critical, and its title says what the server did. The redirects and the `X-Robots-Tag` header of such an answer aren't the page's, so they don't count: no [This URL redirects](redirect.md) and no [The X-Robots-Tag header keeps the page out of search](noindex-header.md). The indexing verdict then says "Not verified" instead of "Not indexable", and "Can AI products use this page?" says Needle doesn't know what AI crawlers get instead of keeping every product out. In the Technical tab and the report, the HTTP status shows as a warning with a note in words: "bot check, not the page", "asked Needle to slow down" or "unavailable for now". The redirect and the `X-Robots-Tag` header show as they came, as information with "not verified" and the same note, never as an error, and the snippet controls and the Microsoft Copilot row read only the page's robots meta tag. Such an answer doesn't show what search engines get: crawlers may be let through, or get the same answer. Google treats 429 and 5xx as temporary: it keeps pages it has already indexed, and drops them if the errors last. A page titled "Access denied" that names no bot protection, such as Drupal's own 403 page, stays Critical: a site sends it to visitors who aren't logged in, and crawlers never are.

## How to fix it

1. Check the status yourself: the Network tab of your browser's developer tools shows it, or run `curl -I https://www.example.com/guide/`.
2. If the page should exist, make the server answer 200 for it.
3. If the content has moved, redirect the old address to the new one with a 301, and change your own links and sitemap to the new address.
4. If the page is gone on purpose, the error is right: remove the links to it from your own pages and from your sitemap.
5. A 5xx status is a server fault or overload: the server's error log usually says why.
6. For a bot check, 429 or 503, check again in a few minutes, and use URL Inspection in Google Search Console to see what Googlebot gets. If crawlers get it too, let search engine crawlers through in the bot protection's or rate limit's settings.

## Sources

- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “In the case of Google Search, Google doesn't index URLs that return a 4xx status code, and URLs that are already indexed and return a 4xx status code are removed from the index.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes), on 5xx and 429: “For Google Search, already indexed URLs are preserved in the index, but eventually dropped.” Checked 15 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes), on 429: “Google's crawlers treat the 429 status code as a signal that the server is overloaded, and it's considered a server error.” Checked 15 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “Any content Google receives from URLs that return a 4xx status code is ignored.” Checked 11 December 2026.
- Needle's own rule: a bot check, 429 or 503 on Needle's check, which sends no cookies, may be meant for Needle only, so it is reported as Medium and the indexing verdict says "Not verified".
