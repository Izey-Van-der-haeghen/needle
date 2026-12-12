// @vitest-environment jsdom
// Step 9 of 1.1.0, X10: "Title in Google" in the real popup, on the hostile page (tests/helpers/hostile-page.js),
// with earlier audits of hostile pages of the same site that have exactly its title. The title, the H1,
// og:title, the site name and the other pages' addresses all reach the block and Fix this first; each must
// arrive as text. tests/popup-hostile-page.test.js visits the block too, without the snapshots.
import { it, expect, vi, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadPopup } from "./helpers/popup-harness.js";
import { hostileOptions, hostileFetch, injected, MARK } from "./helpers/hostile-page.js";
import { snapText } from "../lib/changes.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
const SITE = new URL(FX.url).origin;
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
/** RIGHT-TO-LEFT OVERRIDE, unclosed: outside <bdi> it would turn Needle's own words after it around. */
const RLO = "\u202E";

afterAll(() => vi.unstubAllGlobals());

it("draws the hostile page's title, H1, site name and the other pages' addresses as text, and a bidi override only inside <bdi>", async () => {
  vi.stubGlobal("fetch", hostileFetch);
  const opts = hostileOptions();
  // The page's canonical is its own address, so the same-title check runs. The title is half-empty and
  // holds an unclosed override.
  opts.onpage.canonical = FX.url;
  opts.onpage.title = `| ${RLO}${opts.onpage.title}`;
  const entry = { snap: { v: 3, title: snapText(opts.onpage.title), canonical: "", robots: "", xRobotsTag: "" }, ts: Date.now() - 3600 * 1000, prev: null, prevTs: null };
  opts.local = { ...opts.local, snapshots: { [`${SITE}/${encodeURIComponent(PAYLOAD)}/`]: entry, [`${SITE}/x/?q=${PAYLOAD}`]: entry } };
  await loadPopup(opts);
  await vi.waitFor(() => expect(document.querySelector("#title-link-same")).not.toBeNull(), { timeout: 3000 });
  document.querySelectorAll("#title-link, #title-link-same").forEach((d) => { d.open = true; });
  if (/^Show all/.test(document.getElementById("findings-more")?.textContent || "")) document.getElementById("findings-more").click();

  expect(injected().map((el) => el.outerHTML.slice(0, 120))).toEqual([]);
  // Not vacuous: each hostile text was drawn, as text.
  for (const part of ["#title-link .title-causes", "#title-link .title-candidates", "#title-link-same ul", '#findings-slot details[data-fid="title-rewrite"]']) {
    expect(document.querySelector(part)?.textContent, part).toContain(MARK);
  }
  // The block quotes the title in <bdi>; Fix this first's example, one line of Needle's text, shows the override escaped.
  const outsideBdi = (root) => { const c = root.cloneNode(true); c.querySelectorAll("bdi").forEach((b) => b.remove()); return c.textContent; };
  expect(outsideBdi(document.getElementById("title-link"))).not.toContain(RLO);
  const example = [...document.querySelectorAll('#findings-slot details[data-fid="title-rewrite"] li')].find((li) => li.textContent.includes("separator"));
  expect(example.textContent).not.toContain(RLO);
  expect(example.textContent).toContain('("| %E2%80%AE');
  expect(example.textContent).toMatch(/, as if part of it is missing\. \(Google: half-empty title\)$/);
});
