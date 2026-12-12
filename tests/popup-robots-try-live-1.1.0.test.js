// @vitest-environment jsdom
// Step 6 of 1.1.0 (X8) in the real popup, as the live robots.txt changes between audits: an editor the reader
// never touched follows the live file (a 503 that later reads fine, a file published since); an edit is kept.
// The hint about the live file (unreadable, or longer than the 500 KiB Google reads) is part of the editor's
// description. A 429 is unreadable in the File row as in the tester, not "none (everything allowed)". Copy with
// an empty editor says there is nothing to copy instead of doing nothing.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said } from "./helpers/announce.js";
import { startNewAudit } from "./helpers/stale.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const ROBOTS_URL = `${new URL(FX.url).origin}/robots.txt`;
const LIVE = FX.pages[ROBOTS_URL].text;
const $ = (id) => document.getElementById(id);

/** What the site answers for robots.txt now. */
let robots = { ok: false, status: 503, text: "", truncated: false };
const inTab = (requests) => requests.map((r) => {
  if (r.url === ROBOTS_URL) return { url: r.url, redirected: false, headers: { "content-type": "text/plain" }, ms: 20, ...robots };
  const p = FX.pages[r.url];
  return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});
const type = (field, value) => { field.value = value; field.dispatchEvent(new Event("input", { bubbles: true })); };
/** The editor's accessible description: the texts its aria-describedby names, in order. */
const description = () => $("robots-try-text").getAttribute("aria-describedby").split(" ").map((id) => $(id).textContent);
/** The robots.txt card's File row, as text. */
const fileRow = () => [...$("robots-try").closest(".card").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === "File").querySelector(".v").textContent;
const open = () => { if ($("robots-try-box").hidden) $("robots-try").click(); };

afterAll(() => vi.unstubAllGlobals());

it("opens an empty editor when robots.txt can't be read, says why in its description, and has nothing to copy", async () => {
  await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  await vi.waitFor(() => expect(said()).toMatch(/^Page analysed/), { timeout: 3000 });
  open();
  expect($("robots-try-text").value).toBe("");
  expect(description()).toEqual([expect.stringContaining("Nothing is published or saved"),
    "Needle couldn't read the live file (HTTP 503). You can still type rules to test them."]);
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  $("robots-try-copy").click();
  await vi.waitFor(() => expect($("copy-toast")?.textContent).toBe("Nothing to copy: the editor is empty"));
  expect(writeText).not.toHaveBeenCalled();
});

it("fills the untouched editor with the live file once it can be read", async () => {
  robots = { ok: true, status: 200, text: LIVE, truncated: false };
  await startNewAudit();
  expect($("robots-try-box").hidden).toBe(false);
  expect($("robots-try-text").value).toBe(LIVE);
  expect($("robots-try-text").getAttribute("aria-describedby")).toBe("robots-try-hint");
});

it("follows a file published since while the editor is untouched, and keeps an edit", async () => {
  const published = `${LIVE}\nUser-agent: CCBot\nDisallow: /\n`;
  robots = { ok: true, status: 200, text: published, truncated: false };
  await startNewAudit();
  expect($("robots-try-text").value).toBe(published);
  const edit = `${published}User-agent: Bytespider\nDisallow: /\n`;
  type($("robots-try-text"), edit);
  robots = { ok: true, status: 200, text: LIVE, truncated: false };
  await startNewAudit();
  expect($("robots-try-text").value).toBe(edit);
});

it("calls a 429 unreadable in the File row, as the tester does", async () => {
  robots = { ok: false, status: 429, text: "", truncated: false };
  await startNewAudit();
  expect(fileRow()).toContain("HTTP 429");
  expect(fileRow()).not.toContain("everything allowed");
  expect(description()[1]).toBe("Needle couldn't read the live file (HTTP 429). You can still type rules to test them.");
  // A 404 is still no file at all.
  robots = { ok: false, status: 404, text: "", truncated: false };
  await startNewAudit();
  expect(fileRow()).toBe("none (everything allowed)");
});

it("says in the editor's description when the live file is longer than Google reads", async () => {
  robots = { ok: true, status: 200, text: "User-agent: *\nDisallow: /private-ar", truncated: true };
  await startNewAudit();
  open();
  expect(description()[1]).toBe("The live file is over 500 KiB, and the editor holds only its first 500 KiB, as much as Google reads. A copy of your edit won't hold the rest of the file.");
});
