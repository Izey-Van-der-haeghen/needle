// @vitest-environment jsdom
// Step 18 of 1.1.0, X2: what a screen reader hears when a Fix this first filter is pressed. Focus stays on
// the button, which says its own count ("Quick wins 0"); the line under it that matters is new content
// the reader didn't move to: what the filter hides that is high or critical, or that it leaves nothing
// (WCAG 4.1.3). So that line, and only that line, is said, in the words the screen shows. A filter that
// leaves nothing with a place on the page also takes the page's marks away, since its "Show all on page"
// button goes with it.
//
// The demo page here has 4 findings: no viewport (high) and two a developer fixes (one of them, two
// links with an empty href, has "Show 2 on page"), and little main content (the writer's, but not a quick
// edit).
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait, said } from "./helpers/announce.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const onpage = {
  viewport: "", title: "Bike repairs and servicing in Riverside | Riverside Bikes",
  description: "Puncture repairs while you wait and full services by trained mechanics, every day of the week.",
  headings: FX.onpage.headings.map((h) => ({ ...h, level: h.level === 4 ? 3 : h.level })),
  images: FX.onpage.images.map((i) => ({ ...i, altMissing: false, alt: i.alt || "Workshop", bytes: Math.min(i.bytes || 0, 50000) })),
  links: { ...FX.onpage.links, total: 14, broken: 2, details: [...FX.onpage.links.details, { ...FX.onpage.links.details.find((l) => l.broken), index: 13, text: "More" }] }
};

const $ = (id) => document.getElementById(id);
let harness;
const heard = [];
beforeAll(async () => {
  harness = await loadPopup({ onpage, tabHandlers: { HIGHLIGHT_ISSUES: ({ items }) => ({ shown: items.length, hidden: 0, missing: 0 }), UNHIGHLIGHT_ISSUES: () => ({ ok: true }) } });
  await wait(/^Page analysed/);
  new MutationObserver(() => { if (said()) heard.push(said()); }).observe($("sr-status"), { childList: true, characterData: true, subtree: true });
});
const press = (id) => { $(id).focus(); $(id).click(); };
/** The lines under the filters: the hint, then what the filter hides or that it leaves nothing. */
const lines = () => ["findings-filter-hint", "findings-filter-note"].map((id) => $(id)).filter(Boolean).map((p) => p.textContent);

describe("a filter says what it hides, or that it leaves nothing", () => {
  it("the page's findings", () => {
    expect([...$("findings-slot").querySelectorAll(".finding-title")].map((el) => el.id)).toEqual(["ft-viewport", "ft-img-lazy-top", "ft-thin", "ft-link-empty"]);
    expect([...$("findings-slot").querySelectorAll('[role="group"] button')].map((b) => b.textContent)).toEqual(["All 4", "What I can fix myself 1", "Quick wins 0"]);
  });

  it("What I can fix myself hides the high finding: the line under the filter is said, without the symbol", async () => {
    heard.length = 0;
    press("filter-findings-self");
    expect(lines()[1]).toBe("Hidden by this filter: ✗1 high. Show all findings");
    await wait("Hidden by this filter: 1 high.");
    expect(document.activeElement).toBe($("filter-findings-self"));
  });

  it("Quick wins leaves nothing: that is said", async () => {
    press("filter-findings-quick");
    expect(lines()[1]).toBe("None of the 4 findings is a quick edit. Show all findings");
    await wait("None of the 4 findings is a quick edit.");
  });

  it("All says nothing more: its button says it", async () => {
    heard.length = 0;
    press("filter-findings-all");
    await new Promise((r) => setTimeout(r, 100));
    expect(heard).toEqual([]);
  });

  it("a filter that leaves nothing with a place on the page takes the marks away with its button", async () => {
    const sent = harness.tabMessages.length;
    press("toggle-issues");
    await vi.waitFor(() => expect($("toggle-issues").textContent).toBe("Hide on page"));
    press("filter-findings-self");
    await vi.waitFor(() => expect(harness.tabMessages.slice(sent).map((m) => m.msg.type)).toEqual(["HIGHLIGHT_ISSUES", "UNHIGHLIGHT_ISSUES"]));
    expect($("toggle-issues")).toBeNull();
    // Back to All: the button is there again, and says the marks are off.
    press("filter-findings-all");
    expect($("toggle-issues").textContent).toBe("Show all on page");
  });

  it("one finding's marks (Show N on page) go too when a filter leaves nothing with a place on the page", async () => {
    const sent = harness.tabMessages.length;
    expect($("show-link-empty").textContent).toBe("Show 2 on page");
    press("show-link-empty");
    await vi.waitFor(() => expect($("toggle-issues").textContent).toBe("Hide on page"));
    press("filter-findings-self");
    await vi.waitFor(() => expect(harness.tabMessages.slice(sent).map((m) => m.msg.type)).toEqual(["HIGHLIGHT_ISSUES", "UNHIGHLIGHT_ISSUES"]));
    expect(harness.tabMessages[sent].msg.items).toHaveLength(2);
    expect($("toggle-issues")).toBeNull();
    press("filter-findings-all");
    expect($("toggle-issues").textContent).toBe("Show all on page");
  });
});
