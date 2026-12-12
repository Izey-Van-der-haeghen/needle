// @vitest-environment jsdom
// Step 2 of 1.1.0, shared plumbing: one copy listener and one table of click actions for the whole popup.
// New features draw copy buttons and checks in every tab (the robots.txt tester, the per-finding prompts,
// the writer's brief); today's listeners only see the On-page tab (copies) or one tab each (actions).
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { wait } from "./helpers/announce.js";

// The popup's own tables (lib/registry.js), so a test can register a copy or an action the way a feature does.
const tables = vi.hoisted(() => ({}));
vi.mock("../lib/registry.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, handlerTable: (kind) => (tables[kind] = real.handlerTable(kind)) };
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
const SERP = {
  keyword: "bike repair", locationCode: 2840, languageCode: "en", device: "desktop", features: {},
  organic: [
    { position: 1, title: "Bike repair near you", url: "https://www.rival.example/repair", domain: "www.rival.example", snippet: "Fast repairs.", isFeaturedSnippet: false },
    { position: 2, title: "Riverside Bikes", url: "https://www.riverside-bikes.example/", domain: "www.riverside-bikes.example", snippet: "Repairs while you wait.", isFeaturedSnippet: true }
  ]
};

const $ = (id) => document.getElementById(id);
const copied = [];
let clipboardRefuses = false;

beforeAll(async () => {
  await loadPopup({
    allSites: true,
    local: { dfsLogin: "me@example.com", dfsPassword: "secret" },
    runtime: { FETCH_SERP: () => ({ data: SERP }) },
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  });
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async (t) => { if (clipboardRefuses) throw new Error("Write permission denied."); copied.push(t); } },
    configurable: true
  });
  await wait(/^Page analysed/);
});

/** Press a button and wait for a new toast; resolves to its words. */
async function press(btn) {
  $("copy-toast")?.remove();
  btn.focus();
  btn.click();
  await vi.waitFor(() => expect($("copy-toast")?.classList.contains("visible")).toBe(true));
  return $("copy-toast").textContent;
}

/** A copy button drawn in another tab than On-page, as the new features will draw them. */
function copyButtonIn(panelId, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "secondary-btn copy-btn";
  b.dataset.copyFn = fn;
  b.textContent = "Copy";
  $(panelId).append(b);
  return b;
}

describe("one copy listener for the whole popup (registerCopy, COPY_TOASTS)", () => {
  it("a copy button outside the On-page tab copies, with its toast", async () => {
    $("tab-technical").click();
    const before = copied.length;
    expect(await press(copyButtonIn("panel-technical", "title"))).toBe("Title copied");
    expect(copied.slice(before)).toEqual([FX.onpage.title]);
  });

  it("says Could not copy when the clipboard refuses, in any tab", async () => {
    clipboardRefuses = true;
    try {
      expect(await press(copyButtonIn("panel-ai", "description"))).toBe("Could not copy");
      expect(await press($("copy-dev"))).toBe("Could not copy");
    } finally { clipboardRefuses = false; }
  });

  it("says Could not copy for a copy it doesn't know, instead of doing nothing", async () => {
    const before = copied.length;
    expect(await press(copyButtonIn("panel-technical", "noSuchCopy"))).toBe("Could not copy");
    expect(copied.length).toBe(before);
  });

  it("the Google results' Copy as table goes through the same listener, with its toast", async () => {
    $("tab-serp").click();
    $("serp-keyword").value = "bike repair";
    $("run-serp").click();
    await wait("Search results ready");
    const btn = [...$("serp-result").querySelectorAll("button")].find((b) => b.textContent === "Copy results as table");
    expect(btn.dataset.copyFn).toBeTruthy();
    const before = copied.length;
    expect(await press(btn)).toBe("Results copied: paste into a spreadsheet");
    const rows = copied.slice(before)[0].split("\n");
    expect(rows[0]).toBe("Position\tTitle\tURL\tDomain\tSnippet\tFeatured snippet");
    expect(rows[2]).toBe("2\tRiverside Bikes\thttps://www.riverside-bikes.example/\twww.riverside-bikes.example\tRepairs while you wait.\tyes");
  });

  it("every copy in the On-page tab keeps its own toast and copies once", async () => {
    $("tab-onpage").click();
    // By name, for every copy button the tab draws: a new one fails here until it is listed.
    const expected = {
      issuesMarkdown: ["Issues copied as Markdown", /^# SEO issues: /],
      writerMarkdown: ["Content fixes copied as Markdown", /^# Content fixes: /],
      aiPrompt: ["Prompt copied: paste it into your AI assistant", /^You are an experienced SEO/],
      // Step 16 (X20): one per finding with a prompt, in its Why and how.
      findingPrompt: ["Prompt copied: paste it into your AI assistant", /^You are helping fix one problem/],
      title: ["Title copied", /^Bike Repairs and Servicing in Riverside/],
      description: ["Description copied", /./],
      linksTsv: ["Links copied: paste into a spreadsheet", /^URL\tLink text/],
      imagesTsv: ["Images copied: paste into a spreadsheet", /^URL\tAlt/],
      metaTsv: ["Copied", /^url\t/],
      headingsMarkdown: ["Copied", /^# /],
      fullJson: ["Copied", /^\{/],
      schemaAll: ["Copied", /^\[\s*\{[\s\S]*"@type"/]
    };
    const buttons = [...$("panel-onpage").querySelectorAll("[data-copy-fn]")];
    expect([...new Set(buttons.map((b) => b.dataset.copyFn))].sort()).toEqual(Object.keys(expected).sort());
    for (const btn of buttons) {
      const [toast, text] = expected[btn.dataset.copyFn];
      const before = copied.length;
      expect(await press(btn), btn.dataset.copyFn).toBe(toast);
      expect(copied.length - before, btn.dataset.copyFn).toBe(1);
      expect(copied.at(-1), btn.dataset.copyFn).toMatch(text);
    }
  });

  it("a copy gets its button, so one copy serves a button per item (a starter, a finding's prompt)", async () => {
    tables.copy.add("testItem", (btn) => `item ${btn.dataset.item}`);
    const before = copied.length;
    for (const item of ["1", "2"]) {
      const btn = copyButtonIn("panel-ai", "testItem");
      btn.dataset.item = item;
      expect(await press(btn)).toBe("Copied");
    }
    expect(copied.slice(before)).toEqual(["item 1", "item 2"]);
  });
});

describe("click actions by id (onAction): a check's button works in any tab", () => {
  it("the Technical tab's sitemap check runs when its button is drawn in the On-page tab", async () => {
    $("tab-onpage").click();
    $("panel-onpage").append($("sitemap-check"));
    $("sitemap-check").click();
    await wait("This page is listed in the sitemap");
    expect($("sitemap-result").textContent).toMatch(/listed/);
  });

  it("the On-page tab's keyword check runs when its button is drawn in the Technical tab", async () => {
    $("kw-input").value = "bike repairs";
    $("panel-technical").append($("kw-check"));
    $("kw-check").click();
    await wait(/^"bike repairs" appears in \d+ of \d+ places$/);
    expect($("kw-result").textContent).toMatch(/appears in/);
  });

  it("a busy button's click never reaches its action, which needs no busy check of its own", async () => {
    const action = vi.fn();
    tables["click action"].add("test-action", action);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "test-action";
    $("panel-technical").append(btn);
    btn.setAttribute("aria-disabled", "true");
    btn.click();
    expect(action).not.toHaveBeenCalled();
    // Not vacuous: once it is no longer busy, the same click runs it, with the button.
    btn.setAttribute("aria-disabled", "false");
    btn.click();
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0][0]).toBe(btn);
  });
});
