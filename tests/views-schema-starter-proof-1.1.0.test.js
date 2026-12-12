// @vitest-environment jsdom
// The proof for the hostile check in tests/schema-starter-view-1.1.0.test.js: with escapeHtml broken on
// purpose, a hostile H1 and crumb must make elements inside the starter's lists and its block. If this ever
// passes without them, that check proves nothing.
import { it, expect, vi } from "vitest";
import { worthAddingHtml } from "../lib/views/schema-starter.js";
import { suggestMissingSchemas } from "../lib/schema-validator.js";

vi.mock("../lib/popup-helpers.js", async (importOriginal) => ({ ...(await importOriginal()), escapeHtml: (s) => String(s ?? "") }));

it("catches page text drawn as HTML in a starter when escaping is broken", () => {
  const MARK = "data-needle-xss";
  const onpage = {
    url: "https://www.fietsen.example/nl/fietsen/herstellen/", title: "x", og: {}, schema: [], links: { details: [] }, images: [],
    headings: [{ level: 1, text: `<b ${MARK}>x</b>`, hidden: false }], schemaSignals: { hasBreadcrumb: true, hasArticleTag: true, hasAuthorByline: true },
    authorByline: "By Jan Peeters", bylineHidden: false, visibleDates: [],
    breadcrumbTrail: [{ text: `<b ${MARK}>Home</b>`, href: "https://www.fietsen.example/" }, { text: "Herstellen", href: "" }]
  };
  const box = document.createElement("div");
  box.innerHTML = worthAddingHtml(suggestMissingSchemas(onpage), onpage);
  expect(box.querySelectorAll(`details.starter [${MARK}]`).length).toBeGreaterThan(1);
});
