// @vitest-environment jsdom
// Step 6 of 1.1.0 (X8) in the real side panel, which audits again whenever its tab moves (ai-verdict review 16):
// the path to test is this page's path and query without tracking parameters, as "This URL for Googlebot" reads
// it; the draft stays while the site (its origin) stays, a page on another site starts from that site's file, and
// coming back to the first site brings its edit back (each site keeps its own draft, in memory only).
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const OTHER = "https://other.example";
const OTHER_ROBOTS = "User-agent: *\nDisallow: /private/\n";
const THIRD = "https://third.example";
const $ = (id) => document.getElementById(id);

const pages = { ...FX.pages, [`${SITE}/brakes/`]: FX.pages[FX.url], [`${OTHER}/`]: FX.pages[FX.url], [`${THIRD}//double/slash`]: FX.pages[FX.url],
  [`${THIRD}/robots.txt`]: { status: 200, headers: { "content-type": "text/plain" }, text: "User-agent: *\nDisallow: //double/\n" },
  [`${OTHER}/robots.txt`]: { status: 200, headers: { "content-type": "text/plain" }, text: OTHER_ROBOTS } };
const inTab = (requests) => requests.map((r) => {
  const p = pages[r.url] || pages[r.url.replace(/\?.*$/, "")];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const type = (field, value) => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); };

let chrome;
let tab;
const analysed = [];
/** Move the side panel's tab to url and wait until its audit has finished. */
async function moveTo(url) {
  const before = analysed.length;
  tab.url = url;
  chrome.tabs.onUpdated._all.forEach((f) => f(tab.id, { url }, { ...tab }));
  await vi.waitFor(() => {
    if (analysed.length <= before) throw new Error("no new audit yet");
    if (!$("robots-try")) throw new Error("Technical tab not drawn");
  }, { timeout: 4000 });
}

afterAll(() => vi.unstubAllGlobals());

it("prefills this page's path without its tracking parameters", async () => {
  ({ chrome, tab } = await loadPopup({
    panel: true,
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  }));
  // The first audit has said its sentence before the watch starts, so each sentence after it is a new audit's.
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  new MutationObserver(() => { if (/^Page analysed/.test($("sr-status").textContent)) analysed.push(1); })
    .observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  await moveTo(`${FX.url}?utm_source=news&id=3&gclid=abc`);
  $("robots-try").click();
  expect($("robots-try-paths").value).toBe("/repairs/?id=3");
  expect($("robots-try-text").value).toBe(FX.pages[`${SITE}/robots.txt`].text);
});

it("keeps the draft, open, when the panel audits another page of the same site", async () => {
  type($("robots-try-text"), "User-agent: *\nDisallow: /\n");
  type($("robots-try-paths"), "/kept/");
  await moveTo(`${SITE}/brakes/`);
  expect($("robots-try-box").hidden).toBe(false);
  expect($("robots-try-text").value).toBe("User-agent: *\nDisallow: /\n");
  expect($("robots-try-paths").value).toBe("/kept/");
});

it("starts again from the other site's own file on a page of another site", async () => {
  await moveTo(`${OTHER}/`);
  expect($("robots-try-box").hidden).toBe(true);
  $("robots-try").click();
  expect($("robots-try-text").value).toBe(OTHER_ROBOTS);
  expect($("robots-try-paths").value).toBe("/");
});

it("brings the first site's edit back, open, when the panel comes back to that site", async () => {
  type($("robots-try-text"), "User-agent: *\nDisallow: /other-edit/\n");
  await moveTo(`${SITE}/brakes/`);
  expect($("robots-try-box").hidden).toBe(false);
  expect($("robots-try").getAttribute("aria-expanded")).toBe("true");
  expect($("robots-try-text").value).toBe("User-agent: *\nDisallow: /\n");
  expect($("robots-try-paths").value).toBe("/kept/");
  // And the other site's edit is still its own.
  await moveTo(`${OTHER}/`);
  expect($("robots-try-text").value).toBe("User-agent: *\nDisallow: /other-edit/\n");
});

it("prefills a path that starts with // as this page's whole address, so it is tested as this site's path", async () => {
  await moveTo(`${THIRD}//double/slash`);
  $("robots-try").click();
  expect($("robots-try-paths").value).toBe(`${THIRD}//double/slash`);
  $("robots-try-run").click();
  await vi.waitFor(() => { if (!$("robots-try-result").querySelector("p .tag") || $("robots-try-result").querySelector(".loading")) throw new Error("not drawn"); }, { timeout: 5000 });
  expect($("robots-try-result").querySelector("p .tag").textContent).toContain("Tested 1 path: no verdict changes");
  expect($("robots-try-result").querySelector(".robots-try-path .mono").textContent).toBe("//double/slash");
  expect($("robots-try-result").textContent).not.toContain("another site");
});
