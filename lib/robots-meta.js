// The rules in a meta robots or X-Robots-Tag value, each with the crawler it is for: the one parser
// the indexing verdict, the snippet controls, Copilot and the Discover preview setting share.

// A month's name, as dates write it: "Dec", "December", "Sept.".
const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\\.?";
// "unavailable_after: Friday" before ", 31-Dec-27 …" (RFC 850), ", 31 Dec 2027 …" (RFC 822) or ", December 31, 2027".
const AFTER_WEEKDAY = /unavailable_after\s*:\s*[a-z]+$/i;
const WEEKDAY_NEXT = new RegExp(`^\\s*(?:\\d|${MONTH}\\s+\\d)`, "i");
// "… December 31" before ", 2027": a US date's comma before its year. Read on the end of the part only.
const MONTH_DAY_END = new RegExp(`\\b${MONTH}\\s{1,3}\\d{1,2}$`, "i");

// "googlebot:" before a crawler's rules, and "max-snippet:" before a rule's value.
const CRAWLER_NAME = /^([a-z0-9_-]+)\s*:\s*/i;
const RULE_NAME = /^([a-z_-]+)\s*:\s*/i;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * "name: value" split as /^name\s*:\s*(.*)$/ splits it, without its cost: there the engine went back over a long
 * run of spaces once for each of them when a line break came after it, which took seconds. As there, a line break
 * in the value means no match.
 * @param {string} token
 * @param {RegExp} name - CRAWLER_NAME or RULE_NAME
 * @returns {[string, string]|null} the name and the value
 */
function nameAndValue(token, name) {
  const m = name.exec(token);
  if (!m) return null;
  const value = token.slice(m[0].length);
  return LINE_BREAK.test(value) ? null : [m[1], value];
}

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
  // Each piece is read once, so a long value in the date's shape stays quick (a rule that keeps growing was read
  // whole again for every piece). The tests on the rule so far need only its last piece, as none of them can
  // match across a comma, and whether one of its pieces holds "unavailable_after:".
  let last = ""; // the last piece, trimmed
  let after = false; // the rule so far holds "unavailable_after:"
  for (const part of String(value || "").split(",")) {
    const weekday = WEEKDAY_NEXT.test(part) && AFTER_WEEKDAY.test(last);
    const year = after && /^\s*\d{4}\b/.test(part) && MONTH_DAY_END.test(last.slice(-20));
    if (weekday || year) parts[parts.length - 1] += `,${part}`;
    else { parts.push(part); after = false; }
    after ||= /unavailable_after\s*:/i.test(part);
    last = part.trim();
  }
  let scope = null; // null = all crawlers
  const rules = [];
  for (const part of parts) {
    let token = part.trim();
    if (!token) continue;
    const m = nameAndValue(token, CRAWLER_NAME);
    if (m && !VALUE_RULES.test(m[0])) {
      scope = m[0].toLowerCase();
      token = m[1].trim();
      if (!token) continue;
    }
    const v = nameAndValue(token, RULE_NAME);
    rules.push({ scope, rule: v ? `${v[0].toLowerCase()}:${v[1].trim()}` : token.toLowerCase() });
  }
  return rules;
}

/** Google reads rules for all crawlers and for googlebot (googlebot-news has its own). */
export const forGoogle = (r) => r.scope === null || r.scope === "googlebot";
