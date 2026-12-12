# ARIA references to a missing ID

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `a11y-aria-ref` · **Area** Accessibility · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 ARIA reference to a missing ID**
>
> aria-labelledby and aria-describedby take a name or description from the elements whose ids they list. These ids aren't on the page, so that text is missing.
>
> **Fix:** Point them to an id that exists, or remove them.

<!-- /generated -->

## When Needle shows it

Needle reads every `aria-labelledby` and `aria-describedby` attribute on the page and looks up each id it lists (the first 20). It shows this finding once per element and attribute when an id isn't on the page; the example names the missing ids. Elements that are hidden, or inside `aria-hidden="true"` or `inert`, are left out.

`aria-controls` and `aria-owns` aren't checked: menus and dialogs often create the element they point to only when they open.

Needle reads the page once, when you open it. An id that a script adds later, after a click, isn't there yet when Needle reads.

## How to fix it

Point each reference to an id that exists on the page, or remove the attribute:

```html
<input type="email" id="email" aria-describedby="email-hint">
<p id="email-hint">We only use it to send your order confirmation.</p>
```

If a template sets the id on another element, or a plugin renames it, make the two match. Check also that each id is used only once on the page.

## Sources

- web.dev, [ARIA labels and relationships](https://web.dev/articles/aria-labels-and-relationships): “aria-labelledby allows us to specify the ID of another element in the DOM as an element's label.” Checked 12 December 2026.
- web.dev, [ARIA labels and relationships](https://web.dev/articles/aria-labels-and-relationships): “aria-describedby provides an accessible description in the same way that aria-labelledby provides a label.” Checked 12 December 2026.
- Needle's own rule: only `aria-labelledby` and `aria-describedby` are checked, and at most 20 ids of each, so a menu that creates its target later never shows as broken.
