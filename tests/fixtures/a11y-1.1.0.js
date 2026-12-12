// The accessibility part of content.js's ANALYZE_ONPAGE reply (step 20, N2), for popup tests: three form
// fields without a label (footer, header, main), an icon link, an image button without alt text and an
// aria-describedby to a missing id. The demo page has none of these (C14), so tests add this to it.
const item = (i, desc, over = {}) => ({ i, tag: desc.match(/^[a-z0-9-]+/)[0], desc, context: "main", ...over });

export const A11Y_PROBLEMS = {
  v: 1,
  checked: { fields: 12, links: 40, buttons: 6, tabindex: 2, aria: 1 },
  counts: { fieldsNoLabel: 3, linksNoName: 1, buttonsNoName: 1, positiveTabindex: 0, ariaMissingRefs: 1, notChecked: 0 },
  items: {
    fieldsNoLabel: [item(0, "input[type=email][name=email]", { context: "footer" }), item(1, "input[type=search][name=q]", { context: "header" }), item(2, "select[name=size]")],
    linksNoName: [item(3, "a.icon", { href: "https://www.riverside-bikes.example/contact/" })],
    buttonsNoName: [item(4, "input[type=image][name=go]", { image: true })],
    positiveTabindex: [],
    ariaMissingRefs: [item(5, "input#mail", { attr: "aria-describedby", ids: ["hint"] })]
  },
  imageLinks: [],
  capped: { fields: false, links: false, buttons: false, tabindex: false, aria: false }
};
