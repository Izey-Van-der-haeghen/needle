# Missing pages answer with a server error

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `missing-page-error` · **Area** Technical · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*A server error*

> **Missing pages answer HTTP 500**
>
> A made-up address on this site, /needle-404-check-k3x9q2m7a1bz, answered 500. Google's crawlers temporarily slow down when a site answers with server errors (5xx).
>
> **Fix:** Make the server answer 404 for addresses that don't exist.

*A server error after a redirect*

> **Missing pages answer HTTP 502**
>
> A made-up address on this site, /needle-404-check-k3x9q2m7a1bz, redirected to https://www.example.com/error/, which answered 502. Google's crawlers temporarily slow down when a site answers with server errors (5xx).
>
> **Fix:** Make the server answer 404 for addresses that don't exist.

<!-- /generated -->

## When Needle shows it

Only after you press **Check how a missing page answers** in the Technical tab's Server answer card. Needle then requests one address on the page's own site that can't exist, `/needle-404-check-` followed by 12 random letters and digits, from inside the tab and without cookies, and follows its redirects. Each press uses a new address.

Needle shows this finding, Medium, when that address answers with a server error (5xx), such as 500, 502 or 504, directly or at the end of a redirect. A status of 600 or more is no server error: the result says what came back and gives no finding.

A 503 is different: servers answer it while they are down for a while, and some bot checks answer it too, so the result says that missing pages answer 503 and gives no finding. A bot check, 401, 403 and 429 give no finding either, as they may answer only Needle's check. Try again later, or open the made-up address in a tab to see what visitors get.

The finding is about the whole site, so it stays on a page that is noindex. A new audit or Refresh clears it until you press the button again.

## How to fix it

- Make the server answer 404 for addresses that don't exist. A server error here usually means the code that should render the "not found" page fails: look in the server's error log for the made-up address, whose name starts with `needle-404-check-`.
- If the error comes from a page the address redirects to, fix that page, or answer 404 instead of redirecting.
- Then press **Check how a missing page answers** again.

## Sources

- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “5xx and 429 server errors prompt Google's crawlers to temporarily slow down with crawling.” Checked 12 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes), on 4xx: “All 4xx errors, except 429, are treated the same: Google crawlers inform the next processing system that the content doesn't exist.” Checked 12 December 2026.
- Google Search Central, [Troubleshoot Google Search crawling errors](https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors): “If you removed the page and there's no replacement page on your site with similar content, return a 404 (not found) or 410 (gone) response (status) code for the page.” Checked 12 December 2026.
- Needle's own rule: a 503, 401, 403 or 429 gives no finding, because servers that are down for a while, firewalls and bot checks answer with them too, so they may answer only Needle's check. A status of 600 or more, such as the 999 some sites answer to automated checks, isn't a standard HTTP status, so it gives none either.
