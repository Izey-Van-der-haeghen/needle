# Missing pages answer as if they exist

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `soft-404` · **Area** Technical · **Severity** Medium or Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*A 200 without noindex* (Medium)

> **Missing pages answer HTTP 200 (soft 404)**
>
> A made-up address on this site, /needle-404-check-k3x9q2m7a1bz, answered 200 without noindex. Google reports a page that says it doesn't exist but answers 200 as a soft 404.
>
> **Fix:** Make the server answer 404 (or 410) for addresses that don't exist. On a site that routes with JavaScript, redirect to an address that answers 404, or add noindex to the error page.

*On a site JavaScript builds* (Low)

> **Missing pages answer HTTP 200; JavaScript may handle them**
>
> A made-up address on this site, /needle-404-check-k3x9q2m7a1bz, answered 200 with a page that JavaScript builds. If that page says "not found" without noindex, and without a redirect to an address that answers 404, Google reports it as a soft 404. Needle reads only the server's answer, so it can't see what JavaScript does.
>
> **Fix:** Make the server answer 404 (or 410) for addresses that don't exist. On a site that routes with JavaScript, redirect to an address that answers 404, or add noindex to the error page.

<!-- /generated -->

## When Needle shows it

Only after you press **Check how a missing page answers** in the Technical tab's Server answer card. Needle then requests one address on the page's own site that can't exist, `/needle-404-check-` followed by 12 random letters and digits, from inside the tab and without cookies, and reads the server's answer. Each press uses a new address.

Needle shows this finding when that address answers 200 (or another 2xx status) without a redirect (a redirect to the same address under a language, such as `/en/needle-404-check-…`, counts as none) and without `noindex` in a robots or googlebot meta tag or in the X-Robots-Tag header:

- **Medium:** the server wrote a page for an address that doesn't exist, so Google may report pages like it as soft 404s.
- **Low:** the answer looks like a page that JavaScript builds. Its server HTML loads a script and has fewer than 20 words, and this page's own server HTML has fewer than 20 words too (or the server check has no answer). Such a site may answer 200 for every address and show "not found" with JavaScript. Needle reads only the server's answer, so it can't see a JavaScript redirect or a `noindex` that JavaScript adds; Google renders the page and can.

There is no finding when the address answers 404 or 410, or another 4xx status other than 429, or 200 with `noindex` (the result says so, for information). A bot check, 401, 403, 429 or 503 may answer only Needle's check, not Google, so the result says what came back and gives no finding. A redirect to another page gives [Missing pages redirect to another page](soft-404-redirect.md) instead, and a server error [Missing pages answer with a server error](missing-page-error.md).

The finding is about the whole site, so it stays on a page that is noindex. A new audit or Refresh clears it until you press the button again.

## How to fix it

- Make the server answer 404 for addresses that don't exist, or 410 for pages removed for good. A custom error page can stay: it can say "not found" and link to search or the home page, as long as its status is 404.
- Look for a catch-all route or rewrite rule that sends every address to one template with status 200, and make it answer 404 when nothing matches.
- On a site that routes with JavaScript (a single-page app), where the server can't tell which addresses exist: redirect in JavaScript to an address that answers 404, such as `/not-found`, or add `<meta name="robots" content="noindex">` to the error page with JavaScript.
- Then press **Check how a missing page answers** again.

## Sources

- Google Search Central, [Troubleshoot Google Search crawling errors](https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors): “A soft 404 error is when a URL that returns a page telling the user that the page does not exist and also a 200 (success) status code.” Checked 12 December 2026.
- Google Search Console Help, [Page indexing report](https://support.google.com/webmasters/answer/7440203), on soft 404: “This means that it returns a user-friendly "not found" message but not a 404 HTTP response code.” Checked 12 December 2026.
- Google Search Console Help, [Page indexing report](https://support.google.com/webmasters/answer/7440203): “We recommend returning a 404 response code for truly "not found" pages” Checked 12 December 2026.
- Google Crawling Infrastructure, [How HTTP status codes affect Google's crawlers](https://developers.google.com/crawling/docs/troubleshooting/http-status-codes): “If the content suggests an error for Google Search, an empty page or an error message, Search Console will show a soft 404 error.” Checked 12 December 2026.
- Google Search Central, [Understand JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “Googlebot queues all pages with a 200 HTTP status code for rendering, unless a robots meta tag or header tells Google not to index the page.” Checked 12 December 2026.
- Google Search Central, [Understand JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), on single-page apps: “Use a JavaScript redirect to a URL for which the server responds with a 404 HTTP status code (for example /not-found).” Checked 12 December 2026.
- Google Search Central, [Understand JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “Add a `<meta name="robots" content="noindex">` to error pages using JavaScript.” Checked 12 December 2026.
- Needle's own rule: the made-up address, and the limit of 20 words under which Needle reads a server answer as a page JavaScript builds. A short error page the server writes has few words too, so this page's own server HTML must also be under the limit before Needle says JavaScript may handle missing pages.
