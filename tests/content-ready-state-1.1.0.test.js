// Step 27b of 1.1.0 (seam review 2, async-2, its fourth review round). Whether the page itself has loaded comes from the
// page: Chrome's polled tab status also says "loading" while only a frame loads. The read (ANALYZE_ONPAGE) says what
// document.readyState was when it was made, and READY_STATE answers it, for a view that waits for the page. Both name
// the document read (doc), so a view can tell a reload from the page's own History API call.
import { describe, it, expect, afterEach } from "vitest";
import { loadContentScript, html } from "./helpers/content-harness.js";

let page = null;
afterEach(() => { page?.window.close(); page = null; });

describe("content.js says whether the page itself has loaded", () => {
  it("in its read and in READY_STATE, as document.readyState says it now", async () => {
    page = await loadContentScript(html("<h1>Bike repairs</h1><p>Open daily.</p>", "<title>Riverside</title>"));
    expect((await page.send({ type: "ANALYZE_ONPAGE" })).readyState).toBe("complete");
    expect((await page.send({ type: "READY_STATE" })).readyState).toBe("complete");
    // A page whose parser is done but whose images and frames are still loading.
    let state = "interactive";
    Object.defineProperty(page.document, "readyState", { configurable: true, get: () => state });
    expect((await page.send({ type: "ANALYZE_ONPAGE" })).readyState).toBe("interactive");
    expect((await page.send({ type: "READY_STATE" })).readyState).toBe("interactive");
    state = "complete";
    expect((await page.send({ type: "READY_STATE" })).readyState).toBe("complete");
  });

  // The 1.1.0 browser round (part 1, S1): a reload makes a new document; the page's own History API calls keep it.
  it("names its document with one token, the same in every read and READY_STATE, and another in another document", async () => {
    page = await loadContentScript(html("<h1>Bike repairs</h1>", "<title>Riverside</title>"));
    const { doc } = await page.send({ type: "ANALYZE_ONPAGE" });
    expect(doc).toMatch(/^[0-9a-z]{2,}$/);
    page.window.history.replaceState({ step: 2 }, "", page.window.location.href);
    expect((await page.send({ type: "READY_STATE" })).doc).toBe(doc);
    expect((await page.send({ type: "ANALYZE_ONPAGE" })).doc).toBe(doc);
    page.window.close();
    page = await loadContentScript(html("<h1>Bike repairs</h1>", "<title>Riverside</title>"));
    expect((await page.send({ type: "READY_STATE" })).doc).not.toBe(doc);
  });
});
