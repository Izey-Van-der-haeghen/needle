// The privacy policy after the Aikido follow-ups (25 November 2026): what image previews load, what each
// clear button removes (named as the buttons are named), and the addresses the checks don't request.
import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const policy = read("privacy.html").replace(/\s+/g, " ");
const item = (name) => policy.match(new RegExp(`<li><strong>${name}</strong>(.*?)</li>`))?.[1] || "";

it("is dated 15 December 2026", () => {
  expect(policy).toContain("Last updated: 15 December 2026");
});

it("says which images Needle and the report don't load, that redirects and public names that lead to the local network still load, and that cookies may go along", () => {
  const images = policy.match(/<p>To show image previews,(.*?)<\/p>/)?.[1] || "";
  expect(images).toContain("Needle doesn't load an image whose address is on your local network (such as your router), in Needle or in the report, unless the audited page is on your local network too.");
  // isLocalUrl reads the address as written: a public name that leads to the local network still loads.
  expect(images).toContain("An image address that redirects is still followed, also to your local network, and an image at a public web address whose name leads to your local network still loads: Needle can't see where a name leads before it loads the image.");
  expect(images).toContain("Like the page's own images, these requests may carry your cookies for those servers.");
});

it("names the clear buttons as the popup and Settings name them, and what each removes", () => {
  for (const label of ["Clear history and snapshots", "Clear saved results"]) {
    expect(policy).toContain(`"${label}"`);
  }
  expect(read("popup.html")).toContain(">Clear history and snapshots</button>");
  expect(read("options.html")).toContain(">Clear history and snapshots</button>");
  expect(read("options.html")).toContain(">Clear saved results</button>");
  expect(item("Audit results")).toContain('"Clear saved results" in Settings removes them all, and so does each Needle update.');
  expect(item("Audit results")).toContain("An expired result stays on your device until Needle saves its next result.");
  expect(item("History")).toContain(`"Clear history and snapshots", in Needle's History panel or in Settings, removes it any time.`);
  expect(item("Snapshots")).toContain("They are removed with the history.");
  expect(item("Your last inputs and choices")).toContain("Clearing the history also clears the countries and languages picked per website, and a link you right-clicked to compare that Needle has not opened yet.");
});

it("says the checks don't request names that only work on the local network, and what can still lead there", () => {
  const checks = item("Link check, competitor comparison, release check, list of pages, hreflang alternates, http/https and www versions, and image sizes");
  expect(checks).toContain("names that only work on your local network, such as http://intranet/ or nas.local: the link check reports a link to such a name without requesting it.");
  expect(checks).toContain("Only a website that redirects there, or a public web address whose name leads there, can still lead a request to such an address.");
  expect(checks).toContain("For the release check and a list of pages, Needle also requests that website's robots.txt.");
});

// 1.1.0's requests and stored items, as the release round of 12 December 2026 wrote them down.
const reads = policy.match(/<h2>What Needle reads<\/h2>(.*?)<\/section>/)?.[1] || "";
const listItem = (start) => reads.match(new RegExp(`<li>${start}(.*?)</li>`))?.[0] || "";

it("reads 'for that page', not 'from that page only': the files it lists come from the whole website and beyond", () => {
  expect(reads).toContain("Needle then reads, for that page:");
  expect(policy).not.toContain("from that page only");
});

it("names the speed measurements of this visit without clicks or key presses, and says they are neither stored nor sent", () => {
  const speed = listItem("the speed measurements Chrome recorded");
  expect(speed).toContain("when its largest element appeared and which elements moved (Core Web Vitals from this visit)");
  expect(speed).toContain("but Needle doesn't store or send them");
  // No INP: Needle reads no input from the reader.
  expect(speed).not.toMatch(/click|key|tap|press|typ|input|interaction/i);
  // The button it names is the card's.
  expect(read("popup.html")).toContain(">Measure again</button>");
});

it("names the home page, its favicon and the made-up address the on-click checks request, as the buttons name them", async () => {
  const files = listItem("files that search engines read");
  const { MISSING_PAGE_PREFIX } = await import("../lib/missing-page.js");
  expect(files).toContain(`When you click "Check the home page", Needle also requests the website's home page and, when it is on the same website, its favicon file.`);
  expect(files).toContain(`When you click "Check how a missing page answers", it requests one made-up address on the same website, such as /${MISSING_PAGE_PREFIX}`);
  expect(files).toContain("These requests are made without your cookies.");
  expect(files).toContain("Needle doesn't request a sitemap address on your local network unless the audited page is on your local network too.");
  expect(read("lib/site-name.js")).toContain('label: "Check the home page"');
  expect(read("popup.js")).toContain(">Check how a missing page answers</button>");
});

it("names the favicons among the images it loads", () => {
  const images = policy.match(/<p>To show image previews,(.*?)<\/p>/)?.[1] || "";
  expect(images).toContain("Needle loads the page's images, its social preview images (og:image and twitter:image) and its favicon from the servers that host them");
  expect(images).toContain(`When you click "Check the home page", it also loads the home page's favicon`);
});

it("says what is read on other pages, never what is typed in form fields, and that check again reloads the tab", () => {
  expect(reads).toContain("<strong>Other pages:</strong> when you check a list of pages in Compare, Needle loads those pages' HTML and their website's robots.txt, without your cookies.");
  expect(reads).toContain("In the release check, it loads this page's path and robots.txt on the other host you type, also without your cookies.");
  expect(reads).toContain("It checks whether form fields have a label, but never reads what is typed in them, or passwords.");
  expect(reads).toContain(`When you press "I've fixed it, check again", Needle reloads that tab, as the browser's reload button does but without using its cache, and reads it again.`);
  expect(read("lib/views/fix-tracker.js")).toContain(">I've fixed it, check again</button>");
});

it("lists what a snapshot holds for the fix tracker and Title in Google", () => {
  const snapshots = item("Snapshots");
  expect(snapshots).toContain("to show what changed and what was fixed since your last audit, and whether other pages of the same website that you audited in the last 90 days have the same title.");
  expect(snapshots).toContain("which of Needle's findings the page had and how many of each, with the time of the audit, Needle's version, which checks ran and a short code for your image settings.");
  expect(item("Your last inputs and choices")).toContain("what you typed in Compare (also a pasted list of pages and the host of a release check)");
});

it("names every use of access to websites, and the links that carry no page address", () => {
  const access = item("Access to websites");
  for (const use of ["load the same page on another host (release check)", "a list of pages of one website", "read sitemaps on another website", "read where a missing page's redirect to another website leads"]) {
    expect(access).toContain(use);
  }
  expect(policy).toContain(`its rule pages ("Learn more") and its source code on GitHub, also open only when you click them, and carry no page address.`);
});

// Final check of 15 December 2026 (R2M-3): API keys leave the device with every check that uses them (PageSpeed and
// the Chrome UX Report get the Google key in the address, Bing its key, DataForSEO the login in a header), and Chrome
// may sync the preferences. The policy said the keys leave the device only in a settings file, and that everything
// it stores "stays" on the device; Settings and the README said the keys "stay" there.
it("says where API keys go and that preferences may sync, in the policy, Settings and the README", () => {
  const stores = policy.match(/<h2>What Needle stores, and where<\/h2>(.*?)<\/section>/)?.[1] || "";
  expect(stores).toContain("<p>Everything below is stored in Chrome on your device:</p>");
  expect(stores).not.toContain("Everything below stays");
  const keys = item("Your API credentials");
  expect(keys).toContain("They are stored on this device only and are not synced to your Google account.");
  expect(keys).toContain("They leave it only to go to the service they belong to, when you start a check that uses them or test them in Settings, or in a settings file you download yourself.");
  expect(item("Preferences")).toContain("Chrome may sync these with your Google account if you use Chrome sync.");
  const settings = read("options.html").replace(/\s+/g, " ");
  expect(settings).toContain("<li>Results, history and your API keys are stored in this browser, on this device. Your keys are never synced. They leave this device only to go to the service they belong to, when you use it, or in a settings file you download yourself.</li>");
  const readme = read("README.md");
  expect(readme).toContain("- Results, history and your API keys are stored in Chrome on your device. Keys are never synced. They leave your device only to go to the service they belong to, when you use it, or in a settings file you download yourself.");
  for (const text of [settings, readme]) expect(text).not.toMatch(/API keys stay in/);
  // Fix-up round 1: the same two ways out in all three texts. Settings offers the keys in its settings file
  // ("Include API login, password and key"), and Settings and the README left that out.
  for (const text of [keys, settings, readme]) {
    expect(text).toContain("only to go to the service they belong to, when ");
    expect(text).toContain(", or in a settings file you download yourself.");
  }
  expect(settings).toContain('<input type="checkbox" id="export-secrets"> Include API login, password and key');
});
