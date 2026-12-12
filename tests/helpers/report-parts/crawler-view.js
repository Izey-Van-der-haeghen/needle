// The report's "What crawlers without JavaScript get" (X1, step 7) reads technical.raw.view and the page
// after JavaScript. The hostile report runs the server check without the popup, which builds the view, so
// this gives the view the popup builds from the hostile server's HTML (the attempt in its title and H1),
// and the page after JavaScript. The page in the tab gains a JSON-LD type of 1 MB, and the server HTML
// holds a single word, so js-content fires in Fix this first and names that type, cut at 100 characters
// (the crawler-view review's M6). Only the report reads these fields: the popup builds its own view.
import { serverView } from "../../../lib/crawler-view.js";

export function reportInput({ PAYLOAD, hostile, FX, escapeXml }) {
  const html = FX.pages[FX.url].text.replace(/<title>([^<]*)<\/title>/i, (_, t) => `<title>${escapeXml(PAYLOAD)}${t}</title>`)
    .replace(/<h1([^>]*)>/i, (m) => `${m}${escapeXml(PAYLOAD)}`);
  // A JSON-LD type of 1 MB: the attempt, then a megabyte of letters.
  const huge = `${PAYLOAD}${"x".repeat(1024 * 1024)}`;
  return {
    technical: { raw: { wordCount: 1, view: serverView(html, FX.url) } },
    rendered: hostile(FX.rendered),
    onpage: { schema: [...hostile(FX.onpage.schema), { type: huge, raw: { "@type": huge } }] }
  };
}
