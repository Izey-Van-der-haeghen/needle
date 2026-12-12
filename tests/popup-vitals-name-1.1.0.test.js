// @vitest-environment jsdom
// Step 27c of 1.1.0, seam review 2's truth-7 (part 1): the card is "Core Web Vitals from this visit", but Measure
// again announced "Speed from this visit: …" and its error box said "Speed from this visit could not be read". One
// name, the card's, so what a screen reader hears matches the heading it can jump to. Failed on 9f69866.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";
import * as vitals from "../lib/vitals.js";
import { thisVisitReport } from "../lib/views/vitals.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://www.riverside-bikes.example";
const $ = (id) => document.getElementById(id);
const reading = (ms) => ({ v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
  navPath: "/repairs/", path: "/repairs/", vis: [{ name: "visible", t: 0 }],
  lcps: [{ t: ms, size: 79125, url: `${SITE}/img/workshop-hero.jpg`, bytes: 0, el: 0 }], shifts: [], shiftCount: 0,
  els: [{ tag: "img", desc: "img", text: "", imgDomIndex: 1, lazy: false, fetchpriority: "high" }] });
let answer = () => reading(1840);

describe("Core Web Vitals from this visit: one name on the card, in the report, the announcement and the error", () => {
  it("the name is the card's heading and the report's", () => {
    expect(vitals.VITALS_NAME).toBe("Core Web Vitals from this visit");
    const h2 = new DOMParser().parseFromString(readFileSync(path.join(ROOT, "popup.html"), "utf8"), "text/html").querySelector("#panel-offpage .card h2");
    expect(h2.textContent).toBe(vitals.VITALS_NAME);
    const esc = (s) => String(s);
    const report = thisVisitReport({ vitals: null }, { esc, tag: () => "", kvTable: () => "" });
    expect(report).toContain(`<h3>${vitals.VITALS_NAME}</h3>`);
  });

  it("Measure again says it before the values", async () => {
    await loadPopup({ tabHandlers: { GET_VITALS: () => answer() } });
    await vi.waitFor(() => expect($("vitals-result").querySelector(".row")).not.toBeNull(), { timeout: 3000 });
    answer = () => reading(4200);
    $("vitals-measure").click();
    expect(await wait(/from this visit:/)).toBe("Core Web Vitals from this visit: LCP 4.20 s, poor; CLS 0.00, good.");
  });

  it("its error box and announcement say it too", async () => {
    answer = () => ({ __error: "The page stopped answering." });
    $("vitals-measure").click();
    await wait("Core Web Vitals from this visit could not be read");
    expect($("vitals-result").querySelector(".notice-bad strong").textContent).toBe(said());
  });
});
