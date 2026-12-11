# An H1 is hidden on the page

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `h1-hidden` · **Area** Content · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **An H1 is hidden on the page**
>
> Visitors don't see it at this screen size. If it holds the main topic, the visible page has no main heading.
>
> **Fix:** Check that the visible page shows its main heading. Show the hidden H1, or remove it.

<!-- /generated -->

## When Needle shows it

Needle shows this finding when an `<h1>` on the page is hidden from readers: it has the `hidden` attribute, is styled `display: none` or `visibility: hidden`, or sits inside an element that is. `aria-hidden` doesn't count, because the text is still on screen.

Needle checks at the size of your browser window. An H1 that only a mobile or desktop layout hides is common in responsive themes; if it holds the main topic, the visible page has no main heading at that size. A page without any H1 gives [No H1 heading](h1-missing.md) instead.

## How to fix it

1. Check at a phone and a desktop width which heading the visible page shows as its main one.
2. If the hidden H1 holds the main topic, show it, or move the H1 to the heading that is visible.
3. If it is a leftover of the theme, remove it.

## Sources

- W3C WAI, [Headings](https://www.w3.org/WAI/tutorials/page-structure/headings/): “Headings communicate the organization of the content on the page.” Checked 11 December 2026.
- Needle's own rule: a main heading that readers don't see at the current screen size is Needle's concern for readers; no search engine documents a rule for hidden headings.
