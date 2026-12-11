// Usage preferences in robots.txt, for the AI tab, as information only (X9, trimmed:
// notes/design-1.1.0/ai-verdict.md 1.2 and 3.1, with the review's corrections 4 and 18 and its scope cut):
//  - Cloudflare's Content-Signal lines (developers.cloudflare.com/bots/additional-configurations/
//    managed-robots-txt/, read on AI_LIST_CHECKED): search, ai-input and ai-train, each yes or no, and the
//    "use" extension Cloudflare is testing;
//  - the __usage_ai-training group, which Bing honours from 1 February 2027 and Google says it intends to
//    support in early 2027.
// Nothing here is scored or becomes a finding: these are requests that a vendor may or may not follow.
// Every text taken from robots.txt is plain text, cut and with control characters escaped; views escape it.
import { AI_BOTS } from "./ai-bots.js";
import { parseRobots, applicableGroups, isAllowedByRobots, ROBOTS_EXTRA_CHARS } from "./robots.js";

/** The signals Cloudflare defines, in the order they are shown. "use" only when the line has it. */
const SIGNALS = ["search", "ai-input", "ai-train"];
const USE_VALUES = ["immediate", "reference", "full"];
/** Content-Signal lines shown; the rest are counted. */
export const SIGNAL_LINES_SHOWN = 5;
/** Other keys of one line, listed as written. */
const UNKNOWN_KEYS_MAX = 20;
/** Names shown before "and N more". */
const NAMES_SHOWN = 5;
const TRAINING = "__usage_ai-training";

/** Every crawler Needle checks in robots.txt, with the group each follows when robots.txt doesn't name it. */
const CRAWLERS = [{ ua: "Googlebot" }, { ua: "Bingbot", fallback: "msnbot" }, ...AI_BOTS.map((b) => ({ ua: b.ua, fallback: b.fallback || null }))];

// Control, format (bidi, zero-width) and separator characters: shown escaped, so a U+202E can't turn
// Needle's own words around it. As lib/ai-verdict.js quotes robots.txt rules.
const CONTROLS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
/** Text from robots.txt: controls escaped, then cut to max characters with an ellipsis. */
function cutText(s, max) {
  const str = String(s ?? "");
  const c = [...str.slice(0, max * 2).replace(CONTROLS, (ch) => encodeURIComponent(ch))];
  return c.length > max || str.length > max * 2 ? `${c.slice(0, max - 1).join("")}…` : c.join("");
}

// One member of the line: a key as Structured Fields keys are written (lower case only, so keys are
// case-sensitive), "=", and a value: a token, a quoted string, a number or a boolean. Then a comma, or the end.
const MEMBER = /[ \t]*([a-z*][a-z0-9_.*-]*)=("(?:[\x20\x21\x23-\x5B\x5D-\x7E]|\\["\\])*"|[A-Za-z*][!#$%&'*+\-.^_`|~0-9A-Za-z:/]*|-?\d{1,15}(?:\.\d{1,3})?|\?[01])[ \t]*(,|$)/y;

/**
 * Read a Content-Signal value. Needle reads it strictly: comma-separated key=value pairs, keys in lower
 * case as written. A line that doesn't read that way (no "=", an upper-case key, a stray or trailing
 * comma, parameters after ";") states nothing Needle can rely on, so every signal on it is "unknown".
 * The last value of a repeated key wins.
 * @param {string|null} value - null for a line Needle didn't keep whole
 * @returns {{ok: boolean, values: Record<string, string>, unknownKeys: string[], unknownTotal: number}}
 *   values: search, ai-input, ai-train → "yes", "no" or "unknown"; use → "immediate", "reference", "full"
 *   or "unknown"; a key the line doesn't have is left out ("not stated"). unknownKeys: other keys, as written.
 */
export function parseContentSignal(value) {
  const failed = { ok: false, values: Object.fromEntries(SIGNALS.map((k) => [k, "unknown"])), unknownKeys: [], unknownTotal: 0 };
  const text = typeof value === "string" ? value : "";
  if (!text.trim()) return failed;
  const members = new Map();
  MEMBER.lastIndex = 0;
  for (;;) {
    const m = MEMBER.exec(text);
    if (!m) return failed;
    members.set(m[1], m[2]); // a repeated key keeps its place and takes the last value
    if (m[3] !== ",") break;
  }
  if (MEMBER.lastIndex !== text.length) return failed;
  const values = {};
  const unknown = [];
  for (const [k, v] of members) {
    if (SIGNALS.includes(k)) values[k] = v === "yes" || v === "no" ? v : "unknown";
    else if (k === "use") values.use = USE_VALUES.includes(v) ? v : "unknown";
    else unknown.push(k);
  }
  return { ok: true, values, unknownKeys: unknown.slice(0, UNKNOWN_KEYS_MAX), unknownTotal: unknown.length };
}

/**
 * The usage preferences robots.txt states for this page.
 * A Content-Signal line counts only for the crawlers whose applicable group carries it: their own group,
 * or * when no group names them, with the same fallbacks as the robots.txt verdicts (review correction 4).
 * @param {{ok: boolean, status?: number, text?: string}|null} robotsTxt - analyzeTechnical's robotsTxt; null when the server check failed
 * @param {string} path - the page's path and query, as robots.txt reads it
 * @returns {{state: "file"|"none"|"unknown",
 *   signals: Array<{names: string[], namesTotal: number, all: boolean, ungrouped: boolean, raw: string, cut: boolean, ok: boolean, values: Record<string, string>,
 *     unknownKeys: string[], unknownTotal: number, bots: string[], notBots: string[]}>,
 *   signalsTotal: number, linesCut: boolean,
 *   training: {stated: boolean, allowed: boolean|null, rule: string|null, unchecked?: true}}}
 *   state: "file" when robots.txt was read, "none" when it answered 4xx (no rules), "unknown" otherwise.
 *   signals: the first SIGNAL_LINES_SHOWN lines, in file order; names: the group's first user agents as written;
 *   ungrouped: the line comes before the first User-agent line, so it is in no group and for no crawler;
 *   bots: the crawlers Needle checks it is for;
 *   notBots, for a line in a * group: the crawlers Needle checks that follow a group without it (their own,
 *   or the one they fall back to).
 *   linesCut: robots.txt had more lines of other fields than parseRobots keeps.
 */
export function readUsagePrefs(robotsTxt, path) {
  const status = robotsTxt?.status || 0;
  const state = robotsTxt?.ok ? "file" : status >= 400 && status < 500 && status !== 429 ? "none" : "unknown";
  const result = { state, signals: [], signalsTotal: 0, linesCut: false, training: { stated: false, allowed: null, rule: null } };
  if (state !== "file") return result;
  const text = robotsTxt.text || "";
  const groups = parseRobots(text, { extras: true });
  const reads = CRAWLERS.map((c) => ({ ua: c.ua, groups: new Set(applicableGroups(groups, c.ua, c.fallback)) }));
  for (const g of groups) {
    if (g.otherCut) result.linesCut = true;
    for (const line of g.other) {
      if (line.key !== "content-signal") continue;
      result.signalsTotal += 1;
      if (result.signals.length >= SIGNAL_LINES_SHOWN) continue;
      const all = g.uas.includes("*");
      result.signals.push({
        names: g.names.slice(0, NAMES_SHOWN).map((n) => cutText(n, 100)),
        namesTotal: g.names.length,
        all,
        ungrouped: !g.names.length,
        raw: cutText(line.val, ROBOTS_EXTRA_CHARS),
        cut: !!line.cut,
        ...parseContentSignal(line.cut ? null : line.val),
        bots: reads.filter((r) => r.groups.has(g)).map((r) => r.ua),
        notBots: all ? reads.filter((r) => !r.groups.has(g)).map((r) => r.ua) : []
      });
    }
  }
  // The training group states a preference only when robots.txt names it: a * group doesn't count.
  if (groups.some((g) => g.uas.includes(TRAINING))) {
    const v = isAllowedByRobots(text, path, TRAINING);
    result.training = { stated: true, allowed: v.allowed, rule: v.rule === null ? null : cutText(v.rule, 200), ...(v.unchecked ? { unchecked: true } : {}) };
  }
  return result;
}

const list = (items) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
/** At most NAMES_SHOWN names, then "and N more": total counts the names not passed in too. */
const someOf = (names, total = names.length) => list(total > NAMES_SHOWN ? [...names.slice(0, NAMES_SHOWN), `${total - NAMES_SHOWN} more`] : names.slice(0, total));

/** What each signal is for, after Cloudflare's definitions, shortened, each keeping what tells it apart. */
const MEANING = {
  search: "Building a search index and showing search results (links and short excerpts), not AI-generated summaries.",
  "ai-input": "Using the content as input to AI models, such as retrieval and grounding for AI answers.",
  "ai-train": "Training or fine-tuning AI models."
};
const USE_MEANING = {
  immediate: "Interact, but store and reuse nothing",
  reference: "Index, excerpt and link back",
  full: "Summarise and reproduce",
  unknown: "How the content may be used"
};

/**
 * The words the AI tab and the report show for readUsagePrefs' result: plain text, escaped by the views.
 * @param {ReturnType<typeof readUsagePrefs>} prefs
 * @returns {{title: string, note: string, empty: string|null,
 *   signals: Array<{title: string, raw: string, unreadable: string|null, values: string[], unknownKeys: string|null, applies: string, notFor: string|null}>,
 *   more: string|null, cut: string|null, training: {title: string, value: string, rule: string|null, note: string}|null, footer: string|null}}
 */
export function usagePrefsText(prefs) {
  const out = { title: "Usage preferences", note: "(information only)", empty: null, signals: [], more: null, cut: null, training: null, footer: null };
  if (prefs.state === "unknown") return { ...out, empty: "robots.txt couldn't be read, so its usage preferences are unknown." };
  if (prefs.state === "none") return { ...out, empty: "There is no robots.txt, so it states no usage preferences." };
  out.signals = prefs.signals.map((s) => {
    const where = s.ungrouped ? "before the first User-agent line"
      : s.namesTotal === 1 && s.names[0] === "*" ? "in the User-agent: * group" : `in the group for ${someOf(s.names, s.namesTotal)}`;
    const values = SIGNALS.map((k) => {
      const v = s.values[k];
      return `${k}: ${v === undefined ? "not stated, neither allowed nor refused" : v}. ${MEANING[k]}`;
    });
    if (s.values.use) values.push(`use: ${s.values.use}. ${USE_MEANING[s.values.use]} (an extension Cloudflare is testing).`);
    const n = s.bots.length;
    return {
      title: `Content-Signal (Cloudflare), ${where}`,
      raw: s.raw,
      unreadable: s.cut ? `This line is longer than ${ROBOTS_EXTRA_CHARS} characters; Needle read only its start, so its signals are unknown.`
        : !s.ok ? "Needle reads only lines written as lower-case key=value pairs separated by commas, so its signals are unknown." : null,
      values,
      unknownKeys: s.unknownTotal ? `Not signals Needle knows: ${someOf(s.unknownKeys, s.unknownTotal)}.` : null,
      applies: s.ungrouped ? "It is in no group, so it applies to none of the crawlers Needle checks."
        : n === CRAWLERS.length ? `Applies to all ${CRAWLERS.length} crawlers Needle checks.`
        : n === 0 ? "Applies to none of the crawlers Needle checks."
          : `Applies to ${n} of the ${CRAWLERS.length} crawlers Needle checks: ${someOf(s.bots)}.`,
      // A crawler may follow another's group (Bingbot msnbot's, Applebot Googlebot's): "the group it follows".
      notFor: s.notBots.length === 1 ? `Not to ${s.notBots[0]}: the group it follows in robots.txt doesn't have this line.`
        : s.notBots.length ? `Not to ${someOf(s.notBots)}: the groups they follow in robots.txt don't have this line.` : null
    };
  });
  if (prefs.signalsTotal > prefs.signals.length) {
    const rest = prefs.signalsTotal - prefs.signals.length;
    out.more = `${rest} more Content-Signal ${rest === 1 ? "line is" : "lines are"} not shown.`;
  }
  if (prefs.linesCut) out.cut = "robots.txt has more than 200 lines that aren't crawling rules; Needle read the first 200.";
  const t = prefs.training;
  if (t.stated) {
    out.training = {
      title: `Training preference (User-agent: ${TRAINING})`,
      value: t.unchecked ? `not checked: robots.txt is too complex to check fully for ${TRAINING}`
        : t.allowed === false ? "not wanted for this page" : t.rule ? "wanted for this page" : "no rule in the group matches this page",
      rule: t.rule,
      note: "Microsoft says Bing honours this group from 1 February 2027; Google says it intends to support it in early 2027."
    };
  }
  if (!out.signals.length && !out.training) {
    out.empty = prefs.linesCut ? "No Content-Signal lines in the part Needle read, and no __usage_ai-training group."
      : "No Content-Signal lines and no __usage_ai-training group in robots.txt.";
    return out;
  }
  out.footer = "These are requests. Whether a product follows them is up to its vendor; to keep a bot out, block it.";
  return out;
}
