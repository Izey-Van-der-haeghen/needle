# Much of the text needs JavaScript

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `js-content` · **Area** Technical · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it, case by case, for example:

*When no heading, link or JSON-LD type appears only after JavaScript, or Needle couldn't compare them*

> **Much of the text needs JavaScript**
>
> Crawlers that don't run JavaScript miss it. Google says not all bots can run JavaScript, and several AI vendors don't say whether their crawlers do.
>
> **Fix:** Render the main content on the server (server-side rendering or pre-rendering).

*When headings, links or JSON-LD types appear only after JavaScript*

> **Much of the text needs JavaScript**
>
> Crawlers that don't run JavaScript miss it. Google says not all bots can run JavaScript, and several AI vendors don't say whether their crawlers do. Only after JavaScript: 1 heading, 1 link and JSON-LD types (WebPage).
>
> **Fix:** Render the main content on the server (server-side rendering or pre-rendering).

When Needle has read the server HTML, the explanation names what only appears after JavaScript: how many headings and links, and which JSON-LD types. So it differs from page to page.

<!-- /generated -->

## When Needle shows it

Needle counts the words in the HTML the server sends and in the page after JavaScript has run, the same way for both (body text, without scripts, styles and templates). It shows this finding when the server HTML has fewer than 70% of the words of the rendered page, and only when the server answered this address itself with a 2xx page: not a redirect, a bot wall, an error page or a refresh that moves on at once (Needle then compares nothing). Needle also names the headings, links and JSON-LD types that appear only after JavaScript; "Show N on page" in the Technical tab's "What crawlers without JavaScript get" marks them.

Google runs JavaScript, though not always right away, and says not all bots can. Crawlers that don't run it only see the server HTML. Of the AI vendors' own pages on their crawlers that Needle quotes, only Apple's says its crawler may render a page; OpenAI's, Anthropic's, Perplexity's, Meta's, Amazon's and DuckDuckGo's don't say. Needle doesn't count on a crawler running JavaScript when its maker doesn't say so: that is Needle's own rule. Tests by others, such as Vercel's of December 2024, found that several AI crawlers don't run it. They are listed under Further reading, not as sources.

## How to fix it

- Render the main content on the server: server-side rendering, static generation or pre-rendering, depending on your framework.
- Keep the text, headings and links that matter in the HTML the server sends; load only extras with JavaScript.
- Compare the two versions yourself: view the page source (server HTML) against the Elements panel of the developer tools (rendered page).

## Sources

- Google Search Central, [Understand the JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics): “Keep in mind that server-side or pre-rendering is still a great idea because it makes your website faster for users and crawlers, and not all bots can run JavaScript.” Checked 11 December 2026.
- Apple Support, [About Applebot](https://support.apple.com/en-us/119829): “Applebot may render the content of your website within a browser.” Checked 11 December 2026.
- Needle's own rule: a crawler whose maker doesn't say that it runs JavaScript is taken to read only the server HTML. The 70% line between the server HTML and the rendered page is Needle's own too; Google publishes no threshold.

## Further reading

- Vercel, [The rise of the AI crawler](https://vercel.com/blog/the-rise-of-the-ai-crawler), 17 December 2024: a test by others, not a vendor's documentation. “The results consistently show that none of the major AI crawlers currently render JavaScript.” The crawlers it names are OpenAI's, Anthropic's, Meta's, ByteDance's and Perplexity's; it found that Applebot and Google's Gemini do render it. Checked 11 December 2026.
