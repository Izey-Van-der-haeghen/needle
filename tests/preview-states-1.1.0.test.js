// @vitest-environment jsdom
// Step 2 of 1.1.0: the preview stub's states for the new views (PLAN 2.7): fx=1, a11y=1, vitals=1,
// starters=1, filter=quick, release=1 and list=1. The full check draws each in a view of its own; a
// misspelt state would draw the plain demo and check nothing new, so the stub refuses a parameter it
// doesn't know.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };

/** Run the stub as serve.js serves it, at popup.html?query; its synchronous requests read the repo's files. */
function runStub(query) {
  history.replaceState(null, "", `/popup.html?${query}`);
  window.XMLHttpRequest = class {
    open(_method, url) { this.url = url; }
    send() {
      const file = FILES[this.url];
      this.status = file ? 200 : 404;
      this.responseText = file ? readFileSync(path.join(ROOT, file), "utf8") : "";
    }
  };
  delete window.chrome;
  (0, eval)(STUB);
  return window.chrome;
}
afterEach(() => { document.body.innerHTML = ""; });

describe("the preview stub's states for the 1.1.0 views", () => {
  // filter=quick is the last test's: its stub waits for the filter button, and a second stub waiting
  // in the same document would press it too. release=1 and missing=1 have a test of their own for the same reason.
  it("knows each of the seven states and the existing parameters", () => {
    for (const q of ["fx=1", "a11y=1", "vitals=1", "starters=1", "list=1",
      "theme=dark&access=1&panel=1&welcome=1&whatsnew=1&delay=0&tab=ai"]) {
      expect(runStub(q)?.runtime?.id, q).toBe("needle-preview");
    }
  });

  it("refuses a parameter it doesn't know, naming it", () => {
    expect(() => runStub("theme=light&fixes=1")).toThrow(/"fixes"/);
  });

  it("no two parameters it knows are one letter apart, so a slip of one letter is refused, not taken for the other", () => {
    let known = [];
    try { runStub("zz=1"); } catch (e) { known = e.message.match(/Known: (.*)$/)?.[1].split(", ") ?? []; }
    expect(known).toContain("theme");
    expect(known).toContain("list");
    /** Whether a becomes b by one letter changed, added or taken away. */
    const oneApart = (a, b) => {
      if (Math.abs(a.length - b.length) > 1 || a === b) return false;
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      return a.slice(i + (a.length >= b.length ? 1 : 0)) === b.slice(i + (b.length >= a.length ? 1 : 0));
    };
    const close = known.flatMap((a, i) => known.slice(i + 1).filter((b) => oneApart(a, b)).map((b) => `${a}/${b}`));
    expect(close).toEqual([]);
  });

  it("skip=1 opens the Links card once the popup draws it, so the Tab walk reaches its skip button (step 3)", async () => {
    expect(runStub("skip=1&delay=0")?.runtime?.id).toBe("needle-preview");
    const card = document.createElement("details");
    card.id = "links-card";
    document.body.append(card);
    await new Promise((r) => setTimeout(r, 0));
    expect(card.open).toBe(true);
    // Drawn again: left as the reader leaves it.
    card.open = false;
    const again = card.cloneNode(true);
    card.replaceWith(again);
    await new Promise((r) => setTimeout(r, 0));
    expect(again.open).toBe(false);
  });

  it("release=1 opens Compare's release check with a staging host, answers for staging, and presses Run once the page is drawn (step 23)", async () => {
    const before = window.fetch;
    try {
      const chrome = runStub("release=1&access=1&delay=0");
      const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
      const live = new URL(FX.url);
      const staging = "https://staging.riverside-bikes.example";
      // Saved as a reader leaves it: Compare, "This page on another host", the staging host typed.
      expect((await chrome.storage.local.get("popupState")).popupState).toMatchObject({
        activeTab: "compare", compareMode: "release", release: { role: "live", host: "staging.riverside-bikes.example" }
      });
      // Live's page, read in the tab, links to staging once: a problem on live.
      const fetchInTab = async (url) => (await chrome.scripting.executeScript({ func: function pageFetchAll() {}, args: [[{ url }]] }))[0].result[0];
      expect((await fetchInTab(FX.url)).text.match(new RegExp(`href="${staging}/`, "g"))).toHaveLength(1);
      // Staging, through the extension's fetch(): the demo page on its own addresses, noindex, another H1.
      const page = await window.fetch(`${staging}${live.pathname}`, { credentials: "omit" });
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain('<meta name="robots" content="noindex">');
      expect(html).toContain("<h1>Bike repairs in Riverside</h1>");
      expect(html).not.toContain(live.origin);
      const robots = await window.fetch(`${staging}/robots.txt`);
      expect([robots.status, robots.headers.get("content-type"), await robots.text()]).toEqual([200, "text/plain", "User-agent: *\nDisallow: /\n"]);
      expect((await window.fetch(`${staging}/other/`)).status).toBe(404);

      // Run is pressed once the audit has drawn the page, not before, and only once.
      const btn = document.createElement("button");
      btn.id = "run-release";
      let pressed = 0;
      btn.addEventListener("click", () => pressed++);
      document.body.append(btn);
      await new Promise((r) => setTimeout(r, 0));
      expect(pressed).toBe(0);
      const slot = document.createElement("div");
      slot.id = "verdict-slot";
      document.body.append(slot);
      await new Promise((r) => setTimeout(r, 0));
      expect(pressed).toBe(1);
      slot.replaceWith(slot.cloneNode(true));
      await new Promise((r) => setTimeout(r, 0));
      expect(pressed).toBe(1);
    } finally {
      window.fetch = before;
    }
  });

  it("missing=1 opens the Technical tab, redirects a made-up address to the home page, and presses the check once it is drawn (step 12)", async () => {
    const chrome = runStub("missing=1&delay=0");
    const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
    const origin = new URL(FX.url).origin;
    expect((await chrome.storage.local.get("popupState")).popupState).toMatchObject({ activeTab: "technical" });
    const fetchInTab = async (url) => (await chrome.scripting.executeScript({ func: function pageFetchAll() {}, args: [[{ url }]] }))[0].result[0];
    // The made-up address ends on the home page with 200: the soft 404 the card warns about.
    expect(await fetchInTab(`${origin}/needle-404-check-0123456789ab`)).toMatchObject({ ok: true, status: 200, url: `${origin}/`, redirected: true });
    // Every other unknown address still answers 404, and the demo page is itself.
    expect((await fetchInTab(`${origin}/other/`)).status).toBe(404);
    expect(await fetchInTab(FX.url)).toMatchObject({ status: 200, url: FX.url, redirected: false });

    // Pressed once, when the popup draws the button; not again when the Technical tab is drawn again.
    const btn = document.createElement("button");
    btn.id = "missing-page-check";
    let pressed = 0;
    btn.addEventListener("click", () => pressed++);
    document.body.append(btn);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toBe(1);
    const again = btn.cloneNode(true);
    again.addEventListener("click", () => pressed++);
    btn.replaceWith(again);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toBe(1);
  });

  it("robots=1 opens the Technical tab, and once robots.txt's Try a change is drawn opens it, allows GPTBot, adds a path and tests (step 6)", async () => {
    const chrome = runStub("robots=1&delay=0");
    expect((await chrome.storage.local.get("popupState")).popupState).toMatchObject({ activeTab: "technical" });
    const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
    const live = FX.pages[`${new URL(FX.url).origin}/robots.txt`].text;
    // The demo file blocks GPTBot: the edit allows it, so the test has a change to show.
    expect(live).toContain("User-agent: GPTBot\nDisallow: /");
    const pressed = [];
    const typed = [];
    const make = (tag, id) => { const el = document.createElement(tag); el.id = id; return el; };
    const btn = make("button", "robots-try");
    const text = make("textarea", "robots-try-text");
    const paths = make("textarea", "robots-try-paths");
    const run = make("button", "robots-try-run");
    // As popup.js does: "Try a change" fills the editor with the live file and the page's path.
    btn.addEventListener("click", () => { pressed.push("try"); text.value = live; paths.value = new URL(FX.url).pathname; });
    run.addEventListener("click", () => pressed.push("run"));
    for (const f of [text, paths]) f.addEventListener("input", () => typed.push(f.id));
    document.body.append(btn, text, paths, run);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toEqual(["try", "run"]);
    expect(text.value).toBe(live.replace("User-agent: GPTBot\nDisallow: /", "User-agent: GPTBot\nAllow: /"));
    expect(paths.value).toBe(`${new URL(FX.url).pathname}\n/checkout/`);
    expect(typed).toEqual(["robots-try-text", "robots-try-paths"]);
    // Drawn again: left as the reader leaves it.
    btn.replaceWith(btn.cloneNode(true));
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toEqual(["try", "run"]);
  });

  it("robots=worst also tests a 300-letter right-to-left rule with no place to break, a cut path and a refused line (step 6)", async () => {
    runStub("robots=worst&delay=0");
    const live = "User-agent: *\nDisallow: /checkout/\n\nUser-agent: GPTBot\nDisallow: /\n";
    const page = "https://www.example.be/nl/caf%C3%A9?q=1";
    const make = (tag, id) => { const el = document.createElement(tag); el.id = id; return el; };
    const btn = make("button", "robots-try");
    const text = make("textarea", "robots-try-text");
    const paths = make("textarea", "robots-try-paths");
    const run = make("button", "robots-try-run");
    let ran = 0;
    btn.addEventListener("click", () => { text.value = live; paths.value = new URL(page).pathname + new URL(page).search; });
    run.addEventListener("click", () => { ran += 1; });
    document.body.append(btn, text, paths, run);
    await new Promise((r) => setTimeout(r, 0));
    expect(ran).toBe(1);
    const rtl = "\u0627\u0644\u0628\u062d\u062b".repeat(60);
    expect([...rtl]).toHaveLength(300);
    expect(text.value).toBe(`${live.replace("User-agent: GPTBot\nDisallow: /", "User-agent: GPTBot\nAllow: /")}\nUser-agent: Googlebot\nDisallow: /${rtl}\n`);
    // What the tester reads from the paths field: four paths, one of them cut, and a note quoting the refused line.
    const { parseTestPaths, TESTER_PATH_MAX } = await import("../lib/robots-tester.js");
    const { isAllowedByRobots } = await import("../lib/robots.js");
    const read = parseTestPaths(paths.value, page);
    expect(read.paths.map((p) => [p.path.length, p.cut])).toEqual([[17, false], [10, false], [1 + 300 * 6, false], [TESTER_PATH_MAX, true]]);
    expect(read.notes).toEqual([`Line 5: "ftp://files.example/${"a".repeat(79)}…" isn't a path or a web address.`]);
    // The long rule decides for the path it was written for, so the result's table shows it.
    expect(isAllowedByRobots(text.value, read.paths[2].path, "Googlebot")).toEqual({ allowed: false, rule: `Disallow: /${rtl}` });
  });

  it("filter=quick presses Fix this first's Quick wins filter once the popup draws it", async () => {
    runStub("filter=quick&delay=0");
    const btn = document.createElement("button");
    btn.id = "filter-findings-quick";
    let pressed = 0;
    btn.addEventListener("click", () => pressed++);
    document.body.append(btn);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toBe(1);
    // Drawn again (a redraw keeps the filter): not pressed a second time.
    const again = btn.cloneNode(true);
    again.addEventListener("click", () => pressed++);
    btn.replaceWith(again);
    await new Promise((r) => setTimeout(r, 0));
    expect(pressed).toBe(1);
  });
});
