# Links without text

<!-- generated:facts (node tools/docs.mjs) -->
**ID** `a11y-link-name` · **Area** Accessibility · **Severity** Medium · **Left out on noindex pages** No

As Needle shows it:

> **1 link without text**
>
> A screen reader announces these as a link without saying where it leads. Often it is an image or icon link without alt text.
>
> **Fix:** Give each link text, or alt text on the image inside it. For an icon-only link, add an aria-label.

<!-- /generated -->

## When Needle shows it

Needle reads every link on the page (`<a href>`, same-page `#` links included) and shows this finding for each link that has no name. A link has a name when any of these gives it text:

- its own text, outside anything marked `aria-hidden="true"`;
- an image inside it with `alt` text or a `title`, an `<svg>` with a `<title>`, or an element inside it with `aria-label`;
- its own `aria-label`, `aria-labelledby` pointing to an element with text, or `title`;
- generated text from CSS (`::before` or `::after`), on the link or inside it.

Icon fonts draw their icons from the Unicode Private Use Area, so a link whose only content is such an icon has no name. Zero-width characters don't count either. A link with `role="button"` is checked as a button instead.

Hidden links (`display: none`, `visibility: hidden`, `hidden`, `aria-hidden="true"` or `inert`, or inside one) are left out. A link whose content sits in a custom element or a shadow root can't be read: the card counts it as not checked.

A link whose only content is a content image without an `alt` attribute is counted once, under [Images without an alt attribute](img-alt.md): adding the alt text fixes both. Other image links without a name, such as a logo in the header, stay in this finding.

## How to fix it

Give each link text that says where it leads. For an image link, the image's `alt` text is the link's text:

```html
<a href="/contact/"><img src="envelope.svg" alt="Contact us"></a>
```

For an icon-only link, add an `aria-label`, and hide the icon itself:

```html
<a href="https://www.instagram.com/example" aria-label="Example on Instagram"><i class="icon-instagram" aria-hidden="true"></i></a>
```

## Sources

- HTML Standard, [Embedded content: images](https://html.spec.whatwg.org/multipage/images.html): “When an a element that creates a hyperlink, or a button element, has no textual content but contains one or more images, the alt attributes must contain text that together convey the purpose of the link or button.” Checked 12 December 2026.
- web.dev, [Labels and text alternatives](https://web.dev/articles/labels-and-text-alternatives): “Similar to buttons, links primarily get their accessible name from their text content.” Checked 12 December 2026.
- web.dev, [Labels and text alternatives](https://web.dev/articles/labels-and-text-alternatives): “An image wrapped in a link should use the img's alt attribute to describe where the user will navigate to if they click the link” Checked 12 December 2026.
- Needle's own rule: a link whose only content is a content image without an `alt` attribute is counted under Images without an alt attribute, not here, so one problem isn't shown twice.
