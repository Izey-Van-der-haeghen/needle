# Files loaded over http

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `mixed-content` · **Area** Technical · **Severity** High · **Left out on noindex pages** No

As Needle shows it:

> **1 file loaded over http on an https page**
>
> Browsers block or warn about mixed content.
>
> **Fix:** Load them over https.

<!-- /generated -->

## When Needle shows it

On a page served over https, Needle shows this finding when the page loads a file over plain http: an image, script, iframe, video, audio, `<source>`, stylesheet, embed or object. A relative address counts when the page's base address is http. The finding lists up to 20 of them.

Browsers block most mixed content or upgrade it to https, and they warn about the rest, so the file may be missing from the page. Links to http pages are not mixed content and don't count.

## How to fix it

- Change the addresses to `https://`, or to a relative address on your own site.
- If a file isn't available over https, host it yourself or find another source.
- Look in templates, widgets and old content in the CMS database: an old `http://` image in a post is the most common case.

## Sources

- web.dev, [What is mixed content?](https://web.dev/articles/what-is-mixed-content): “Most browsers now block mixed content for security reasons.” Checked 11 December 2026.
- Needle's own rule: the finding lists at most 20 files; that limit is Needle's own. The page may load more over http.
