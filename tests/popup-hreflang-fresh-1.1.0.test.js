// @vitest-environment jsdom
// Final check of 1.1.0, R1-NET-1: "Check the alternates" loads each alternate past the browser's HTTP cache, as
// On-page's server check does, so a return link added since the last check shows at once (see
// tests/fresh-fetch-1.1.0.test.js for the checks in lib/).
import { it, expect, vi, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";

afterEach(() => vi.unstubAllGlobals());

it("requests each alternate with cache no-store, without cookies", async () => {
  const fetch = vi.fn(async (url) => ({
    status: 200, ok: true, url, headers: new Headers({ "content-type": "text/html" }),
    text: async () => `<html><head><link rel="canonical" href="${url}"></head></html>`
  }));
  vi.stubGlobal("fetch", fetch);
  await loadPopup({ allSites: true });
  document.getElementById("hreflang-check").click();
  await vi.waitFor(() => expect(document.querySelector("#hreflang-cluster table")).not.toBeNull());
  const asked = fetch.mock.calls.filter(([url]) => /^https?:/.test(String(url)));
  expect(asked.length).toBeGreaterThan(0);
  for (const [, init] of asked) expect([init.cache, init.credentials]).toEqual(["no-store", "omit"]);
});
