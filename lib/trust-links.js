// Trust signals read from the page's own links: an About page, a way to reach the site, a privacy
// policy, the author's page, and which external links in the main content are real sources. Pure
// functions over the links content.js collects ({href, text, context, internal, external, sponsored,
// ugc, me}); nothing is fetched. Words are matched in Needle's languages: English, Dutch, French,
// German, Spanish, Italian.
import { siteOf, urlKey, withoutTracking } from "./urls.js";

// Lower case, accents off ("à propos" → "a propos", "über" → "uber").
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * The path segments of an address, decoded and folded, without a file extension:
 * "https://x.be/nl/Over_Ons.html" → ["nl", "over-ons"].
 * @param {string} href
 * @returns {string[]}
 */
export function pathSegments(href) {
  let u;
  try { u = new URL(href); } catch { return []; }
  return u.pathname.split("/").filter(Boolean).map((s) => {
    let t = s;
    try { t = decodeURIComponent(s); } catch { /* keep it encoded */ }
    return fold(t).replace(/_/g, "-").replace(/\.(html?|php|aspx?|jsp|cfm)$/, "");
  });
}

/**
 * A link's text as one folded line: without the punctuation and arrows around it and without a
 * trailing note in brackets ("Privacy policy (PDF)"), with "&", "/", "|" and "," as words of their
 * own, and with a Dutch or German shared-word hyphen closed ("Privacy- en cookiebeleid").
 */
const anchor = (text) => fold(text)
  .replace(/['’]/g, " ")
  .replace(/\s*\([^)]*\)?\s*$/, "")
  .replace(/\s*([&/|,])\s*/g, " $1 ")
  .replace(/(\p{L})- (?=(en|and|und|et|e|y|&) )/gu, "$1 ")
  .replace(/[\s ]+/g, " ")
  .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

// An archive of posts on a topic ("/tag/privacy/", "/category/contact-lenses/", "/thema/Datenschutz"):
// it is about the word, not the site's own page.
const TAXONOMY = /^(tag|tags|category|categories|topic|topics|thema|themen|themas|onderwerp|onderwerpen|categorie|categorieen|kategorie|kategorien|rubrique|rubriques|etiqueta|etiquetas|categoria|categorias|tema|temas|temi|label|labels|archive|archives|archief|trefwoord|trefwoorden|schlagwort|stichwort|mot-cle|mots-cles|tagged)$/;
const underTaxonomy = (href) => pathSegments(href).slice(0, -1).some((s) => TAXONOMY.test(s));
// The segment that names the page: the last one, past a trailing id, language code or index file
// ("/privacy-policy/123", "/legal/privacy/en/", "/contact/index.html"). A folder higher up names a
// section: /datenschutz/dsgvo-bussgelder/ is an article, /support/how-to-reset/ a help page.
const TRAILING = /^(\d+|[a-z]{2}(-[a-z]{2})?|index|default|home)$/;
const lastSegment = (href) => { const segs = pathSegments(href); while (segs.length > 1 && TRAILING.test(segs.at(-1))) segs.pop(); return segs.at(-1) || ""; };
const spaced = (seg) => seg.replace(/-+/g, " ").trim();

// A whole path segment, never a part of one: "contactlenzen" and "contact-centre-software" are not
// contact pages. A legal notice (Impressum, mentions légales, aviso legal) names who runs the site
// and how to reach them, by law, so it counts as both.
const LEGAL_NOTICE = "impressum|imprint|mentions-legales|aviso-legal|note-legali|legal-notice";
const ABOUT_SEGMENT = new RegExp(`^(about|about-?us|about-?me|about-(the-)?company|about-this-(site|website)|over|over-?ons|over-?mij|over-me|over-het-bedrijf|wie-(zijn-we|zijn-wij|we-zijn|wij-zijn)|ons-verhaal|colofon|qui-sommes-nous|qui-suis-je|a-?propos|a-propos-de-nous|notre-histoire|ueber-?uns|uber-?uns|ueber-?mich|uber-?mich|wir-uber-uns|quienes-somos|sobre-nosotros|sobre-mi|acerca-de(-nosotros)?|nosotros|conocenos|conozcanos|chi-siamo|chi-sono|la-nostra-storia|our-story|my-story|mijn-verhaal|wie-ben-ik|presentazione|presentacion|su-di-noi|quien-soy|wer-wir-sind|who-we-are|who-are-we|(ons-|onze-|het-|our-|the-|meet-the-)?team|(notre-|l-)?equipe|unser-team|das-team|(nuestro-|el-)?equipo|il-(nostro-)?team|${LEGAL_NOTICE})$`);
// A word for the organisation counts only as the whole path (/company/, /it/azienda/): deeper down
// (linkedin.com/company/acme, /company/news/…) it is something else.
const ORG_PATH = /^((the-|our-)?company|(ons-|het-)?bedrijf|(l-|notre-)?entreprise|(la-)?societe|(das-|unser-)?unternehmen|(la-|nuestra-)?empresa|(l-|la-nostra-)?azienda)$/;
const LANGUAGE = /^[a-z]{2}(-[a-z]{2})?$/;
// The kind of organisation behind a site: "Over de praktijk", "About the firm", "Onze school",
// "Notre équipe". After "About"/"Over" or with "our", any of these; with only "the" or "le", a
// narrower list and only in a menu, as a page at the top of the site ("Le cabinet", "Lo studio"):
// "The Studio" may be a holiday flat, "The Club" a sandwich, /products/the-firm a book.
const ORG_NOUN = "company|team|organi[sz]ation|organisatie|bedrijf|onderneming|redactie|stichting|vereniging|vzw|asbl|entreprise|societe|redaction|association|fondation|unternehmen|firma|redaktion|verein|stiftung|empresa|compania|redaccion|asociacion|fundacion|azienda|societa|redazione|associazione|fondazione|praktijk|practice|praxis|cabinet|kantoor|firm|kanzlei|despacho|studio|agency|agence|agentur|agencia|agenzia|school|ecole|schule|escuela|scuola|club|clinic|kliniek|clinique|klinik|clinica|hotel|groep|group|groupe|gruppe|grupo|gruppo|equipe|equipo|museum|musee|museo|gemeente|commune|gemeinde|comune|municipio|ziekenhuis|hopital|krankenhaus|hospital|ospedale|festival|bibliotheek|library|bibliotheque|bibliothek|biblioteca|winkel|zaak|boutique|restaurant";
const ORGANISATION = new RegExp(`^(${ORG_NOUN})$`);
// With "our": not a shop, restaurant or library ("Notre boutique" is the shop, "Our restaurant" a hotel's).
const ORG_OURS_NOUN = ORG_NOUN.replace(/\|(winkel|zaak|boutique|restaurant|bibliotheek|library|bibliotheque|bibliothek|biblioteca)(?=\||$)/g, "");
const ORG_OURS = new RegExp(`^(our|onze|ons|notre|nos|unser|unsere|nuestra|nuestro|il nostro|la nostra|lo nostro) (${ORG_OURS_NOUN})$`);
const ORG_OURS_ANY = new RegExp(`^(our|onze|ons|notre|nos|unser|unsere|nuestra|nuestro|il nostro|la nostra|lo nostro) (${ORG_NOUN})$`);
const ORG_PLAIN_NOUN = "company|organi[sz]ation|organisatie|bedrijf|onderneming|redactie|stichting|vereniging|vzw|asbl|entreprise|societe|redaction|association|fondation|unternehmen|firma|redaktion|verein|stiftung|empresa|compania|redaccion|asociacion|fundacion|azienda|societa|redazione|associazione|fondazione|praktijk|practice|praxis|cabinet|kantoor|firm|kanzlei|despacho|agency|agence|agentur|agencia|agenzia|clinic|kliniek|clinique|klinik|clinica|school|ecole|schule|escuela|scuola|groep|group|groupe|gruppe|grupo|gruppo|team|equipe|equipo";
// "The Club" is as often a loyalty programme; "Le club", "De club", "Der Club" is the sports club.
const ORG_PLAIN = new RegExp(`^((the|de|het|le|la|l|die|das|der|el|il) (${ORG_PLAIN_NOUN})|lo studio|(le|de|der|el|il) club)$`);
const orgPath = (href) => {
  const segs = pathSegments(href);
  const rest = segs.length === 2 && LANGUAGE.test(segs[0]) ? segs.slice(1) : segs;
  return rest.length === 1 && ORG_PATH.test(rest[0]);
};
// Contact words and the address or opening hours often joined to them: "Kontakt & Anfahrt",
// "Contact en route", "Contact & accès". Tested on the text, and on a segment with "-" as spaces.
const CONTACT_WORD = "contact|contacts|kontakt|contacto|contatti";
const CONTACT_PLACE = "service|klantenservice|info|informazioni|information|informations|faq|support|assistenza|hulp|vragen|locaties|vestigingen|standorte|anreise|route|routebeschrijving|adres|address|anfahrt|wegbeschreibung|acces|plan d acces|horaires|openingsuren|openingstijden|opening hours|openingshours|oeffnungszeiten|offnungszeiten|ubicacion|location|locations|directions|dove siamo|orari|map|locatie|ligging|bereikbaarheid";
const CONTACT_JOINED = new RegExp(`^((${CONTACT_WORD}) ((&|en|und|et|y|e|and|/) )?(${CONTACT_PLACE})|(${CONTACT_PLACE}) ((&|en|und|et|y|e|and|/) )?(${CONTACT_WORD}))$`);
const CONTACT_SEGMENT = new RegExp(`^(contact|contacts|contact-?us|contact-?me|contact-?ons|contact-?form|contact-(sales|support|team|page|info|details|information|informatie|gegevens)|contactformulier|contactgegevens|contactinformatie|contacteer|contacteer-?(ons|me|mij)|contacteren|neem-contact-op|neem-contact-met-ons-op|contactez-?nous|nous-contacter|contactez-moi|me-contacter|coordonnees|nos-coordonnees|kontakt|kontaktformular|kontaktieren|kontakt-aufnehmen|kontaktdaten|kontaktinformationen|contacto|contactos|contacta|contacta-con-nosotros|contacto-con-nosotros|contactanos|contactenos|contactar|datos-de-contacto|informacion-de-contacto|contatti|contatto|contattaci|contattami|informazioni-di-contatto|dove-siamo|get-in-touch|customer-(service|care|support)|klantenservice|klantendienst|service-clients?|service-clientele|kundenservice|kundendienst|atencion-al-cliente|servicio-al-cliente|servizio-clienti|assistenza-clienti|support|help-and-contact|hulp-en-contact|${LEGAL_NOTICE})$`);

// The whole link text, folded.
const LEGAL_TEXT = "impressum|imprint|mentions legales|aviso legal|note legali|legal notice";
const ABOUT_TEXT = new RegExp(`^(about|about us|about me|about this (site|website)|over ons|over mij|over me|over deze (site|website)|wie zijn we|wie zijn wij|wie we zijn|wie wij zijn|ons verhaal|colofon|qui sommes nous|qui sommes-nous|qui suis-je|a propos|a propos de nous|a propos de ce site|notre histoire|uber uns|uber mich|wir uber uns|ueber uns|uber diese (seite|website)|quienes somos|sobre nosotros|sobre mi|sobre este sitio|nosotros|conocenos|conozcanos|acerca de|acerca de nosotros|acerca de este sitio|chi siamo|chi sono|la nostra storia|our story|who we are|who are we|wie ben ik|mijn verhaal|my story|mon histoire|meine geschichte|mi historia|presentazione|presentacion|su di noi|quien soy|wer wir sind|wer sind wir|((the|our|het|ons|l|le|notre|das|unser|el|nuestra|la nostra) )?(company|bedrijf|entreprise|unternehmen|empresa|azienda)|(la|notre) societe|((ons|onze|het|our|the|meet the|unser|das|il nostro|il) )?team|((notre|l) )?equipe|((nuestro|el) )?equipo|${LEGAL_TEXT})$`);
// "About" naming the site: "About Acme" on acme.com, "Über Acme". Only the site's own name counts
// (its first word, or all its words written together): "About shipping", "Over zonnepanelen",
// "About Time" and "Over 100 recipes" are topics, not About pages, and "Over the top" is English.
const ABOUT_NAMED = /^(about|over|a propos de|a propos d|uber|ueber|sobre|acerca de) (\S+( \S+){0,2})$/;
// With an article ("About the BBC", "Over de VRT", "À propos de l'entreprise") the rest must be the
// site's name or a word for the organisation behind it: "Over de grens" is a news section.
const ABOUT_THE = /^(about the|about our|over de|over het|over onze|over ons|a propos de la|a propos du|a propos de l|a propos de notre|a propos de nos|uber die|uber den|uber das|uber unsere|uber unser|sobre el|sobre la|sobre nuestra|sobre nuestro|acerca de la|acerca del) (.+)$/;
// The French "Présentation" (an association's or firm's About page), as written: in English a
// "Presentation" is a slide deck.
const PRESENTATION = /^[^\p{L}]*présentation[^\p{L}]*$/iu;
// "Over de praktijk", "About our school", "Onze praktijk": the organisation by its kind.
const orgPhrase = (t) => { const m = t.match(ABOUT_THE); return (!!m && ORGANISATION.test(m[2])) || ORG_OURS.test(t); };
// A menu link to a page at the top of the site (or of a language): /le-cabinet/, /nl/het-kantoor/, ?page_id=2.
const MENU = /^(nav|header|footer)$/;
// Below up to two locale folders (/be/nl/), Joomla's /index.php/, Blogger's /p/ and Shopify's /pages/,
// and one About or organisation folder (/over-ons/het-team/, /praktijk/de-praktijk/).
const topLevel = (href) => {
  let rest = pathSegments(href);
  if (rest.length > 1 && rest[0] === "index") rest = rest.slice(1);
  for (let i = 0; i < 2 && rest.length > 1 && LANGUAGE.test(rest[0]); i++) rest = rest.slice(1);
  if (rest.length > 1 && /^(p|pages)$/.test(rest[0])) rest = rest.slice(1);
  if (rest.length <= 1) return true;
  const parent = rest[0].replace(/^(de|het|le|la|l|die|das|der|the|el|il|lo)-/, "");
  return rest.length === 2 && (ABOUT_SEGMENT.test(rest[0]) || ORGANISATION.test(parent) || parent === "presentation" || rest[1].endsWith(parent));
};
// The site's home page (or a language's) is not one: a logo or site-title link there carries the site's name.
const isHome = (href) => { try { const u = new URL(href); return /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(u.pathname) && !u.search && u.hash.length <= 1; } catch { return false; } };
// "The Club" is a golf or cricket club's About page, but Shopify's /pages/the-club is its loyalty programme.
const theClub = (l, t) => t === "the club" && !pathSegments(l?.href).includes("pages");
const plainOrg = (l, t) => (ORG_PLAIN.test(t) || theClub(l, t)) && MENU.test(l?.context || "") && !isHome(l?.href) && topLevel(l?.href);
const CONTACT_TEXT = new RegExp(`^(contact|contacts|contact (us|me|ons|opnemen|sales|support|team|form|page|details|info|information)|contactformulier|contactgegevens|contactinformatie|contacteer ons|contacteer me|contacteer mij|neem contact op|neem contact met ons op|contactez nous|contactez-nous|nous contacter|contactez-moi|me contacter|coordonnees|nos coordonnees|kontakt|kontaktieren sie uns|kontakt aufnehmen|kontaktdaten|kontaktinformationen|contacto|contactos|contacta|contacta con nosotros|contactanos|contactenos|contactar|datos de contacto|informacion de contacto|contatti|contatto|contattaci|contattami|informazioni di contatto|dove siamo|get in touch|customer (service|care|support)|klantenservice|klantendienst|service clients?|service clientele|kundenservice|kundendienst|atencion al cliente|servicio al cliente|servizio clienti|assistenza clienti|support|help (&|and) contact|hulp (&|en) contact|aide (&|et) contact|hilfe (&|und) kontakt|ayuda (&|y) contacto|aiuto (&|e) contatti|${LEGAL_TEXT})$`);

// A privacy policy by any of its usual names, alone or joined to the cookie policy, a disclaimer or
// the terms ("Privacy & cookies", "Cookie- en privacybeleid", "Terms & Privacy"). One pattern for
// the text and for a segment read with "-" as spaces; in a segment the joining word may be left out
// ("/privacy-cookiebeleid/").
const PRIVACY_CORE = [
  "privacy( ?(policy|policies|notice|statement|beleid|verklaring|reglement|center|centre|information|informatie|info))?",
  "data (protection|privacy)( (policy|notice|statement|declaration|information|info))?",
  "(politique|declaration|charte|avis|notice)( de)?( la)? (vie privee|confidentialite)",
  "confidentialite|vie privee|donnees personnelles|respect de la vie privee|charte( de protection)?( des| de)? donnees personnelles",
  "(politique de )?protection (des donnees( personnelles| a caractere personnel)?|de la vie privee|vie privee)",
  "datenschutz([- ]?(erklarung|erklaerung|hinweise?|bestimmungen|richtlinien?|informationen?|information))?|(hinweise|informationen|erklarung) zum datenschutz",
  "protection de vos donnees( personnelles)?|vos donnees personnelles",
  "(gdpr|rgpd|avg|dsgvo)[ -]?(policy|notice|statement|verklaring|beleid|erklarung|erklaerung|hinweise)|(politique|politica|informativa|declaration) (rgpd|gdpr)",
  "privacidad|(politicas?|aviso|declaracion) de privacidad|(politicas? de )?(proteccion|tratamiento) de datos( personales)?",
  "(politica|informativa)( (sulla|della|per la|di))? privacy"
].join("|");
const PRIVACY_WITH = "(politique|politica|politicas|informativa)( de| sobre| sui| dei)? cookies?|cookies?( ?(policy|policies|notice|statement|beleid|verklaring|richtlinien?|hinweise))?|gdpr|rgpd|avg|dsgvo|disclaimer|terms( of (use|service))?|(algemene )?voorwaarden|gebruiksvoorwaarden|conditions( generales)?( d utilisation)?|cgu|mentions legales|impressum|imprint|agb|nutzungsbedingungen|terminos( y condiciones)?|condiciones|termini( e condizioni)?|condizioni|legal( notice)?|aviso legal|note legali";
const PRIVACY_JOIN = "(&|and|en|et|und|y|e|/|\\||,)";
// "Online privacy policy", "Website privacy notice", "Your privacy", "Jouw privacy", "Vos données
// personnelles" (but not "Your privacy choices").
const PRIVACY_QUAL = "((website|online|global|customer|your|gdpr|jouw|uw|votre|vos|ihre|tu|su|la tua|la vostra) )?";
// Two policy names may be joined ("Privacy & data protection", "Politique de cookies et de confidentialité").
const PRIVACY_TEXT = new RegExp(`^((${PRIVACY_WITH}) ${PRIVACY_JOIN} (de |des |la )?)?${PRIVACY_QUAL}(${PRIVACY_CORE})( ${PRIVACY_JOIN} (de |des )?(${PRIVACY_WITH}|${PRIVACY_CORE}))?$`);
const PRIVACY_SEGMENT = new RegExp(`^((${PRIVACY_WITH}) (${PRIVACY_JOIN} )?(de |des |la )?)?${PRIVACY_QUAL}(${PRIVACY_CORE})( (${PRIVACY_JOIN} )?(de |des )?(${PRIVACY_WITH}|${PRIVACY_CORE}))?$`);
// A name made of topic words only ("Privacy", "Data protection", "Online privacy", "Privacy & GDPR"),
// with no document word (policy, notice, verklaring, erklärung) and nothing legal joined to it: that
// is also what a law firm's practice area, a blog section or a settings page is called. As the page
// itself, a single topic word counts at the top of the site or in a legal folder, a qualified or
// double one only in a legal folder; as a link, anywhere but in a menu or the content, unless it
// leads to such a place.
const TOPIC_WORD = "privacy|data protection|data privacy|datenschutz|privacidad|confidentialite|vie privee|respect de la vie privee|donnees personnelles|protection des donnees( personnelles)?|protection de la vie privee|proteccion de datos( personales)?|tratamiento de datos( personales)?|gdpr|rgpd|avg|dsgvo";
const PRIVACY_TOPIC = new RegExp(`^${PRIVACY_QUAL}(${TOPIC_WORD})( (${PRIVACY_JOIN} )?(${TOPIC_WORD}))?$`);
// One topic name, also as the reader's or the site's ("Your privacy", "Website privacy", "Jouw privacy"):
// that is how sites name their policy. "Online privacy" and two names joined are as often a blog
// section or a practice area.
const PRIVACY_TOPIC_ONE = new RegExp(`^((your|jouw|uw|votre|vos|ihre|tu|su|la tua|la vostra|website|customer) )?(${TOPIC_WORD})$`);
const LEGAL_FOLDER = /^(legal|legal-notices?|legal-info(rmation)?|policies|policy|our-policies|site-policies|juridisch|juridische-informatie|wettelijke-informatie|juridique|informations-legales|infos-legales|rechtliches|rechtliche-hinweise|rechtliche-informationen|impressum|disclaimer|mentions-legales|aviso-legal|informacion-legal|note-legali|informazioni-legali|terms|voorwaarden|pages|p)$/;
// Folders that hold a policy as often as other pages: a single name only ("/help/privacy/", "/about/privacy/").
const SITE_FOLDER = /^(info|about|about-us|over|over-ons|ueber-uns|uber-uns|a-propos|qui-sommes-nous|aide|help|hilfe|ayuda|aiuto|hulp|support|service)$/;
// Folders of content, services or accounts: a topic page there is not the policy (/rechtsgebiete/datenschutz/).
const CONTENT_FOLDER = /^(practice-areas?|rechtsgebiete|expertise|expertises|expertisen|leistungen|services|diensten|dienstverlening|areas-de-practica|aree-di-attivita|domaines|competences|solutions|products|produkte|produits|productos|prodotti|blog|news|nieuws|aktuelles|actualites|actualite|noticias|notizie|tech|account|settings|mon-compte|mein-konto|mijn-account|lessen|lessons|cours|kurse|cursos|corsi)$/;
// Where a policy sits: the path below up to two locale or region folders (/be/nl/, /ch/de/, /global/en/)
// and Joomla's /index.php/.
const REGION = /^(global|int|intl|international|emea|ww|worldwide)$/;
const policyPath = (href) => {
  const segs = pathSegments(href);
  while (segs.length > 1 && TRAILING.test(segs.at(-1))) segs.pop();
  let rest = segs;
  for (let i = 0; i < 3 && rest.length > 1 && (LANGUAGE.test(rest[0]) || REGION.test(rest[0]) || rest[0] === "index"); i++) rest = rest.slice(1);
  return rest;
};
// A policy as a document or on a policy service (a PDF, Termly, iubenda, Google Docs).
const POLICY_HOST = /(^|\.)(termly\.io|iubenda\.com|privacypolicies\.com|freeprivacypolicy\.com|termsfeed\.com|privacypolicygenerator\.info|cookiebot\.com|usercentrics\.eu|enzuzo\.com|getterms\.io)$/;
// Google Docs and Drive, not Google Sites: a school's site there has lessons about privacy too.
const policyFile = (href) => { const p = hostAndPath(href); return !!p && (/\.(pdf|docx?|odt|rtf)$/i.test(p.path) || POLICY_HOST.test(p.host) || /^(docs|drive)\.google\.com$/.test(p.host)); };
const inContentFolder = (href) => policyPath(href).slice(0, -1).some((x) => CONTENT_FOLDER.test(x));
const inLegalFolder = (href) => { const r = policyPath(href); return r.length === 2 && LEGAL_FOLDER.test(r[0]); };
const atPolicyPlace = (href, single) => {
  const r = policyPath(href);
  return policyFile(href) || (single && r.length <= 1) || (r.length === 2 && (LEGAL_FOLDER.test(r[0]) || (single && SITE_FOLDER.test(r[0]))));
};
const topicOnly = (t) => PRIVACY_TOPIC.test(t) || PRIVACY_TOPIC.test(t.replace(LANG_SUFFIX, ""));
const singleTopic = (t) => PRIVACY_TOPIC_ONE.test(t) || PRIVACY_TOPIC_ONE.test(t.replace(LANG_SUFFIX, ""));

// The address's own second-level name: "vrt" for www.vrt.be, "bbc" for www.bbc.co.uk.
function siteName(href) {
  let host;
  try { host = new URL(href).hostname.toLowerCase(); } catch { return ""; }
  const labels = host.replace(/\.$/, "").split(".");
  const i = labels.length >= 3 && /^(co|com|org|net|ac|gov|edu)$/.test(labels[labels.length - 2]) ? labels.length - 3 : labels.length - 2;
  return i >= 0 ? labels[i] : "";
}
// Do these words name the site: its first word, or all of them written together ("The Verge")?
// "Over bol.com" and "About Booking.com" name the site with its ending; immo-janssens.be is "Immo Janssens".
const isSiteName = (words, hrefs) => {
  const w = words.replace(/\.(com|nl|be|fr|de|es|it|eu|net|org|uk|co\.uk|ch|at|lu)$/, "").split(/[\s.-]+/).map((x) => x.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  if (!w.length || w.length > 3) return false;
  return hrefs.map(siteName).some((name) => { const n = name.replace(/-/g, ""); return n.length >= 2 && (w[0] === n || w.join("") === n); });
};
// "About Acme" on acme.com, "About the BBC", "Over de VRT", "Over de redactie".
const namesTheSite = (text, hrefs) => {
  const t = anchor(text);
  const the = t.match(ABOUT_THE);
  if (the && (ORGANISATION.test(the[2]) || isSiteName(the[2], hrefs))) return true;
  if (ORG_OURS.test(t)) return true;
  // The article may be part of the name: "About The Verge" on theverge.com.
  const named = t.match(ABOUT_NAMED);
  if (!named) return false;
  // "Uber Eats" is a brand: the German word is only "über" (or "ueber") as written.
  if (named[1] === "uber" && !/^[^\p{L}]*über\s/iu.test(String(text).normalize("NFC"))) return false;
  return isSiteName(named[2], hrefs);
};
// "/over-de-vrt/" on vrt.be, "/aboutthebbc" on bbc.co.uk: about, followed by the site's own name.
const aboutTheSite = (href) => {
  const name = siteName(href).replace(/[^a-z0-9-]/g, "");
  if (!name) return false;
  const re = new RegExp(`^(about|over|a-propos|uber|ueber|sobre|acerca)-?(the-?|de-|het-|du-|des-|la-|le-|l-|der-|die-|das-|el-|il-)?${name}(-(com|nl|be|fr|de|es|it|eu))?$`);
  return pathSegments(href).some((s) => re.test(s));
};

const matchesPath = (href, re) => re.test(lastSegment(href));
// Read with "-" as spaces; "privacy-policy-nl" may end in a language code (not "privacy-ai": that's a post).
const LANG_SUFFIX = / (nl|en|fr|de|es|it|pt|pl|da|sv|fi|no|cs|be|ch|at|lu|uk|us|ca|au)$/;
const matchesSpaced = (href, re) => { const t = spaced(lastSegment(href)); return re.test(t) || re.test(t.replace(LANG_SUFFIX, "")); };
const fragment = (id) => { let t = String(id ?? ""); try { t = decodeURIComponent(t); } catch { /* keep it */ } return fold(t).replace(/_/g, "-"); };
// The section a link to the site's home (or a language's home) points at: "/#over" → "over".
const homeFragment = (href) => {
  let u;
  try { u = new URL(href); } catch { return ""; }
  return u.hash.length > 1 && /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(u.pathname) ? fragment(u.hash.slice(1)) : "";
};

// The host without www., m. or mobile.; http(s) addresses only.
function hostAndPath(href) {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const path = u.pathname.toLowerCase();
  // m.me (Messenger) keeps its name: only strip the prefix when a dotted name remains.
  return { u, host: u.hostname.toLowerCase().replace(/\.$/, "").replace(/^(www|m|mobile)\.(?=[^.]+\.)/, ""), path, segs: path.split("/").filter(Boolean) };
}
const onHost = (host, ...names) => names.some((n) => host === n || host.endsWith(`.${n}`));
const PINTEREST = /^([a-z]{2}\.)?pinterest\.[a-z.]+$/;
const GOOGLE = /(^|\.)google(\.[a-z]{2,3}){1,2}$|\.google$/;
// Where people publish their own documents on Google (an app's policy on Google Docs or Sites).
const GOOGLE_USER_CONTENT = /^(sites|docs|drive)\.google\.com$/;
// The policies of a form's captcha or mail service, linked next to the form.
const WIDGET_POLICY = /(^|\.)(hcaptcha\.com|mailerlite\.com|mailchimp\.com|brevo\.com|sendinblue\.com)$/;
// Blog platforms where each subdomain is someone else's site (lib/urls.js knows github.io and others).
const PLATFORM = /\.(substack\.com|medium\.com|tumblr\.com|ghost\.io|wixsite\.com|webflow\.io|hashnode\.dev|notion\.site)$/;
const ownerOf = (host) => (PLATFORM.test(host) ? host.split(".").slice(-3).join(".") : siteOf(host));

// Social networks: a link there is the site's account or something posted there, never its own
// About, contact or privacy page.
const SOCIAL = ["linkedin.com", "facebook.com", "fb.com", "fb.me", "m.me", "youtube.com", "youtu.be", "x.com", "twitter.com", "instagram.com",
  "tiktok.com", "threads.net", "threads.com", "github.com", "gitlab.com", "medium.com", "bsky.app", "mastodon.social", "t.me", "wa.me",
  "whatsapp.com", "xing.com", "reddit.com", "vimeo.com", "snapchat.com", "tumblr.com", "twitch.tv", "behance.net", "dribbble.com",
  "soundcloud.com", "linktr.ee", "vk.com", "flickr.com", "glassdoor.com", "trustpilot.com", "wellfound.com"];
const onSocialNetwork = (p) => !!p && (onHost(p.host, ...SOCIAL) || PINTEREST.test(p.host));
const networkOf = (p) => (p ? SOCIAL.find((n) => onHost(p.host, n)) || (PINTEREST.test(p.host) ? "pinterest" : "") : "");

// Does this link stand for the page's own site? A source cited in the main content and a link to a
// social network don't. pageUrl is the page's address; without it, the link's own internal flag.
// The same site, or the same name under .com and another ending (bbc.com and bbc.co.uk, ikea.com and
// ikea.be): one organisation's own pages. Not two blogs on one platform (jan.github.io, github.com),
// and not cancer.be and cancer.org, two organisations with a word for a name.
const sameOwner = (a, b) => {
  const x = hostAndPath(a), y = hostAndPath(b);
  if (!x || !y) return false;
  const sx = ownerOf(x.host), sy = ownerOf(y.host);
  if (sx === sy) return true;
  const nx = sx.split(".")[0];
  if (nx.length < 3 || nx !== sy.split(".")[0]) return false;
  // .com and a country's or a brand's ending (bbc.co.uk, ikea.be, github.blog, shopify.dev), or a blog's
  // old home on a platform (jansrecepten.blogspot.com for jansrecepten.be); never a .gov, .edu, .int or .org.
  const ending = (s) => s.split(".").slice(1).join(".");
  const sister = (e) => (/^((co|com)\.)?[a-z]{2}$/.test(e) && e !== "eu") || /^(blog|dev|design|app|io|ai|tech|news|store|shop|cloud|page|site|online|studio|digital)$/.test(e);
  const platform = (e) => /^(blogspot\.com|wordpress\.com|substack\.com|medium\.com|tumblr\.com|ghost\.io|github\.io|gitlab\.io|netlify\.app|vercel\.app|pages\.dev|wixsite\.com|webflow\.io|hashnode\.dev|notion\.site)$/.test(e);
  const ex = ending(sx), ey = ending(sy);
  return platform(ex) || platform(ey) || (ex === "com" && sister(ey)) || (ey === "com" && sister(ex));
};
// On a social network's own pages (github.com, a blog on medium.com) its About and privacy links
// (github.com/about, policy.medium.com) are the site's.
const elsewhere = (l, pageUrl) => {
  if (l?.external === true && l.context === "main") return true;
  const p = hostAndPath(l?.href);
  return onSocialNetwork(p) && !sameOwner(l?.href, pageUrl || "") && networkOf(p) !== networkOf(hostAndPath(pageUrl || ""));
};
const ownSite = (l, pageUrl) => {
  if (l?.internal === true) return true;
  if (hostAndPath(l?.href) && hostAndPath(pageUrl)) return sameOwner(l.href, pageUrl);
  return l?.external !== true;
};

// WordPress writes spaces as %20 (esc_url) and may encode the @ (antispambot): read the address decoded.
const decoded = (h) => { let t = h; try { t = decodeURIComponent(h); } catch { /* keep it */ } return t.replace(/^(mailto|tel):\s+/i, "$1:"); };
const isEmailHref = (h) => /^mailto:(?:[^?@\s]+@|\?(?:[^#]*&)?to=[^&\s]*(?:@|%40))/i.test(decoded(h));
const isPhoneHref = (h) => { const t = decoded(h); return /^tel:(\/\/)?\+?[\d\s()./-]+$/i.test(t) && (t.match(/\d/g) || []).length >= 6; };
// A legal notice (Impressum, mentions légales): it names who runs the site and how to reach them.
// Also joined to contact or privacy: "Kontakt & Impressum", "Impressum & Datenschutz",
// "Aviso legal y política de privacidad".
const LEGAL_SEGMENT = new RegExp(`^(${LEGAL_NOTICE})$`);
const LEGAL_WORDS = new RegExp(`^(${LEGAL_TEXT})$`);
const LEGAL_PARTNER = `${CONTACT_WORD}|${PRIVACY_CORE}|${PRIVACY_WITH}`;
const LEGAL_JOINED = new RegExp(`^((${LEGAL_TEXT}) (${PRIVACY_JOIN} )?(de |des )?(${LEGAL_PARTNER})|(${LEGAL_PARTNER}) (${PRIVACY_JOIN} )?(${LEGAL_TEXT}))$`);
/** Is this link, or the page at this address, a legal notice (Impressum, mentions légales, aviso legal)? */
export const isLegalNotice = (l) => {
  const seg = lastSegment(l?.href), t = anchor(l?.text);
  return LEGAL_SEGMENT.test(seg) || LEGAL_WORDS.test(t) || LEGAL_JOINED.test(spaced(seg)) || LEGAL_JOINED.test(t);
};

/**
 * Is this link (or the page at this address) the site's About page?
 * @param {Object} l - a link ({href, text, internal, external, context})
 * @param {string} [pageUrl] - the page's own address
 */
export function isAboutLink(l, pageUrl) {
  if (!l || elsewhere(l, pageUrl) || underTaxonomy(l.href)) return false;
  if (ownSite(l, pageUrl)) {
    const seg = spaced(lastSegment(l.href));
    if (matchesPath(l.href, ABOUT_SEGMENT) || aboutTheSite(l.href) || orgPath(l.href) || orgPhrase(seg) || plainOrg(l, seg) || isLegalNotice({ href: l.href })) return true;
    // A one-page site's menu seen from another page: /#over, /nl/#about.
    if (ABOUT_SEGMENT.test(homeFragment(l.href))) return true;
  }
  const t = anchor(l.text);
  return ABOUT_TEXT.test(t) || PRESENTATION.test(String(l.text ?? "").normalize("NFC")) || namesTheSite(l.text, [l.href, pageUrl || ""])
    || plainOrg(l, t) || LEGAL_JOINED.test(t);
}
/**
 * Does a link's text name the About page? Stricter than isAboutLink, for a page's menu link to
 * itself: a bare company word ("Société", "Unternehmen") is as often a news section.
 */
// A page's own link in a menu: the main menu, the footer, or a sidebar's list of pages.
const OWN_MENU = /^(nav|header|footer|sidebar)$/;
export function isAboutLabel(l, pageUrl) {
  if (!OWN_MENU.test(l?.context || "") || underTaxonomy(l?.href)) return false;
  const t = anchor(l.text);
  if (/^(company|bedrijf|entreprise|unternehmen|empresa|azienda|societe)$/.test(t)) return false;
  return ABOUT_TEXT.test(t) || PRESENTATION.test(String(l.text ?? "").normalize("NFC")) || namesTheSite(l.text, [l.href, pageUrl || ""])
    || plainOrg({ ...l, context: "nav" }, t) || LEGAL_JOINED.test(t);
}
/** Does a page's own menu link name it the contact page (or a legal notice)? */
export const isContactLabel = (l, pageUrl) => OWN_MENU.test(l?.context || "") && !underTaxonomy(l?.href)
  && isContactLink({ href: "", text: l.text, internal: true, context: "nav" }, pageUrl);
/**
 * Does a page's own menu link name it the privacy policy? A document name ("Privacy policy") does;
 * a topic word ("Datenschutz") only when the page's address is a policy too: a law firm's
 * /datenschutzrecht/ with the menu label "Datenschutz" is a practice area.
 */
export function isPrivacyLabel(l) {
  if (!OWN_MENU.test(l?.context || "") || underTaxonomy(l?.href)) return false;
  const t = anchor(l.text);
  if (!PRIVACY_TEXT.test(t)) return false;
  const seg = spaced(lastSegment(l.href));
  return !topicOnly(t) || isPrivacyPage(l.href) || policyFile(l.href) || (matchesSpaced(l.href, PRIVACY_SEGMENT) && !topicOnly(seg));
}

/** Is this link a contact page, a legal notice, or an email address or phone number? */
export function isContactLink(l, pageUrl) {
  const href = String(l?.href || "");
  if (isEmailHref(href) || isPhoneHref(href)) return true;
  if (!l || elsewhere(l, pageUrl) || underTaxonomy(href)) return false;
  if (ownSite(l, pageUrl) && (matchesPath(href, CONTACT_SEGMENT) || matchesSpaced(href, CONTACT_JOINED) || isLegalNotice({ href })
    || CONTACT_SEGMENT.test(homeFragment(href)))) return true;
  const t = anchor(l.text);
  if (CONTACT_TEXT.test(t) || CONTACT_JOINED.test(t) || LEGAL_JOINED.test(t)) return true;
  // "Contact the BBC", "Contacteer de VRT", "Kontakt zu Acme": the contact word and the site's name.
  const m = t.match(/^(contact|contacteer|contactez|kontakt|contacta|contatta)( (the|de|het|la|le|l|zu|die|den|el|il|con|met))? (.+)$/);
  return !!m && isSiteName(m[4], [l.href, pageUrl || ""]);
}
/**
 * A same-page link to a section of this page ({id: "over", text: "About"}): on a one-page site the
 * About and contact sections stand for those pages.
 */
export const isAboutSection = (s, pageUrl) => ABOUT_SEGMENT.test(fragment(s?.id)) || ABOUT_TEXT.test(anchor(s?.text)) || namesTheSite(s?.text, [pageUrl || ""])
  // A one-page practice's "De praktijk", "Le cabinet" or "Notre restaurant", from its menu: in a table
  // of contents "Lo studio" is "the study" and "Le groupe" a band.
  || (s?.menu === true && (ORG_PLAIN.test(anchor(s?.text)) || ORG_OURS_ANY.test(anchor(s?.text))));
export const isContactSection = (s) => CONTACT_SEGMENT.test(fragment(s?.id)) || CONTACT_TEXT.test(anchor(s?.text)) || CONTACT_JOINED.test(anchor(s?.text));
/**
 * Is this link the site's privacy policy? It may sit on another site (a policy service, the group's
 * site), but Google's own policies (linked by every reCAPTCHA notice) and a source cited in the
 * article are someone else's.
 */
export function isPrivacyLink(l, pageUrl) {
  if (!l || elsewhere(l, pageUrl) || underTaxonomy(l.href)) return false;
  const p = hostAndPath(l.href), page = hostAndPath(pageUrl)?.host || "";
  if (p && GOOGLE.test(p.host) && !GOOGLE_USER_CONTENT.test(p.host) && !GOOGLE.test(page)) return false;
  if (p && WIDGET_POLICY.test(p.host) && !WIDGET_POLICY.test(page)) return false;
  const seg = spaced(lastSegment(l.href)), t = anchor(l.text);
  const bySegment = matchesSpaced(l.href, PRIVACY_SEGMENT), byText = PRIVACY_TEXT.test(t);
  if (!bySegment && !byText) return false;
  // A document name in either one ("Privacy policy", /privacy-statement/) settles it.
  if ((bySegment && !topicOnly(seg)) || (byText && !topicOnly(t))) return true;
  // Only topic words. One name ("Privacy", "Datenschutz", "Your privacy") is the policy anywhere but in
  // the content (CMS footer menus are menus too); "Online privacy" or two names joined only outside
  // menus and content. Either one when it leads to where a policy sits.
  // The place is judged by the address's own name ("Privacy & GDPR" → /privacy/ is at the top), the
  // reach of the link by its text; a topic page among content or services is never the policy.
  if (inContentFolder(l.href)) return false;
  const ctx = l.context || "";
  // A menu's "AVG & Privacy" to /avg/: the law's name alone is the address of a policy at the top.
  const lawOnly = /^(gdpr|rgpd|avg|dsgvo)$/.test(seg) && ctx !== "main";
  if (atPolicyPlace(l.href, bySegment ? singleTopic(seg) : singleTopic(t) || lawOnly)) return true;
  const single = byText ? singleTopic(t) : singleTopic(seg);
  return single ? ctx !== "main" : !/^(nav|main|breadcrumb|sidebar)$/.test(ctx);
}

/**
 * Is the page at this address itself the About, contact or privacy page? Stricter than a link: only
 * the segment that names the page counts, a bare company word (/societe/, /unternehmen/) is as often
 * a news section, and a bare privacy word must sit at the top or in a legal folder.
 * @param {string} url
 */
export const isAboutPage = (url) => !underTaxonomy(url) && (ABOUT_SEGMENT.test(lastSegment(url)) || aboutTheSite(url));
export const isContactPage = (url) => !underTaxonomy(url) && (CONTACT_SEGMENT.test(lastSegment(url)) || CONTACT_JOINED.test(spaced(lastSegment(url))));
export function isPrivacyPage(url) {
  if (underTaxonomy(url) || !matchesSpaced(url, PRIVACY_SEGMENT)) return false;
  const seg = spaced(lastSegment(url));
  if (!topicOnly(seg)) return true;
  if (inContentFolder(url)) return false;
  return singleTopic(seg) ? atPolicyPlace(url, true) : inLegalFolder(url);
}

// "host/path" without www., a trailing slash, the query and the hash: for finding the page's own
// address inside another link.
const pageKey = (href) => { const p = hostAndPath(href); return p ? `${p.host}${p.path.replace(/\/+$/, "")}` : ""; };
const urlsIn = (s) => {
  let t = String(s);
  try { t = decodeURIComponent(t); } catch { /* keep it */ }
  // A prompt may put a full stop or a bracket right after the address ("…/post." or "(…/post)").
  return (t.match(/https?:\/\/[^\s"'<>]+/gi) || []).map((x) => {
    let y = x.replace(/[.,;:!?\]}]+$/, "");
    while (y.endsWith(")") && (y.match(/\(/g) || []).length < (y.match(/\)/g) || []).length) y = y.slice(0, -1).replace(/[.,;:!?\]}]+$/, "");
    return y;
  });
};

/**
 * A "share this", "post this" or "ask an AI about this" button: it passes the page on, it doesn't
 * cite anything.
 * @param {string} href
 * @param {string[]} [pageUrls] - the page's own addresses: a link that carries one of them in its
 *   query (?url=, ?u=, ?text=) shares the page, whatever the network
 * @returns {boolean}
 */
export function isShareLink(href, pageUrls = []) {
  const p = hostAndPath(href);
  if (!p) return false;
  const { u, host, path, segs } = p;
  const q = (k) => u.searchParams.has(k);
  const keys = new Set(pageUrls.map(pageKey).filter(Boolean));
  if (keys.size && [...u.searchParams.values(), u.hash.slice(1)].some((v) => urlsIn(v).some((x) => keys.has(pageKey(x))))) return true;
  // The last segment "share" with the thing to share: Mastodon's /share?text=, on any server.
  if (segs.at(-1) === "share" && (q("text") || q("url") || q("u"))) return true;
  // "Summarize this with ChatGPT, Perplexity, Claude, Grok, Gemini or Google's AI Mode": a new chat
  // that carries a prompt. A shared conversation (chatgpt.com/share/…) can be a source.
  if (onHost(host, "chatgpt.com", "chat.openai.com")) return path === "/" && (q("q") || q("prompt"));
  if (onHost(host, "perplexity.ai")) return /^\/(search(\/new)?)?\/?$/.test(path) && q("q");
  if (host === "claude.ai") return path.startsWith("/new") && q("q");
  if (host === "grok.com") return q("q");
  if (host === "gemini.google.com") return q("q") || q("prompt");
  if (host === "copilot.microsoft.com") return q("q");
  if (GOOGLE.test(host) && path === "/search") return u.searchParams.get("udm") === "50";
  // "Add as a preferred source on Google": a button for the reader, not a source.
  if (GOOGLE.test(host) && path.startsWith("/preferences/source")) return true;
  if (onHost(host, "facebook.com")) return /^\/(sharer|share\.php|dialog\/(share|feed|send))/.test(path);
  if (onHost(host, "twitter.com", "x.com")) return /^\/(intent\/|share\b|i\/grok(?!\/share))/.test(path) || (path === "/home" && q("status"));
  if (onHost(host, "linkedin.com")) return /^\/(sharing\/|sharearticle|cws\/share)/.test(path) || (path.startsWith("/feed") && q("shareActive"));
  if (PINTEREST.test(host)) return path.startsWith("/pin/create/");
  if (host === "wa.me") return true;
  if (onHost(host, "whatsapp.com")) return /^\/send/.test(path);
  if (host === "t.me" || host === "telegram.me") return path.startsWith("/share");
  if (onHost(host, "reddit.com")) return path.startsWith("/submit");
  if (host === "news.ycombinator.com") return path.startsWith("/submitlink");
  if (onHost(host, "tumblr.com")) return /^\/(share|widgets\/share|reblog\/)/.test(path);
  if (onHost(host, "blogger.com")) return /^\/(share-post\/|blog-this\.g|email-post\.g)/.test(path);
  if (host === "getpocket.com") return /^\/(save|edit)/.test(path);
  if (onHost(host, "xing.com")) return /^\/(spi\/shares|social\/share|app\/user)/.test(path);
  if (host === "vk.com" || host === "vkontakte.ru") return path.startsWith("/share.php");
  if (host === "bsky.app") return path.startsWith("/intent/");
  if (onHost(host, "threads.net", "threads.com")) return path.startsWith("/intent/");
  if (onHost(host, "buffer.com", "bufferapp.com")) return path.startsWith("/add");
  if (onHost(host, "weibo.com")) return path.includes("/share");
  if (onHost(host, "line.me")) return path.includes("/share") || path.includes("/msg/");
  if (onHost(host, "flipboard.com")) return path.startsWith("/bookmarklet");
  if (onHost(host, "yummly.com")) return path.startsWith("/urb/");
  if (host === "mix.com") return /^\/(mixit|add)/.test(path);
  if (onHost(host, "printfriendly.com")) return path.startsWith("/print");
  if (host === "translate.google.com") return path.startsWith("/translate");
  if (onHost(host, "addthis.com")) return path.startsWith("/bookmark.php");
  if (host === "teams.microsoft.com") return path.startsWith("/share");
  if (host === "classroom.google.com") return path.includes("/share");
  if (host === "mail.google.com") return u.searchParams.get("view") === "cm";
  if (host === "outlook.live.com" || host === "outlook.office.com") return path.includes("/compose");
  if (host === "compose.mail.yahoo.com") return true;
  if (host === "connect.ok.ru") return path.startsWith("/offer");
  // Shariff's default "info" button points to this article about the buttons.
  if (host === "ct.de") return path === "/-2467514";
  return onHost(host, "addtoany.com", "sharethis.com", "mastodonshare.com", "toot.kytta.co", "s2f.kytta.co", "s2f.kytta.dev", "share.diasporafoundation.org", "mewe.com");
}

// First segments on a network's own host that are its pages, not anyone's account.
const RESERVED = new Set(["about", "help", "support", "legal", "tos", "terms", "privacy", "policy", "policies", "pricing", "features", "security",
  "copilot", "explore", "search", "settings", "login", "signup", "home", "membership", "topics", "tags", "hashtag", "business", "ads",
  "developers", "docs", "blog", "newsroom", "careers", "jobs", "watch", "marketplace", "events", "creators", "i", "intent", "share", "sharer",
  "reel", "reels", "stories", "gaming", "live", "trending", "enterprise", "solutions", "sponsors", "notifications", "messages", "photo",
  "playlist", "results", "redirect", "premium", "account", "feed", "shorts", "embed", "hashtag", "status", "channel", "post"]);
const ONE_SEGMENT = new Set(["instagram.com", "x.com", "twitter.com", "tiktok.com", "threads.net", "threads.com", "github.com", "gitlab.com",
  "medium.com", "twitch.tv", "behance.net", "dribbble.com", "soundcloud.com", "mastodon.social", "t.me", "linktr.ee", "fb.me", "m.me"]);
// YouTube's and Vimeo's own pages at the top of the site (youtube.com/static?template=terms, vimeo.com/channels).
const YOUTUBE_PAGES = new Set(["static", "t", "howyoutubeworks", "watch_videos", "attribution_link", "view_play_list", "trends", "kids", "music",
  "yt", "about", "creators", "ads", "jobs", "new", "upload", "subscription_manager", "feed", "account", "logout", "signin", "supported_browsers"]);
const VIMEO_PAGES = new Set(["channels", "groups", "ondemand", "categories", "blog", "features", "upgrade", "join", "log_in", "login", "search",
  "watch", "help", "about", "solutions", "enterprise", "create", "stock", "pricing", "privacy", "terms", "cookie_policy", "jobs", "staffpicks", "showcase", "album"]);
// An account's own tabs: x.com/acme/media, instagram.com/acme/reels/.
const PROFILE_TAB = /^(media|with_replies|likes|highlights|articles|followers|following|verified_followers|reels|tagged|guides)$/;

/**
 * A link to an account on a social network (x.com/acme, linkedin.com/in/jan, fosstodon.org/@jan),
 * not to something posted there: x.com/acme/status/1, a video or an article can be a source.
 * @param {string} href
 * @returns {boolean}
 */
export function isSocialProfile(href) {
  const p = hostAndPath(href);
  if (!p) return false;
  const { u, host, segs, path } = p;
  // A hashtag or topic page on a network (left by a tweet or TikTok embed) cites nothing either.
  if (onSocialNetwork(p) && /^(hashtag|tag|explore)$/.test(segs[0] || "")) return true;
  // A TikTok embed's sound page ("original sound"); an embedded tweet's cashtag or hashtag search.
  if (onHost(host, "tiktok.com") && segs[0] === "music") return true;
  if (onHost(host, "twitter.com", "x.com") && segs[0] === "search" && /^(ctag|hash|hashtag_click)$/.test(u.searchParams.get("src") || "")) return true;
  // A network's own home page ("on Vimeo", "Follow us on Instagram") cites nothing.
  if ((SOCIAL.includes(host) || PINTEREST.test(host)) && !segs.length && !u.search) return true;
  // A Medium or Tumblr blog's home (jan.medium.com) is an account, like medium.com/@jan.
  if (/\.(medium|tumblr)\.com$/.test(host) && !/^(www|help|policy|about|blog)\./.test(host) && !segs.length) return true;
  if (host === "substack.com") return (segs[0] === "profile" && segs.length === 2) || (/^@/.test(segs[0] || "") && segs.length === 1);
  if (onHost(host, "blogger.com")) return segs[0] === "profile" && segs.length === 2;
  if (host === "vimeo.com") return segs.length === 1 && !/^\d+$/.test(segs[0]) && !VIMEO_PAGES.has(segs[0]);
  // "Follow us on Google News", a WhatsApp channel.
  if (host === "news.google.com" && /^\/(publications|s)\//.test(path)) return true;
  if (onHost(host, "whatsapp.com") && segs[0] === "channel") return true;
  if (onHost(host, "linkedin.com")) return /^(in|company|school|showcase)$/.test(segs[0] || "") && segs.length >= 2;
  if (onHost(host, "youtube.com")) {
    return (segs[0] || "").startsWith("@") || (/^(channel|c|user)$/.test(segs[0] || "") && segs.length >= 2)
      || u.searchParams.has("sub_confirmation") || (segs.length === 1 && !u.search && !RESERVED.has(segs[0]) && !YOUTUBE_PAGES.has(segs[0]));
  }
  if (host === "bsky.app") return segs[0] === "profile" && segs.length === 2;
  if (onHost(host, "facebook.com")) {
    if (!/^([a-z]{2}(-[a-z]{2})?\.|web\.)?facebook\.com$/.test(host)) return false;
    if (path === "/profile.php") return true;
    if (/^(people|pages)$/.test(segs[0] || "") && segs.length <= 3) return true;
    return segs.length === 1 && !/\.php$/.test(segs[0]) && !RESERVED.has(segs[0]);
  }
  if (PINTEREST.test(host)) return segs.length === 1 && !RESERVED.has(segs[0]);
  if (onHost(host, "xing.com")) return /^(profile|pages|companies)$/.test(segs[0] || "") && segs.length === 2;
  if (onHost(host, "reddit.com")) return /^(user|u)$/.test(segs[0] || "") && segs.length === 2;
  if (ONE_SEGMENT.has(host) && segs.length && !RESERVED.has(segs[0])) {
    return segs.length === 1 || (segs.length === 2 && /^(x\.com|twitter\.com|instagram\.com)$/.test(host) && PROFILE_TAB.test(segs[1]));
  }
  // Mastodon and the rest of the fediverse, on any server: fosstodon.org/@jan (but /@jan/123 is a post).
  return segs.length === 1 && segs[0].length > 1 && segs[0].startsWith("@");
}

// A picture (Blogger and Substack link every image to its full size), a sign-in or sign-up page, and
// the edit and comment controls of a blog platform.
const PICTURE = /\.(jpe?g|png|gif|webp|avif|svg|heic)$/i;
function isPictureOrChrome(href, l = {}) {
  const p = hostAndPath(href);
  if (!p) return false;
  const { host, path } = p;
  // A link around a picture; a text link to a source's chart ("ECDC map") is a citation.
  if (PICTURE.test(path) && (l.image || !String(l.text ?? "").trim())) return true;
  if (host === "blogger.googleusercontent.com" && path.startsWith("/img/")) return true;
  if (/(^|\.)bp\.blogspot\.com$/.test(host) || /^i[0-3]\.wp\.com$/.test(host)) return true;
  if (host === "substackcdn.com" && path.startsWith("/image/")) return true;
  // A picture file on a CDN or file store ("View full size", "Download logo"): the site's own media.
  if (PICTURE.test(path) && /(^|\.)(cloudfront\.net|amazonaws\.com|b-cdn\.net|cdn\.shopify\.com|imgix\.net|cloudinary\.com|squarespace-cdn\.com|wixstatic\.com|files\.wordpress\.com|googleusercontent\.com|akamaized\.net|bunnycdn\.com|kxcdn\.com)$/.test(host)) return true;
  if (onHost(host, "blogger.com") && /^\/(post-edit\.g|comment\/|delete-comment\.g|rearrange|navbar\.g)/.test(path)) return true;
  return /^\/((m|account|accounts|user|users|auth)\/)?(sign-?in|log-?in|sign-?up|register)(\/|$)/.test(path);
}

/**
 * The external links in the main content that are real sources: distinct addresses, without share
 * buttons, social profiles (also any rel="me" link), paid links (rel="sponsored") and links in
 * comments (rel="ugc"), and not the site's own pages under another domain (bbc.co.uk on bbc.com).
 * The same address written another way (http, www., a trailing slash, a campaign tag) counts once.
 * @param {Array<Object>} links - content.js link details
 * @param {string[]} [pageUrls] - the page's own addresses (its URL and canonical)
 * @returns {{sources: number, left: {share: number, social: number, sponsored: number, ugc: number}}}
 */
export function countSources(links, pageUrls = []) {
  const seen = new Set();
  const left = { share: 0, social: 0, sponsored: 0, ugc: 0 };
  const own = pageUrls.filter(Boolean);
  for (const l of links || []) {
    if (!l?.external || l.context !== "main") continue;
    const h = String(l.href);
    // The same organisation under another domain (bbc.co.uk on bbc.com) is not an outside source.
    if (own.some((p) => sameOwner(h, p))) continue;
    // Not citations either: a picture's own file, a sign-in link, a blog platform's edit button.
    if (isPictureOrChrome(h, l)) continue;
    if (isShareLink(h, own)) left.share++;
    else if (l.sponsored) left.sponsored++;
    else if (l.ugc || l.comment) left.ugc++;
    // An embedded tweet's photo link (t.co, shown as pic.twitter.com/…) belongs to the tweet.
    else if (l.me || isSocialProfile(h) || /^pic\.(twitter|x)\.com\//i.test(String(l.text || "").trim())) left.social++;
    else {
      const key = urlKey(withoutTracking(h));
      seen.add(key ? key.replace(/^https?:\/\/(www\.)?/i, "") : h.replace(/#.*$/, ""));
    }
  }
  return { sources: seen.size, left };
}

// An author page by its address: /author/an/, /auteur/…, /team/an/, /redactie/….
const AUTHOR_PATH = /^(author|authors|auteur|auteurs|autor|autoren|autore|autori|writer|writers|team|people|profile|profiel|profil|perfil|profilo|redactie|redaction|redaktion|redaccion|redazione|journalist|journalisten|journalistes|medewerker|medewerkers|contributor|contributors|staff|experts?)$/;
const nameKey = (s) => fold(s).replace(/\s+/g, " ").trim();

/**
 * The page about the author, picked from the links content.js found in and around the byline: not
 * this page itself ("#", "", the post's own date link), not a comment's link (rel="ugc") and not a
 * share button. A rel="author" link comes first, then a link whose text is the author's name, then
 * one whose address looks like an author page; any other link (a section, a date) is not.
 * @param {Array<{href: string, text?: string, ugc?: boolean, author?: boolean}>} candidates
 * @param {string} [pageUrl]
 * @param {string[]} [names] - the author's names
 * @returns {string} the address, or ""
 */
/**
 * Is this own-site address about the author: under an author folder (/team/jan/, /author/an/) or
 * named after them (/jan-peeters/)? The site's home, a /blog/ folder or a language root is not.
 * @param {string} href
 * @param {string[]} [names]
 */
// Umlauts and ß as German slugs write them (Jürgen Weiß → juergen-weiss), next to the folded form.
const slugWords = (name) => {
  const de = String(name ?? "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
  return [fold(name), fold(de)].map((n) => n.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3));
};
// A personal site's own About page: the owner's page.
const ABOUT_ME = /^(about-?me|over-?mij|over-me|wie-ben-ik|qui-suis-je|ueber-?mich|uber-?mich|sobre-mi|chi-sono|quien-soy)$/;
export function isAuthorPage(href, names = []) {
  const segs = pathSegments(href);
  if (segs.some((s) => AUTHOR_PATH.test(s)) && segs.length >= 2) return true;
  const last = segs.at(-1) || "";
  if (segs.length === 1 && ABOUT_ME.test(last)) return true;
  const parts = last.split("-");
  return names.some((n) => slugWords(n).some((words) => words.length > 0 && words.every((w) => parts.includes(w))));
}

export function authorPageLink(candidates, pageUrl, names = []) {
  // This page, also when the address bar carries a campaign tag (?fbclid=, ?utm_source=).
  const here = pageUrl ? urlKey(withoutTracking(pageUrl)) : "";
  const wanted = new Set(names.map(nameKey).filter((n) => n.length >= 3));
  const usable = (candidates || []).filter((c) => {
    if (!c || c.ugc || !hostAndPath(c.href)) return false;
    if (here && urlKey(withoutTracking(c.href)) === here) return false;
    return !isShareLink(c.href, pageUrl ? [pageUrl] : []);
  });
  // Any other link in the byline (a section, the comments, a date) says nothing about the author.
  const pick = usable.find((c) => c.author) || usable.find((c) => wanted.has(nameKey(c.text)))
    || usable.find((c) => pathSegments(c.href).some((s) => AUTHOR_PATH.test(s)))
    // "Door mr. <a>Jan Peeters</a>" → /advocaten/jan-peeters/: a name of two words or more in the address.
    // The link's own text only when it is the byline's name: a CMS builds a tag's or a category's slug
    // from its text too ("By Jane Doe · <a>New York</a>" → /tag/new-york/).
    || usable.find((c) => {
      const own = stripTitles(c.text).split(",")[0];
      const leads = nameKey(own).length >= 3 && names.some((n) => nameKey(stripTitles(String(n).replace(/^[^:]{1,20}:\s*/, ""))).startsWith(nameKey(own)));
      return [...(leads ? [own] : []), ...names].some((n) => nameInSlug(c.href, n));
    });
  return pick ? pick.href : "";
}
// Every word (2 letters or more) of a name of at least two words in the last part of the address.
const nameInSlug = (href, name) => {
  const parts = (pathSegments(href).at(-1) || "").split("-");
  const de = String(name ?? "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
  return [fold(name), fold(de)].some((n) => {
    const words = n.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);
    // At most one more part (/jane-doe-md/), not a headline (/jan-peeters-wins-award/).
    return words.length >= 2 && parts.length <= words.length + 1 && words.every((w) => parts.includes(w));
  });
};
/**
 * A name without the titles in front of it ("mr. Jan Peeters", "Rechtsanwalt Jürgen Weiß", "Dr. med. An
 * De Smet", "Maître Marie Dupont"), which are no part of the person's address.
 * @param {string} name
 */
export function stripTitles(name) {
  let n = String(name ?? "").trim(), before;
  do {
    before = n;
    n = n.replace(/^(dr|prof|mr|mrs|ms|mevr|dhr|me|ma[iî]tre|avv|rechtsanw[aä]lt(in)?|rechtsanwaelt(in)?|ra|ing|ir|drs|mag|med|dott(\.?ssa)?|lic|abogad[oa]|avocate?|advocaat|notaris|notaire|notar(in)?|apotheker|kin[eé]|kinesitherapeut)\.?(\s+|$)/iu, "");
  } while (n !== before && n);
  return n.trim();
}
