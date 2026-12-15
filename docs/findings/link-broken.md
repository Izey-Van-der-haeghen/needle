# Broken links

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `link-broken` · **Area** Links · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **1 broken link**
>
> Broken links frustrate visitors and lead search engines to dead ends.
>
> **Fix:** Fix or remove them.

<!-- /generated -->

## When Needle shows it

This finding appears after you use "Check if links work" in the Links card; it needs the optional permission to read other sites. Needle requests each link on the page, up to the first 2,000 different addresses (a HEAD request, then a GET when the server refuses HEAD), and shows the finding for each link that:

- answers with an HTTP error, 400 or higher, except 401, 403, 429, 503 and 999: those are usually a site refusing automated checks, and Needle counts them as "blocked";
- gets no answer at all (the domain doesn't exist or the connection fails), except a time-out, which is counted apart;
- points to a one-word host such as `http://intranet/`, which only works on a local network.

Links to local addresses, links that aren't http or https (mail, phone), and links past the first 2,000 different addresses aren't checked; the check's summary says how many it left out.

## How to fix it

For each link in the finding: update it to the page's new address, link to another page that covers the topic, or remove it. Open a link in a tab to see what it answers. A link Needle counted as "blocked" may work fine in a browser; check those by hand.

## Sources

- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “In the case of Google Search, Google doesn't index URLs that return a 4xx status code, and URLs that are already indexed and return a 4xx status code are removed from the index.” Checked 11 December 2026.
- Needle's own rule: which statuses count as broken, and which as blocked (401, 403, 429, 503 and 999), is Needle's own choice, so that sites that turn away automated checks aren't reported as broken.
