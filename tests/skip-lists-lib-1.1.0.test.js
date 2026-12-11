// @vitest-environment jsdom
// Step 3 of 1.1.0, P1 (fix-workflow.md section 4): a button before each long list that moves keyboard
// focus past it (W3C technique G123: "Activating the link advances the keyboard focus past the block").
// This file holds the parts that need no popup: the button's markup and threshold, where focus goes
// (nextFocusableAfter), and the CSS that hides it until it has keyboard focus. The popup's lists are in
// tests/skip-lists-1.1.0.test.js and tests/skip-lists-short-1.1.0.test.js.
import { describe, it, expect, afterEach } from "vitest";
import { skipButton, nextFocusableAfter } from "../lib/popup-helpers.js";
import { readRules, declared } from "./helpers/css-rules.js";

const PAYLOAD = `"><img src=x onerror=alert(1)>`;
const fragment = (html) => { const t = document.createElement("template"); t.innerHTML = html; return t.content; };

describe("skipButton: a button for a list of 10 or more", () => {
  it("draws nothing for fewer than 10 items, or a count that isn't a number", () => {
    for (const n of [0, 1, 9, -10, NaN, undefined, null, "12"]) expect(skipButton(n, "links", "link-items"), String(n)).toBe("");
  });

  it("from 10 items: a native button named for what it skips, pointing at its list", () => {
    for (const [n, noun, label] of [[10, "links", "Skip past the 10 links"], [200, "images", "Skip past the 200 images"], [1234, "headings", "Skip past the 1,234 headings"]]) {
      const btn = fragment(skipButton(n, noun, "the-list")).firstElementChild;
      expect(btn.localName).toBe("button");
      expect(btn.getAttribute("type")).toBe("button");
      expect(btn.textContent).toBe(label);
      expect(btn.dataset.skipList).toBe("the-list");
      // The id lets rerender give focus back when the list is drawn again.
      expect(btn.id).toBe("skip-the-list");
      expect(btn.classList.contains("link-btn") && btn.classList.contains("skip-list")).toBe(true);
      // The name is the text: nothing overrides it.
      expect(btn.hasAttribute("aria-label") || btn.hasAttribute("aria-labelledby")).toBe(false);
    }
  });

  it("escapes what it is given, as every builder does", () => {
    const html = skipButton(12, PAYLOAD, PAYLOAD);
    const frag = fragment(html);
    expect(frag.querySelector("img")).toBeNull();
    expect(frag.children).toHaveLength(1);
    expect(frag.firstElementChild.textContent).toBe(`Skip past the 12 ${PAYLOAD}`);
    expect(frag.firstElementChild.dataset.skipList).toBe(PAYLOAD);
  });
});

describe("nextFocusableAfter: where the skip button sends focus", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  /** A list with a button inside, then `after`, then a target button. */
  function page(after) {
    document.body.innerHTML = `<main><button id="before">Before</button><ul id="list"><li><button id="inside">In the list</button></li></ul>${after}<button id="target">Target</button></main>`;
    return document.getElementById("list");
  }

  it("is the first control after the list, never one inside it or before it", () => {
    expect(nextFocusableAfter(page("")).id).toBe("target");
  });

  it.each([
    ["a link", `<a href="/x" id="hit">Link</a>`],
    ["a field", `<input id="hit">`],
    ["a select", `<select id="hit"><option>A</option></select>`],
    ["a text area", `<textarea id="hit"></textarea>`],
    ["a closed fold's own summary", `<details><summary id="hit">More</summary><button>Inside</button></details>`],
    ["an open fold's summary", `<details open><summary id="hit">More</summary></details>`],
    ["an element with tabindex 0", `<div tabindex="0" id="hit">Region</div>`],
    // HTML's rules for parsing integers allow a plus sign.
    ["an element with tabindex +0", `<div tabindex="+0" id="hit">Region</div>`],
    // A tabindex that isn't an integer is ignored, so a native control keeps its focus, as in Chrome.
    ["a button with a tabindex that isn't a number", `<button tabindex="abc" id="hit">Still a button</button>`],
    ["a busy button (aria-disabled keeps focus)", `<button aria-disabled="true" id="hit">Busy</button>`],
    // Inside a closed fold, what is in its own summary shows.
    ["a button inside a closed fold's own summary", `<details><summary tabindex="-1"><button id="hit">In the summary</button></summary><button>Inside</button></details>`]
  ])("stops at %s", (_name, after) => {
    expect(nextFocusableAfter(page(after)).id).toBe("hit");
  });

  it.each([
    ["a link without href", `<a>Anchor</a>`],
    ["a hidden element", `<div hidden><button>Hidden</button></div>`],
    ["an inert element", `<div inert><button>Inert</button></div>`],
    ["a disabled button", `<button disabled>Off</button>`],
    ["a field in a disabled fieldset", `<fieldset disabled><input></fieldset>`],
    ["a hidden input", `<input type="hidden" value="x">`],
    ["tabindex -1", `<button tabindex="-1">Out of the Tab order</button>`],
    // HTML's rules for parsing integers: leading white space is skipped, and what follows the digits is ignored.
    ["tabindex \" -1\"", `<button tabindex=" -1">Out of the Tab order</button>`],
    ["tabindex \"-1x\"", `<button tabindex="-1x">Out of the Tab order</button>`],
    ["a div with a tabindex that isn't a number", `<div tabindex="abc">Not focusable</div>`],
    ["the content of a closed fold", `<details><summary tabindex="-1">Summary out of order</summary><button>Inside</button><a href="/x">Link</a></details>`],
    ["an open fold inside a closed fold, summary included", `<details><summary tabindex="-1">Outer</summary><details open><summary>Inner</summary><button>Deep</button></details></details>`],
    // The inner fold's own summary would show if its fold stood alone: the closed fold around it hides it.
    ["a closed fold inside a closed fold, summary included", `<details><summary tabindex="-1">Outer</summary><details><summary>Inner</summary><button>Deep</button></details></details>`]
  ])("passes over %s", (_name, after) => {
    expect(nextFocusableAfter(page(after)).id).toBe("target");
  });

  it("returns null when nothing focusable follows, or there is no list", () => {
    document.body.innerHTML = `<button>Before</button><ul id="list"><li><button>In</button></li></ul><p>Text</p><div hidden><button>Hidden</button></div>`;
    expect(nextFocusableAfter(document.getElementById("list"))).toBeNull();
    expect(nextFocusableAfter(null)).toBeNull();
  });

  it("looks only inside the root it is given", () => {
    document.body.innerHTML = `<section id="panel"><ul id="list"><li>One</li></ul></section><button id="outside">Outside</button>`;
    expect(nextFocusableAfter(document.getElementById("list")).id).toBe("outside");
    expect(nextFocusableAfter(document.getElementById("list"), document.getElementById("panel"))).toBeNull();
  });
});

describe("the CSS: hidden until it has keyboard focus, then in the flow at the link-button height", () => {
  const popup = readRules("popup.css");
  const base = readRules("base.css");
  const HIDE = ".skip-list:not(:focus-visible)";
  const SHOW = ".skip-list:focus-visible";

  it("is hidden the way .visually-hidden is, while it hasn't keyboard focus", () => {
    // jsdom can't compute :focus-visible; the full check's Tab walk proves the visible state in Chromium and WebKit.
    for (const [prop, value] of [["position", "absolute"], ["width", "1px"], ["height", "1px"], ["overflow", "hidden"], ["clip", "rect(0 0 0 0)"], ["white-space", "nowrap"]]) {
      expect(declared(popup, HIDE, prop), prop).toBe(value);
    }
  });

  it("shows in the flow when focused, never over the text (WCAG 2.4.11)", () => {
    expect(declared(popup, SHOW, "display")).toBe("inline-flex");
    expect(declared(popup, SHOW, "margin")).toBe("4px 0");
    for (const prop of ["position", "width", "height", "clip", "overflow", "opacity", "visibility", "transform"]) {
      expect(declared(popup, SHOW, prop), prop).toBeUndefined();
    }
  });

  it("no other rule styles it: only the two states above name .skip-list, outside any media query", () => {
    // A later ".skip-list { display: none }" would take it out of the Tab order, and ".skip-list:focus
    // { position: absolute }" would put it over the text; the full check's Tab walk can't tell either.
    const own = [...base, ...popup].filter((r) => r.selectors.some((s) => s.includes("skip-list")));
    expect(own.map((r) => `${r.media ?? ""} ${r.selectors.join(", ")}`.trim()).sort()).toEqual([HIDE, SHOW].sort());
  });

  it("keeps the 24 px link-button height (WCAG 2.5.8): no rule makes a skip button smaller", () => {
    expect(declared(base, ".link-btn", "min-height")).toBe("24px");
    const own = [...base, ...popup].filter((r) => r.selectors.some((s) => s.includes(".skip-list")));
    expect(own.length).toBeGreaterThan(0);
    for (const r of own) {
      if (r.selectors.includes(HIDE)) continue; // the hidden state is 1 px on purpose
      for (const prop of ["min-height", "height", "max-height", "padding", "padding-block", "padding-top", "padding-bottom", "font-size", "line-height"]) {
        expect(r.decls[prop], `${r.selectors.join(", ")} sets ${prop}`).toBeUndefined();
      }
    }
  });
});
