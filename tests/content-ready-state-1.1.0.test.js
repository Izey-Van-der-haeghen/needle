// Step 27b of 1.1.0 (seam review 2, async-2, its fourth review round). Whether the page itself has loaded comes from the
// page: Chrome's polled tab status also says "loading" while only a frame loads. The read (ANALYZE_ONPAGE) says what
// document.readyState was when it was made, and READY_STATE answers it alone, for a view that waits for the page.
import { describe, it, expect, afterEach } from "vitest";
import { loadContentScript, html } from "./helpers/content-harness.js";

let page = null;
afterEach(() => { page?.window.close(); page = null; });

describe("content.js says whether the page itself has loaded", () => {
  it("in its read and in READY_STATE, as document.readyState says it now", async () => {
    page = await loadContentScript(html("<h1>Bike repairs</h1><p>Open daily.</p>", "<title>Riverside</title>"));
    expect((await page.send({ type: "ANALYZE_ONPAGE" })).readyState).toBe("complete");
    expect(await page.send({ type: "READY_STATE" })).toEqual({ readyState: "complete" });
    // A page whose parser is done but whose images and frames are still loading.
    let state = "interactive";
    Object.defineProperty(page.document, "readyState", { configurable: true, get: () => state });
    expect((await page.send({ type: "ANALYZE_ONPAGE" })).readyState).toBe("interactive");
    expect(await page.send({ type: "READY_STATE" })).toEqual({ readyState: "interactive" });
    state = "complete";
    expect(await page.send({ type: "READY_STATE" })).toEqual({ readyState: "complete" });
  });
});
