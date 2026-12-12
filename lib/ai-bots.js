// The AI crawlers Needle checks in robots.txt, and what blocking each one does, in the vendors' own
// words. lib/geo.js reads the list for the AI crawler rows and the score; lib/ai-verdict.js reads
// `blocked` and `ignoresRobots` for the product verdicts.

/**
 * The day every crawler page behind this list was last read. dev/check/fullcheck.mjs warns when it
 * is more than 92 days old: the vendors add and rename bots.
 */
export const AI_LIST_CHECKED = "2026-12-07";

/**
 * AI crawlers and what a robots.txt Disallow does for each, per the vendors' own crawler pages.
 *   kind "search":   blocking keeps the site out of that AI's answers and citations.
 *   kind "training": blocking only opts out of model training; answers are unaffected.
 *   kind "user":     a fetch the user asked for. OpenAI, Perplexity, Meta and Amazon say robots.txt
 *                    may not apply (ignoresRobots); Anthropic says its bots follow it (honoursRobots),
 *                    so blocking Claude-User keeps the site out of Claude's answers.
 *   kind "control":  a robots.txt token, not a crawler (Google-Extended).
 * Only blocks that keep the site out of answers count against AI visibility (keepsOutOfAnswers).
 *
 * For the bots a product verdict reads:
 *   blocked.effect: "out" when the vendor says a block keeps the site out of the product, "less" when it
 *                   says only that allowing the bot helps (PLAN: "limited", not "kept out");
 *   blocked.quote:  what the vendor says, quoted where the vendor's words are short enough;
 *   ignoresRobots:  the end of the sentence "<ua> …" that says a user fetcher may not follow robots.txt.
 * Sources: the pages listed in lib/ai-verdict.js (PRODUCTS[].docs), read on AI_LIST_CHECKED.
 */
export const AI_BOTS = [
  { ua: "OAI-SearchBot", vendor: "OpenAI", kind: "search", purpose: "ChatGPT search results and citations",
    blocked: { effect: "out", quote: 'OpenAI: opted-out sites "will not be shown in ChatGPT search answers"; they can still appear as navigational links.' } },
  { ua: "ChatGPT-User", vendor: "OpenAI", kind: "user", purpose: "Pages a ChatGPT user asks it to visit",
    ignoresRobots: 'fetches pages a user asks for; OpenAI says robots.txt "may not apply".' },
  { ua: "GPTBot", vendor: "OpenAI", kind: "training", purpose: "Training OpenAI models" },
  { ua: "Claude-SearchBot", vendor: "Anthropic", kind: "search", purpose: "Claude search results",
    blocked: { effect: "less", quote: 'Anthropic: this "may reduce your site\'s visibility" in its search results.' } },
  { ua: "Claude-User", vendor: "Anthropic", kind: "user", honoursRobots: true, purpose: "Pages fetched to answer a Claude user's question. Anthropic says its bots follow robots.txt",
    blocked: { effect: "out", quote: 'Anthropic: this "prevents our system from retrieving your content in response to a user query".' } },
  { ua: "ClaudeBot", vendor: "Anthropic", kind: "training", purpose: "Training Anthropic models" },
  { ua: "PerplexityBot", vendor: "Perplexity", kind: "search", purpose: "Perplexity search index and citations",
    blocked: { effect: "less", quote: 'Perplexity: allow it "to ensure your site appears in search results".' } },
  { ua: "Perplexity-User", vendor: "Perplexity", kind: "user", purpose: "Pages a Perplexity user asks it to visit",
    ignoresRobots: 'fetches pages a user asks for and "generally ignores robots.txt rules".' },
  // A robots.txt token, not a crawler: Googlebot fetches. It controls training of the future foundation
  // models behind Google's generative AI products and grounding those products outside Search, such as
  // Gemini apps (Google's Google-Extended page and its blog of 30 October 2026). Not every model: the page
  // leaves out spam and abuse, specialised, accessibility and translation models. Google Search and AI
  // Overviews are not affected.
  { ua: "Google-Extended", vendor: "Google", kind: "control", purpose: "Whether Google may use the site to train the future foundation models behind its generative AI products and to ground those products outside Search, such as Gemini apps. Not a crawler; Google Search and AI Overviews are not affected",
    blocked: { effect: "out", quote: "Google won't use the site to train or ground Gemini apps." } },
  { ua: "Applebot", vendor: "Apple", kind: "search", fallback: "googlebot", purpose: "Search and answers in Spotlight, Siri and Safari. Follows Googlebot's rules when robots.txt doesn't name Applebot",
    blocked: { effect: "less", quote: 'Apple: "Enabling Applebot in robots.txt allows website content to appear in search results for Apple users."' } },
  { ua: "Applebot-Extended", vendor: "Apple", kind: "training", purpose: "Training Apple's AI models" },
  { ua: "Amzn-SearchBot", vendor: "Amazon", kind: "search", purpose: "Search in Amazon products such as Alexa",
    blocked: { effect: "out", quote: 'Amazon: allowing it makes content "eligible to appear in search experiences such as Alexa".' } },
  { ua: "Amazonbot", vendor: "Amazon", kind: "training", purpose: "Improving Amazon products, may train AI models" },
  { ua: "Amzn-User", vendor: "Amazon", kind: "user", purpose: "Fetches that answer a user's request, such as an Alexa question. Amazon says it may not follow all robots.txt rules",
    ignoresRobots: 'answers user requests and "may not follow all robots.txt directives".' },
  { ua: "Meta-WebIndexer", vendor: "Meta", kind: "search", purpose: "Meta AI search answers",
    blocked: { effect: "less", quote: 'Meta: allowing it "helps us cite and link to your content in Meta\'s AI products".' } },
  { ua: "Meta-ExternalAgent", vendor: "Meta", kind: "training", purpose: "Training Meta AI models" },
  { ua: "Meta-ExternalFetcher", vendor: "Meta", kind: "user", purpose: "Links a Meta AI user asks it to fetch. Meta says it may bypass robots.txt",
    ignoresRobots: 'fetches links a user asks for and "may bypass robots.txt".' },
  { ua: "DuckAssistBot", vendor: "DuckDuckGo", kind: "search", purpose: "DuckDuckGo's AI-assisted answers, which cite their sources",
    blocked: { effect: "out", quote: 'DuckDuckGo: blocking it opts the site "out of being a potential source for AI-assisted answers"; changes take 72 hours.' } },
  { ua: "CCBot", vendor: "Common Crawl", kind: "training", purpose: "Common Crawl dataset, used to train many models" },
  { ua: "Bytespider", vendor: "ByteDance", kind: "training", purpose: "Training ByteDance models" }
];

/** Does blocking this bot keep the site out of that AI's answers (not only out of training)? */
export const keepsOutOfAnswers = (bot) => bot.kind === "search" || bot.honoursRobots === true;
