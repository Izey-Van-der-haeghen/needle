# Elements with a positive tabindex

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `a11y-tabindex` · **Area** Accessibility · **Severity** Low · **Left out on noindex pages** No

As Needle shows it:

> **1 element with a positive tabindex**
>
> A tabindex above 0 moves an element ahead of the rest of the page in the keyboard order, which is easy to get wrong.
>
> **Fix:** Remove it or use tabindex="0", and put the elements in the right order in the HTML.

<!-- /generated -->

## When Needle shows it

Needle reads every element with a `tabindex` attribute and shows this finding for each one whose value is a whole number above 0, such as `tabindex="3"`. `tabindex="0"` and `tabindex="-1"` are fine, and a value that isn't a number is ignored, as browsers ignore it.

Elements that can't get focus (hidden, or inside `inert`) are left out. An element inside `aria-hidden="true"` is still reported: `aria-hidden` hides it from screen readers, but not from the keyboard.

Needle can't tell whether the order the positive values make is right for this page; it reports them because they are easy to get wrong.

## How to fix it

Remove the positive `tabindex`, or change it to `0`. Then put the elements in the order a reader should reach them in the HTML itself, so the keyboard follows the page:

Before:

```html
<a href="/offer/" tabindex="1">Spring offer</a>
```

After:

```html
<a href="/offer/">Spring offer</a>
```

Use `tabindex="0"` only to let the keyboard reach a custom control, and `tabindex="-1"` for an element that scripts move focus to.

## Sources

- HTML Standard, [User interaction](https://html.spec.whatwg.org/multipage/interaction.html): “Developers should use caution when using values other than 0 or −1 for their tabindex attributes as this is complicated to do correctly.” Checked 12 December 2026.
- web.dev, [Keyboard focus](https://web.dev/learn/accessibility/focus): “The focus order begins with elements that have a positive tabindex attribute (if there are any) and moves from the smallest positive number to the largest (such as 1, 2, 3).” Checked 12 December 2026.
- web.dev, [Keyboard focus](https://web.dev/learn/accessibility/focus): “Caution: In general, you should avoid positive tabindex. Giving focus to non-interactive elements and disrupting the normal focus order may confuse and frustrate your users.” Checked 12 December 2026.
