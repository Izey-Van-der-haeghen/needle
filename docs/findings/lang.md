# No language on `<html>`

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `lang` · **Area** Content · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **No language on `<html>`**
>
> Screen readers use it to pronounce the page, and translation tools to detect it. Google detects the language itself.
>
> **Fix:** Add lang to `<html>`, for example `<html lang="en-GB">`.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when the `<html>` element has no `lang` attribute, or an empty one.

Google detects the language of a page from its text and ignores `lang`. The attribute matters for readers: screen readers use it to choose their voice and pronunciation, and browsers use it to offer a translation. For the languages of other versions of the page, see [hreflang problems](hreflang.md).

## How to fix it

Add the page's main language to `<html>`, with a country code if the version is meant for one country:

```html
<html lang="en-GB">
```

In a CMS, the site language setting usually sets it.

## Sources

- W3C WAI, [Understanding Success Criterion 3.1.1: Language of Page](https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html): “The default human language of each web page can be programmatically determined.” Checked 11 December 2026.
- W3C WAI, [Understanding Success Criterion 3.1.1: Language of Page](https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html): “Screen readers can load the correct pronunciation rules.” Checked 11 December 2026.
- Google Search Central, [Tell Google about localized versions of your page](https://developers.google.com/search/docs/specialty/international/localized-versions): “Google doesn't use hreflang or the HTML lang attribute to detect the language of a page; instead, we use algorithms to determine the language.” Checked 11 December 2026.
