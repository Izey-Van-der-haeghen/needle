// @vitest-environment jsdom
// Step 9 of 1.1.0, X10, in the real popup: "Title in Google" under the Google preview. The pages with the
// same title come from the snapshots "Changed since your audit" already reads: one read of up to 4 MB per
// audit, never a second (PLAN 2.5). The same-title result arrives after the server check; it adds the
// title-rewrite finding to Fix this first without moving the score, and an answer for an audit that is over
// is dropped. Snapshots of other pages are seeded as an earlier visit left them.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { startNewAudit, settle } from "./helpers/stale.js";
import { snapText } from "../lib/changes.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const HOST = new URL(FX.url).hostname;
const DAY = 24 * 3600 * 1000;

/** Other pages audited earlier on this device, as lib/changes.js keeps them. */
const entry = (snap = {}, daysAgo = 1) => ({ snap: { v: 3, title: snapText(FX.onpage.title), canonical: "", robots: "", xRobotsTag: "", ...snap }, ts: Date.now() - daysAgo * DAY, prev: null, prevTs: null });
const snapshots = {
  [`${SITE}/repairs/brakes/`]: entry(),
  [`${SITE}/repairs/tyres/`]: entry({ canonical: `${SITE}/repairs/tyres/` }),
  [`${SITE}/shop/`]: entry({ title: "Bike shop | Riverside Bikes Workshop" }),
  [`${SITE}/old/`]: entry({}, 120), // seen more than 90 days ago
  [`${SITE}/private/`]: entry({ robots: "noindex" }),
  [`${SITE}/sale/`]: entry({ xRobotsTag: "noindex" }),
  ["https://www.other.example/"]: entry()
};

let serverDown = false;
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

const $ = (id) => document.getElementById(id);
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
const sameRow = () => [...($("title-link-slot")?.querySelectorAll(".row") || [])].find((r) => r.querySelector(".k").textContent === "Same title on other pages");
const sameText = () => (sameRow() ? words(sameRow().querySelector(".v")) : "");
function fixFirstIds() {
  if (/^Show all/.test($("findings-more")?.textContent || "")) $("findings-more").click();
  return [...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id.replace(/^ft-/, ""));
}
const score = () => $("verdict-slot").querySelector(".health").textContent;
/** Draw Fix this first again from the state the popup holds, as a change of the image rules in Settings does. */
let imgMaxKB = 200;
async function redrawFindings() {
  $("findings-slot").firstElementChild.dataset.drawnBefore = "1";
  await popup.storage.sync.set({ imgMaxKB: ++imgMaxKB });
  await vi.waitFor(() => expect($("findings-slot").querySelector("[data-drawn-before]")).toBeNull());
}

/** Hold the next read of the snapshots until release(), or make it fail(error). Other reads answer as before. */
function holdSnapshotRead(area) {
  const original = area.get;
  let release;
  let fail;
  let called = false;
  const gate = new Promise((resolve, reject) => { release = resolve; fail = reject; });
  area.get = (keys) => {
    if (keys !== "snapshots") return original(keys);
    called = true;
    area.get = original;
    return gate.then(() => original(keys));
  };
  return { release: () => release(), fail: (e) => fail(e), called: () => called };
}

let popup;
beforeAll(async () => {
  popup = await loadPopup({
    local: { snapshots },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" && !serverDown ? pageFetchAll(args?.[0]) : undefined }]
  });
});
/** The first audit has drawn its same-title result (each test waits, so each fails on its own without the block). */
const ready = () => vi.waitFor(() => expect(sameText()).toMatch(/^2 other pages/), { timeout: 3000 });

describe("Title in Google, under the Google preview", () => {
  it("sits in the Title and description card, after the preview and its note", async () => {
    await ready();
    const slot = $("title-link-slot");
    const card = slot.closest("details.card");
    expect(card.querySelector(".card-title").textContent).toBe("Title and description");
    expect(slot.previousElementSibling.textContent).toBe("This shows where Google would cut your title and description. Google may also show other text.");
    expect(slot.previousElementSibling.previousElementSibling.classList.contains("serp-preview")).toBe(true);
  });

  it("shows the verdict first, opens itself for a cause that is a finding, and names the cause's source", async () => {
    await ready();
    const d = $("title-link");
    expect(d.open).toBe(true);
    expect(words(d.querySelector("summary"))).toBe("Title in Google may be rewritten");
    expect([...d.querySelectorAll("ul.title-causes > li")].map(words)).toEqual(["2 other pages you audited on this site in the last 90 days have exactly this title. (Google: repeated boilerplate)"]);
  });

  it("counts only other pages of this site that Google would index, seen in the last 90 days", async () => {
    await ready();
    expect(sameText()).toMatch(new RegExp(`^2 other pages of the 3 you audited on ${HOST.replace(/\./g, "\\.")} in the last 90 days Show them`));
    expect([...sameRow().querySelectorAll("#title-link-same li")].map((li) => li.textContent)).toEqual(["/repairs/brakes/", "/repairs/tyres/"]);
  });

  it("shows the agreement row and what isn't checked", async () => {
    await ready();
    const row = [...$("title-link-slot").querySelectorAll(".row")].find((r) => r.querySelector(".k").textContent === "Title, H1 and description");
    expect(words(row.querySelector(".v"))).toBe("agree shared words: bike, repairs, servicing, riverside");
    expect($("title-link-slot").querySelector(".title-not-checked").textContent).toMatch(/^Not checked: whether the title is out of date/);
  });

  it("adds title-rewrite to Fix this first, with the cause as its example", async () => {
    await ready();
    expect(fixFirstIds()).toContain("title-rewrite");
    expect($("ft-title-rewrite").textContent).toBe("Google may show a different title");
    expect($("findings-slot").querySelector('details[data-fid="title-rewrite"]').textContent).toContain("(Google: repeated boilerplate)");
  });
});

describe("one snapshot read per audit, and the same-title result never moves the score", () => {
  it("Refresh reads the snapshots once: Changed since your audit and Title in Google share it", async () => {
    await ready();
    // The first audit has recorded its findings too (the fix tracker, X3): an audit whose findings moved, or
    // the first record of a page, writes them in a second short read (step 17).
    await vi.waitFor(async () => expect((await popup.storage.local.get("snapshots")).snapshots[snapText(FX.url)]?.fx?.cur).toBeTruthy(), { timeout: 3000 });
    const get = vi.spyOn(popup.storage.local, "get");
    await startNewAudit();
    await vi.waitFor(() => expect(sameText()).toMatch(/^2 other pages/));
    await settle();
    const reads = get.mock.calls.filter(([k]) => k == null || k === "snapshots" || (Array.isArray(k) && k.includes("snapshots")) || (typeof k === "object" && !Array.isArray(k) && "snapshots" in k));
    expect(reads).toHaveLength(1);
    get.mockRestore();
  });

  it("before the snapshots answer, the row waits; after, the finding is in and the score is the same", async () => {
    await ready();
    const hold = holdSnapshotRead(popup.storage.local);
    await startNewAudit();
    await vi.waitFor(() => expect(hold.called()).toBe(true));
    expect(sameText()).toBe("reading your earlier audits…");
    expect(fixFirstIds()).not.toContain("title-rewrite");
    const before = score();
    hold.release();
    await vi.waitFor(() => expect(sameText()).toMatch(/^2 other pages/));
    expect(fixFirstIds()).toContain("title-rewrite");
    expect(score()).toBe(before);
  });

  it("when the snapshots can't be read, the row says so and nothing else breaks; a block the reader opened stays open", async () => {
    await ready();
    const hold = holdSnapshotRead(popup.storage.local);
    await startNewAudit();
    await vi.waitFor(() => expect(hold.called()).toBe(true));
    // No finding yet, so the block is closed until the reader opens it.
    expect($("title-link").open).toBe(false);
    $("title-link").open = true;
    hold.fail(new Error("QUOTA_BYTES quota exceeded"));
    await vi.waitFor(() => expect(sameText()).toBe("not checked: Needle couldn't read your earlier audits"));
    expect($("title-link").open).toBe(true);
    expect(fixFirstIds()).not.toContain("title-rewrite");
  });
});

describe("an answer for an audit that is over is dropped", () => {
  it("a slow snapshot read from before Refresh doesn't reach the new audit", async () => {
    const hold = holdSnapshotRead(popup.storage.local);
    await startNewAudit();
    await vi.waitFor(() => expect(hold.called()).toBe(true));
    // The new audit's server check fails, so it reads no snapshots of its own.
    serverDown = true;
    try {
      await startNewAudit();
      expect(sameText()).toBe("not checked: the server check failed");
      hold.release();
      await settle();
      await settle();
      expect(sameText()).toBe("not checked: the server check failed");
      // Fix this first drawn again from what the popup holds: the old audit's pages are not in it.
      await redrawFindings();
      expect(fixFirstIds()).not.toContain("title-rewrite");
    } finally {
      serverDown = false;
    }
  });
});

describe("the report and Clear history", () => {
  afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("the downloaded report has the Title in Google row, with the verdict and the count of other pages", async () => {
    await startNewAudit();
    await ready();
    let blob = null;
    URL.createObjectURL = (b) => { blob = b; return "blob:test-report"; };
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    // The report's fonts are read from the extension; here they are missing, as offline.
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    $("export-audit-header").click();
    await vi.waitFor(() => { if (!blob) throw new Error("no report downloaded"); }, { timeout: 3000 });
    const html = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    const doc = new DOMParser().parseFromString(html, "text/html");
    const th = [...doc.querySelectorAll("#meta th")].find((t) => t.textContent === "Title in Google");
    expect(th).toBeDefined();
    const text = th.nextElementSibling.textContent.replace(/\s+/g, " ");
    expect(text).toContain("may be rewritten");
    expect(text).toContain(`Same title on other pages: ! 2 other pages of the 3 you audited on ${HOST} in the last 90 days`);
  });

  it("Clear history and snapshots also clears the pages the row counted, and Fix this first's finding from them", async () => {
    await ready();
    expect($("title-link").open).toBe(true);
    const clear = $("clear-history");
    clear.click();
    clear.click();
    await vi.waitFor(() => expect(sameText()).toBe("not checked yet: audit at least 2 other pages of this site first (0 so far)"));
    expect(fixFirstIds()).not.toContain("title-rewrite");
    // The reader's block stays as it was.
    expect($("title-link").open).toBe(true);
  });
});
