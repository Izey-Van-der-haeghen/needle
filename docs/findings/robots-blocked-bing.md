# robots.txt blocks Bing from this page

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `robots-blocked-bing` · **Area** Indexing · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **robots.txt blocks Bing from this page**
>
> The rule Disallow: /guide/ stops Bingbot from reading it, so Bing and Microsoft Copilot can't use its content.
>
> **Fix:** Allow the path for Bingbot (or for all crawlers) in /robots.txt if the page should be found in Bing and Copilot.

<!-- /generated -->

## When Needle shows it

Needle matches `/robots.txt` to this page's path for Bingbot as Bing describes: the group for bingbot if there is one, otherwise the group for msnbot, otherwise the group for `*`. It shows this finding when Bingbot may not read the page while Googlebot may, or Needle couldn't tell for Googlebot. When both are blocked, [robots.txt blocks Google from this page](robots-blocked.md) says so instead.

Bing's index feeds Microsoft Copilot's answers, so neither Bing nor Copilot can use the content of a page Bingbot can't read. A rule in a group for bingbot is easy to forget when the site was only ever tested with Google.

## How to fix it

1. Open `/robots.txt` and find the rule the finding quotes.
2. If the page should be found in Bing and Copilot, remove or narrow that rule in the bingbot (or msnbot) group, or add an `Allow:` rule for the path.
3. If a bingbot group exists only to slow Bing down, remember that Bing then ignores the `*` group: copy the rules you want to keep into it.

## Sources

- Bing Webmaster Blog, [To crawl or not to crawl, that is BingBot’s question](https://blogs.bing.com/webmaster/2012/5/To-crawl-or-not-to-crawl,-that-is-BingBot-s-questi/): “If there is no specific set of directives for the bingbot or msnbot user agent, then BingBot will honor the default set of directives, defined with the wildcard user agent.” Checked 11 December 2026.
- Bing Webmaster Blog, [To crawl or not to crawl, that is BingBot’s question](https://blogs.bing.com/webmaster/2012/5/To-crawl-or-not-to-crawl,-that-is-BingBot-s-questi/): “If you have a specific set of directives for the msnbot user agent (but not for the bingbot user agent), BingBot will honor these.” Checked 11 December 2026.
- Bing Search Blog, [Your content, your choice: clearer preferences for training and grounding](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/): “These settings govern use of content, not crawl access. An Allow setting does not override a robots.txt rule blocking Bingbot from crawling.” Checked 11 December 2026.
