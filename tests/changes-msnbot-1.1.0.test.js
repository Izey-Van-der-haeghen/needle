// Step 4 of 1.1.0: content.js now keeps <meta name="msnbot"> under its own name ("msnbot: …"), where 1.0.3
// read it as "bingbot: …". A snapshot saved by 1.0.3 must not report "Robots meta changed" for a page that
// didn't change. SNAPSHOT_VERSION stays 3 (PLAN 2.5: a new version drops every baseline), so the
// comparison reads the two names of Bing's crawler as one.
import { it, expect } from "vitest";
import { snapshotOf, diffSnapshots } from "../lib/changes.js";

const PAGE = { title: "T", description: "D", headings: [], canonical: "https://e.com/", lang: "en", schema: [], hreflang: [], images: [] };
const snap = (robots) => snapshotOf({ ...PAGE, robots }, { status: 200, headers: {} });

it("an old bingbot: snapshot against today's msnbot: reading of the same tag is no change", () => {
  for (const [before, after] of [["bingbot: noodp", "msnbot: noodp"], ["noindex, googlebot: nosnippet, bingbot: noarchive", "noindex, googlebot: nosnippet, msnbot: noarchive"],
    ["bingbot: noarchive, bingbot: nocache", "bingbot: noarchive, msnbot: nocache"]]) {
    expect(diffSnapshots(snap(before), snap(after)), after).toEqual([]);
  }
});

it("a real change to the robots meta still shows, whatever the crawler's name", () => {
  expect(diffSnapshots(snap("bingbot: noodp"), snap("msnbot: noindex"))).toEqual([{ field: "robots", label: "Robots meta", before: "bingbot: noodp", after: "msnbot: noindex" }]);
  expect(diffSnapshots(snap("noindex"), snap("msnbot: noindex"))).toHaveLength(1);
  // Only a crawler's name at the start of a rule: the same words elsewhere are page text.
  expect(diffSnapshots(snap("x-msnbot: a"), snap("x-bingbot: a"))).toHaveLength(1);
});
