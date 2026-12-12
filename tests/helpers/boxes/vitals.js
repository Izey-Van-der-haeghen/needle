// Core Web Vitals from this visit (step 19, N1): the card, from a page whose ids, classes, largest text,
// largest image's address and first page's path hold the attempt (content.js copies them as text into its
// GET_VITALS answer). From this visit on, GET_VITALS answers with that page's reading; Measure again reads it.
const SITE = "https://www.riverside-bikes.example";

export const boxes = ["vitals-result"];

/**
 * content.js's GET_VITALS answer on such a page: a text and then an image as the largest element, three
 * moved elements (one inside a component), opened inside the site's app from a path with the attempt, and
 * Chrome's 150 shifts kept. The report's This visit part reads it too (report-parts/this-visit.js).
 * @param {{PAYLOAD: string}} kit
 */
export function hostileVitals({ PAYLOAD }) {
  const el = (tag, desc, more = {}) => ({ tag, desc, text: "", imgDomIndex: -1, lazy: false, fetchpriority: "", ...more });
  return { v: 1, supported: { lcp: true, cls: true }, readyState: "complete", navType: "navigate", activationStart: 0,
    navPath: `/${PAYLOAD}`, path: "/repairs/", vis: [{ name: "visible", t: 0 }],
    lcps: [{ t: 300, size: 1, url: "", bytes: 0, el: 0 }, { t: 4200, size: 2, url: `${SITE}/img/${PAYLOAD}.jpg`, bytes: 912000, el: 1 }],
    shifts: [{ t: 400, value: 0.2, recent: false, src: [0, 2, -1] }], shiftCount: 150,
    els: [el("p", `p#${PAYLOAD}`, { text: PAYLOAD }), el("img", `img.${PAYLOAD}`, { imgDomIndex: 1, lazy: true, fetchpriority: PAYLOAD }), el("div", `div.${PAYLOAD}`)] };
}

/** From now on GET_VITALS answers with the hostile reading; press Measure again and wait until it is drawn. */
export async function visit(kit) {
  const reading = JSON.stringify(hostileVitals(kit));
  const send = chrome.tabs.sendMessage;
  chrome.tabs.sendMessage = (tabId, msg) => (msg?.type === "GET_VITALS" ? send(tabId, msg).then(() => JSON.parse(reading)) : send(tabId, msg));
  document.getElementById("vitals-measure").click();
  await kit.drawn("vitals-result", ".row");
}
