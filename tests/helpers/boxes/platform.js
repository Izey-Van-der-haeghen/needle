// The Technical tab's Platform card (N4's first step, step 8): the page's generator tags, as content.js
// reads them. The page names itself with two, each with the attempt in front; the card lists them as text.
export const boxes = ["platform-card"];

export function onpage({ hostile }) {
  return { generators: hostile(["WordPress 6.7.1", "WooCommerce 9.4.2"]) };
}

export async function visit({ drawn }) {
  await drawn("platform-card", "li");
}
