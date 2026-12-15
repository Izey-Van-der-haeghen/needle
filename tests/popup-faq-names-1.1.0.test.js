// @vitest-environment jsdom
// The real popup on an FAQ page whose question name is a language-tagged value, valid JSON-LD: every tab is
// drawn. Before, the repeated-question check threw inside the On-page render, so On-page, Technical and AI
// kept their loading text and Fix this first never came (final check of 15 December 2026, R1-SC-2).
import { it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";

const ctx = "https://schema.org";
const faq = (name) => [{ type: "FAQPage", raw: { "@context": ctx, "@type": "FAQPage", mainEntity: [
  { "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text: "Vanaf 50 euro per m²." } }] } }];

// popup.js runs once per test file, so this file loads one page; the lib tests (schema-faq-names-1.1.0) cover
// the other values.
it("draws every tab when a question's name is a language-tagged value", async () => {
  await loadPopup({ onpage: { schema: faq({ "@value": "Wat kost een dak?", "@language": "nl" }) } });
  await vi.waitFor(() => {
    expect(document.getElementById("schema-card")).not.toBeNull();
    expect(document.getElementById("findings-card")).not.toBeNull();
  }, { timeout: 3000 });
  const text = (id) => document.getElementById(id).textContent;
  expect(text("panel-onpage")).not.toMatch(/Reading the page…/);
  await vi.waitFor(() => {
    expect(text("panel-technical")).not.toMatch(/Checking the server…/);
    expect(text("panel-ai")).not.toMatch(/Checking AI search access…/);
  }, { timeout: 3000 });
});
