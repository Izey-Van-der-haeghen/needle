# The page redirects with a meta refresh or Refresh header

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `meta-refresh` · **Area** Indexing · **Severity** High or Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*At once, in the server HTML* (High)

> **This page redirects at once (meta refresh)**
>
> It sends visitors and crawlers to https://www.example.com/new-guide/ as soon as it loads. Google treats an instant refresh as a permanent redirect: it shows the target in search results, not this page.
>
> **Fix:** If the page has moved, use a server-side 301 redirect: Google reads it most reliably, and suggests a refresh only when the server can't redirect. If it hasn't moved, remove the refresh.

*After 1 to 72,000 seconds, in the server HTML* (Medium)

> **This page redirects after 5 seconds (meta refresh)**
>
> It sends visitors to https://www.example.com/new-guide/ after 5 seconds. Google treats a delayed refresh as a temporary redirect: it follows it, but keeps showing this page in search results. WCAG 2.2 counts a timed redirect like this as a failure when visitors can't turn it off (technique F40).
>
> **Fix:** If the page has moved, use a server-side 301 redirect. If it hasn't, remove the refresh.

*After more than 72,000 seconds, in the server HTML* (Medium)

> **This page redirects after 80,000 seconds (meta refresh)**
>
> It sends visitors to https://www.example.com/new-guide/ after 80,000 seconds. Google treats a delayed refresh as a temporary redirect: it follows it, but keeps showing this page in search results.
>
> **Fix:** If the page has moved, use a server-side 301 redirect. If it hasn't, remove the refresh.

*At once, in the Refresh header* (High)

> **This page redirects at once (Refresh header)**
>
> It sends visitors and crawlers to https://www.example.com/new-guide/ as soon as it loads. Google treats an instant refresh as a permanent redirect: it shows the target in search results, not this page.
>
> **Fix:** If the page has moved, use a server-side 301 redirect: Google reads it most reliably, and suggests a refresh only when the server can't redirect. If it hasn't moved, remove the refresh.

*After a delay, in the Refresh header* (Medium)

> **This page redirects after 5 seconds (Refresh header)**
>
> It sends visitors to https://www.example.com/new-guide/ after 5 seconds. Google treats a delayed refresh as a temporary redirect: it follows it, but keeps showing this page in search results.
>
> **Fix:** If the page has moved, use a server-side 301 redirect. If it hasn't, remove the refresh.

<!-- /generated -->

## When Needle shows it

Needle requests the page's address again, without your cookies, and reads the refreshes the server's answer asks for: the `Refresh` header and each valid `<meta http-equiv="refresh">` in the HTML the server sent. When there are several, Needle judges the one Chrome follows: the soonest, and at the same delay the later one, so a meta tag wins a tie with the header. The HTML standard says the first one counts, but Chrome doesn't work that way, so Needle follows Chrome. When the server sends both, the Server answer card in the Technical tab marks the one Chrome doesn't follow as ignored, with the reason. Needle shows this finding when the refresh Chrome follows sends visitors to another address:

- At once (0 seconds): High. The page's verdict becomes Redirected, as for a redirect by the server.
- After a delay: Medium. For a meta tag of up to 72,000 seconds (20 hours), the explanation also names WCAG's failure technique F40.

Needle only reads the refresh when the server answered 2xx for this address, without a redirect and without a bot check page: the refresh of another page isn't this page's. A refresh that is only inside `<noscript>` is shown in the Server answer card but not judged: browsers that run JavaScript ignore it. A refresh to a `javascript:` address does nothing in a browser, so Needle skips it, as browsers do. A refresh that loads this same page again is [The page reloads itself](meta-refresh-reload.md).

## How to fix it

- If the page has moved, replace the refresh with a server-side redirect: a 301 or 308 when the move is permanent, a 302 or 307 when it is temporary. Your host, CMS or CDN usually has a setting for redirects.
- Then link to the new address everywhere: in your menus, in your content, in your sitemap and in hreflang.
- If the page hasn't moved, remove the `<meta http-equiv="refresh">` tag from the template, or the `Refresh` header from the server or CDN configuration.
- Use a refresh only when the server can't redirect. Google treats an instant one (`content="0; url=https://example.com/new/"`) as a permanent redirect, and a delayed one as a temporary redirect, which also keeps visitors waiting.

## Sources

- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “Instant meta refresh redirect: Triggers as soon as the page is loaded in a browser. Google Search interprets instant meta refresh redirects as permanent redirects.” Checked 12 December 2026.
- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “Delayed meta refresh redirect: Triggers only after an arbitrary number of seconds set by the site owner. Google Search interprets delayed meta refresh redirects as temporary redirects.” Checked 12 December 2026.
- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “Permanent redirects: Show the new redirect target in search results.” and “Temporary redirects: Show the source page in search results.” Checked 12 December 2026.
- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “Place the meta refresh redirect either in the <head> element in the HTML or in the HTTP header with server-side code.” Checked 12 December 2026.
- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “If server-side redirects aren't possible to implement on your platform, meta refresh redirects may be a viable alternative.” Its table of redirects is “ordered by how likely Google is able to interpret correctly (for example, a server side redirect has the highest chance of being interpreted correctly by Google)”. Checked 12 December 2026.
- WHATWG, [HTML Standard, the document lifecycle](https://html.spec.whatwg.org/multipage/document-lifecycle.html), on a response with a Refresh header, before the page's own markup is read: “Run the shared declarative refresh steps with document and value.” Checked 12 December 2026.
- WHATWG, [HTML Standard, the meta element's Refresh state](https://html.spec.whatwg.org/multipage/semantics.html): “If urlRecord's scheme is "javascript", then return.” Checked 12 December 2026.
- Chromium source, [http_refresh_scheduler.cc](https://chromium.googlesource.com/chromium/src/+/main/third_party/blink/renderer/core/loader/http_refresh_scheduler.cc), where Chrome schedules each refresh, the header's and then each meta tag's: in `HttpRefreshScheduler::Schedule`, “if (refresh_ && refresh_->delay < delay) return;”. A refresh already scheduled stays only when it is sooner; otherwise the new one replaces it. Checked 12 December 2026.
- W3C WAI, [Technique F40: Failure due to using meta redirect with a time limit](https://www.w3.org/WAI/WCAG22/Techniques/failures/F40): “When this occurs after a time delay, it is an unexpected change of context that may interrupt the user.” and “It is acceptable to use the meta element to create a redirect when the time-out is set to zero, since the redirect is instant and will not be perceived as a change of context.” Checked 12 December 2026.
- W3C WAI, [Technique F40: Failure due to using meta redirect with a time limit](https://www.w3.org/WAI/WCAG22/Techniques/failures/F40), in its test: “Check that the numerical value for seconds until refresh in the content attribute is less than one or greater than 72,000.” and “Check if the user is provided an opportunity to turn off, extend, or adjust the timing of the page refresh.” Checked 12 December 2026.
