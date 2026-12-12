// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5), in the real toolbar popup: Compare's third mode, "Many pages of one site". The
// spec's tests 31 to 35 and 38, plus the review's: nothing is requested before "Check pages", Compare's Clear
// leaves the list alone, a redirect to another site is shown as such, and the Stop button. fetch() is the
// popup's own (stubbed), the tab's page reads go through scripting as in the other popup tests.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { ROBOTS_MAX_BYTES } from "../lib/robots.js";

const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const HOST = new URL(FX.url).hostname;
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
/** A page these checks find nothing on: title, description, canonical to itself, viewport, lang, og:image, one H1.
 * (The harness measures 8 px a character: this description is about 800 px, within Google's 990.) */
const page = (title, url, { h1 = "<h1>Bike repairs</h1>" } = {}) => `<!doctype html><html lang="en"><head><title>${title}</title>
  <meta name="description" content="${title}: book online, with fixed prices and same-day service.">
  <meta name="viewport" content="width=device-width"><meta property="og:image" content="${SITE}/i.png"><link rel="canonical" href="${url}">
  </head><body>${h1}<p>${words(200)}</p></body></html>`;

/** What the popup's fetch() answers, by address; a function gets the signal, so a test can hold an answer. */
const server = {};
const asked = [];
const answer = (url, { status = 200, text = "", type = "text/html; charset=utf-8", finalUrl = url, headers = {} } = {}) => ({
  ok: status >= 200 && status < 300, status, url: finalUrl, redirected: finalUrl !== url, body: null,
  headers: new Headers({ "content-type": type, ...headers }), text: async () => text });
async function popupFetch(url, init = {}) {
  asked.push(String(url));
  const s = server[url];
  if (typeof s === "function") return s(init.signal, url);
  if (s) return answer(url, s);
  if (String(url).endsWith("/robots.txt")) return answer(url, { text: "User-agent: *\nDisallow: /private/\n", type: "text/plain" });
  return answer(url, { status: 404 });
}
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});

const $ = (id) => document.getElementById(id);
const visible = (el) => !!el && !el.closest("[hidden]");
const word = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const log = [];
let opened;
let granted = false;
const savedState = async () => (await opened.storage.local.get("popupState")).popupState || {};
function type(text) {
  $("list-urls").value = text;
  $("list-urls").dispatchEvent(new Event("input", { bubbles: true }));
}
async function runList(text) {
  if (text != null) type(text);
  $("list-card")?.setAttribute("data-old", "");
  $("run-list").click();
  await vi.waitFor(() => expect(document.querySelector("#list-card:not([data-old])")).not.toBeNull(), { timeout: 5000 });
}

beforeAll(async () => {
  vi.stubGlobal("fetch", popupFetch);
  opened = await loadPopup({
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  // Access to websites: not yet; the grant button asks for it (test 32).
  opened.chrome.permissions.contains = async () => granted;
  opened.chrome.permissions.request = async () => { granted = true; return true; };
  await vi.waitFor(() => expect($("sr-status").textContent).toMatch(/^Page analysed/), { timeout: 3000 });
  new MutationObserver(() => { const t = $("sr-status").textContent; if (t) log.push(t); })
    .observe($("sr-status"), { childList: true, characterData: true, subtree: true });
  $("tab-compare").click();
});
afterAll(() => vi.unstubAllGlobals());

describe("the third Compare mode (test 31)", () => {
  it("31. is a third radio in 'What to compare'; it shows the list form with one primary button, and the choice is saved", async () => {
    const radios = [...$("compare-mode").querySelectorAll('input[name="compare-mode"]')];
    expect(radios.map((r) => [r.value, r.closest("label").textContent.trim()])).toEqual([
      ["competitors", "Competitor pages"], ["release", "This page on another host"], ["list", "Many pages of one site"]]);
    expect(visible($("list-urls"))).toBe(false);
    $("compare-mode-list").click();
    for (const id of ["list-urls", "run-list", "clear-list", "list-result"]) expect(visible($(id)), id).toBe(true);
    for (const id of ["run-compare", "run-release", "compare-result", "release-result"]) expect(visible($(id)), id).toBe(false);
    const coral = [...$("panel-compare").querySelectorAll(".primary-btn")].filter(visible).map((b) => b.textContent.trim());
    expect(coral).toEqual(["Check pages"]);
    // The textarea has a label and its hint.
    expect($("list-urls").labels[0].textContent).toContain("Addresses, one per line");
    expect($($("list-urls").getAttribute("aria-describedby").split(" ")[0]).textContent).toMatch(/Up to 50 addresses on one host, with or without www\./);
    await vi.waitFor(async () => expect((await savedState()).compareMode).toBe("list"));
  });

  it("nothing is requested while typing; the note says what will happen, and the typed list is saved under its own key", async () => {
    const before = asked.length;
    type(`${SITE}/a\n/b\nhello\nhttps://other.example/x\n${SITE}/a`);
    expect($("list-note").getAttribute("role")).toBe("status");
    expect($("list-note").textContent).toBe("2 addresses will be checked. 1 line isn't a web address and was skipped. 1 address on another host was skipped. One host at a time: www.riverside-bikes.example. 1 duplicate was skipped.");
    expect(asked.length).toBe(before);
    await vi.waitFor(async () => expect((await savedState()).urlList?.text).toContain("/b\nhello"));
  });

  it("'/' focuses the list field in this mode, as Settings says", () => {
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    expect(document.activeElement).toBe($("list-urls"));
    const settings = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../options.html"), "utf8");
    expect(settings).toContain("/ jumps to the keyword, host or addresses field in Compare and SERP");
  });
});

describe("access to websites (test 32)", () => {
  it("32. without it, the notice's button retries run-list and takes focus; granting focuses #run-list and runs the list", async () => {
    type(`${SITE}/a\n${SITE}/b`);
    server[`${SITE}/a`] = { text: page("Bike repairs and servicing in Riverside today", `${SITE}/a`) };
    server[`${SITE}/b`] = { text: page("Bike parts and accessories in Riverside today", `${SITE}/b`) };
    const before = asked.length;
    $("run-list").focus();
    $("run-list").click();
    await vi.waitFor(() => expect($("list-result").querySelector("[data-grant]")).not.toBeNull());
    const grant = $("list-result").querySelector("[data-grant]");
    expect(grant.dataset.retry).toBe("run-list");
    expect(document.activeElement).toBe(grant);
    expect(asked.length).toBe(before);
    grant.click();
    await vi.waitFor(() => expect($("list-card")).not.toBeNull(), { timeout: 5000 });
    expect(document.activeElement).toBe($("run-list"));
    expect(asked.slice(before).sort()).toEqual([`${SITE}/a`, `${SITE}/b`, `${SITE}/robots.txt`]);
    // Its announcement comes 30 ms after the card (announce()); wait for it, so it can't land in the next test's log.
    await vi.waitFor(() => expect(log.at(-1)).toBe("No problems found by these checks on these 2 pages"));
  });
});

describe("while it runs, and at the end (test 33)", () => {
  it("33. the loading line says what runs, progress is plain text, Stop shows only while running; one announcement, the verdict as shown", async () => {
    let release;
    const held = new Promise((r) => { release = r; });
    server[`${SITE}/c`] = async () => { await held; return answer(`${SITE}/c`, { text: page("Bike rentals by the day in Riverside today", `${SITE}/c`) }); };
    // Nothing still on its way from an earlier test (announce() writes 30 ms later).
    await new Promise((r) => setTimeout(r, 100));
    const from = log.length;
    type(`${SITE}/a\n${SITE}/b\n${SITE}/c`);
    $("run-list").click();
    await vi.waitFor(() => expect($("stop-list")).not.toBeNull());
    const status = $("list-result").querySelector('[role="status"]');
    expect(status.textContent).toBe(`Checking 3 pages on ${HOST}…`);
    expect($("list-progress").getAttribute("role")).toBeNull();
    expect($("list-progress").closest("[aria-live]")).toBeNull();
    await vi.waitFor(() => expect($("list-progress").textContent).toBe("2 of 3"));
    expect($("list-result").textContent).toContain("Keep Needle open until it finishes.");
    release();
    await vi.waitFor(() => expect($("list-card")).not.toBeNull());
    expect($("stop-list")).toBeNull();
    await new Promise((r) => setTimeout(r, 100));
    const verdict = word($("list-card").querySelector("p .tag"));
    expect(verdict).toBe("No problems found by these checks on these 3 pages");
    expect(log.slice(from)).toEqual([verdict]);
  });

  it("33. Stop aborts what is in flight, shows the pages done, and sends focus to the result heading", async () => {
    server[`${SITE}/slow`] = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    const from = log.length;
    type(`${SITE}/a\n${SITE}/slow\n${SITE}/b`);
    $("run-list").click();
    await vi.waitFor(() => expect($("list-progress")?.textContent).toBe("2 of 3"));
    $("stop-list").focus();
    $("stop-list").click();
    await vi.waitFor(() => expect($("list-card")).not.toBeNull());
    expect(document.activeElement).toBe($("list-result-h"));
    expect($("list-result-h").getAttribute("tabindex")).toBe("-1");
    const notice = $("list-card").querySelector(".notice strong").textContent;
    expect(notice).toBe("Stopped. 2 of 3 pages were checked.");
    await new Promise((r) => setTimeout(r, 100));
    expect(log.slice(from)).toEqual([notice]);
    const slowRow = [...$("list-card").querySelectorAll("tbody tr")].find((tr) => tr.querySelector("th").textContent.includes("/slow"));
    expect(word(slowRow.querySelector("td .tag"))).toBe("Not checked");
  });

  it("stops on HTTP 429 at once and says the site asked to slow down", async () => {
    server[`${SITE}/limited`] = { status: 429, headers: { "retry-after": "60" } };
    server[`${SITE}/wait`] = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    await runList(`${SITE}/limited\n${SITE}/wait`);
    expect($("list-card").querySelector(".notice strong").textContent)
      .toBe(`Stopped: ${HOST} asked Needle to slow down (HTTP 429). 0 of 2 pages were checked. Try again later. The site asks to wait 60 seconds.`);
    // The page in flight was aborted, not left running.
    const rows = [...$("list-card").querySelectorAll("tbody tr")].map((tr) => word(tr.querySelector("td .tag")));
    expect(rows).toEqual(["Asked to slow down (429)", "Not checked"]);
    // The partial run is saved with why it stopped, so reopening says so (review: cached with its reason).
    await vi.waitFor(async () => {
      const { _cache = {} } = await opened.storage.local.get("_cache");
      expect(_cache["urllist::riverside-bikes.example"]?.data?.result?.stopped).toEqual({ reason: "rate-limit", status: 429, retryAfter: 60 });
    });
  });
});

describe("the matrix (tests 34 and 35)", () => {
  beforeAll(async () => {
    server[`${SITE}/redirected`] = { text: page("Bike repairs and servicing in Riverside today", `${SITE}/repairs/`), finalUrl: `${SITE}/repairs/` };
    server[`${SITE}/away`] = { text: page("Elsewhere", "https://shop.example.net/landing"), finalUrl: "https://shop.example.net/landing" };
    server[`${SITE}/gone`] = { status: 404 };
    server[`${SITE}/two`] = { text: page("Bike servicing plans for Riverside riders", `${SITE}/two`, { h1: "<h1>One</h1><h1>Two</h1>" }) };
    await runList([`${SITE}/a`, `${SITE}/redirected`, `${SITE}/away`, `${SITE}/gone`, `${SITE}/two`, `${SITE}/b`].join("\n"));
  });

  it("34. one row per page, its path as a link that opens it in a new tab; the statuses say what happened", () => {
    const rows = [...$("list-card").querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(6);
    for (const tr of rows) {
      const th = tr.querySelector("th");
      expect(th.getAttribute("scope")).toBe("row");
      const a = th.querySelector("a");
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
      expect(a.href).toMatch(/^https:\/\//);
    }
    const status = rows.map((tr) => word(tr.querySelector("td .tag")));
    expect(status).toEqual(["OK (200)", "Redirects to /repairs/, which answers 200", "Redirects to another site (shop.example.net)", "Error (404)", "OK (200)", "OK (200)"]);
    const h1 = rows.map((tr) => word(tr.querySelectorAll("td")[4].querySelector(".tag")));
    expect(h1[4]).toBe("2 H1s");
    expect(h1[0]).toBe("One");
    // No request went to the other site's landing page beyond the redirect itself.
    expect(asked).not.toContain("https://shop.example.net/robots.txt");
  });

  it("34. in the toolbar popup, opening a page from the list leaves Needle on On-page for its full audit", async () => {
    const a = $("list-card").querySelector("tbody th a");
    a.addEventListener("click", (e) => e.preventDefault(), { once: true });
    a.click();
    await vi.waitFor(async () => expect((await savedState()).activeTab).toBe("onpage"));
    $("tab-compare").click();
  });

  it("35. the table scrolls in a focusable region named by its heading; every status is a word, with a symbol unless it is information", () => {
    const region = $("list-card").querySelector(".list-scroll");
    expect(region.getAttribute("role")).toBe("region");
    expect(region.getAttribute("tabindex")).toBe("0");
    expect($(region.getAttribute("aria-labelledby")).textContent).toBe("Pages");
    expect(region.querySelector("table thead th").getAttribute("scope")).toBe("col");
    for (const t of region.querySelectorAll(".tag")) {
      expect(word(t), t.outerHTML).not.toBe("");
      const kind = ["good", "warn", "bad", "info", "neutral"].find((k) => t.classList.contains(k));
      expect(kind, t.outerHTML).toBeTruthy();
      expect(!!t.querySelector(".tag-sym"), t.outerHTML).toBe(["good", "warn", "bad"].includes(kind));
    }
    expect([...region.querySelectorAll(".tag.info")].map(word)).toEqual(expect.arrayContaining(["Not checked"]));
  });

  it("the summary across pages lists each problem with its pages, and says the HTML is the server's, without JavaScript", () => {
    const card = $("list-card");
    expect(card.textContent).toContain("Server HTML, without JavaScript.");
    const across = card.querySelector('[aria-labelledby="list-across-h"]');
    expect(across.textContent).toContain("The page answers with an HTTP error");
    expect(across.textContent).toContain("Several H1 headings");
    const line = [...across.querySelectorAll("details")].find((d) => d.textContent.includes("Several H1 headings"));
    expect(line.querySelector("summary")).not.toBeNull();
    expect(line.textContent).toContain("/two");
  });
});

describe("export (test 38)", () => {
  it("38. Copy CSV and Copy Markdown write the list; Download uses needle-pages-{host}-{date}", async () => {
    // The date in the file name is the reader's local date: a fixed one, so a run across midnight can't fail.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    const copied = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
    $("list-card").querySelector('[data-copy-fn="listCsv"]').click();
    $("list-card").querySelector('[data-copy-fn="listMd"]').click();
    await vi.waitFor(() => expect(copied).toHaveLength(2));
    expect(copied[0].split("\r\n")[0]).toBe("Page URL,Final URL,Status code,Final status code,Status,Indexable,Title,Title characters,Title problem,Same title on (pages),Description,Description characters,Description problem,Same description on (pages),H1 count,First H1,Canonical,Meta robots,X-Robots-Tag,hreflang links,Structured data types,Words in server HTML,AI answer bots allowed,AI answer bots blocked,Problems,Worst severity,Problem list");
    expect(copied[0].split("\r\n")).toHaveLength(7);
    // The host as Markdown text: "www." gets a backslash, so it isn't a link (mdText).
    expect(copied[1].split("\n")[0]).toBe(`# Pages on ${HOST.replace(/^www\./, "www\\.")}`);
    const names = [];
    URL.createObjectURL = () => "blob:list";
    URL.revokeObjectURL = () => {};
    const spy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { if (this.download) names.push(this.download); });
    $("list-download-csv").click();
    $("list-download-md").click();
    spy.mockRestore();
    vi.useRealTimers();
    expect(names).toEqual(["needle-pages-riverside-bikes.example-2027-02-01.csv", "needle-pages-riverside-bikes.example-2027-02-01.md"]);
  });
});

describe("Clear, and Compare's own Clear", () => {
  it("Compare's Clear leaves the list alone; the list's Clear empties the field, the result and what was saved", async () => {
    $("compare-mode-competitors").click();
    $("clear-compare").click();
    $("compare-mode-list").click();
    expect($("list-urls").value).toContain(`${SITE}/a`);
    expect($("list-card")).not.toBeNull();
    await vi.waitFor(async () => expect((await savedState()).urlList?.text).toContain(`${SITE}/a`));
    $("clear-list").click();
    expect($("list-urls").value).toBe("");
    expect($("list-result").innerHTML.trim()).toBe("");
    expect($("list-note").textContent).toBe("");
    await vi.waitFor(async () => expect((await savedState()).urlList?.text).toBe(""));
  });

  it("an empty list or one without addresses says so, marks the field invalid and requests nothing", async () => {
    const before = asked.length;
    $("run-list").click();
    await vi.waitFor(() => expect($("list-result").textContent).toContain("Add at least one web address."));
    expect($("list-urls").getAttribute("aria-invalid")).toBe("true");
    type("hello\nworld");
    expect($("list-urls").hasAttribute("aria-invalid")).toBe(false);
    $("run-list").click();
    await vi.waitFor(() => expect($("list-result").textContent).toContain("None of these lines is a web address."));
    expect(asked.length).toBe(before);
  });
});

describe("the review round: a run cleared or pressed twice, local redirects, and the caps", () => {
  const cells = () => [...$("list-card").querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td .tag")].map(word));

  it("a page that redirects into the local network says so, and its body is never read", async () => {
    const text = vi.fn(async () => "<title>Router</title>");
    const cancel = vi.fn(async () => {});
    server[`${SITE}/router`] = async () => ({ ok: true, status: 200, url: "http://192.168.0.1/admin", redirected: true, body: { cancel },
      headers: new Headers({ "content-type": "text/html" }), text });
    await runList(`${SITE}/a\n${SITE}/router`);
    expect(cells().map((c) => c[0])).toEqual(["OK (200)", "Redirects to a local address"]);
    expect(text).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });

  it("Clear while the list runs aborts what is in flight, draws nothing and saves nothing", async () => {
    const signals = [];
    server[`${SITE}/held`] = (signal) => { signals.push(signal); return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))); };
    type(`${SITE}/a\n${SITE}/held`);
    $("run-list").click();
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    $("clear-list").click();
    expect(signals[0].aborted).toBe(true);
    await new Promise((r) => setTimeout(r, 150));
    expect($("list-result").innerHTML.trim()).toBe("");
    const { _cache = {} } = await opened.storage.local.get("_cache");
    expect(_cache["urllist::riverside-bikes.example"]?.data?.urls).not.toEqual([`${SITE}/a`, `${SITE}/held`]);
    expect($("run-list").getAttribute("aria-disabled")).toBe("false");
  });

  it("a second press while the list runs does nothing: each address is asked for once", async () => {
    let release;
    const held = new Promise((r) => { release = r; });
    server[`${SITE}/held2`] = async () => { await held; return answer(`${SITE}/held2`, { text: page("Bike tours along the river in Riverside today", `${SITE}/held2`) }); };
    type(`${SITE}/b\n${SITE}/held2`);
    const before = asked.length;
    $("run-list").click();
    $("run-list").click();
    await vi.waitFor(() => expect(asked.slice(before)).toContain(`${SITE}/held2`));
    $("run-list").click();
    release();
    await vi.waitFor(() => expect($("list-card")).not.toBeNull());
    await new Promise((r) => setTimeout(r, 100));
    expect(asked.slice(before).filter((u) => u === `${SITE}/b`)).toHaveLength(1);
  });

  it("judges titles by their pixel width, as On-page: 65 characters that fit in 600 px are OK", async () => {
    // The harness measures 8 px a character: 520 px. By characters alone (over 60) it would be too long.
    const title = "Bike repairs, servicing and spare parts in Riverside, open daily.";
    expect(title).toHaveLength(65);
    server[`${SITE}/w65`] = { text: page(title, `${SITE}/w65`) };
    await runList(`${SITE}/w65`);
    expect(cells()[0][2]).toBe("OK");
  });

  it("reads robots.txt up to Google's 500 KiB: a rule after that is left out", async () => {
    server[`${SITE}/robots.txt`] = { text: `User-agent: *\n${"#".repeat(ROBOTS_MAX_BYTES)}\nDisallow: /\n`, type: "text/plain" };
    try {
      await runList(`${SITE}/a`);
    } finally {
      delete server[`${SITE}/robots.txt`];
    }
    expect(cells()[0][1]).toBe("Indexable");
  });

  it("stops reading a long robots.txt at 500 KiB, not at a page's 2 MiB", async () => {
    const enc = new TextEncoder();
    const chunk = enc.encode("#".repeat(64 * 1024));
    let pulled = 0;
    server[`${SITE}/robots.txt`] = async (signal, url) => ({ ...answer(url, { type: "text/plain" }), body: new ReadableStream({
      start(c) { c.enqueue(enc.encode("User-agent: *\n")); },
      pull(c) {
        if (pulled >= 3 * 1024 * 1024) { c.enqueue(enc.encode("\nDisallow: /\n")); c.close(); return; }
        pulled += chunk.byteLength;
        c.enqueue(chunk);
      } }) });
    try {
      await runList(`${SITE}/a`);
    } finally {
      delete server[`${SITE}/robots.txt`];
    }
    expect(cells()[0][1]).toBe("Indexable");
    expect(pulled).toBeLessThan(ROBOTS_MAX_BYTES + 4 * chunk.byteLength);
  });

  it("saves at most 20,000 characters of what was typed", async () => {
    type(`${SITE}/a\n${"x".repeat(25_000)}`);
    await vi.waitFor(async () => expect((await savedState()).urlList?.text).toHaveLength(20_000));
  });
});
