// Compare's release check (this page on another host): the release card, from a staging host that answers
// with the attempt in its page, robots.txt and headers, for a live page that still points at staging and
// at a local address (staging-refs and local-refs in Fix this first).
const STAGING_HOST = "staging.riverside-bikes.example";
const STAGING = `https://${STAGING_HOST}`;

export const boxes = ["release-result"];

/** An og:url left on a development address: local-refs, on every audit. */
export function onpage({ PAYLOAD }) {
  return { og: { url: `http://localhost:3000/repairs/?q=${PAYLOAD}` } };
}

/** Live's page still links to staging, with the attempt in the link: the release check's leak list and staging-refs. */
export function serve(pages, { FX, PAYLOAD, escapeAttr }) {
  const page = pages[FX.url];
  page.text = page.text.replace("</main>", `<a href="${escapeAttr(`${STAGING}/contact/?q=${PAYLOAD}`)}">Contact</a></main>`);
}

/** The staging host: noindex and a canonical, hreflang, title and H1 with the attempt; robots.txt and headers too. */
export function fetch(url, { PAYLOAD, answer, escapeXml, escapeAttr }) {
  if (url === `${STAGING}/robots.txt`) return answer(url, `User-agent: *\nDisallow: /\n# ${PAYLOAD}\n`, { headers: { "content-type": "text/plain" } });
  if (!url.startsWith(`${STAGING}/`)) return undefined;
  const page = `<!doctype html><html lang="${escapeAttr(PAYLOAD)}"><head><title>${escapeXml(PAYLOAD)} Staging</title>
  <meta name="description" content="${escapeAttr(`${PAYLOAD} Staging description`)}">
  <meta name="robots" content="${escapeAttr(`noindex ${PAYLOAD}`)}">
  <link rel="canonical" href="${escapeAttr(`${STAGING}/repairs/?q=${PAYLOAD}`)}">
  <link rel="alternate" hreflang="${escapeAttr(PAYLOAD)}" href="${escapeAttr(`${STAGING}/nl/?q=${PAYLOAD}`)}">
  </head><body><h1>${escapeXml(PAYLOAD)} Staging</h1></body></html>`;
  return answer(url, page, { headers: { "x-robots-tag": `noindex ${PAYLOAD}` } });
}

/** This page on the staging host, as a user runs it: the mode, the host, the button. */
export async function visit({ drawn }) {
  document.getElementById("compare-mode-release").click();
  const host = document.getElementById("release-host");
  host.value = STAGING_HOST;
  host.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("run-release").click();
  await drawn("release-result", "#release-card");
}
