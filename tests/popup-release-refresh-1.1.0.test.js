// @vitest-environment jsdom
// Step 23b of 1.1.0 in the real popup: the hostile page's server sends a meta refresh to the staging host,
// with an injection attempt in its address. The release check (the tab shows live) lists it as a problem on
// live and gives it to Fix this first as a place of staging-refs; both show the address as text, and the
// screen reader hears the card's headline. Its own registration, not one in tests/helpers/boxes/: the
// refresh box there (step 8) needs its "x:" refresh to be the page's first valid one.
import { it, expect, vi, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, injected, MARK } from "./helpers/hostile-page.js";
import { wait, shown } from "./helpers/announce.js";
import * as releaseBox from "./helpers/boxes/release.js";

const STAGING_HOST = "staging.riverside-bikes.example";

/** The live page refreshes to staging after 5 seconds; the staging host answers as the release box's does. */
const registration = {
  file: "popup-release-refresh-1.1.0.test.js",
  boxes: ["release-result"],
  serve(pages, { FX, PAYLOAD, escapeAttr }) {
    const page = pages[FX.url];
    page.text = page.text.replace("<head>", `<head><meta http-equiv="refresh" content="${escapeAttr(`5; url=https://${STAGING_HOST}/moved/?q=${PAYLOAD}`)}">`);
  },
  fetch: releaseBox.fetch
};

afterAll(() => vi.unstubAllGlobals());

it("a meta refresh to staging with an injection attempt: a problem on live and a staging-refs place, both as text", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  await loadPopup(hostileOptions([registration]));
  await vi.waitFor(() => expect(document.getElementById("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });

  document.getElementById("tab-compare").click();
  document.getElementById("compare-mode-release").click();
  const host = document.getElementById("release-host");
  host.value = STAGING_HOST;
  host.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("run-release").click();
  await vi.waitFor(() => { if (!document.getElementById("release-card")) throw new Error("release result not drawn"); }, { timeout: 3000 });

  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  const card = document.getElementById("release-card");
  const problem = [...card.querySelectorAll(".finding")].find((li) => li.querySelector(".finding-title").textContent === "Live's meta refresh redirects to staging");
  expect(problem, "the refresh is listed").toBeTruthy();
  expect(problem.querySelector(".plain-list li").textContent).toContain(`${STAGING_HOST}/moved/?q=`);
  expect(problem.querySelector(".plain-list li").textContent).toContain(MARK);
  expect(shown(document.getElementById("release-result"))).toBe("1 problem on live");
  await wait("1 problem on live");

  await vi.waitFor(() => expect(document.querySelector('#findings-slot [data-fid="staging-refs"]')).toBeTruthy());
  const examples = [...document.querySelectorAll('#findings-slot [data-fid="staging-refs"] .plain-list li')].map((li) => li.textContent);
  const refresh = examples.find((e) => e.startsWith("meta refresh: "));
  expect(refresh).toContain(`${STAGING_HOST}/moved/?q=`);
  expect(refresh).toContain(MARK);
  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
});
