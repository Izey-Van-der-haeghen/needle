// The Technical tab's "What crawlers without JavaScript get" card (X1, step 7), in #rendering-slot. The
// popup reads the hostile server's HTML with its DOMParser: the attempt is in its title and H1. The page in
// the tab has the attempt in front of every text and in the query of every address (hostile()), so its
// other headings, every link and every JSON-LD type are "only after JavaScript", and the folds draw the
// attempt from the tab; "The server HTML as text" draws it from the server. visit() waits until all four
// hold it, so this box can't pass with the folds missing (the crawler-view review's test 10): as text, or,
// with escaping broken on purpose (tests/popup-hostile-page-proof.test.js), as the attempt's <img>.
import { vi } from "vitest";

export const boxes = ["rendering-slot"];

export async function visit({ drawn, PAYLOAD }) {
  await drawn("rendering-slot", "#crawler-card");
  const holds = (el) => !!el && (el.textContent.includes(PAYLOAD) || !!el.querySelector('img[src="x"]'));
  await vi.waitFor(() => {
    for (const id of ["cv-headings", "cv-links", "cv-types"]) {
      if (!holds(document.getElementById(id))) throw new Error(`the crawler card's ${id} fold doesn't show the page's text`);
    }
    if (!holds(document.querySelector('#crawler-card pre[aria-label="Server HTML as text"]'))) throw new Error("the server HTML as text isn't drawn");
  }, { timeout: 3000 });
}
