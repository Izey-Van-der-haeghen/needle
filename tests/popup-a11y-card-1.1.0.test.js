// @vitest-environment jsdom
// Step 20 of 1.1.0, N2 in the real popup (notes/design-1.1.0/speed-a11y.md 2.1 and 2.4, tests 36, 37, 39
// and 40; PLAN 2.3). "Accessibility basics" is the last card in the On-page tab and opens by itself when
// it holds a finding; its crosshairs send HIGHLIGHT with the a11y target, and the findings' "Show N on page"
// in Fix this first sends HIGHLIGHT_ISSUES with the same targets. The tool links carry no page address.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { A11Y_PROBLEMS } from "./fixtures/a11y-1.1.0.js";

const $ = (id) => document.getElementById(id);
let popup;

beforeAll(async () => {
  popup = await loadPopup({ onpage: { a11y: A11Y_PROBLEMS } });
  await vi.waitFor(() => expect($("a11y-card")).not.toBeNull(), { timeout: 3000 });
});
afterAll(() => { vi.restoreAllMocks(); });

it("is the last card of the On-page tab, open because it holds findings", () => {
  const cards = [...$("panel-onpage").querySelectorAll(".card")].filter((c) => !c.parentElement.closest(".card"));
  expect(cards.at(-1).id).toBe("a11y-card");
  expect($("a11y-card").open).toBe(true);
  expect($("a11y-card").querySelector("h2").textContent).toBe("Accessibility basics");
});

it("a crosshair sends HIGHLIGHT with the element's a11y target", async () => {
  const btn = $("a11y-card").querySelector('button.locate[aria-label="Show this form field on the page: input[type=email][name=email]"]');
  const sent = popup.tabMessages.length;
  btn.click();
  await vi.waitFor(() => expect(popup.tabMessages.slice(sent).map((m) => m.msg.type)).toContain("HIGHLIGHT"));
  const msg = popup.tabMessages.slice(sent).find((m) => m.msg.type === "HIGHLIGHT").msg;
  expect(msg.target).toEqual({ kind: "a11y", index: 0, tag: "input", desc: "input[type=email][name=email]" });
});

it("the tool links open the tools' own pages in a new tab, with no page address", () => {
  const links = [...$("a11y-card").querySelectorAll('a[target="_blank"]')];
  expect(links.map((a) => a.href)).toEqual(["https://wave.webaim.org/", "https://www.deque.com/axe/devtools/", "https://accessibilityinsights.io/"]);
  for (const a of links) {
    expect(a.rel).toBe("noopener noreferrer");
    expect(a.href).not.toContain("riverside");
  }
});

it("Fix this first lists the findings, and Show N on page sends their a11y targets", async () => {
  $("findings-more")?.click();
  await vi.waitFor(() => expect($("show-a11y-field-label")).not.toBeNull());
  const sent = popup.tabMessages.length;
  $("show-a11y-field-label").click();
  await vi.waitFor(() => expect(popup.tabMessages.slice(sent).map((m) => m.msg.type)).toContain("HIGHLIGHT_ISSUES"));
  const msg = popup.tabMessages.slice(sent).find((m) => m.msg.type === "HIGHLIGHT_ISSUES").msg;
  expect(msg.items.map((x) => x.target)).toEqual(A11Y_PROBLEMS.items.fieldsNoLabel.map((x) => ({ kind: "a11y", index: x.i, tag: x.tag, desc: x.desc })));
  expect(msg.items[0].label).toBe("form fields without a label");
  const titles = [...document.querySelectorAll("#findings-slot .finding-title")].map((t) => t.textContent);
  expect(titles).toEqual(expect.arrayContaining(["3 form fields without a label", "1 link without text", "1 image button without alt text", "1 ARIA reference to a missing ID"]));
});
