# Google-Extended is blocked

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `ai-google-extended` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **Google-Extended is blocked**
>
> Google won't use this site to train or ground Gemini (Gemini apps, Vertex AI). Google Search, including AI Overviews, is not affected.
>
> **Fix:** Allow Google-Extended in robots.txt if you want Gemini apps to use and cite your pages; leave it blocked if you don't.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when robots.txt doesn't allow the `Google-Extended` token to read this page, through a group for Google-Extended or, when there is none, the `*` group.

Google-Extended isn't a crawler: Googlebot and Google's other crawlers record it. Google's page says it controls whether content is used to train future generations of Google's foundation models, and to ground Google's generative AI products other than Search. It doesn't affect Google Search: AI Overviews and AI Mode have their own setting in Search Console.

The finding is low because blocking it is a choice many sites make on purpose.

## How to fix it

- If you want Google's generative AI products outside Search to use and cite your pages, allow Google-Extended in robots.txt.
- If you don't, leave it blocked.
- To manage AI Overviews and AI Mode, use the Search generative AI control in Google Search Console, not robots.txt.

## Sources

- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “Google-Extended doesn't impact a site's inclusion in Google Search nor is it used as a ranking signal in Google Search.” Checked 11 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “To manage whether your content is used for grounding in generative AI features on Google Search (such as AI Overviews and AI Mode), use the Search generative AI control in Google Search Console.” Checked 11 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “Google-Extended is a standalone product token that enables web publishers to manage whether content crawled by Google is used for training future generations of foundation models that power commercially available Google generative AI products and services” Checked 11 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “In order to maximize efficiency and help websites save bandwidth, Google doesn't run a separate "Google-Extended web crawler".” Checked 11 December 2026.
