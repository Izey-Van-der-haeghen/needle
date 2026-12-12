// How a missing page answers (step 12, X19): the site redirects every made-up address to a search page, with the
// attempt in the address it ends on and in that page. The result's table, Fix this first's soft-404-redirect and
// its why show where it ended, as text. The address holds the attempt without spaces: an address shows a space as
// %20, which would turn the attempt into no element at all, so a box drawn without escaping would pass unseen.
// visitEverything() pressed "Check how a missing page answers" already (every "…-check" button); this waits
// until its result is drawn.

export const boxes = ["missing-page-result"];

/** The made-up address answers through the real pageFetchAll in the tab: redirected, to a search page. */
export function fetch(url, { SITE, PAYLOAD, PAYLOAD_NO_SPACE, answer, escapeXml }) {
  if (!url.startsWith(`${SITE}/needle-404-check-`)) return undefined;
  return answer(`${SITE}/?q=${PAYLOAD_NO_SPACE}`, `<!doctype html><title>${escapeXml(PAYLOAD)}</title><p>${escapeXml(PAYLOAD)}</p>`, { redirected: true });
}

export async function visit({ drawn }) {
  await drawn("missing-page-result", "table");
}
