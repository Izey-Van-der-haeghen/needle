// The last check of the trust signals before 1.0.3 (7 December 2026): a differential run of the code
// before the fifth fix round against the code after it, reporting serious regressions only. Each block
// is a case where the newer code was wrong and the older right.
import { describe, it, expect } from "vitest";
import { isAboutLink, stripTitles } from "../lib/trust-links.js";
import { analyzeEEAT } from "../lib/geo.js";
import { analyze, html } from "./helpers/content-harness.js";

const link = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: true, external: false, ...extra });
const nav = (href, text = "", extra = {}) => link(href, text, { context: "nav", ...extra });
const row = (signals, label) => signals.find((s) => s.label === label);
const page = (url, details, extra = {}) => ({ url, schema: [], links: { details }, sectionLinks: [], ...extra });
const value = (d, label = "About & contact") => row(analyzeEEAT(d), label).value;

describe("#1 a one-page site's menu, seen from its other pages", () => {
  it.each([["https://www.kine-janssens.be/#praktijk", "De praktijk"], ["https://www.avocat-lemaire.fr/#cabinet", "Le cabinet"],
    ["https://www.kanzlei-weber.de/#kanzlei", "Die Kanzlei"], ["https://www.studiolegale-bianchi.it/#studio", "Lo studio"],
    ["https://www.kine-janssens.be/nl/#praktijk", "De praktijk"]])("%s (%s)", (href, text) => {
    const url = new URL("/privacy/", href).href;
    expect(isAboutLink(nav(href, text), url)).toBe(true);
    expect(value(page(url, [nav(new URL("/", href).href, "Home"), nav(href, text), nav(new URL("/#contact", href).href, "Contact")]))).toBe("about page · contact page");
  });

  it("through the real content.js", async () => {
    const d = await analyze(html(`<header><nav class="site-navigation"><a href="https://www.kine-janssens.be/">Home</a> <a href="https://www.kine-janssens.be/#praktijk">De praktijk</a>
      <a href="https://www.kine-janssens.be/#contact">Contact</a></nav></header><main><h1>Privacy</h1></main>`), { url: "https://www.kine-janssens.be/privacy/" });
    expect(row(analyzeEEAT(d), "About & contact")).toMatchObject({ ok: true, value: "about page · contact page" });
  });

  it.each(["https://www.leclub-bar.fr/", "https://www.leclub-bar.fr/#", "https://www.leclub-bar.fr/fr/"])("a logo link to %s is still not the About page", (href) =>
    expect(isAboutLink(link(href, "Le Club", { context: "header" }), "https://www.leclub-bar.fr/menu/")).toBe(false));
});

describe("#2 an English club's 'The Club'", () => {
  it.each(["https://www.oakfieldgolfclub.co.uk/the-club/", "https://www.millbrookcc.co.uk/the-club/", "https://www.dublinsailing.ie/the-club/"])("%s", (href) => {
    expect(isAboutLink(nav(href, "The Club"), new URL("/the-course/", href).href)).toBe(true);
    expect(value(page(new URL("/the-course/", href).href, [nav(href, "The Club"), nav(new URL("/contact-us/", href).href, "Contact Us")]))).toBe("about page · contact page");
  });

  it("Shopify's loyalty page stays out", () =>
    expect(isAboutLink(link("https://www.brand-x.com/pages/the-club", "The Club", { context: "header" }), "https://www.brand-x.com/products/hoodie")).toBe(false));
});

describe("#3 a byline link to the lawyer's or doctor's own page, with a title outside the link", () => {
  const article = (url, byline, links) => ({ url, og: { type: "article" }, schema: [], links: { details: [] }, sectionLinks: [], authorByline: byline,
    authorLinks: links.map(([href, text]) => ({ href, text, ugc: false, author: false })) });
  it.each([
    ["https://www.peeters-advocaten.be/blog/ontslag/", "Door mr. Jan Peeters", [["https://www.peeters-advocaten.be/advocaten/jan-peeters/", "Jan Peeters"]]],
    ["https://www.kanzlei-weiss.de/ratgeber/kuendigung/", "Ein Beitrag von Rechtsanwalt Jürgen Weiß", [["https://www.kanzlei-weiss.de/anwaelte/juergen-weiss/", "Jürgen Weiß"]]],
    ["https://www.cabinet-dupont.fr/actualites/licenciement/", "Par Maître Marie Dupont", [["https://www.cabinet-dupont.fr/avocats/marie-dupont/", "Marie Dupont"]]],
    ["https://www.despacho-garcia.es/blog/despido/", "Autor: José García", [["https://www.despacho-garcia.es/abogados/jose-garcia/", "José García"]]],
    ["https://www.az-zuid.be/nieuws/hartfalen-2026/", "Door dr. An De Smet, cardioloog", [["https://www.az-zuid.be/artsen/an-de-smet/", "An De Smet"]]],
    ["https://www.praxis.de/news/x/", "Von Dr. med. Hans Müller", [["https://www.praxis.de/aerzte/hans-mueller/", "Hans Müller"]]],
    ["https://www.familyclinic.com/blog/flu-2026/", "By Jane Doe, MD, Medically reviewed by John Roe, PhD",
      [["https://www.familyclinic.com/doctors/jane-doe/", "Jane Doe, MD"], ["https://www.familyclinic.com/doctors/john-roe/", "John Roe, PhD"]]],
    ["https://www.familyclinic.com/blog/x/", "By Dr Sarah Jones and Dr Tom Brown", [["https://www.familyclinic.com/doctors/sarah-jones/", "Dr Sarah Jones"], ["https://www.familyclinic.com/doctors/tom-brown/", "Dr Tom Brown"]]]
  ])("%s", (url, byline, links) => expect(row(analyzeEEAT(article(url, byline, links)), "Author details").value).toMatch(/^author page/));

  it.each([["https://www.az-zuid.be/artsen/specialismen/cardiologie/", "cardioloog"], ["https://www.familyclinic.com/providers/", "Find a provider"],
    ["https://www.kanzlei-x.de/anwaelte/fachgebiete/arbeitsrecht/", "Arbeitsrecht"]])("a specialty or listing page stays out: %s", (href, text) =>
    expect(row(analyzeEEAT(article("https://www.az-zuid.be/nieuws/x/", "Door dr. An De Smet, cardioloog", [[href, text]])), "Author details").value).not.toMatch(/^author page/));

  it("through the real content.js", async () => {
    const d = await analyze(html(`<head><meta property="og:type" content="article"></head><article><h1>Ontslag</h1>
      <p class="byline">Door mr. <a href="https://www.peeters-advocaten.be/advocaten/jan-peeters/">Jan Peeters</a></p><p>x</p></article>`),
    { url: "https://www.peeters-advocaten.be/blog/ontslag-dringende-reden/" });
    expect(row(analyzeEEAT(d), "Author details").value).toMatch(/^author page/);
  });

  it.each([["mr. Jan Peeters", "Jan Peeters"], ["Rechtsanwältin Dr. Anna Schmidt", "Anna Schmidt"], ["Dr. med. Hans Müller", "Hans Müller"],
    ["Maître Marie Dupont", "Marie Dupont"], ["Avv. Mario Rossi", "Mario Rossi"], ["Jan Peeters", "Jan Peeters"], ["Dr.", ""]])("stripTitles(%s)", (n, out) =>
    expect(stripTitles(n)).toBe(out));
});

// The confirmation run after round 6: a byline's tag, category, service or post link whose slug repeats
// its own text is not the author's page.
describe("#4 other links in a byline with an unlinked author", () => {
  const article = (url, byline, href, text) => ({ url, og: { type: "article" }, schema: [], links: { details: [] }, sectionLinks: [], authorByline: byline,
    authorLinks: [{ href, text, ugc: false, author: false }] });
  it.each([
    ["By Jane Doe in Personal Finance", "https://www.x.com/category/personal-finance/", "Personal Finance"],
    ["By Jane Doe · New York · Dec 3, 2026", "https://www.citynews.com/tag/new-york/", "New York"],
    ["By John Smith, Data Protection team", "https://www.lawfirm.com/services/data-protection/", "Data Protection"],
    ["Jan Peeters, Partner – Real Estate", "https://www.lawfirm.com/practice-areas/real-estate/", "Real Estate"],
    ["By Jane Doe, Computer Science", "https://www.uni.edu/departments/computer-science/", "Computer Science"],
    ["Door dr. An De Smet, Interne geneeskunde", "https://www.az-zuid.be/diensten/interne-geneeskunde/", "Interne geneeskunde"],
    ["Interview by Sarah Miller with Jan Peeters", "https://www.x.com/2026/12/jan-peeters-wins-award/", "Jan Peeters"],
    ["By Jan Peeters · Award news", "https://www.x.com/2026/12/jan-peeters-wins-award/", "Award news"],
    ["By Jane Doe · Sint-Niklaas", "https://www.x.be/tag/sint-niklaas/", "Sint-Niklaas"]
  ])("%s", (byline, href, text) => expect(row(analyzeEEAT(article("https://www.x.com/2026/12/story/", byline, href, text)), "Author details").value).toMatch(/^no author page/));

  it("through the real content.js", async () => {
    const d = await analyze(html(`<head><meta property="og:type" content="article"></head><article><h1>x</h1>
      <div class="byline">By Jane Doe · <a href="https://www.citynews.com/tag/new-york/">New York</a> · Dec 3, 2026</div><p>x</p></article>`), { url: "https://www.citynews.com/2026/12/story/" });
    expect(row(analyzeEEAT(d), "Author details").value).toMatch(/^no author page/);
  });
});
