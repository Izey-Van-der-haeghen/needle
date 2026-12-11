// @vitest-environment jsdom
// Step 23 of 1.1.0: the release check says one sentence when its result is drawn, the verdict as the screen
// shows it (without the aria-hidden symbol). A side that didn't load is part of that verdict, not a second
// announcement. (tests/popup-announcements.test.js is frozen: new announcements get their own file.)
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const PATH = new URL(FX.url).pathname;
const STAGING = "https://staging.riverside-bikes.example";
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
let stagingStatus = 200;
const answer = (url, status, text, type = "text/html; charset=utf-8") => ({ ok: status < 400, status, url, redirected: false, body: null, headers: new Headers({ "content-type": type }), text: async () => text });
const extensionFetch = async (url) => {
  if (url === `${STAGING}${PATH}`) return answer(url, stagingStatus, FX.pages[FX.url].text.replaceAll(SITE, STAGING).replace("<title>", "<title>New: "));
  if (url === `${STAGING}/robots.txt`) return answer(url, 200, "User-agent: *\nDisallow:\n", "text/plain");
  return answer(url, 404, "");
};

const $ = (id) => document.getElementById(id);
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const log = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", extensionFetch);
  await loadPopup({
    allSites: true,
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  new MutationObserver(() => { const t = $("sr-status").textContent; if (t) log.push(t); })
    .observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  $("tab-compare").click();
  $("compare-mode-release").click();
  $("release-host").value = "staging.riverside-bikes.example";
  $("release-host").dispatchEvent(new Event("input", { bubbles: true }));
});
afterAll(() => vi.unstubAllGlobals());

async function runAndListen() {
  const from = log.length;
  $("release-card")?.setAttribute("data-old", "");
  $("run-release").click();
  await vi.waitFor(() => expect(document.querySelector("#release-card:not([data-old])")).not.toBeNull(), { timeout: 3000 });
  await new Promise((r) => setTimeout(r, 300));
  return log.slice(from);
}

it("says the verdict once, as the screen shows it", async () => {
  const said = await runAndListen();
  const verdict = word($("release-card").querySelector(".verdict-counts .tag"));
  expect(verdict).toBe("1 SEO field differs");
  expect(said).toEqual([verdict]);
});

it("staging behind a login: one sentence, the notice's title", async () => {
  stagingStatus = 401;
  const said = await runAndListen();
  expect(word($("release-card").querySelector(".verdict-counts .tag"))).toBe("Staging asked for a login (HTTP 401)");
  expect(said).toEqual(["Staging asked for a login (HTTP 401)"]);
});
