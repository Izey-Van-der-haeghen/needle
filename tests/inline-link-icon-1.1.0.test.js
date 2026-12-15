// @vitest-environment jsdom
// Final check of 1.1.0, R1-1 and R1IF-1: the "opens in a new tab" icon (ICON.external) inside a plain text link.
// base.css draws every svg as a block, and a block inside an inline link breaks the line around it (CSS 2.1,
// 9.2.1.1): "For a full check: WAVE" / icon / ", axe DevTools" / icon / … in the Accessibility basics card, which
// opens by itself on most pages, and the same in Title in Google, Site name and favicon, the AI tab's sources,
// Which crawlers run JavaScript and Open in other tools. An icon directly inside a link without .link-btn is now
// inline (inline-block, so it keeps its 16 px), on the text's line. Icons in buttons, and in .link-btn links (an
// inline-flex box, where an icon is a flex item), stay as they were. jsdom has no layout: the computed display is
// what is checked here; the browser pass of the full check draws it.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ICON } from "../lib/views/icons.js";
import { a11yCardHtml } from "../lib/views/a11y.js";
import { readRules } from "./helpers/css-rules.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = (f) => readFileSync(path.join(ROOT, f), "utf8").replace(/@import[^;]*;/g, "");

const fieldWithoutLabel = { i: 0, tag: "input", desc: "input[type=email][name=email]", context: "main" };
const ONPAGE = {
  url: "https://www.example.com/", title: "A title", lang: "en", images: [],
  a11y: {
    v: 1,
    checked: { fields: 1, links: 0, buttons: 0, tabindex: 0, aria: 0 },
    counts: { fieldsNoLabel: 1, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0, ariaMissingRefs: 0, notChecked: 0 },
    items: { fieldsNoLabel: [fieldWithoutLabel], linksNoName: [], buttonsNoName: [], positiveTabindex: [], ariaMissingRefs: [] },
    imageLinks: [],
    capped: { fields: false, links: false, buttons: false, tabindex: false, aria: false }
  }
};
const link = (text) => `<a href="https://example.com/" target="_blank" rel="noopener noreferrer">${text} ${ICON.external}</a>`;
const display = (el) => getComputedStyle(el).display;

beforeAll(() => {
  document.head.innerHTML = `<style>${css("base.css")}\n${css("popup.css")}</style>`;
  document.body.innerHTML = `
    <section id="card">${a11yCardHtml(ONPAGE)}</section>
    <p id="sentence">${link("Google's favicon guide")} · ${link("Google's site name guide")}</p>
    <ul class="plain-list" id="list"><li>Googlebot runs JavaScript. ${link("Google Search Central")}</li></ul>
    <div class="actions" id="learn"><a class="link-btn" href="https://example.com/">Learn more ${ICON.external}</a></div>
    <button type="button" class="icon-btn" id="copy">${ICON.copy}</button>`;
});

describe("the external-link icon in a plain text link", () => {
  it("is inline in the Accessibility basics card's last line, which the card shows open", () => {
    const card = document.querySelector("#a11y-card");
    expect(card.open).toBe(true);
    const icons = [...card.querySelectorAll("p.muted > a > svg")];
    expect(icons.map((svg) => svg.parentElement.textContent.trim())).toEqual(["WAVE", "axe DevTools", "Accessibility Insights"]);
    for (const svg of icons) expect(display(svg)).toBe("inline-block");
  });

  it("is inline in a sentence and at the end of a list item", () => {
    for (const svg of document.querySelectorAll("#sentence svg, #list svg")) expect(display(svg)).toBe("inline-block");
  });

  it("keeps its size, and sits on the text's line", () => {
    const rule = readRules("base.css").find((r) => r.selectors.includes("a:not(.link-btn) > svg"));
    expect(rule?.decls).toMatchObject({ display: "inline-block" });
    expect(rule.decls["vertical-align"]).toMatch(/^-0\.\d+em$/);
    expect(rule.decls.width).toBeUndefined();
    expect(rule.decls.height).toBeUndefined();
    const svg = document.querySelector("#sentence svg");
    expect([getComputedStyle(svg).width, getComputedStyle(svg).height]).toEqual(["16px", "16px"]);
  });
});

describe("other icons stay as they were", () => {
  it("in a .link-btn link and in a button, an icon is still a block", () => {
    expect(display(document.querySelector("#learn svg"))).toBe("block");
    expect(display(document.querySelector("#copy svg"))).toBe("block");
  });
});
