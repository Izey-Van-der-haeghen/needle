// @vitest-environment jsdom
// Step 17 of 1.1.0, X3: the tracker reads its record from storage, which another version or a broken write may
// have filled with anything; on the hostile page (tests/helpers/hostile-page.js) the record holds injection
// attempts in every field. The tracker names findings by FINDING_INFO's names only, so nothing of the record
// reaches the screen; the report escapes even a forged comparison (tests/helpers/report-parts/fix-tracker.js).
import { it, expect, vi, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, hostileReport, injected, MARK } from "./helpers/hostile-page.js";
import { FX, DAY } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
afterAll(() => vi.unstubAllGlobals());

it("a record full of injection attempts: the line and its fold show Needle's own words only", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  const opts = hostileOptions();
  const at = Date.now() - 2 * DAY;
  const fx = { v: 1, cur: { at, nv: PAYLOAD, cfg: PAYLOAD, ran: ["page", "rendered", "ai", PAYLOAD], ids: { [PAYLOAD]: 3, "h1-missing": 1, "img-alt": PAYLOAD, "lang": 2 } }, prev: { at: PAYLOAD, ids: PAYLOAD } };
  opts.local = { ...opts.local, snapshots: { [snapText(FX.url)]: { snap: { v: 3, title: PAYLOAD, h1: PAYLOAD }, ts: at, prev: { v: 3, title: PAYLOAD }, prevTs: at, fx } } };
  await loadPopup(opts);
  await vi.waitFor(() => expect(document.getElementById("fix-tracker-summary")).not.toBeNull(), { timeout: 4000 });
  const fold = document.getElementById("fix-tracker");
  fold.open = true;
  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  expect(fold.textContent).not.toContain(MARK);
  expect([...fold.querySelectorAll("h3")].find((h) => h.textContent === "Fixed").nextElementSibling.textContent).toContain("No H1 heading");
  // The version Needle couldn't read isn't shown as an update.
  expect(fold.textContent).not.toContain("Needle was updated");
});

it("the report escapes a forged comparison in every field", async () => {
  const doc = await hostileReport();
  expect([...doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)].map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  const sec = doc.getElementById("fix-first");
  expect(sec.querySelector(".fix-tracker-head")).not.toBeNull();
  expect([...sec.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Fixed since then", "New since then"]);
  for (const h of sec.querySelectorAll("h3")) expect(h.nextElementSibling.textContent).toContain(MARK);
});
