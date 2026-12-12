// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-1): "I've fixed it, check again" whose reload ends on another address.
// samePage tells whether an address is of the page an audit is for (one snapshot key, as History keys a page:
// no #fragment, no tracking parameters), so the popup audits a moved-to page as a new one and never records a
// page read under another page's address. The note under the button says where the page moved: the address is
// the site's, so it is cut, escaped and isolated from the sentence around it.
import { describe, it, expect } from "vitest";
import { samePage } from "../lib/changes.js";
import { fixCheckHtml, movedSentence } from "../lib/views/fix-tracker.js";
import { findingsCardHtml } from "../lib/views/findings.js";

const PAGE = "https://www.riverside-bikes.example/repairs/";

describe("samePage: whether an address is of the page an audit is for", () => {
  it("one page: the same address, also with a #fragment or tracking parameters", () => {
    expect(samePage(PAGE, PAGE)).toBe(true);
    expect(samePage(`${PAGE}#prices`, PAGE)).toBe(true);
    expect(samePage(`${PAGE}?utm_source=news&gclid=abc`, PAGE)).toBe(true);
    expect(samePage(PAGE, `${PAGE}?srsltid=x1`)).toBe(true);
  });

  it("another page: another path, another site, or a parameter that makes a page of its own", () => {
    expect(samePage("https://www.riverside-bikes.example/repairs/brakes/", PAGE)).toBe(false);
    expect(samePage("https://riverside-bikes.example/repairs/", PAGE)).toBe(false);
    expect(samePage(`${PAGE}?lang=fr`, PAGE)).toBe(false);
  });

  it("an address that isn't known (Chrome gives none once the tab is on a site Needle may not read) counts as the same", () => {
    expect(samePage(undefined, PAGE)).toBe(true);
    expect(samePage("", PAGE)).toBe(true);
    expect(samePage(null, PAGE)).toBe(true);
  });
});

describe("the note when a check-again's reload ended on another address", () => {
  const doc = (html) => { const d = document.implementation.createHTMLDocument(""); d.body.innerHTML = html; return d; };

  it("says where the page moved in one sentence, under the button, with the address isolated", () => {
    const url = "https://www.riverside-bikes.example/repairs/brakes/";
    expect(movedSentence(url)).toBe(`The page moved to ${url} when it reloaded.`);
    const d = doc(fixCheckHtml({ note: { movedTo: url } }));
    const note = d.getElementById("fix-check-note");
    expect(note.textContent).toBe(movedSentence(url));
    expect(note.querySelector("bdi").textContent).toBe(url);
    // The button itself is as always: not busy.
    expect(d.getElementById("fix-check-again").hasAttribute("aria-disabled")).toBe(false);
  });

  it("a hostile address stays text: escaped, its hidden characters shown escaped, and cut", () => {
    const url = `https://evil.example/%E2%80%AEgnp.exe/<img src=x onerror=alert(1)>/${"a".repeat(5000)}`;
    const sentence = movedSentence(url);
    expect(sentence).not.toContain("‮");
    expect(sentence).toContain("%E2%80%AE");
    // At most 200 characters of the address, with "…" where it was cut.
    const address = sentence.replace(/^The page moved to /, "").replace(/ when it reloaded\.$/, "");
    expect([...address]).toHaveLength(200);
    expect(address.endsWith("…")).toBe(true);
    const d = doc(fixCheckHtml({ note: { movedTo: url } }));
    expect(d.querySelector("img")).toBeNull();
    expect(d.getElementById("fix-check-note").textContent).toBe(sentence);
  });

  it("a note of the wrong kind shows nothing; a plain note is as before", () => {
    expect(doc(fixCheckHtml({ note: { movedTo: 42 } })).getElementById("fix-check-note")).toBeNull();
    const plain = doc(fixCheckHtml({ note: "Needle couldn't reload the tab." })).getElementById("fix-check-note");
    expect(plain.textContent).toBe("Needle couldn't reload the tab.");
  });

  it("shows the address as people read it: an encoded letter as the letter, a hidden character still escaped", () => {
    const url = "https://www.riverside-bikes.example/caf%C3%A9/";
    expect(movedSentence(url)).toBe("The page moved to https://www.riverside-bikes.example/café/ when it reloaded.");
    expect(doc(fixCheckHtml({ note: { movedTo: url } })).querySelector("#fix-check-note bdi").textContent).toBe("https://www.riverside-bikes.example/café/");
    expect(movedSentence("https://evil.example/%E2%80%AEgnp.exe")).toContain("%E2%80%AE");
  });

  it("a long address may break anywhere, so a narrow side panel never scrolls sideways", () => {
    const d = doc(fixCheckHtml({ note: { movedTo: `https://example.com/?continue=${"%2F".repeat(60)}` } }));
    expect(d.querySelector("#fix-check-note bdi").classList.contains("wrap-anywhere")).toBe(true);
  });

  it("the page the reload ended on can have nothing to fix: the note is there without the button", () => {
    const card = (note) => doc(findingsCardHtml({ findings: [], open: true, showAll: false, openWhy: new Set(), issuesShown: false, tracker: { state: "none", note } }));
    const url = "https://www.riverside-bikes.example/repairs/brakes/";
    const d = card({ movedTo: url });
    expect(d.getElementById("fix-check-note").textContent).toBe(movedSentence(url));
    expect(d.getElementById("fix-check-again")).toBeNull();
    expect(d.querySelector("#findings-card .card-body").textContent).toMatch(/found nothing to fix/);
    expect(card("").getElementById("fix-check-note")).toBeNull();
  });
});
