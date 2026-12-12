// Check the home page (step 11, X11 step b): the result under the button, from a home page full of
// injection attempts. Its WebSite name, alternateName and og:site_name differ, so the result lists the
// two names as page text; its favicon's rel, address, sizes and type carry attempts too, and the favicon
// answers 404 with an attempt in its text, so the popup never measures it (jsdom loads no image). Its meta
// refresh leads to an address with an attempt, which the Home page row shows. The rows above the button
// (boxes/site-name.js's box) then show the home page's name and favicon.
export const boxes = ["home-check-result"];

export function serve(pages, { PAYLOAD, SITE, escapeAttr, escapeXml }) {
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: `${PAYLOAD}Riverside Bikes`, alternateName: [`${PAYLOAD}RB`] }).replace(/</g, "\\u003c");
  pages[`${SITE}/`] = {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": `index ${PAYLOAD}` },
    text: `<!doctype html><html lang="${escapeAttr(PAYLOAD)}"><head><title>${escapeXml(PAYLOAD)}</title>
  <meta property="og:site_name" content="${escapeAttr(`${PAYLOAD}Riverside Cycles`)}">
  <meta http-equiv="refresh" content="${escapeAttr(`30; url=/nl/?r=${PAYLOAD}`)}">
  <script type="application/ld+json">${ld}</script>
  <link rel="${escapeAttr(`icon ${PAYLOAD}`)}" href="${escapeAttr(`/favicon.ico?q=${PAYLOAD}`)}" sizes="${escapeAttr(PAYLOAD)}" type="${escapeAttr(PAYLOAD)}">
  </head><body><h1>${escapeXml(PAYLOAD)}</h1></body></html>`
  };
  pages[`${SITE}/favicon.ico`] = { status: 404, headers: { "content-type": "text/html" }, text: `<!doctype html><title>${escapeXml(PAYLOAD)}</title>` };
}

export async function visit({ drawn }) {
  await drawn("home-check-result", "p .tag");
}
