// @vitest-environment jsdom
// Step 27b of 1.1.0 (seam review 2, async-1), in the toolbar popup, which doesn't follow its tab as the side panel
// does. "I've fixed it, check again" reloads the tab; the reload can end on another address (the fix was a redirect,
// or a script, a language page or an instant refresh moves the page on). The popup then audits that address as a
// new page, as the side panel does when its tab moves: the header, the server check, History and the snapshots name
// the new address, no tracker line compares two pages, and one sentence under the button says why. That page is read
// anew (no saved read, also of a page audited a moment ago), and the sentence is said with "Page analysed", so
// neither cuts the other off. A redirect still on its way when the popup looks is caught once it lands. A read of a
// tab that moved on during the audit is never recorded under the audit's address, and an answer from Chrome that
// comes after a newer audit started does nothing.
import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { settle, startNewAudit, holdNext } from "./helpers/stale.js";
import { FX, OTHER, seeded, $, line, listenSaid } from "./helpers/fix-tracker.js";
import { snapText } from "../lib/changes.js";
import { displayUrl } from "../lib/popup-helpers.js";

const THIRD = new URL("/repairs/gears/", FX.url).href;
// Timers the tests step themselves: a check-again's line is told 2.5 s after its record (FIX_TELL_MS).
const FAKE = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] };
// The server check's requests, by address.
const asked = [];
const answer = (r) => {
  asked.push(r.url);
  const p = FX.pages[[OTHER, THIRD].includes(r.url) ? FX.url : r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
};
// While `hold` is set, requests through the tab wait for it.
let hold = null;
const scripting = async ({ func, args, files }) => {
  if (hold && func?.name === "pageFetchAll") await hold;
  return [{ result: files ? undefined : func?.name === "pageFetchAll" ? (args?.[0] || []).map(answer) : undefined }];
};
// What the tab's page reads as: the demo page, or the page it moved to.
let read = () => FX.onpage;
let popup;
const store = async () => (await popup.storage.local.get("snapshots")).snapshots;
const historyTop = async () => (await popup.storage.local.get("history")).history?.[0];
const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
/** The reload of the next check-again ends on `url`, as a redirect would: Chrome's tab has that address now. */
function landOn(url) {
  const reload = popup.chrome.tabs.reload;
  popup.chrome.tabs.reload = async (id, props) => {
    const r = await reload(id, props);
    popup.chrome.tabs.reload = reload;
    popup.tab.url = url;
    return r;
  };
}

beforeAll(async () => {
  popup = await loadPopup({ scripting, local: { snapshots: seeded() }, tabHandlers: { ANALYZE_ONPAGE: () => read() } });
  await vi.waitFor(() => expect(line()).toMatch(/^Since your audit 2 d ago: /), { timeout: 5000 });
});
afterEach(() => vi.useRealTimers());

describe("a read of a tab that moved on to another address during the audit", () => {
  it("is shown, but never recorded under the audit's address: no snapshot, no findings, no History entry", async () => {
    const before = await store();
    const top = await historyTop();
    // The tab moved on by itself (a script or a refresh after the load) while the popup still audits the demo page.
    popup.tab.url = THIRD;
    read = () => ({ ...FX.onpage, url: THIRD, title: "Gear repairs | Riverside" });
    await startNewAudit();
    await settle();
    await settle();
    expect(await store()).toEqual(before);
    expect(await historyTop()).toEqual(top);
    expect(line()).toBe("");
    // Title in Google compared nothing: there was no audit of this address to compare with.
    expect($("title-link-slot").textContent).not.toMatch(/reading your earlier audits/);
    popup.tab.url = FX.url;
    read = () => FX.onpage;
    await startNewAudit();
    await vi.waitFor(() => expect(line()).toMatch(/2 d ago/), { timeout: 4000 });
  });
});

describe("I've fixed it, check again, when the reload ends on another address", () => {
  it("audits the new address as a new page: header, server check, History and its own record", async () => {
    const kept = (await store())[snapText(FX.url)];
    // The reload ends on /repairs/brakes/, as a redirect would: Chrome's tab has that address now.
    let landed = false;
    const reload = popup.chrome.tabs.reload;
    popup.chrome.tabs.reload = async (id, props) => {
      const r = await reload(id, props);
      landed = true;
      popup.tab.url = OTHER;
      return r;
    };
    read = () => (landed ? { ...FX.onpage, url: OTHER, title: "Brake repairs | Riverside" } : FX.onpage);
    asked.length = 0;
    const heard = listenSaid();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 6000 });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
    await vi.waitFor(async () => expect((await store())[snapText(OTHER)]?.fx?.cur).toBeTruthy(), { timeout: 6000 });
    await vi.advanceTimersByTimeAsync(5000);
    heard.stop();
    popup.chrome.tabs.reload = reload;

    // The server check asked the new address; History and the snapshots file the new page under it.
    const pages = [...new Set(asked)].filter((u) => !/robots|sitemap|llms|needle-404/.test(u));
    expect(pages).toEqual([OTHER]);
    expect(await historyTop()).toMatchObject({ url: OTHER, title: "Brake repairs | Riverside" });
    const now = await store();
    expect(now[snapText(FX.url)]).toEqual(kept);
    expect(now[snapText(OTHER)].fx.prev).toBeNull();
    // No line compares two pages: the new address has no earlier audit, and nothing is told as the check's result.
    expect(line()).toBe("");
    expect(heard.all.filter((t) => /your audit/.test(t))).toEqual([]);
    expect(document.activeElement?.id).not.toBe("fix-tracker-summary");
    // One sentence says why, on screen under the button, and to a screen reader in the same sentence as "Page
    // analysed": said apart, the one would cut the other off.
    const sentence = `The page moved to ${displayUrl(OTHER)} when it reloaded.`;
    expect($("fix-check-note").textContent).toBe(sentence);
    expect($("fix-check-note").querySelector("bdi").textContent).toBe(displayUrl(OTHER));
    const i = heard.all.indexOf("Reloading the page to check it again");
    const told = heard.all.filter((t) => t.includes(sentence));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatch(/^Page analysed: [^.]+, score \d+\. The page moved to /);
    expect(told[0].endsWith(sentence)).toBe(true);
    expect(heard.all.slice(i).filter((t) => /^Page analysed/.test(t))).toEqual(told);
  });

  it("the note goes with the next audit, and a check-again that stays on the page is its own check again", async () => {
    await startNewAudit();
    expect($("fix-check-note")).toBeNull();
    const audits = () => popup.tabMessages.filter((m) => m.msg.type === "ANALYZE_ONPAGE").length;
    const before = audits();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    await vi.waitFor(() => expect(audits()).toBe(before + 1), { timeout: 6000 });
    await vi.waitFor(() => expect(line()).toMatch(/^No change since your audit (just now|\d+ min ago)/), { timeout: 6000 });
    expect($("current-url").textContent).toBe(displayUrl(OTHER));
    expect($("fix-check-note")).toBeNull();
  });

  it("the page the reload ends on is read anew, also when Needle audited it a moment ago", async () => {
    // The demo page was audited minutes ago: its page read and server answer are saved for 5 and 15 minutes. The
    // reader removed the redirect and fixed that page's title; the reload ends there.
    const fixedTitle = "Repairs, title fixed | Riverside";
    read = () => (popup.tab.url === FX.url ? { ...FX.onpage, title: fixedTitle } : { ...FX.onpage, url: OTHER, title: "Brake repairs | Riverside" });
    landOn(FX.url);
    asked.length = 0;
    const n = audits();
    const heard = listenSaid();
    vi.useFakeTimers(FAKE);
    $("fix-check-again").click();
    const sentence = `The page moved to ${displayUrl(FX.url)} when it reloaded.`;
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(FX.url)), { timeout: 6000 });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
    await vi.waitFor(() => expect(heard.all.some((t) => t.endsWith(sentence))).toBe(true), { timeout: 3000 });
    heard.stop();
    // One read of the page and a server check of the address, as the reader asked: nothing saved is shown.
    expect(audits()).toBe(n + 1);
    expect($("panel-onpage").textContent).toContain(fixedTitle);
    expect(asked).toContain(FX.url);
    expect($("fix-check-note").textContent).toBe(sentence);
    expect(heard.all.filter((t) => t.endsWith(sentence))).toHaveLength(1);
  });

  it("a redirect still on its way when the popup looks is caught once it lands: that address is audited as a new page", async () => {
    read = () => (popup.tab.url === OTHER ? { ...FX.onpage, url: OTHER, title: "Brake repairs | Riverside" } : FX.onpage);
    // As the reload completes, an instant refresh starts: Chrome's tab is loading /repairs/brakes/, not there yet.
    // (Added before the press, this listener runs before the check-again's own.)
    const onDone = (id, info) => {
      if (info.status !== "complete") return;
      popup.chrome.tabs.onUpdated.removeListener(onDone);
      Object.assign(popup.tab, { status: "loading", pendingUrl: OTHER });
    };
    popup.chrome.tabs.onUpdated.addListener(onDone);
    let release;
    hold = new Promise((r) => { release = r; });
    const n = audits();
    const heard = listenSaid();
    $("fix-check-again").click();
    // The check-again's own audit reads the page while the redirect is on its way; its server check waits.
    await vi.waitFor(() => expect(audits()).toBe(n + 1), { timeout: 6000 });
    // The redirect lands.
    Object.assign(popup.tab, { url: OTHER, status: "complete" });
    delete popup.tab.pendingUrl;
    hold = null;
    release();
    const sentence = `The page moved to ${displayUrl(OTHER)} when it reloaded.`;
    await vi.waitFor(() => expect($("current-url").textContent).toBe(displayUrl(OTHER)), { timeout: 6000 });
    await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false), { timeout: 6000 });
    await vi.waitFor(() => expect(heard.all.some((t) => t.endsWith(sentence))).toBe(true), { timeout: 3000 });
    heard.stop();
    expect(audits()).toBe(n + 2);
    expect($("fix-check-note").textContent).toBe(sentence);
    expect(heard.all.filter((t) => t.endsWith(sentence))).toHaveLength(1);
  });
});

describe("an answer from Chrome about the tab that comes after a newer audit started", () => {
  it("the audit it was for records nothing: no History entry, no snapshot", async () => {
    const get = holdNext(popup.chrome.tabs, "get", { ...popup.tab });
    document.querySelector("#panel-onpage [data-refresh='onpage']").click();
    await vi.waitFor(() => expect(get.called()).toBe(true), { timeout: 4000 });
    await startNewAudit();
    await settle();
    await settle();
    const writes = [];
    const set = popup.chrome.storage.local.set;
    popup.chrome.storage.local.set = async (o) => { writes.push(...Object.keys(o)); return set(o); };
    get.release();
    await settle();
    await settle();
    await settle();
    popup.chrome.storage.local.set = set;
    expect(writes.filter((k) => k === "history" || k === "snapshots")).toEqual([]);
  });

  it("check-again's look at the tab after its reload, answered after a Refresh: no second audit", async () => {
    const n = audits();
    const get = holdNext(popup.chrome.tabs, "get", { ...popup.tab });
    $("fix-check-again").click();
    await vi.waitFor(() => expect(get.called()).toBe(true), { timeout: 4000 });
    await startNewAudit();
    expect(audits()).toBe(n + 1);
    get.release();
    await settle();
    await settle();
    expect(audits()).toBe(n + 1);
    expect($("fix-check-note")).toBeNull();
  });
});
