// The On-page tab's "Accessibility basics" card (N2, step 20). content.js's a11y reply carries the attempt
// in every descriptor, address, attribute, id and tabindex value; a content image's alt is a file name
// with the attempt in front, so img-alt-quality quotes it; three images share one alt, and one alt starts
// with "Photo of", for the card's notes. The findings show the same text in Fix this first, and the
// report's section draws it too. visit() waits until the card's lists are drawn.
export const boxes = ["a11y-card"];

export function onpage({ PAYLOAD, hostile, FX, SITE }) {
  const item = (i, tag, over = {}) => ({ i, tag, desc: `${tag}.${PAYLOAD}`, context: "main", ...over });
  const img = (n, alt) => ({ src: `${SITE}/img/a11y-${n}.jpg?q=${PAYLOAD}`, domIndex: 900 + n, alt, altMissing: false,
    displayedWidth: 800, displayedHeight: 600, naturalWidth: 800, naturalHeight: 600, context: "main" });
  return {
    a11y: {
      v: 1,
      checked: { fields: 3, links: 30, buttons: 4, tabindex: 2, aria: 2 },
      counts: { fieldsNoLabel: 1, linksNoName: 1, buttonsNoName: 2, positiveTabindex: 1, ariaMissingRefs: 1, notChecked: 1 },
      items: {
        fieldsNoLabel: [item(0, "input", { desc: `input[name=${PAYLOAD}]`, context: "footer" })],
        linksNoName: [item(1, "a", { href: `${SITE}/?q=${PAYLOAD}` })],
        buttonsNoName: [item(2, "button"), item(3, "input", { desc: `input[type=image][name=${PAYLOAD}]`, image: true })],
        positiveTabindex: [item(4, "div", { value: `9${PAYLOAD}`.slice(0, 20) })],
        ariaMissingRefs: [item(5, "nav", { attr: "aria-labelledby", ids: [PAYLOAD] })]
      },
      imageLinks: [],
      capped: { fields: false, links: true, buttons: false, tabindex: false, aria: false }
    },
    images: [...hostile(FX.onpage.images), img(1, `${PAYLOAD}IMG_4512.jpg`), ...[2, 3, 4].map((n) => img(n, `${PAYLOAD} same`)), img(5, `Photo of ${PAYLOAD}`)]
  };
}

export async function visit({ drawn }) {
  await drawn("a11y-card", "li.item");
}
