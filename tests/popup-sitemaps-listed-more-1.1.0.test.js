// @vitest-environment jsdom
// Review of the R-ST-1 fix (17 December 2026), P3-3 (already in 1.0.3): the Technical tab lists the first 10 robots.txt
// Sitemap lines and said nothing of the rest, so an 11th line was in the popup nowhere but in "Show robots.txt", which
// shows only the first 20,000 characters. Past 10, the list says how many more there are and where they all are.
import { it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX } from "./helpers/fix-tracker.js";

const SITE = new URL(FX.url).origin;
const LINES = Array.from({ length: 12 }, (_, i) => `${SITE}/sitemap-${i + 1}.xml`);
const ROBOTS = `User-agent: *\nDisallow:\n\n${LINES.map((l) => `Sitemap: ${l}`).join("\n")}\n`;

// One popup per test file (tests/helpers/popup-harness.js).
it("lists the first 10 Sitemap lines and says how many more the report lists", async () => {
  const pages = { ...FX.pages, [`${SITE}/robots.txt`]: { status: 200, headers: { "content-type": "text/plain" }, text: ROBOTS } };
  const inTab = (requests) => requests.map((r) => {
    const p = pages[r.url];
    return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
      : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
  });
  await loadPopup({
    activeTab: "technical",
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? inTab(args?.[0] || []) : undefined }]
  });
  const card = () => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === "robots.txt");
  await vi.waitFor(() => expect(card()?.querySelector("ul.plain-list.mono")).toBeTruthy(), { timeout: 5000 });
  const list = card().querySelector("ul.plain-list.mono");
  expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual(LINES.slice(0, 10));
  const more = list.nextElementSibling;
  expect(more.tagName).toBe("P");
  expect(more.classList.contains("muted")).toBe(true);
  expect(more.textContent).toBe("…and 2 more. The downloaded report lists them all.");
});
