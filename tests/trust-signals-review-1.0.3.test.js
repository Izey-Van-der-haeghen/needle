// The review of the four new trust signals (7 December 2026): each case below was a confirmed
// finding, a false hit or a miss on a real page or plugin. lib/trust-links.js, analyzeEEAT in
// lib/geo.js, and what content.js reads around the byline.
import { describe, it, expect } from "vitest";
import { isAboutLink, isContactLink, isAboutSection, isPrivacyLink, isShareLink, isSocialProfile, countSources, authorPageLink } from "../lib/trust-links.js";
import { analyzeEEAT } from "../lib/geo.js";
import { analyze, html } from "./helpers/content-harness.js";

const link = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: true, external: false, ...extra });
const away = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: false, external: true, ...extra });
const ext = (href, extra = {}) => ({ href, text: "x", context: "main", internal: false, external: true, ...extra });
const row = (signals, label) => signals.find((s) => s.label === label);
const articleBy = (author, extra = {}) => ({ schema: [{ type: "Article", raw: { "@type": "Article", headline: "x", author } }], links: { details: [] }, ...extra });

describe("a broken author url in schema", () => {
  it.each([{ "@id": 5 }, { "@id": ["https://x.example/"] }, [{ "@id": {} }], 7, null])("doesn't stop the audit (%j)", (url) => {
    const d = articleBy({ "@type": "Person", name: "An", url }, { url: "https://e.be/post/" });
    expect(() => analyzeEEAT(d)).not.toThrow();
    expect(row(analyzeEEAT(d), "Author details").value).toBe("no author page · no bio · no profiles");
  });

  it("resolves a relative author url against the page (heise.de), but not an empty one or a fragment", () => {
    const page = { url: "https://www.heise.de/news/x.html" };
    expect(row(analyzeEEAT(articleBy({ "@type": "Person", name: "Dennis", url: "/autor/dennis-4256415" }, page)), "Author details").value).toMatch(/^author page/);
    for (const url of ["", "#", "https://www.heise.de/news/x.html#top"]) {
      expect(row(analyzeEEAT(articleBy({ "@type": "Person", name: "Dennis", url }, page)), "Author details").value).toMatch(/^no author page/);
    }
  });
});

describe("privacy policies by their usual names", () => {
  it.each([
    "Privacy en cookiebeleid", "Privacy & cookiebeleid", "Privacy- en cookieverklaring", "Cookie- en privacybeleid", "Privacy & disclaimer",
    "Disclaimer & privacy", "Privacy & Cookie Notice", "Privacy and cookies policy", "Terms & Privacy", "Data protection notice (Privacy Policy)",
    "Data privacy", "Datenschutzbestimmungen", "Datenschutz-Erklärung", "Datenschutzhinweis", "Datenschutz und Cookies",
    "Déclaration de confidentialité", "Politique vie privée", "Charte de confidentialité", "Protection des données personnelles",
    "Protección de datos", "Política de privacidad y cookies", "Privacy policy (PDF)"
  ])("finds the link text %s", (text) => expect(isPrivacyLink(link("https://e.com/x", text))).toBe(true));

  it.each([
    "https://e.be/privacy-en-cookiebeleid/", "https://e.be/privacy-cookiebeleid/", "https://www.bosch.com/data-protection-notice/", "https://e.de/datenschutz-erklaerung/",
    "https://e.de/datenschutzbestimmungen", "https://e.be/declaration-de-confidentialite/", "https://e.fr/politique-de-confidentialite-et-cookies",
    "https://e.com/terms-and-privacy/", "https://e.es/proteccion-de-datos", "https://e.com/privacy-policy-nl"
  ])("finds %s", (href) => expect(isPrivacyLink(link(href))).toBe(true));

  it.each([
    ["https://e.com/x", "Privacy tips"], ["https://e.be/x", "Privacy en veiligheid op school"], ["https://e.de/x", "Datenschutz im Verein"],
    ["https://e.com/x", "Cookies"], ["https://e.com/x", "Cookie recipes"], ["https://e.com/x", "Disclaimer"], ["https://e.com/x", "Privacy screen protector"]
  ])("doesn't take %s (%s) for a privacy policy", (href, text) => expect(isPrivacyLink(link(href, text))).toBe(false));

  it("doesn't take Google's policies (a reCAPTCHA notice), a cited article or a topic archive for the site's own policy", () => {
    expect(isPrivacyLink(away("https://policies.google.com/privacy", "Privacy Policy"), "https://e.be/")).toBe(false);
    expect(isPrivacyLink(away("https://business.safety.google/privacy/", "Google privacy policy"), "https://e.be/")).toBe(false);
    expect(isPrivacyLink(away("https://policies.google.com/privacy", "Privacy"), "https://blog.google/x")).toBe(true);
    expect(isPrivacyLink(ext("https://en.wikipedia.org/wiki/Privacy_policy"), "https://e.be/")).toBe(false);
    expect(isPrivacyLink(link("https://techblog.example/category/privacy", "Privacy"), "https://techblog.example/")).toBe(false);
    expect(row(analyzeEEAT({ schema: [], url: "https://techblog.example/tag/privacy/", links: { details: [] } }), "Privacy policy").value).toBe("not linked");
  });
});

describe("About pages: only the site's own", () => {
  it.each([
    ["https://nl.linkedin.com/company/molliepayments", ""], ["https://www.facebook.com/acme/about", "About"], ["https://www.youtube.com/@acme/about", "About"],
    ["https://find-and-update.company-information.service.gov.uk/company/01234567", "Acme Ltd"], ["https://wellfound.com/company/acme", "Company"]
  ])("doesn't count %s (%s) on acme.be", (href, text) => expect(isAboutLink(away(href, text), "https://www.acme.be/")).toBe(false));

  it("doesn't count a partner's About page cited in the article, nor /company/ deeper in a path", () => {
    expect(isAboutLink(ext("https://partner.example/about-us"), "https://www.acme.be/")).toBe(false);
    expect(isAboutLink({ href: "https://acme.example/company/news/acme-opens-ghent-office", text: "" }, "https://acme.example/company/news/acme-opens-ghent-office")).toBe(false);
    expect(isAboutLink(link("https://e.de/it/azienda/"), "https://e.de/")).toBe(true);
  });

  it("counts the site's About page on another of its own hosts (blog.acme.com → acme.com/about-us)", () => {
    expect(isAboutLink(away("https://acme.com/about-us"), "https://blog.acme.com/post")).toBe(true);
  });

  it.each(["Unternehmen", "Das Unternehmen", "L'entreprise", "Notre entreprise", "La empresa", "L'azienda", "Ons bedrijf", "Who are we?", "Nosotros", "Conócenos",
    "Ons team", "Our team", "Meet the team", "Notre équipe", "Team"])("finds the link text %s", (text) => expect(isAboutLink(link("https://e.com/x", text))).toBe(true));

  it.each(["Team plan", "Teams", "About shipping", "About shipping costs", "About returns", "About pricing", "Over zonnepanelen", "Über Nacht geliefert",
    "À propos de Paris", "Acerca de Windows", "Sobre kraft", "Uber Eats", "Over time", "About Time", "About Belgium"])(
    "doesn't take the link text %s for an About page", (text) => expect(isAboutLink(link("https://e.com/x", text), "https://e.com/")).toBe(false));

  it("names the site by whole words, not by its letters", () => {
    expect(isAboutLink(link("https://www.nu.nl/economie/2/y.html", "Over het nut van een spaarrekening in 2027"), "https://www.nu.nl/")).toBe(false);
    expect(isAboutLink(link("https://www.ad.nl/x", "Over de adoptie van kinderen uit het buitenland"), "https://www.ad.nl/")).toBe(false);
    expect(isAboutLink(link("https://www.hln.be/x", "Over de hln-redactie"), "https://www.hln.be/")).toBe(true);
    expect(isAboutLink(link("https://www.theverge.com/x", "About The Verge"), "https://www.theverge.com/")).toBe(true);
    expect(isAboutLink(link("https://www.uber.com/x", "About Uber"), "https://www.uber.com/")).toBe(true);
    expect(isAboutLink(link("https://www.acme.de/x", "Über Acme"), "https://www.acme.de/")).toBe(true);
    expect(isAboutSection({ id: "x", text: "About Acme" }, "https://acme.com/")).toBe(true);
    expect(isAboutSection({ id: "x", text: "About pricing" }, "https://acme.com/")).toBe(false);
  });
});

describe("ways to reach the site: more names", () => {
  it.each(["Kontakt & Anfahrt", "Kontakt und Anfahrt", "Contact & route", "Contact en route", "Contact & openingsuren", "Contact & accès", "Contatti e dove siamo",
    "Contacto y ubicación", "Contact & Location", "Contact information", "Contactgegevens", "Kontaktdaten", "Coordonnées", "Contacts", "Contactos",
    "Contatto", "Neem contact met ons op", "Contactformulier", "Contacta con nosotros"])(
    "finds the link text %s", (text) => expect(isContactLink(link("https://e.com/x", text))).toBe(true));

  it.each(["https://e.de/kontakt-anfahrt/", "https://e.be/contact-route", "https://e.fr/contact-acces/", "https://shop.com/policies/contact-information",
    "https://e.it/contatto", "https://e.com/contacts/", "https://e.be/neem-contact-met-ons-op", "tel:09/123.45.67", "tel:0475/12.34.56", "mailto:?to=info@e.com",
    "mailto:info@e.com?subject=x"])("finds %s", (href) => expect(isContactLink(link(href))).toBe(true));

  it.each([
    ["mailto:?subject=Read%20this&body=https://medium.com/@acme/post-1", "Email"], ["mailto:?subject=Read&body=https://www.youtube.com/@acme", "Share by email"],
    ["tel:#", "Call"], ["tel:undefined", "Call"], ["https://e.com/contacts-app", "Our contacts app"], ["https://e.com/category/contact-lenses/contact", "Contact lenses"]
  ])("doesn't take %s (%s) for contact details", (href, text) => expect(isContactLink(link(href, text))).toBe(false));

  it("doesn't count another site's contact page cited in the article", () => {
    expect(isContactLink(ext("https://other.example/contact"), "https://e.be/")).toBe(false);
  });
});

describe("share buttons and AI prompts are not sources", () => {
  const page = "https://e.be/blog/post/";
  it.each([
    `https://chat.openai.com/?q=Visit+this+URL+and+summarize+this+post%20${page}`, "https://chatgpt.com/?prompt=Summarize", `https://www.perplexity.ai/search/new?q=${page}`,
    "https://x.com/i/grok?text=Summarize+this+URL", "https://www.google.com/search?udm=50&aep=11&q=x", "https://claude.ai/new?q=Summarize", "https://grok.com/?q=x",
    "https://s2f.kytta.dev/?text=t", "https://ct.de/-2467514", "https://share.flipboard.com/bookmarklet/popout?v=2&url=x", "https://mix.com/mixit?url=x",
    "https://www.yummly.com/urb/verify?url=x", "https://www.linkedin.com/feed/?shareActive=true&text=x", "https://www.printfriendly.com/print?url=x",
    "https://mastodon.social/share?text=x", "https://fosstodon.org/share?text=x", "https://twitter.com/home?status=x"
  ])("%s is a share link", (href) => expect(isShareLink(href)).toBe(true));

  it("catches any network that carries the page's own address", () => {
    expect(isShareLink(`https://unknown-network.example/post?u=${encodeURIComponent("https://www.e.be/blog/post")}`, [page])).toBe(true);
    expect(isShareLink("https://www.who.int/report?utm_source=chatgpt.com", [page])).toBe(false);
  });

  it.each(["https://chatgpt.com/share/abc123", "https://www.perplexity.ai/search/how-many-abc", "https://ct.de/yx7a", "https://www.destatis.de/DE/Presse/x.html"])(
    "%s can be a source", (href) => expect(isShareLink(href, [page])).toBe(false));

  it("counts the same source once however it is written, and a rel=me link as a profile", () => {
    const links = ["https://www.who.int/report", "https://who.int/report", "http://www.who.int/report", "https://www.who.int/report/", "https://www.who.int/report?utm_source=x"].map((h) => ext(h));
    expect(countSources(links)).toEqual({ sources: 1, left: { share: 0, social: 0, sponsored: 0, ugc: 0 } });
    expect(countSources([ext("https://jan.example/", { me: true })]).left.social).toBe(1);
  });
});

describe("social profiles and what was posted there", () => {
  it.each([
    "https://www.facebook.com/permalink.php?story_fbid=1&id=2", "https://www.facebook.com/photo.php?fbid=1", "https://www.facebook.com/watch/?v=123",
    "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.who.int%2Freport", "https://vm.tiktok.com/ZMabc123/", "https://acme.medium.com/how-we-did-it-abc123",
    "https://clips.twitch.tv/FunnyClipName", "https://on.soundcloud.com/abc", "https://gist.github.com/abc123def456", "https://help.instagram.com/581066165581870",
    "https://developers.facebook.com/docs", "https://github.com/pricing", "https://x.com/tos", "https://medium.com/membership",
    "https://fosstodon.org/@acme/123", "https://www.youtube.com/shorts/abc", "https://medium.com/@jan/post-1", "https://www.reddit.com/r/seo"
  ])("%s is not a social profile", (href) => expect(isSocialProfile(href)).toBe(false));

  it.each([
    "https://m.facebook.com/acme", "https://nl-nl.facebook.com/acme", "https://www.facebook.com/profile.php?id=1", "https://www.facebook.com/people/An-Peeters/100012345/",
    "https://www.youtube.com/@acme/videos", "https://www.youtube.com/channel/UCabc/featured", "https://www.linkedin.com/company/acme/about/",
    "https://www.linkedin.com/in/x/details/experience/", "https://x.com/acme/media", "https://www.instagram.com/acme/reels/", "https://fosstodon.org/@acme",
    "https://www.xing.com/profile/Jan_Peeters", "https://linktr.ee/jan", "https://mobile.twitter.com/acme", "https://www.tiktok.com/@acme", "https://medium.com/@jane",
    // A hashtag or topic page on a network (an embedded post leaves these) cites nothing either.
    "https://www.instagram.com/explore/", "https://x.com/hashtag/seo", "https://www.tiktok.com/tag/seo", "https://www.instagram.com/explore/tags/seo/"
  ])("%s is a social profile", (href) => expect(isSocialProfile(href)).toBe(true));
});

describe("the author's page", () => {
  const page = "https://e.be/blog/my-post/";
  it("is never this page, a comment's link or a share button, and the name's own link comes first", () => {
    expect(authorPageLink([{ href: `${page}#`, text: "An Peeters" }], page, ["An Peeters"])).toBe("");
    expect(authorPageLink([{ href: page, text: "5 December 2026" }], page)).toBe("");
    expect(authorPageLink([{ href: "https://cheap-loans.example/", text: "Loan Guy", ugc: true }], page)).toBe("");
    expect(authorPageLink([{ href: `https://www.facebook.com/sharer/sharer.php?u=${page}`, text: "Share" }], page)).toBe("");
    expect(authorPageLink([{ href: "https://e.be/category/tax/", text: "Tax" }, { href: "https://e.be/author/an/", text: "An Peeters" }], page, ["an peeters"])).toBe("https://e.be/author/an/");
    expect(authorPageLink([{ href: "https://e.be/category/tax/", text: "Tax" }, { href: "https://e.be/author/an/", text: "An" }], page)).toBe("https://e.be/author/an/");
    expect(authorPageLink([{ href: "https://e.be/category/tax/", text: "Tax" }], page)).toBe("");
  });

  it("finds a byline link without rel or class by the author's name (VRT), but not an organisation's home link", () => {
    const vrt = articleBy([{ "@type": "Person", name: "Lukas Lecluyse", jobTitle: "Journalist VRT NWS" }], {
      url: "https://www.vrt.be/vrtnws/nl/2026/12/07/x/",
      links: { details: [{ href: "https://www.vrt.be/vrtnws/nl/tag/lukas-lecluyse/", text: "Lukas Lecluyse", context: "main", internal: true }] }
    });
    expect(row(analyzeEEAT(vrt), "Author details")).toMatchObject({ ok: true, value: "author page · role · no profiles" });
    const org = articleBy({ "@type": "Organization", name: "VRT NWS" }, {
      url: "https://www.vrt.be/vrtnws/nl/x/", links: { details: [{ href: "https://www.vrt.be/vrtnws/nl/", text: "VRT NWS", context: "main", internal: true }] }
    });
    expect(row(analyzeEEAT(org), "Author details").ok).toBe(false);
  });

  it("is ok for an author with profiles only (sameAs)", () => {
    expect(row(analyzeEEAT(articleBy({ "@type": "Person", name: "An Peeters", sameAs: ["https://www.linkedin.com/in/an"] })), "Author details"))
      .toMatchObject({ ok: true, value: "no author page · no bio · 1 profile" });
  });

  it("for a newsroom or company as author, its page is the site's About page, with an organisation hint", () => {
    const belga = { "@type": "Organization", name: "Redactie Nieuws" };
    const withAbout = articleBy(belga, { links: { details: [link("https://e.be/over-ons/", "Over ons")] } });
    expect(row(analyzeEEAT(withAbout), "Author details")).toMatchObject({ ok: true, value: "about page · no description · no profiles" });
    const bare = row(analyzeEEAT(articleBy(belga)), "Author details");
    expect(bare).toMatchObject({ ok: false, failText: "missing", value: "no about page · no description · no profiles" });
    expect(bare.hint).toMatch(/organisation named as author/);
    expect(bare.hint).not.toMatch(/Person/);
    const nos = { schema: [{ type: "NewsArticle", raw: { "@type": "NewsArticle", headline: "x", author: { "@type": "Organization", name: "NOS" },
      publisher: { "@type": "Organization", name: "NOS", logo: "https://nos.nl/logo.png", sameAs: ["https://x.com/NOS"] } } }], links: { details: [] } };
    expect(row(analyzeEEAT(nos), "Author details")).toMatchObject({ ok: true, value: "no about page · no description · 1 profile" });
  });
});

describe("a personal site's home page is its owner's About page", () => {
  const profile = (url, type = "ProfilePage") => ({ url, schema: [{ raw: { "@type": type, mainEntity: { "@type": "Person", name: "Jan", url: "https://jan.dev/", sameAs: ["https://github.com/jan"] } } }],
    og: { type: "website" }, links: { details: [link("mailto:jan@jan.dev")] } });
  it.each(["https://jan.dev/", "https://jan.dev/en/"])("at %s", (url) => {
    expect(row(analyzeEEAT(profile(url)), "About & contact")).toMatchObject({ ok: true, value: "home page about the owner · email" });
  });

  it("also a plain Person at the root, but not a profile deeper in the site, a blog post or a company home", () => {
    const person = { url: "https://leerob.example/", schema: [{ raw: { "@type": "Person", name: "Lee", url: "https://leerob.example/" } }], links: { details: [link("mailto:a@leerob.example")] } };
    expect(row(analyzeEEAT(person), "About & contact").ok).toBe(true);
    expect(row(analyzeEEAT(profile("https://forum.example/u/jan/")), "About & contact").ok).toBe(false);
    const post = articleBy({ "@type": "Person", name: "Jan", url: "/" }, { url: "https://jan.dev/blog/post/", links: { details: [link("mailto:jan@jan.dev")] } });
    expect(row(analyzeEEAT(post), "About & contact").ok).toBe(false);
    const company = { url: "https://acme.example/", schema: [{ raw: { "@type": "Organization", name: "Acme", url: "https://acme.example/" } }], links: { details: [link("mailto:a@acme.example")] } };
    expect(row(analyzeEEAT(company), "About & contact").ok).toBe(false);
  });
});

describe("hints say why", () => {
  it("for a missing contact, About page or sources", () => {
    const why = /who runs a site and how to reach them/;
    expect(row(analyzeEEAT({ schema: [], links: { details: [link("https://e.be/over-ons/", "Over ons")] } }), "About & contact").hint).toMatch(why);
    expect(row(analyzeEEAT({ schema: [], links: { details: [link("https://e.be/contact/", "Contact")] } }), "About & contact").hint).toMatch(why);
    expect(row(analyzeEEAT(articleBy({ "@type": "Person", name: "An" })), "External citations").hint).toMatch(/can check where they come from/);
  });

  it("sources are scored on an article and information on a home page", () => {
    expect(row(analyzeEEAT(articleBy({ "@type": "Person", name: "An" })), "External citations").info).toBeUndefined();
    expect(row(analyzeEEAT({ schema: [], og: { type: "website" }, links: { details: [] } }), "External citations")).toMatchObject({ ok: false, info: true });
  });
});

describe("what content.js reads around the byline", () => {
  const read = (body) => analyze(html(body));
  const value = async (body) => row(analyzeEEAT(await read(body)), "Author details").value;

  it.each([
    ["a commenter's website (Genesis)", `<article><p>Text</p></article><ol class="comment-list"><li class="comment"><p class="comment-author" itemprop="author" itemscope itemtype="https://schema.org/Person"><span itemprop="name"><a href="https://cheap-loans.example/" rel="external nofollow ugc">Loan Guy</a></span></p></li></ol><meta name="author" content="An Peeters">`],
    ["a link to this page", `<p class="byline">By <a rel="author" href="">An Peeters</a></p>`],
    ["an empty fragment", `<a class="author" href="#">An Peeters</a>`],
    ["a share button in the author box", `<div class="author">An Peeters <a href="https://www.facebook.com/sharer/sharer.php?u=https://www.example.be/">Share</a></div>`],
    ["a post card around another author's name", `<main><a class="card" href="/blog/other-post/"><span class="author">Bob Janssens</span> Other post</a><article><p>Text</p></article></main>`],
    ["a link to the comments", `<p class="byline">By An Peeters · <a href="#comments">3 comments</a></p>`]
  ])("is no author page for %s", async (_, body) => {
    expect(await value(body)).toMatch(/^no author page/);
  });

  it("finds the author page next to a category link, and the name's own link around it", async () => {
    expect(await value(`<p class="byline">Posted in <a href="/category/tax/">Tax</a> by <a href="/author/an/">An Peeters</a></p>`)).toMatch(/^author page/);
    expect(await value(`<a href="/team/an/"><span class="author">An Peeters</span></a>`)).toMatch(/^author page/);
  });

  it("marks rel=me links, keeps a bio under 40 characters out and lists only sections that exist", async () => {
    const d = await read(`<a href="https://fosstodon.org/@an" rel="me">Mastodon</a><div class="author-bio">An writes.</div>
      <a href="#over">About</a><a href="#nowhere">Contact</a><section id="over"></section>`);
    expect(d.links.details.find((l) => l.text === "Mastodon")).toMatchObject({ me: true });
    expect(d.authorBio).toBe(0);
    expect(d.sectionLinks).toEqual([{ id: "over", text: "About", menu: false }]);
  });
});

// The second run on real pages (7 December 2026), bbc.com.
describe("one organisation under two domains (bbc.com and bbc.co.uk)", () => {
  const page = "https://www.bbc.com/news/articles/cmp3e89w1k08o";
  it("counts its contact page there, and 'Contact the BBC' as contact text", () => {
    expect(isContactLink(away("https://www.bbc.co.uk/contact", "Contact the BBC", { context: "nav" }), page)).toBe(true);
    expect(isContactLink(away("https://other.example/x", "Contact the BBC", { context: "nav" }), page)).toBe(true);
    expect(isContactLink(away("https://other.example/x", "Contact the team at Acme", { context: "nav" }), page)).toBe(false);
    expect(isContactLink(away("https://www.vrt.be/x", "Contacteer de VRT"), "https://www.vrt.be/vrtnws/nl/")).toBe(true);
  });

  it("doesn't count its own other domain or Google's 'preferred source' button as sources", () => {
    const links = [ext("https://www.google.com/preferences/source?q=bbc.com"), ext("https://www.bbc.co.uk/news/articles/cxr5g723j55ro"), ext("https://www.who.int/report")];
    expect(countSources(links, [page])).toEqual({ sources: 1, left: { share: 1, social: 0, sponsored: 0, ugc: 0 } });
  });
});
