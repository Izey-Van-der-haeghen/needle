// @vitest-environment jsdom
// Step 25 of 1.1.0 (N5): the preview stub's list=1 state, so the preview and the full check draw a list of 50
// pages of the demo site (review M7): long and right-to-left titles, a text that looks like markup, an error,
// a redirect and a noindex page. It opens Compare on "Many pages of one site" with the list typed, answers the
// popup's own fetch() for those pages and robots.txt, and presses "Check pages" once the audit has drawn the page.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseUrlList, checkUrlList } from "../lib/url-list.js";
import { serverOnpage } from "../lib/parse-competitor.js";
import { urlListHtml } from "../lib/views/url-list.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = readFileSync(path.join(ROOT, "dev/preview/chrome-stub.js"), "utf8");
const FILES = { "/__preview/fixtures/riverside.json": "dev/preview/fixtures/riverside.json", "/manifest.json": "manifest.json", "/_locales/en/messages.json": "_locales/en/messages.json" };
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));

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

describe("the preview stub's list=1 state", () => {
  it("types 50 addresses of the demo site, answers for them, and presses Check pages once the page is drawn", async () => {
    const before = window.fetch;
    try {
      const chrome = runStub("list=1&access=1&delay=0");
      const { popupState } = await chrome.storage.local.get("popupState");
      expect(popupState).toMatchObject({ activeTab: "compare", compareMode: "list" });
      const parsed = parseUrlList(popupState.urlList.text);
      expect(parsed.urls).toHaveLength(50);
      expect(parsed.host).toBe(new URL(FX.url).hostname);

      const texts = [];
      const statuses = [];
      for (const url of parsed.urls) {
        const r = await window.fetch(url, { credentials: "omit" });
        statuses.push(r.status);
        texts.push(await r.text());
      }
      expect(statuses.filter((s) => s === 200).length).toBeGreaterThan(40);
      expect(statuses).toContain(404);
      const all = texts.join("\n");
      // Worst-case content: right-to-left titles, a long title, text that looks like markup (escaped), noindex.
      expect(all).toMatch(/[֐-׿]/);
      expect(all).toMatch(/[؀-ۿ]/);
      expect(texts.some((t) => (t.match(/<title>([^<]*)<\/title>/)?.[1] || "").length > 150)).toBe(true);
      expect(all).toContain("&lt;img src=x&gt;");
      expect(all).toContain('<meta name="robots" content="noindex">');
      const robots = await window.fetch(`${new URL(FX.url).origin}/robots.txt`);
      expect(robots.status).toBe(200);

      // The drawn view holds the worst cases, not only the answers (review round: the full check measures what is drawn).
      const asResult = async (url) => {
        const r = await window.fetch(url, { credentials: "omit" });
        return { ok: r.ok, status: r.status, url: r.url || url, redirected: !!r.redirected, headers: { "content-type": r.headers.get("content-type") }, text: await r.text(), truncated: false };
      };
      const result = await checkUrlList(parsed.urls, {
        fetchPage: asResult, fetchRobots: (origin) => asResult(`${origin}/robots.txt`),
        parse: (h, u) => serverOnpage(h, u, DOMParser), measure: {}, pause: () => Promise.resolve()
      });
      const box = document.createElement("div");
      box.innerHTML = urlListHtml(result, { host: parsed.host });
      const drawn = box.querySelector("#list-card").textContent;
      expect(drawn).toMatch(/[\u0590-\u05FF]/);
      expect(drawn).toMatch(/[\u0600-\u06FF]/);
      // The query's "<img src=x>", as displayUrl shows a space and an "=" in a query: "<img%20src%3Dx>".
      expect(drawn).toContain("<img%20src%3Dx>");
      expect(box.querySelector("img")).toBeNull();
      // A redirect path of more than 60 characters without a space, in a Status cell.
      expect([...box.querySelectorAll("tbody td:first-of-type .tag")].some((t) => /^Redirects to \S{60,}/.test(t.textContent.replace(/^\W+/, "")))).toBe(true);

      // Check pages is pressed once the audit has drawn the page, not before, and only once.
      const btn = document.createElement("button");
      btn.id = "run-list";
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
});
