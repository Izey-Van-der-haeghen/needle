# Google-Extended is blocked

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `ai-google-extended` · **Area** AI search · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **Google-Extended is blocked**
>
> Google won't use this site to train the future foundation models behind its generative AI products, or to ground those products outside Search, such as Gemini apps. Google Search, including AI Mode and AI Overviews, is not affected.
>
> **Fix:** Allow Google-Extended in robots.txt if you want your pages eligible to appear in Gemini apps' answers; leave it blocked if you don't.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when robots.txt doesn't allow the `Google-Extended` token to read this page, through a group for Google-Extended or, when there is none, the `*` group.

Google-Extended isn't a crawler: Googlebot and Google's other crawlers record it. Google's page says it controls whether content is used to train future generations of Google's foundation models, and to ground Google's generative AI products other than Search. Google's blog names Gemini apps as one of them: sites that allow Google-Extended are eligible to appear in their answers through grounding. It doesn't affect Google Search: AI Overviews and AI Mode have their own setting in Search Console.

A `__usage_ai-training` group doesn't give this finding: Needle reads only the Google-Extended group, or the `*` group when there is none. Google says it intends to support that group in early 2027; until then, the AI tab's card "Can AI products use this page?" notes such a group under Gemini apps.

Blocking it doesn't keep the site's name out of AI answers: Google says models may still mention or link to a site that blocks it, for example when other sites mention it.

The finding is low because blocking it is a choice many sites make on purpose.

## How to fix it

- If you want your pages to be eligible to appear in Gemini apps' answers, and Google's other generative AI products outside Search to use them, allow Google-Extended in robots.txt.
- If you don't, leave it blocked.
- To manage AI Overviews and AI Mode, use the Search generative AI control in Google Search Console, not robots.txt.

## Sources

- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “Google-Extended doesn't impact a site's inclusion in Google Search nor is it used as a ranking signal in Google Search.” Checked 11 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “To manage whether your content is used for grounding in generative AI features on Google Search (such as AI Overviews and AI Mode), use the Search generative AI control in Google Search Console.” Checked 11 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “Google-Extended is a standalone product token that enables web publishers to manage whether content crawled by Google is used for training future generations of foundation models that power commercially available Google generative AI products and services which generate creative or informational output, and grounding (providing content from the Google Search index to the model at prompt time to improve factuality and relevancy) in those Google products, aside from Search and other Search services.” Checked 12 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “In order to maximize efficiency and help websites save bandwidth, Google doesn't run a separate "Google-Extended web crawler".” Checked 11 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “Models may still output references or links to domains that have disallowed Google-Extended.” Checked 12 December 2026.
- Google Crawling Infrastructure, [Overview of the Google-Extended token](https://developers.google.com/crawling/docs/google-extended): “Google intends to support the shared machine-readable training preference signal (with `user-agent: __usage_ai-training`) in early 2027.” Checked 12 December 2026.
- Google Search Central Blog, [Supporting a shared AI training control for websites](https://developers.google.com/search/blog/2026/10/ai-training-control): “Websites that specifically allow Google-Extended are eligible to appear in responses and receive clicks via grounding in Gemini Apps.” Checked 12 December 2026.
