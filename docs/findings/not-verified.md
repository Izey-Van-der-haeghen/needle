# The server check failed

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `not-verified` · **Area** Indexing · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **The server check failed**
>
> Status, redirects and headers could not be checked.
>
> **Fix:** Check the internet connection and refresh. If it keeps failing while other sites load, the server may block requests without cookies, and Googlebot may be blocked too.

<!-- /generated -->

## When Needle shows it

To read the status, redirects and headers, Needle requests the page's address again from the extension, without your cookies. Needle shows this finding when that request gets no HTTP answer at all: the connection failed, timed out or was refused.

Without that answer Needle can't check the status ([The page answers HTTP …](http-error.md)), redirects ([This URL redirects](redirect.md)), the X-Robots-Tag header ([noindex in the header](noindex-header.md)) or the server HTML that [Server HTML says noindex; JavaScript removes it](noindex-js.md) and [JavaScript changes the canonical](canonical-js.md) compare with the page in your tab. The findings from the page itself still appear.

## How to fix it

1. Check your internet connection and refresh the audit.
2. If it keeps failing while other sites work, open the address in a private window: a page that needs a login or a cookie to load will fail here too.
3. If the site's firewall or bot protection turns away requests without cookies, check that it lets search engine crawlers through. URL Inspection in Google Search Console shows what Googlebot gets.

## Sources

- Needle's own rule: this finding reports a limit of Needle's own check, not a search engine rule. Needle reads status, redirects and headers from a second request made without cookies, and says so when that request fails.
