// The four trust signals added in 1.0.3 (lib/trust-links.js, analyzeEEAT in lib/geo.js): About &
// contact, author details, real sources (share buttons, social profiles, paid and comment links left
// out) and a privacy policy. All read from the page's own links and schema; nothing is fetched.
import { describe, it, expect } from "vitest";
import { isAboutLink, isContactLink, isAboutSection, isContactSection, isPrivacyLink, isShareLink, isSocialProfile, countSources, pathSegments } from "../lib/trust-links.js";
import { analyzeEEAT, aiReadinessScore } from "../lib/geo.js";
import { collectFindings } from "../lib/findings.js";
import { analyze, html } from "./helpers/content-harness.js";

const link = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: true, external: false, ...extra });
const ext = (href, extra = {}) => ({ href, text: "x", context: "main", internal: false, external: true, ...extra });
const row = (signals, label) => signals.find((s) => s.label === label);
const ARTICLE = [{ type: "Article", raw: { "@type": "Article", headline: "x", author: { "@type": "Person", name: "An Peeters" } } }];
const FOOTER = [link("https://e.be/over-ons/", "Over ons"), link("https://e.be/contact/", "Contact"), link("https://e.be/privacy/", "Privacy")];

describe("About pages", () => {
  it.each([
    "https://e.com/about", "https://e.com/about-us/", "https://e.com/en/about-me", "https://e.be/nl/over-ons", "https://e.be/over_mij.html",
    "https://e.be/wie-zijn-we/", "https://e.fr/qui-sommes-nous", "https://e.fr/fr-be/a-propos/", "https://e.fr/%C3%A0-propos", "https://e.de/ueber-uns",
    "https://e.de/%C3%BCber-uns/", "https://e.es/quienes-somos", "https://e.es/sobre-nosotros", "https://e.it/chi-siamo", "https://e.com/Company/"
  ])("finds %s by its address", (href) => expect(isAboutLink(link(href))).toBe(true));

  it.each(["About", "About us", "Over ons", "Wie zijn we?", "Qui sommes-nous ?", "À propos", "Über uns", "Quiénes somos", "Chi siamo", "About Acme", "Over Acme →"])(
    "finds the link text %s (on acme.com)", (text) => expect(isAboutLink(link("https://www.acme.com/x", text))).toBe(true));

  it.each([
    ["https://e.com/about-the-author/x", "About the author"], ["https://e.be/x", "Over de auteur"], ["https://e.com/x", "Over 100 recipes"],
    ["https://e.com/x", "About this article"], ["https://e.com/aboutness", "Aboutness"], ["https://e.com/blog/about-our-new-oven", "Read more"],
    ["https://e.com/x", "Read more about pricing"]
  ])("doesn't take %s (%s) for an About page", (href, text) => expect(isAboutLink(link(href, text))).toBe(false));
});

describe("ways to reach the site", () => {
  it.each([
    "https://e.com/contact", "https://e.com/contact-us/", "https://e.be/contacteer-ons", "https://e.fr/contactez-nous", "https://e.fr/nous-contacter",
    "https://e.de/kontakt/", "https://e.de/impressum", "https://e.es/contacto", "https://e.it/contatti", "https://e.com/en/contact.html",
    "mailto:info@e.com", "tel:+32 9 123 45 67"
  ])("finds %s", (href) => expect(isContactLink(link(href))).toBe(true));

  it.each(["Contact", "Contact us", "Neem contact op", "Contactez-nous", "Kontakt", "Contáctanos", "Contattaci", "Get in touch"])(
    "finds the link text %s", (text) => expect(isContactLink(link("https://e.com/x", text))).toBe(true));

  it.each([
    ["https://e.be/contactlenzen/", "Contactlenzen"], ["https://e.com/contact-centre-software", "Contact centre software"],
    ["https://e.com/products/contact-lens-solution", "Contact lens solution"], ["mailto:?subject=Look", "Email this"], ["tel:", "Call"],
    ["https://e.com/contacts-app", "Our contacts app"]
  ])("doesn't take %s (%s) for contact details", (href, text) => expect(isContactLink(link(href, text))).toBe(false));
});

describe("privacy policies", () => {
  it.each([
    "https://e.com/privacy", "https://e.com/privacy-policy/", "https://e.be/privacybeleid", "https://e.be/nl/privacyverklaring", "https://e.fr/politique-de-confidentialite",
    "https://e.fr/vie-privee", "https://e.de/datenschutz", "https://e.de/datenschutzerklaerung", "https://e.es/politica-de-privacidad", "https://e.it/informativa-privacy",
    "https://www.iubenda.com/privacy-policy/123", "https://e.com/legal/privacy-notice"
  ])("finds %s", (href) => expect(isPrivacyLink(link(href))).toBe(true));

  it.each(["Privacy", "Privacy Policy", "Privacy & cookies", "Privacybeleid", "Politique de confidentialité", "Datenschutzerklärung", "Política de privacidad", "Informativa sulla privacy"])(
    "finds the link text %s", (text) => expect(isPrivacyLink(link("https://e.com/x", text))).toBe(true));

  it.each([["https://e.com/privacy-screen-protector", "Privacy screen protector"], ["https://e.com/x", "Privacy matters to us: read why"], ["https://e.com/blog/privacy-tips", "Ten privacy tips"]])(
    "doesn't take %s (%s) for a privacy policy", (href, text) => expect(isPrivacyLink(link(href, text))).toBe(false));
});

describe("real sources", () => {
  it.each([
    "https://www.facebook.com/sharer/sharer.php?u=x", "https://twitter.com/intent/tweet?url=x", "https://x.com/intent/post?text=x", "https://www.linkedin.com/sharing/share-offsite/?url=x",
    "https://www.linkedin.com/shareArticle?url=x", "https://pinterest.com/pin/create/button/?url=x", "https://wa.me/?text=x", "https://api.whatsapp.com/send?text=x",
    "https://t.me/share/url?url=x", "https://www.reddit.com/submit?url=x", "https://news.ycombinator.com/submitlink?u=x", "https://bsky.app/intent/compose?text=x"
  ])("%s is a share link", (href) => expect(isShareLink(href)).toBe(true));

  it.each(["https://x.com/acme/status/123", "https://www.reddit.com/r/seo/comments/1", "https://www.facebook.com/acme/posts/1", "https://www.linkedin.com/pulse/a-study"])(
    "%s is not a share link", (href) => expect(isShareLink(href)).toBe(false));

  it.each(["https://x.com/acme", "https://www.linkedin.com/in/an-peeters/", "https://www.linkedin.com/company/acme", "https://www.youtube.com/@acme",
    "https://www.instagram.com/acme/", "https://github.com/acme", "https://bsky.app/profile/acme.be", "https://www.facebook.com/acme"])(
    "%s is a social profile", (href) => expect(isSocialProfile(href)).toBe(true));

  it.each(["https://x.com/acme/status/123", "https://github.com/acme/needle", "https://www.youtube.com/watch?v=x", "https://www.instagram.com/p/abc/",
    "https://bsky.app/profile/acme.be/post/1", "https://www.linkedin.com/posts/acme_x", "https://en.wikipedia.org/wiki/Ghent"])(
    "%s is not a social profile", (href) => expect(isSocialProfile(href)).toBe(false));

  it("counts distinct sources in the main content and says what it left out", () => {
    const links = [
      ext("https://www.who.int/report"), ext("https://www.who.int/report#table-2"), ext("https://doi.org/10.1/x"), ext("https://statbel.fgov.be/en"),
      ext("https://www.facebook.com/sharer/sharer.php?u=x"), ext("https://twitter.com/intent/tweet?url=x"), ext("https://x.com/acme"),
      ext("https://shop.example/deal", { sponsored: true }), ext("https://spam.example/", { ugc: true }),
      ext("https://footer.example/", { context: "footer" }), link("https://e.be/about/")
    ];
    expect(countSources(links)).toEqual({ sources: 3, left: { share: 2, social: 1, sponsored: 1, ugc: 1 } });
    const r = row(analyzeEEAT({ schema: [], links: { details: links } }), "External citations");
    expect(r).toMatchObject({ ok: true, value: "3 sources (2 share links, 1 social link, 1 sponsored link, 1 comment link not counted)" });
  });

  it("calls share buttons with only two sources too few", () => {
    const links = [ext("https://a.example/1"), ext("https://b.example/2"), ext("https://www.facebook.com/sharer/sharer.php?u=x"), ext("https://wa.me/?text=x")];
    expect(row(analyzeEEAT({ schema: [], links: { details: links } }), "External citations")).toMatchObject({ ok: false, failText: "too few", value: "2 sources (2 share links not counted)" });
  });

  it("keeps the old count for a saved result without the link list", () => {
    expect(row(analyzeEEAT({ schema: [], externalLinkCount: 4 }), "External citations")).toMatchObject({ ok: true, value: "4 external links" });
  });
});

describe("the About & contact row", () => {
  it("is ok with an About page and a contact page in the footer", () => {
    expect(row(analyzeEEAT({ schema: [], links: { details: FOOTER } }), "About & contact")).toMatchObject({ ok: true, value: "about page · contact page", hint: null });
  });

  it("names the email address or phone number it found", () => {
    const r = (href) => row(analyzeEEAT({ schema: [], links: { details: [FOOTER[0], link(href)] } }), "About & contact").value;
    expect(r("mailto:hallo@e.be")).toBe("about page · email");
    expect(r("tel:+3291234567")).toBe("about page · phone");
  });

  it("takes contact details from schema (ContactPoint, or the site's own email or phone)", () => {
    const schema = [{ raw: { "@type": "Organization", name: "Acme", contactPoint: { "@type": "ContactPoint", telephone: "+32 9 123 45 67" } } }];
    expect(row(analyzeEEAT({ schema, links: { details: [FOOTER[0]] } }), "About & contact")).toMatchObject({ ok: true, value: "about page · contact details in schema" });
    const mentioned = [{ raw: { "@type": "WebPage", about: { "@type": "Organization", name: "Other", telephone: "+32 1" } } }];
    expect(row(analyzeEEAT({ schema: mentioned, links: { details: [FOOTER[0]] } }), "About & contact").ok).toBe(false);
  });

  it("on the About or contact page itself, the page counts", () => {
    const about = analyzeEEAT({ schema: [], url: "https://e.be/over-ons/", links: { details: [link("mailto:a@e.be")] } });
    expect(row(about, "About & contact")).toMatchObject({ ok: true, value: "this is the about page · email" });
    const contact = analyzeEEAT({ schema: [{ raw: { "@type": "ContactPage" } }], url: "https://e.be/x", links: { details: [FOOTER[0]] } });
    expect(row(contact, "About & contact")).toMatchObject({ ok: true, value: "about page · this is the contact page" });
  });

  it("says incomplete when one is missing and missing when both are, with a hint for each", () => {
    const one = row(analyzeEEAT({ schema: [], links: { details: [FOOTER[1]] } }), "About & contact");
    expect(one).toMatchObject({ ok: false, failText: "incomplete", value: "no about page · contact page" });
    expect(one.hint).toMatch(/About page that says who runs the site/);
    const none = row(analyzeEEAT({ schema: [], links: { details: [] } }), "About & contact");
    expect(none).toMatchObject({ ok: false, failText: "missing", value: "no about page · no contact" });
    expect(none.hint).toMatch(/who runs a site and how to reach them/);
  });

  it("is left out for a saved result without the link list, rather than called missing", () => {
    const labels = analyzeEEAT({ schema: [], externalLinkCount: 0 }).map((s) => s.label);
    expect(labels).not.toContain("About & contact");
    expect(labels).not.toContain("Privacy policy");
  });
});

describe("the Privacy policy row", () => {
  it("is ok when a privacy policy is linked, also on another site, and on the policy itself", () => {
    expect(row(analyzeEEAT({ schema: [], links: { details: FOOTER } }), "Privacy policy")).toMatchObject({ ok: true, value: "linked" });
    expect(row(analyzeEEAT({ schema: [], links: { details: [ext("https://www.iubenda.com/privacy-policy/123", { context: "footer" })] } }), "Privacy policy").ok).toBe(true);
    expect(row(analyzeEEAT({ schema: [], url: "https://e.de/datenschutz", links: { details: [] } }), "Privacy policy")).toMatchObject({ ok: true, value: "this is the privacy policy" });
  });

  it("says what to do when none is linked", () => {
    const r = row(analyzeEEAT({ schema: [], links: { details: FOOTER.slice(0, 2) } }), "Privacy policy");
    expect(r).toMatchObject({ ok: false, value: "not linked" });
    expect(r.hint).toMatch(/Link to your privacy policy/);
  });
});

describe("the Author details row", () => {
  it("is information, without a hint, when the page names no author (the byline row already says so)", () => {
    expect(row(analyzeEEAT({ schema: [{ raw: { "@type": "Article", headline: "x" } }], links: { details: [] } }), "Author details"))
      .toMatchObject({ ok: false, info: true, value: "no author found", hint: null });
  });

  it("follows an author given by @id to its Person: author page, bio and profiles", () => {
    const graph = { "@graph": [
      { "@type": "Article", headline: "x", author: { "@id": "https://e.be/#/person/1" } },
      { "@type": "Person", "@id": "https://e.be/#/person/1", name: "An Peeters", url: "https://e.be/author/an/", description: "An writes about tax.", sameAs: ["https://www.linkedin.com/in/an", "https://x.com/an"] }
    ] };
    expect(row(analyzeEEAT({ schema: [{ type: "Article", raw: graph }], links: { details: [] } }), "Author details"))
      .toMatchObject({ ok: true, value: "author page · bio · 2 profiles", hint: null });
  });

  it("counts a rel=author link, a link around the byline and a visible bio", () => {
    const d = (extra) => ({ schema: ARTICLE, links: { details: [] }, ...extra });
    expect(row(analyzeEEAT(d({ links: { details: [link("https://e.be/an/", "An", { author: true })] } })), "Author details").value).toBe("author page · no bio · no profiles");
    expect(row(analyzeEEAT(d({ authorLinks: [{ href: "https://e.be/an/", text: "An Peeters" }] })), "Author details").ok).toBe(true);
    expect(row(analyzeEEAT(d({ authorBio: 120 })), "Author details")).toMatchObject({ ok: true, value: "no author page · bio · no profiles" });
  });

  it("is scored on an article and information elsewhere; a job title alone is too little", () => {
    const role = { "@type": "Person", name: "An Peeters", jobTitle: "Editor" };
    const article = row(analyzeEEAT({ schema: [{ type: "Article", raw: { "@type": "Article", headline: "x", author: role } }], links: { details: [] } }), "Author details");
    expect(article).toMatchObject({ ok: false, failText: "too little", value: "no author page · role · no profiles" });
    expect(article.info).toBeUndefined();
    expect(article.hint).toMatch(/author page/);
    const home = row(analyzeEEAT({ schema: [{ raw: { "@type": "WebPage", author: role } }], og: { type: "website" }, links: { details: [] } }), "Author details");
    expect(home).toMatchObject({ ok: false, info: true });
  });
});

describe("the score with the new rows", () => {
  const score = (d) => aiReadinessScore({ blockedSearchCount: 0 }, analyzeEEAT(d), []).score;
  const org = { raw: { "@type": "Organization", name: "Acme", logo: "https://e.be/logo.png", sameAs: ["https://www.linkedin.com/company/acme"] } };

  it("doesn't lower a home page that links its About, contact and privacy pages", () => {
    const sources = [ext("https://a.example/"), ext("https://b.example/"), ext("https://c.example/")];
    expect(score({ schema: [org], og: { type: "website" }, links: { details: [...FOOTER, ...sources] } })).toBe(100);
  });

  it("costs 5 points per missing row, and lists them as a finding from three on", () => {
    // About & contact and Privacy policy are missing; byline, details, dates and sources are information on a home page.
    expect(score({ schema: [org], og: { type: "website" }, links: { details: [] } })).toBe(90);
    // Without Organization schema too, three rows are missing: the finding leads with the About & contact hint.
    const d = { schema: [], og: { type: "website" }, links: { details: [] } };
    expect(score(d)).toBe(85);
    const eeat = analyzeEEAT(d);
    const f = collectFindings({ onpage: { url: "https://e.be/", links: { details: [] } }, tech: {}, geo: { eeat } }).find((x) => x.id === "eeat");
    expect(f?.examples).toEqual(["About & contact", "Privacy policy", "Organization entity"]);
    expect(f.fix).toMatch(/^Link to an About page and a contact page/);
    expect(f.why).toMatch(/a way to reach the site and its privacy policy/);
  });
});

describe("what content.js reads for these rows", () => {
  const read = (body) => analyze(html(body));

  it("marks rel=author links, follows the byline's link and measures a visible bio", async () => {
    const d = await read(`<article><p class="byline">By <a href="/author/an/" rel="author">An Peeters</a></p><p>Text</p>
      <div class="author-bio">An Peeters writes about Belgian tax law for small businesses.</div></article>`);
    expect(d.links.details.find((l) => l.text === "An Peeters")).toMatchObject({ author: true });
    expect(d.authorLinks).toEqual([{ href: "https://www.example.be/author/an/", text: "An Peeters", ugc: false, author: true }]);
    expect(d.authorBio).toBeGreaterThanOrEqual(40);
    expect(row(analyzeEEAT(d), "Author details").value).toBe("author page · bio · no profiles");
  });

  it("leaves the author page empty for a byline without a link, a javascript: link and a hidden bio", async () => {
    const d = await read(`<p class="byline">By An Peeters</p><div class="author-bio" hidden>An Peeters writes about Belgian tax law for small businesses.</div>`);
    expect(d.authorLinks).toEqual([]);
    expect(d.authorBio).toBe(0);
    expect(row(analyzeEEAT(d), "Author details").value).toBe("no author page · no bio · no profiles");
    const js = await read(`<a class="author" href="javascript:void(0)">An Peeters</a>`);
    expect(row(analyzeEEAT(js), "Author details").value).toBe("no author page · no bio · no profiles");
  });
});

describe("pathSegments", () => {
  it("decodes, folds and drops the extension, and never throws", () => {
    expect(pathSegments("https://e.be/NL/Over_Ons.HTML")).toEqual(["nl", "over-ons"]);
    expect(pathSegments("https://e.be/%E0%A4%A")).toEqual(["%e0%a4%a"]);
    expect(pathSegments("not a url")).toEqual([]);
  });
});

// Found on real pages (7 December 2026): BBC, VRT, IKEA, Notion, heise, izey.dev and yoast.com.
describe("real-world About and contact links", () => {
  it("takes the site's own name after an article, but not a news section or the author", () => {
    expect(isAboutLink(link("https://www.bbc.co.uk/aboutthebbc", "About the BBC"))).toBe(true);
    expect(isAboutLink(link("https://www.vrt.be/nl/over-de-vrt/beleid/beroepsethiek/", "Deontologie"))).toBe(true);
    expect(isAboutLink(link("https://www.vrt.be/x", "Over de VRT"))).toBe(true);
    expect(isAboutLink(link("https://e.com/x", "About the company"))).toBe(true);
    expect(isAboutLink(link("https://e.fr/x", "À propos de l’entreprise"))).toBe(true);
    expect(isAboutLink(link("https://e.be/nieuws/over-de-grens", "Over de grens"))).toBe(false);
    expect(isAboutLink(link("https://e.be/x", "Over de auteur"))).toBe(false);
    expect(isAboutLink(link("https://e.com/x", "Over the top"))).toBe(false);
  });

  it("counts customer service, a sales or support contact and a legal notice as a way to reach the site", () => {
    expect(isContactLink(link("https://www.ikea.com/be/nl/customer-service/", "Klantenservice"))).toBe(true);
    expect(isContactLink(link("https://www.notion.com/contact-sales", "Request a demo"))).toBe(true);
    expect(isContactLink(link("https://e.fr/x", "Service client"))).toBe(true);
    expect(isContactLink(link("https://e.com/x", "Contact support"))).toBe(true);
    expect(isContactLink(link("https://www.heise.de/security/impressum.html", "Impressum"))).toBe(true);
    expect(isAboutLink(link("https://www.heise.de/security/impressum.html", "Impressum"))).toBe(true);
    expect(isContactLink(link("https://e.com/x", "Contact lenses"))).toBe(false);
  });

  it("counts a one-page site's About and contact sections", () => {
    const d = { schema: [], links: { details: [link("https://izey.dev/en/privacy/", "My privacy policy")] }, sectionLinks: [{ id: "over", text: "About" }, { id: "contact", text: "Contact" }, { id: "werk", text: "All work" }] };
    expect(row(analyzeEEAT(d), "About & contact")).toMatchObject({ ok: true, value: "about section · contact section" });
    expect(isAboutSection({ id: "werk", text: "All work" })).toBe(false);
    expect(isContactSection({ id: "offerte", text: "Get a quote" })).toBe(false);
  });

  it("finds a Yoast author's bio and profiles when the Article's {name, @id} reference comes first", () => {
    const graph = { "@graph": [
      { "@type": "Article", headline: "x", author: { name: "Camille Cunningham", "@id": "https://yoast.com/#/schema/person/8b" } },
      { "@type": "Person", "@id": "https://yoast.com/#/schema/person/8b", name: "Camille Cunningham", url: null, description: "Camille is a content specialist.", sameAs: ["https://www.linkedin.com/in/camille", "https://yoast.com/about-us/team/camille/"] }
    ] };
    expect(row(analyzeEEAT({ schema: [{ type: "Article", raw: graph }], links: { details: [] } }), "Author details")).toMatchObject({ ok: true, value: "no author page · bio · 2 profiles" });
  });
});
