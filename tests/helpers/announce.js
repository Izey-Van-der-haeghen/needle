// What a screen reader hears and what the screen shows, for popup tests (tests/helpers/popup-harness.js).
// Result areas are not live regions: each result says one short sentence in #sr-status, and it must be the
// headline the screen shows. tests/popup-announcements.test.js is frozen; a new feature checks its own
// announcements in tests/popup-announce-<feature>.test.js with these helpers.
import { vi } from "vitest";

/** What #sr-status says now. */
export const said = () => document.getElementById("sr-status").textContent;

/** The headline as a screen reader reads it: the tag's words without its aria-hidden symbol. */
export function shown(box) {
  const el = box.querySelector("p .tag, .notice strong");
  if (!el) return "";
  const copy = el.cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return copy.textContent.trim();
}

/**
 * Wait until #sr-status says this: a string exactly, a RegExp as a match. Resolves to what it said.
 * @param {string|RegExp} expected
 * @param {{timeout?: number}} [opts]
 * @returns {Promise<string>}
 */
export async function wait(expected, { timeout = 3000 } = {}) {
  await vi.waitFor(() => {
    const now = said();
    const ok = typeof expected === "string" ? now === expected : expected.test(now);
    if (!ok) throw new Error(`#sr-status says "${now}", not ${expected}`);
  }, { timeout });
  return said();
}
