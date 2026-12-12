// @vitest-environment jsdom
// Step 23 of 1.1.0 (C2, reduced) in the real popup: Compare's "What to compare" switch and the release check.
// The tab's page is read in the tab (chrome.scripting), the other host through the extension page, both
// without cookies (credentials "omit"), and only after the user presses the button. Nothing else is asked
// of either host. Compare's Clear and the release check's Clear each clear only their own mode
// (PLAN 2.5, review M8). Real-browser check: by the coordinator, later.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { holdNext, startNewAudit, settle } from "./helpers/stale.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const PATH = new URL(FX.url).pathname;
const STAGING = "https://staging.riverside-bikes.example";
const OTHER_LIVE = "https://live.riverside-bikes.example";
const STAGING_LINK = `${STAGING}/contact/`;
// Live's page still links to staging once (the planted leak).
const LIVE_PAGE = FX.pages[FX.url].text.replace("</main>", `<p><a href="${STAGING_LINK}">Contact us</a></p></main>`);
const served = { ...FX.pages, [FX.url]: { ...FX.pages[FX.url], text: LIVE_PAGE } };
// Staging: its own addresses, noindex and Disallow: / (expected there), and a new H1 (a real difference).
const STAGING_PAGE = FX.pages[FX.url].text.replaceAll(SITE, STAGING).replace("<head>", '<head>\n  <meta name="robots" content="noindex">')
  .replace("<h1>Bike repairs and servicing in Riverside</h1>", "<h1>Bike repairs in Riverside</h1>");

const tabAsked = [];
const inTab = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  tabAsked.push(url);
  const p = served[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

let stagingStatus = 200;
// A promise the staging page waits for, to hold a check while the test presses something.
let holdStaging = null;
const extensionAsked = [];
const answer = (url, status, text, type = "text/html; charset=utf-8") => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
const extensionFetch = vi.fn(async (url, init) => {
  extensionAsked.push({ url, credentials: init?.credentials });
  if (url === `${STAGING}${PATH}` && holdStaging) await holdStaging;
  if (url === `${STAGING}${PATH}`) return answer(url, stagingStatus, stagingStatus === 200 ? STAGING_PAGE : "<h1>Log in</h1>");
  if (url === `${STAGING}/robots.txt`) return answer(url, 200, "User-agent: *\nDisallow: /\n", "text/plain");
  // Another live host for the case where the tab shows staging: it links to the tab's host.
  if (url === `${OTHER_LIVE}${PATH}`) return answer(url, 200, FX.pages[FX.url].text.replaceAll(SITE, OTHER_LIVE).replace("</main>", `<a href="${SITE}/x/">x</a></main>`));
  if (url === `${OTHER_LIVE}/robots.txt`) return answer(url, 200, "User-agent: *\nDisallow:\n", "text/plain");
  return answer(url, 404, "");
});

let opened;
const copied = [];
beforeAll(async () => {
  vi.stubGlobal("fetch", extensionFetch);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  opened = await loadPopup({
    allSites: true,
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  await vi.waitFor(() => expect(document.getElementById("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  document.getElementById("tab-compare").click();
});
afterAll(() => vi.unstubAllGlobals());

const $ = (id) => document.getElementById(id);
const visible = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return false; return true; };
const type = (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event("input", { bubbles: true })); };
const choose = (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event("change", { bubbles: true })); };
const savedState = async () => (await opened.storage.local.get("popupState")).popupState;
const result = () => $("release-result");
const card = () => $("release-card");
const findingIds = () => [...document.querySelectorAll("#findings-slot .finding-title")].map((t) => t.id.replace(/^ft-/, ""));
const asked = (origin) => extensionAsked.filter((a) => a.url.startsWith(origin));
/** Press the button and wait for a new result (not the last one, not the loading line). */
async function run() {
  result().firstElementChild?.setAttribute("data-old", "");
  $("run-release").click();
  await vi.waitFor(() => {
    const first = result().firstElementChild;
    if (!first || first.hasAttribute("data-old") || first.classList.contains("loading")) throw new Error("release result not drawn");
  }, { timeout: 3000 });
}

describe("the Compare tab's 'What to compare' switch", () => {
  it("is one native fieldset with three radios; the competitor form shows first", () => {
    const set = $("compare-mode");
    expect(set.tagName).toBe("FIELDSET");
    expect(set.querySelector("legend").textContent.trim()).toBe("What to compare");
    const radios = [...set.querySelectorAll('input[type="radio"][name="compare-mode"]')];
    expect(radios.map((r) => [r.value, r.checked, r.closest("label").textContent.trim()])).toEqual([
      ["competitors", true, "Competitor pages"],
      ["release", false, "This page on another host"],
      // Step 25 (N5) adds the third mode.
      ["list", false, "Many pages of one site"]
    ]);
    expect(visible($("run-compare"))).toBe(true);
    expect(visible($("run-release"))).toBe(false);
    expect(visible(result())).toBe(false);
  });

  it("switches forms and result boxes, and keeps the choice under its own key", async () => {
    $("compare-mode-release").click();
    expect(visible($("run-release"))).toBe(true);
    expect(visible($("release-host"))).toBe(true);
    expect(visible($("run-compare"))).toBe(false);
    expect(visible($("compare-result"))).toBe(false);
    expect(visible(result())).toBe(true);
    await vi.waitFor(async () => expect((await savedState()).compareMode).toBe("release"));
    $("compare-mode-competitors").click();
    expect(visible($("run-compare"))).toBe(true);
    expect(visible($("run-release"))).toBe(false);
    await vi.waitFor(async () => expect((await savedState()).compareMode).toBe("competitors"));
    $("compare-mode-release").click();
  });

  it("the host field's label follows 'This tab shows', and the path line names this tab's path", async () => {
    expect($("release-role").value).toBe("live");
    expect($("release-host-label").textContent).toBe("Staging host");
    expect($("release-host").closest("label").textContent).toContain("Staging host");
    expect($("release-path").textContent).toBe(`Same path: ${PATH} (from this tab)`);
    choose("release-role", "staging");
    expect($("release-host-label").textContent).toBe("Live host");
    await vi.waitFor(async () => expect((await savedState()).release).toMatchObject({ role: "staging" }));
    choose("release-role", "live");
    expect($("release-host-label").textContent).toBe("Staging host");
    type("release-host", "staging.example.com/some/path");
    expect($("release-path").textContent).toBe(`Same path: ${PATH} (from this tab). Needle uses only the host; the path comes from this tab.`);
    type("release-host", "");
  });

  it("the '/' shortcut goes to the host field in this mode, as Settings says", () => {
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    expect(document.activeElement?.id).toBe("release-host");
    const settings = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../options.html"), "utf8");
    expect(settings).toContain("/ jumps to the keyword, host or addresses field in Compare and SERP");
  });
});

describe("before the button is pressed, nothing is requested", () => {
  it("typing a host asks neither host for anything", async () => {
    type("release-host", "staging.riverside-bikes.example");
    await new Promise((r) => setTimeout(r, 50));
    expect(asked(STAGING)).toEqual([]);
    expect(tabAsked.filter((u) => u.includes("staging"))).toEqual([]);
    await vi.waitFor(async () => expect((await savedState()).release).toEqual({ role: "live", host: "staging.riverside-bikes.example" }));
  });
});

describe("input errors", () => {
  it.each([
    ["", "Type the other host", "For example staging.example.com."],
    ["www.riverside-bikes.example", "That's this tab's host", "Type the other site, for example staging.example.com."],
    ["me:secret@staging.riverside-bikes.example", "Leave out the user name and password", "Needle never sends them. If staging asks for a login, see below after a run."],
    ["ftp://staging.riverside-bikes.example", "Only http and https sites can be compared", "ftp://staging.riverside-bikes.example"],
    ["localhost:3000", "Needle can't check a local host yet", null]
  ])("%j: %s", async (input, title, detail) => {
    type("release-host", input);
    $("run-release").click();
    await vi.waitFor(() => expect(result().querySelector(".notice-bad strong")?.textContent).toBe(title));
    if (detail) expect(result().querySelector(".notice-bad div").textContent).toBe(detail);
    expect(asked(STAGING)).toEqual([]);
    expect(extensionAsked.filter((a) => /localhost|ftp:/.test(a.url))).toEqual([]);
  });
});

describe("without access to websites", () => {
  it("shows the permission notice with a retry for the release check, and requests nothing", async () => {
    type("release-host", "staging.riverside-bikes.example");
    opened.chrome.permissions.contains = async () => false;
    opened.chrome.permissions.request = async () => false;
    $("run-release").click();
    await vi.waitFor(() => expect(result().querySelector('[data-grant="all-sites"]')).not.toBeNull());
    expect(result().querySelector('[data-grant="all-sites"]').dataset.retry).toBe("run-release");
    expect(result().textContent).toContain("To load this page from staging.riverside-bikes.example, Needle has to request it from that site.");
    expect(asked(STAGING)).toEqual([]);
  });

  it("after the grant, the check runs", async () => {
    opened.chrome.permissions.contains = async () => true;
    opened.chrome.permissions.request = async () => true;
    result().querySelector('[data-grant="all-sites"]').click();
    await vi.waitFor(() => expect(card()).not.toBeNull(), { timeout: 3000 });
  });
});

describe("the check against a staging host, with the tab on live", () => {
  beforeAll(async () => {
    extensionAsked.length = 0;
    tabAsked.length = 0;
    await run();
  });

  it("requests exactly this page and robots.txt on each host, without cookies, as the form says", () => {
    expect(document.querySelector('[data-compare-mode="release"] > p.muted').textContent).toContain("Needle loads this page's path and robots.txt on both hosts, without cookies,");
    expect(asked(STAGING)).toEqual([
      { url: `${STAGING}${PATH}`, credentials: "omit" },
      { url: `${STAGING}/robots.txt`, credentials: "omit" }
    ]);
    expect(tabAsked).toEqual([FX.url, `${SITE}/robots.txt`]);
    expect(extensionAsked.filter((a) => !a.url.startsWith(STAGING))).toEqual([]);
  });

  it("verdict first, then the problems on live, then only what differs", () => {
    const c = card();
    expect(c.querySelector("h2").textContent).toBe("Release check");
    expect(c.querySelector(".verdict-counts").textContent.trim()).toBe("✗1 problem on live");
    expect(c.textContent).toContain("Some differences are expected on staging; they're marked.");
    expect(c.textContent).toContain("Live: www.riverside-bikes.example · Staging: staging.riverside-bikes.example · Path: /repairs/ · the HTML each server sends, before JavaScript");
    const problems = [...c.querySelectorAll(".finding-list > li")];
    expect(problems.map((li) => li.querySelector(".finding-title").textContent)).toEqual(["Links on live point at staging"]);
    expect(problems[0].textContent).toContain(STAGING_LINK);
    expect(problems[0].textContent).toContain("Link to live addresses.");
    const rows = [...c.querySelectorAll(".meta-field")].map((f) => [f.querySelector(".meta-label").firstChild.textContent.trim(), f.querySelector(".tag").textContent]);
    expect(rows).toEqual([
      ["Robots meta", "expected on staging"],
      ["robots.txt: this page (Googlebot)", "expected on staging"],
      ["robots.txt: home page (Googlebot)", "expected on staging"],
      ["H1", "!differs"]
    ]);
    expect(c.textContent).toContain("The same on both: HTTP status, Ends on, X-Robots-Tag, Canonical, Title, Meta description");
    expect(c.querySelector('[data-copy-fn="releaseMarkdown"]')?.textContent).toBe("Copy Markdown");
    // Live has no robots meta: "not set", not "none" (which means noindex, nofollow).
    const robots = [...c.querySelectorAll(".meta-field")].find((f) => f.querySelector(".meta-label").firstChild.textContent.trim() === "Robots meta");
    expect([...robots.querySelectorAll(".row")].map((r) => r.textContent)).toEqual(["Livenot set", "Stagingnoindex"]);
  });

  it("Copy Markdown copies the result through the popup's one copy listener, with its toast", async () => {
    copied.length = 0;
    $("copy-toast")?.remove();
    card().querySelector('[data-copy-fn="releaseMarkdown"]').click();
    await vi.waitFor(() => expect(copied.length).toBe(1));
    await vi.waitFor(() => expect($("copy-toast")?.textContent).toBe("Copied"));
    const lines = copied[0].split("\n");
    expect(lines[0]).toBe(`# Release check: ${PATH}`);
    expect(lines).toContain("## Problems on live");
    // The address as Markdown text (mdText): a backslash after "https", so it isn't a link.
    expect(lines).toContain(`1. Links on live point at staging: ${STAGING_LINK.replace("https://", "https\\://")}. Fix: Link to live addresses.`);
    expect(lines).toContain("| Robots meta | not set | noindex | expected on staging |");
  });

  it("Fix this first names staging for this live tab", async () => {
    await vi.waitFor(() => expect(findingIds()).toContain("staging-refs"));
    expect($("ft-staging-refs").textContent).toBe("The live page points at staging (staging.riverside-bikes.example)");
  });

  it("three quick presses run one check", async () => {
    extensionAsked.length = 0;
    $("run-release").click();
    $("run-release").click();
    $("run-release").click();
    await vi.waitFor(() => {
      expect(asked(`${STAGING}${PATH}`).length).toBeGreaterThan(0);
      expect($("run-release").getAttribute("aria-disabled")).toBe("false");
    }, { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 100));
    expect(asked(`${STAGING}${PATH}`).length).toBe(1);
  });
});

describe("a staging host behind a login", () => {
  it("says so, and that Needle sends no passwords or cookies; live's own problems still show", async () => {
    stagingStatus = 401;
    await run();
    await vi.waitFor(() => expect(card().querySelector(".notice strong")?.textContent).toBe("Staging asked for a login (HTTP 401)"));
    expect(card().querySelector(".notice").textContent).toContain("Needle sends no passwords or cookies in this check.");
    expect(card().querySelector(".verdict-counts").textContent.trim()).toBe("✗1 problem on live");
    expect(card().querySelector(".meta-field")).toBeNull();
    stagingStatus = 200;
  });
});

describe("Clear, by mode", () => {
  it("the release check's Clear empties its host and result and drops staging-refs, and leaves Compare's inputs alone", async () => {
    await run();
    await vi.waitFor(() => expect(findingIds()).toContain("staging-refs"));
    $("compare-mode-competitors").click();
    const rival = "https://rival.example/repairs";
    const comp = document.querySelector('.competitor-url[data-idx="0"]');
    comp.value = rival;
    comp.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(async () => expect((await savedState()).compare?.competitorUrls?.[0]).toBe(rival));
    $("compare-mode-release").click();
    $("clear-release").click();
    expect($("release-host").value).toBe("");
    expect(result().innerHTML.trim()).toBe("");
    await vi.waitFor(() => expect(findingIds()).not.toContain("staging-refs"));
    await vi.waitFor(async () => expect((await savedState()).release).toEqual({ role: "live", host: "" }));
    expect(comp.value).toBe(rival);
    expect((await savedState()).compare.competitorUrls[0]).toBe(rival);
  });

  it("Compare's Clear leaves the release check's host, result and state alone", async () => {
    type("release-host", "staging.riverside-bikes.example");
    await run();
    $("compare-mode-competitors").click();
    $("clear-compare").click();
    expect(document.querySelector('.competitor-url[data-idx="0"]').value).toBe("");
    expect($("release-host").value).toBe("staging.riverside-bikes.example");
    expect(card()).not.toBeNull();
    await vi.waitFor(async () => expect((await savedState()).compare.competitorUrls).toEqual([]));
    expect((await savedState()).release).toEqual({ role: "live", host: "staging.riverside-bikes.example" });
    $("compare-mode-release").click();
  });
});

describe("a new audit", () => {
  it("Refresh empties the release result and its finding: it belonged to the audit before", async () => {
    await vi.waitFor(() => expect(findingIds()).toContain("staging-refs"));
    document.querySelector('#panel-onpage [data-refresh="onpage"]').click();
    await vi.waitFor(() => {
      expect(document.getElementById("export-audit-header").hidden).toBe(false);
      expect(findingIds().length).toBeGreaterThan(0);
      expect(findingIds()).not.toContain("staging-refs");
    }, { timeout: 3000 });
    expect(card()).toBeNull();
    expect($("release-host").value).toBe("staging.riverside-bikes.example");
  });

  it("a check still running when Refresh is pressed draws nothing and adds nothing to Fix this first", async () => {
    let go;
    holdStaging = new Promise((r) => { go = r; });
    extensionAsked.length = 0;
    $("run-release").click();
    await vi.waitFor(() => expect(asked(`${STAGING}${PATH}`).length).toBe(1), { timeout: 3000 });
    document.querySelector('#panel-onpage [data-refresh="onpage"]').click();
    await vi.waitFor(() => {
      expect(document.getElementById("export-audit-header").hidden).toBe(false);
      expect(findingIds().length).toBeGreaterThan(0);
    }, { timeout: 3000 });
    holdStaging = null;
    go();
    await vi.waitFor(() => expect($("run-release").getAttribute("aria-disabled")).toBe("false"), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 50));
    expect(card()).toBeNull();
    expect(findingIds()).not.toContain("staging-refs");
  });

  it("a press whose access question is answered after Refresh requests nothing and draws nothing (auditTicket)", async () => {
    const access = holdNext(opened.chrome.permissions, "contains", true);
    extensionAsked.length = 0;
    $("run-release").click();
    await vi.waitFor(() => expect(access.called()).toBe(true));
    await startNewAudit();
    access.release();
    await settle();
    await vi.waitFor(() => expect($("run-release").getAttribute("aria-disabled")).toBe("false"), { timeout: 3000 });
    expect(asked(STAGING)).toEqual([]);
    expect(result().innerHTML.trim()).toBe("");
    expect(findingIds()).not.toContain("staging-refs");
  });
});

describe("the tab shows staging", () => {
  it("live is the other host; its problems show, and the staging-refs of a run as live go", async () => {
    await run();
    await vi.waitFor(() => expect(findingIds()).toContain("staging-refs"));
    choose("release-role", "staging");
    type("release-host", "live.riverside-bikes.example");
    await run();
    expect(card().querySelector(".verdict-counts").textContent.trim()).toBe("✗1 problem on live");
    expect(card().textContent).toContain("Live: live.riverside-bikes.example · Staging: www.riverside-bikes.example");
    expect([...card().querySelectorAll(".finding-list .finding-title")].map((t) => t.textContent)).toEqual(["Links on live point at staging"]);
    await vi.waitFor(() => expect(findingIds()).not.toContain("staging-refs"));
  });
});
