// The AI tab's first card, "Can AI products use this page?" (C1), and its usage preferences (X9), drawn
// from the hostile server's robots.txt. serve() adds two groups whose texts carry the attempt:
//  - OAI-SearchBot, also named by the attempt, with a Content-Signal line and a Disallow rule that carry
//    it, and "Disallow: /", which keeps ChatGPT search out;
//  - __usage_ai-training, with an Allow rule for the page's index.html that carries it. Needle reads such
//    a rule as Google's parser does, also as the page's directory ("/repairs/$"), so it matches the page,
//    and the block quotes it as the rule that decided.
// The usage-preferences block shows each attempt as text, so it is a result box. The AI products card is
// not: it quotes only a robots.txt rule that matched the page's path, and a path never holds < > or "
// (the URL parser percent-encodes them; lib/robots.js compares in that form), so no site can put an
// attempt in it. visit() waits until it shows ChatGPT search kept out by the group served here. Its
// escaping is proven with a rule from the cache, which can carry anything, in
// tests/ai-products-view-1.1.0.test.js and tests/popup-ai-products-1.1.0.test.js, and in the hostile
// report with a registration's own verdicts (tests/hostile-registrations-1.1.0.test.js). Should the card ever
// show other page text, add "ai-products-slot" to boxes.
// The OAI-SearchBot block adds a high finding to Fix this first ("robots.txt blocks 1 AI answer bot"),
// which pushes another out of the top 8 the card draws: "1 heading skips a level", whose example is the
// only one that goes through exampleHtml's heading branch. So visit() then shows them all (Show all N);
// tests/popup-hostile-every-finding-1.1.0.test.js proves the visit still draws it.
import { vi } from "vitest";

export const boxes = ["usage-prefs"];

/** ChatGPT search's reason when OAI-SearchBot's group blocks the page with "Disallow: /". */
const CHATGPT_OUT = "robots.txt blocks OAI-SearchBot (Disallow: /). ";

export function serve(pages, { FX, SITE, PAYLOAD }) {
  const { pathname } = new URL(FX.url);
  pages[`${SITE}/robots.txt`].text += [
    "",
    "User-agent: OAI-SearchBot",
    `User-agent: ${PAYLOAD}`,
    // A quoted string (a Structured Fields value) may hold < > and spaces, so the line reads as written.
    `Content-Signal: search=yes, ai-train=no, note=${PAYLOAD}"`,
    `Disallow: /${PAYLOAD}`,
    "Disallow: /",
    "",
    "User-agent: __usage_ai-training",
    `Allow: ${pathname}index.html${PAYLOAD}`,
    "Disallow: /",
    ""
  ].join("\n");
}

export async function visit({ drawn }) {
  await drawn("usage-prefs", "p");
  await drawn("ai-products-slot", "#ai-products-card .verdict-list li");
  await vi.waitFor(() => {
    const row = [...document.querySelectorAll("#ai-products-card .verdict-list li")].find((li) => li.querySelector(".product-name")?.textContent === "ChatGPT search");
    if (!row?.querySelector(".product-why")?.textContent.startsWith(CHATGPT_OUT)) throw new Error("the AI products card isn't drawn from the served OAI-SearchBot group");
  }, { timeout: 3000 });
  // Every finding, with its examples: the block's finding is in Fix this first by now.
  await vi.waitFor(() => {
    if (!document.getElementById("findings-slot")?.textContent.includes("AI answer bot")) throw new Error("Fix this first doesn't have the block's finding yet");
  }, { timeout: 3000 });
  const more = document.getElementById("findings-more");
  if (more?.textContent.startsWith("Show all")) more.click();
}
