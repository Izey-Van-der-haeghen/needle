// @vitest-environment jsdom
// The proof for tests/views-findings-1.1.0.test.js: with escapeHtml broken on purpose, the same hostile
// findings must make elements. If this ever passes without them, the check proves nothing.
import { it, expect, vi } from "vitest";
import { findingsCardHtml } from "../lib/views/findings.js";

vi.mock("../lib/popup-helpers.js", async (importOriginal) => ({ ...(await importOriginal()), escapeHtml: (s) => String(s ?? "") }));

it("catches page text drawn as HTML in Fix this first's card when escaping is broken", () => {
  const MARK = "data-needle-xss";
  const finding = { id: "img-alt", severity: "medium", area: "Images", title: `<img src=x onerror=1 ${MARK}>`, why: "w", fix: "f", examples: [], targets: [] };
  const html = findingsCardHtml({ findings: [finding], open: true, showAll: false, openWhy: new Set(), issuesShown: false });
  const body = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
  expect(body.querySelectorAll(`[${MARK}]`).length).toBeGreaterThan(0);
});
