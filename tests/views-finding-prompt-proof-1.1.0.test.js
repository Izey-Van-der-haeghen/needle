// @vitest-environment jsdom
// The proof for the hostile check in tests/views-finding-prompt-1.1.0.test.js: with escapeHtml broken on
// purpose, a hostile finding title must make elements inside "Learn more" and "Copy prompt". If this ever
// passes without them, that check proves nothing.
import { it, expect, vi } from "vitest";
import { findingWhyHtml } from "../lib/views/findings.js";

vi.mock("../lib/popup-helpers.js", async (importOriginal) => ({ ...(await importOriginal()), escapeHtml: (s) => String(s ?? "") }));

it("catches a finding's title drawn as HTML in Learn more and Copy prompt when escaping is broken", () => {
  const MARK = "data-needle-xss";
  const finding = { id: "img-alt", severity: "medium", area: "Images", title: `<b ${MARK}>x</b>`, why: "w", fix: "f", examples: [], targets: [] };
  const body = new DOMParser().parseFromString(`<!doctype html><body>${findingWhyHtml(finding, true, { prompt: true })}</body>`, "text/html").body;
  expect(body.querySelectorAll(`#learn-img-alt [${MARK}]`).length).toBe(1);
  expect(body.querySelectorAll(`#prompt-img-alt [${MARK}]`).length).toBe(1);
});
