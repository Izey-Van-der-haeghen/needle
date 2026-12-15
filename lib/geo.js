import { isAllowedByRobots } from "./robots.js";
import { isArticleLike } from "./image-rules.js";
import { isOrgType, isArticleType, bareType, MAX_SCHEMA_DEPTH, isPlaceholder, namesOtherParty, otherPartyTest, walkedValue } from "./schema-validator.js";
import { isAboutLink, isContactLink, isAboutSection, isContactSection, isPrivacyLink, countSources, authorPageLink,
  isAboutPage, isContactPage, isPrivacyPage, isLegalNotice, isAuthorPage, isAboutLabel, isContactLabel, isPrivacyLabel, stripTitles } from "./trust-links.js";
import { urlKey, withoutTracking, siteOf } from "./urls.js";
import { AI_BOTS, keepsOutOfAnswers } from "./ai-bots.js";
import { QUESTION_WORDS } from "./terms.js";

// Control, format (bidi, zero-width) and separator characters in page text quoted inside Needle's own
// sentence: shown escaped, as lib/ai-verdict.js quotes robots.txt rules.
const CONTROLS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

// The AI bot list lives in lib/ai-bots.js; it is re-exported here for the AI tab, the findings and the labels.
export { AI_BOTS, keepsOutOfAnswers };

/**
 * Which AI bots robots.txt allows to fetch this page.
 * @param {{text?: string}|null} robotsTxt
 * @param {string} [path="/"] - the page's path and query, as for the Googlebot verdict
 * @returns {{bots: Array<{ua: string, vendor: string, kind: string, purpose: string, allowed: boolean|null, rule: string|null, unchecked?: true}>,
 *            blockedCount: number, blockedSearchCount: number, totalCount: number}}
 *   A bot's allowed is null (unchecked: true) when robots.txt was too complex to check for it in
 *   time (ROBOTS_MATCH_MS in lib/robots.js): neither allowed nor blocked, and not counted as blocked.
 */
export function analyzeAIAccess(robotsTxt, path = "/") {
  const text = robotsTxt?.text || "";
  const bots = AI_BOTS.map(bot => {
    const check = isAllowedByRobots(text, path || "/", bot.ua, bot.fallback);
    return { ...bot, allowed: check.allowed, rule: check.rule, ...(check.unchecked && { unchecked: true }) };
  });
  const blocked = bots.filter(b => b.allowed === false);
  return {
    // Cloudflare's managed robots.txt: its AI Crawl Control can also turn bots away at the
    // network level, with HTTP 403 or 402 as the site chooses (Cloudflare's "Manage AI crawlers"
    // page), which a browser can't see.
    cloudflareManaged: /BEGIN Cloudflare Managed/i.test(text),
    bots,
    blockedCount: blocked.length,
    blockedSearchCount: blocked.filter(keepsOutOfAnswers).length,
    totalCount: bots.length
  };
}

/**
 * Is a fetched file real, or the site's HTML page served for a missing URL
 * (a "soft 404")?
 * @param {{ok?: boolean, headers?: Record<string,string>, text?: string}} r
 */
function isRealTextFile(r) {
  if (!r || !r.ok) return false;
  if (/html/i.test(r.headers?.["content-type"] || "")) return false;
  return !/^\s*</.test(r.text || "");
}

/**
 * Probe /llms.txt and /llms-full.txt. Information only: Google says no special
 * file is needed for AI features, so it does not affect the score.
 * @param {string} origin - protocol + host, no trailing slash
 * @param {(requests: Array<{url: string, maxBytes?: number}>) => Promise<Array<Object>>} fetcher
 * @returns {Promise<{summary: {ok: boolean, size?: number, status?: number, error?: string},
 *                    full: {ok: boolean, size?: number, status?: number, error?: string}}>}
 */
export async function fetchLlmsTxt(origin, fetcher) {
  const [summary, full] = await fetcher([
    { url: `${origin}/llms.txt`, maxBytes: 64 * 1024 },
    { url: `${origin}/llms-full.txt`, maxBytes: 64 * 1024 }
  ]);
  const read = (r) => {
    if (isRealTextFile(r)) {
      const len = parseInt(r.headers?.["content-length"], 10);
      return { ok: true, size: Number.isFinite(len) ? len : (r.truncated ? null : (r.text || "").length) };
    }
    if (r?.status) return { ok: false, status: r.status };
    return { ok: false, error: r?.error || "Could not fetch" };
  };
  return { summary: read(summary), full: read(full) };
}

/**
 * Every object in a JSON-LD block, at most MAX_SCHEMA_DEPTH levels deep: a deeper block would
 * overflow the stack and stop the audit.
 * @param {(key: string, node: Object, value: *) => boolean} [skip] values that are not walked (walkedValue)
 */
function* walkSchema(node, skip, depth = 0) {
  if (depth > MAX_SCHEMA_DEPTH || !node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const n of node) yield* walkSchema(n, skip, depth + 1); return; }
  yield node;
  for (const k of Object.keys(node)) {
    const v = walkedValue(skip, node, k);
    if (v && typeof v === "object") yield* walkSchema(v, skip, depth + 1);
  }
}

// What names another party: a topic, an employer, school, client or brand, an event's performer, team or venue, a
// recording's artist (namesOtherParty, lib/schema-validator.js). An organisation found there is not the one that
// runs the page, and its dates, author and contact details aren't the page's.
const otherParty = (key, node) => namesOtherParty(node, key);

function typesOf(obj) {
  const t = obj?.["@type"];
  return [].concat(t || []).filter((x) => typeof x === "string").map(bareType);
}

/**
 * The author the page's schema names, where Google reads it: in @graph, in mainEntity or in an
 * Article inside a WebPage, also when the author is a reference ({"@id": …}) to a Person node
 * elsewhere on the page (Yoast writes it that way). Authors of things the page only mentions
 * or reviews don't count.
 * @param {Array<{raw: Object}>} schema - the page's JSON-LD nodes
 * @returns {string} the author's name (several joined with ", "), or ""
 */
export function schemaAuthor(schema) {
  // A starter's "REPLACE:" value is no name (docs-schema review M3).
  const text = (v) => (typeof v === "string" && !isPlaceholder(v) ? v.trim() : "");
  const byId = new Map();
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw)) {
      const id = node["@id"];
      if (typeof id === "string" && text(node.name) && !byId.has(id)) byId.set(id, text(node.name));
    }
  }
  const nameOf = (a) => (typeof a === "string" ? text(a) : text(a?.name) || byId.get(a?.["@id"]) || "");
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw, otherParty)) {
      if (!node.author) continue;
      const name = [].concat(node.author).map(nameOf).filter(Boolean).join(", ");
      if (name) return name;
    }
  }
  return "";
}

/**
 * The first author in the page's own schema, as a node: an author given only by "@id" is looked up
 * in the page's other blocks (a Yoast @graph names the Person once and points to it).
 * @param {Array<{raw: Object}>} schema
 * @returns {Object|null}
 */
export function schemaAuthorNode(schema) {
  const byId = new Map();
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw)) {
      const id = node["@id"];
      // The fullest node per @id: an Article's author reference ({name, @id}) often comes before the Person.
      if (typeof id === "string" && Object.keys(node).length > Object.keys(byId.get(id) || {}).length) byId.set(id, node);
    }
  }
  // The first node that names an author decides, as in schemaAuthor: a text author ("Jan Peeters")
  // has no node, and a later photo credit or commenter is someone else.
  // A starter's "REPLACE:" value is no name (docs-schema review M3).
  const text = (v) => (typeof v === "string" && !isPlaceholder(v) ? v.trim() : "");
  const named = (a) => (typeof a === "string" ? text(a) : text(a?.name));
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw, otherParty)) {
      const authors = [].concat(node.author || []).map((a) => (a && typeof a === "object" ? { ...(byId.get(a["@id"]) || {}), ...a } : a));
      if (!authors.some(named)) continue;
      return authors.find((a) => a && typeof a === "object" && named(a)) || null;
    }
  }
  return null;
}

/**
 * A page's date as the page wrote it. "2026-11-21T00:00:00+01:00" is 21 November: converting it to
 * UTC first (toISOString) would make it 20 November. Other formats are shown as written.
 * @param {string|number} v
 * @returns {string} YYYY-MM-DD, or the value as written
 */
export function dateAsWritten(v) {
  // JSON-LD may write {"@value": "2026-11-21", "@type": "Date"}.
  const first = Array.isArray(v) ? v[0] : v;
  const raw = first && typeof first === "object" ? first["@value"] ?? "" : first;
  const s = String(raw ?? "").trim();
  if (/^0000-00-00/.test(s)) return ""; // WordPress writes this for "no date"
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})(?!\d)/);
  if (iso) return iso[1];
  // Anything else ("05/11/2026", "2026-11", "Winter 2026") is shown as written: reading it as a date
  // would guess the day order or the timezone.
  return s;
}

/**
 * The page's own organisation or person: an employer (worksFor) or a client (sourceOrganization)
 * doesn't count, also when it is a separate @graph node that the mention points to by @id. A
 * personal site describes a Person (often as a ProfilePage's mainEntity), not an Organization; a
 * Person found only as author or creator also counts, since a guest author and the owner writing on
 * their own site look the same in schema, and leaving the owner out would be a false alarm.
 * @param {Array<{raw: Object}>} schema
 * @param {(key: string, node: Object, value: *) => boolean} others - what names another party (otherPartyTest)
 * @returns {{orgFound: Object|null, personFound: Object|null}}
 */
function siteEntity(schema, others) {
  // The site's own publisher (the publisher of the WebSite, its Blog, the page or an Article on it, not of a book
  // it reviews or sells) is never someone else: not when a page is "about" it (Yoast's home page about the person
  // the site represents), an author works for it, or a band's own site names the band as a concert's performer
  // or an album's artist. A page about a reviewed business does mention someone else. An @id at the site's
  // root (/#organization, Yoast's /#/schema/person/…) that a page is about is the site's own too; a
  // business under the page's path (…/acme/#business) is not. So is one whose url is the home of the page's own
  // site, and an event's or a work's party with a full @id there (otherPartyTest): a restaurant that gives itself by
  // @id as its events' location.
  const publishers = new Set();
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw, others)) {
      if (!typesOf(node).some((t) => t === "WebSite" || t === "Blog" || /Page$/.test(t) || isArticleType(t))) continue;
      for (const p of [].concat(node.publisher || [])) {
        if (typeof p?.["@id"] === "string") publishers.add(p["@id"]);
        else if (typeof p === "string") publishers.add(p);
      }
    }
  }
  const atRoot = (id) => { try { return new URL(id).pathname === "/"; } catch { return false; } };
  // A reference ({"@id": …}) is read with the node it points to, so that node's url counts (otherPartyTest).
  const byId = new Map();
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw)) {
      const id = node["@id"];
      if (typeof id === "string" && Object.keys(node).length > Object.keys(byId.get(id) || {}).length) byId.set(id, node);
    }
  }
  const mentioned = new Set();
  for (const s of schema || []) {
    for (const node of walkSchema(s.raw)) {
      const page = typesOf(node).some((t) => /Page$/.test(t));
      for (const [k, val] of Object.entries(node)) {
        for (const v of [].concat(val || [])) {
          if (!v?.["@id"] || !others(k, node, { ...(byId.get(v["@id"]) || {}), ...v })) continue;
          if (!publishers.has(v["@id"]) && !(page && k === "about" && atRoot(v["@id"]))) mentioned.add(v["@id"]);
        }
      }
    }
  }
  // A node named with a starter's "REPLACE:" value describes no one yet (docs-schema review M3).
  const isOwnCandidate = (node) => !(node["@id"] && mentioned.has(node["@id"])) && ![].concat(node.name ?? []).some(isPlaceholder);
  const first = (test) => {
    for (const s of schema || []) {
      for (const node of walkSchema(s.raw, others)) if (test(node) && isOwnCandidate(node)) return node;
    }
    return null;
  };
  // Yoast types a site that represents a person ["Person", "Organization"]: that is a person.
  const orgFound = first((node) => typesOf(node).some(isOrgType) && !typesOf(node).includes("Person"));
  const personFound = orgFound ? null : first((node) => typesOf(node).includes("Person"));
  return { orgFound, personFound };
}

// An address as written in schema: a string, or {"@id": "…"}; anything else, and a starter's "REPLACE:"
// value, is no address.
const schemaHref = (x) => {
  const s = (typeof x === "string" ? x : typeof x?.["@id"] === "string" ? x["@id"] : "").trim();
  return isPlaceholder(s) ? "" : s;
};

/**
 * The name in a byline: without "By", "Written by", "Door:" and the like in front, and without what follows
 * the name (" · 5 December 2026", " | 5 december 2026", " - Award news"). Titles ("mr.", "Dr.") and what
 * follows a comma stay: stripTitles takes the first off.
 * @param {*} byline - content.js's authorByline
 * @returns {string}
 */
export function bylineName(byline) {
  return String(byline || "")
    .replace(/^\s*(written by|an article by|article by|geschreven door|geschreven by|een artikel van|ecrit par|écrit par|un article de|publie par|publié par|geschrieben von|verfasst von|ein beitrag von|scritto da|escrito por|posted by|gepost door|by|door|par|von|di|por)\s*:?\s+/i, "")
    .split(/\s*[·|•–—]\s*|\s+-\s+|\s+(?=\d)/)[0];
}

/**
 * E-E-A-T signals: author and author details, dates, sources, About and contact, privacy policy,
 * and the organisation or person behind the site.
 * @param {Object} d - on-page data
 * @returns {Array<{label: string, ok: boolean, value: string, hint: string|null, failText?: string}>}
 *   failText: the signal's own word when it isn't ok, in place of the list's ("too few")
 */
export function analyzeEEAT(d) {
  const signals = [];
  // A byline, dates and sources belong on articles. A home, category, product or tool page needs
  // none, so there they are information only ("not scored"), not something missing.
  const article = isArticleLike(d);
  const pageUrl = typeof d.url === "string" ? d.url : "";
  // This page, also when the address bar carries a campaign tag (?fbclid=, ?utm_source=).
  const pageKey = (href) => urlKey(withoutTracking(String(href ?? "")));
  const samePage = (href) => !!pageUrl && !!pageKey(href) && pageKey(href) === pageKey(pageUrl);
  // The page's links, as content.js lists them. An older saved result has none: then the rows
  // that read links are left out rather than called missing. WordPress's toolbar, shown to a
  // logged-in owner ("About WordPress", "Support"), is not the site's.
  const haveLinks = Array.isArray(d.links?.details);
  const links = haveLinks ? d.links.details.filter((l) => l && !l.toolbar) : [];
  // What the page names as another party, unless it is named at the site's own home (otherPartyTest).
  const others = otherPartyTest(pageUrl);
  const { orgFound, personFound } = siteEntity(d.schema, others);
  const pageTypes = new Set((d.schema || []).flatMap((s) => [...walkSchema(s.raw, otherParty)].flatMap(typesOf)));

  // Who runs the site: an About page linked anywhere on the page (menus and footers count), a
  // one-page site's About section, or this page itself. A personal site's home page that describes
  // its owner (a ProfilePage, or a Person whose address is this home) is that person's About page.
  const here = { href: pageUrl, text: "" };
  let homePath = "";
  try { homePath = new URL(pageUrl).pathname; } catch { /* no address */ }
  const atHome = (x) => {
    if (!schemaHref(x)) return false;
    // http or https, with or without www.
    const host = (u) => u.hostname.toLowerCase().replace(/^www\./, "");
    try { const u = new URL(schemaHref(x), pageUrl); return host(u) === host(new URL(pageUrl)) && (u.pathname === "/" || u.pathname === homePath); } catch { return false; }
  };
  const ownerHome = /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(homePath) && !!personFound
    && (pageTypes.has("ProfilePage") || atHome(personFound.url) || atHome(personFound["@id"]));
  const sections = Array.isArray(d.sectionLinks) ? d.sectionLinks : [];
  // A link to this page itself: with a #section that content.js found, it is that section ("/#over"
  // on a one-page site); without one, it is this page's own menu link ("Over ons" on the About page),
  // so this page is the About (or contact) page.
  const hashOf = (href) => { try { const h = new URL(href).hash.slice(1); try { return decodeURIComponent(h); } catch { return h; } } catch { return ""; } };
  const sectionIds = new Set(sections.map((s) => String(s?.id ?? "")));
  // An empty href or a "#" placeholder (a dropdown's parent, a button not wired up) leads nowhere.
  const nowhere = (l) => l.broken || (/#$/.test(String(l.href || "")) && samePage(l.href));
  const toSection = (l) => samePage(l.href) && sectionIds.has(hashOf(l.href));
  const toItself = (l) => samePage(l.href) && !hashOf(l.href);
  const selfAbout = links.find((l) => !nowhere(l) && toItself(l) && isAboutLabel(l, pageUrl));
  const onAbout = pageTypes.has("AboutPage") || isAboutPage(pageUrl) || !!selfAbout;
  const aboutLinks = links.filter((l) => !nowhere(l) && !toSection(l) && !toItself(l) && isAboutLink(l, pageUrl));
  // A legal notice (Impressum) names who runs the site and how to reach them; the row says so
  // rather than "about page" when it is all there is.
  const legalOnly = (found) => found.length > 0 && found.every((l) => isLegalNotice(l));
  // A one-page site's About section counts before a legal notice in the footer.
  const aboutSection = (!aboutLinks.length || legalOnly(aboutLinks)) && sections.some((s) => isAboutSection(s, pageUrl));
  const about = onAbout || ownerHome || aboutLinks.length > 0 || aboutSection;
  const aboutWord = onAbout ? (isLegalNotice(here) || (selfAbout && isLegalNotice(selfAbout)) ? "this is the legal notice" : "this is the about page")
    : aboutLinks.length && !legalOnly(aboutLinks) ? "about page" : aboutSection ? "about section"
    : aboutLinks.length ? "legal notice" : ownerHome ? "home page about the owner" : "no about page";

  const authorFound = schemaAuthor(d.schema) || d.authorMeta || d.authorByline || null;
  signals.push({
    label: "Author byline",
    ok: !!authorFound,
    value: authorFound || "not detected",
    hint: !authorFound ? 'Name the author on the page, or add <meta name="author"> or Article.author in schema' : null,
    ...(!authorFound && !article ? { info: true } : {})
  });

  // What a reader (or an AI tool) can learn about that author. Google asks whether bylines "lead to
  // further information about the author". Only with an author: a missing byline is the row above.
  if (!authorFound) {
    signals.push({ label: "Author details", ok: false, info: true, value: "no author found", hint: null });
  } else {
    const node = schemaAuthorNode(d.schema);
    // Yoast types a site that represents a person ["Person", "Organization"]: that is a person.
    const orgAuthor = !typesOf(node || {}).includes("Person") && typesOf(node || {}).some(isOrgType);
    // The schema's url may be relative ("/autor/…"); "", "#" and this page itself lead nowhere new.
    const resolve = (x) => {
      const s = schemaHref(x);
      if (!s || s.startsWith("#")) return "";
      try { const u = new URL(s, pageUrl || undefined); return /^https?:$/.test(u.protocol) && !samePage(u.href) ? u.href : ""; } catch { return ""; }
    };
    const schemaUrl = [].concat(node?.url ?? []).map(resolve).find(Boolean) || "";
    const nameKey = (s) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
    // The names of the people who wrote it. Not an organisation's: a "VRT NWS" link to the home page
    // is no author page.
    // The meta author only when the schema names none: VRT's meta author is "VRT NWS".
    const fromSchema = schemaAuthor(d.schema);
    const byline = bylineName(d.authorByline);
    // "mr. Jan Peeters", "Rechtsanwalt Jürgen Weiß": the name without the title.
    const plainName = stripTitles(byline);
    // "Jane Doe, MD" may be linked whole or as "Jane Doe".
    const names = orgAuthor ? [] : [...(fromSchema ? fromSchema.split(", ") : [String(d.authorMeta || "")]), byline, byline.split(",")[0], plainName, plainName.split(",")[0]]
      .map(nameKey).filter((n) => n.length >= 3);
    const bylineLink = authorPageLink(d.authorLinks, pageUrl, names);
    const relAuthor = links.some((l) => l.author && /^https?:/i.test(l.href || "") && !samePage(l.href));
    // A byline link without a class or rel: a link in the content whose text is the author's name.
    const isRoot = (href) => { try { return /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(new URL(href).pathname); } catch { return true; } };
    const nameLink = names.length > 0 && links.some((l) => l.internal && names.includes(nameKey(l.text))
      && !/^(nav|header|footer)$/.test(l.context || "") && !isRoot(l.href) && !samePage(l.href));
    const text = (v) => [].concat(v ?? []).some((x) => typeof x === "string" && x.trim() && !isPlaceholder(x));
    // A sameAs on the site itself is no outside profile: WordPress fills the admin's Website field
    // with the site's address and Yoast copies it into sameAs. A deeper page there (a team page) is
    // an author page.
    const pageSite = (() => { try { return siteOf(new URL(pageUrl).hostname.replace(/^www\./, "")); } catch { return ""; } })();
    const onThisSite = (x) => { try { return !!pageSite && siteOf(new URL(x).hostname.replace(/^www\./, "")) === pageSite; } catch { return false; } };
    const sameAsOf = (n) => [].concat(n?.sameAs || []).filter((x) => typeof x === "string" && x.trim() && !isPlaceholder(x));
    const countSameAs = (n) => sameAsOf(n).filter((x) => !onThisSite(x)).length;
    // Only a page there about the author (/team/jan/, /jan-peeters/), not the site's home in a folder (/blog, /nl/).
    const ownTeamPage = (n) => sameAsOf(n).some((x) => onThisSite(x) && isAuthorPage(x, names));
    if (orgAuthor) {
      // A newsroom or company as author: its page is the site's About page (or its own url), and the
      // site's Organization schema speaks for it when it is the same organisation.
      const same = (o) => (typeof node["@id"] === "string" && node["@id"] === o["@id"]) || nameKey(node.name) === nameKey(o.name);
      let profiles = countSameAs(node);
      for (const s of d.schema || []) {
        for (const o of walkSchema(s.raw, otherParty)) if (typesOf(o).some(isOrgType) && same(o)) profiles = Math.max(profiles, countSameAs(o));
      }
      const pageWord = about ? aboutWord : schemaUrl || bylineLink || relAuthor ? "organisation page" : "no about page";
      const desc = text(node?.description);
      const ok = pageWord !== "no about page" || desc || profiles > 0;
      signals.push({
        label: "Author details",
        ok,
        value: [pageWord, desc ? "description" : "no description", profiles ? `${profiles} profile${profiles === 1 ? "" : "s"}` : "no profiles"].join(" · "),
        hint: ok ? null : "Link the byline to your About page, or give the organisation named as author a url and sameAs in its schema, so readers and AI tools can see who stands behind this",
        ...(!ok ? { failText: "missing" } : {}),
        ...(!ok && !article ? { info: true } : {})
      });
    } else {
      const authorPage = !!(bylineLink || relAuthor || nameLink || schemaUrl || ownTeamPage(node));
      const bio = text(node?.description) || (d.authorBio || 0) > 0;
      const role = text(node?.jobTitle);
      const profiles = countSameAs(node);
      const ok = authorPage || bio || profiles > 0;
      signals.push({
        label: "Author details",
        ok,
        value: [authorPage ? "author page" : "no author page", bio ? "bio" : role ? "role" : "no bio",
          profiles ? `${profiles} profile${profiles === 1 ? "" : "s"}` : "no profiles"].join(" · "),
        hint: ok ? null : "Link the byline to an author page, or add a short bio or the author's profiles (sameAs in the Person schema), so readers and AI tools can see who wrote this and what they know",
        ...(!ok ? { failText: role ? "too little" : "missing" } : {}),
        ...(!ok && !article ? { info: true } : {})
      });
    }
  }

  let publishedDate = null;
  let modifiedDate = null;
  // The page's own dates: top-level blocks and their main entity (an Article inside a WebPage),
  // not the dates of things the page only mentions.
  // A starter's "REPLACE:" value is no date (docs-schema review M3).
  const realDate = (v) => !!v && !isPlaceholder(dateAsWritten(v));
  d.schema?.forEach(s => {
    for (const obj of walkSchema(s.raw, otherParty)) {
      if (realDate(obj.datePublished)) publishedDate = publishedDate || obj.datePublished;
      if (realDate(obj.dateModified)) modifiedDate = modifiedDate || obj.dateModified;
    }
  });
  // As written; "" for WordPress's zero date or an empty list, which is no date at all.
  publishedDate = dateAsWritten(publishedDate || d.publishedMeta || "");
  modifiedDate = dateAsWritten(modifiedDate || d.modifiedMeta || "");
  signals.push({
    label: "Published date",
    ok: !!publishedDate,
    value: publishedDate || "not detected",
    hint: !publishedDate ? "Add Article.datePublished in schema or article:published_time" : null,
    ...(!publishedDate && !article ? { info: true } : {})
  });
  // A modified date the page shows ("Updated 20 November 2026", X14) that neither the structured data
  // nor the meta tags give. Not when a microdata dateModified marks it (or another) up: that one is readable.
  const visibleDates = Array.isArray(d.visibleDates) ? d.visibleDates : [];
  const marked = visibleDates.some((v) => v?.itemprop === true && v.role === "modified");
  const shownUpdate = !modifiedDate && !marked
    ? visibleDates.find((v) => v?.visible === true && v.role === "modified" && typeof v.text === "string" && v.text.trim()) : null;
  // The page's words, 100 code points at most, their controls escaped: a U+202E can't turn Needle's sentence around.
  const shownWords = shownUpdate ? Array.from([shownUpdate.label, shownUpdate.text].filter((w) => typeof w === "string" && w.trim()).join(" ").slice(0, 400)
    .replace(CONTROLS, (ch) => encodeURIComponent(ch))).slice(0, 100).join("") : "";
  const modifiedHint = "Add Article.dateModified in schema or article:modified_time";
  signals.push({
    label: "Modified date",
    ok: !!modifiedDate,
    value: modifiedDate || "not detected",
    hint: modifiedDate ? null : shownWords
      ? `The page shows "${shownWords}", but its structured data and meta tags have no modified date. ${modifiedHint}.`
      : modifiedHint,
    // The hint without the page's words, for the trust-signals finding: Fix this first and the copies quote it.
    ...(!modifiedDate && shownWords ? { plainHint: modifiedHint } : {}),
    ...(!modifiedDate && !article ? { info: true } : {})
  });

  // Sources: distinct external links in the main content, without share buttons, social links,
  // paid links and comment links. Without the link list (an older saved result), the old count.
  let ext = d.externalLinkCount || 0;
  let citeValue = `${ext} external link${ext === 1 ? "" : "s"}`;
  if (haveLinks) {
    const { sources, left } = countSources(links, [pageUrl, typeof d.canonical === "string" ? d.canonical : ""]);
    ext = sources;
    const notCounted = [[left.share, "share link"], [left.social, "social link"], [left.sponsored, "sponsored link"], [left.ugc, "comment link"]]
      .filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`);
    citeValue = `${ext} source${ext === 1 ? "" : "s"}${notCounted.length ? ` (${notCounted.join(", ")} not counted)` : ""}`;
  }
  signals.push({
    label: "External citations",
    ok: ext >= 3,
    value: citeValue,
    hint: ext < 3 ? "Link to the sources behind your figures and claims, so readers and AI tools can check where they come from" : null,
    // One or two links are there, just fewer than three: "too few", not "missing".
    ...(ext < 3 ? { failText: ext ? "too few" : "missing" } : {}),
    ...(ext < 3 && !article ? { info: true } : {})
  });

  if (haveLinks) {
    // How to reach the site: a contact page, email address or phone number, linked anywhere on the
    // page; on the contact page itself, the page counts.
    const selfContact = links.find((l) => !nowhere(l) && toItself(l) && isContactLabel(l, pageUrl));
    const onContact = pageTypes.has("ContactPage") || isContactPage(pageUrl) || !!selfContact;
    const contactLinks = links.filter((l) => !nowhere(l) && !toSection(l) && !toItself(l) && isContactLink(l, pageUrl));
    const contactLink = contactLinks.find((l) => !isLegalNotice(l)) || contactLinks[0];
    const contactSection = (!contactLink || isLegalNotice(contactLink)) && sections.some(isContactSection);
    let schemaContact = false;
    for (const s of d.schema || []) {
      for (const node of walkSchema(s.raw, others)) {
        const real = (v) => !!v && !isPlaceholder(v);
        if (typesOf(node).includes("ContactPoint") || node.contactPoint || ((typesOf(node).some(isOrgType) || typesOf(node).includes("Person")) && (real(node.email) || real(node.telephone)))) schemaContact = true;
      }
    }
    const contactWord = onContact ? (isLegalNotice(here) || (selfContact && isLegalNotice(selfContact)) ? "this is the legal notice" : "this is the contact page")
      : contactSection ? "contact section"
      : !contactLink ? (schemaContact ? "contact details in schema" : "no contact")
      : /^mailto:/i.test(contactLink.href) ? "email" : /^tel:/i.test(contactLink.href) ? "phone"
      : isLegalNotice(contactLink) ? "legal notice" : "contact page";
    const contact = contactWord !== "no contact";
    const why = ": readers, and Google's quality raters, look for who runs a site and how to reach them";
    signals.push({
      label: "About & contact",
      ok: about && contact,
      // An Impressum alone is one page, not an About page and a contact page.
      value: aboutWord === contactWord && /legal notice/.test(aboutWord) ? aboutWord : `${aboutWord} · ${contactWord}`,
      hint: about && contact ? null
        : !about && !contact ? `Link to an About page and a contact page or email address, for example in the footer${why}`
        : !about ? `Link to an About page that says who runs the site, for example in the footer${why}`
        : `Link to a contact page, an email address or a phone number, for example in the footer${why}`,
      ...(about && contact ? {} : { failText: about || contact ? "incomplete" : "missing" })
    });

    const thisPolicy = isPrivacyPage(pageUrl) || links.some((l) => !nowhere(l) && toItself(l) && isPrivacyLabel(l));
    const privacy = thisPolicy || links.some((l) => isPrivacyLink(l, pageUrl));
    signals.push({
      label: "Privacy policy",
      ok: privacy,
      value: thisPolicy ? "this is the privacy policy" : privacy ? "linked" : "not linked",
      hint: privacy ? null : "Link to your privacy policy from every page, for example in the footer: it tells readers who handles their data and how, and in the EU the GDPR requires that information wherever a site collects personal data"
    });
  }

  if (personFound) {
    const personSameAs = [].concat(personFound.sameAs || []).filter((x) => x && !isPlaceholder(x));
    signals.push({
      label: "Person entity",
      ok: personSameAs.length > 0,
      value: personSameAs.length ? `${personSameAs.length} sameAs link${personSameAs.length === 1 ? "" : "s"}` : "no sameAs",
      hint: personSameAs.length ? null : "Add sameAs links (LinkedIn, GitHub, your profiles) to your Person schema"
    });
    return signals;
  }
  const sameAs = [].concat(orgFound?.sameAs || []).filter((x) => x && !isPlaceholder(x));
  const hasOrgLogo = !!orgFound?.logo && !isPlaceholder(orgFound.logo) && !isPlaceholder(orgFound.logo?.url);
  signals.push({
    label: "Organization entity",
    ok: !!orgFound && sameAs.length > 0 && hasOrgLogo,
    value: !orgFound ? "no Organization schema"
      : `${hasOrgLogo ? "logo" : "no logo"} · ${sameAs.length ? `${sameAs.length} sameAs link${sameAs.length === 1 ? "" : "s"}` : "no sameAs"}`,
    hint: !orgFound ? "Add Organization schema with name, url, logo and sameAs (your social profiles)"
      : !sameAs.length ? "Add sameAs links (LinkedIn, Wikipedia, social profiles) to your Organization schema"
      : !hasOrgLogo ? "Add a logo to your Organization schema"
      : null
  });

  return signals;
}

// A question mark in any script (？ ؟ and the Greek ;), or a heading that starts with a question
// word in Needle's languages (English, Dutch, French, German, Spanish, Italian).
const QUESTION_MARK = /[?？؟]|[\u0370-\u03FF\u1F00-\u1FFF][^;]*[;\u037E]\s*$/u;
// No list word holds a sign that means something in a regular expression but "-", which doesn't outside [ ].
const QUESTION_WORD = new RegExp(`^(${QUESTION_WORDS.join("|")})(\\s|$)`, "iu");
/** Is a heading phrased as a question? */
export const isQuestion = (text) => { const t = String(text || "").trim(); return QUESTION_MARK.test(t) || QUESTION_WORD.test(t); };

/**
 * How easy the page is to quote: question headings, lists, tables.
 * @param {Object} d - on-page data
 * @returns {Array<{label: string, ok: boolean, info?: boolean, value: string, hint: string|null}>}
 *   info: shown for information only, not a problem and not in the score
 */
export function analyzeCitability(d) {
  const checks = [];

  const headings = d.headings || [];
  const questionHeadings = headings.filter(h => isQuestion(h.text));
  checks.push({
    label: "Question-based headings",
    ok: questionHeadings.length >= 2,
    value: `${questionHeadings.length} of ${headings.length}`,
    hint: questionHeadings.length < 2 ? "Phrase some headings as the questions people ask, and answer them right below" : null
  });

  const lists = d.listCount || 0;
  checks.push({
    label: "Lists in the content",
    ok: lists >= 1,
    value: `${lists} list${lists === 1 ? "" : "s"} outside menus`,
    hint: lists === 0 ? "Steps, options and key facts are easier to quote as a list" : null
  });

  // Most pages need no table: shown for information, never amber, not in the score.
  const tables = d.tableCount || 0;
  checks.push({
    label: "Data tables",
    ok: tables >= 1,
    info: true,
    value: `${tables} table${tables === 1 ? "" : "s"}`,
    hint: null
  });

  return checks;
}

// Points the AI readiness score loses per item. AI_SCORE_NOTE explains them in the AI tab and the report.
const COST = { blockedSearchBot: 10, trustSignal: 5, quotable: 4 };

/** How the AI readiness score is made, in words. */
export const AI_SCORE_NOTE = `Each blocked AI answer bot costs ${COST.blockedSearchBot} points, each missing trust signal ${COST.trustSignal} and each missing quotable structure ${COST.quotable} (data tables don't count). Blocking training bots doesn't affect answers.`;

/**
 * Combine the GEO checks into one 0–100 AI readiness score. Of the bots, only
 * blocked search-type AI bots cost points; llms.txt and FAQ schema are not inputs,
 * because Google says neither is needed for AI features.
 * @param {ReturnType<typeof analyzeAIAccess>} aiAccess
 * @param {Array<{ok: boolean}>} eeat
 * @param {Array<{ok: boolean}>} citability
 * @returns {{score: number, level: "good"|"warn"|"bad"}}
 */
export function aiReadinessScore(aiAccess, eeat, citability) {
  let score = 100;
  score -= (aiAccess.blockedSearchCount || 0) * COST.blockedSearchBot;
  score -= eeat.filter(s => !s.ok && !s.info).length * COST.trustSignal;
  score -= citability.filter(c => !c.ok && !c.info).length * COST.quotable;
  score = Math.max(0, Math.min(100, score));
  return { score, level: score >= 80 ? "good" : score >= 50 ? "warn" : "bad" };
}
