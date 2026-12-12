// @vitest-environment jsdom
// The mutation that proves the "nothing is stored or sent" check of tests/popup-vitals-private-1.1.0.test.js
// can fail (review C17, tests 37 and 38): here lib/vitals.js is changed so that reading a measurement also
// saves it, sends it to a server and hands it to the worker, as a careless change could. Each part of the
// check must then throw. Nothing in Needle is changed: the mutation lives only in this file's module mock.
import { it, expect, vi, afterAll } from "vitest";
import { openPanel, measureAgain, refreshWith, watchLeaks, expectNothingLeft, expectReadingNotIn, expectSameStored, storedNow, GOOD, POOR } from "./helpers/vitals-popup.js";

// What the mutation does, switched per part of the test.
const leak = { whole: true, unmarked: true, send: true };
vi.doMock("../lib/vitals.js", async (importOriginal) => {
  const vitals = await importOriginal();
  return {
    ...vitals,
    summariseVitals: (reply) => {
      const s = vitals.summariseVitals(reply);
      // The whole answer, under a name that says what it is.
      if (leak.whole) chrome.storage.local.set({ lastVitals: reply });
      // Only the numbers, under a name that doesn't: no mark, no "vital" in it.
      if (leak.unmarked && s.state === "ok") chrome.storage.local.set({ lastSpeed: { ms: s.lcp.ms, cls: s.cls.value, at: Date.now() } });
      if (leak.send) {
        globalThis.fetch?.("https://collector.example/vitals", { method: "POST", body: JSON.stringify(reply) }).catch(() => {});
        chrome.runtime.sendMessage({ type: "SAVE_VITALS", reply }).catch(() => {});
      }
      return s;
    }
  };
});
afterAll(() => { vi.doUnmock("../lib/vitals.js"); vi.restoreAllMocks(); });

it("a reading that is saved, under any name, sent or handed to the worker fails each part of the check", async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  await openPanel(GOOD);
  const watch = watchLeaks();
  await measureAgain(POOR);
  const seen = watch.stop();
  const only = (key) => ({ writes: seen.writes.filter((w) => w.json.includes(key)), fetches: [], messages: [] });
  expect(() => expectNothingLeft(only("lastVitals"))).toThrow(/^something was stored: local .*lastVitals/);
  expect(() => expectNothingLeft(only("lastSpeed"))).toThrow(/^something was stored: local .*lastSpeed/);
  expect(() => expectReadingNotIn(only("lastVitals").writes)).toThrow(/^the reading was stored: local .*lastVitals/);
  expect(() => expectNothingLeft({ writes: [], fetches: seen.fetches, messages: [] })).toThrow("requests were made: https://collector.example/vitals");
  expect(() => expectNothingLeft({ writes: [], fetches: [], messages: seen.messages })).toThrow("the worker was asked: SAVE_VITALS");

  // An audit that stores only the numbers, unmarked: the mark check can't see it, the comparison does.
  Object.assign(leak, { whole: false, send: false });
  await refreshWith(GOOD);
  const afterGood = await storedNow();
  await refreshWith(POOR);
  const afterPoor = await storedNow();
  expect(() => expectSameStored(afterGood, afterPoor)).toThrow(/^local storage differs with the reading: .*"ms":900.* → .*"ms":5200/);
  vi.unstubAllGlobals();
});
