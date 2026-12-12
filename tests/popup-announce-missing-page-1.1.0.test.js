// @vitest-environment jsdom
// Step 12 of 1.1.0 (X19): what a screen reader hears from "Check how a missing page answers". Each result says
// its headline once, the words the box shows (release-technical.md test 27); so does a request that couldn't be
// made. (tests/popup-announcements.test.js is frozen: tests/helpers/announce.js.)
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, shown, wait } from "./helpers/announce.js";
import { settle } from "./helpers/stale.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);

let probe = () => ({ ok: true, status: 200, redirected: false, headers: {}, text: "<p>Not found</p>" });
const inTab = (requests) => requests.map((r) => {
  if (r.url.includes("/needle-404-check-")) return { url: r.url, truncated: false, ms: 20, ...probe(r) };
  const p = FX.pages[r.url];
  return p ? { ok: true, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 } : { ok: false, status: 404, url: r.url, headers: {}, text: "" };
});
/** Every sentence #sr-status says from now on. */
function listen() {
  const heard = [];
  const watch = new MutationObserver(() => { if (said()) heard.push(said()); });
  watch.observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  return () => { watch.disconnect(); return heard; };
}

it("says each result's headline once: the words the box shows", async () => {
  await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => {
      if (files || func?.name !== "pageFetchAll") return [{ result: undefined }];
      // The tab can't be asked for the made-up address: Chrome's own error, read as plain words.
      if ((args?.[0] || []).some((r) => r.url.includes("/needle-404-check-")) && probe === null) throw new Error("Frame with ID 0 is showing error page");
      return [{ result: inTab(args?.[0] || []) }];
    }
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });

  const cases = [
    [() => ({ ok: true, status: 200, redirected: false, headers: {}, text: "<p>Not found</p>" }), "Missing pages answer 200 (soft 404)"],
    [() => ({ ok: false, status: 404, redirected: false, headers: {}, text: "" }), "Missing pages answer 404, as they should"],
    [(r) => ({ ok: true, status: 200, redirected: true, headers: {}, text: "<p>Home</p>", url: new URL("/", r.url).href }), "Missing pages redirect to the home page (soft 404)"],
    [() => ({ ok: false, status: 503, redirected: false, headers: {}, text: "" }), "Missing pages answer HTTP 503"],
    [() => ({ ok: false, status: 0, error: "Timed out" }), "No answer: Timed out"],
    [null, "Needle could not make the request"]
  ];
  for (const [answer, headline] of cases) {
    probe = answer;
    const stop = listen();
    $("missing-page-check").click();
    const sentence = await wait(headline);
    await settle();
    expect(sentence).toBe(shown($("missing-page-result")));
    expect(stop().filter((t) => t === headline), headline).toHaveLength(1);
  }
});
