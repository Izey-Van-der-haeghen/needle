// The Technical tab's Server answer card, its Meta refresh row (X5, step 8). serve() puts a meta refresh in
// the page's head whose address the URL parser keeps as written: "x:" and the attempt without spaces (an
// address whose scheme is not http(s) has an opaque path, where < > " and ' stay as they are; the
// RAW_SITEMAP lesson in tests/helpers/hostile-page.js). It waits 5 seconds, so the server still sent the
// page: the crawler card compares, and the verdict stays. The row shows the address as text, and Fix this
// first's meta-refresh (medium) quotes it in its why.
export const boxes = ["server-refresh-meta"];

export function serve(pages, { FX, PAYLOAD_NO_SPACE, escapeAttr }) {
  const page = pages[FX.url];
  page.text = page.text.replace("<head>", `<head><meta http-equiv="refresh" content="${escapeAttr(`5; url=x:${PAYLOAD_NO_SPACE}`)}">`);
}

export async function visit({ drawn }) {
  await drawn("server-refresh-meta", ".mono");
}
