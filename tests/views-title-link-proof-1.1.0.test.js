// @vitest-environment jsdom
// The proof for tests/views-title-link-1.1.0.test.js: with escaping broken on purpose, the same hostile page
// must make elements in "Title in Google" and in its report row. If this ever passes without them, the
// check proves nothing.
import { it, expect, vi } from "vitest";
import { titleLinkHtml, titleLinkReportRows } from "../lib/views/title-link.js";
import { titleRewriteRisk } from "../lib/title-link.js";

vi.mock("../lib/popup-helpers.js", async (importOriginal) => ({
  ...(await importOriginal()),
  escapeHtml: (s) => String(s ?? ""),
  pageText: (t, fallback = "") => (t ? `<bdi>${t}</bdi>` : fallback)
}));

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const SITE = "https://www.riverside.example";
const onpage = {
  url: `${SITE}/fietsen/`, title: `${PAYLOAD}Riverside`, description: `${PAYLOAD} fiets`,
  headings: [{ level: 1, text: `${PAYLOAD} H1` }], og: { title: `${PAYLOAD} og`, siteName: `${PAYLOAD}Riverside` }, schema: [], canonical: "", robots: ""
};
const model = titleRewriteRisk({ onpage, sameTitle: { audited: 3, same: [`${SITE}/x/?q=${PAYLOAD}`, `${SITE}/y/`] } });
const parse = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;

it("catches page text drawn as HTML in the block when escaping is broken", () => {
  expect(parse(titleLinkHtml(model, { open: true, sameOpen: true })).querySelectorAll(`[${MARK}]`).length).toBeGreaterThan(0);
});

it("catches page text drawn as HTML in the report row when escaping is broken", () => {
  const [[, cell]] = titleLinkReportRows({ titleLink: model }, { esc: (s) => String(s ?? ""), tag: (t) => t });
  expect(parse(cell).querySelectorAll(`[${MARK}]`).length).toBeGreaterThan(0);
});
