// @vitest-environment jsdom
// Step 5 of 1.1.0, X9 usage preferences, in the real popup (tests/ai-prefs-1.1.0.test.js has the rules).
// The AI search readiness card shows robots.txt's Content-Signal lines and its __usage_ai-training group
// under "Usage preferences (information only)", after the crawler list and before llms.txt; a hostile
// site's lines arrive as text, in the tab and in the downloaded report. Information only: the drawn AI
// score, the crawlers, the product verdicts and Fix this first are the same once the Content-Signal lines are gone
// (ai-verdict test 36 with review correction 13; tests/popup-ai-prefs-mutation-1.1.0.test.js shows this
// comparison fails when the preferences are scored).
import { it, expect, vi, afterAll } from "vitest";
import { MARK, PAYLOAD, openWithPrefs, refreshWithout, drawnOutcome, expectInfoOnly, downloadedReport } from "./helpers/ai-prefs-popup.js";

afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const injected = (root) => [...root.querySelectorAll(`[${MARK}], b[${MARK}]`)].map((el) => el.outerHTML.slice(0, 120));
const text = (el) => el.textContent.replace(/\s+/g, " ").trim();

it("draws the usage preferences in the readiness card, page text as text; information only; the report has them too", async () => {
  await openWithPrefs();
  const block = document.getElementById("usage-prefs");
  expect(block).not.toBeNull();
  // Inside "AI search readiness", after the crawler list and before llms.txt.
  const card = block.closest(".card");
  expect(card.querySelector("h2").textContent).toMatch(/^AI search readiness/);
  const order = [...card.querySelectorAll("h3")].map((h) => h.textContent.trim().split(/\s{2,}/)[0]);
  expect(order.indexOf("Usage preferences (information only)")).toBe(order.findIndex((h) => h.startsWith("AI crawlers")) + 1);
  expect(order[order.indexOf("Usage preferences (information only)") + 1]).toMatch(/^llms\.txt/);
  // Under the crawler heading: the day the bot list was checked against the vendors' pages.
  const crawlers = [...card.querySelectorAll("h3")].find((h) => h.textContent.startsWith("AI crawlers"));
  expect(crawlers.nextElementSibling.textContent).toBe("Bot list checked against each vendor's documentation on 7 December 2026.");

  // Cloudflare's line, read; the one Needle can't read; the hostile group's line; the training group.
  const lines = text(block);
  expect(lines).toContain("Content-Signal (Cloudflare), in the User-agent: * group: search=yes, ai-train=no, use=reference");
  expect(lines).toContain("ai-train: no. Training or fine-tuning AI models.");
  expect(lines).toContain(`Content-Signal (Cloudflare), in the User-agent: * group: search=${PAYLOAD}`);
  expect(lines).toContain("Needle reads only lines written as lower-case key=value pairs separated by commas, so its signals are unknown.");
  expect(lines).toContain(`Content-Signal (Cloudflare), in the group for ${PAYLOAD}: ai-input=no`);
  expect(lines).toContain("Applies to none of the crawlers Needle checks.");
  expect(lines).toContain("Not to GPTBot and CCBot: the groups they follow in robots.txt don't have this line.");
  // Read for the page's own path: /repairs/ is allowed, "/" is not.
  expect(lines).toContain("Training preference (User-agent: __usage_ai-training): wanted for this page Allow: /repairs/");
  expect(lines).toContain("These are requests. Whether a product follows them is up to its vendor; to keep a bot out, block it.");
  expect(injected(document)).toEqual([]);
  // Information, not a verdict: no status tag in the block.
  expect(block.querySelectorAll(".tag")).toHaveLength(0);

  // The report: the same block, escaped.
  const report = new DOMParser().parseFromString(await downloadedReport(), "text/html");
  const section = report.querySelector("#ai #usage-prefs-report");
  expect(section).not.toBeNull();
  expect(text(section)).toContain("Content-Signal (Cloudflare), in the User-agent: * group: search=yes, ai-train=no, use=reference");
  expect(text(section)).toContain(`Content-Signal (Cloudflare), in the group for ${PAYLOAD}: ai-input=no`);
  expect(text(section)).toContain("Training preference (User-agent: __usage_ai-training): wanted for this page Allow: /repairs/");
  expect(text(report.querySelector("#ai"))).toContain("Bot list checked against each vendor's documentation on 7 December 2026.");
  expect(injected(report)).toEqual([]);

  // The same page and rules without the Content-Signal lines: nothing scored or found changes, Gemini's
  // verdict included.
  const withPrefs = drawnOutcome();
  await refreshWithout();
  const without = drawnOutcome();
  expect(without.products.some((p) => p.includes("Gemini apps"))).toBe(true);
  expectInfoOnly(withPrefs, without);
  const after = text(document.getElementById("usage-prefs"));
  expect(after).not.toContain("Content-Signal (Cloudflare)");
  expect(after).toContain("Training preference (User-agent: __usage_ai-training): wanted for this page Allow: /repairs/");
});
