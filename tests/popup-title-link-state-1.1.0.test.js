// @vitest-environment jsdom
// Step 9 of 1.1.0, X10, in the real popup: "Title in Google" before and after the server check, on a page
// with a half-empty title (a finding the page itself shows) whose canonical is only in an HTTP Link header
// and points to another URL. Two other pages audited earlier have exactly its title.
// - The block is drawn with the page, before the server answers, and says the same-title row waits for it.
// - A block the reader closed stays closed when the server check and the snapshot read redraw it: it opens
//   itself only when it newly holds a finding.
// - The Link header's canonical counts as the page's canonical: the same-title check is skipped, so the two
//   other pages make no repeated boilerplate.
import { it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle } from "./helpers/stale.js";
import { snapText } from "../lib/changes.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const TITLE = "| Riverside Bikes Workshop";
const entry = () => ({ snap: { v: 3, title: snapText(TITLE), canonical: "", robots: "", xRobotsTag: "" }, ts: Date.now() - 3600 * 1000, prev: null, prevTs: null });

let releaseServer;
const serverHeld = new Promise((resolve) => { releaseServer = resolve; });
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  const headers = r.url === FX.url ? { ...p.headers, link: `<${SITE}/repairs/all/>; rel="canonical"` } : p.headers;
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers, text: p.text, truncated: false, ms: 40 };
});

const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const sameText = () => {
  const row = [...($("title-link-slot")?.querySelectorAll(".row") || [])].find((r) => r.querySelector(".k").textContent === "Same title on other pages");
  return row ? words(row.querySelector(".v")) : "";
};
const examples = () => [...($("findings-slot").querySelectorAll('details[data-fid="title-rewrite"] li') || [])].map(words);

beforeAll(async () => {
  await loadPopup({
    onpage: { title: TITLE, canonical: "" },
    local: { snapshots: { [`${SITE}/repairs/brakes/`]: entry(), [`${SITE}/repairs/tyres/`]: entry() } },
    scripting: async ({ func, args, files }) => {
      if (files || func?.name !== "pageFetchAll") return [{ result: undefined }];
      await serverHeld;
      return [{ result: pageFetchAll(args?.[0]) }];
    }
  });
});

it("is drawn with the page: open for the half-empty title, the same-title row waiting for the server check", async () => {
  await vi.waitFor(() => expect($("title-link")).not.toBeNull(), { timeout: 3000 });
  expect(sameText()).toBe("waiting for the server check");
  expect($("title-link").open).toBe(true);
  expect(words($("title-link").querySelector("summary"))).toBe("Title in Google may be rewritten");
});

it("stays closed once the reader closed it, through the server check and the snapshot read; the Link header's canonical skips the same-title check", async () => {
  $("title-link").open = false;
  releaseServer();
  await vi.waitFor(() => expect(sameText()).toBe("not checked: this page's canonical points to another URL"), { timeout: 3000 });
  await settle();
  expect($("title-link").open).toBe(false);
  // The finding holds the half-empty title only: the two other pages with this title don't count.
  expect(examples()).toEqual(['The title starts with a separator ("| Riverside Bikes Workshop"), as if part of it is missing. (Google: half-empty title)']);
});
