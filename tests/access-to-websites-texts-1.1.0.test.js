// @vitest-environment jsdom
// Final check of 15 December 2026 (R1WS-1, R1-2, COPY-1, R1-1, GAP-1): every text that says what the optional
// access to websites is for names every feature that asks for it, as the code asks. Settings said "Needed only to"
// with 1.0.3's uses, and the host-permission justification said the missing-page check "never asks for the access
// itself" while it shows "Allow access to websites". The features are read from the code (each "Allow access to
// websites" button names the feature it retries), so a new feature that asks fails here until every text names it.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const flat = (s) => s.replace(/\s+/g, " ").trim();
const doc = (f) => new DOMParser().parseFromString(read(f), "text/html");

/** The retry id of every "Allow access to websites" button in the popup and its views. */
function grantIds() {
  const sources = ["popup.js", ...readdirSync(path.join(ROOT, "lib/views")).filter((f) => f.endsWith(".js")).map((f) => `lib/views/${f}`)];
  const ids = new Set();
  for (const f of sources) {
    const src = read(f);
    for (const m of src.matchAll(/data-grant="all-sites" data-retry="([\w-]+)"/g)) ids.add(m[1]);
    for (const m of src.matchAll(/allowSitesButton\('([\w-]+)'/g)) ids.add(m[1]);
  }
  return [...ids].sort();
}

/** What each feature is called in the texts for users (Settings, privacy policy, README, host justification). */
const USES = {
  "check-broken": /\blinks?\b/,
  "run-compare": /competitor pages/,
  "run-release": /release check/,
  "run-list": /list of (up to \d+ )?pages/,
  "hreflang-check": /hreflang alternates/,
  "variants-check": /http\/https/,
  "measure-images": /\bimage/,
  "sitemap-read": /sitemaps? on another website/,
  "sitemap-check": /sitemaps? on another website/,
  "missing-page-check": /missing page's redirect to another website/,
  // The panel asks on a tab you switch to and on a page of another website in the tab you clicked: both are covered.
  "panel-retry": /side panel\b[^.]*\beach tab (you switch|the user switches) to and each page (you open|the user opens) in it\b/
};
/** The shorter names of the reviewer notes: the release check and the list of pages are in Compare. */
const REVIEWER = {
  "check-broken": /link checks/,
  "run-compare": /\bCompare\b/,
  "run-release": /\bCompare\b/,
  "run-list": /\bCompare\b/,
  "hreflang-check": /\bhreflang\b/,
  "variants-check": /\bwww\b/,
  "measure-images": /image sizes/,
  "sitemap-read": /sitemaps on other sites/,
  "sitemap-check": /sitemaps on other sites/,
  "missing-page-check": /missing-page checks?/,
  "panel-retry": /side panel following tabs/
};

const ids = grantIds();
const missing = (text, names, skip = []) => ids.filter((id) => !skip.includes(id) && !names[id].test(text));

it("knows every feature that asks for access to websites", () => {
  // A new id needs its name here, and then in every text below.
  expect(ids.filter((id) => !(id in USES))).toEqual([]);
  expect(ids).toEqual(Object.keys(USES).sort());
});

describe("Settings", () => {
  const settings = doc("options.html");
  it("names every use where it says what access to websites is needed for", () => {
    const why = flat(settings.querySelector('section[aria-labelledby="h-access"] p').textContent);
    // One sentence says what it is needed for, and the ones after it name each use.
    expect(why).toMatch(/^Off by default\. Needle needs it only to request pages and files from websites, and for the side panel to follow your tabs\. /);
    expect(missing(why, USES)).toEqual([]);
  });
  it("names every request it makes straight to other websites under What Needle reads and sends", () => {
    const sends = flat([...settings.querySelectorAll('section[aria-labelledby="h-privacy"] li')].at(-1).textContent);
    expect(sends).toMatch(/^With access to websites on, /);
    // The side panel requests nothing from other websites: it reads the tab.
    expect(missing(sends, USES, ["panel-retry"])).toEqual([]);
    // A sitemap on another website is read with every audit once access is on, without a click.
    expect(sends).toContain("Each audit also reads sitemaps on another website that robots.txt names.");
  });
});

describe("the privacy policy, the README and the store listing", () => {
  it("the policy's Permissions list names every use, and the APIs' own narrower access", () => {
    const policy = flat(read("privacy.html"));
    const access = policy.match(/<li><strong>Access to websites<\/strong>(.*?)<\/li>/)?.[1] || "";
    expect(missing(access, USES)).toEqual([]);
    expect(access).toContain("The DataForSEO and Bing checks ask only for their own API address.");
  });
  it("the README's permission table names every use", () => {
    const row = read("README.md").split("\n").find((l) => l.startsWith("| Access to websites (optional) |")) || "";
    expect(missing(row, USES)).toEqual([]);
    expect(row).toContain("The DataForSEO and Bing checks ask only for their own API address.");
  });
  it("the host-permission justification names every use and never says a feature doesn't ask", () => {
    const hosts = read("store/LISTING.md").split("\n").find((l) => l.startsWith("- Host permissions")) || "";
    expect(missing(hosts, USES)).toEqual([]);
    expect(hosts).not.toContain("never asks");
    expect(hosts).toContain("reading where a missing page's redirect to another website leads");
  });
  it("the reviewer notes name every use, by the names the reviewer sees", () => {
    const lines = read("store/LISTING.md").split("\n");
    const notes = lines.slice(lines.findIndex((l) => l.startsWith("## Notes for the reviewer")) + 1).filter((l) => l.trim() && !l.startsWith("Username and password"));
    expect(notes).toHaveLength(1);
    expect(missing(notes[0], REVIEWER)).toEqual([]);
  });
});
