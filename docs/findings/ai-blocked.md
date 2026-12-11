# robots.txt blocks AI answer bots

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `ai-blocked` · **Area** AI search · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **robots.txt blocks 1 AI answer bot**
>
> robots.txt stops OAI-SearchBot from reading this page, so those AI answers will probably leave it out.
>
> **Fix:** Allow these bots in robots.txt if you want to appear in AI answers.

<!-- /generated -->

## When Needle shows it

Needle matches robots.txt to this page's path for the AI bots whose block keeps a site out of answers, and shows this finding when one or more may not read the page. The explanation names them. A bot's own group counts first, otherwise the `*` group; Applebot follows the Googlebot group when robots.txt doesn't name it, as Apple documents. The bots are:

- OAI-SearchBot (ChatGPT search), Claude-SearchBot and Claude-User (Claude), PerplexityBot (Perplexity), Applebot (Siri, Spotlight and Safari), Amzn-SearchBot (Alexa), Meta-WebIndexer (Meta AI) and DuckAssistBot (DuckDuckGo's AI-assisted answers).

Bots that only collect training data (GPTBot, ClaudeBot, Applebot-Extended, Amazonbot, Meta-ExternalAgent, CCBot, Bytespider) don't count: Needle doesn't treat blocking them as leaving the site out of answers. Fetchers that act only on a user's request, such as ChatGPT-User and Perplexity-User, don't count either, because their makers say robots.txt may not apply to them. Google-Extended has its own finding, [Google-Extended is blocked](ai-google-extended.md). Google's AI Overviews and AI Mode show pages Google can index, and Microsoft Copilot draws on Bing: see [robots.txt blocks Google](robots-blocked.md) and [robots.txt blocks Bing](robots-blocked-bing.md).

## How to fix it

If you want to appear in these answers, allow the bots in robots.txt. For example, when a `*` group blocks everything:

```text
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
Allow: /
```

To opt out of training only, block the training bots and leave these answer bots allowed. If the site is behind Cloudflare, check its bot settings too (see [Cloudflare may also block AI bots](ai-cloudflare.md)).

## Sources

- OpenAI, [Overview of OpenAI Crawlers](https://developers.openai.com/api/docs/bots): “Sites that are opted out of OAI-SearchBot will not be shown in ChatGPT search answers, though can still appear as navigational links.” Checked 11 December 2026.
- Anthropic, [Does Anthropic crawl data from the web, and how can site owners block the crawler?](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler): “Disabling Claude-SearchBot on your site prevents our system from indexing your content for search optimization, which may reduce your site's visibility and accuracy in user search results.” Checked 11 December 2026.
- Anthropic, [Does Anthropic crawl data from the web, and how can site owners block the crawler?](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler): “Disabling Claude-User on your site prevents our system from retrieving your content in response to a user query, which may reduce your site's visibility for user-directed web search.” Checked 11 December 2026.
- Perplexity, [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers): “PerplexityBot is designed to surface and link websites in search results on Perplexity.” Checked 11 December 2026.
- Apple Support, [About Applebot](https://support.apple.com/en-us/119829): “If robots instructions don't mention Applebot but mention Googlebot, the Apple robot will follow Googlebot instructions.” Checked 11 December 2026.
- Amazon, [Amazon Web Search crawlers](https://developer.amazon.com/docs/amazonbot/amazonbot): “By permitting Amzn-SearchBot access to your website, your content is eligible to appear in search experiences such as Alexa.” Checked 11 December 2026.
- Meta for Developers, [Meta Web Crawlers](https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers): “Allowing Meta-WebIndexer in your robots.txt file helps us cite and link to your content in Meta's AI products.” Checked 11 December 2026.
- DuckDuckGo Help Pages, [Is DuckAssistBot related to DuckDuckGo?](https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot): “If you’re a publisher, you may opt out of being a potential source for AI-assisted answers by modifying the robots.txt file for your domain(s).” Checked 11 December 2026.
- OpenAI, [Overview of OpenAI Crawlers](https://developers.openai.com/api/docs/bots), on ChatGPT-User: “Because these actions are initiated by a user, robots.txt rules may not apply.” Checked 11 December 2026.
- Perplexity, [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers), on Perplexity-User: “Since a user requested the fetch, this fetcher generally ignores robots.txt rules.” Checked 11 December 2026.
- Google Search Central, [Optimizing your website for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): “To be eligible to be shown in generative AI features on Google Search, a page must be indexed and eligible to be shown in Google Search with a snippet, fulfilling the Search technical requirements.” Checked 11 December 2026.
