// @vitest-environment jsdom
// Step 6 of 1.1.0 (X8): what a screen reader hears from robots.txt "Try a change". Each test says its
// headline once, and the tag shows exactly those words (ai-verdict review 7: the spec's tag and announcement
// differed). tests/popup-announcements.test.js is frozen: tests/helpers/announce.js.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, shown, wait } from "./helpers/announce.js";
import { settle, startNewAudit } from "./helpers/stale.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const ROBOTS_URL = `${new URL(FX.url).origin}/robots.txt`;
const LIVE = FX.pages[ROBOTS_URL].text;
const $ = (id) => document.getElementById(id);

/** What the site answers for robots.txt: the demo file until a case makes it fail. */
let robotsStatus = 200;
const inTab = (requests) => requests.map((r) => {
  if (r.url === ROBOTS_URL && robotsStatus !== 200) return { ok: false, status: robotsStatus, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
/** Every sentence #sr-status says from now on. */
function listen() {
  const heard = [];
  const watch = new MutationObserver(() => { if (said()) heard.push(said()); });
  watch.observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  return () => { watch.disconnect(); return heard; };
}
const type = (field, value) => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); };

/** Run the tester on this edit and these paths; the sentence it said, checked against the tag it drew. */
async function check(edit, paths, headline) {
  type($("robots-try-text"), edit);
  type($("robots-try-paths"), paths);
  const stop = listen();
  $("robots-try-run").click();
  const sentence = await wait(headline, { timeout: 5000 });
  await settle();
  expect(sentence).toBe(shown($("robots-try-result")));
  expect(stop().filter((t) => t === headline), headline).toHaveLength(1);
}

it("says each test's headline once: the words its tag shows", async () => {
  await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  $("robots-try").click();

  const allowGpt = LIVE.replace("User-agent: GPTBot\nDisallow: /", "User-agent: GPTBot\nAllow: /");
  await check(allowGpt, "/repairs/\n/checkout/", "Tested 2 paths: 2 verdicts change");
  await check(allowGpt, "/repairs/", "Tested 1 path: 1 verdict changes");
  await check(LIVE, "/repairs/\n/about/", "Tested 2 paths: no verdict changes");
  await check(LIVE, "\n  \n", "No path to test");
  await check(LIVE, "https://other.example/x", "No path to test");

  // robots.txt can't be read: the edit is all there is to test.
  robotsStatus = 503;
  await startNewAudit();
  if ($("robots-try-box").hidden) $("robots-try").click();
  await check("User-agent: GPTBot\nDisallow: /\n", "/repairs/", "Tested 1 path: 1 blocked verdict in your edit, live file unknown");
});
