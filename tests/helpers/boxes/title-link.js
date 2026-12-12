// Title in Google (step 9, X10): the block under the Google preview. The page's og:site_name is its whole
// (hostile) title, so the block quotes it as "only the site name", and lists the hostile H1 and og:title
// as the text Google may use instead. tests/popup-hostile-title-link-1.1.0.test.js adds hostile snapshots.
export const boxes = ["title-link-slot"];

export function onpage({ PAYLOAD, FX }) {
  return { og: { siteName: `${PAYLOAD}${FX.onpage.title}` } };
}

export async function visit({ drawn }) {
  await drawn("title-link-slot", "#title-link .title-causes");
}
