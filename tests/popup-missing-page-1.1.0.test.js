// @vitest-environment jsdom
// Step 12 of 1.1.0 (X19) in the real popup: "Check how a missing page answers", under the http/https/www button in
// the Technical tab's Server answer card (release-technical.md 3.1, tests 26-28; PLAN step 12). Nothing is requested
// before the press; a press asks the tab once for a made-up address on the site; a second press asks again; a
// redirect to another site is followed through the extension page once access is granted (review m9); a new audit
// clears the result and its finding, and an answer for an audit that is over is dropped (auditTicket).
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, shown, wait } from "./helpers/announce.js";
import { startNewAudit, settle, holdNext } from "./helpers/stale.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const MADE_UP = new RegExp(`^${SITE.replace(/[.]/g, "\\.")}/needle-404-check-[0-9a-z]{12}$`);
const $ = (id) => document.getElementById(id);

/** What the site answers for the made-up address in the tab; a test changes it, or makes it wait. */
let probeAnswer = (req) => ({ ok: true, status: 200, url: req.url, redirected: false, headers: { "content-type": "text/html" }, text: "<h1>Sorry</h1><p>We couldn't find that page.</p>", truncated: false, ms: 20 });
/** Every request for a made-up address the tab got, in order. */
const probes = [];
const inTab = (requests) => Promise.all(requests.map(async (r) => {
  if (r.url.includes("/needle-404-check-")) { probes.push(r); return probeAnswer(r); }
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
}));
/** The extension page's own fetch(): what it was asked, and the home page for the made-up address. */
const extensionAsked = [];
const extensionFetch = vi.fn(async (url, init) => {
  extensionAsked.push({ url, credentials: init?.credentials, redirect: init?.redirect });
  return { ok: true, status: 200, url: "https://riverside-bikes.example/", redirected: true, type: "basic", body: null, headers: new Headers({ "content-type": "text/html" }), text: async () => "<h1>Riverside Bikes</h1>" };
});
const result = () => $("missing-page-result");
const drawn = () => vi.waitFor(() => { if (!result().querySelector("p .tag") || result().querySelector(".loading")) throw new Error("not drawn"); }, { timeout: 3000 });
const headline = () => shown(result());
/** Every finding in Fix this first, Show all pressed. */
function findingTitles() {
  const more = $("findings-more");
  if (more && /^Show all/.test(more.textContent)) more.click();
  return [...document.querySelectorAll("#finding-items .finding")].map((li) => li.textContent);
}
let chromeStub;

afterAll(() => vi.unstubAllGlobals());

it("the button sits under the http/https/www button, and nothing is requested before it is pressed", async () => {
  vi.stubGlobal("fetch", extensionFetch);
  ({ chrome: chromeStub } = await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? await inTab(args?.[0] || []) : undefined }]
  }));
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  const btn = $("missing-page-check");
  expect(btn).not.toBeNull();
  expect(btn.textContent).toBe("Check how a missing page answers");
  expect(btn.type).toBe("button");
  expect(btn.className).toBe("secondary-btn");
  // In the Server answer card, after "Check http, https and www versions" and its result.
  const card = btn.closest(".card");
  expect(card.querySelector("h2").textContent).toBe("Server answer");
  expect($("variants-result").compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(result()).not.toBeNull();
  expect(result().innerHTML).toBe("");
  await settle();
  expect(probes).toEqual([]);
  expect(extensionAsked).toEqual([]);
});

it("a press asks the tab once for a made-up address on this site, shows how it answered, and adds the finding", async () => {
  $("missing-page-check").click();
  await drawn();
  expect(probes).toHaveLength(1);
  expect(probes[0].url).toMatch(MADE_UP);
  expect(probes[0].maxBytes).toBe(256 * 1024);
  expect(extensionAsked).toEqual([]);
  expect(headline()).toBe("Missing pages answer 200 (soft 404)");
  expect(result().querySelector("table")).not.toBeNull();
  const path = new URL(probes[0].url).pathname;
  expect(result().textContent).toContain(`Needle asked for ${path}, an address that can't exist.`);
  await vi.waitFor(() => expect(findingTitles().some((t) => t.includes("Missing pages answer HTTP 200 (soft 404)"))).toBe(true));
});

it("busy while it runs: three presses make one request; a later press asks again, for a new address", async () => {
  let release;
  probeAnswer = (req) => new Promise((resolve) => { release = () => resolve({ ok: false, status: 404, url: req.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 }); });
  const before = probes.length;
  const btn = $("missing-page-check");
  btn.click();
  btn.click();
  btn.click();
  expect(btn.getAttribute("aria-disabled")).toBe("true");
  await vi.waitFor(() => expect(probes).toHaveLength(before + 1));
  expect(result().querySelector(".loading").textContent).toBe("Requesting a made-up address on this site…");
  release();
  await drawn();
  expect(probes).toHaveLength(before + 1);
  expect(btn.getAttribute("aria-disabled")).toBe("false");
  expect(headline()).toBe("Missing pages answer 404, as they should");
  // The 404 took the soft 404's place: Fix this first follows the last answer.
  expect(findingTitles().some((t) => t.includes("soft 404"))).toBe(false);

  probeAnswer = (req) => ({ ok: false, status: 404, url: req.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 });
  btn.click();
  await vi.waitFor(() => expect(probes).toHaveLength(before + 2));
  await drawn();
  expect(probes[before + 1].url).toMatch(MADE_UP);
  expect(probes[before + 1].url).not.toBe(probes[before].url);
});

it("this page's server answer reaches the rendering rule (m5): on a page the server writes, a short error page with a script is a soft 404", async () => {
  // Next.js and the like write a short error page that loads a script. Read alone it looks like a page JavaScript
  // builds; this page's own server HTML (the server check's) has far more than 20 words, so it isn't.
  probeAnswer = (req) => ({ ok: true, status: 200, url: req.url, redirected: false, headers: { "content-type": "text/html" },
    text: '<!doctype html><html><head><title>404</title></head><body><h1>404</h1><p>This page could not be found.</p><script src="/_next/main.js"></script></body></html>', truncated: false, ms: 20 });
  $("missing-page-check").click();
  await vi.waitFor(() => expect(headline()).toBe("Missing pages answer 200 (soft 404)"), { timeout: 3000 });
  await vi.waitFor(() => expect(findingTitles().some((t) => t.includes("Missing pages answer HTTP 200 (soft 404)"))).toBe(true));
});

it("a redirect to another site: without access it says so and offers access; once granted, the extension page follows it (m9)", async () => {
  // In the tab, a redirect to another site fails CORS; read as itself (redirect: manual), it is a redirect.
  probeAnswer = (req) => (req.redirect === "manual"
    ? { ok: false, status: 0, url: req.url, redirected: false, headers: {}, text: "", truncated: false, ms: 5, opaqueRedirect: true }
    : { ok: false, status: 0, url: req.url, error: "Could not connect" });
  const before = probes.length;
  $("missing-page-check").click();
  await drawn();
  expect(probes.slice(before).map((r) => r.redirect ?? "follow")).toEqual(["follow", "manual"]);
  expect(headline()).toBe("Missing pages redirect, but Needle can't see where");
  expect(extensionAsked).toEqual([]);
  const allow = result().querySelector("button[data-grant='all-sites']");
  expect(allow.dataset.retry).toBe("missing-page-check");

  chromeStub.permissions.request = async () => true;
  chromeStub.permissions.contains = async () => true;
  allow.click();
  await vi.waitFor(() => expect(headline()).toBe("Missing pages redirect to the home page (soft 404)"), { timeout: 3000 });
  expect(extensionAsked).toHaveLength(1);
  expect(extensionAsked[0]).toMatchObject({ credentials: "omit", redirect: "follow" });
  expect(extensionAsked[0].url).toMatch(MADE_UP);
  expect(result().querySelectorAll("tbody td")[1].textContent).toContain("https://riverside-bikes.example/");
  await vi.waitFor(() => expect(findingTitles().some((t) => t.includes("Missing pages redirect to the home page"))).toBe(true));
});

it("a new audit clears the result and its finding", async () => {
  expect(findingTitles().some((t) => t.includes("Missing pages redirect"))).toBe(true);
  await startNewAudit();
  expect(result().innerHTML).toBe("");
  expect(findingTitles().some((t) => t.includes("Missing pages"))).toBe(false);
});

it("an answer that arrives after Refresh is dropped: not drawn, not said, no finding", async () => {
  let release;
  probeAnswer = (req) => new Promise((resolve) => { release = () => resolve({ ok: true, status: 200, url: req.url, redirected: false, headers: {}, text: "<p>Not found</p>", truncated: false, ms: 20 }); });
  chromeStub.permissions.contains = async () => false;
  const before = probes.length;
  $("missing-page-check").click();
  await vi.waitFor(() => expect(probes).toHaveLength(before + 1));
  await startNewAudit();
  release();
  await settle();
  expect(result().innerHTML).toBe("");
  expect(said()).toMatch(/^Page analysed/);
  expect(findingTitles().some((t) => t.includes("Missing pages"))).toBe(false);
});

it("Refresh while Needle asks whether it may follow a redirect: the made-up address is never requested", async () => {
  // The check's first await is the access question. Without the guard after it, the old click would request a
  // made-up address on the new audit's site, which nobody pressed for.
  const access = holdNext(chromeStub.permissions, "contains", false);
  const before = probes.length;
  $("missing-page-check").click();
  expect(access.called()).toBe(true);
  await startNewAudit();
  access.release();
  await settle();
  expect(probes).toHaveLength(before);
  expect(result().innerHTML).toBe("");
  expect(said()).toMatch(/^Page analysed/);
});

it("the report holds the last answer in the server answer's table, and its finding in Fix this first", async () => {
  probeAnswer = (req) => ({ ok: false, status: 500, url: req.url, redirected: false, headers: {}, text: "<p>Error</p>", truncated: false, ms: 20 });
  $("missing-page-check").click();
  await drawn();
  await wait("Missing pages answer HTTP 500");
  let blob = null;
  URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 3000 });
  $("export-audit-header").click();
  await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
  const text = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
  const report = new DOMParser().parseFromString(text, "text/html");
  const row = [...report.querySelectorAll("#technical th")].find((th) => th.textContent === "Missing pages");
  expect(row?.nextElementSibling.textContent).toContain("Missing pages answer HTTP 500");
  expect(report.querySelector("#fix-first").textContent).toContain("Missing pages answer HTTP 500");
});
