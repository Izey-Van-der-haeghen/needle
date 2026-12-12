// @vitest-environment jsdom
// The 1.1.0 browser round, part 3, F1, in the real side panel: its automatic Core Web Vitals reading came right at
// the load event, before Chrome reported the largest image (it does once the frame that painted it is on screen),
// and the card showed "0.02 s, good" with the paragraph as the largest element. Here the real content.js answers
// the panel's GET_VITALS on the browser round's page (tests/helpers/vitals-late-image.js), asked 3 ms after the
// load, and Chrome's entry for the image comes 12 ms after the question. The card ends with the image's LCP.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { loadContentScript } from "./helpers/content-harness.js";
import { LATE_HTML, lateImagePage } from "./helpers/vitals-late-image.js";

const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const lcpRow = () => [...$("vitals-result").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === "Largest Contentful Paint (LCP)");
const pages = [];
let harness;

/** GET_VITALS, answered by content.js in a page that has just loaded (its clock 3 ms past the load event). */
async function justLoaded(msg) {
  const url = harness?.tab.url || "https://www.riverside-bikes.example/repairs/";
  const late = lateImagePage(url);
  const page = await loadContentScript(LATE_HTML, { url, perf: late.perf });
  pages.push(page);
  const answer = page.send(msg);
  setTimeout(late.addImage, 12);
  return answer;
}

beforeAll(async () => {
  harness = await loadPopup({ panel: true, tabHandlers: { GET_VITALS: justLoaded } });
});
afterAll(() => pages.splice(0).forEach((p) => p.window.close()));

describe("the side panel's automatic reading right after the page loaded", () => {
  it("ends with the image Chrome reports after the load, not the paragraph before it", async () => {
    await vi.waitFor(() => expect(lcpRow()).toBeTruthy(), { timeout: 4000 });
    const lcp = words(lcpRow().querySelector(".v"));
    expect(lcp).toMatch(/^0\.42 s good Largest element: image hero\.png/);
    expect(lcp).not.toMatch(/0\.02 s|This page exists/);
    expect(harness.tabMessages.filter((m) => m.msg.type === "GET_VITALS")).toHaveLength(1);
    expect($("vitals-measure").getAttribute("aria-disabled")).toBe("false");
  });
});
