# The page points at a local address

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `local-refs` · **Area** Indexing · **Severity** High · **Left out on noindex pages** No

As Needle shows it, case by case:

*The canonical and og:url on a development server*

> **The page points at a local address (localhost:3000)**
>
> It names an address on a local network, which no visitor or search engine can reach, in: canonical, og:url. This is usually left over from development.
>
> **Fix:** Replace local addresses with the live ones.

*A robots.txt Sitemap line on a private network address*

> **The page points at a local address (192.168.1.20)**
>
> It names an address on a local network, which no visitor or search engine can reach, in: robots.txt Sitemap line. This is usually left over from development.
>
> **Fix:** Replace local addresses with the live ones.

<!-- /generated -->

## When Needle shows it

On a page with a public address, Needle shows this finding when one of these names an address on a local network: the canonical (the first `<link rel="canonical">` in `<head>`, or the `Link` header when there is none), the address the page's refresh sends visitors to, an hreflang link, `og:url`, a web address in the page's structured data (JSON-LD: a value that is only an address, not a sentence that starts with one), or a `Sitemap:` line in robots.txt. A local address is `localhost`, a private IP address such as `192.168.1.20` or `10.0.0.2`, a host ending in `.local`, `.internal`, `.lan`, `.home.arpa`, `.home`, `.corp`, `.intranet`, `.private`, `.test`, `.localdomain` or `.ip` (such as `speedport.ip`, a router's address), the router name `fritz.box` and the names under it, or a one-word host such as `http://intranet/`. The finding names the first local host it found, and gives one example for each place.

The refresh is the one [The page redirects with a meta refresh or Refresh header](meta-refresh.md) reads: of the `Refresh` header and the valid `<meta http-equiv="refresh">` tags in the HTML the server sends, the one Chrome follows (the soonest), only when the server answered 2xx for this address, without a redirect and without a bot check page. A refresh that is only inside `<noscript>`, an invalid one and one to a `javascript:` address don't count. A refresh to a local address is also a redirect, so that finding is shown next to this one.

These addresses only work on the developer's own computer or network, so no visitor, search engine or social network can follow them. They are usually left over from development: a site built on `localhost:3000` or on a server in the office, with the site address in the CMS or the build settings never changed for live.

Needle shows nothing on a page that is itself on a local address. Links and images to a local address don't count here: developer documentation often links to `http://localhost:3000` on purpose. The release check in Compare lists them. When the canonical is the local address, this finding takes the place of "The canonical points to another URL": one cause, one finding. In the same way, when the local address is a `Sitemap:` line in robots.txt and no sitemap on the web failed, this finding takes the place of [No valid sitemap found](sitemap.md).

## How to fix it

- Set the live address as the site address in the CMS or in the build settings (for example the base URL of a static site generator), then rebuild the site or clear its cache.
- Check each place the finding names: the canonical, the refresh, the hreflang links, `og:url`, the structured data and the `Sitemap:` lines in robots.txt should all hold full live addresses, such as `https://www.example.com/page/`. A refresh left over from development usually has no place on live: remove it, or use a server-side redirect.
- Refresh the audit in Needle to confirm.

## Sources

- Google Search Central, [How to specify a canonical URL with rel="canonical" and other methods](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls): “Use absolute paths rather than relative paths with the rel="canonical" link element.” Checked 11 December 2026.
- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “Alternate URLs must be fully-qualified, including the transport method (http/https), so:” Checked 11 December 2026.
- Google Search Central, [How Google interprets the robots.txt specification](https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt), on the `sitemap` field: “It must be a fully qualified URL, including the protocol and host, and doesn't have to be URL-encoded.” Checked 11 December 2026.
- The Open Graph protocol, [The Open Graph protocol](https://ogp.me/), on `og:url`: “The canonical URL of your object that will be used as its permanent ID in the graph” Checked 11 December 2026.
- RFC 1918, [Address Allocation for Private Internets](https://www.rfc-editor.org/rfc/rfc1918): “Because private addresses have no global meaning,” Checked 11 December 2026.
- RFC 6761, [Special-Use Domain Names](https://www.rfc-editor.org/rfc/rfc6761), on localhost: “will always resolve to the respective IP loopback address.” Checked 11 December 2026.
- RFC 6761, [Special-Use Domain Names](https://www.rfc-editor.org/rfc/rfc6761), on test names: “for use in networks where test names are known to be handled by an authoritative DNS server in said private network.” Checked 15 December 2026.
- RFC 6762, [Multicast DNS](https://www.rfc-editor.org/rfc/rfc6762), Appendix G, on `.intranet`, `.internal`, `.private`, `.corp`, `.home` and `.lan`: “the following top-level domains have been used on private internal networks” Checked 15 December 2026.
- RFC 8375, [Special-Use Domain 'home.arpa.'](https://www.rfc-editor.org/rfc/rfc8375): “Names ending with '.home.arpa.' reference a zone that is served locally” Checked 15 December 2026.
- Google Search Central, [Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects): “Place the meta refresh redirect either in the `<head>` element in the HTML or in the HTTP header with server-side code.” Checked 12 December 2026.
- Needle's own rule: which hosts count as local (one-word hosts; the `.local`, `.internal`, `.lan`, `.home.arpa`, `.home`, `.corp`, `.intranet`, `.private`, `.test`, `.localdomain`, `.localdomain6` and `.ip` endings, none of which is a top-level domain on the public web; `fritz.box`, a router's name under the public `.box` domain, and the names under it; and the shared range 100.64.0.0/10 next to the private ranges), leaving links and images out, and the severity High are Needle's own choices.
