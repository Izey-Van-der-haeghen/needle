// How a missing page answers (step 12, X19): the report's row in the server answer's table, for a made-up address
// that redirected to a search page whose address holds the attempt, checked at a fixed time. The attempt is the
// one without spaces: an address shows a space as %20, which would turn the attempt into no element at all, so a
// row drawn without escaping would pass unseen. tests/views-missing-page-1.1.0.test.js checks the row holds it.
import { classifyMissingPage } from "../../../lib/missing-page.js";

export function reportInput({ SITE, PAYLOAD_NO_SPACE }) {
  const probeUrl = `${SITE}/needle-404-check-0123456789ab`;
  const at = new Date(2026, 11, 11, 12).getTime();
  const answer = { ok: true, status: 200, url: `${SITE}/?q=${PAYLOAD_NO_SPACE}`, redirected: true, headers: {}, text: `<p>${PAYLOAD_NO_SPACE}</p>` };
  return { missingPage: { ...classifyMissingPage(answer, { probeUrl, pageRaw: null, now: at }), probeUrl, at } };
}
