// The fourth check of the trust signals (7 December 2026): a differential run of the code before the
// third fix round against the code after it, on about 1,300 realistic inputs. Each block is a case
// where the newer code was wrong and the older right, numbered as in that run.
import { describe, it, expect } from "vitest";
import { isAboutLink, isAboutSection, isPrivacyLink, isPrivacyPage, countSources, isSocialProfile } from "../lib/trust-links.js";
import { analyzeEEAT } from "../lib/geo.js";
import { analyze, html } from "./helpers/content-harness.js";

const link = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: true, external: false, ...extra });
const nav = (href, text = "", extra = {}) => link(href, text, { context: "nav", ...extra });
const ext = (href, extra = {}) => ({ href, text: "x", context: "main", internal: false, external: true, ...extra });
const row = (signals, label) => signals.find((s) => s.label === label);
const page = (url, details, extra = {}) => ({ url, schema: [], links: { details }, ...extra });
const value = (d, label = "About & contact") => row(analyzeEEAT(d), label).value;

describe("#1 a one-page site's section named after the organisation", () => {
  it.each([["praktijk", "De praktijk"], ["cabinet", "Le cabinet"], ["praxis", "Die Praxis"], ["kantoor", "Het kantoor"], ["firm", "The Firm"],
    ["studio", "Lo studio"], ["despacho", "El despacho"], ["agence", "L'agence"], ["association", "L'association"]])("#%s (%s)", (id, text) => {
    expect(isAboutSection({ id, text, menu: true }, "https://kine-janssens.be/")).toBe(true);
    const d = page("https://kine-janssens.be/", [link("https://kine-janssens.be/privacy/", "Privacy")],
      { sectionLinks: [{ id, text, menu: true }, { id: "behandelingen", text: "Behandelingen", menu: true }, { id: "contact", text: "Contact", menu: true }] });
    expect(value(d)).toBe("about section · contact section");
  });

  it("through the real content.js", async () => {
    const d = await analyze(html(`<nav><a href="#praktijk">De praktijk</a> <a href="#behandelingen">Behandelingen</a> <a href="#contact">Contact</a></nav>
      <section id="praktijk"></section><section id="behandelingen"></section><section id="contact"></section>`), { url: "https://kine-janssens.be/" });
    expect(row(analyzeEEAT(d), "About & contact")).toMatchObject({ ok: true, value: "about section · contact section" });
  });
});

describe("#2 'The Firm', 'Die Firma', 'De school', 'The Clinic', 'Le Club' in the top menu", () => {
  it.each([
    ["https://smithlaw.com/the-firm/", "The Firm"], ["https://acmegroup.com/en/the-group/", "The Group"], ["https://schreinerei-meier.de/die-firma/", "Die Firma"],
    ["https://ecole-saint-joseph.fr/l-ecole/", "L'école"], ["https://basisschool-sint-jan.be/de-school/", "De school"], ["https://example-clinic.co.uk/the-clinic/", "The Clinic"],
    ["https://clinica-dental.es/la-clinica/", "La clínica"], ["https://fc-village.fr/le-club/", "Le Club"]
  ])("%s (%s)", (href, text) => expect(isAboutLink(nav(href, text), new URL("/blog/x/", href).href)).toBe(true));

  it("a law firm's blog post", () => {
    expect(value(page("https://smithlaw.com/blog/x/", [nav("https://smithlaw.com/the-firm/", "The Firm"), nav("https://smithlaw.com/contact/", "Contact")])))
      .toBe("about page · contact page");
  });
});

describe("#3 'the + kind' one folder down", () => {
  it.each([
    "https://kine-janssens.be/praktijk/de-praktijk/", "https://cabinet-durand.fr/presentation/le-cabinet/", "https://kanzlei-mueller.de/ueber-uns/die-kanzlei/",
    "https://kanzlei-mueller.de/index.php/die-kanzlei", "https://kine-janssens.blogspot.com/p/de-praktijk.html", "https://advocaten-peeters.be/be/nl/het-kantoor/",
    "https://kanzlei-mueller.ch/ch/de/die-kanzlei/"
  ])("%s", (href) => {
    const text = { "de-praktijk": "De praktijk", "le-cabinet": "Le cabinet", "die-kanzlei": "Die Kanzlei", "het-kantoor": "Het kantoor" }[href.match(/(de-praktijk|le-cabinet|die-kanzlei|het-kantoor)/)[1]];
    expect(isAboutLink(nav(href, text), new URL("/", href).href)).toBe(true);
  });

  it("while a series, a product or a menu item stays out", () => {
    expect(isAboutLink(nav("https://tvgids.example/series/het-kantoor", "Het Kantoor"), "https://tvgids.example/")).toBe(false);
    expect(isAboutLink(nav("https://bookshop.example/products/the-firm", "The Firm"), "https://bookshop.example/")).toBe(false);
  });
});

describe("#4 a page's own link counts only in a menu, and not in a topic archive", () => {
  it.each([
    ["https://tvgids.example/series/het-kantoor", link("https://tvgids.example/series/het-kantoor", "Het Kantoor", { context: "breadcrumb" })],
    ["https://bookshop.example/products/the-practice", link("https://bookshop.example/products/the-practice", "The Practice", { context: "breadcrumb" })],
    ["https://wielerploeg.example/category/team/", nav("https://wielerploeg.example/category/team/", "Team")]
  ])("%s", (url, self) => {
    expect(value(page(url, [self, link(new URL("/contact/", url).href, "Contact")]))).toBe("no about page · contact page");
  });
});

describe("#5 an empty href or a '#' placeholder leads nowhere", () => {
  it("an unwired 'Contact' button", () => {
    const d = page("https://schilder-peeters.be/diensten/", [nav("https://schilder-peeters.be/over-ons/", "Over ons"),
      link("https://schilder-peeters.be/diensten/", "Contact", { context: "main", broken: true })]);
    expect(value(d)).toBe("about page · no contact");
  });

  it("a dropdown's parent 'Over ons' on /diensten/ and on the home page", () => {
    const contact = nav("https://schilder-peeters.be/contact/", "Contact");
    expect(value(page("https://schilder-peeters.be/diensten/", [nav("https://schilder-peeters.be/diensten/", "Over ons", { broken: true }), contact]))).toBe("no about page · contact page");
    expect(value(page("https://schilder-peeters.be/", [nav("https://schilder-peeters.be/#", "Over ons"), contact]))).toBe("no about page · contact page");
  });
});

describe("#6 'our' shop, restaurant or library is not the About page", () => {
  it.each([["https://bougies-x.fr/boutique/", "Notre boutique"], ["https://hotelroyal.com/restaurant/", "Our restaurant"], ["https://fietsen-x.nl/winkel/", "Onze winkel"],
    ["https://hotel-alpen.de/restaurant/", "Unser Restaurant"], ["https://uni.be/bibliotheek/", "Onze bibliotheek"]])("%s (%s)", (href, text) => {
    expect(isAboutLink(nav(href, text), new URL("/x/", href).href)).toBe(false);
  });

  it("while 'Over de winkel' and 'About the restaurant' are", () => {
    expect(isAboutLink(nav("https://fietsen-x.nl/over-de-winkel/", "Over de winkel"), "https://fietsen-x.nl/")).toBe(true);
    expect(isAboutLink(nav("https://e.com/about-the-restaurant/", "About the restaurant"), "https://e.com/")).toBe(true);
  });
});

describe("#7 a CMS footer menu (context nav) with one privacy word", () => {
  it.each([
    ["https://www.acme-plumbing.com/blog/winter-pipes/", "https://www.acme-plumbing.com/about-us/privacy/", "Privacy"],
    ["https://www.sv-blau-weiss.de/index.php/aktuelles/sommerfest", "https://www.sv-blau-weiss.de/index.php/datenschutz", "Datenschutz"],
    ["https://www.e.de/aktuelles/x/", "https://www.e.de/service/datenschutz/", "Datenschutz"], ["https://www.e.fr/blog/x/", "https://www.e.fr/infos/confidentialite/", "Confidentialité"]
  ])("%s", (url, href, text) => {
    expect(isPrivacyLink(nav(href, text), url)).toBe(true);
    expect(value(page(url, [nav(href, text)]), "Privacy policy")).toBe("linked");
  });

  it("through the real content.js, a WordPress footer menu", async () => {
    const d = await analyze(html(`<main><p>Post</p></main><footer class="site-footer"><nav><ul id="menu-footer" class="menu"><li class="menu-item"><a href="/about-us/privacy/">Privacy</a></li></ul></nav></footer>`),
      { url: "https://www.acme-plumbing.com/blog/winter-pipes/" });
    expect(row(analyzeEEAT(d), "Privacy policy")).toMatchObject({ ok: true, value: "linked" });
  });

  it("while a 'Privacy' link in the article to a news topic is not", () => {
    expect(isPrivacyLink(link("https://news.example/tech/privacy/", "Privacy", { context: "main" }), "https://news.example/")).toBe(false);
  });
});

describe("#8 a policy as a file or on a policy service", () => {
  it.each(["https://www.bakkerij-peeters.be/wp-content/uploads/2024/03/privacyverklaring-bakkerij-peeters.pdf", "https://app.termly.io/document/privacy-policy/0d5c1b52",
    "https://www.privacypolicies.com/live/0d5c1b52-1d8a", "https://www.freeprivacypolicy.com/live/abc", "https://www.iubenda.com/privacy-policy/123/legal",
    "https://docs.google.com/document/d/1AbC/edit", "https://e.be/files/privacy.docx"])("%s", (href) => {
    expect(isPrivacyLink(nav(href, "Privacy", { internal: false, external: true }), "https://www.myapp.dev/blog/launch/")).toBe(true);
    expect(isPrivacyLink({ ...nav(href, "Online privacy"), internal: false, external: true }, "https://www.myapp.dev/")).toBe(true);
  });
});

describe("#9 more legal folders and region folders", () => {
  it.each(["legal-notice", "legal-info", "legal-information", "impressum", "disclaimer", "juridische-informatie", "wettelijke-informatie", "rechtliche-informationen",
    "informations-legales", "infos-legales", "informacion-legal", "note-legali", "informazioni-legali", "our-policies", "site-policies", "about-us", "ueber-uns",
    "qui-sommes-nous", "over"])("/%s/privacy/ as a policy place", (folder) => {
    expect(isPrivacyLink(nav(`https://www.example.eu/${folder}/privacy/`, "Online privacy"), "https://www.example.eu/")).toBe(true);
    expect(isPrivacyPage(`https://www.example.eu/${folder}/privacy/`)).toBe(true);
  });

  it.each(["global/en", "int/en", "intl/en", "emea/en", "en/global"])("/%s/privacy/", (prefix) => {
    expect(isPrivacyPage(`https://www.acme-industries.com/${prefix}/privacy/`)).toBe(true);
    expect(value(page(`https://www.acme-industries.com/${prefix}/products/`, [link(`https://www.acme-industries.com/${prefix}/privacy/`, "Privacy", { context: "main" })]), "Privacy policy")).toBe("linked");
  });
});

describe("#10 #11 the policy's own menu link, and /your-privacy/", () => {
  it.each([
    ["https://www.clinica-sol.es/informacion-legal/proteccion-de-datos/", "Protección de datos"], ["https://www.mutuelle-x.fr/aide/respect-de-la-vie-privee/", "Respect de la vie privée"],
    ["https://www.example.co.uk/your-privacy/", "Your privacy"], ["https://www.a.be/fr/informations-legales/protection-des-donnees/", "Protection des données"]
  ])("%s", (url, text) => {
    expect(value(page(url, [nav(url, text)]), "Privacy policy")).toBe("this is the privacy policy");
  });

  it.each(["https://www.a.be/your-privacy/", "https://www.a.be/en/your-privacy/", "https://www.a.be/website-privacy/", "https://www.a.be/customer-privacy/"])("%s is the policy", (url) => {
    expect(isPrivacyPage(url)).toBe(true);
    expect(isPrivacyLink(nav(url, "Your privacy"), "https://www.a.be/blog/")).toBe(true);
  });

  it("while a law firm's practice page with its own menu link is not", () => {
    const url = "https://lawfirm.example/expertise/privacy-and-data-protection/";
    expect(value(page(url, [nav(url, "Privacy & Data Protection")]), "Privacy policy")).toBe("not linked");
  });
});

describe("#12 a customer area's 'Vos données'", () => {
  it("is not the privacy policy", () => {
    const url = "https://www.banque-x.fr/espace-client/vos-donnees/";
    expect(value(page(url, [nav("https://www.banque-x.fr/espace-client/", "Mon espace"), nav("https://www.banque-x.fr/contact/", "Contact")]), "Privacy policy")).toBe("not linked");
    expect(isPrivacyLink(nav(url, "Vos données"), "https://www.banque-x.fr/espace-client/")).toBe(false);
  });
});

describe("#13 #15 a blog's old platform home and a brand's own .blog or .dev site", () => {
  it.each([
    ["https://www.jansrecepten.be/2026/12/stoofvlees.html", "https://jansrecepten.blogspot.com/2014/02/frieten.html"],
    ["https://janpeeters.be/x/", "https://janpeeters.wordpress.com/2015/01/x/"], ["https://www.astralcodexten.com/p/x", "https://astralcodexten.substack.com/p/y"],
    ["https://developers.google.com/style/", "https://google.github.io/styleguide/jsguide.html"],
    ["https://github.blog/ai-and-ml/github-copilot/whats-new/", "https://docs.github.com/en/copilot"], ["https://shopify.dev/docs/apps/build", "https://help.shopify.com/en/manual/apps"],
    ["https://www.shopify.com/blog/x", "https://shopify.dev/docs/api/admin-graphql"], ["https://spotify.design/article/x", "https://www.spotify.com/be-nl/premium/"]
  ])("%s citing %s is the same owner", (url, h) => expect(countSources([ext(h)], [url]).sources).toBe(0));

  it("while other blogs on the platform and same-named public bodies are sources", () => {
    expect(countSources([ext("https://anna.blogspot.com/x.html"), ext("https://health.gov/x")], ["https://jan.blogspot.com/y.html"]).sources).toBe(2);
    expect(countSources([ext("https://www.cdc.gov/x")], ["https://www.health.com/y"]).sources).toBe(1);
    expect(countSources([ext("https://jan.github.io/x"), ext("https://github.com/acme/x")], ["https://alice.github.io/y"]).sources).toBe(2);
  });
});

describe("#14 an article's own 'Notes' section", () => {
  it("is not the comments", async () => {
    const d = await analyze(html(`<main id="quarto-document-content"><p>Flu in 2026.</p><section id="notes" class="level2"><h2>Notes</h2><ol>
      <li>Data from <a href="https://www.ecdc.europa.eu/en/seasonal-influenza">ECDC surveillance</a>.</li><li>See <a href="https://www.who.int/news-room/fact-sheets/detail/influenza">WHO fact sheet</a>.</li>
      <li>And <a href="https://www.sciensano.be/nl/biblio/griep-2026">Sciensano's report</a>.</li></ol></section></main>`, `<meta property="og:type" content="article">`),
    { url: "https://jan.netlify.app/posts/flu-2026/" });
    expect(d.links.details.filter((l) => l.external).every((l) => !l.comment)).toBe(true);
    expect(row(analyzeEEAT(d), "External citations")).toMatchObject({ ok: true, value: "3 sources" });
  });
});

describe("#16 a byline name with a credential", () => {
  it.each([["By Jane Doe, MD", "Jane Doe, MD", "/providers/jane-doe-md/"], ["Sarah Jones, CFA", "Sarah Jones, CFA", "/sarah-jones-5091234"],
    ["Door Jan Peeters, advocaat-vennoot", "Jan Peeters, advocaat-vennoot", "/advocaten/jan-peeters"], ["Peeters, Jan", "Peeters, Jan", "/x/peeters-jan/"],
    ["By Jane Doe, MD", "Jane Doe", "/x/jane/"]])("%s linked as %s", (byline, text, path) => {
    const d = { url: "https://www.familyclinic.com/blog/flu-2026/", og: { type: "article" }, schema: [], links: { details: [] }, sectionLinks: [],
      authorByline: byline, authorLinks: [{ href: `https://www.familyclinic.com${path}`, text, ugc: false, author: false }] };
    expect(row(analyzeEEAT(d), "Author details")).toMatchObject({ ok: true, value: "author page · no bio · no profiles" });
  });
});

describe("#17 own-site author pages: an About-me page, German slugs and a lawyers' folder", () => {
  const authorWith = (url, name, same) => ({ url, og: { type: "article" }, links: { details: [] }, authorByline: name,
    schema: [{ type: "Article", raw: { "@type": "Article", headline: "x", author: { "@type": "Person", name, sameAs: [same] } } }] });
  it.each([
    ["https://janpeeters.be/blog/btw-2027/", "Jan Peeters", "https://janpeeters.be/over-mij/"], ["https://janpeeters.be/blog/btw-2027/", "Jan Peeters", "https://janpeeters.be/about-me/"],
    ["https://janpeeters.be/blog/btw-2027/", "Jan Peeters", "https://janpeeters.be/ueber-mich/"],
    ["https://www.kanzlei-weiss.de/ratgeber/kuendigung/", "Jürgen Weiß", "https://www.kanzlei-weiss.de/anwaelte/juergen-weiss/"],
    ["https://www.kanzlei-weiss.de/ratgeber/kuendigung/", "Jürgen Weiß", "https://www.kanzlei-weiss.de/juergen-weiss/"]
  ])("%s, %s, %s", (url, name, same) => {
    expect(row(analyzeEEAT(authorWith(url, name, same)), "Author details").value).toBe("author page · no bio · no profiles");
  });
});

describe("#18 a page about a reviewed business", () => {
  it("doesn't make that business the site's own organisation", () => {
    const d = { url: "https://www.vergelijk.be/bedrijven/acme-renovatie-gent/", og: { type: "website" }, links: { details: [] }, sectionLinks: [], schema: [{ raw: { "@context": "https://schema.org", "@graph": [
      { "@type": "ItemPage", "@id": "https://www.vergelijk.be/bedrijven/acme-renovatie-gent/", about: { "@id": "https://www.vergelijk.be/bedrijven/acme-renovatie-gent/#business" } },
      { "@type": "HomeAndConstructionBusiness", "@id": "https://www.vergelijk.be/bedrijven/acme-renovatie-gent/#business", name: "Acme Renovatie" },
      { "@type": "Organization", "@id": "https://www.vergelijk.be/#organization", name: "Vergelijk", logo: "https://www.vergelijk.be/logo.png", sameAs: ["https://www.linkedin.com/company/vergelijk/"] },
      { "@type": "WebSite", "@id": "https://www.vergelijk.be/#website", publisher: { "@id": "https://www.vergelijk.be/#organization" } }
    ] } }] };
    expect(row(analyzeEEAT(d), "Organization entity")).toMatchObject({ ok: true, value: "logo · 1 sameAs link" });
  });
});

describe("#19 a picture link versus a text link to a chart", () => {
  it("content.js marks a link around a picture", async () => {
    const d = await analyze(html(`<main><p><a href="https://blogger.googleusercontent.com/img/b/x/s1600/a.jpg"><img src="https://blogger.googleusercontent.com/img/b/x/s320/a.jpg" alt=""></a>
      <a href="https://cdn.example/chart.png">the chart</a></p></main>`));
    expect(d.links.details.find((l) => /a\.jpg$/.test(l.href))).toMatchObject({ image: true });
    expect(d.links.details.find((l) => l.text === "the chart")).toMatchObject({ image: false });
  });
});

describe("#20 a blog's home on Ghost, Hashnode or Notion is a source", () => {
  it.each(["https://jan.ghost.io/", "https://jan.hashnode.dev/", "https://acme.notion.site/", "https://jan.substack.com/"])("%s", (h) => {
    expect(isSocialProfile(h)).toBe(false);
    expect(countSources([ext(h)], ["https://www.techblog.be/2026/12/static-sites/"]).sources).toBe(1);
  });
});
