// no-https says what Google's current page says (final check of 1.1.0, DOCNZ-1). Understanding page experience in
// Google Search results (last updated 22 September 2026) asks "Are your pages served in a secure fashion?" and says
// "Beyond Core Web Vitals, other page experience aspects don't directly help your website rank higher in search
// results." Google's 2014 post called HTTPS "a very lightweight signal"; the docs page dates that remark. So the
// finding no longer says, as a present fact, that HTTPS is a ranking signal, in Needle or on its Learn more page.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { collectFindings } from "../lib/findings.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const WHY = "Browsers mark it as not secure, and Google's page experience guidance asks whether pages are served securely.";

describe("no-https: the reason quotes no ranking claim Google's current page doesn't make", () => {
  it("Fix this first gives the browser warning and Google's page experience question", () => {
    const f = collectFindings(TRIGGERS["no-https"][0].input).find((x) => x.id === "no-https");
    expect(f.why).toBe(WHY);
    expect(f.why).not.toMatch(/rank/i);
  });

  it("the Learn more page shows the same words, and its generated part has no ranking claim", () => {
    const page = readFileSync(new URL("../docs/findings/no-https.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const generated = page.split("<!-- /generated -->")[0];
    expect(generated).toContain(WHY);
    expect(generated).not.toMatch(/ranking signal/i);
    expect(page).toContain("“Are your pages served in a secure fashion?”");
  });
});
