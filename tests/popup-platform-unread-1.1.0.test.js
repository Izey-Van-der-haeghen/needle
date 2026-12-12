// @vitest-environment jsdom
// Step 8 of 1.1.0, N4's Platform card (notes/design-1.1.0/crawler-view.md 4.1: "drawn only when onpageData
// exists"). Needle can't read the tab, but the server check answers: the Technical tab draws the Server
// answer card, and no Platform card. Without the page, "Generator tag: none" would claim the page names no
// generator, which Needle never read.
import { it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const $ = (id) => document.getElementById(id);
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const serverCard = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "Server answer");

beforeAll(async () => {
  await loadPopup({
    activeTab: "technical",
    tabHandlers: { ANALYZE_ONPAGE: () => { throw new Error("Could not establish connection. Receiving end does not exist."); } },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
});
afterAll(() => { vi.restoreAllMocks(); });

it("draws the server answer without a Platform card when the page itself couldn't be read", async () => {
  await vi.waitFor(() => expect(serverCard()).toBeTruthy(), { timeout: 3000 });
  expect($("panel-onpage").textContent).toContain("Needle could not read this page");
  expect($("platform-card")).toBeNull();
  expect($("panel-technical").textContent).not.toContain("Generator tag");
});
