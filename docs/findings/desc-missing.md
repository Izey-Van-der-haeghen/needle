# No meta description

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `desc-missing` · **Area** Content · **Severity** Medium · **Left out on noindex pages** Yes

As Needle shows it:

> **No meta description**
>
> Google then writes its own snippet from page text.
>
> **Fix:** Write a description of about 120–155 characters that says what the reader gets.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the page has no `<meta name="description">`, or one without text.

Google then writes the snippet under the title link from text on the page. That can work well, but you don't choose what it says. For a description outside `<head>`, see [Meta description outside `<head>`](desc-body.md).

## How to fix it

Add a description in `<head>` that says what the reader gets on this page:

```html
<meta name="description" content="How to remove, clean and refit a bicycle chain in six steps, with the tools you need and the mistakes to avoid.">
```

Write one for each page; about 120 to 155 characters fits a desktop result. In a CMS, the SEO description field usually sets it.

## Sources

- Google Search Central, [Control your snippets in search results](https://developers.google.com/search/docs/appearance/snippet): “Snippets are primarily created from the page content itself. However, Google sometimes uses the meta description HTML element if it might give users a more accurate description of the page than content taken directly from the page.” Checked 11 December 2026.
- Google Search Central, [Control your snippets in search results](https://developers.google.com/search/docs/appearance/snippet): “Create unique descriptions for each page on your site” Checked 11 December 2026.
