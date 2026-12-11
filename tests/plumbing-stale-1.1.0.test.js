// @vitest-environment jsdom
// Step 2 of 1.1.0, shared plumbing: one guard for stale answers (auditTicket in popup.js), with its test
// pattern (tests/helpers/stale.js). A check takes its ticket before its first await. These four took it
// after asking Chrome whether Needle may read other sites, so a Refresh (or, in the side panel, another
// tab) during that question let the old click run against the new audit: it drew "Checking…" in the
// new audit's card and sent the old page's requests.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { said, wait } from "./helpers/announce.js";
import { holdNext, startNewAudit, settle } from "./helpers/stale.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const pageFetchAll = (requests) => (requests || []).map((r) => {
  const p = FX.pages[r.url];
  if (!p) return { ok: false, status: 404, url: r.url, redirected: false, headers: { "content-type": "text/html" }, text: "", truncated: false, ms: 20 };
  return { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 };
});
// A content photo whose file size isn't known yet, so "Measure it" shows.
const onpage = { images: FX.onpage.images.map((i) => (i.altMissing ? { ...i, bytes: 0 } : i)) };

const $ = (id) => document.getElementById(id);
const runtime = { CHECK_LINKS: vi.fn(() => ({ data: [] })), FETCH_IMAGE_SIZES: vi.fn(() => ({ data: {} })) };
const fetch = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
let chrome;
beforeAll(async () => {
  ({ chrome } = await loadPopup({
    allSites: true, onpage, runtime,
    scripting: async ({ func, args, files }) => [{ result: files ? undefined : func?.name === "pageFetchAll" ? pageFetchAll(args?.[0]) : undefined }]
  }));
  globalThis.fetch = window.fetch = fetch;
  await wait(/^Page analysed/);
  await vi.waitFor(() => expect($("export-audit-header").hidden).toBe(false));
});

/** Click a check, start a new audit while Chrome is still answering the permission question, then answer it. */
async function clickThenRefresh(buttonId) {
  const access = holdNext(chrome.permissions, "contains", true);
  $(buttonId).click();
  await vi.waitFor(() => expect(access.called()).toBe(true));
  await startNewAudit();
  const after = said();
  access.release();
  await settle();
  return after;
}

describe("an answer for an audit that is over is dropped (auditTicket)", () => {
  it("the link check", async () => {
    const heard = await clickThenRefresh("check-broken");
    expect(runtime.CHECK_LINKS).not.toHaveBeenCalled();
    expect($("link-check-status").textContent).not.toMatch(/Checking|checked/);
    expect(said()).toBe(heard);
  });

  it("the image sizes", async () => {
    expect($("measure-images").textContent).toBe("Measure it");
    const heard = await clickThenRefresh("measure-images");
    expect(runtime.FETCH_IMAGE_SIZES).not.toHaveBeenCalled();
    expect($("measure-images").textContent).toBe("Measure it");
    expect($("measure-images").getAttribute("aria-disabled")).not.toBe("true");
    expect(said()).toBe(heard);
  });

  it("the hreflang alternates", async () => {
    await clickThenRefresh("hreflang-check");
    expect(fetch).not.toHaveBeenCalled();
    expect($("hreflang-cluster").textContent).toBe("");
  });

  it("the http/https/www versions", async () => {
    $("tab-technical").click();
    await clickThenRefresh("variants-check");
    expect(fetch).not.toHaveBeenCalled();
    expect($("variants-result").textContent).toBe("");
  });
});

/** Click a check, and start a new audit while its request is out; then answer it (or fail it). */
async function clickThenRefreshLate(buttonId, obj, method, { value, error } = {}) {
  const answer = holdNext(obj, method, value);
  $(buttonId).click();
  await vi.waitFor(() => expect(answer.called()).toBe(true));
  await startNewAudit();
  const after = said();
  if (error) answer.fail(error);
  else answer.release();
  await settle();
  return after;
}
const linkUrls = () => [...new Set(FX.onpage.links.details.map((l) => l.href).filter((u) => /^https?:/.test(u)))];
const notFound = (url) => ({ ok: false, status: 404, url, redirected: false, body: null, headers: new Headers({ "content-type": "text/html" }), text: async () => "" });

describe("an answer that arrives after a new audit started is dropped too", () => {
  it("the link check's results", async () => {
    $("tab-onpage").click();
    const heard = await clickThenRefreshLate("check-broken", runtime, "CHECK_LINKS", { value: { data: linkUrls().map((url) => ({ url, kind: "broken", status: 404 })) } });
    expect($("link-check-status").textContent).toBe("");
    expect($("check-broken").textContent).toBe("Check if links work");
    expect(document.querySelector('[data-fid="link-broken"]')).toBeNull();
    expect(said()).toBe(heard);
  });

  it("the link check's no-connection answer", async () => {
    const heard = await clickThenRefreshLate("check-broken", runtime, "CHECK_LINKS", { value: { data: linkUrls().map((url) => ({ url, kind: "timeout", status: 0 })) } });
    expect($("link-check-status").textContent).toBe("");
    expect(said()).toBe(heard);
  });

  it("the link check's failure", async () => {
    const heard = await clickThenRefreshLate("check-broken", runtime, "CHECK_LINKS", { error: new Error("The old check failed") });
    expect($("link-check-status").textContent).toBe("");
    expect(said()).toBe(heard);
  });

  it("the image sizes", async () => {
    const src = onpage.images.find((i) => !i.bytes).src;
    const heard = await clickThenRefreshLate("measure-images", runtime, "FETCH_IMAGE_SIZES", { value: { data: { [src]: 300 * 1024 } } });
    expect($("measure-images").textContent).toBe("Measure it");
    expect($("image-size-status")?.textContent || "").toBe("");
    expect(said()).toBe(heard);
  });

  it("the image sizes' failure leaves the new audit's measurement alone", async () => {
    const old = holdNext(runtime, "FETCH_IMAGE_SIZES");
    $("measure-images").click();
    await vi.waitFor(() => expect(old.called()).toBe(true));
    await startNewAudit();
    // The reader measures again in the new audit; that request is out when the old one fails.
    const again = holdNext(runtime, "FETCH_IMAGE_SIZES", { data: {} });
    $("measure-images").click();
    await vi.waitFor(() => expect(again.called()).toBe(true));
    const heard = said();
    old.fail(new Error("The old measurement failed"));
    await settle();
    expect($("measure-images").textContent).toBe("Measuring 1 image…");
    expect($("measure-images").getAttribute("aria-disabled")).toBe("true");
    expect($("image-size-status")?.textContent || "").not.toMatch(/old measurement/);
    expect(said()).toBe(heard);
    again.release();
    await settle();
    expect($("measure-images").getAttribute("aria-disabled")).not.toBe("true");
  });

  it("the hreflang alternates", async () => {
    const heard = await clickThenRefreshLate("hreflang-check", globalThis, "fetch", { value: notFound(FX.onpage.hreflang[1].href) });
    expect($("hreflang-cluster").textContent).toBe("");
    expect(document.querySelector('[data-fid="hreflang-alternates"]')).toBeNull();
    expect(said()).toBe(heard);
  });

  it("the http/https/www versions", async () => {
    $("tab-technical").click();
    const heard = await clickThenRefreshLate("variants-check", globalThis, "fetch", { value: notFound(FX.url) });
    expect($("variants-result").textContent).toBe("");
    expect(said()).toBe(heard);
  });
});
