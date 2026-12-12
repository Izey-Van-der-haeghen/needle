// Site name and favicon (step 10, X11 step a): the preview's site line and the fold under "Title in Google".
// The page declares a hostile favicon on the web, which the preview loads, with an injection attempt in its
// query, rel, sizes and type. The site name is the hostile og:site_name that boxes/title-link.js gives the
// page. The report shows both rows as text. A javascript: favicon, which is never loaded, is covered in the
// real popup by tests/popup-site-name-1.1.0.test.js.
export const boxes = ["site-block-slot"];

export function onpage({ PAYLOAD, SITE }) {
  return {
    icons: [
      { rel: `icon ${PAYLOAD}`, href: `${SITE}/favicon.png?q=${PAYLOAD}`, sizes: PAYLOAD, type: PAYLOAD, inHead: true, hrefCut: false }
    ]
  };
}

export async function visit({ drawn }) {
  await drawn("site-block-slot", "#site-block .row");
}
