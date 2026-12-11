# The page answers with an HTTP error

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `http-error` · **Area** Indexing · **Severity** Critical · **Left out on noindex pages** No

As Needle shows it:

> **The page answers HTTP 404**
>
> Search engines drop pages that answer with an error.
>
> **Fix:** Make the server answer 200 for this URL, or redirect it to the right page.

<!-- /generated -->

## When Needle shows it

Needle requests the page's address again from the extension, without your cookies, and follows any redirects. It shows this finding when the last answer has an HTTP status of 400 or higher: 404 (not found), 410 (gone), 500 (server error) and so on. The title names the status.

A page can look fine in your tab and still answer with an error: some sites show real content on an error page, and some servers answer differently to a request without cookies. If the request gets no answer at all, Needle shows [The server check failed](not-verified.md) instead. If the address redirects first, [This URL redirects](redirect.md) appears too, and the status here is the one at the end of the redirects.

## How to fix it

1. Check the status yourself: the Network tab of your browser's developer tools shows it, or run `curl -I https://www.example.com/guide/`.
2. If the page should exist, make the server answer 200 for it.
3. If the content has moved, redirect the old address to the new one with a 301, and change your own links and sitemap to the new address.
4. If the page is gone on purpose, the error is right: remove the links to it from your own pages and from your sitemap.
5. A 5xx status is a server fault or overload: the server's error log usually says why.

## Sources

- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “In the case of Google Search, Google doesn't index URLs that return a 4xx status code, and URLs that are already indexed and return a 4xx status code are removed from the index.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes), on 5xx and 429: “For Google Search, already indexed URLs are preserved in the index, but eventually dropped.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “Any content Google receives from URLs that return a 4xx status code is ignored.” Checked 11 December 2026.
