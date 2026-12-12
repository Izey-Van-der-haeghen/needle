// Which crawlers run JavaScript, as their makers or others say, dated (notes/design-1.1.0/crawler-view.md
// 2.2 and section 7, with its review's m14). The Technical tab's crawler card lists the lines; the AI
// products card (lib/ai-verdict.js) reads Vercel's test from here. Each line says how old its source is.
// When a source changes, change its line and CRAWLERS_CHECKED together.

/** The day every source below was read. */
export const CRAWLERS_CHECKED = "2026-12-07";

const VERCEL_URL = "https://vercel.com/blog/the-rise-of-the-ai-crawler";

/**
 * Vercel's test of AI crawlers (17 December 2024): the bots it found not to run JavaScript. The same post
 * says Gemini uses Googlebot's rendering and that AppleBot renders.
 */
export const VERCEL_TEST = Object.freeze({
  by: "Vercel",
  when: "December 2024",
  url: VERCEL_URL,
  label: "Vercel: the rise of the AI crawler (December 2024)",
  noJavaScript: Object.freeze(["OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Meta-ExternalAgent", "Bytespider", "PerplexityBot"])
});

/** One line per family of crawlers, each with its source. */
export const CRAWLER_FAMILIES = Object.freeze([
  { id: "google", line: "Google Search: runs JavaScript and indexes the rendered page, but rendering can wait in a queue.",
    sourceName: "Google Search Central", sourceUrl: "https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics" },
  { id: "bing", line: "Bing (2018): “generally able to render JavaScript”, though not every framework.",
    sourceName: "Bing Webmaster Blog, October 2018", sourceUrl: "https://blogs.bing.com/webmaster/october-2018/bingbot-Series-JavaScript,-Dynamic-Rendering,-and-Cloaking-Oh-My" },
  { id: "apple", line: "Applebot: “may render the content of your website within a browser”.",
    sourceName: "Apple", sourceUrl: "https://support.apple.com/en-us/119829" },
  { id: "ai", line: `OpenAI, Anthropic and Perplexity crawlers: their documentation doesn't say. Tests by others (${VERCEL_TEST.by}, ${VERCEL_TEST.when}) found that OpenAI's, Anthropic's and Perplexity's crawlers didn't run JavaScript.`,
    sourceName: VERCEL_TEST.by, sourceUrl: VERCEL_URL }
].map(Object.freeze));
