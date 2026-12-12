// @vitest-environment jsdom
// Step 12 of 1.1.0 (X19): the result of "Check how a missing page answers" (lib/views/missing-page.js), in the
// Technical tab's Server answer card and in the report's server answer table (REPORT_PARTS.missingPageRows).
// The headline is a word with its symbol, said once by the popup (tests/popup-announce-missing-page-1.1.0.test.js);
// where a redirect ended comes from the site, so it is cut and escaped.
import { describe, it, expect } from "vitest";
import { missingPageHtml, missingPageReportRows } from "../lib/views/missing-page.js";
import { classifyMissingPage } from "../lib/missing-page.js";
import { REPORT_PARTS } from "../lib/export.js";
import { hostileReport, MARK } from "./helpers/hostile-page.js";

const PROBE = "https://www.example.be/needle-404-check-0123456789ab";
const AT = new Date(2026, 11, 12, 14, 5).getTime();
const PAYLOAD = `"'><img src=x onerror=1 data-needle-xss>`;
/** The payload in an address as the browser gives it (a space as %20), and as Needle shows it. */
const IN_URL = PAYLOAD.replaceAll(" ", "%20");
const result = (r) => ({ ...classifyMissingPage(r, { probeUrl: PROBE, pageRaw: { wordCount: 600 }, now: AT }), probeUrl: PROBE, at: AT });
const ans = (status, url = PROBE) => ({ ok: status < 300, status, url, redirected: url !== PROBE, headers: {}, text: "<p>Not found</p>" });
const box = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d; };
/** Text as a screen reader gets it: without the aria-hidden symbols, spaces collapsed. */
const words = (el) => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };

describe("missingPageHtml: the card's result", () => {
  it("the headline first, as a word with its symbol; then the request and the answer, the hint, and the address Needle made up", () => {
    const el = box(missingPageHtml(result(ans(200, "https://www.example.be/"))));
    const first = el.firstElementChild;
    expect(first.tagName).toBe("P");
    expect(first.querySelector(".tag.bad .tag-sym").textContent).toBe("✗");
    expect(words(first)).toBe("Missing pages redirect to the home page (soft 404)");
    expect([...el.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["You request", "You get"]);
    expect([...el.querySelectorAll("thead th")].every((th) => th.getAttribute("scope") === "col")).toBe(true);
    const cells = [...el.querySelectorAll("tbody td")].map((td) => td.textContent.replace(/\s+/g, " ").trim());
    expect(cells).toEqual([PROBE, "https://www.example.be/ HTTP 200"]);
    expect(el.querySelector(".hint").textContent).toBe("Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.");
    expect(el.lastElementChild.textContent).toBe("Needle asked for /needle-404-check-0123456789ab, an address that can't exist. The site's logs may show it; the name says it was Needle.");
    expect(el.lastElementChild.classList.contains("muted")).toBe(true);
  });

  it("an answer without a redirect gives the status only; a good one has no hint", () => {
    const el = box(missingPageHtml(result(ans(404))));
    expect(words(el.firstElementChild)).toBe("Missing pages answer 404, as they should");
    expect(el.querySelector(".tag.good .tag-sym").textContent).toBe("✓");
    expect(el.querySelectorAll("tbody td")[1].textContent.trim()).toBe("HTTP 404");
    expect(el.querySelector(".hint")).toBeNull();
  });

  it("no answer: the reason in the answer's cell", () => {
    const el = box(missingPageHtml(result({ ok: false, status: 0, url: PROBE, error: "Timed out" })));
    expect(words(el.firstElementChild)).toBe("No answer: Timed out");
    expect(el.querySelectorAll("tbody td")[1].textContent.trim()).toBe("no answer");
  });

  it("a redirect Needle may not follow offers access to websites, and pressing it runs the check again", () => {
    const el = box(missingPageHtml(result({ ok: false, status: 0, url: PROBE, error: "Could not connect", opaqueRedirect: true })));
    const allow = el.querySelector("button[data-grant]");
    expect(allow.textContent).toBe("Allow access to websites");
    expect(allow.dataset).toMatchObject({ grant: "all-sites", retry: "missing-page-check" });
    expect(allow.type).toBe("button");
    // The headline says it redirects, so the answer's cell says so too, not "no answer".
    expect(el.querySelectorAll("tbody td")[1].textContent.trim()).toBe("a redirect");
  });

  it("a redirect into the local network: the answer's cell says where it went, without the address", () => {
    const el = box(missingPageHtml(result({ ok: false, status: 0, url: PROBE, error: "redirected to a local-network address, not read", refused: "redirect" })));
    expect(words(el.firstElementChild)).toBe("Missing pages redirect to a local-network address");
    expect(el.querySelectorAll("tbody td")[1].textContent.trim()).toBe("a redirect to a local-network address");
  });

  it("when no request was made, it doesn't say Needle asked for anything", () => {
    const failed = { verdict: "no-answer", kind: "neutral", headline: "Needle could not make the request", hint: "The page didn't answer. Reload it, then try again.", status: 0, finalUrl: PROBE, redirected: false, requested: false, probeUrl: PROBE, at: AT };
    const el = box(missingPageHtml(failed));
    expect(words(el.firstElementChild)).toBe("Needle could not make the request");
    expect(el.querySelector("table")).toBeNull();
    expect(el.textContent).not.toContain("Needle asked for");
  });

  it("where the site sent Needle is text, cut to 300 characters, and may break anywhere", () => {
    const el = box(missingPageHtml(result(ans(200, `https://www.example.be/zoeken/?q=${IN_URL}${"a".repeat(2000)}`))));
    expect(el.querySelectorAll("[data-needle-xss], img")).toHaveLength(0);
    const cell = el.querySelectorAll("tbody td")[1];
    expect(cell.classList.contains("wrap-anywhere")).toBe(true);
    const url = cell.querySelector(".mono").textContent;
    expect([...url].length).toBeLessThanOrEqual(300);
    expect(url.endsWith("…")).toBe(true);
    expect(url).toContain(IN_URL);
  });

  it("nothing for no result", () => {
    expect(missingPageHtml(null)).toBe("");
  });
});

describe("the report: one row in the server answer's table, only when the check ran", () => {
  const helpers = { esc: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), tag: (t, k) => `<span class="tag ${k}">${t}</span>`, kvTable: () => "" };

  it("is the report's missingPageRows part", () => {
    expect(REPORT_PARTS.missingPageRows).toBe(missingPageReportRows);
  });

  it("is empty until the check ran", () => {
    expect(missingPageReportRows({ missingPage: null }, helpers)).toEqual([]);
    expect(missingPageReportRows({}, helpers)).toEqual([]);
  });

  it("gives the headline, what Needle asked and got, the hint and when it was checked, all escaped", () => {
    // A tracking parameter keeps the home page the home page.
    const rows = missingPageReportRows({ missingPage: result(ans(200, `https://www.example.be/?utm_source=${IN_URL}`)) }, helpers);
    expect(rows).toHaveLength(1);
    const [label, value] = rows[0];
    expect(label).toBe("Missing pages");
    const el = box(value);
    expect(el.querySelectorAll("[data-needle-xss], img")).toHaveLength(0);
    expect(el.querySelector(".tag.bad").textContent).toBe("Missing pages redirect to the home page (soft 404)");
    expect(el.textContent).toContain(`Needle asked for ${PROBE} and got https://www.example.be/?utm_source=${IN_URL} (HTTP 200).`);
    expect(el.textContent).toContain("Google treats redirects of missing pages to an unrelated page, such as the home page, as soft 404s.");
    expect(el.textContent).toContain(`Checked on ${new Date(AT).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}.`);
  });

  it("when no request was made, the report doesn't say Needle asked for anything either", () => {
    const failed = { verdict: "no-answer", kind: "neutral", headline: "Needle could not make the request", hint: "The page didn't answer. Reload it, then try again.", status: 0, finalUrl: PROBE, redirected: false, requested: false, probeUrl: PROBE, at: AT };
    const [[, value]] = missingPageReportRows({ missingPage: failed }, helpers);
    const el = box(value);
    expect(el.querySelector(".tag").textContent).toBe("Needle could not make the request");
    expect(el.textContent).toContain("The page didn't answer. Reload it, then try again.");
    expect(el.textContent).not.toContain("Needle asked for");
  });

  it("in the hostile report, the row is there and shows where the site sent Needle as text (tests/helpers/report-parts/missing-page.js)", async () => {
    const doc = await hostileReport();
    const th = [...doc.querySelectorAll("#technical th")].find((h) => h.textContent === "Missing pages");
    const row = th?.nextElementSibling;
    expect(row?.textContent).toContain(MARK);
    expect(row?.textContent).toContain(`"'><b/${MARK}>`);
    expect(row.querySelectorAll(`[${MARK}], b`)).toHaveLength(0);
  });
});
