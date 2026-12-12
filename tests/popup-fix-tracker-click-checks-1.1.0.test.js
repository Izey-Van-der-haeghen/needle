// @vitest-environment jsdom
// Step 27a of 1.1.0, in the real popup: the fix tracker's record is made without the checks that run on a click
// (popup.js findingsRun, lib/changes.js withoutClickChecks). One can fold a finding that is compared: the release
// check's "The live page points at staging" takes the place of "The canonical points to another URL" when it names
// this page's canonical. Pressed while the record waits for the page after JavaScript, it must not drop the canonical
// finding from the record: the next audit, without that click, would show it as new.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, $ } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";

const STAGING = "https://staging.riverside-bikes.example";
const PATH = new URL(FX.url).pathname;
const CANONICAL = `${STAGING}${PATH}`;
// Live's page names staging in its canonical, in the HTML the server sends and in the page in the tab.
const LIVE_PAGE = FX.pages[FX.url].text.replace(`<link rel="canonical" href="${FX.url}">`, `<link rel="canonical" href="${CANONICAL}">`);
const served = { ...FX.pages, [FX.url]: { ...FX.pages[FX.url], text: LIVE_PAGE } };
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const answer = (url, status, text, type = "text/html; charset=utf-8") => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
const extensionFetch = vi.fn(async (url) => {
  if (url === CANONICAL) return answer(url, 200, LIVE_PAGE.replaceAll("https://www.riverside-bikes.example", STAGING));
  if (url === `${STAGING}/robots.txt`) return answer(url, 200, "User-agent: *\nDisallow: /\n", "text/plain");
  return answer(url, 404, "");
});

// The page after JavaScript is held until the release check has run, so the record waits for it.
let releaseRendered;
const rendered = new Promise((r) => { releaseRendered = r; });
let popup;
beforeAll(async () => {
  vi.stubGlobal("fetch", extensionFetch);
  popup = await loadPopup({
    allSites: true,
    onpage: { canonical: CANONICAL },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }],
    tabHandlers: { GET_RENDERED: () => rendered.then(() => FX.rendered) }
  });
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
});
afterAll(() => vi.unstubAllGlobals());

const findingIds = () => [...document.querySelectorAll("#findings-slot .finding-title")].map((t) => t.id.replace(/^ft-/, ""));
const record = async () => (await popup.storage.local.get("snapshots")).snapshots?.[snapText(FX.url)]?.fx?.cur;

describe("the release check, pressed before the record is made", () => {
  it("folds the canonical finding in Fix this first, but the record keeps it, and keeps no release finding", async () => {
    expect(findingIds()).toContain("canonical-elsewhere");
    $("tab-compare").click();
    $("compare-mode-release").click();
    $("release-host").value = "staging.riverside-bikes.example";
    $("release-host").dispatchEvent(new Event("input", { bubbles: true }));
    $("run-release").click();
    await vi.waitFor(() => expect(findingIds()).toContain("staging-refs"), { timeout: 3000 });
    // One cause, one finding on screen: staging-refs names the canonical.
    expect(findingIds()).not.toContain("canonical-elsewhere");
    expect(await record()).toBeUndefined();
    releaseRendered();
    await vi.waitFor(async () => expect(await record()).toBeTruthy(), { timeout: 3000 });
    const { ids } = await record();
    expect(ids).toHaveProperty("canonical-elsewhere", 1);
    expect(ids).not.toHaveProperty("staging-refs");
  });
});
