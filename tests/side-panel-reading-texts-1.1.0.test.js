// @vitest-environment jsdom
// Final check of 15 December 2026 (R1-2, R2M-1, R2M-2): what the side panel reads, said the same way everywhere.
// Chrome keeps activeTab while the user stays on the same origin in the tab they clicked Needle on
// (developer.chrome.com/docs/extensions/develop/concepts/activeTab: "navigates to https://example.com/foo, the
// extension will continue to have access to the page"), so the side panel audits the next pages of that website in
// that tab without access to websites; with access, it follows every tab. Settings, the welcome note, the privacy
// policy, the README and the store listing said the panel follows pages only with access to websites, or that Needle
// reads the tab "at that moment". tests/side-panel-follows-same-site-1.1.0.test.js shows the behaviour these texts
// describe.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const flat = (s) => s.replace(/\s+/g, " ").trim();
const doc = (f) => new DOMParser().parseFromString(read(f), "text/html");

/** Without access to websites: the clicked tab, while the user stays on its website. */
const SAME_SITE = /the next pages you open on the same website in (that tab|the tab you opened (it|Needle) on)/;
/** With access to websites: every tab. */
const ALL_TABS = "each tab you switch to and each page you open in it";

describe("Settings", () => {
  const settings = doc("options.html");
  it("says what Needle reads under What Needle reads and sends, without and with access to websites", () => {
    const reads = flat(settings.querySelector('section[aria-labelledby="h-privacy"] li').textContent);
    expect(reads).toMatch(SAME_SITE);
    // The welcome note's words.
    expect(reads).toContain(`With access to websites on, the side panel also reads ${ALL_TABS}.`);
    expect(reads).not.toContain("while it is open in the side panel with access to websites on");
  });
  it("says what the side panel follows next to its switch", () => {
    const label = flat(settings.getElementById("openInSidePanel").closest("label").textContent);
    expect(label).toMatch(SAME_SITE);
    // With access, the panel also follows a page of another website in the tab you clicked, not only other tabs.
    expect(label).toContain(`ith access to websites on, it follows ${ALL_TABS}`);
    expect(label).not.toContain("otherwise click the Needle button on each tab");
  });
});

describe("the welcome note", () => {
  const note = flat(read("popup.js").match(/<summary>What Needle reads, and when<\/summary><div>(.*?)<\/div>/)?.[1] || "");
  it("says the panel reads the next pages of the same website in that tab, and every tab with access", () => {
    expect(note).toMatch(SAME_SITE);
    expect(note).toContain(`With access to websites on, the side panel also reads ${ALL_TABS}`);
  });
});

describe("the privacy policy", () => {
  const policy = flat(read("privacy.html"));
  it("says so in short, where Chrome's access comes from, in the Side panel paragraph and for activeTab", () => {
    const short = policy.match(/<h2>In short<\/h2>(.*?)<\/section>/)?.[1] || "";
    expect(short).toMatch(SAME_SITE);
    expect(short).toContain(`If you allow access to websites, the side panel also reads ${ALL_TABS}.`);
    expect(short).not.toContain("if you keep Needle open in the side panel and allow access to websites");
    expect(policy).toContain("Chrome lets Needle read that tab, and keeps letting it while you stay on the same website in that tab.");
    const panel = policy.match(/<p><strong>Side panel:<\/strong>(.*?)<\/p>/)?.[1] || "";
    expect(panel).toMatch(SAME_SITE);
    expect(panel).toContain(`If you have allowed access to websites, it does the same for ${ALL_TABS}.`);
    expect(panel).not.toContain("if you keep Needle open in the side panel and have allowed access to websites");
    const activeTab = policy.match(/<li><strong>activeTab<\/strong>(.*?)<\/li>/)?.[1] || "";
    expect(activeTab).toMatch(SAME_SITE);
    const sidePanel = policy.match(/<li><strong>sidePanel<\/strong>(.*?)<\/li>/)?.[1] || "";
    expect(sidePanel).not.toContain("where it follows the tab you switch to");
  });
});

describe("the README and the store listing", () => {
  const readme = read("README.md").split("\n");
  const listing = read("store/LISTING.md").split("\n");
  const line = (lines, start) => lines.find((l) => l.startsWith(start)) || "";
  it("the README's Private by default, Privacy and Permissions say the same", () => {
    for (const l of [line(readme, "- **Private by default.**"), line(readme, "- Needle reads the page in the tab you open it on"), line(readme, "| `activeTab`, `scripting` |")]) {
      expect(l).toMatch(SAME_SITE);
    }
    expect(line(readme, "- **Private by default.**")).toContain(`With access to websites, the side panel also reads ${ALL_TABS}.`);
    expect(line(readme, "- Needle reads the page in the tab you open it on")).toContain(`With access to websites allowed, the side panel also audits ${ALL_TABS}.`);
  });
  it("the store description says the same", () => {
    const description = listing[listing.findIndex((l) => l === "PRIVATE BY DEFAULT") + 1];
    expect(description).toMatch(SAME_SITE);
    expect(description).toContain(`With access to websites, the side panel also reads ${ALL_TABS}.`);
  });
  it("the activeTab, scripting and sidePanel justifications say the panel audits the next same-origin pages in that tab", () => {
    const activeTab = line(listing, "- `activeTab`");
    expect(activeTab).not.toContain("at that moment");
    expect(activeTab).toContain("In the side panel, Chrome keeps this access while the user stays on the same origin in that tab, so Needle also audits the next pages the user opens there");
    const scripting = line(listing, "- `scripting`");
    expect(scripting).not.toContain("on demand");
    expect(scripting).toContain("in the side panel, also into the next same-origin pages the user opens in that tab");
    const sidePanel = line(listing, "- `sidePanel`");
    expect(sidePanel).toContain("audit the next same-origin pages the user opens in that tab or, with the optional access to websites, each tab the user switches to and each page the user opens in it");
  });
});
