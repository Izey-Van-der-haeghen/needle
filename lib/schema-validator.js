import { SCHEMA_TREE } from "./schema-types.js";

// A type without rules of its own gets those of the nearest type above it that passes them down (RULES_PASS_DOWN):
// a Dentist is checked as a LocalBusiness, a MusicEvent as an Event (ruleTypes).
const REQUIRED_BY_TYPE = {
  // A nested array means Google needs any one of those properties; "a.b" is property b inside a.
  Article: [],
  NewsArticle: [],
  BlogPosting: [],
  Product: ["name", ["offers", "review", "aggregateRating"]],
  // Product snippets accept the price on the Offer or in its priceSpecification.
  // The currency is checked in WARN_BY_TYPE: recommended for snippets, required for merchant listings.
  Offer: [["price", "priceSpecification.price"]],
  // Google's product snippets: "lowPrice" and "priceCurrency" are required for an AggregateOffer.
  AggregateOffer: ["lowPrice", "priceCurrency"],
  BreadcrumbList: ["itemListElement"],
  Organization: [],
  LocalBusiness: ["name", "address"],
  Person: ["name"],
  // FAQPage, HowTo and SearchAction are in NO_RICH_RESULT: what's missing there is a note.
  FAQPage: ["mainEntity"],
  // An FAQ answer is an accepted answer; a Q&A thread may have only suggested ones.
  // Required only inside a QAPage, see richResultGone.
  Question: ["name", ["acceptedAnswer", "suggestedAnswer"]],
  HowTo: ["name", "step"],
  Recipe: ["name", "image"],
  Event: ["name", "startDate", "location"],
  VideoObject: ["name", "thumbnailUrl", "uploadDate"],
  Review: ["itemReviewed", "reviewRating", "author"],
  AggregateRating: ["ratingValue", ["ratingCount", "reviewCount"]],
  WebPage: [],
  // Site names: Google needs both, on the site's home page.
  WebSite: ["name", "url"],
  // Image metadata names the file in contentUrl; url is the older form.
  ImageObject: [["contentUrl", "url"]],
  Service: [],
  // A fully remote job may give applicantLocationRequirements instead of jobLocation.
  JobPosting: ["title", "description", "datePosted", "hiringOrganization", ["jobLocation", "applicantLocationRequirements"]],
  // The Course list (carousel) still needs these. The single-course result was retired in 2025.
  Course: ["name", "description"],
  // offers.price is checked on the nested offers (NESTED). Ratings are a condition for the rich result, not for
  // valid markup: see RATING_FOR_RICH_RESULT. MobileApplication gets SoftwareApplication's rules (RULES_PASS_DOWN).
  SoftwareApplication: ["name", "offers"],
  WebApplication: ["name", "offers"],
  Place: ["name"],
  Restaurant: ["name", "address"],
  Hotel: ["name", "address"],
  Store: ["name", "address"],
  TouristAttraction: ["name"],
  ProfilePage: ["mainEntity"],
  CollectionPage: [],
  SearchAction: ["target"],
  // Google and schema.org require nothing on these; see RECOMMENDED_BY_TYPE.
  ContactPoint: [],
  PostalAddress: [],
  ListItem: ["position"],
  ItemList: ["itemListElement"],
  ReadAction: [],
  SearchResultsPage: [],
  AboutPage: [],
  ContactPage: [],
  ItemPage: [],
  MediaObject: [],
  Brand: [],
  SiteNavigationElement: []
};

/**
 * Rich results Google no longer shows. Their missing properties are notes, never errors:
 * FAQ (gone from Search on 7 May 2026), How-to (13 September 2023) and the sitelinks
 * search box, which is WebSite's SearchAction (November 2024).
 */
const NO_RICH_RESULT = new Set(["FAQPage", "HowTo", "SearchAction"]);

/** Strip a schema.org prefix: "https://schema.org/WebSite" and "schema:WebSite" are WebSite. */
export function bareType(t) {
  return String(t ?? "").trim().replace(/^(?:https?:\/\/(?:www\.)?schema\.org\/|schema:)/i, "");
}

// Article and every type under it in schema.org (schema.org/docs/full.html, checked 12 December 2026):
// AdvertiserContentArticle, NewsArticle and its six kinds, Report, SatiricalArticle, ScholarlyArticle and
// MedicalScholarlyArticle, SocialMediaPosting with BlogPosting, LiveBlogPosting and DiscussionForumPosting,
// TechArticle and APIReference. Every schema.org type whose name ends in "Article" is one of them, and every
// one ending in "Posting" but JobPosting, a job offer.
const ARTICLE_TYPE = /^(?:\w*Article|(?!JobPosting$)\w*Posting|Report|APIReference)$/;

/**
 * Is a type article markup: Article or one of its subtypes, such as TechArticle or LiveBlogPosting, also
 * written as a schema.org address? The rule for "this page has article markup": the suggester
 * (suggestMissingSchemas) and the page's own dates (lib/dates.js). isArticlePageType, next to it, is the
 * article page test.
 * @param {string} t
 * @returns {boolean}
 */
export function isArticleType(t) {
  return ARTICLE_TYPE.test(bareType(t));
}

// A post in a forum or on a social platform: article markup, but no article. Google: "Discussion forum markup is
// designed for any forum-style site where people collectively share first-hand perspectives", and "If your site
// is more like a generic social media platform, you can use SocialMediaPosting" (developers.google.com/search/
// docs/appearance/structured-data/discussion-forum, checked 12 December 2026). A thread's later posts show
// their own dates. BlogPosting and LiveBlogPosting, under SocialMediaPosting too, are articles.
const POST_TYPE = /^(?:SocialMediaPosting|DiscussionForumPosting)$/;

/**
 * Is a type an article page's: article markup (isArticleType) that isn't a forum or social media post? The
 * article page test (isArticleLike, lib/image-rules.js), which the Discover check, the trust signals and the
 * dates check go by.
 * @param {string} t
 * @returns {boolean}
 */
export function isArticlePageType(t) {
  return isArticleType(t) && !POST_TYPE.test(bareType(t));
}

/** Each type's parents in schema.org's tree (lib/schema-types.js): Dentist → LocalBusiness, MedicalBusiness, MedicalOrganization. */
const PARENTS = new Map();
for (const line of SCHEMA_TREE.trim().split("\n")) {
  const [parent, children] = line.split(": ");
  for (const child of children.split(" ")) PARENTS.set(child, [...(PARENTS.get(child) ?? []), parent]);
}

/** A type and every type above it in that tree. */
function lineage(t) {
  const out = new Set([t]);
  for (const x of out) for (const p of PARENTS.get(x) ?? []) out.add(p);
  return out;
}

/**
 * Is a type the given one or a schema.org type under it, also written as a schema.org address? HairSalon is an
 * Organization and a LocalBusiness, ClothingStore a Store. Known below AggregateRating, Event, Offer,
 * Organization, Product, Review and SoftwareApplication (lib/schema-types.js); elsewhere only the type itself.
 * @param {string} t
 * @param {string} family - a bare type, such as "LocalBusiness"
 * @returns {boolean}
 */
export function isSchemaType(t, family) {
  return lineage(bareType(t)).has(family);
}

/**
 * Is a schema.org type an organisation: Organization or any type under it, such as LocalBusiness, HairSalon,
 * AccountingService, GovernmentOrganization or NewsMediaOrganization?
 * @param {string} t
 * @returns {boolean}
 */
export function isOrgType(t) {
  return isSchemaType(t, "Organization");
}

/**
 * A business's opening hours. Google's LocalBusiness documentation recommends openingHoursSpecification, an "Array or
 * single object (both supported) of OpeningHoursSpecification", and doesn't name openingHours, which schema.org also
 * defines on LocalBusiness: either one gives the hours.
 */
const OPENING_HOURS = ["openingHoursSpecification", "openingHours"];

// The properties Google's Article documentation recommends (it requires none).
const RECOMMENDED_BY_TYPE = {
  Article: ["headline", "author", "datePublished", "image", "dateModified"],
  NewsArticle: ["headline", "author", "datePublished", "image", "dateModified"],
  BlogPosting: ["headline", "author", "datePublished", "image", "dateModified"],
  Product: ["image", "description", "brand", "offers", "aggregateRating", "review"],
  Offer: ["availability"],
  LocalBusiness: ["telephone", OPENING_HOURS, "geo", "url", "priceRange"],
  Organization: ["name", "logo", "url", "sameAs"],
  Event: ["endDate", "description", "image", "offers"],
  Recipe: ["recipeIngredient", "recipeInstructions", "nutrition", "totalTime"],
  VideoObject: ["description", "duration", "contentUrl"],
  Service: ["provider", "description", "areaServed", "serviceType"],
  JobPosting: ["baseSalary", "employmentType", "validThrough"],
  Course: ["provider", "url", "image"],
  SoftwareApplication: ["applicationCategory", "operatingSystem"],
  WebApplication: ["applicationCategory", "operatingSystem"],
  Restaurant: ["servesCuisine", "priceRange", OPENING_HOURS, "telephone"],
  Hotel: ["starRating", "amenityFeature", "priceRange"],
  // Recommended in Google's Organization and Product documentation, "if applicable".
  ContactPoint: [["telephone", "email"]],
  PostalAddress: ["streetAddress", "addressLocality", "addressCountry"],
  Brand: ["name"]
};

// Missing these is a warning: the markup is valid, but some Google features need them.
const WARN_BY_TYPE = {
  Offer: [{ props: ["priceCurrency", "priceSpecification.priceCurrency"], why: "Google recommends it for product snippets and requires it for merchant listings" }]
};

/**
 * Types whose rules pass down to the schema.org types under them that have no rules of their own. Google: "Use
 * the most specific LocalBusiness sub-type possible" (a Dentist needs a name and an address), "the most specific
 * schema.org subtype of Organization", Event items "from event types on schema.org", and MobileApplication as a
 * software app. Product's don't: a ProductGroup holds variants, and a Car has rules of its own (vehicle listings).
 */
const RULES_PASS_DOWN = ["LocalBusiness", "Store", "Organization", "Event", "SoftwareApplication", "Offer"];
/**
 * Types under those that get none of their rules: Google shows no software rich result for a VideoGame alone and
 * names no other software type; a broadcast, a course's instance, a series and a delivery are no event to attend.
 */
const RULES_STOP = new Set(["VideoGame", "OperatingSystem", "RuntimePlatform", "PublicationEvent", "BroadcastEvent", "OnDemandEvent",
  "CourseInstance", "EventSeries", "DeliveryEvent"]);
const hasRules = (t) => Object.hasOwn(REQUIRED_BY_TYPE, t) || Object.hasOwn(RECOMMENDED_BY_TYPE, t) || Object.hasOwn(WARN_BY_TYPE, t);

/**
 * Whose rules a node's types are checked by, each with the type its messages name: a type with rules of its own
 * by them; another by the nearest types above it in RULES_PASS_DOWN (a Dentist by LocalBusiness, not also by
 * Organization above it), unless a type of the node itself already brings those rules.
 * @param {string[]} types - the node's bare types
 * @returns {Array<{rules: string, label: string, inherited: boolean}>}
 */
function ruleTypes(types) {
  const out = new Map();
  for (const t of types) if (hasRules(t) && !out.has(t)) out.set(t, { rules: t, label: t, inherited: false });
  for (const t of types) {
    if (hasRules(t) || RULES_STOP.has(t)) continue;
    const above = [...lineage(t)].filter((a) => a !== t && RULES_PASS_DOWN.includes(a));
    for (const a of above) {
      if (!out.has(a) && !above.some((b) => b !== a && lineage(b).has(a))) out.set(a, { rules: a, label: t, inherited: true });
    }
  }
  return [...out.values()];
}

/**
 * @typedef {Object} SchemaIssue
 * @property {"error"|"warn"|"info"|"note"} level - note: information only, never something to add
 * @property {string} msg
 * @property {"placeholder"} [kind] - a starter's REPLACE: value left in (an error, labelled as such)
 */

/**
 * What a JSON-LD starter (lib/schema-starter.js) writes where the page shows no value to fill in. Published
 * as it is, it would describe the page with an instruction, so the validator reports it and every read of
 * an author, a date, a site name or an entity treats it as empty (isPlaceholder).
 */
export const PLACEHOLDER_PREFIX = "REPLACE:";

/**
 * Is a value a starter's placeholder: a string that starts with "REPLACE:" (after white space)?
 * @param {*} v
 * @returns {boolean}
 */
export function isPlaceholder(v) {
  return typeof v === "string" && v.trimStart().startsWith(PLACEHOLDER_PREFIX);
}

/** At most this many placeholder messages per block: a page full of them needs no longer list. */
const MAX_PLACEHOLDER_ISSUES = 20;
// Control, format (bidi, zero-width) and separator characters in page text quoted inside Needle's own
// sentence: shown escaped, as lib/geo.js and lib/ai-verdict.js quote page text, so a U+202E can't turn the
// sentence around.
const CONTROLS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
/** Page text quoted in a placeholder's message: at most max code points, controls escaped. */
const quoted = (s, max) => {
  const chars = Array.from(s);
  return (chars.length > max ? `${chars.slice(0, max).join("")}…` : s).replace(CONTROLS, (ch) => encodeURIComponent(ch));
};
/** A property name or a type in a placeholder's path, at most 40 characters: a page may use any key or type. */
const pathKey = (k) => quoted(k, 40);

/**
 * Every placeholder in one block, at most MAX_SCHEMA_DEPTH levels deep, as an error with its path:
 * "Article › author › name", "BreadcrumbList › itemListElement 2 › name" (an item's number only when the
 * list has more than one), and a node of an @graph by its type.
 * @param {*} raw - the block
 * @param {string[]} types - the block's own types
 * @returns {SchemaIssue[]}
 */
function placeholderIssues(raw, types) {
  const out = [];
  const walk = (v, path, depth) => {
    if (out.length >= MAX_PLACEHOLDER_ISSUES || depth > MAX_SCHEMA_DEPTH) return;
    if (typeof v === "string") {
      if (!isPlaceholder(v)) return;
      out.push({ level: "error", kind: "placeholder", msg: `${path.join(" › ")}: still says "${quoted(v.trim(), 60)}". Put in the real value from the page, or remove the property.` });
      return;
    }
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      const last = path.at(-1) ?? "";
      v.forEach((x, i) => walk(x, v.length > 1 ? [...path.slice(0, -1), `${last} ${i + 1}`.trim()] : path, depth + 1));
      return;
    }
    for (const [k, x] of Object.entries(v)) {
      if (k === "@graph" && Array.isArray(x)) {
        x.forEach((node, i) => walk(node, [...path, pathKey(normalizeTypes(node)[0] || `@graph ${i + 1}`)], depth + 2));
      } else {
        walk(x, [...path, pathKey(k)], depth + 1);
      }
    }
  };
  walk(raw, types.length ? [pathKey(types[0])] : [], 0);
  return out;
}

/**
 * @typedef {Object} ValidatedSchemaItem
 * @property {string} type - schema type label (may be comma-joined for @type arrays)
 * @property {Object} raw - the original parsed JSON-LD object
 * @property {string[]} types - normalized @type array
 * @property {SchemaIssue[]} issues
 */

// Google shows the software rich result only for apps with ratings or reviews. Without them the
// markup is still valid, so this is a note, never an error: telling people to add ratings they
// don't have would push them toward fake reviews.
// MobileApplication is checked by SoftwareApplication's rules (RULES_PASS_DOWN).
const RATING_FOR_RICH_RESULT = new Set(["SoftwareApplication", "WebApplication"]);

/**
 * Why a type's missing properties no longer cost a Google rich result, or null when they do.
 * A Question gives a Q&A result only as the mainEntity of a QAPage; under an FAQPage it is part of the retired FAQ result.
 */
function richResultGone(type, parentTypes) {
  if (NO_RICH_RESULT.has(type)) return "Google no longer shows this rich result.";
  if (type === "Question") {
    if (parentTypes.includes("FAQPage")) return "Google no longer shows FAQ rich results.";
    if (!parentTypes.includes("QAPage")) return "Google uses a Question for Q&A results only inside a QAPage.";
  }
  return null;
}

/**
 * Required, rich-result and recommended checks for one typed node; `where` prefixes the messages.
 * opts.types: the types to check it as (an untyped nested offer as an Offer); opts.omit: required properties
 * that don't apply here; opts.requiredOnly: no warnings, notes or recommendations; opts.noRichResult: why this
 * node gives no rich result here, which makes its missing properties notes (see richResultGone).
 */
function checkNode(obj, issues, where = "", parentTypes = [], { types = normalizeTypes(obj), omit = [], requiredOnly = false, noRichResult = null } = {}) {
  const missing = (anyOf) => !anyOf.some(p => hasProp(obj, p));
  const names = (anyOf) => anyOf.map(p => `"${p}"`).join(" or ");
  // A property a type of this node already reported is not reported again for rules it only inherits.
  const said = new Set();
  const push = (issue, key, inherited) => {
    if (inherited && said.has(key)) return;
    said.add(key);
    issues.push(issue);
  };
  for (const { rules: type, label: own, inherited } of ruleTypes(types)) {
    const label = `${where}${own}`;
    const gone = noRichResult ?? richResultGone(type, parentTypes);
    (REQUIRED_BY_TYPE[type] || []).filter((prop) => !omit.includes(prop)).forEach(prop => {
      const anyOf = [].concat(prop); // a nested array means Google needs any one of these
      if (!missing(anyOf)) return;
      push(gone
        ? { level: "note", msg: `${label}: missing ${names(anyOf)}. ${gone}` }
        : { level: "error", msg: `${label}: missing required ${names(anyOf)}` }, `${gone ? "note" : "error"} ${names(anyOf)}`, inherited);
    });
    if (requiredOnly) continue;
    (WARN_BY_TYPE[type] || []).forEach(({ props, why }) => {
      if (missing(props)) push({ level: "warn", msg: `${label}: missing ${names(props)}. ${why}.` }, `warn ${names(props)}`, inherited);
    });
    if (RATING_FOR_RICH_RESULT.has(type) && !hasProp(obj, "aggregateRating") && !hasProp(obj, "review")) {
      push({ level: "note", msg: `${label}: no star-rating rich result without real ratings or reviews ("aggregateRating" or "review"). Fine without them; never add made-up ones.` }, "rating", inherited);
    }
    (RECOMMENDED_BY_TYPE[type] || []).forEach(prop => {
      const anyOf = [].concat(prop);
      if (missing(anyOf)) push({ level: "info", msg: `${label}: missing recommended ${names(anyOf)}` }, `info ${names(anyOf)}`, inherited);
    });
  }
}

/** A product, or a software app Google shows a rich result for: its offers need a price. */
const sellsOffers = (types) => types.some((t) => isSchemaType(t, "Product") || (isSchemaType(t, "SoftwareApplication") && !RULES_STOP.has(t)));

/**
 * What Google checks where real markup puts it: inside the item. Each nested value of these properties is
 * checked by the rules of its type; one without a type as that type. Google's product snippets: "A nested Offer
 * or AggregateOffer to sell the product", which needs "price or priceSpecification.price"; its review snippets: a
 * review or an aggregate rating "nested into another schema.org type" omits itemReviewed.
 */
const NESTED = [
  // Any kind of Offer (an AggregateOffer by its own rules). A software app's offer only needs its price: the
  // currency and availability notes are for product snippets.
  { prop: "offers", as: "Offer", accepts: (t) => isSchemaType(t, "Offer"), when: sellsOffers, requiredOnly: (types) => !types.some((t) => isSchemaType(t, "Product")) },
  { prop: "aggregateRating", as: "AggregateRating", accepts: (t) => t === "AggregateRating", selfServing: true },
  { prop: "review", as: "Review", accepts: (t) => t === "Review", omit: ["itemReviewed"], selfServing: true }
];

/**
 * Google's review snippets: "If the entity that's being reviewed controls the reviews about itself, their pages that
 * use LocalBusiness or any other type of Organization structured data are ineligible for star review feature"; a
 * business or an organisation gets them only on "sites that capture reviews about other" ones. Needle can't tell
 * those sites apart, and most pages with a business's markup are its own, so a gap in a review or rating nested in
 * an organisation is a note: an error would push owners to add stars to their testimonials.
 */
const SELF_SERVING = "Google shows no review stars for a business's reviews of itself, only on sites that review other businesses (its rule on self-serving reviews). Never add made-up ratings.";

/** A reference to a node elsewhere ({"@id": "#offer"}): that node is checked where it is. */
const isReference = (v) => typeof v["@id"] === "string" && Object.keys(v).every((k) => k === "@id" || k === "@type");

/**
 * Checks the offers, aggregate rating and reviews nested in one checked node, each message once however many
 * offers repeat it: "Product › offers › Offer: missing required …".
 */
function checkNested(node, issues, where) {
  const types = normalizeTypes(node);
  if (!types.length) return;
  const said = new Set(issues.map((i) => i.msg));
  for (const { prop, as, accepts, when, omit = [], requiredOnly, selfServing } of NESTED) {
    if (when && !when(types)) continue;
    const noRichResult = selfServing && types.some(isOrgType) ? SELF_SERVING : null;
    for (const v of [].concat(node[prop] ?? [])) {
      if (!v || typeof v !== "object" || Array.isArray(v) || isReference(v)) continue;
      const own = normalizeTypes(v);
      if (own.length && !own.some(accepts)) continue;
      const found = [];
      checkNode(v, found, `${where}${types[0]} › ${prop} › `, types, { types: own.length ? own : [as], omit, requiredOnly: !!requiredOnly?.(types), noRichResult });
      for (const issue of found) if (!said.has(issue.msg)) { said.add(issue.msg); issues.push(issue); }
    }
  }
}

/**
 * The page's main thing is often nested: WebPage → mainEntity → SoftwareApplication.
 * Google reads it there too, so it gets the same checks as a top-level block.
 */
function* mainEntities(obj, depth = 0, prefix = "") {
  if (depth > 3) return;
  const list = [].concat(obj?.mainEntity || []);
  const parentTypes = normalizeTypes(obj);
  for (const [i, e] of list.entries()) {
    if (e && typeof e === "object" && normalizeTypes(e).length) {
      const where = `${prefix}${entityLabel(e, i, list.length)} › `;
      yield { node: e, where, parentTypes };
      yield* mainEntities(e, depth + 1, where);
    }
  }
}

/**
 * A JSON-LD value as text: a string, a language-tagged value ({"@value": "…", "@language": "nl"}) or the first
 * text in an array. Anything else (a number, null, an object) is "": a page may put any JSON value anywhere.
 * @param {*} v
 * @returns {string}
 */
function textOf(v) {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((x) => (Array.isArray(x) ? "" : textOf(x))).find((t) => t.trim()) ?? "";
  return typeof v?.["@value"] === "string" ? v["@value"] : "";
}

/** "mainEntity", or "mainEntity 3 "Why is…"" when there are several, so each message says which one. */
function entityLabel(e, i, count) {
  if (count < 2) return "mainEntity";
  const name = textOf(e.name).trim();
  return `mainEntity ${i + 1}${name ? ` "${name.length > 40 ? `${name.slice(0, 40)}…` : name}"` : ""}`;
}

/**
 * Validate JSON-LD blocks against per-type required and recommended properties,
 * including the block's mainEntity and the offers, aggregate rating and reviews nested in them.
 * @param {Array<{type: string, raw: Object}>} items - extracted schema blocks
 * @returns {ValidatedSchemaItem[]}
 */
export function validateSchema(items) {
  return items.map(item => {
    const issues = [];
    const types = normalizeTypes(item.raw);
    const obj = item.raw || {};

    if (!obj["@context"]) {
      issues.push({ level: "error", msg: "Missing @context" });
    } else if (typeof obj["@context"] === "string" && !/schema\.org/.test(obj["@context"])) {
      issues.push({ level: "warn", msg: `@context is "${obj["@context"]}", expected schema.org` });
    }

    if (!types.length) {
      issues.push({ level: "error", msg: "Missing @type" });
    }

    checkNode(obj, issues);
    checkNested(obj, issues, "");
    for (const { node, where, parentTypes } of mainEntities(obj)) {
      checkNode(node, issues, where, parentTypes);
      checkNested(node, issues, where);
    }
    issues.push(...placeholderIssues(item.raw, types));
    // An FAQ answer is an accepted answer; only a Q&A page may have suggested ones only.
    // (A question with no answer at all is already reported by the Question rule.)
    if (types.includes("FAQPage")) {
      const questions = [].concat(obj.mainEntity || []);
      for (const [i, q] of questions.entries()) {
        if (normalizeTypes(q).includes("Question") && !hasProp(q, "acceptedAnswer") && hasProp(q, "suggestedAnswer")) {
          issues.push({ level: "note", msg: `${entityLabel(q, i, questions.length)} › Question: missing "acceptedAnswer" (an FAQ answer). ${richResultGone("Question", types)}` });
        }
      }
    }

    return { ...item, issues, types };
  });
}

/**
 * @typedef {Object} FaqDuplicate
 * @property {string} question - original (un-normalized) question text
 * @property {number} count - how many times it appears across all FAQPage(s) on the page
 * @property {number[]} schemaIndexes - which schema block indexes contain this question
 */

/**
 * Detect duplicate FAQ questions within and across FAQPage schema blocks on a page.
 * Repeated questions are usually a template or plugin mistake worth cleaning up.
 *
 * Comparison is case-insensitive and trimmed.
 *
 * @param {Array<{type: string, raw: Object}>} items - extracted schema blocks
 * @returns {FaqDuplicate[]}
 */
export function detectFaqDuplicates(items) {
  /** @type {{text: string, originalName: string, schemaIdx: number}[]} */
  const questions = [];

  items.forEach((item, schemaIdx) => {
    const obj = item.raw || {};
    if (!normalizeTypes(obj).includes("FAQPage")) return;
    const entries = Array.isArray(obj.mainEntity)
      ? obj.mainEntity
      : (obj.mainEntity ? [obj.mainEntity] : []);
    entries.forEach(q => {
      const original = textOf(q?.name).trim();
      const norm = original.toLowerCase().replace(/\s+/g, " ");
      if (!norm) return;
      questions.push({ text: norm, originalName: original, schemaIdx });
    });
  });

  /** @type {Record<string, typeof questions>} */
  const grouped = {};
  questions.forEach(q => {
    (grouped[q.text] = grouped[q.text] || []).push(q);
  });

  return Object.values(grouped)
    .filter(refs => refs.length > 1)
    .map(refs => ({
      question: refs[0].originalName,
      count: refs.length,
      schemaIndexes: [...new Set(refs.map(r => r.schemaIdx))]
    }));
}

/**
 * How deep a walk over one JSON-LD block goes; an array counts as a level. Real markup needs far
 * fewer: the address of the author of an Article inside a WebPage is three levels down, four when
 * the authors are a list. JSON.parse builds any depth, and a block nested 4,000 levels deep would
 * otherwise overflow the stack and stop the audit.
 */
export const MAX_SCHEMA_DEPTH = 64;

/**
 * Recursively walk all schema objects and collect every @type value found,
 * including nested ones (e.g. PostalAddress inside Organization.address),
 * at most MAX_SCHEMA_DEPTH levels deep.
 * @param {Array<{type: string, raw: Object}>} items
 * @returns {string[]} sorted unique list of @type values
 */
// SCHEMA DETECTION COVERAGE (definitive reference)
// ------------------------------------------------------------------
// Sources scanned (all three combined into the "detected types" set):
//   1. JSON-LD <script type="application/ld+json"> blocks
//      - Top-level object
//      - @graph arrays
//      - Recursive walk through every nested property (so PostalAddress
//        inside Organization.address surfaces, ImageObject inside
//        Article.image surfaces, etc.) — handled by collectAllSchemaTypes
//   2. Microdata: any element with [itemtype]
//      - URL is stripped to bare name ("https://schema.org/Foo" → "Foo")
//      - Nested itemscopes ALL counted (querySelectorAll walks the whole tree)
//   3. RDFa: any element with [typeof] (space-separated, "schema:" prefix stripped)
//
// Content script emits:
//   - schema:          parsed JSON-LD objects (recursive types via collectAllSchemaTypes)
//   - microdataTypes:  flat array of types found via itemtype/typeof
//
// The suggester (suggestMissingSchemas) considers the UNION of JSON-LD types
// (recursively) AND microdata types. So a page that only declares
// BreadcrumbList in microdata does NOT get a duplicate "missing" suggestion.
// ------------------------------------------------------------------

/**
 * What a walk through JSON-LD goes into under node[key]: the value, without what `skip` leaves out.
 * @param {Set<string>|((key: string, node: Object, value: *) => boolean)} [skip] - properties whose values aren't
 *   walked, or a test of each value (one by one in a list)
 * @param {Object} node
 * @param {string} key
 * @returns {*}
 */
export function walkedValue(skip, node, key) {
  const v = node[key];
  if (!skip) return v;
  if (typeof skip !== "function") return skip.has(key) ? null : v;
  return Array.isArray(v) ? v.filter((x) => !skip(key, node, x)) : skip(key, node, v) ? null : v;
}

/**
 * Every type in the page's JSON-LD, nested ones too.
 * @param {Array<{raw: *}>} items - content.js's schema blocks
 * @param {Set<string>|((key: string, node: Object, value: *) => boolean)} [skip] - what isn't walked (walkedValue)
 * @returns {string[]} sorted
 */
export function collectAllSchemaTypes(items, skip) {
  const found = new Set();
  function walk(obj, depth) {
    if (depth > MAX_SCHEMA_DEPTH || !obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) { obj.forEach(o => walk(o, depth + 1)); return; }
    normalizeTypes(obj).forEach(t => found.add(t));
    for (const k in obj) {
      if (k === "@type" || k === "@context") continue;
      walk(walkedValue(skip, obj, k), depth + 1);
    }
  }
  items.forEach(item => walk(item.raw, 0));
  return [...found].sort();
}

/**
 * @typedef {Object} SchemaSuggestion
 * @property {string} type - schema type to add
 * @property {"high"|"medium"|"low"} priority
 * @property {string} reason - why it should be added
 */

// Properties that name another work: one the page cites or mentions. Its article markup isn't the page's.
const CITED_PROPS = new Set(["citation", "mentions"]);

/**
 * Properties that name a party other than the one that runs the page: what the page is about, mentions or reviews,
 * and another work it cites or that is about something on it (subjectOf, such as an interview with the site's
 * owner), whose publisher is someone else; a person's employer, workplace, school, groups and the body that
 * recognises their degree; a client (sourceOrganization), a sponsor or a funder; a product's brand, maker and
 * certifier; an event's performers, competitors, teams and attendees (and its venue: namesOtherParty); a recording's
 * artist and a film's or a play's cast and music. An organisation or a person found only there isn't the site's own,
 * in the Organization or Person suggestion and in the trust signals (lib/geo.js). Who writes, publishes, organises,
 * provides, sells or hires (author, creator, publisher, organizer, provider, seller, hiringOrganization) is often the
 * site itself, so those count. The older names schema.org replaced (performers, attendees, actors) are still read.
 */
const OTHER_PARTY_PROPS = new Set(["about", "mentions", "citation", "itemReviewed", "subjectOf",
  "worksFor", "workLocation", "alumniOf", "memberOf", "affiliation", "recognizedBy",
  "sourceOrganization", "sponsor", "funder", "brand", "manufacturer", "issuedBy",
  "performer", "performers", "competitor", "homeTeam", "awayTeam", "attendee", "attendees",
  "byArtist", "actor", "actors", "musicBy"]);

/**
 * Does node[key] name another party (OTHER_PARTY_PROPS)? An event's location is too: the venue, a stadium or a
 * cinema, doesn't run the site. An organisation's location is its own shop or office.
 * @param {Object} node
 * @param {string} key
 * @returns {boolean}
 */
export function namesOtherParty(node, key) {
  return OTHER_PARTY_PROPS.has(key) || (key === "location" && normalizeTypes(node).some((t) => isSchemaType(t, "Event")));
}

// A site's home page: "/", or a language's home such as /en/ or /nl-be/ (as content.js's isHomepage).
const HOME_PATH = /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i;

/**
 * The parties of an event or a work, where a venue's, a band's or a club's own site names itself: an event's venue
 * (its location), performers, competitors, teams and attendees, a recording's artist, a film's or a play's cast and
 * music. There an @id at the site's home (https://example.com/#venue) makes a party the site's own. What the page is
 * about, mentions, reviews or cites, an employer, a sponsor or a brand isn't the site's own by such an @id alone: a
 * hand-written graph gives a business it reviews an @id at its own root (/#acme) too, as 1.0.3 read them.
 */
const EVENT_AND_WORK_PARTIES = new Set(["location", "performer", "performers", "competitor", "homeTeam", "awayTeam",
  "attendee", "attendees", "byArtist", "actor", "actors", "musicBy"]);

/**
 * Who runs the site, read on the page at pageUrl: does a value name another party (namesOtherParty)? Not when it is
 * the site's own: its url is the home page of the page's own site, with or without www, or, as an event's or a work's
 * party (EVENT_AND_WORK_PARTIES), its @id is, written in full ("#venue" alone is at whatever page it is on). A venue's
 * site gives itself as its events' location, and a band's or a singer's site names them as an album's artist; a
 * ticket site or a record shop names them at their own site, or at a page of its own (/venues/the-pub/). Nor what an
 * About page is about, and on the home page what a page node (WebPage, ProfilePage …) or the WebSite is about: those
 * are about the one who runs the site, unless its url or full @id is on another site (a fan site's home page about a
 * club). Elsewhere a page can be about a business it reviews.
 * @param {string} [pageUrl]
 * @returns {(key: string, node: Object, value: *) => boolean} for walkedValue and collectAllSchemaTypes
 */
export function otherPartyTest(pageUrl) {
  let page = null;
  try { page = new URL(pageUrl); } catch { /* no address: nothing named as another party is the site's own */ }
  const host = (u) => u.hostname.toLowerCase().replace(/^www\./, "");
  const atOwnHome = (x) => {
    if (!page || typeof x !== "string" || !x.trim()) return false;
    try { const u = new URL(x.trim(), page); return /^https?:$/.test(u.protocol) && host(u) === host(page) && HOME_PATH.test(u.pathname); } catch { return false; }
  };
  const idAtOwnHome = (x) => typeof x === "string" && /^https?:\/\//i.test(x.trim()) && atOwnHome(x);
  const own = (key, v) => !!v && typeof v === "object"
    && ([].concat(v.url ?? []).some(atOwnHome) || (EVENT_AND_WORK_PARTIES.has(key) && idAtOwnHome(v["@id"])));
  // A url or an @id written in full on another site: a fan site's home page is about a club with a site of its own.
  const onOtherSite = (x) => { try { const u = new URL(String(x).trim()); return /^https?:$/.test(u.protocol) && host(u) !== host(page); } catch { return false; } };
  const elsewhere = (v) => !!page && !!v && typeof v === "object" && [...[].concat(v.url ?? []), v["@id"]].some((x) => typeof x === "string" && onOtherSite(x));
  const onHome = !!page && HOME_PATH.test(page.pathname);
  const ownAbout = (key, node, value) => key === "about" && !elsewhere(value)
    && (normalizeTypes(node).includes("AboutPage") || (onHome && normalizeTypes(node).some((t) => /Page$/.test(t) || t === "WebSite")));
  return (key, node, value) => namesOtherParty(node, key) && !own(key, value) && !ownAbout(key, node, value);
}

/**
 * Suggest schema types that should be added based on signals detected on the page.
 * @param {Object} onpage - on-page data with `schema` and `schemaSignals`
 * @returns {SchemaSuggestion[]}
 */
export function suggestMissingSchemas(onpage) {
  if (!onpage) return [];
  const existing = new Set([
    ...collectAllSchemaTypes(onpage.schema || []),
    ...(onpage.microdataTypes || [])
  ]);
  const has = (...types) => types.some(t => existing.has(t));
  // Who runs the site: not a band that plays at an event on the page, a brand it sells or a business it reviews.
  // content.js gives microdata and RDFa types as a flat list, so a nested one there counts wherever it is.
  const parties = new Set([...collectAllSchemaTypes(onpage.schema || [], otherPartyTest(onpage.url)), ...(onpage.microdataTypes || [])]);
  const s = onpage.schemaSignals || {};
  const out = [];

  // Google reads site names only from the home page of a domain or subdomain ("/"), not from a
  // language folder such as /en/: it doesn't support site names below the domain level.
  if (isSiteRoot(onpage.url) && !has("WebSite")) {
    out.push({
      type: "WebSite",
      priority: "high",
      reason: "Home page of the site. Add WebSite schema (name, url) here so Google can show your site name in results."
    });
  }

  // A personal site is run by a Person; either entity tells search engines who is behind it.
  if (s.isHomepage && ![...parties].some(isOrgType) && !parties.has("Person")) {
    out.push({
      type: "Organization or Person",
      priority: "high",
      reason: "Homepage that doesn't say who runs the site. Add Organization (name, url, logo, sameAs), or Person (name, url, sameAs) for a personal site, so search engines and AI answers can identify you."
    });
  }

  // A home page is the top of the trail: no breadcrumb to mark up.
  if (s.hasBreadcrumb && !s.isHomepage && !has("BreadcrumbList")) {
    out.push({
      type: "BreadcrumbList",
      priority: "high",
      reason: "Breadcrumb navigation visible on page but no BreadcrumbList schema. Add it for the breadcrumb trail in Google's desktop results."
    });
  }

  // A CV or team page often uses <article> and <time>, but its type is ProfilePage (or AboutPage), not Article.
  // A blog archive, news overview or search page shows <article> cards with dates: it lists articles, it isn't one.
  // A page marked up as any kind of Article (TechArticle, LiveBlogPosting …) has article markup: a second block
  // would make two articles of one page. A work the page only cites or mentions is not the page's.
  const ownTypes = [...collectAllSchemaTypes(onpage.schema || [], CITED_PROPS), ...(onpage.microdataTypes || [])];
  if (s.hasArticleTag && (s.hasPublishDate || s.hasAuthorByline) && !ownTypes.some(isArticleType) && !has("ProfilePage", "AboutPage", "ContactPage",
    "CollectionPage", "ItemList", "SearchResultsPage")) {
    out.push({
      type: "Article",
      priority: "high",
      reason: "<article> with author/date detected. Add Article (or BlogPosting/NewsArticle) schema with headline, author, datePublished, image."
    });
  }


  // Google indexes a video only on a watch page, whose main purpose is that one video.
  // content.js leaves out background videos (autoplay and muted, or looping, without controls).
  if (s.hasVideoEmbed && !has("VideoObject")) {
    out.push({
      type: "VideoObject",
      priority: "medium",
      reason: "Video on the page. If the video is the page's main content, add VideoObject (name, thumbnailUrl, uploadDate, contentUrl) so Google can show it as a video result."
    });
  }

  // Not when the page's markup already describes a business, also one it only names (a restaurant it reviews, a
  // match's stadium): the address and phone are most likely that business's, and its details are already there.
  if (s.hasAddress && s.hasPhone && ![...parties].some(isOrgType) && ![...existing].some((t) => isSchemaType(t, "LocalBusiness"))) {
    out.push({
      type: "LocalBusiness",
      priority: "medium",
      reason: "Address and phone found. Add LocalBusiness (name, address, telephone, openingHoursSpecification, geo) so Google can show your business details, for example in a knowledge panel."
    });
  }

  if (s.hasOpeningHours && [...existing].some((t) => isSchemaType(t, "LocalBusiness")) && !openingHoursDeclared(onpage.schema, otherPartyTest(onpage.url))
    && !(onpage.microdataTypes || []).includes("OpeningHoursSpecification")) {
    out.push({
      type: "LocalBusiness.openingHoursSpecification",
      priority: "low",
      reason: "Opening hours mentioned in content but missing openingHoursSpecification (or openingHours) in your LocalBusiness schema."
    });
  }

  if (s.hasRating && ![...existing].some((t) => isSchemaType(t, "Review") || isSchemaType(t, "AggregateRating"))) {
    out.push({
      type: "AggregateRating",
      priority: "medium",
      reason: "Star rating pattern detected. Add AggregateRating to the Product, or to the business being reviewed, for star snippets. Not eligible when a business marks up ratings about itself (Google's self-serving review rule)."
    });
  }

  if (s.ingredientHints && !has("Recipe")) {
    out.push({
      type: "Recipe",
      priority: "medium",
      reason: "Recipe-style ingredient list detected. Add Recipe (name, recipeIngredient, recipeInstructions, image) for recipe rich results."
    });
  }

  // No JobPosting suggestion: Google allows that markup only on a page with a single job posting,
  // never on a job list or careers page, and may take manual action. Page text can't tell those apart.

  return out;
}

/** Is this the home page of a domain or subdomain (path "/")? */
function isSiteRoot(url) {
  try { return new URL(url).pathname === "/"; } catch { return false; }
}

/** Does a node of the page's JSON-LD give opening hours (OPENING_HOURS), also one nested as a page's mainEntity? */
function openingHoursDeclared(items, otherParty = () => false) {
  // Only a business's own hours count: a node under LocalBusiness, found at any depth (a WebPage's mainEntity), but
  // not inside another party (an event's venue, a restaurant the page reviews), whose hours aren't the site's.
  const walk = (v, depth) => {
    if (depth > MAX_SCHEMA_DEPTH || !v || typeof v !== "object") return false;
    if (Array.isArray(v)) return v.some((x) => walk(x, depth + 1));
    if (normalizeTypes(v).some((t) => isSchemaType(t, "LocalBusiness")) && OPENING_HOURS.some((p) => hasProp(v, p))) return true;
    return Object.entries(v).some(([k, x]) => !otherParty(k, v, x) && walk(x, depth + 1));
  };
  return (items || []).some((item) => walk(item?.raw, 0));
}

/** A node's @type values without a schema.org prefix ("https://schema.org/Product" is Product). */
function normalizeTypes(obj) {
  if (!obj || typeof obj !== "object") return [];
  const t = obj["@type"];
  if (!t) return [];
  return [].concat(t).filter(x => typeof x === "string").map(bareType).filter(Boolean);
}

/**
 * The nodes of one parsed JSON-LD block. JSON-LD allows a top-level array, "@graph" as an array
 * or as one node, and an array of such documents; a node keeps the @context of the document
 * around it. null, {} and other non-objects hold no structured data, so they give no node.
 * content.js keeps a copy (an injected script can't import): change both together.
 * @param {*} parsed - what JSON.parse returned
 * @param {*} [context] - the @context of the enclosing document
 * @returns {Object[]}
 */
export function flattenJsonLd(parsed, context, depth = 0) {
  // Nested arrays and @graph past 64 levels are a hostile page, not structured data.
  if (depth > 64) return [];
  if (Array.isArray(parsed)) return parsed.flatMap((p) => flattenJsonLd(p, context, depth + 1));
  if (!parsed || typeof parsed !== "object" || !Object.keys(parsed).length) return [];
  if (parsed["@graph"] !== undefined) return flattenJsonLd([].concat(parsed["@graph"]), parsed["@context"] ?? context, depth + 1);
  return [context && !parsed["@context"] ? { "@context": context, ...parsed } : parsed];
}

/** Is the property there and not empty? "a.b" means b inside a (or inside any item of a). */
function hasProp(obj, prop) {
  if (!obj || typeof obj !== "object") return false;
  const dot = prop.indexOf(".");
  if (dot > 0) return [].concat(obj[prop.slice(0, dot)] ?? []).some(v => hasProp(v, prop.slice(dot + 1)));
  const v = obj[prop];
  if (v === undefined || v === null || v === "") return false;
  if (Array.isArray(v) && v.length === 0) return false;
  return true;
}
