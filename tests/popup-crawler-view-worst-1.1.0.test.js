// @vitest-environment jsdom
// Step 7 of 1.1.0: the crawler card with worst-case content, in the dark theme. The content is built here,
// like the full check's (dev/check/fixtures/worst.json, which is local and not in git, so CI can't read it):
// a server HTML of half a megabyte with 2,000 links with long texts, IDN addresses and right-to-left text,
// and a page in the tab whose script adds 25 more links, headings in Arabic, Hebrew and Japanese, and a
// JSON-LD type; the page after JavaScript has millions of words. The popup reads the server HTML once, times
// it, and keeps the view with the server check in the cache; the card stays within its caps and every id in
// the popup stays unique.
import { it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { cacheKey, pageId } from "../lib/cache.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEMO = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const HOST = "https://www.xn--fietsenhrstel-brssel-i2b04b.example";
const LINK_TEXT = "Lees meer over onze volledige onderhoudsbeurt voor elektrische bakfietsen met garantie ";
const linkHref = (i) => `${HOST}/nl/product/${i}/v%C3%A9lo-%D8%AF%D8%B1%D8%A7%D8%AC%D8%A9-${i}/`;
const SERVER_HEADINGS = [
  { level: 2, text: `Onderhoudsbeurten${"EnHerstellingen".repeat(15)}` },
  { level: 3, text: "Coöperatieve Vereniging voor Fietsherstel en Duurzame Mobiliteit Groot-Brussel, Halle-Vilvoorde en Leuven CV en Omstreke" }
];
// What a script adds: an Arabic H1, a Hebrew H2 and a Japanese H5.
const ADDED_HEADINGS = [
  { level: 1, text: "اتصل بنا الآن للحصول على إصلاح دراجتك في نفس اليوم مع ضمان كامل على جميع القطع!" },
  { level: 2, text: "שאלות נפוצות על תיקון אופניים" },
  { level: 5, text: "修理にはどれくらい時間がかかりますか？".repeat(3) }
];
const SERVER_LINKS = 2000;
const ADDED_LINKS = 25;
const ld = (type) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": type, name: "Fietsherstel" })}</script>`;
const SERVER_HTML = `<!DOCTYPE html><html lang="nl-BE"><head><meta charset="utf-8"><title>Fietsherstel</title>${ld("BikeStore")}${ld("WebPage")}</head>
<body><main>${SERVER_HEADINGS.map((h) => `<h${h.level}>${h.text}</h${h.level}>`).join("")}
<p>${"Laat uw fiets herstellen in onze werkplaats: lekke banden terwijl u wacht, volledige onderhoudsbeurten. ".repeat(300)}</p>
${Array.from({ length: SERVER_LINKS }, (_, i) => `<a href="${linkHref(i)}">${LINK_TEXT.repeat(1 + (i % 2))}</a>`).join("\n")}</main></body></html>`;

const link = (i, href, text) => ({ index: i, href, text, internal: true, external: false, nofollow: false, ugc: false, sponsored: false, broken: false, context: "main" });
const details = [
  ...Array.from({ length: SERVER_LINKS }, (_, i) => link(i, linkHref(i), LINK_TEXT.repeat(1 + (i % 2)).trim().slice(0, 100))),
  ...Array.from({ length: ADDED_LINKS }, (_, i) => link(SERVER_LINKS + i, `${HOST}/nl/alleen-na-javascript/${i}/?ref=%E2%9C%93`, `مقارنة الأسعار ${i}`))
];
const ONPAGE = {
  url: DEMO.url,
  // content.js keeps 200 characters of a heading, as the server view does.
  headings: [...ADDED_HEADINGS.slice(0, 1), ...SERVER_HEADINGS, ...ADDED_HEADINGS.slice(1)].map((h) => ({ ...h, text: [...h.text].slice(0, 200).join(""), hidden: false })),
  links: { internal: details.length, external: 0, nofollow: 0, broken: 0, total: details.length,
    byContext: { header: 0, nav: 0, breadcrumb: 0, main: details.length, sidebar: 0, footer: 0, other: 0 }, details },
  schema: ["BikeStore", "WebPage", "Service"].map((type) => ({ type, raw: { "@type": type } }))
};
const RENDERED = { htmlLen: 9876543, wordCount: 4812345, headings: 5, links: details.length, schema: 3 };

// The harness's tab is the demo page: its server answers with the worst case's HTML.
const pageFetchAll = (requests) => (requests || []).map((r) => {
  if (r.url === DEMO.url) return { ok: true, status: 200, url: r.url, redirected: false, headers: { "content-type": "text/html; charset=utf-8" }, text: SERVER_HTML, truncated: false, ms: 40 };
  const p = DEMO.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const $ = (id) => document.getElementById(id);

// Shared runners can be ten times slower than a laptop on jsdom popup tests (vitest.config.js): the waits
// and the test's own limit only catch a hang.
it("draws the worst case within its caps, in the dark theme, and keeps the timed view with the server check", async () => {
  expect(SERVER_HTML.length).toBeGreaterThan(500000);
  const popup = await loadPopup({
    activeTab: "technical", sync: { theme: "dark" }, onpage: ONPAGE,
    tabHandlers: { GET_RENDERED: () => RENDERED },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  expect(document.documentElement.dataset.theme).toBe("dark");
  await vi.waitFor(() => expect($("crawler-card")).not.toBeNull(), { timeout: 30000 });

  const card = $("crawler-card");
  // Every fold is drawn: 3 headings, the first 20 of 25 links with how many more, and the type.
  expect(card.querySelectorAll("#cv-headings button.locate")).toHaveLength(3);
  expect(card.querySelectorAll("#cv-links button.locate")).toHaveLength(20);
  expect(card.querySelector("#cv-links").textContent).toContain(`…and ${ADDED_LINKS - 20} more`);
  expect(card.querySelector("#cv-links summary").textContent).toBe(`Links only after JavaScript (${ADDED_LINKS}, ${ADDED_LINKS} internal)`);
  expect($("cv-show-links").textContent).toBe(`Show ${ADDED_LINKS} on page`);
  expect(card.querySelector("#cv-types .mono").textContent).toBe("Service");
  expect([...card.querySelector('pre[aria-label="Server HTML as text"]').textContent].length).toBeLessThanOrEqual(20000);
  expect(card.querySelector("#cv-text").textContent).toContain("First 20,000 characters.");
  // Page text goes in <bdi>, so Arabic and Hebrew headings and link texts keep their own direction.
  for (const t of card.querySelectorAll('#cv-headings [id$="-text"], #cv-links .item-title')) expect(t.querySelector("bdi"), t.id).not.toBeNull();
  const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);

  // Cached with the server check: the view, its parse time, and never the HTML itself.
  const key = cacheKey("technical", pageId(DEMO.url));
  await vi.waitFor(async () => expect((await popup.storage.local.get("_cache"))._cache?.[key]?.data?.raw?.view).toBeTruthy(), { timeout: 30000 });
  const saved = (await popup.storage.local.get("_cache"))._cache[key].data;
  expect(saved.html).toBeUndefined();
  expect(saved.raw.view.parseMs).toEqual(expect.any(Number));
  expect(saved.raw.view.linkCount).toBe(SERVER_LINKS);
  expect(saved.raw.view.linkKeys).toHaveLength(SERVER_LINKS);
}, 60000);
