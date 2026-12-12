// Check the home page (step 11, X11 step b): the report's Site name, Favicon and Home page rows, from a
// home page check whose names, favicon address, rel, sizes, type and Content-Type and the home page's
// own address, and the address its refresh leads to, are injection attempts.
export function reportInput({ PAYLOAD, SITE }) {
  const href = `${SITE}/favicon.ico?q=${PAYLOAD}`;
  return {
    homeSignals: {
      source: "check", url: `${SITE}/?q=${PAYLOAD}`, robots: "", xRobotsTag: PAYLOAD, truncated: false, checked: true,
      refresh: { to: `${SITE}/nl/?r=${PAYLOAD}`, by: "meta refresh" },
      icons: [{ rel: `icon ${PAYLOAD}`, href, sizes: PAYLOAD, type: PAYLOAD, inHead: true, hrefCut: false }],
      names: { websiteName: `${PAYLOAD}Riverside Bikes`, alternateNames: [`${PAYLOAD}RB`], ogSiteName: `${PAYLOAD}Riverside Cycles` },
      favicon: { href, status: 404, contentType: PAYLOAD, error: "" },
      measured: null
    }
  };
}
