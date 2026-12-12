# Missing pages redirect to another page

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `soft-404-redirect` · **Area** Technical · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*To the home page*

> **Missing pages redirect to the home page**
>
> A made-up address on this site, /needle-404-check-k3x9q2m7a1bz, redirects to https://www.example.com/. Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.
>
> **Fix:** Answer 404 (or 410) for addresses that don't exist; redirect only pages that moved, to their new address.

*To another page that answers 200*

> **Missing pages redirect to a page that answers 200**
>
> A made-up address on this site, /needle-404-check-k3x9q2m7a1bz, redirects to https://www.example.com/search/. Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.
>
> **Fix:** Answer 404 (or 410) for addresses that don't exist; redirect only pages that moved, to their new address.

<!-- /generated -->

## When Needle shows it

Only after you press **Check how a missing page answers** in the Technical tab's Server answer card. Needle then requests one address on the page's own site that can't exist, `/needle-404-check-` followed by 12 random letters and digits, from inside the tab and without cookies, and follows its redirects. Each press uses a new address.

Needle shows this finding, Medium, when that address redirects and the redirect ends on a page that answers 200 (or another 2xx status):

- **To the home page:** the redirect ends on `/`, `/index.html` (or `.htm`, `.php`), or a language's home such as `/nl-be/`, on the same site, with no query other than tracking parameters such as `utm_source`.
- **To another page:** the redirect ends on any other page that answers 200 without `noindex`, such as a search page (`/?s=…` too) or another site.

There is no finding when the redirect ends on an address that answers 404 or 410: crawlers that follow it still get a 404 or 410. A redirect to the same address under a language, such as `/en/needle-404-check-…`, isn't counted as a redirect: what that address answers decides, as in [Missing pages answer as if they exist](soft-404.md). A redirect to a page that answers 200 with `noindex` is shown for information only. A redirect to a login page gives no finding either: Needle sends no cookies, so it can't tell what logged-in visitors get.

A redirect to another site can't be read from inside the tab. With access to websites, Needle follows it from the extension; without it, the result says that the address redirects, with a button to allow access. A redirect into the local network is never followed. When the redirect ends on a server error, Needle shows [Missing pages answer with a server error](missing-page-error.md) instead.

The finding is about the whole site, so it stays on a page that is noindex. A new audit or Refresh clears it until you press the button again.

## How to fix it

- Answer 404 for addresses that don't exist, or 410 for pages removed for good, instead of redirecting them. A custom error page can stay, as long as its status is 404.
- Redirect only pages that moved, each with a permanent (301) redirect to its new address. Look for a rule that redirects every unknown address to the home page or to search, and limit it to the old addresses it was meant for.
- On a site that routes with JavaScript, a redirect to an address that answers 404, such as `/not-found`, is fine.
- Then press **Check how a missing page answers** again.

## Sources

- Google Search Central, [Troubleshoot Google Search crawling errors](https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors): “Redirecting nonexistent URLs to an unrelated page (such as your home page) or creating fake placeholder content instead of returning a 404 or 410 status code can confuse users and search engines, and Google treats these as soft 404 errors.” Checked 12 December 2026.
- Google Search Central, [Troubleshoot Google Search crawling errors](https://developers.google.com/search/docs/crawling-indexing/troubleshoot-crawling-errors), on removed pages: “If you removed the page and there's no replacement page on your site with similar content, return a 404 (not found) or 410 (gone) response (status) code for the page.” Checked 12 December 2026.
- Google Search Central, [Understand JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), on single-page apps: “Use a JavaScript redirect to a URL for which the server responds with a 404 HTTP status code (for example /not-found).” Checked 12 December 2026.
- Needle's own rule: which addresses count as a home page (the site's root, an index file, or one language segment such as `/nl-be/`, without a query other than tracking parameters) and as a login page (a path segment such as `/login`, `/signin`, `/sso` or `/wp-login.php`, or a host starting with `login.` or `sso.`) is Needle's own reading of an address.
