# Cloudflare may also block AI bots

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `ai-cloudflare` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **Cloudflare may also block AI bots**
>
> This robots.txt is managed by Cloudflare. Its AI Crawl Control can turn AI bots away at the network level (HTTP 403 or 402), even ones robots.txt allows; Needle can't see that from your browser.
>
> **Fix:** Check AI Crawl Control in the Cloudflare dashboard and allow the AI answer bots you want.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the site's robots.txt contains Cloudflare's managed block (the line "BEGIN Cloudflare Managed content"). That tells Needle the site is behind Cloudflare with its robots.txt setting on.

Cloudflare's AI Crawl Control can also block AI crawlers at the network level: it answers them with an HTTP 403 (Forbidden) or 402 (Payment Required) instead of the page, even when robots.txt allows them. Needle runs in your browser, so it can't see what Cloudflare answers to a bot. That is why the finding says "may".

## How to fix it

1. In the Cloudflare dashboard, open AI Crawl Control.
2. Check which crawlers are blocked, and allow the AI answer bots you want (see [robots.txt blocks AI answer bots](ai-blocked.md) for which ones keep a site out of answers).
3. Check that the managed robots.txt says what you want too: it is added in front of your own file.

## Sources

- Cloudflare docs, [Manage AI crawlers](https://developers.cloudflare.com/ai-crawl-control/features/manage-ai-crawlers/): “403 Forbidden: Use this option if you wish to indicate that you do not want the AI crawler to access your content.” Checked 11 December 2026.
- Cloudflare docs, [Manage AI crawlers](https://developers.cloudflare.com/ai-crawl-control/features/manage-ai-crawlers/): “402 Payment Required: Use this option if you wish to indicate that the AI crawler must pay to access your content.” Checked 11 December 2026.
- Cloudflare docs, [robots.txt setting](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/): “Cloudflare will prepend our managed robots.txt before your existing robots.txt, combining both into a single response.” Checked 11 December 2026.
