// The Structured data card's JSON-LD starters (X16, step 24). The page in the tab is an article with a
// visible breadcrumb trail and byline, so Worth adding suggests Article, and BreadcrumbList: the attempt in
// the demo block's @type keeps Needle from reading it as one (tests/popup-hostile-schema-starter-1.1.0.test.js
// leaves the block out). The H1, the trail and the byline carry the attempt; the starters' blocks and lists
// show it as text.
// The page also published a starter with its placeholders left in. Those values are written here, outside
// hostile(), so they still start with "REPLACE:" and schema-placeholder fires: the attempt follows the prefix,
// and is in a property name and in the types (a block's and an @graph node's), which the finding's examples
// quote in Fix this first, in the card's issue list and in the report.
export const boxes = ["schema-starters"];

export function onpage({ hostile, FX, PAYLOAD }) {
  const origin = new URL(FX.url).origin;
  const left = `REPLACE: ${PAYLOAD}`;
  return {
    breadcrumbTrail: hostile([{ text: "Home", href: `${origin}/` }, { text: "Repairs", href: "" }]),
    authorByline: hostile("By Sam Rivers"),
    bylineHidden: false,
    schemaSignals: { hasArticleTag: true, hasAuthorByline: true },
    schema: [...hostile(FX.onpage.schema),
      { type: `${PAYLOAD}Thing`, raw: { "@context": "https://schema.org", "@type": `${PAYLOAD}Thing`, [`${PAYLOAD}key`]: left, author: { "@type": "Person", name: left } } },
      { type: "", raw: { "@context": "https://schema.org", "@graph": [{ "@type": `${PAYLOAD}Node`, name: left }] } }]
  };
}

export async function visit({ drawn }) {
  await drawn("schema-starters", "details.starter pre.code");
}
