// @vitest-environment jsdom
// Step 24 of 1.1.0 (X16), review: the guards that keep a starter that isn't ready off the clipboard. A "not
// ready" starter says "so it can't be copied": its Copy is aria-disabled, which the popup's capture listener
// turns into no action. And Copy builds the starter again at the click and checks it there (popup.js,
// starterCopy): a starter that is no longer ready by then says "Could not copy" and writes nothing.
// checkStarter is wrapped so a test can make Needle's validator find a problem; the builders never make one
// (tests/schema-starter-1.1.0.test.js, test 27).
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const state = { problem: false };
vi.mock("../lib/schema-starter.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, checkStarter: (s) => (state.problem ? { placeholders: [], problems: ['BreadcrumbList: missing required "itemListElement"'] } : real.checkStarter(s)) };
});

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const ORIGIN = new globalThis.URL(FX.url).origin;
const $ = (id) => document.getElementById(id);
const copied = [];
const crumbsCopy = () => document.querySelector('#schema-card details.starter[data-suggestion="BreadcrumbList"] button.copy-btn');

beforeAll(async () => {
  await loadPopup({
    onpage: {
      schema: FX.onpage.schema.filter((s) => s.type !== "BreadcrumbList"),
      breadcrumbTrail: [{ text: "Home", href: `${ORIGIN}/` }, { text: "Repairs", href: "" }]
    }
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await vi.waitFor(() => expect(crumbsCopy()).toBeTruthy(), { timeout: 3000 });
});

describe("a starter that isn't ready is never copied", () => {
  it("one that is no longer ready at the click says Could not copy and writes nothing", async () => {
    const btn = crumbsCopy();
    expect(btn.hasAttribute("aria-disabled")).toBe(false);
    state.problem = true;
    $("copy-toast")?.remove();
    btn.click();
    await vi.waitFor(() => expect($("copy-toast")?.classList.contains("visible")).toBe(true));
    expect($("copy-toast").textContent).toBe("Could not copy");
    expect(copied).toEqual([]);
  });

  it("one drawn as not ready keeps Copy aria-disabled, and pressing it does nothing", async () => {
    state.problem = true;
    document.querySelector('#panel-onpage [data-refresh="onpage"]')?.click();
    await vi.waitFor(() => expect(crumbsCopy()?.getAttribute("aria-disabled")).toBe("true"), { timeout: 3000 });
    const btn = crumbsCopy();
    expect(document.getElementById(btn.getAttribute("aria-describedby")).textContent).toMatch(/^Needle's validator found a problem in this starter, so it can't be copied: /);
    $("copy-toast")?.remove();
    btn.click();
    await new Promise((r) => setTimeout(r, 50));
    expect($("copy-toast")).toBeNull();
    expect(copied).toEqual([]);
  });
});
