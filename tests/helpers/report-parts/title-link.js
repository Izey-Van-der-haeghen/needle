// Title in Google (step 9, X10): the report's row under Description, from a page whose title, H1, og:title
// and site name are injection attempts, with two hostile addresses of other pages with the same title.
import { titleRewriteRisk } from "../../../lib/title-link.js";

export function reportInput({ PAYLOAD, hostile, FX, SITE }) {
  const page = hostile(FX.onpage);
  page.og = { ...page.og, siteName: page.title };
  page.headings = [{ level: 1, text: `${PAYLOAD} H1` }, { level: 1, text: `${PAYLOAD} other` }];
  const same = [`${SITE}/${encodeURIComponent(PAYLOAD)}/`, `${SITE}/x/?q=${PAYLOAD}`];
  return { titleLink: titleRewriteRisk({ onpage: page, sameTitle: { audited: 3, same } }) };
}
