// Compare's "Many pages of one site" (step 25, N5): a list of pages on a host of their own, each with the
// attempt in its title, description, H1, canonical and structured data, one redirect whose final address
// holds it, and a robots.txt with it in a group and in a Sitemap line. Two pages share a title, so "Across pages"
// quotes it.
const HOST = "www.list-hostile.example";
const ORIGIN = `https://${HOST}`;
const PATHS = ["/a", "/b", "/moved", "/gone"];

export const boxes = ["list-result"];

/** The list's own host: its pages and robots.txt. Nothing else is answered here. */
export function fetch(url, { PAYLOAD, answer, escapeXml, escapeAttr }) {
  // Sitemap lines no URL parser reads, and one with the attempt: none may stop the run (review round).
  if (url === `${ORIGIN}/robots.txt`) {
    return answer(url, `User-agent: ${PAYLOAD}\nDisallow: /${PAYLOAD}\n# BEGIN Cloudflare Managed content\nSitemap: https://\nSitemap: http://[bad\nSitemap: http://localhost/${PAYLOAD}\n`, { headers: { "content-type": "text/plain" } });
  }
  if (!url.startsWith(`${ORIGIN}/`)) return undefined;
  const path = new URL(url).pathname;
  if (path === "/gone") return answer(url, `<title>${escapeXml(PAYLOAD)}</title>`, { status: 404 });
  const words = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
  const page = `<!doctype html><html lang="${escapeAttr(PAYLOAD)}"><head><title>${escapeXml(PAYLOAD)} shared title</title>
  <meta name="description" content="${escapeAttr(`${PAYLOAD} description`)}"><meta name="robots" content="${escapeAttr(`max-snippet:0 ${PAYLOAD}`)}">
  <link rel="canonical" href="${escapeAttr(url)}"><link rel="alternate" hreflang="${escapeAttr(PAYLOAD)}" href="${escapeAttr(`${ORIGIN}/x/?q=${PAYLOAD}`)}">
  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": PAYLOAD })}</script>
  </head><body><h1>${escapeXml(PAYLOAD)}</h1><h1>${escapeXml(PAYLOAD)} again</h1><p>${words}</p></body></html>`;
  if (path === "/moved") return answer(`${ORIGIN}/moved/?r=${PAYLOAD}`, page, { redirected: true });
  return answer(url, page);
}

/** The list as a user runs it: the mode, the addresses (one with the attempt in its query), the button. */
export async function visit({ PAYLOAD, drawn }) {
  document.getElementById("compare-mode-list").click();
  const field = document.getElementById("list-urls");
  field.value = [...PATHS.map((p) => `${ORIGIN}${p}`), `${ORIGIN}/q?x=${PAYLOAD}`].join("\n");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("run-list").click();
  await drawn("list-result", "#list-card");
}
