// The site name a page declares: Google reads it from WebSite structured data (name, alternateName) and
// og:site_name, among other places. Title in Google (lib/title-link.js) needs it to tell a title that is
// only the site name, or names it twice. Needle never guesses it from the host.
import { bareType } from "./schema-validator.js";

/** What a page can put in a name: 200 code points each, 10 alternate names. */
const NAME_MAX = 200;
const ALTERNATES_MAX = 10;

/** A name as text: trimmed and cut to NAME_MAX code points; "" for anything that isn't a string. */
function nameText(v) {
  if (typeof v !== "string") return "";
  const t = v.trim();
  // NAME_MAX code points fit in twice as many UTF-16 units, so a megabyte name is never spread whole.
  return [...t.slice(0, 2 * NAME_MAX)].slice(0, NAME_MAX).join("").trim();
}

/**
 * The site name signals of a page.
 * @param {{schema?: Array<{raw?: Object}>, og?: {siteName?: string}}} onpage
 * @returns {{websiteName: string, alternateNames: string[], ogSiteName: string}}
 */
export function siteNameSignals(onpage) {
  let websiteName = "";
  const alternates = new Set();
  for (const item of onpage?.schema || []) {
    const raw = item?.raw;
    if (!raw || typeof raw !== "object") continue;
    if (![].concat(raw["@type"] ?? []).some((t) => bareType(t) === "WebSite")) continue;
    websiteName ||= nameText(raw.name);
    for (const alt of [].concat(raw.alternateName ?? [])) {
      if (alternates.size >= ALTERNATES_MAX) break;
      const a = nameText(alt);
      if (a) alternates.add(a);
    }
  }
  return { websiteName, alternateNames: [...alternates], ogSiteName: nameText(onpage?.og?.siteName) };
}
