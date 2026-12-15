// X16 "JSON-LD starter" (notes: docs-schema.md section 4, trimmed by its review's S2; PLAN step 24): a
// starter block for each high-priority "Worth adding" suggestion, filled only with what a reader of the page
// sees (Google: "Don't mark up content that is not visible to readers of the page."). WebSite, Organization,
// BreadcrumbList and Article get one; the other suggestions keep their line without a starter. A value the
// page doesn't show is a "REPLACE:" placeholder, never a guess: Needle's validator reports one that is
// published (schema-placeholder), and every read of an author, a date, a site name or an entity treats it as
// empty (isPlaceholder). A date the page shows is filled only when Needle's date check (lib/dates.js) would
// agree with it once pasted, and leave no other date the page shows unmatched. Logic only, no DOM;
// lib/views/schema-starter.js draws it.
import { validateSchema, isPlaceholder, bareType } from "./schema-validator.js";
import { bylineName } from "./geo.js";
import { stripTitles, authorPageLink } from "./trust-links.js";
import { withoutTracking, siteOf } from "./urls.js";
import { isSafeHttpUrl } from "./url-safety.js";
import { dateParts, dateFit, flaggedOnceFilled } from "./dates.js";

/** @typedef {{prop: string, value: string, from: string}} Filled - "headline", "Fietsen herstellen", "the H1" */
/** @typedef {{prop: string, why: string}} ToFill */
/**
 * @typedef {Object} Starter
 * @property {string} type - the block's @type
 * @property {Object} json - the block, as it is copied
 * @property {Filled[]} filled - each value taken from the page, and where from
 * @property {ToFill[]} toFill - each placeholder, and why Needle left it
 * @property {string[]} canAdd - recommended properties Needle left out rather than guess
 * @property {string} note - a line under the status, or ""
 */

const CONTEXT = "https://schema.org";
/** Content.js cuts headings at 200 code points: one that long may be cut, and a cut title is another title. */
const HEADING_MAX = 200;
/** A name longer than this is no site, organisation or person name. */
const NAME_MAX = 100;
/** content.js cuts the byline at 100 characters: a name that runs to that end may be cut. */
const BYLINE_MAX = 100;
/** An address longer than this is left for the reader to check and put in. */
const URL_MAX = 300;
/** A trail with more items is a menu taken for a breadcrumb (content.js returns none then too). */
const TRAIL_MAX = 12;

const PLACEHOLDER = {
  siteName: "REPLACE: your site's name, as the home page shows it",
  orgName: "REPLACE: your organisation's name, as the home page shows it",
  home: "REPLACE: your home page's address, such as https://www.example.com/",
  headline: "REPLACE: the article's title, as its H1 shows it",
  author: "REPLACE: the author's name, as the byline shows it",
  date: "REPLACE: the publication date readers see, as 2026-11-03 or 2026-11-03T09:00:00+01:00",
  crumbName: "REPLACE: the crumb's text, as the trail shows it",
  crumbItem: "REPLACE: the address the crumb links to"
};

const codePoints = (s) => Array.from(s).length;
/** Text as a reader sees it: one space between words, composed the same way. */
const plain = (v) => (typeof v === "string" ? v.normalize("NFC").replace(/\s+/g, " ").trim() : "");
/** Text a starter may copy: there, not a placeholder, at most max code points. */
const usable = (v, max) => { const s = plain(v); return s && !isPlaceholder(s) && codePoints(s) <= max ? s : ""; };
/** An address a starter may copy: http(s), at most URL_MAX characters, without tracking parameters or fragment. */
function usableUrl(href) {
  if (typeof href !== "string" || !isSafeHttpUrl(href.trim())) return "";
  const clean = withoutTracking(href.trim());
  return clean.length <= URL_MAX ? clean : "";
}
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Is name in text as whole words (not "Bike" in "Bikes"), ignoring case? */
function showsName(text, name) {
  const t = plain(text);
  return !!t && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(name)}($|[^\\p{L}\\p{N}])`, "iu").test(t);
}
const typesOf = (node) => [].concat(node?.["@type"] ?? []).filter((t) => typeof t === "string").map(bareType);

/**
 * The site's name, when the page shows it: og:site_name, or the name in the page's own top-level WebSite
 * block, confirmed by the page title or a visible heading. The meta tag or the markup alone is not enough:
 * readers don't see them. An employer's or a brand's name in the markup (worksFor, brand) is never read.
 * @param {Object} onpage - content.js's result
 * @returns {{name: string, from: string}|null}
 */
export function siteNameOnPage(onpage) {
  const d = onpage || {};
  const candidates = [[d.og?.siteName, "og:site_name"],
    ...(Array.isArray(d.schema) ? d.schema : []).filter((s) => typesOf(s?.raw).includes("WebSite")).map((s) => [s.raw.name, "the page's WebSite markup"])];
  const headings = (Array.isArray(d.headings) ? d.headings : []).filter((h) => h && h.hidden === false);
  for (const [value, source] of candidates) {
    const name = usable(value, NAME_MAX);
    if (!name) continue;
    if (showsName(d.title, name)) return { name, from: `${source}, shown in the page title` };
    if (headings.some((h) => showsName(h.text, name))) return { name, from: `${source}, shown in a heading on the page` };
  }
  return null;
}

/** The site's home address: the canonical when it is this site's home page, else the page's origin. "" without one. */
function homeUrl(onpage) {
  if (!isSafeHttpUrl(onpage.url)) return "";
  const page = new URL(onpage.url);
  if (isSafeHttpUrl(onpage.canonical)) {
    const c = new URL(onpage.canonical);
    if (c.pathname === "/" && siteOf(c.hostname) === siteOf(page.hostname)) return `${c.origin}/`;
  }
  return `${page.origin}/`;
}

/** name and url for WebSite and Organization, with where each came from or why it is left. */
function siteFields(onpage, namePlaceholder, who) {
  const found = siteNameOnPage(onpage);
  const home = homeUrl(onpage);
  const filled = [];
  const toFill = [];
  if (found) filled.push({ prop: "name", value: found.name, from: found.from });
  else toFill.push({ prop: "name", why: `Needle found no ${who} name that the page shows in its title or a heading. Use the name the home page shows.` });
  if (home) filled.push({ prop: "url", value: home, from: "the home page's address" });
  else toFill.push({ prop: "url", why: "The page has no web address Needle can use. Put in the address of your home page." });
  return { name: found ? found.name : namePlaceholder, url: home || PLACEHOLDER.home, filled, toFill };
}

function webSite(onpage) {
  const f = siteFields(onpage, PLACEHOLDER.siteName, "site");
  return { type: "WebSite", json: { "@context": CONTEXT, "@type": "WebSite", name: f.name, url: f.url }, filled: f.filled, toFill: f.toFill,
    canAdd: ["alternateName: another name people know the site by, such as an abbreviation."], note: "" };
}

function organization(onpage) {
  const f = siteFields(onpage, PLACEHOLDER.orgName, "organisation");
  return { type: "Organization", json: { "@context": CONTEXT, "@type": "Organization", name: f.name, url: f.url }, filled: f.filled, toFill: f.toFill,
    canAdd: ["logo: the address of your logo, at least 112 × 112 pixels, if you have one.",
      "sameAs: the addresses of your organisation's own profiles on other sites, such as LinkedIn."],
    note: "For a site run by one person: Google documents a person's markup as a ProfilePage, with the Person as its mainEntity." };
}

/** The crumbs content.js read, without empty ones. */
const crumbsOf = (onpage) => (Array.isArray(onpage.breadcrumbTrail) ? onpage.breadcrumbTrail : [])
  .filter((c) => c && typeof c === "object" && typeof c.text === "string" && plain(c.text));

/** Does a crumb link to another site than the page's? Such links (a wrapper's social links) are no trail of this page. */
function leavesSite(crumbs, pageUrl) {
  if (!isSafeHttpUrl(pageUrl)) return false;
  const site = siteOf(new URL(pageUrl).hostname);
  return crumbs.some((c) => typeof c.href === "string" && isSafeHttpUrl(c.href) && siteOf(new URL(c.href).hostname) !== site);
}

function breadcrumbList(onpage) {
  const crumbs = crumbsOf(onpage);
  const json = { "@context": CONTEXT, "@type": "BreadcrumbList", itemListElement: [] };
  const toFill = [];
  const offSite = leavesSite(crumbs, onpage.url);
  if (crumbs.length < 2 || crumbs.length > TRAIL_MAX || offSite) {
    const found = offSite ? "The links Needle read as the breadcrumb trail lead to another site, so they are no trail of this page."
      : "Needle found no breadcrumb trail that the page shows.";
    for (const position of [1, 2]) {
      json.itemListElement.push({ "@type": "ListItem", position, name: PLACEHOLDER.crumbName, item: PLACEHOLDER.crumbItem });
      toFill.push({ prop: `itemListElement ${position} › name`, why: `${found} Use each crumb as the page shows it, from the home page down.` },
        { prop: `itemListElement ${position} › item`, why: "Put in the address each crumb links to." });
    }
    return { type: "BreadcrumbList", json, filled: [], toFill, canAdd: [], note: "" };
  }
  crumbs.forEach((c, i) => {
    const position = i + 1;
    const last = i === crumbs.length - 1;
    const name = c.cut ? "" : usable(c.text, NAME_MAX);
    const item = usableUrl(c.href);
    const node = { "@type": "ListItem", position, name: name || PLACEHOLDER.crumbName };
    if (!name) toFill.push({ prop: `itemListElement ${position} › name`, why: "The crumb's text is longer than Needle reads, or not a value. Use the crumb as the trail shows it." });
    // Google: "If item isn't included for the last item, Google uses the URL of the containing page."
    if (item) node.item = item;
    else if (!last) {
      node.item = PLACEHOLDER.crumbItem;
      toFill.push({ prop: `itemListElement ${position} › item`, why: "The crumb has no link Needle can use. Put in the address of the page it stands for." });
    }
    json.itemListElement.push(node);
  });
  const trail = crumbs.map((c) => plain(c.text)).join(" › ");
  return { type: "BreadcrumbList", json, filled: [{ prop: "itemListElement", value: trail, from: "the breadcrumb trail on the page" }], toFill, canAdd: [], note: "" };
}

// Lower-case words that belong to a name ("Vincent van Gogh", "Leonardo da Vinci").
const PARTICLE = /^(van|von|de|der|den|del|della|di|da|du|des|le|la|ter|ten|op|zu|bin|ibn|al|'t)$/u;
// A newsroom or an agency is no Person: "Door de redactie", "Par la rédaction", "By Staff", "BBC News", "Belga Nieuws".
const NEWSROOM = /(^|[^\p{L}])(redactie|r[ée]daction|redaktion|redacci[óo]n|redazione|editors?|editorial|staff|team|admin|administrator|news|nieuws|nachrichten|noticias|notizie|press|presse|pers|media|m[ée]dias|agency|agence|agentschap|agentur|newsroom|desk)($|[^\p{L}])/iu;
/** A word of a name: it starts with a capital or a letter without case (CJK, Arabic), or is a particle. */
const nameWord = (w) => PARTICLE.test(w) || /^[dl]['’]\p{Lu}/u.test(w) || (/^\p{L}/u.test(w) && (/^\p{Lu}/u.test(w) || w[0].toLowerCase() === w[0].toUpperCase()));
/** Does a word have upper and lower case (Latin, Greek, Cyrillic), unlike CJK or Arabic? */
const cased = (w) => w.toLowerCase() !== w.toUpperCase();

// What may follow a name in a byline and ends it: a status word ("Updated", also glued to the name when two
// spans meet: "DoeUpdated"), a month name with a day after it ("Dec 3", "Dec. 3"), or a button ("Follow").
const STATUS = "last updated|updated|published|posted|modified|bijgewerkt|gepubliceerd|geplaatst|mis à jour|publié|aktualisiert|veröffentlicht|actualizado|publicado|aggiornato|pubblicato";
const MONTH = "jan(?:uary|uari|vier|uar)?|feb(?:ruary|ruari|ruar)?|févr(?:ier)?|mar(?:ch)?|maart|mars|märz|apr(?:il)?|avr(?:il)?|may|mei|mai|jun(?:e|i)?|juin|jul(?:y|i)?|juil(?:let)?|aug(?:ust|ustus)?|août|sep(?:t(?:ember|embre)?)?|oct(?:ober|obre)?|okt(?:ober)?|nov(?:ember|embre)?|dec(?:ember)?|déc(?:embre)?|dez(?:ember)?";
const BUTTON = "follow|volg|volgen|suivre|folgen|seguir|segui|share|delen|partager|teilen|compartir|condividi";
const NAME_ENDS = new RegExp(`(?:\\s|(?<=\\p{Ll}))(?:${STATUS})(?![\\p{L}])|\\s(?:${MONTH})\\.?\\s*\\d|\\s(?:${BUTTON})(?![\\p{L}])`, "iu");
// A byline that starts with a status word puts the date first, and any name after it ("Updated Dec 3 by Jane
// Doe", "Publié le 3 décembre 2026 par Marie Dupont"): what comes before the date is no name.
const STATUS_FIRST = new RegExp(`^\\s*(?:${STATUS})(?![\\p{L}])`, "iu");
// "by", "door", "par" … with a word after it, later in the byline than the words read as the name: the byline
// names someone after the date ("Le 3 décembre 2026 par Marie Dupont"), so it holds more than a name.
const NAMED_LATER = /(?:^|[^\p{L}])(?:by|door|par|von|por|di|da)\s+\p{L}/iu;

const ORG_WHY = "The byline may name a newsroom, an agency or the site rather than a person. Use the author's full name if the page shows one, or remove author.";
const MORE_WHY = "The byline holds more than one name, or more than a name. Use the author's name only, without \"By\" or a title.";

/**
 * The one person a visible byline names, as Google asks for author.name: "only specify the name of the
 * author", without "By", a title or what follows (a date, "Updated", "Follow"). No name when the byline
 * names several people or more than a name, when it puts a status word or the date before the name ("Publié
 * le 3 décembre 2026 par …"), when content.js may have cut it inside the name, or when it
 * may name no person: a newsroom or an agency, the site itself, a name in capitals, or one word of a
 * script with case ("Reuters"; a CJK name is one word).
 * @param {string} byline
 * @param {string[]} siteNames - names of the site (og:site_name, the page's WebSite name)
 * @returns {{name: string|null, why: string}}
 */
function authorName(byline, siteNames) {
  const raw = String(byline || "");
  // After bylineName drops its own "Posted by", "Publié par": then the name comes first. A newsroom after the
  // status word ("Gepubliceerd door de redactie", "Published by Staff") is still a newsroom.
  if (STATUS_FIRST.test(bylineName(raw))) return { name: null, why: NEWSROOM.test(raw) ? ORG_WHY : MORE_WHY };
  const ends = raw.search(NAME_ENDS);
  const first = bylineName(ends > 0 ? raw.slice(0, ends) : raw);
  if (raw.length >= BYLINE_MAX && raw.trimEnd().endsWith(first.trimEnd())) return { name: null, why: MORE_WHY };
  // What follows the words read as the name: a date, a status word, and maybe the name itself.
  const rest = raw.slice(raw.indexOf(first) + first.length);
  // "Autor: José García": a short label before a colon.
  let name = stripTitles(plain(first).replace(/^[^:]{1,20}:\s*/u, ""));
  // "Jane Doe, MD", "Jan Peeters, journaliste": one word after the comma is a degree or a role.
  const comma = name.indexOf(",");
  if (comma >= 0) {
    if (!/^\S+$/u.test(name.slice(comma + 1).trim())) return { name: null, why: MORE_WHY };
    name = name.slice(0, comma).trim();
  }
  const words = name.split(" ").filter(Boolean);
  if (codePoints(name) < 2 || codePoints(name) > NAME_MAX || isPlaceholder(name)) return { name: null, why: MORE_WHY };
  const key = name.toLowerCase();
  if (NEWSROOM.test(name) || siteNames.some((n) => plain(n).toLowerCase() === key) || (cased(name) && name === name.toUpperCase())
    || (words.length === 1 && cased(name))) return { name: null, why: NAMED_LATER.test(rest) ? MORE_WHY : ORG_WHY };
  // A name doesn't end in a lower-case particle: "Gepost op", "Publié le" are the words before a date.
  if (!words.every(nameWord) || words.every((w) => PARTICLE.test(w)) || PARTICLE.test(words.at(-1))) return { name: null, why: MORE_WHY };
  return { name, why: "" };
}

// ISO 8601 as Google's examples write it: a day, or a day and a time with an optional zone.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,9})?)?(Z|[+-](0\d|1[0-4]):?[0-5]\d)?)?$/;
const isoDate = (v) => { const s = plain(v); return ISO_DATE.test(s) && dateParts(s).day !== "" ? s : ""; };

/**
 * The dates the page shows (content.js visibleDates, visible ones only): the published date when exactly one
 * is marked as published (publishedMarked) or the page shows only one date and it isn't marked as updated;
 * the modified date when exactly one is marked as updated. Without a published date, why: "none" shown, more
 * than one "marked" as published, only "updated" dates, or "several" dates of which none is marked as published.
 */
function shownDates(onpage) {
  const shown = (Array.isArray(onpage.visibleDates) ? onpage.visibleDates : [])
    .filter((v) => v && v.visible === true && typeof v.datetime === "string" && plain(v.datetime));
  const distinct = (list) => [...new Set(list.map((v) => plain(v.datetime)))];
  const marked = distinct(shown.filter((v) => v.role === "published"));
  const unmarked = distinct(shown.filter((v) => v.role !== "modified"));
  const published = marked.length === 1 ? marked[0] : !marked.length && distinct(shown).length === 1 && unmarked.length === 1 ? unmarked[0] : "";
  const modified = distinct(shown.filter((v) => v.role === "modified"));
  const publishedWhy = published ? "" : !shown.length ? "none" : marked.length > 1 ? "marked" : !unmarked.length ? "updated" : "several";
  return { published, publishedMarked: marked.length === 1, publishedWhy, modified: modified.length === 1 ? modified[0] : "" };
}

/** Why datePublished is left to fill in, by shownDates' reason. */
const PUBLISHED_WHY = {
  marked: "The page marks more than one date as published. Use the one readers see as the publication date.",
  updated: "The page shows only when it was updated, not when it was published. Use the date the article was first published.",
  several: "The page shows more than one date and none is marked as published. Use the date readers see as the publication date.",
  none: "The page shows no date a machine can read. Use the date readers see, as 2026-11-03."
};

/** How a reason names where the page gives a date of a role: its article: meta tag, or its own structured data. */
const otherDate = (source, role) => (source === "meta" ? `article:${role}_time` : "the page's structured data");

/**
 * Why a date the page shows can't be the starter's datePublished, or "" when it can. The article: meta tags
 * and the page's own structured data may confirm the date, never give it (docs-schema.md 4.2): Needle's date
 * check (lib/dates.js) must find nothing wrong with it once it is pasted. So it isn't after today, nor 2 or
 * more days from a published date there; and a date the page shows without a label isn't the one these name
 * as the update (seam review 2, reading-1).
 */
function publishedConflict(onpage, value, marked, now) {
  const fit = dateFit(onpage, value, "published", now);
  const shows = `The page shows ${dateParts(value).day}${marked ? " as published" : ""}`;
  if (fit.future) return `${shows}, which is after today. Use the date the article was first published.`;
  if (!marked && fit.otherRole && !fit.agrees) {
    const name = fit.otherRole.source === "meta" ? "article:modified_time" : "the dateModified in the page's structured data";
    const day = dateParts(value).day;
    const only = fit.otherRole.day === day ? `The only date the page shows is the same as ${name} (${day})`
      : `The only date the page shows, ${day}, is within a day of ${name} (${fit.otherRole.day})`;
    return `${only}, so it is probably when the article was last updated. Use the date it was first published.`;
  }
  if (fit.differs) return `${shows}, but ${otherDate(fit.differs.source, "published")} says ${fit.differs.day}. Use the date the article was first published, and make both say the same.`;
  return "";
}

/**
 * Why datePublished is left to fill in when the page shows another date that the starter's dates would leave
 * unmatched, or "": once the starter is pasted, Needle's date check compares that date with them and flags it.
 * So a starter that would make a dates-conflict is never called ready (review of step 27d).
 */
function alsoShown(onpage, published, modified, marked) {
  const others = flaggedOnceFilled(onpage, { published, modified });
  if (!others.length) return "";
  const day = dateParts(published).day;
  const one = others.length === 1;
  const list = `${others.map((o) => o.day).join(" and ")}${others.every((o) => o.role === "unknown") ? " without a label" : ""}`;
  return `The page shows ${day}${marked ? " as published" : ""}, and ${list}. Once the starter is in the page, Needle's date check will ask which ${one ? `date ${others[0].day} is` : "dates those are"}. If ${one ? "it" : "one"} is when the article was last updated, use it as dateModified, then use ${day} here.`;
}

/** The You can add line for a date the page shows as updated that can't be the starter's dateModified, or "" when it can. */
function modifiedConflict(onpage, value, now) {
  const fit = dateFit(onpage, value, "modified", now);
  const shows = `dateModified: the page shows ${dateParts(value).day} as updated`;
  if (fit.future) return `${shows}, which is after today. Add the date the article was last changed.`;
  if (fit.differs) return `${shows}, but ${otherDate(fit.differs.source, "modified")} says ${fit.differs.day}. Make both say the same, then add it.`;
  return "";
}

function article(onpage, now) {
  const filled = [];
  const toFill = [];
  const canAdd = [];
  const h1 = (Array.isArray(onpage.headings) ? onpage.headings : []).find((h) => h && h.level === 1 && h.hidden === false && plain(h.text));
  const headline = h1 ? usable(h1.text, HEADING_MAX - 1) : "";
  if (headline) filled.push({ prop: "headline", value: headline, from: "the H1" });
  else toFill.push({ prop: "headline", why: h1 ? "The H1 is 200 characters or more, so Needle didn't copy it. Use the article's title as the page shows it." : "Needle found no H1 that readers see. Use the article's title as the page shows it." });

  // Only a byline readers see: one hidden with CSS still has text (content.js bylineHidden).
  const shownByline = onpage.bylineHidden === false && plain(onpage.authorByline);
  const siteNames = [onpage.og?.siteName, ...(Array.isArray(onpage.schema) ? onpage.schema : []).filter((s) => typesOf(s?.raw).includes("WebSite")).map((s) => s.raw.name)]
    .filter((n) => typeof n === "string" && plain(n));
  const byline = shownByline ? authorName(onpage.authorByline, siteNames) : { name: null, why: "" };
  const { name } = byline;
  const author = { "@type": "Person", name: name || PLACEHOLDER.author };
  if (name) {
    filled.push({ prop: "author.name", value: name, from: "the byline" });
    const first = bylineName(onpage.authorByline);
    const url = usableUrl(authorPageLink(onpage.authorLinks, typeof onpage.url === "string" ? onpage.url : "", [first, stripTitles(first), name]));
    if (url) {
      author.url = url;
      filled.push({ prop: "author.url", value: url, from: "the byline's link" });
    } else canAdd.push("author.url: the address of a page about the author, if the site has one.");
  } else {
    toFill.push({ prop: "author.name", why: byline.why || "Needle found no byline that readers see. Use the author's name as the page shows it." });
  }

  const dates = shownDates(onpage);
  const shownModified = isoDate(dates.modified);
  const modifiedWhy = shownModified ? modifiedConflict(onpage, shownModified, now) : "";
  const modified = modifiedWhy ? "" : shownModified;
  const shownPublished = isoDate(dates.published);
  const publishedWhy = shownPublished ? publishedConflict(onpage, shownPublished, dates.publishedMarked, now)
    || alsoShown(onpage, shownPublished, modified, dates.publishedMarked) : "";
  const published = publishedWhy ? "" : shownPublished;
  if (published) filled.push({ prop: "datePublished", value: published, from: "the date shown on the page" });
  else {
    toFill.push({ prop: "datePublished", why: publishedWhy || (dates.published ? "The date the page shows isn't written as an ISO 8601 date in its datetime. Use the date readers see, as 2026-11-03."
      : PUBLISHED_WHY[dates.publishedWhy]) });
  }
  if (modified) filled.push({ prop: "dateModified", value: modified, from: "the date shown as updated" });
  else canAdd.push(modifiedWhy || "dateModified: the date the article was last changed, if the page shows it.");
  canAdd.push("image: the address of an image shown in the article, at least 50,000 pixels (width × height).",
    "author: if more than one author is named, add each as its own Person.");

  const json = { "@context": CONTEXT, "@type": "Article", headline: headline || PLACEHOLDER.headline, author, datePublished: published || PLACEHOLDER.date };
  if (modified) json.dateModified = modified;
  return { type: "Article", json, filled, toFill, canAdd, note: "Use BlogPosting or NewsArticle if that fits better." };
}

const BUILDERS = { "WebSite": webSite, "Organization or Person": organization, "BreadcrumbList": breadcrumbList, "Article": article };

/**
 * The starters for one suggestion from suggestMissingSchemas: one for WebSite, "Organization or Person"
 * (an Organization), BreadcrumbList and Article; none for the other types.
 * @param {{type: string}} suggestion
 * @param {Object} onpage - content.js's result
 * @param {{now?: Date|number}} [opts] - now: the day a shown date is "after today" from, as in the date check
 * @returns {Starter[]}
 */
export function buildStarters(suggestion, onpage, { now = new Date() } = {}) {
  const build = Object.hasOwn(BUILDERS, String(suggestion?.type)) ? BUILDERS[suggestion.type] : null;
  return build ? [build(onpage && typeof onpage === "object" ? onpage : {}, now)] : [];
}

/** Each placeholder's place in a block, as "author › name". */
function placeholderPaths(v, path = [], out = []) {
  if (typeof v === "string") { if (isPlaceholder(v)) out.push(path.join(" › ")); }
  else if (Array.isArray(v)) v.forEach((x, i) => placeholderPaths(x, [...path, String(i + 1)], out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) placeholderPaths(x, [...path, k], out);
  return out;
}

/**
 * Needle's validator on a starter: its placeholders apart from real problems (an error that is no
 * placeholder). The builders make no problem (tests/schema-starter-1.1.0.test.js, test 27).
 * @param {Starter} starter
 * @returns {{placeholders: string[], problems: string[]}}
 */
export function checkStarter(starter) {
  const [checked] = validateSchema([{ type: starter.type, raw: starter.json }]);
  return {
    placeholders: placeholderPaths(starter.json),
    problems: checked.issues.filter((i) => i.level === "error" && i.kind !== "placeholder").map((i) => i.msg)
  };
}

/**
 * What a starter's tag and status line say, and whether Copy works: ready, to fill in, or not ready.
 * @param {Starter} starter
 * @param {{placeholders: string[], problems: string[]}} check - checkStarter's answer
 * @returns {{kind: "good"|"warn"|"bad", tag: string, text: string, canCopy: boolean}}
 */
export function starterStatus(starter, check) {
  if (check.problems.length) {
    return { kind: "bad", tag: "not ready", canCopy: false, text: `Needle's validator found a problem in this starter, so it can't be copied: ${check.problems[0]}.` };
  }
  const n = check.placeholders.length;
  if (n) {
    return { kind: "warn", tag: `${n} to fill in`, canCopy: true,
      text: `Fill in ${n === 1 ? "the value" : `the ${n} values`} marked REPLACE, then paste it. Needle's validator finds no other problems.` };
  }
  return { kind: "good", tag: "ready", canCopy: true, text: "Ready to paste: every value below comes from this page. Needle's validator found no problems." };
}

/**
 * JSON that can't end its script element or start a comment in it: "<", U+2028 and U+2029 are written as
 * \u escapes, which JSON.parse reads back as they were. So are the bidi controls, so page text can't
 * reorder the block where Needle shows it. "&" and ">" stay readable: inside a script element they mean
 * nothing.
 * @param {*} value
 * @returns {string}
 */
export function scriptSafeJson(value) {
  return JSON.stringify(value, null, 2).replace(/[<\u2028\u2029\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/**
 * The text Copy writes: the starter as a script block to paste into the page's HTML.
 * @param {Starter} starter
 * @returns {string}
 */
export function starterText(starter) {
  return `<script type="application/ld+json">\n${scriptSafeJson(starter.json)}\n</script>`;
}
