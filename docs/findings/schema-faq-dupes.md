# Repeated FAQ questions

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `schema-faq-dupes` · **Area** Structured data · **Severity** Low · **Left out on noindex pages** Yes

As Needle shows it:

> **1 FAQ question repeated**
>
> Usually a template or plugin mistake.
>
> **Fix:** Keep each question once.

<!-- /generated -->

## When Needle shows it

Needle reads the questions in every FAQPage item in the page's JSON-LD and shows this finding when the same question appears more than once. Questions are compared without case and with spaces collapsed. A question's name is read as text, also when the markup tags it with its language (`{"@value": "Wat kost een dak?", "@language": "nl"}`) or gives a list (the first text counts); a name that holds no text, such as a number, isn't compared. The finding lists the repeated ones.

This usually means a template or plugin writes the FAQ twice, or two FAQ blocks overlap. Google no longer shows FAQ rich results, so the markup's value is now mostly for other tools that read it.

## How to fix it

Keep each question once. If two plugins both write FAQ markup, turn it off in one of them.

## Sources

- Google Search Central, [Latest documentation updates](https://developers.google.com/search/updates): “The FAQ rich result feature is no longer shown in Google Search results, as announced in the changelog entry in May 2026.” Checked 11 December 2026.
- Needle's own rule: a repeated question is reported as a sign of a template or plugin error. No search engine documents a rule for repeated FAQ questions.
