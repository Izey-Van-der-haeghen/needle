// @vitest-environment jsdom
// Step 27a of 1.1.0, seam review 2's findings-3, in the real popup: robots.txt's rules took too long to match for
// GPTBot, which only the AI checks ask about. Googlebot's and Bingbot's verdicts are real, so the server check alone
// can't tell. popup.js gives the record the AI checks too, so the record says robots.txt wasn't checked fully, and
// "robots.txt is too complex to check fully" (AI search) is listed as not compared, never as new.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, scripting, seeded, $, line } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

vi.mock("../lib/robots.js", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    isAllowedByRobots: (text, p, ua, fallback, opts) => (ua === "GPTBot" ? { allowed: null, rule: null, unchecked: true } : real.isAllowedByRobots(text, p, ua, fallback, opts))
  };
});

const SENTENCE = "Since your audit 2 d ago: 1 fixed, 1 new, 6 still open";
let popup;
beforeAll(async () => {
  popup = await loadPopup({ scripting, local: { snapshots: seeded() } });
});

describe("findings-3 in the popup: an AI bot robots.txt was too complex to check for", () => {
  it("records robots.txt as read but not checked fully, and lists too complex as not compared, not new", async () => {
    await vi.waitFor(() => expect(line()).toBe(SENTENCE), { timeout: 4000 });
    const { fx } = (await popup.storage.local.get("snapshots")).snapshots[snapText(FX.url)];
    expect(fx.cur.ids).toHaveProperty("robots-too-complex", 1);
    // Googlebot's and Bingbot's verdicts count; the AI bots' don't (step 27a's review: one per crawler group).
    expect(fx.cur.ran).toEqual(["page", "rendered", "ai", "robots", "verdicts-google", "verdicts-bing", "sitemap", "server"]);
    $("fix-tracker").open = true;
    const head = [...$("fix-tracker").querySelectorAll("h3")].find((h) => h.textContent === "Not compared");
    expect([...head.nextElementSibling.querySelectorAll("li")].map((li) => li.textContent.trim()))
      .toEqual(["robots.txt is too complex to check fully: robots.txt couldn't be checked fully for the AI bots in both audits."]);
  });
});
