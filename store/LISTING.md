# Chrome Web Store listing: Needle

Copy these into the developer dashboard. Everything here is English, the only language of the listing.

## Store listing tab

**Name** (from the manifest, 33/75 characters)
Needle: all-in-one SEO & GEO tool

**Summary** (from the manifest, 129/132 characters)
Audit any page for SEO, GEO and AEO in one click: meta tags, headings, links, images, schema, robots.txt, speed and AI readiness.

**Category**
Developer Tools

**Language**
English

**Description**

Needle audits the page in your tab for Google and for AI search, and tells you what to fix first. Open it on a page and you get a verdict first, with the details one click away.

It installs with five permissions and no warning, and asks for access to other websites only when a feature needs it. No server, no analytics, no ads, no upsells, and no tabs opened on install or update. Where its rules rest on Google's, Bing's or the AI companies' documentation, each finding's page quotes it; where a rule or limit is Needle's own, the page says so. The code is open (MIT).

One tool for classic SEO and for optimising for AI search, whatever you call it: GEO (generative engine optimisation), AEO (answer engine optimisation), LLMO (large language model optimisation) or AI SEO. Needle checks what lets AI search, such as ChatGPT search, Claude, Perplexity, Microsoft Copilot and Google's AI Overviews, reach and quote a page.

Built to WCAG 2.2 AA in light and dark, and fully usable by keyboard.

HAND IT OFF
• "Fix this first": the problems from every check in one list, most important first, with who usually fixes each one and how big the fix is, shown on the page in one click
• What changed and what you fixed since your last audit of a page, with a button that reloads the page and checks it again
• Copy all issues as a Markdown list for a developer or writer, or as a ready-made prompt for your AI assistant; ten common fixes, such as a title or alt text, get a prompt of their own
• "Learn more" on every problem: how Needle decides, quoting the official source with the date it was checked, or saying that the rule is Needle's own
• Download an HTML audit report, export comparisons as CSV or Markdown, copy links, images and results as a table

ON-PAGE
• Indexability verdict: HTTP status, redirects (also meta refresh), robots meta and googlebot tags, X-Robots-Tag, robots.txt and canonical, each with a plain-language fix
• Title and meta description with character count, pixel width and a Google result preview with favicon and site name, plus whether Google may rewrite the title, for the reasons Google names
• Heading outline with skipped levels, shown on the page if you want
• Links by page region (header, menu, breadcrumb, main content, sidebar, footer), nofollow, sponsored and ugc, plus an optional check of whether the links work, up to 2,000 different links
• Content images: missing alt text, large files, lazy loading above the fold, missing width and height, unclear file names
• Structured data: JSON-LD checked against Google's required and recommended properties, microdata and RDFa types listed, with suggestions for what to add and starters to paste, filled from what the page shows
• Hreflang validation, Open Graph and X card previews, word counts
• Accessibility basics: form fields without a label, links and buttons without a name, a positive tabindex, ARIA references to missing IDs and alt text that is a file name or a placeholder, with links to full accessibility tools

TECHNICAL
• Server answer, response headers, HTTPS, HSTS and mixed content
• robots.txt matched as Google's open-source parser does, for Google, Bing and AI crawlers, with a tester for changes before you publish them, and the XML sitemap, also compressed or on another website
• What crawlers without JavaScript get: the server's HTML compared with the page after JavaScript, by words, headings, links and JSON-LD types
• How the site answers an address that doesn't exist, such as a soft 404 or a redirect to the home page
• Snippet controls (nosnippet, max-snippet, data-nosnippet) that limit quotes in search and AI Overviews

AI SEARCH
• One verdict per AI product (Google AI Overviews, ChatGPT search, Microsoft Copilot, Perplexity and more), with the rule behind it and what Needle can't see
• Which of 20 AI crawlers and controls your robots.txt allows, grouped by purpose (AI search, training, fetches a user asks for), and which ones actually affect AI answers; Content-Signal and AI training rules explained, for information
• Microsoft Copilot controls with their dates: noarchive and nocache until 1 March 2027, and Bing's new ai-grounding rule from 1 February 2027
• Trust signals (author and author details, dates and whether they agree, sources, About and contact pages, privacy policy, organisation) and how easy the page is to quote
• llms.txt, for information

SPEED AND KEYWORDS
• Core Web Vitals from this visit (largest paint and layout shifts), measured by Chrome on your device, without a key
• Google PageSpeed Insights for mobile and desktop, with real-user Core Web Vitals and their 25-week trend (free Google API key)
• Your own Bing Webmaster Tools data for the page: clicks, impressions, queries, last crawl (free Bing API key)
• Keywords a page ranks for, a site's organic traffic and Google's top 20 for a keyword, through your own DataForSEO account (pay per use, cost shown before every lookup); tick up to 3 results to compare with your page
• Side-by-side comparison with competitor pages (Google positions with DataForSEO), a release check of a staging site against live, and up to 50 pages of one site at once

FOR WRITERS
• Readability with the formula for the page's language (English, Dutch, French, German)
• Most used words and phrases, and where a keyword appears: title, description, headings, URL, first 100 words, alt text

AI AND INTERNATIONAL
• With your DataForSEO account: whether Google shows an AI Overview for a search, which pages it cites, and whether your page is one of them
• Hreflang cluster check: each alternate's status, canonical, noindex and return link (up to 20)
• Is the page in the XML sitemap? Do the http, https, www and non-www versions end on one URL?

WORK THE WAY YOU LIKE
• Popup or side panel (it follows your tabs once you allow access to websites); right-click menu to audit a page or compare a linked page

PRIVATE BY DEFAULT
Needle has no server, no analytics and no ads. It installs with no access to websites. It reads the page you open it on and, in the side panel, the next pages you open on the same website in that tab. With access to websites, the side panel also reads each tab you switch to and each page you open in it. Results stay in your browser. It loads other pages, and contacts Google, Bing or DataForSEO, only when you start a check that says so. It asks for access to other websites only when a feature needs it.

Free and open source (MIT). No account needed for the on-page, technical and AI checks. Source code: github.com/Izey-Van-der-haeghen/needle

WHAT'S NEW IN 1.1.0
• Fix this first: what you fixed since your last audit, “I've fixed it, check again”, who usually fixes each problem and how big the fix is, and a ready prompt for ten common fixes, such as a title or alt text
• Every problem has “Learn more”: a page on how Needle decides, quoting the official documentation with the date it was checked, or saying that the rule is Needle's own
• AI tab: one verdict per AI product, from Google AI Overviews and ChatGPT search to Microsoft Copilot, with the rule behind it and what Needle can't see. Content-Signal and AI training rules in robots.txt are explained, for information
• Bing: robots.txt is checked for Bingbot too, and a page that robots.txt or a noindex keeps from Bing shows in Fix this first. For Copilot, Bing's new ai-grounding rule is read, and noarchive and nocache are dated: Bing stops reading them for Copilot after 1 March 2027
• AI tab: “Dates on this page” compares the dates the page shows with its structured data and meta tags; on article pages, Fix this first lists dates that disagree or lie in the future
• Technical tab: what crawlers without JavaScript get, by words, headings, links and JSON-LD types; meta refresh redirects; compressed sitemaps and sitemaps on other websites; and how a missing page answers
• Technical tab: “Try a change” tests an edited robots.txt for Googlebot, Bingbot and every AI bot Needle checks, before you publish it. Nothing is saved or sent
• On-page: why Google may rewrite your title, the favicon and site name in the result preview, a home page check, accessibility basics and JSON-LD starters to paste
• Speed & keywords: Core Web Vitals from this visit (LCP and CLS), measured by Chrome on your device, with no key and nothing sent
• SERP: tick up to 3 results and compare them with your page, without a second paid search
• Compare: a release check of a staging site against live, and up to 50 pages of one site at once
Every change, version by version: github.com/Izey-Van-der-haeghen/needle/blob/main/CHANGELOG.md

> Replace this section with each new version (the store has no separate field for release notes). The lines are the same as `WHATS_NEW` in `lib/whats-new.js`, which the extension shows after an update.

**Screenshots**: 1280 × 800, see `store/screenshots/`.
**Small promo tile**: 440 × 280, `store/promo-440x280.png`.

## Privacy tab

**Single purpose**
Needle audits the web page in the current tab for search engines, AI search, speed and accessibility basics, and shows what to fix.

**Permission justifications**

- `activeTab`: Needle reads the tab the user opens it on (toolbar button, keyboard shortcut or right-click menu) to audit that page. In the side panel, Chrome keeps this access while the user stays on the same origin in that tab, so Needle also audits the next pages the user opens there; another site or another tab needs a new click or the optional access to websites.
- `scripting`: inject Needle's page reader into that tab when the user opens Needle on it (in the side panel, also into the next same-origin pages the user opens in that tab, and, with the optional access to websites, into each tab the side panel follows), request that site's own files from inside the tab (the page as the server sends it, robots.txt, the sitemaps it names, llms.txt, and, when the user clicks, the home page, its favicon and one made-up address to check how missing pages answer), read the speed measurements the browser recorded for that page, and highlight headings, links or problems on the page when the user asks.
- `storage`: keep audit results (5 minutes to 12 hours), the user's history of audited pages, snapshots for "what changed and what was fixed", settings, the user's last inputs and the user's own API credentials on the device.
- `sidePanel`: show Needle in Chrome's side panel when the user turns that on in Settings, so it can stay open next to the page and audit the next same-origin pages the user opens in that tab or, with the optional access to websites, each tab the user switches to and each page the user opens in it.
- `contextMenus`: add "Audit this page with Needle" and "Compare this link's page with Needle" to the right-click menu.
- Host permissions (optional, requested at runtime): `https://*/*` and `http://*/*` are requested only when the user starts a feature that must reach other websites: checking whether the page's links work, loading competitor pages and hreflang alternates, loading the same page on another host (a release check of staging against live), checking a list of up to 50 pages of one site, reading sitemaps on another website, measuring image file sizes on other servers, reading where a missing page's redirect to another website leads, comparing the http/https and www versions of a site, and letting the side panel follow each tab the user switches to and each page the user opens in it. Once granted, each audit also uses it to read sitemaps on another website that robots.txt names. For the DataForSEO and Bing Webmaster Tools APIs, Needle asks only for `https://api.dataforseo.com/*` or `https://ssl.bing.com/*`, when the user saves or uses their own login or key. The extension works without them.

**Remote code**: No. All code is in the package.

**Data usage** (tick these)
- Website content: yes. Page text, headings, links, images and metadata of the audited page are processed locally; the page address is sent to Google (PageSpeed Insights, Chrome UX Report), Microsoft Bing Webmaster Tools or DataForSEO only when the user starts one of those checks.
- Web history: yes. A local list of the last 50 audited pages (address, title, indexing verdict, score, time), stored on the device only. The address of the audited page goes to Google, Microsoft Bing or DataForSEO only when the user starts one of those checks.
- Authentication information: yes. The user's own DataForSEO login, Google API key and Bing Webmaster Tools API key, stored on the device and sent only to those services.
- All other categories: no.

**Certifications** (tick all three)
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL**: https://izey.dev/needle/privacy/

## Support and links

- Support email (Account tab): hello@izey.dev
- Homepage URL: https://github.com/Izey-Van-der-haeghen/needle
- Support URL: https://github.com/Izey-Van-der-haeghen/needle/issues

## Distribution tab

- Visibility: Public.
- Regions: all.
- Pricing: free.

## Notes for the reviewer (Test instructions → Additional instructions, max 500 characters)

Username and password: leave empty.

No login needed. Open any public page and click the Needle button: the On-page, Technical and AI tabs work without an account. Not needed: speed test and trend (own Google key), Bing data (own Bing key), keyword and SERP lookups (own DataForSEO account). Site access is optional and asked for at runtime only by link checks, Compare, image sizes, the hreflang, www and missing-page checks, sitemaps on other sites and the side panel following tabs; Bing and DataForSEO ask only for their API host.
