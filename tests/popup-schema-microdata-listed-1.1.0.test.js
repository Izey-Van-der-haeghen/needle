// @vitest-environment jsdom
// The Structured data card on a page with microdata or RDFa only. Needle validates JSON-LD only and lists the
// types of microdata and RDFa (docs/scores.md, the store listing): the card said "✓ valid" for those, a check that
// never ran. It now says the types are listed, with no symbol of a passed check, and that their properties aren't
// checked. JSON-LD keeps "valid" and its error count; a page with both says which format was validated.
import { it, expect, vi } from "vitest";
import { loadPopup } from "./helpers/popup-harness.js";
import { FX, $ } from "./helpers/fix-tracker.js";

const page = { schema: [], microdataTypes: ["Product", "Offer"] };
const summary = () => $("schema-card").querySelector("summary");
const status = () => summary().querySelector(".tag");
const text = (el) => el.textContent.replace(/\s+/g, " ").trim();

/** Read the page again with these fields, as Refresh does, and wait for the new card. */
async function readAs(fields) {
  Object.assign(page, fields);
  const before = $("schema-card");
  document.querySelector("#panel-onpage [data-refresh='onpage']").click();
  await vi.waitFor(() => expect($("schema-card")).not.toBe(before));
  await vi.waitFor(() => expect($("schema-card")).not.toBeNull());
}

it("says microdata and RDFa types are listed, never valid, and keeps valid for JSON-LD", async () => {
  await loadPopup({ tabHandlers: { ANALYZE_ONPAGE: () => ({ ...FX.onpage, ...page }) } });
  await vi.waitFor(() => expect($("schema-card")).not.toBeNull());

  // Microdata only: listed, neutral (no ✓), and the card says what isn't checked.
  expect(text(status())).toBe("types listed");
  expect(status().className).toBe("tag neutral");
  expect(text(summary())).not.toMatch(/valid/);
  expect(text($("schema-card").querySelector(".card-body"))).toMatch(/Microdata and RDFa types are listed; Needle doesn't check their properties\./);

  // Valid JSON-LD and microdata: the summary names the format it validated.
  await readAs({ schema: FX.onpage.schema });
  expect(text(status())).toBe("✓JSON-LD valid");
  expect(status().className).toBe("tag good");
  expect(text($("schema-card").querySelector(".card-body"))).toMatch(/Needle doesn't check their properties\./);

  // JSON-LD only, as the demo page: "valid", as before, and no note about microdata.
  await readAs({ microdataTypes: [] });
  expect(text(status())).toBe("✓valid");
  expect(text($("schema-card").querySelector(".card-body"))).not.toMatch(/microdata/i);

  // Nothing at all: "none found", as before.
  await readAs({ schema: [], microdataTypes: [] });
  expect(text(status())).toBe("!none found");
});
