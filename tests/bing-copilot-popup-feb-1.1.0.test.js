// @vitest-environment jsdom
// Step 0 of 1.1.0 in the real popup on 1 February 2027 (tests/bing-copilot-popup-1.1.0.test.js has 2 March;
// one popup per file). The Technical tab's Microsoft Copilot row reads the site's robots.txt, as Fix this
// first does: with Bing's __usage_ai-training group, Bing ignores noarchive on the whole site. And "Is this
// page in the sitemap?" never asks for a local-network address, even one written without a scheme, which
// fetch() in the tab would resolve against the page.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { analyzeTechnical } from "../lib/technical.js";
import { cacheKey, pageId } from "../lib/cache.js";
import { isLocalUrl } from "../lib/url-safety.js";

// A path, not a URL object: in a jsdom test the global URL is jsdom's, which node:fs refuses.
const FX = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../dev/preview/fixtures/riverside.json"), "utf8"));

/** The demo site's server answers, as lib/page-fetch.js reports them; asked holds each address as fetch() reads it. */
const asked = [];
const answer = (requests) => requests.map((r) => {
  const url = new URL(r.url, FX.url).href;
  asked.push(url);
  const p = FX.pages[url];
  return p ? { ok: p.status < 400, status: p.status, url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
    : { ok: false, status: 404, url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
});

afterAll(() => vi.useRealTimers());

it("on 1 February 2027: the Copilot row reads robots.txt, and the sitemap check stays off the local network", async () => {
  // Only Date is faked: the popup's own timers run as usual.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 1, 1, 12));
  const technical = await analyzeTechnical(FX.url, async (reqs) => answer(reqs));
  technical.headers["x-robots-tag"] = "noarchive";
  technical.robotsTxt.text += "\nUser-agent: __usage_ai-training\nDisallow: /\n";
  technical.robotsTxt.sitemaps = ["//192.168.1.1/s.xml"];
  await loadPopup({
    activeTab: "technical",
    local: { _cache: { [cacheKey("technical", pageId(FX.url))]: { data: technical, ts: Date.now() } } },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? answer(args?.[0] || []) : undefined }]
  });

  const card = (title) => [...document.querySelectorAll("#panel-technical .card")].find((c) => c.querySelector("h2")?.textContent === title);
  const rowOf = (c, label) => [...c.querySelectorAll(".row")].find((r) => r.querySelector(".k")?.textContent === label);
  await vi.waitFor(() => expect(card("Snippet and AI controls")).toBeTruthy(), { timeout: 3000 });

  // The site has Bing's training group, so noarchive no longer counts: no hedged "may be left out".
  const copilot = rowOf(card("Snippet and AI controls"), "Microsoft Copilot");
  expect(copilot).toBeTruthy();
  expect(copilot.textContent).toContain("Bing ignores noarchive and nocache once it finds ai-grounding or ai-training rules on a site. This site's robots.txt has an ai-training group (__usage_ai-training).");
  expect(copilot.textContent).not.toContain("left out of answers");

  // Fix this first says the same.
  document.getElementById("findings-more")?.click();
  await vi.waitFor(() => expect(document.querySelector('[data-fid="copilot-legacy"]')).toBeTruthy(), { timeout: 3000 });
  expect(document.querySelector('[data-fid="copilot-noarchive"]')).toBeNull();

  // The sitemap robots.txt names is on the local network: not requested, and the hint says why.
  const before = asked.length;
  document.getElementById("sitemap-check").click();
  await vi.waitFor(() => expect(document.getElementById("sitemap-result").textContent).toContain("could not read the sitemap"), { timeout: 3000 });
  expect(document.getElementById("sitemap-result").textContent).toContain("The sitemap is on your local network, which search engines can't reach.");
  expect(asked.slice(before).filter((u) => isLocalUrl(u))).toEqual([]);
  expect(asked.filter((u) => isLocalUrl(u))).toEqual([]);
});
