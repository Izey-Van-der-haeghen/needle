# robots.txt answers with an error

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `robots-unreachable` · **Area** Indexing · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **robots.txt answers HTTP 503**
>
> On a server error or 429, Google stops crawling the site for up to 12 hours, then uses its last saved copy of robots.txt for up to 30 days.
>
> **Fix:** Make /robots.txt answer 200 (or 404 if you have none).

<!-- /generated -->

## When Needle shows it

Needle requests `/robots.txt` on the page's site. It shows this finding when robots.txt answers with a server error (5xx) or 429 (too many requests). The title names the status.

That answer matters more than a missing robots.txt: Google treats a 404 as if there were no rules, but on a server error it first stops crawling the site. Needle doesn't judge whether Googlebot may read the page while robots.txt is unreachable. If the request gets no answer at all, Needle shows [Needle could not read robots.txt](robots-unchecked.md) instead.

## How to fix it

- Make `/robots.txt` answer 200 with its rules, or 404 if you have none.
- If a firewall, rate limit or bot protection answers 429 or 503 to crawlers, let robots.txt through: it is one small file per site.
- Check the robots.txt report in Google Search Console to see what Google got and when.

## Sources

- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec): “For the first 12 hours, Google stops crawling the site but keeps trying to fetch the robots.txt file.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec): “If Google can't fetch a new version, for up to 30 days Google uses the last good version, while still trying to fetch a new version.” Checked 11 December 2026.
- Google Crawling Infrastructure, [How Google interprets the robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec): “Google's crawlers treat all 4xx errors, except 429, as if a valid robots.txt file didn't exist.” Checked 11 December 2026.
- IETF, [RFC 9309: Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309.html): “If the robots.txt file is unreachable due to server or network errors, this means the robots.txt file is undefined and the crawler MUST assume complete disallow.” Checked 11 December 2026.
