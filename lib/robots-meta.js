// The rules in a meta robots or X-Robots-Tag value, each with the crawler it is for: the one parser
// the indexing verdict, the snippet controls, Copilot and the Discover preview setting share.

// A month's name, as dates write it: "Dec", "December", "Sept.".
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\\.?";
// "unavailable_after: Friday" before ", 31-Dec-27 …" (RFC 850), ", 31 Dec 2027 …" (RFC 822) or ", December 31, 2027".
const AFTER_WEEKDAY = /unavailable_after\s*:\s*[a-z]+$/i;
const WEEKDAY_NEXT = new RegExp(`^\\s*(?:\\d|${MONTH}\\s+\\d)`, "i");
// "… December 31" before ", 2027": a US date's comma before its year. Read on the end of the part only.
const MONTH_DAY_END = new RegExp(`\\b${MONTH}\\s{1,3}\\d{1,2}$`, "i");

/**
 * The rules in a meta robots or X-Robots-Tag value, each with the crawler it is for.
 * "googlebot: noindex, nofollow" scopes both rules to googlebot; rules without a name are for all
 * crawlers. A date's comma stays inside unavailable_after: after a weekday (RFC 822 and RFC 850 dates
 * have one) and before the year of a US date ("December 31, 2027"), which Google takes as one of the
 * "widely adopted" formats it reads.
 * Fetch joins repeated headers with ", ", so "otherbot: noindex" followed by a second header
 * "noindex" reads as two otherbot rules: the parts can't be told apart any more.
 * @param {string} value
 * @returns {{scope: string|null, rule: string}[]} rule in lower case, a value rule as "name:value"
 */
export function robotsRules(value) {
  // Bing's ai-training and ai-grounding (30 October 2026) take a value too, so "ai-grounding:disallow,
  // noindex" is two rules for all crawlers, not a rule "disallow" for a crawler named ai-grounding.
  const VALUE_RULES = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after|ai-training|ai-grounding)$/i;
  const parts = [];
  for (const part of String(value || "").split(",")) {
    const prev = parts.length ? parts[parts.length - 1].trim() : "";
    const weekday = AFTER_WEEKDAY.test(prev) && WEEKDAY_NEXT.test(part);
    const year = /^\s*\d{4}\b/.test(part) && /unavailable_after\s*:/i.test(prev) && MONTH_DAY_END.test(prev.slice(-20));
    if (weekday || year) parts[parts.length - 1] += `,${part}`;
    else parts.push(part);
  }
  let scope = null; // null = all crawlers
  const rules = [];
  for (const part of parts) {
    let token = part.trim();
    if (!token) continue;
    const m = token.match(/^([a-z0-9_-]+)\s*:\s*(.*)$/i);
    if (m && !VALUE_RULES.test(m[1])) {
      scope = m[1].toLowerCase();
      token = m[2].trim();
      if (!token) continue;
    }
    const v = token.match(/^([a-z_-]+)\s*:\s*(.*)$/i);
    rules.push({ scope, rule: v ? `${v[1].toLowerCase()}:${v[2].trim()}` : token.toLowerCase() });
  }
  return rules;
}

/** Google reads rules for all crawlers and for googlebot (googlebot-news has its own). */
export const forGoogle = (r) => r.scope === null || r.scope === "googlebot";
