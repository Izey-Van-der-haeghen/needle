// "Can AI products use this page?": one verdict per AI product, from what Needle can see in the
// browser: robots.txt, the page's robots rules (meta tags and the X-Robots-Tag header) and the
// server's answer. Spec: notes/design-1.1.0/ai-verdict.md 1.1, with the review's corrections.
// The texts are plain text: a robots.txt rule in them is the site's own, so every view escapes them.
import { AI_BOTS, AI_LIST_CHECKED } from "./ai-bots.js";
import { robotsRules, forGoogle } from "./robots-meta.js";
import { isNoindex, robotsBlocksIndexing, unavailableAfter, snippetDirectives, copilotUse, checkTurnedAway, pageRobotsHeader } from "./popup-compute.js";
import { namesAgent, parseRobots } from "./robots.js";
import { readUsagePrefs } from "./ai-prefs.js";
import { serverSentThePage } from "./technical.js";
import { jsShare } from "./crawler-view.js";
import { VERCEL_TEST } from "./crawler-families.js";

/**
 * The products, in the order the card lists them, with the vendor pages their rules come from (read
 * on AI_LIST_CHECKED). rendersJs is for the JavaScript rows (ai-verdict.md 1.1, "JavaScript"): "no" for
 * the products whose own search bot a third-party test found not to run JavaScript. Only those get a row
 * (the review's scope item 2): jsBot names the bot, jsVendor the maker that doesn't document it.
 */
const PRODUCTS = [
  { id: "google", name: "Google AI Overviews and AI Mode", rendersJs: "yes", docs: [
    { label: "Google: controls for generative AI features in Search", url: "https://developers.google.com/search/docs/fundamentals/gen-ai-controls" },
    { label: "Google: the robots meta tag, nosnippet and data-nosnippet", url: "https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag" },
    { label: "Search Console Help: Search generative AI control", url: "https://support.google.com/webmasters/answer/16908024?hl=en-GB" }] },
  { id: "gemini", name: "Gemini apps", rendersJs: "yes", docs: [
    { label: "Google: Google-Extended", url: "https://developers.google.com/crawling/docs/google-extended" },
    { label: "Google Search Central blog: the AI training control (30 October 2026)", url: "https://developers.google.com/search/blog/2026/10/ai-training-control" }] },
  { id: "chatgpt", name: "ChatGPT search", rendersJs: "no", jsBot: "OAI-SearchBot", jsVendor: "OpenAI", docs: [
    { label: "OpenAI: crawlers and user agents", url: "https://developers.openai.com/api/docs/bots" }] },
  { id: "claude", name: "Claude", rendersJs: "no-other-bot", docs: [
    { label: "Anthropic: how site owners can block the crawler", url: "https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler" }] },
  { id: "perplexity", name: "Perplexity", rendersJs: "no", jsBot: "PerplexityBot", jsVendor: "Perplexity", docs: [
    { label: "Perplexity: crawlers", url: "https://docs.perplexity.ai/guides/bots" }] },
  { id: "copilot", name: "Microsoft Copilot", rendersJs: null, docs: [
    { label: "Bing: preferences for training and grounding (30 October 2026)", url: "https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/" }] },
  { id: "apple", name: "Apple (Siri, Spotlight, Safari)", rendersJs: "yes", docs: [
    { label: "Apple: about Applebot", url: "https://support.apple.com/en-us/119829" }] },
  { id: "meta", name: "Meta AI", rendersJs: "no-other-bot", docs: [
    { label: "Meta: web crawlers", url: "https://developers.facebook.com/docs/sharing/webmasters/web-crawlers" }] },
  { id: "duckduckgo", name: "DuckDuckGo DuckAssist", rendersJs: null, docs: [
    { label: "DuckDuckGo: DuckAssistBot", url: "https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot" }] },
  { id: "amazon", name: "Amazon (Alexa)", rendersJs: null, docs: [
    { label: "Amazon: Amazonbot and Amzn-SearchBot", url: "https://developer.amazon.com/amazonbot" }] }
];

/** Worst first: a reason that keeps the page out, then what Needle doesn't know, then a limit. */
const RANK = { out: 0, unknown: 1, limited: 2, may: 3 };
const SERVER_FAILED = "The server check failed, so the HTTP status, X-Robots-Tag and robots.txt are unknown.";
const SERVER_PART = "The server check failed, so the HTTP status and X-Robots-Tag are unknown.";
const SEARCH_CONSOLE = "Not visible from here: the Search generative AI control in Search Console.";
const NOT_VISIBLE = "Also not visible from your browser: blocks at the network edge (Cloudflare, a firewall) and settings in Bing Webmaster Tools. These verdicts don't change the AI readiness score.";
const SPECIFICALLY = '"specifically allow Google-Extended are eligible to appear in responses"';
const OTHER_SEARCH_BOTS = '"the robots.txt directives given to other search bots"';
const BING_NOINDEX = "noindex: Bing leaves the page out of its index."; // copilotUse's reason
const AMAZON_NOINDEX = 'noindex in the robots meta tag: Amazon says its bots respect it ("do not index the page").';
/** A noindex (or none) Amazon's bots read: in the robots meta tag for all crawlers (see the Amazon row). */
const forAmazon = (r) => r.scope === null && isNoindex(r.rule);
const list = (items) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
// Control, format (bidi, zero-width) and separator characters: inside Needle's own sentence, a U+202E
// in a rule would show the vendor's words after it reversed. Shown escaped, as displayUrl shows them.
const CONTROLS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
/** A robots.txt rule is the site's text: quoted to 200 characters at most (as lib/findings.js quotes it), controls escaped. */
const cutRule = (rule) => {
  const s = String(rule || "");
  const c = [...s.slice(0, 400).replace(CONTROLS, (ch) => encodeURIComponent(ch))];
  return c.length > 200 || s.length > 400 ? `${c.slice(0, 199).join("")}…` : c.join("");
};

/**
 * One verdict per AI product.
 * @param {object} args
 * @param {{robots?: string, dataNosnippetCount?: number}} args.onpage - content.js's result
 * @param {object|null} args.tech - analyzeTechnical's result; null when the server check failed
 * @param {{bots: Array<{ua: string, allowed: boolean|null, rule: string|null, unchecked?: true}>}} args.aiAccess - analyzeAIAccess
 * @param {string} args.path - the page's path and query, as robots.txt reads it
 * @param {ReturnType<typeof readUsagePrefs>|null} [args.prefs] - the usage preferences loadGEO read (its
 *   training group decides Gemini's "unknown"); read here from robots.txt when not given
 * @param {Date|number} [args.now] - Bing's rules and unavailable_after depend on the day
 * @param {{wordCount: number}|null} [args.rendered] - the page after JavaScript (GET_RENDERED), for the JavaScript rows
 * @returns {{products: Array<{id: string, name: string, status: "may"|"limited"|"out"|"unknown", rendersJs: string|null,
 *            reasons: Array<{status: string, text: string}>, notes: string[], docs: Array<{label: string, url: string}>}>,
 *            counts: {may: number, limited: number, out: number, unknown: number}, pageNotes: string[], checked: string}}
 */
export function aiProductVerdicts({ onpage, tech, aiAccess, path = "/", prefs = null, now = new Date(), rendered = null }) {
  const at = new Date(now).getTime();
  const meta = onpage?.robots || "";
  // A turned-away answer's X-Robots-Tag is the bot check's or the error's, not the page's (pageRobotsHeader).
  const xrt = pageRobotsHeader(tech);
  const robotsTxt = tech?.robotsTxt || null;
  const status = tech?.status || 0;
  // A 4xx robots.txt means "no rules"; 429, 5xx and a failed fetch mean nothing is known (as loadGEO).
  const robotsKnown = !!robotsTxt?.ok || (robotsTxt?.status >= 400 && robotsTxt.status < 500 && robotsTxt.status !== 429);
  const text = robotsTxt?.ok ? robotsTxt.text || "" : "";
  const bot = (ua) => aiAccess?.bots?.find((b) => b.ua === ua) || { ua, ...AI_BOTS.find((b) => b.ua === ua), allowed: null, rule: null };

  /** Why robots.txt gives no verdict, or null when it does. what: "Googlebot may read the page". */
  const robotsUnknown = (what) => {
    if (!tech) return null; // said once, by SERVER_FAILED
    if (!robotsKnown) return !status ? null : `robots.txt couldn't be read${robotsTxt?.status ? ` (HTTP ${robotsTxt.status})` : ""}, so Needle doesn't know whether ${what}.`;
    return null;
  };
  const tooComplex = (ua) => `robots.txt is too complex to check fully for ${ua}.`;
  const blockedText = (b) => `robots.txt blocks ${b.ua} (${cutRule(b.rule)}). ${b.blocked.quote}`;

  // What every product shares: the server's answer.
  const common = [];
  // A bot check, 429 or 503 on Needle's cookieless check may be for Needle only: then what AI crawlers get isn't known.
  const away = checkTurnedAway(tech);
  if (away) common.push({ status: "unknown", text: `${away.said}${away.kind === "bot-check" ? " instead of the page" : ""}, so Needle doesn't know what AI crawlers get.` });
  else if (status >= 400) common.push({ status: "out", text: `The page answers HTTP ${status}.` });
  if (!tech || (!status && !robotsKnown)) common.push({ status: "unknown", text: SERVER_FAILED });
  else if (!status) common.push({ status: "unknown", text: SERVER_PART });

  /** A vendor's own bot: blocked, unknown, or nothing to say. */
  const botReasons = (ua) => {
    const b = bot(ua);
    const unknown = robotsUnknown(`${ua} may read the page`);
    if (!robotsKnown) return unknown ? [{ status: "unknown", text: unknown }] : [];
    if (b.allowed === null) return [{ status: "unknown", text: tooComplex(ua) }];
    if (b.allowed === false) return [{ status: b.blocked.effect === "out" ? "out" : "limited", text: blockedText(b) }];
    return [];
  };
  const userNote = (ua) => { const b = AI_BOTS.find((x) => x.ua === ua); return `${b.ua} ${b.ignoresRobots}`; };

  // Google's index: what keeps the page out of Google Search (and so out of Gemini's grounding too).
  const metaRules = robotsRules(meta);
  const headerRules = robotsRules(xrt);
  const googleNoindex = (rules) => rules.some((r) => forGoogle(r) && isNoindex(r.rule));
  // A crawler that robots.txt blocks never reads the page, so never its noindex (Google: the URL can
  // still be indexed). Then the block is the reason, and the card's note says the noindex goes unseen.
  const googlebot = robotsTxt?.pathAllowed;
  const blocked = { Google: robotsKnown && googlebot?.allowed === false, Bing: robotsKnown && robotsTxt?.bingAllowed?.allowed === false,
    Apple: robotsKnown && bot("Applebot").allowed === false };
  const googleIndex = [];
  if (!blocked.Google) {
    if (googleNoindex(metaRules)) googleIndex.push("noindex in the robots meta tag.");
    else if (unavailableAfter(meta, at)?.passed) googleIndex.push("The unavailable_after date in the robots meta tag has passed.");
    if (googleNoindex(headerRules)) googleIndex.push("noindex in the X-Robots-Tag header.");
    else if (unavailableAfter(xrt, at)?.passed) googleIndex.push("The unavailable_after date in the X-Robots-Tag header has passed.");
    // The server sent this same page (as lib/findings.js's noindex-js): its noindex may be all Google sees.
    const raw = tech?.raw;
    if (serverSentThePage(tech) && typeof raw.robots === "string" && robotsBlocksIndexing(raw.robots, at) && !robotsBlocksIndexing(meta, at)) {
      googleIndex.push("noindex in the server HTML (JavaScript removes it, but Google may never run it).");
    }
  } else googleIndex.push(`robots.txt blocks Googlebot (${cutRule(googlebot.rule)}).`);
  const googlebotUnknown = robotsKnown ? (googlebot?.unchecked ? tooComplex("Googlebot") : null) : robotsUnknown("Googlebot may read the page");

  const rows = {};

  // Google AI Overviews and AI Mode.
  {
    const reasons = googleIndex.map((t) => ({ status: "out", text: t }));
    if (googlebotUnknown) reasons.push({ status: "unknown", text: googlebotUnknown });
    const notes = [SEARCH_CONSOLE];
    const snippets = snippetDirectives(meta, xrt);
    const limits = snippets.map((r) => /^max-snippet:(-?\d+)$/.exec(r)?.[1]).filter((n) => n !== undefined).map(Number).filter((n) => n >= 0);
    const smallest = limits.length ? Math.min(...limits) : null;
    const AI_INPUT = "Google won't use the content as a direct input for AI Overviews and AI Mode.";
    if (snippets.includes("nosnippet")) reasons.push({ status: "out", text: `nosnippet: ${AI_INPUT}` });
    else if (smallest === 0) reasons.push({ status: "out", text: `max-snippet:0 works as nosnippet: ${AI_INPUT}` });
    else if (smallest !== null && smallest < 100) {
      reasons.push({ status: "limited", text: `max-snippet:${smallest} limits how much Google may use as a direct input. "Limited" under 100 characters is Needle's own threshold, not Google's.` });
    } else if (smallest !== null) {
      notes.push(`max-snippet:${smallest} also limits how much Google may use as a direct input. Needle's own threshold for "limited" is under 100 characters.`);
    }
    const marked = onpage?.dataNosnippetCount || 0;
    if (marked > 0) reasons.push({ status: "limited", text: marked === 1 ? "1 passage marked data-nosnippet is left out of snippets and AI Overviews." : `${marked} passages marked data-nosnippet are left out of snippets and AI Overviews.` });
    // Not "Indexable": a canonical elsewhere or a redirect, which this card doesn't weigh, can still keep this address out.
    rows.google = { reasons, notes, may: "No noindex, Googlebot allowed, snippets allowed." };
  }

  // Gemini apps: Google's index (not its snippet limits, which Google documents for Search only), and Google-Extended.
  {
    const reasons = googleIndex.map((t) => ({ status: "out", text: `Gemini apps draw on Google's Search index: ${t.replace(/^The /, "the ")}` }));
    const notes = [];
    const extended = bot("Google-Extended");
    const named = namesAgent(text, "Google-Extended");
    if (!robotsKnown) {
      const unknown = robotsUnknown("Googlebot may read the page and Google-Extended is allowed");
      if (unknown) reasons.push({ status: "unknown", text: unknown });
    } else {
      if (googlebotUnknown) reasons.push({ status: "unknown", text: `Gemini apps draw on Google's Search index: ${googlebotUnknown}` });
      if (extended.allowed === false) reasons.push({ status: "out", text: `robots.txt blocks Google-Extended (${cutRule(extended.rule)}): ${extended.blocked.quote}` });
      else if (extended.allowed === null) reasons.push({ status: "unknown", text: tooComplex("Google-Extended") });
      // The shared training token (review correction 2): Google plans to read it in early 2027, and
      // grounds in Gemini apps only sites that "specifically" allow Google-Extended.
      const stated = (prefs || readUsagePrefs(robotsTxt, path)).training;
      const training = !named && stated.stated ? stated : null;
      if (training?.allowed === false) {
        reasons.push({ status: "unknown", text: `robots.txt's __usage_ai-training group blocks the page (${cutRule(training.rule)}) and doesn't name Google-Extended. Google: sites that ${SPECIFICALLY} in Gemini apps; it plans to read this group in early 2027.` });
      } else if (training?.allowed === null) {
        reasons.push({ status: "unknown", text: tooComplex("__usage_ai-training") });
      } else if (!named && extended.allowed !== false) {
        // A 4xx answer is no robots.txt at all (the Technical tab: "none (everything allowed)").
        notes.push(`${robotsTxt?.ok ? "robots.txt doesn't name Google-Extended" : "There is no robots.txt, so nothing names Google-Extended"}. Google: sites that ${SPECIFICALLY} in Gemini apps.`);
      }
    }
    rows.gemini = { reasons, notes, may: "Google-Extended is allowed, and nothing here keeps the page out of Google's index." };
  }

  rows.chatgpt = { reasons: botReasons("OAI-SearchBot"), notes: [userNote("ChatGPT-User")], may: "OAI-SearchBot is allowed." };

  {
    const unknown = !robotsKnown && robotsUnknown("Claude-SearchBot and Claude-User may read the page");
    const reasons = !robotsKnown ? (unknown ? [{ status: "unknown", text: unknown }] : []) : [...botReasons("Claude-User"), ...botReasons("Claude-SearchBot")];
    rows.claude = { reasons, notes: [], may: "Claude-SearchBot and Claude-User are allowed." };
  }

  rows.perplexity = { reasons: botReasons("PerplexityBot"), notes: [userNote("Perplexity-User")], may: "PerplexityBot is allowed." };

  // Microsoft Copilot: step 0's copilotUse, as the Technical tab and the findings read it.
  {
    const use = copilotUse(meta, xrt, robotsTxt, now);
    const bingbot = robotsTxt?.bingAllowed;
    // copilotUse's own robots.txt reason, when it has no verdict: worded as the other rows, or said by the server reason.
    const robotsReason = bingbot?.allowed === true || bingbot?.allowed === false ? null : use.reasons[0];
    // Its robots.txt reason quotes the rule whole: quoted here as every row quotes one.
    // A Bingbot that robots.txt blocks never reads the noindex (the card's note says so).
    const reasons = use.reasons.filter((r) => r.status !== "may" && r !== robotsReason && !(blocked.Bing && r.text === BING_NOINDEX))
      .map((r) => (bingbot?.rule && r.text.includes(bingbot.rule) ? { ...r, text: r.text.replace(bingbot.rule, () => cutRule(bingbot.rule)) } : r));
    if (robotsReason) {
      const why = !robotsKnown ? robotsUnknown("Bingbot may read the page") : bingbot?.unchecked ? tooComplex("Bingbot") : robotsReason.text;
      if (why) reasons.push({ status: "unknown", text: why });
    }
    rows.copilot = { reasons, notes: use.notes, may: use.reasons.find((r) => r.status === "may")?.text || "Bingbot is allowed, and nothing on this page keeps it out of Copilot answers." };
  }

  // Apple: Applebot follows Googlebot's group when robots.txt doesn't name it; noindex and nosnippet
  // for all crawlers or for applebot (review correction 12).
  {
    const reasons = [];
    const forApple = (r) => r.scope === null || r.scope === "applebot";
    const rules = [...metaRules, ...headerRules].filter(forApple);
    // An Applebot that robots.txt blocks never reads the noindex (the card's note says so).
    if (!blocked.Apple && rules.some((r) => isNoindex(r.rule))) reasons.push({ status: "out", text: "noindex: Apple won't show the page in Spotlight or Siri Suggestions." });
    if (rules.some((r) => r.rule === "nosnippet")) reasons.push({ status: "limited", text: "nosnippet: Applebot won't generate a description or web answer for the page." });
    const applebot = bot("Applebot");
    if (applebot.allowed === false && robotsKnown && !namesAgent(text, "Applebot") && namesAgent(text, "Googlebot")) {
      reasons.push({ status: "limited", text: `robots.txt blocks Applebot through Googlebot's rules (${cutRule(applebot.rule)}): Apple follows them when robots.txt doesn't name Applebot. ${applebot.blocked.quote}` });
    } else {
      reasons.push(...botReasons("Applebot"));
    }
    rows.apple = { reasons, notes: ["Applebot-Extended only controls training: Apple says pages that block it can still be in search results."], may: "Applebot is allowed, and no noindex or nosnippet applies to it." };
  }

  rows.meta = { reasons: botReasons("Meta-WebIndexer"), notes: [userNote("Meta-ExternalFetcher")], may: "Meta-WebIndexer is allowed." };
  rows.duckduckgo = { reasons: botReasons("DuckAssistBot"), notes: [], may: "DuckAssistBot is allowed." };

  // Amazon: a robots.txt that doesn't name Amzn-SearchBot but allows other search bots gets "the robots.txt
  // directives given to other search bots" (review correction 9). Needle reads the * group, and says so.
  // noindex: Amazon's page (https://developer.amazon.com/docs/amazonbot/amazonbot, "Last modified on December
  // 14, 2026", read 15 December 2026) says of Amazonbot, Amzn-SearchBot and Amzn-User: "When these user agents
  // access web pages they respect the link-level rel=nofollow directive, and page level robots meta tags of
  // noarchive (do not use the page for model training), noindex (do not index the page) and none (do not index
  // the page)." So the robots meta tag for all crawlers counts (scope null: content.js gives googlebot, bingbot
  // and msnbot tags their name), not the X-Robots-Tag header, which the page doesn't name.
  {
    const notes = [];
    const amzn = bot("Amzn-SearchBot");
    let reasons = botReasons("Amzn-SearchBot");
    if (robotsKnown && amzn.allowed !== null && !namesAgent(text, "Amzn-SearchBot")) {
      const others = [["Googlebot", robotsTxt?.pathAllowed?.allowed], ["Bingbot", robotsTxt?.bingAllowed?.allowed]];
      const allowedOthers = others.filter(([, a]) => a === true).map(([n]) => n);
      if (amzn.allowed === false && allowedOthers.length) {
        reasons = [{ status: "unknown", text: `robots.txt doesn't name Amzn-SearchBot, and its * group blocks the page (${cutRule(amzn.rule)}) while ${list(allowedOthers)} may read it. Amazon says Amzn-SearchBot then follows ${OTHER_SEARCH_BOTS}, without saying which.` }];
      } else if (amzn.allowed === true && others.every(([, a]) => a === false)) {
        reasons = [{ status: "unknown", text: `robots.txt doesn't name Amzn-SearchBot and blocks Googlebot and Bingbot. Amazon says what Amzn-SearchBot does only for files that allow other search bots (it then follows ${OTHER_SEARCH_BOTS}), so Needle can't tell.` }];
      } else if (robotsTxt?.ok) {
        // With no robots.txt (a 4xx answer) there is nothing to name; "Amzn-SearchBot is allowed" says it all.
        notes.push(parseRobots(text).some((g) => g.uas.includes("*"))
          ? `robots.txt doesn't name Amzn-SearchBot. Amazon says it then follows ${OTHER_SEARCH_BOTS}, without saying which, so Needle used the * group.`
          : `robots.txt doesn't name Amzn-SearchBot and has no * group, so none of its rules apply. Amazon says Amzn-SearchBot then follows ${OTHER_SEARCH_BOTS}, without saying which.`);
      }
    }
    // Only a block robots.txt surely applies ("out") keeps Amzn-SearchBot from reading the noindex; when it may
    // follow Googlebot's or Bingbot's rules ("unknown"), it may read the page and its noindex.
    blocked.Amazon = reasons.some((r) => r.status === "out");
    if (!blocked.Amazon && metaRules.some(forAmazon)) reasons.push({ status: "out", text: AMAZON_NOINDEX });
    notes.push(userNote("Amzn-User"));
    rows.amazon = { reasons, notes, may: "Amzn-SearchBot is allowed." };
  }

  // Less than 70% of the words in the HTML the server sent (js-content's test, on the same page only): the
  // products whose own search bot Vercel found not to run JavaScript may miss the rest.
  const share = serverSentThePage(tech) ? jsShare(tech.raw, rendered) : null;
  const jsLimited = share !== null && share < 0.7;
  const count = (n) => Number(n || 0).toLocaleString("en");

  const products = PRODUCTS.map((p) => {
    const r = rows[p.id];
    const js = jsLimited && p.jsBot && VERCEL_TEST.noJavaScript.includes(p.jsBot);
    if (js) r.reasons.push({ status: "limited", text: `${count(tech.raw.wordCount)} of ${count(rendered.wordCount)} words are in the HTML the server sends. A test by ${VERCEL_TEST.by} (${VERCEL_TEST.when}) found ${p.jsBot} doesn't run JavaScript; ${p.jsVendor} doesn't document it.` });
    // Common reasons first, so a sort that keeps the order of equals lists them first among their kind.
    const reasons = [...common, ...r.reasons].sort((a, b) => RANK[a.status] - RANK[b.status]);
    if (!reasons.length) reasons.push({ status: "may", text: r.may });
    // Vercel's post joins the sources only when its test is the reason.
    return { id: p.id, name: p.name, status: reasons[0].status, rendersJs: p.rendersJs, reasons, notes: r.notes,
      docs: js ? [...p.docs, { label: VERCEL_TEST.label, url: VERCEL_TEST.url }] : p.docs };
  });
  const counts = { may: 0, limited: 0, out: 0, unknown: 0 };
  for (const p of products) counts[p.status] += 1;
  return { products, counts, pageNotes: [...noindexNote(metaRules, headerRules, blocked), NOT_VISIBLE], checked: AI_LIST_CHECKED };
}

/**
 * Which engines a noindex on this page keeps it out of: Google (all crawlers, googlebot), Bing (all
 * crawlers, bingbot, msnbot) and Apple (all crawlers, applebot), in the meta tag or the header; Amazon
 * (all crawlers, in the robots meta tag only: the Amazon row quotes its page). An engine whose crawler
 * robots.txt blocks never sees the noindex, and the note says so. The other vendors don't document it,
 * nor does Amazon for the header or a tag for another crawler.
 * @param {Array} metaRules
 * @param {Array} headerRules
 * @param {{Google: boolean, Bing: boolean, Apple: boolean, Amazon: boolean}} blocked - robots.txt blocks that engine's crawler
 */
function noindexNote(metaRules, headerRules, blocked) {
  const noindex = [...metaRules, ...headerRules].filter((r) => isNoindex(r.rule));
  const engines = [
    ["Google", "Googlebot", noindex.some((r) => r.scope === null || r.scope === "googlebot")],
    ["Bing", "Bingbot", noindex.some((r) => r.scope === null || r.scope === "bingbot" || r.scope === "msnbot")],
    ["Apple", "Applebot", noindex.some((r) => r.scope === null || r.scope === "applebot")],
    ["Amazon", "Amzn-SearchBot", metaRules.some(forAmazon)]
  ].filter(([, , reads]) => reads);
  if (!engines.length) return [];
  const sees = engines.filter(([name]) => !blocked[name]).map(([name]) => name);
  const unseen = engines.filter(([name]) => blocked[name]);
  const parts = [];
  if (sees.length) parts.push(`noindex keeps this page out of ${list(sees)}.`);
  if (unseen.length) parts.push(`robots.txt blocks ${list(unseen.map(([, crawler]) => crawler))}, so ${list(unseen.map(([name]) => name))} never ${unseen.length === 1 ? "sees" : "see"} the noindex.`);
  const silent = ["OpenAI", "Anthropic", "Perplexity", "Meta", "DuckDuckGo", ...(engines.some(([name]) => name === "Amazon") ? [] : ["Amazon"])];
  return [`${parts.join(" ")} ${list(silent)} don't say whether they read it.`];
}
