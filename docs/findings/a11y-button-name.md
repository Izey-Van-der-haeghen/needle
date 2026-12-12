# Buttons without a name

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `a11y-button-name` · **Area** Accessibility · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it, case by case:

*a button without text*

> **1 button without a name**
>
> A screen reader announces these only as "button", so people can't tell what they do.
>
> **Fix:** Give each button text. For an icon-only button, add an aria-label that says what it does.

*an image button without alt text*

> **1 image button without alt text**
>
> Without alt text, a screen reader can't say what an image button does.
>
> **Fix:** Give each image button an alt text that says what it does, such as alt="Search".

*both*

> **2 buttons without a name or alt text**
>
> A screen reader can't say what these buttons do: some have no text, and the image buttons have no alt text.
>
> **Fix:** Give each button text, or an aria-label for an icon-only button. Give each image button an alt text that says what it does.

<!-- /generated -->

## When Needle shows it

Needle reads every button on the page: `<button>`, `<input>` of type button, submit, reset or image, and any element with `role="button"`. It shows this finding for each button that has no name:

- A `<button>` or `role="button"` element has a name when its text, an image's `alt` text, an `<svg>` `<title>`, an `aria-label` inside it, its own `aria-label`, `aria-labelledby`, `title` or a `<label>` gives it text. Generated text from CSS counts; an icon-font glyph doesn't.
- An `<input type="button">` needs a `value` (or a label).
- Submit and reset inputs always have a name: the browser gives them one.
- An `<input type="image">` needs `alt` text. Without it, the title says "image button without alt text": browsers then fall back to a general word, which doesn't say what the button does.

Hidden buttons are left out. A button whose content sits in a custom element or a shadow root can't be read: the card counts it as not checked.

A button whose only content is a content image without an `alt` attribute is counted once, under [Images without an alt attribute](img-alt.md): adding the alt text fixes both. Other image buttons without a name, such as a small icon, stay in this finding.

## How to fix it

Give each button text that says what it does. For an icon-only button, add an `aria-label` and hide the icon:

```html
<button type="button" class="modal__close" aria-label="Close"><i class="icon-x" aria-hidden="true"></i></button>
```

For an image button, write the action in its `alt` text:

```html
<input type="image" src="search.svg" alt="Search">
```

## Sources

- web.dev, [Labels and text alternatives](https://web.dev/articles/labels-and-text-alternatives): “If a name is not present, then a screen reader only announces the element's role.” Checked 12 December 2026.
- web.dev, [Labels and text alternatives](https://web.dev/articles/labels-and-text-alternatives): “When working with icon buttons, it can be helpful to give them an explicit accessible name using the aria-label attribute.” Checked 12 December 2026.
- web.dev, [Labels and text alternatives](https://web.dev/articles/labels-and-text-alternatives): “Similarly, if an `<input type="image">` element is used to create an image button, it should contain alt text that describes the action that occurs when the user clicks on the button” Checked 12 December 2026.
- Needle's own rule: a button whose only content is a content image without an `alt` attribute is counted under Images without an alt attribute, not here, so one problem isn't shown twice.
