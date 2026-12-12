// @vitest-environment jsdom
// Step 6 of 1.1.0 (X8) on the hostile page (tests/helpers/hostile-page.js, with tests/helpers/boxes/robots-tester.js):
// robots.txt holds injection attempts and a "</textarea>" that would end the editor if the file were written into
// its HTML. The editor's value is the raw file, exactly as the server sent it, and nothing in the popup is made from
// it; the tester's result shows the rules and the reader's lines as text.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, injected, MARK, BOX_REGISTRATIONS } from "./helpers/hostile-page.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);

afterAll(() => vi.unstubAllGlobals());

it("holds the hostile robots.txt as the editor's value, exactly, and draws the test's result as text", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  const { chrome } = await loadPopup({ ...hostileOptions(), activeTab: "technical" });
  await vi.waitFor(() => expect($("robots-try")).not.toBeNull(), { timeout: 3000 });
  // The file as the server sends it to the tab.
  const robotsUrl = `${new URL(FX.url).origin}/robots.txt`;
  const [answer] = (await chrome.scripting.executeScript({ func: function pageFetchAll() {}, args: [[{ url: robotsUrl }]] }))[0].result;
  expect(answer.text).toContain("</textarea>");
  expect(answer.text).toContain(MARK);

  $("robots-try").click();
  expect($("robots-try-text").value).toBe(answer.text);
  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);

  // The test as the shared hostile run presses it.
  const reg = BOX_REGISTRATIONS.find((r) => r.file === "robots-tester.js");
  const drawn = (id, selector) => vi.waitFor(() => {
    const box = $(id);
    if (!box?.querySelector(selector) || box.querySelector(".loading")) throw new Error(`${id} not drawn`);
  }, { timeout: 5000 });
  await reg.visit({ drawn, PAYLOAD: `"'><img src=x onerror=1 ${MARK}>` });
  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  expect($("robots-try-result").textContent).toContain(MARK);
  expect($("robots-try-text").value.startsWith(answer.text)).toBe(true);
});
