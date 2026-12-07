// The fifth check of the trust signals (7 December 2026): a differential run of the code before the
// fourth fix round against the code after it. Each block is a case where the newer code was wrong and
// the older right, numbered as in that run.
import { describe, it, expect } from "vitest";
import { isAboutLink, isAboutSection, isPrivacyLink, isPrivacyPage, countSources, isSocialProfile } from "../lib/trust-links.js";
import { analyzeEEAT } from "../lib/geo.js";
import { analyze, html } from "./helpers/content-harness.js";

const link = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: true, external: false, ...extra });
const nav = (href, text = "", extra = {}) => link(href, text, { context: "nav", ...extra });
const ext = (href, extra = {}) => ({ href, text: "x", context: "main", internal: false, external: true, ...extra });
const row = (signals, label) => signals.find((s) => s.label === label);
const page = (url, details, extra = {}) => ({ url, schema: [], links: { details }, sectionLinks: [], ...extra });
const value = (d, label = "About & contact") => row(analyzeEEAT(d), label).value;
const privacy = (d) => value(d, "Privacy policy");

describe("#1 a table of contents is not the site's menu", () => {
  it.each([["Lo_studio", "Lo studio"], ["Le_groupe", "Le groupe"], ["De_club", "De club"], ["The_Firm", "The Firm"], ["Die_Kanzlei", "Die Kanzlei"]])(
    "a heading #%s (%s) is no About section", (id, text) => expect(isAboutSection({ id, text, menu: false }, "https://www.salute-news.it/x/")).toBe(false));

  it.each([
    ["Easy TOC", `<div id="ez-toc-container" class="ez-toc-v2_0"><nav><ul class="ez-toc-list"><li><a class="ez-toc-link" href="#Lo_studio">Lo studio</a></li><li><a class="ez-toc-link" href="#I_risultati">I risultati</a></li></ul></nav></div>`],
    ["Rank Math", `<div class="wp-block-rank-math-toc-block"><nav><ul><li><a href="#Lo_studio">Lo studio</a></li><li><a href="#I_risultati">I risultati</a></li></ul></nav></div>`],
    ["a <nav> in the article", `<nav><a href="#Lo_studio">Lo studio</a> <a href="#I_risultati">I risultati</a></nav>`]
  ])("through the real content.js: %s", async (_, toc) => {
    const d = await analyze(html(`<header><nav><a href="/">Home</a> <a href="/contatti/">Contatti</a></nav></header>
      <article>${toc}<h2 id="Lo_studio">Lo studio</h2><p>x</p><h2 id="I_risultati">I risultati</h2><p>y</p></article>`), { url: "https://www.salute-news.it/2026/12/caffe-e-cuore/" });
    expect(d.sectionLinks.every((s) => s.menu === false)).toBe(true);
    expect(row(analyzeEEAT(d), "About & contact").value).not.toMatch(/about section/);
  });

  it("a one-page site's own menu still counts", async () => {
    const d = await analyze(html(`<header><nav><a href="#praktijk">De praktijk</a> <a href="#contact">Contact</a></nav></header>
      <main><section id="praktijk"></section><section id="contact"></section></main>`), { url: "https://kine-janssens.be/" });
    expect(row(analyzeEEAT(d), "About & contact")).toMatchObject({ ok: true, value: "about section · contact section" });
  });
});

describe("#2 a site named 'Le Club' or 'The Clinic': its logo link home is not the About page", () => {
  it.each([["https://www.leclub-bar.fr/", "Le Club"], ["https://www.theclinic-aesthetics.co.uk/", "The Clinic"], ["https://www.leclub-bar.fr/fr/", "Le Club"]])(
    "%s (%s)", (href, text) => expect(isAboutLink(link(href, text, { context: "header" }), "https://www.leclub-bar.fr/menu/")).toBe(false));

  it("the home page doesn't call itself the About page", () => {
    const d = page("https://www.leclub-bar.fr/", [link("https://www.leclub-bar.fr/", "Le Club", { context: "header" }), link("mailto:bonjour@leclub-bar.fr", "bonjour@leclub-bar.fr")]);
    expect(value(d)).not.toMatch(/this is the about page|^about page/);
  });
});

describe("#3 a one-page restaurant's or shop's own section", () => {
  it.each([["restaurant", "Notre restaurant"], ["zaak", "Onze zaak"], ["restaurant", "Ons restaurant"], ["restaurant", "Unser Restaurant"],
    ["winkel", "Onze winkel"], ["boutique", "Notre boutique"], ["bib", "Onze bibliotheek"]])("#%s (%s) from the menu", (id, text) => {
    expect(isAboutSection({ id, text, menu: true }, "https://www.chez-marie.fr/")).toBe(true);
    expect(isAboutSection({ id, text, menu: false }, "https://www.chez-marie.fr/")).toBe(false);
  });
});

describe("#4 Joomla's /index.php/<lang>/ addresses", () => {
  it.each([["https://www.kanzlei-mueller.de/index.php/de/die-kanzlei", "Die Kanzlei"], ["https://www.kanzlei-mueller.de/index.php/en/the-firm", "The Firm"],
    ["https://www.cabinet-x.fr/index.php/fr/le-cabinet", "Le cabinet"]])("%s (%s)", (href, text) => {
    expect(isAboutLink(nav(href, text), new URL("/index.php/de/aktuelles/kuendigung-2027", href).href)).toBe(true);
    expect(value(page(href, [nav(href, text), link("mailto:info@x.de", "info@x.de")]))).toMatch(/^this is the about page/);
  });

  it("a privacy page there", () => expect(isPrivacyPage("https://www.kanzlei-mueller.de/index.php/de/datenschutz")).toBe(true));
});

describe("#5 'The Club' is as often a loyalty programme", () => {
  it("Shopify's /pages/the-club", () => {
    expect(isAboutLink(link("https://www.brand-x.com/pages/the-club", "The Club", { context: "header" }), "https://www.brand-x.com/products/hoodie")).toBe(false);
    const d = page("https://www.brand-x.com/pages/the-club", [link("https://www.brand-x.com/pages/the-club", "The Club", { context: "header" }),
      link("https://www.brand-x.com/pages/about-us", "About us"), link("https://www.brand-x.com/pages/contact", "Contact")]);
    expect(value(d)).toBe("about page · contact page");
  });

  it.each([["https://fc-village.fr/le-club/", "Le Club"], ["https://kv-dorp.be/de-club/", "De club"], ["https://sv-dorf.de/der-club/", "Der Club"]])(
    "a sports club's %s (%s) still counts", (href, text) => expect(isAboutLink(nav(href, text), new URL("/nieuws/x/", href).href)).toBe(true));
});

describe("#6 a page's own link in a sidebar menu", () => {
  it("the WordPress Pages widget", () => {
    const url = "https://www.bakkerij-x.be/?page_id=2";
    const d = page(url, [nav("https://www.bakkerij-x.be/", "Home"), nav("https://www.bakkerij-x.be/?page_id=5", "Producten"),
      link(url, "Over ons", { context: "sidebar" }), link("https://www.bakkerij-x.be/?page_id=7", "Contact", { context: "sidebar" })]);
    expect(value(d)).toBe("this is the about page · contact page");
  });

  it("a TYPO3 subnav", () => {
    const url = "https://www.stadtwerke-x.de/index.php?id=30";
    expect(value(page(url, [link(url, "Kontakt", { context: "sidebar" }), nav("https://www.stadtwerke-x.de/index.php?id=2", "Über uns")])))
      .toBe("about page · this is the contact page");
  });
});

describe("#7 a real address that ends in '#'", () => {
  it.each([["https://www.malerbetrieb-x.de/impressum#", "Impressum", /legal notice/], ["https://www.schilder-x.be/over-ons/#", "Over ons", /^about page/]])(
    "%s (%s) leads somewhere", (href, text, re) => {
      const d = page(new URL("/diensten/", href).href, [link(href, text), link(new URL("/contact/#", href).href, "Contact")]);
      expect(value(d)).toMatch(re);
      expect(value(d)).toMatch(/contact page/);
    });

  it("'#' on this page still leads nowhere", () => {
    const url = "https://www.schilder-x.be/diensten/";
    expect(value(page(url, [link(`${url}#`, "Over ons"), link("https://www.schilder-x.be/contact/", "Contact")]))).toMatch(/^no about page/);
  });
});

describe("#8 a practice-area page whose menu label is a privacy word", () => {
  it.each([["https://www.kanzlei-weiss.de/datenschutzrecht/", "Datenschutz", "https://www.kanzlei-weiss.de/datenschutzerklaerung/", "Datenschutzerklärung"],
    ["https://www.advocaten-x.nl/privacyrecht/", "Privacy", "https://www.advocaten-x.nl/privacyverklaring/", "Privacyverklaring"],
    ["https://www.lawfirm.example/data-protection-law/", "Data protection", "https://www.lawfirm.example/privacy-policy/", "Privacy policy"]])(
    "%s", (url, label, policy, policyText) => expect(privacy(page(url, [nav(url, label), link(policy, policyText)]))).toBe("linked"));

  it("the policy's own menu link still makes it the policy", () => {
    const url = "https://www.kanzlei-weiss.de/datenschutzerklaerung/";
    expect(privacy(page(url, [link(url, "Datenschutz")]))).toBe("this is the privacy policy");
  });
});

describe("#9 a menu label joining two privacy names, to a one-word policy address", () => {
  it.each([["/privacy/", "Privacy & GDPR"], ["/privacy/", "GDPR & Privacy"], ["/privacy/", "Privacy / GDPR"], ["/privacy/", "Privacy & Data Protection"],
    ["/data-protection/", "Data Protection & Privacy"], ["/privacy/", "Privacy & AVG"], ["/privacy/", "Privacy en AVG"], ["/avg/", "AVG & Privacy"],
    ["/datenschutz/", "Datenschutz & DSGVO"], ["/datenschutz/", "DSGVO / Datenschutz"], ["/confidentialite/", "Confidentialité & RGPD"],
    ["/vie-privee/", "Vie privée & RGPD"], ["/privacidad/", "Privacidad y RGPD"], ["/privacy/", "Privacy e GDPR"], ["/privacy/", "Online privacy"],
    ["/privacy/", "GDPR privacy"]])("%s (%s)", (path, text) => {
    const href = `https://www.dentalcare-leeds.co.uk${path}`;
    expect(isPrivacyLink(nav(href, text), "https://www.dentalcare-leeds.co.uk/blog/whitening/")).toBe(true);
    expect(isPrivacyLink(link(href, text, { context: "sidebar" }), "https://www.dentalcare-leeds.co.uk/blog/whitening/")).toBe(true);
  });
});

describe("#10 an in-article privacy word to a two-name topic post", () => {
  it.each([["https://www.techblog-x.nl/online-privacy/", "privacy"], ["https://www.lawfirm-x.com/privacy-and-data-protection/", "privacy"],
    ["https://www.lawfirm-x.com/privacy-data-protection/", "data protection"], ["https://www.consult-x.co.uk/gdpr-data-protection/", "data protection"],
    ["https://www.it-blog-x.de/datenschutz-dsgvo/", "Datenschutz"], ["https://www.blog-x.fr/rgpd-donnees-personnelles/", "données personnelles"],
    ["https://www.blog-x.fr/vie-privee-rgpd/", "vie privée"], ["https://www.blog-x.es/proteccion-de-datos-rgpd/", "protección de datos"],
    ["https://www.techblog-x.nl/global-privacy/", "privacy"], ["https://www.techblog-x.nl/gdpr-privacy/", "privacy"]])("%s (%s)", (href, text) => {
    expect(isPrivacyLink(link(href, text, { context: "main" }), new URL("/beste-vpn-2026/", href).href)).toBe(false);
  });
});

describe("#11 Google Sites is a site, not a policy service", () => {
  const home = "https://sites.google.com/view/bs-de-regenboog/home";
  it("a lesson about privacy", () => {
    expect(isPrivacyLink(link("https://sites.google.com/view/bs-de-regenboog/lessen/privacy", "Privacy", { context: "main" }), home)).toBe(false);
    expect(isPrivacyLink(link("https://sites.google.com/view/bs-de-regenboog/blog/online-privacy", "Online privacy", { context: "main" }), home)).toBe(false);
    expect(isPrivacyPage("https://sites.google.com/view/bs-de-regenboog/lessen/privacy")).toBe(false);
  });

  it("a policy in Google Docs still counts", () => expect(isPrivacyLink(link("https://docs.google.com/document/d/abc/edit", "Privacy", { context: "main" }), home)).toBe(true));
});

describe("#12 a privacy word in a menu, to a practice, news, service or account page", () => {
  it.each([["https://www.kanzlei-schmidt.de/rechtsgebiete/datenschutz/", "Datenschutz", "nav"], ["https://www.smithlaw.com/practice-areas/privacy/", "Privacy", "nav"],
    ["https://www.cabinet-avocat.fr/expertises/protection-des-donnees/", "Protection des données", "nav"], ["https://www.itconsult.de/leistungen/datenschutz/", "Datenschutz", "nav"],
    ["https://www.itconsult.co.uk/services/data-protection/", "Data protection", "nav"], ["https://www.techsite.nl/tech/privacy/", "Privacy", "nav"],
    ["https://www.app.example/account/privacy", "Privacy", "sidebar"], ["https://www.shop.example/blogs/news/tagged/privacy", "Privacy", "nav"]])("%s (%s)", (href, text, context) => {
    const home = new URL("/", href).href;
    expect(isPrivacyLink(link(href, text, { context }), home)).toBe(false);
    expect(privacy(page(home, [link(href, text, { context }), nav(new URL("/kontakt/", href).href, "Kontakt")]))).toBe("not linked");
  });

  it.each([["https://www.kanzlei-schmidt.de/datenschutz/", "Datenschutz"], ["https://www.smithlaw.com/legal/privacy/", "Privacy"], ["https://www.x.de/rechtliches/datenschutz/", "Datenschutz"]])(
    "a policy address still counts: %s", (href, text) => expect(isPrivacyLink(nav(href, text), new URL("/", href).href)).toBe(true));
});

describe("#13 help and support folders hold a policy only under one name", () => {
  it.each(["https://www.consult-x.de/service/gdpr-data-protection/", "https://www.consult-x.co.uk/help/online-privacy/",
    "https://www.isp-x.co.uk/support/online-privacy/", "https://www.consult-x.co.uk/support/privacy-data-protection/"])("%s", (url) => {
    expect(isPrivacyPage(url)).toBe(false);
    expect(isPrivacyLink(nav(url, "Online privacy"), new URL("/", url).href)).toBe(false);
  });

  it.each(["https://www.isp-x.co.uk/help/privacy/", "https://www.x.nl/over-ons/privacy/", "https://www.x.de/hilfe/datenschutz/"])("%s still counts", (url) => {
    expect(isPrivacyPage(url)).toBe(true);
    expect(isPrivacyLink(link(url, "Privacy"), new URL("/", url).href)).toBe(true);
  });
});

describe("#15 a page about the site's own organisation or person", () => {
  const graph = (url, nodes, og = "website") => ({ url, og: { type: og }, links: { details: [] }, sectionLinks: [], schema: [{ raw: { "@context": "https://schema.org", "@graph": nodes } }] });
  const org = { "@type": "HousePainter", "@id": "https://www.schilderwerken-peeters.be/#organization", name: "Schilderwerken Peeters",
    logo: "https://www.schilderwerken-peeters.be/logo.png", sameAs: ["https://www.facebook.com/schilderwerkenpeeters"] };

  it("an About page without a WebSite node", () => {
    const d = graph("https://www.schilderwerken-peeters.be/over-ons/", [org,
      { "@type": "AboutPage", "@id": "https://www.schilderwerken-peeters.be/over-ons/#webpage", about: { "@id": org["@id"] } }]);
    expect(row(analyzeEEAT(d), "Organization entity")).toMatchObject({ ok: true });
  });

  it("a blog post whose article names the publisher", () => {
    const d = graph("https://www.schilderwerken-peeters.be/blog/verf-kiezen/", [org,
      { "@type": "WebPage", "@id": "https://www.schilderwerken-peeters.be/blog/verf-kiezen/#webpage", about: { "@id": org["@id"] } },
      { "@type": "BlogPosting", headline: "Verf kiezen", publisher: { "@id": org["@id"] }, author: { "@type": "Person", name: "Jan Peeters" } }], "article");
    expect(row(analyzeEEAT(d), "Organization entity")).toMatchObject({ ok: true });
  });

  it("a portfolio's profile page", () => {
    const person = { "@type": "Person", "@id": "https://www.marie-dubois.fr/#person", name: "Marie Dubois", sameAs: ["https://www.linkedin.com/in/mariedubois"] };
    const d = graph("https://www.marie-dubois.fr/", [person, { "@type": "ProfilePage", "@id": "https://www.marie-dubois.fr/#webpage", mainEntity: { "@id": person["@id"] }, about: { "@id": person["@id"] } }]);
    expect(row(analyzeEEAT(d), "Person entity")).toMatchObject({ ok: true });
  });
});

describe("#16 a link around a picture, with text of its own or on a CDN", () => {
  const url = "https://www.kapper-an.be/blog/kapsels-2026/";
  const sources = `<p>Zie <a href="https://www.sciensano.be/nl/x">Sciensano</a> en <a href="https://www.who.int/x">de WHO</a>.</p>`;
  it("a lightbox link with screen-reader text", async () => {
    const pics = [1, 2, 3].map((n) => `<a href="https://kapper-an.b-cdn.net/uploads/2026/12/kapsel-${n}.jpg" class="glightbox"><img src="https://kapper-an.b-cdn.net/uploads/2026/12/kapsel-${n}-300x300.jpg" alt=""><span class="screen-reader-text">Afbeelding vergroten</span></a>`).join("");
    const d = await analyze(html(`<head><meta property="og:type" content="article"></head><article>${pics}${sources}</article>`), { url });
    expect(row(analyzeEEAT(d), "External citations").value).toMatch(/^2 sources/);
  });

  it("an Elementor gallery with overlay titles on S3", async () => {
    const pics = [1, 2, 3, 4].map((n) => `<a class="e-gallery-item" href="https://fotoclub-gent.s3.eu-west-1.amazonaws.com/wp-content/uploads/2026/11/expo-${n}.jpg"><div class="e-gallery-image" role="img"></div><div class="elementor-gallery-item__title">Foto ${n}</div></a>`).join("");
    const d = await analyze(html(`<head><meta property="og:type" content="article"></head><article>${pics}${sources}</article>`), { url });
    expect(row(analyzeEEAT(d), "External citations").value).toMatch(/^2 sources/);
  });

  it.each(["https://cdn.shopify.com/s/files/1/0001/files/bougie.jpg", "https://res.cloudinary.com/x/image/upload/v1/logo.png", "https://images.squarespace-cdn.com/x/logo.png"])(
    "'Download logo' to %s", (href) => expect(countSources([ext(href, { text: "Download logo" })], [url]).sources).toBe(0));

  it("a text link to a chart elsewhere still counts", () => expect(countSources([ext("https://ourworldindata.org/grapher/life-expectancy.png", { text: "the chart" })], [url]).sources).toBe(1));
});

describe("#17 a byline link to a specialty, location or practice area", () => {
  it.each([["https://www.az-zuid.be/nieuws/hartfalen-2026/", "Door dr. An De Smet, cardioloog", "https://www.az-zuid.be/artsen/specialismen/cardiologie/", "cardioloog"],
    ["https://www.peeters-advocaten.be/blog/ontslag/", "Mr. Jan Peeters, advocaat arbeidsrecht", "https://www.peeters-advocaten.be/advocaten/arbeidsrecht/", "advocaat arbeidsrecht"],
    ["https://www.familyclinic.com/blog/flu-2026/", "By our care team · Find a provider", "https://www.familyclinic.com/providers/", "Find a provider"],
    ["https://www.kanzlei-x.de/ratgeber/x/", "Von Jürgen Weiß", "https://www.kanzlei-x.de/anwaelte/fachgebiete/arbeitsrecht/", "Arbeitsrecht"]])("%s", (url, byline, href, text) => {
    const d = { url, og: { type: "article" }, schema: [], links: { details: [] }, sectionLinks: [], authorByline: byline, authorLinks: [{ href, text, ugc: false, author: false }] };
    expect(row(analyzeEEAT(d), "Author details").value).not.toMatch(/^author page/);
  });

  it("the lawyer's own page still counts", () => {
    const d = { url: "https://www.kanzlei-x.de/ratgeber/x/", og: { type: "article" }, schema: [], links: { details: [] }, sectionLinks: [], authorByline: "Von Jürgen Weiß",
      authorLinks: [{ href: "https://www.kanzlei-x.de/anwaelte/juergen-weiss/", text: "Jürgen Weiß", ugc: false, author: false }] };
    expect(row(analyzeEEAT(d), "Author details").value).toMatch(/^author page/);
  });
});

describe("#18 a Medium or Tumblr blog's home is an account", () => {
  it.each(["https://jan.medium.com/", "https://jan.medium.com", "https://jan.medium.com/?source=post_page-----abc", "https://jan.tumblr.com/", "https://staff.tumblr.com/"])(
    "%s", (href) => {
      expect(isSocialProfile(href)).toBe(true);
      expect(countSources([ext(href)], ["https://www.janpeeters.be/2026/12/static-sites/"]).sources).toBe(0);
    });

  it.each(["https://jan.medium.com/static-sites-in-2026-abc123", "https://help.medium.com/", "https://jan.tumblr.com/post/123/static-sites"])(
    "a post or help page is not: %s", (href) => expect(isSocialProfile(href)).toBe(false));
});
