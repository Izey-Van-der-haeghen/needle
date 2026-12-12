// @vitest-environment jsdom
// Step 24 of 1.1.0 (X16, the spec's test 43): the hostile page without its BreadcrumbList block (as the
// spec asks; the attempt in its @type hides it from Needle anyway), so Worth adding suggests BreadcrumbList
// and Article and both starters draw the attempt from the H1, the trail and
// the byline (tests/helpers/boxes/schema-starter.js). No element is made from it; it shows as text in each
// starter's block, and the copied block writes its "<" as \u003c, so pasted into a page it can't end the
// script element or open another. (tests/popup-hostile-page.test.js visits the box with the rest.)
import { it, expect, vi, afterAll } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, hostileReport, injected, MARK, BOX_REGISTRATIONS, REPORT_PART_REGISTRATIONS } from "./helpers/hostile-page.js";

afterAll(() => vi.unstubAllGlobals());

it("draws hostile page text in the starters as text, and copies it with < escaped", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  const options = hostileOptions();
  options.onpage.schema = options.onpage.schema.filter((s) => !/BreadcrumbList/.test(JSON.stringify(s.raw?.["@type"])));
  await loadPopup(options);
  const copied = [];
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
  await vi.waitFor(() => expect(document.querySelectorAll("#schema-starters details.starter")).toHaveLength(2), { timeout: 3000 });
  document.querySelectorAll("#schema-card, #schema-card details").forEach((d) => { d.open = true; });

  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  const starters = [...document.querySelectorAll("#schema-starters details.starter")];
  expect(starters.map((d) => d.dataset.suggestion)).toEqual(["BreadcrumbList", "Article"]);
  for (const d of starters) {
    expect(d.querySelector("pre.code").textContent, d.dataset.suggestion).toContain(MARK);
    expect(d.querySelector("h4 + ul").textContent, d.dataset.suggestion).toContain(MARK);
  }

  for (const d of starters) {
    d.querySelector("button.copy-btn").click();
    await vi.waitFor(() => expect(copied).toHaveLength(starters.indexOf(d) + 1));
    const text = copied.at(-1);
    expect(text).toContain(MARK);
    // Two "<" only: the script element's own start and end tags.
    expect(text.split("<").length - 1).toBe(2);
    expect(text.split("\\u003c").length - 1).toBeGreaterThan(0);
  }
});

// The page also published a starter with its placeholders left in, the attempt after "REPLACE:" and in a key
// and the types (tests/helpers/boxes/schema-starter.js), so schema-placeholder fires with page text in its
// examples: in Fix this first, in the card's issue list and in the report, they show as text.
it("draws schema-placeholder's examples as text, in Fix this first and in the Structured data card", async () => {
  const item = () => document.querySelector('#findings-slot details[data-fid="schema-placeholder"]')?.closest("li.finding");
  if (!item()) document.getElementById("findings-more")?.click();
  await vi.waitFor(() => expect(item()).toBeTruthy(), { timeout: 3000 });
  item().querySelectorAll("details").forEach((d) => { d.open = true; });
  expect(item().textContent).toContain(`still says "REPLACE: `);
  expect(item().textContent).toContain(MARK);
  const issues = [...document.querySelectorAll("#schema-card details.sub:not(.starter) li")].filter((li) => li.textContent.includes("still says"));
  expect(issues.length).toBeGreaterThanOrEqual(3);
  expect(issues.every((li) => li.textContent.includes(MARK) && li.querySelector(".tag")?.textContent.includes("placeholder"))).toBe(true);
  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
});

it("draws schema-placeholder's examples as text in the HTML report", async () => {
  // Without report-parts/crawler-view.js, whose report input sets the page's schema to a list of its own.
  const regs = [...BOX_REGISTRATIONS.map((r) => ({ ...r, file: `boxes/${r.file}` })),
    ...REPORT_PART_REGISTRATIONS.filter((r) => r.file !== "crawler-view.js").map((r) => ({ ...r, file: `report-parts/${r.file}` }))];
  const doc = await hostileReport(regs);
  expect(doc.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)).toHaveLength(0);
  const finding = [...doc.querySelectorAll("li, details, section")].find((el) => el.textContent.includes("starter placeholder") && el.textContent.includes(`still says "REPLACE: `));
  expect(finding).toBeTruthy();
  expect(finding.textContent).toContain(MARK);
});
