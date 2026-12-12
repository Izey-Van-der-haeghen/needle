# Form fields without a label

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `a11y-field-label` · **Area** Accessibility · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **1 form field without a label**
>
> A screen reader announces such a field without saying what to enter.
>
> **Fix:** Give each field a visible `<label for="…">`. Where a visible label isn't possible, add an aria-label.

<!-- /generated -->

## When Needle shows it

Needle reads every form field on the page: each `<input>` (not hidden, and not a button), `<select>` and `<textarea>`. A field has a name when any of these gives it text:

- a `<label>`, with `for="…"` or wrapped around the field: its text, or an image's `alt` text or an `aria-label` inside it (a colour swatch with `<img alt="Red">` in its label is named "Red");
- `aria-label`, or `aria-labelledby` pointing to an element with text;
- `title`;
- `placeholder` or `aria-placeholder`, on a text field (text, search, email, URL, phone, password, number) or a `<textarea>`.

It shows this finding for each field with none of these. Fields that are hidden (`display: none`, `visibility: hidden`, `hidden`, `aria-hidden="true"` or `inert`, or inside one) are left out. Needle never reads what is typed in a field.

Needle can't see fields inside a shadow root or an iframe. A placeholder counts as a name because browsers use it as one, but it disappears as soon as someone types: a visible label is better.

The crosshair next to each field shows it on the page. The On-page tab's Accessibility basics card lists the fields too, with where each one sits.

## How to fix it

Give each field a visible label that says what to enter, and connect it with `for` and `id`:

```html
<label for="email">Email address</label>
<input type="email" id="email" name="email" autocomplete="email">
```

Where a visible label isn't possible (a search field next to a search button), add an `aria-label`:

```html
<input type="search" name="q" aria-label="Search the site">
```

In a form plugin, the field's "label" setting usually does this; check that it isn't set to hidden without a replacement.

## Sources

- HTML Standard, [Forms](https://html.spec.whatwg.org/multipage/forms.html): “The label element represents a caption in a user interface.” Checked 12 December 2026.
- web.dev, [Forms](https://web.dev/learn/accessibility/forms): “Labels inform a user about the purpose of a field, if the field is required, and can also provide information about the field requirements, such as input format.” Checked 12 December 2026.
- web.dev, [Forms](https://web.dev/learn/accessibility/forms): “Without this context, a user might not understand how to fill out the fields in the form.” Checked 12 December 2026.
- web.dev, [Labels and text alternatives](https://web.dev/articles/labels-and-text-alternatives): “If a name is not present, then a screen reader only announces the element's role.” Checked 12 December 2026.
