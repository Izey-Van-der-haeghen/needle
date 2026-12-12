# The page reloads itself with a meta refresh or Refresh header

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `meta-refresh-reload` · **Areas** Technical or Indexing · **Severity** Low · **Left out on noindex pages** No

As Needle shows it, case by case:

*Every 1 to 72,000 seconds, in the server HTML*

> **This page reloads itself every 300 seconds (meta refresh)**
>
> A timed reload can interrupt people who read slowly or use a screen reader. WCAG 2.2 counts it as a failure when visitors can't turn it off (technique F41).
>
> **Fix:** Remove the timed reload, or give visitors a way to turn it off.

*At once, in the server HTML*

> **This page reloads itself at once (meta refresh)**
>
> The server sent Needle, which asks without your cookies, a page that reloads itself as soon as it loads. Google says its renderer clears cookies between page loads, so if visitors without cookies always get this page, Google may never get past it.
>
> **Fix:** Send the page itself to visitors without cookies. If the reload is there to set a cookie, set it without reloading.

*Every 1 to 72,000 seconds, in the Refresh header*

> **This page reloads itself every 300 seconds (Refresh header)**
>
> A timed reload can interrupt people who read slowly or use a screen reader.
>
> **Fix:** Remove the timed reload, or give visitors a way to turn it off.

*At once, in the Refresh header*

> **This page reloads itself at once (Refresh header)**
>
> The server sent Needle, which asks without your cookies, a page that reloads itself as soon as it loads. Google says its renderer clears cookies between page loads, so if visitors without cookies always get this page, Google may never get past it.
>
> **Fix:** Send the page itself to visitors without cookies. If the reload is there to set a cookie, set it without reloading.

<!-- /generated -->

## When Needle shows it

Needle requests the page's address again, without your cookies, and reads the refresh the server's answer asks for, as [The page redirects with a meta refresh or Refresh header](meta-refresh.md) does: of the `Refresh` header and the valid `<meta http-equiv="refresh">` tags in the HTML the server sent, the one Chrome follows, the soonest. It shows this finding when that refresh loads this same page again (the same address, ignoring `#fragments` and tracking parameters):

- Every 1 to 72,000 seconds (20 hours): Low, under Technical. A news page that reloads itself every few minutes is a common case. For a meta tag, the explanation also names WCAG's failure technique F41. A reload after more than 72,000 seconds is shown in the Server answer card but not judged.
- At once (0 seconds): Low, under Indexing. The server sent Needle a page that only reloads itself, for example to set a cookie, a language or a consent choice first. Visitors and crawlers without that cookie may get the same page again and again.

A refresh to a `#fragment` of this very address, such as `content="0; url=#main"`, loads nothing: browsers only scroll to that part of the page. Needle shows it in the Server answer card as information and doesn't show this finding.

As for [a refresh to another address](meta-refresh.md), Needle only reads the refresh when the server answered 2xx for this address, without a redirect and without a bot check page, and a refresh that is only inside `<noscript>` is shown but not judged.

## How to fix it

- For a timed reload: remove it, or update the part that changes with JavaScript instead of reloading the whole page. If the page must reload, give visitors a control to turn it off or to set the interval.
- For a reload at once: send the page itself to visitors without cookies. If the reload is there to set a cookie, set it in the server's answer (a `Set-Cookie` header) or with JavaScript, and show the page in the same answer.
- Remove the `<meta http-equiv="refresh">` tag from the template, or the `Refresh` header from the server or CDN configuration. Then audit the page again: the Server answer card in the Technical tab shows the refresh the server's answer still has.

## Sources

- WHATWG, [HTML Standard, the meta element's Refresh state](https://html.spec.whatwg.org/multipage/semantics.html): “A news organization's front page could include the following markup in the page's head element, to ensure that the page automatically reloads from the server every five minutes:”, followed by the example `<meta http-equiv="Refresh" content="300">`. Checked 12 December 2026.
- WHATWG, [HTML Standard, the document lifecycle](https://html.spec.whatwg.org/multipage/document-lifecycle.html), on a response with a Refresh header, before the page's own markup is read: “Run the shared declarative refresh steps with document and value.” Checked 12 December 2026.
- Google Search Central, [Fix Search-related JavaScript problems](https://developers.google.com/search/docs/crawling-indexing/javascript/fix-search-javascript): “WRS does not retain state across page loads:” and “HTTP Cookies are cleared across page loads.” Checked 12 December 2026.
- W3C WAI, [Technique F41: Failure of Success Criteria 2.2.1, 2.2.4, and 3.2.5 due to using meta refresh to reload the page](https://www.w3.org/WAI/WCAG22/Techniques/failures/F41): “If the time interval is too short, and there is no way to turn auto-refresh off, people who are blind will not have enough time to make their screen readers read the page before the page refreshes unexpectedly and causes the screen reader to begin reading at the top.” Checked 12 December 2026.
- W3C WAI, [Technique F41: Failure of Success Criteria 2.2.1, 2.2.4, and 3.2.5 due to using meta refresh to reload the page](https://www.w3.org/WAI/WCAG22/Techniques/failures/F41), in its test: “Check that the numerical value for seconds until refresh in the content attribute is less than 1 or greater than 72000.” and “Check if the user is provided an opportunity to turn off, extend, or adjust the timing of the page refresh.” Checked 12 December 2026.
- WHATWG, [HTML Standard, navigation and session history](https://html.spec.whatwg.org/multipage/browsing-the-web.html), in the steps to navigate, which a refresh runs: when “url equals navigable's active session history entry's URL with exclude fragments set to true; and url's fragment is non-null, then: Navigate to a fragment” and return. Checked 12 December 2026.
