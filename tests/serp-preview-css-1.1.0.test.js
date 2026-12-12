// Step 10 of 1.1.0, X11 step a: the empty circle that stands for a favicon the preview doesn't show. It is
// drawn by its edge, so it stays in forced colours, and the edge has at least 3:1 against the preview's own
// background in light and in dark (WCAG 2.2, 1.4.11, for a shape that carries meaning; the rows say the same
// in words). The preview keeps Google's colours, so the circle reuses two of them: the css stage's colour
// ceiling (dev/check/fullcheck.mjs) is not raised. The browser pass (fullcheck, dark) measures it drawn.
import { describe, it, expect } from "vitest";
import { readRules, declared } from "./helpers/css-rules.js";

const rules = readRules("popup.css");
const DARK = ':root[data-theme="dark"]';

/** WCAG relative luminance of a #RRGGBB colour. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** The colour at the end of a border shorthand ("1px solid #4D5156"). */
const borderColour = (v) => v?.match(/#[0-9a-f]{6}\b/i)?.[0];

describe("the empty favicon circle in the preview", () => {
  it("is a round edge, not a fill, so forced colours keep it", () => {
    expect(declared(rules, ".g-favicon-none", "border-radius")).toBe("50%");
    expect(borderColour(declared(rules, ".g-favicon-none", "border"))).toBeTruthy();
    expect(declared(rules, ".g-favicon-none", "background")).toBeUndefined();
  });

  it("has 3:1 or more against the preview's background, in light and in dark", () => {
    const lightBg = declared(rules, ".serp-preview", "background");
    const darkBg = declared(rules, `${DARK} .serp-preview`, "background");
    const light = borderColour(declared(rules, ".g-favicon-none", "border"));
    const dark = declared(rules, `${DARK} .g-favicon-none`, "border-color");
    expect([lightBg, darkBg, light, dark].every((c) => /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
    expect(contrast(light, lightBg)).toBeGreaterThanOrEqual(3);
    expect(contrast(dark, darkBg)).toBeGreaterThanOrEqual(3);
  });

  it("the favicon and the circle take the same 18 px, and a long site name stays on one line", () => {
    for (const p of ["width", "height"]) expect(declared(rules, ".g-favicon", p)).toBe("18px");
    expect(declared(rules, ".g-sitename", "white-space")).toBe("nowrap");
    expect(declared(rules, ".g-sitename", "text-overflow")).toBe("ellipsis");
    expect(declared(rules, ".g-site-text", "min-width")).toBe("0");
  });
});
