// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-4), in the toolbar popup. "I've fixed it, check again" reloads the tab, and
// that ends the audit on screen: a check still running for it drops its answer. Here "Check how a missing page
// answers" asks the site through the tab, and its request dies with the page when the reload takes it away, as
// executeScript's does. That failure is no answer of the site's: nothing of it is drawn or said in the middle of
// the check-again. The check-again keeps a ticket of its own, so its audit still runs and tells its line.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, seeded, $, line, listenSaid } from "./helpers/fix-tracker.js";

let popup;
const answer = (r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
};
// The made-up address answers late: the reload takes the page away first (the tab starts loading the new
// document), and the request dies with it.
const scripting = async ({ func, args, files }) => {
  if (files || func?.name !== "pageFetchAll") return [{ result: undefined }];
  const reqs = args?.[0] || [];
  if (reqs.some((r) => r.url.includes("/needle-404-check-"))) {
    await vi.waitFor(() => { if (popup?.tab.status !== "loading") throw new Error("the page is still there"); }, { timeout: 10000, interval: 5 });
    throw new Error("Frame with ID 0 was removed.");
  }
  return [{ result: reqs.map(answer) }];
};
const failed = (t) => /could not make the request/i.test(t);

beforeAll(async () => {
  popup = await loadPopup({ activeTab: "technical", scripting, local: { snapshots: seeded() } });
  await vi.waitFor(() => expect($("missing-page-check")).not.toBeNull(), { timeout: 5000 });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 5000 });
});

describe("a check still running when check-again reloads the tab", () => {
  it("drops its answer: no failure is drawn or said, and the check-again's own audit tells its line", async () => {
    const heard = listenSaid();
    const drawn = [];
    const watch = new MutationObserver(() => { const t = $("missing-page-result")?.textContent || ""; if (failed(t)) drawn.push(t); });
    watch.observe($("panel-technical"), { childList: true, characterData: true, subtree: true });
    $("missing-page-check").click();
    await vi.waitFor(() => expect($("missing-page-result").textContent).toMatch(/Requesting a made-up address/), { timeout: 3000 });
    $("fix-check-again").click();
    // From the press on: the reloaded page's audit, and then its line (the On-page tab is hidden: the line is
    // said, not focused).
    const after = () => heard.all.slice(heard.all.indexOf("Reloading the page to check it again"));
    await vi.waitFor(() => expect(after().some((t) => /^Page analysed/.test(t))).toBe(true), { timeout: 6000 });
    await vi.waitFor(() => expect(after().some((t) => /^No change since your audit/.test(t))).toBe(true), { timeout: 8000 });
    watch.disconnect();
    heard.stop();
    expect(heard.all).toContain("Reloading the page to check it again");
    expect(drawn).toEqual([]);
    expect(heard.all.filter(failed)).toEqual([]);
    // The new audit drew the check's place empty, ready to be pressed again.
    expect($("missing-page-result").textContent.trim()).toBe("");
    expect($("missing-page-check").getAttribute("aria-disabled")).not.toBe("true");
  });
});
