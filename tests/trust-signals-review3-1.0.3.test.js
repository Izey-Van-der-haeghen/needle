// The third review of the four trust signals (7 December 2026): each block is a confirmed finding,
// numbered as in the review. Several were regressions from the second round's fixes.
import { describe, it, expect } from "vitest";
import { isAboutLink, isContactLink, isPrivacyLink, isPrivacyPage, isShareLink, isSocialProfile, countSources, isLegalNotice } from "../lib/trust-links.js";
import { analyzeEEAT } from "../lib/geo.js";
import { analyze, html } from "./helpers/content-harness.js";

const link = (href, text = "", extra = {}) => ({ href, text, context: "footer", internal: true, external: false, ...extra });
const nav = (href, text = "", extra = {}) => link(href, text, { context: "nav", ...extra });
const ext = (href, extra = {}) => ({ href, text: "x", context: "main", internal: false, external: true, ...extra });
const row = (signals, label) => signals.find((s) => s.label === label);
const page = (url, details, extra = {}) => ({ url, schema: [], links: { details }, ...extra });
const value = (d, label = "About & contact") => row(analyzeEEAT(d), label).value;
const article = (url, author, extra = {}) => ({
  url, og: { type: "article" }, schema: [{ type: "Article", raw: { "@type": "Article", headline: "x", ...(author === undefined ? {} : { author }) } }],
  links: { details: [] }, ...extra
});

describe("#1 #23 an About or contact page whose menu links to itself", () => {
  it.each([
    ["https://bakkerijpeeters.be/?page_id=2", "Over ons", [link("mailto:info@bakkerijpeeters.be", "Mail")], "this is the about page · email"],
    ["https://www.acme.nl/organisatie/", "Over ons", [link("https://www.acme.nl/contact/", "Contact")], "this is the about page · contact page"],
    ["https://huisartsenpraktijkdemolen.nl/over-de-praktijk/", "Over de praktijk", [link("https://huisartsenpraktijkdemolen.nl/contact/", "Contact")], "this is the about page · contact page"],
    ["https://cabinet-durand.fr/le-cabinet/", "Le cabinet", [link("https://cabinet-durand.fr/contact/", "Contact")], "this is the about page · contact page"]
  ])("the About page %s", (url, text, rest, expected) => {
    expect(value(page(url, [nav(url, text), ...rest]))).toBe(expected);
  });

  it("the contact page at ?page_id=12, and one at /contact-opnemen/", () => {
    const about = nav("https://www.schilderwerken-peeters.be/?page_id=2", "Over ons");
    expect(value(page("https://www.schilderwerken-peeters.be/?page_id=12", [about, nav("https://www.schilderwerken-peeters.be/?page_id=12", "Contact")])))
      .toBe("about page · this is the contact page");
    expect(value(page("https://www.schilderwerken-peeters.nl/contact-opnemen/", [nav("https://www.schilderwerken-peeters.nl/over-ons/", "Over ons"),
      nav("https://www.schilderwerken-peeters.nl/contact-opnemen/", "Contact")]))).toBe("about page · this is the contact page");
  });

  it("an Impressum's own link makes it the legal notice", () => {
    expect(value(page("https://www.e.de/?page_id=5", [link("https://www.e.de/?page_id=5", "Impressum")]))).toBe("this is the legal notice");
  });

  it("but a news section's own menu link ('Société', 'Unternehmen') doesn't make it the About page", () => {
    expect(value(page("https://www.lemonde.fr/societe/", [nav("https://www.lemonde.fr/societe/", "Société")]))).toMatch(/^no about page/);
    expect(value(page("https://www.handelsblatt.com/unternehmen/", [nav("https://www.handelsblatt.com/unternehmen/", "Unternehmen")]))).toMatch(/^no about page/);
  });
});

describe("#2 #24 a one-page site opened with a campaign tag or without its final slash", () => {
  const body = (prefix) => `<nav><a href="${prefix}#over">Over mij</a> <a href="${prefix}#werk">Werk</a> <a href="${prefix}#contact">Contact</a></nav>
    <section id="over"><h2>Over mij</h2></section><section id="werk"></section><section id="contact"><h2>Contact</h2></section>`;
  it.each([
    ["https://janpeeters.be/?fbclid=IwAR0abc", "/"], ["https://janpeeters.be/?utm_source=newsletter&utm_medium=email", "/"],
    ["https://janpeeters.be/nl/?utm_source=linkedin", "/nl/"], ["https://janpeeters.be/nl", "/nl/"], ["https://janpeeters.be/", "https://janpeeters.be/"]
  ])("%s", async (url, prefix) => {
    const d = await analyze(html(body(prefix)), { url });
    expect(d.sectionLinks.map((s) => s.id)).toEqual(["over", "werk", "contact"]);
    expect(row(analyzeEEAT(d), "About & contact")).toMatchObject({ ok: true, value: "about section · contact section" });
  });

  it("but another page's query is another page", async () => {
    const d = await analyze(html(body("/?page_id=3")), { url: "https://janpeeters.be/?page_id=2" });
    expect(d.sectionLinks).toEqual([]);
  });

  it("a same-page link whose section content.js didn't list still counts as a link", () => {
    expect(value(page("https://janpeeters.be/?fbclid=x", [nav("https://janpeeters.be/#over", "Over mij"), nav("https://janpeeters.be/#contact", "Contact")])))
      .toBe("about page · contact page");
  });
});

describe("#3 'The Studio', 'The Club', a book or a TV series named 'the' + a kind of organisation", () => {
  it.each([
    ["https://seaviewcottages.co.uk/", nav("https://seaviewcottages.co.uk/the-studio/", "The Studio")],
    ["https://gites-du-moulin.fr/", nav("https://gites-du-moulin.fr/le-studio/", "Le Studio")],
    ["https://bookshop.example/", link("https://bookshop.example/products/the-firm", "", { context: "main" })],
    ["https://deli.example/menu/", link("https://deli.example/menu/the-club", "The Club", { context: "main" })],
    ["https://tvgids.example/", nav("https://tvgids.example/series/het-kantoor", "Het Kantoor")],
    ["https://hotel.example/", nav("https://hotel.example/the-hotel/", "The Hotel")]
  ])("%s is not an About page", (url, l) => expect(isAboutLink(l, url)).toBe(false));

  it.each([
    ["https://cabinet-durand.fr/", nav("https://cabinet-durand.fr/le-cabinet/", "Le cabinet")], ["https://studiorossi.it/", nav("https://studiorossi.it/lo-studio/", "Lo studio")],
    ["https://advocaten.be/", nav("https://advocaten.be/nl/het-kantoor/", "Het kantoor")], ["https://tandarts.be/", nav("https://tandarts.be/onze-praktijk/", "Onze praktijk")],
    ["https://hotel.example/", nav("https://hotel.example/our-hotel/", "Our hotel")], ["https://e.be/", nav("https://e.be/?page_id=2", "De praktijk")]
  ])("%s keeps its own", (url, l) => expect(isAboutLink(l, url)).toBe(true));
});

describe("#4 legal notices joined to contact or privacy", () => {
  it.each([
    ["/kontakt-impressum/", "Kontakt & Impressum"], ["/impressum-datenschutz/", "Impressum & Datenschutz"], ["/mentions-legales-et-contact/", "Mentions légales et contact"],
    ["/aviso-legal-y-politica-de-privacidad/", "Aviso legal y política de privacidad"], ["/note-legali-e-privacy/", "Note legali e privacy"]
  ])("%s (%s)", (path, text) => {
    for (const l of [link(`https://e.de${path}`, text), link(`https://e.de${path}`, ""), link("https://e.de/?page_id=4", text)]) {
      expect(isLegalNotice(l), `${l.href} ${l.text}`).toBe(true);
      expect(isAboutLink(l, "https://e.de/"), `${l.href} ${l.text}`).toBe(true);
      expect(isContactLink(l, "https://e.de/"), `${l.href} ${l.text}`).toBe(true);
    }
    expect(value(page("https://e.de/", [link(`https://e.de${path}`, text)]))).toBe("legal notice");
  });

  it("but 'Privacy & cookies' or 'Contact & route' is no legal notice", () => {
    expect(isLegalNotice(link("https://e.be/privacy-cookies/", "Privacy & cookies"))).toBe(false);
    expect(isLegalNotice(link("https://e.be/contact-route/", "Contact & route"))).toBe(false);
  });
});

describe("#5 'mailto: info@…' with a space, as WordPress writes it", () => {
  it.each(["mailto:%20info@bakkerij-peeters.be", "mailto: info@bakkerij-peeters.be", "tel:%20+32%209%20123%2045%2067"])("%s", (href) => {
    expect(isContactLink(link(href, "Mail"), "https://bakkerij-peeters.be/")).toBe(true);
  });
});

describe("#6 About labels for more kinds of organisation", () => {
  it.each([
    ["/over-de-vzw/", "Over de vzw"], ["/a-propos-de-l-asbl/", "À propos de l'asbl"], ["/over-het-museum/", "Over het museum"], ["/about-the-museum/", "About the museum"],
    ["/over-de-gemeente/", "Over de gemeente"], ["/over-het-ziekenhuis/", "Over het ziekenhuis"], ["/a-propos-de-notre-equipe/", "À propos de notre équipe"],
    ["/sobre-nuestro-equipo/", "Sobre nuestro equipo"], ["/about-the-festival/", "About the festival"]
  ])("%s (%s)", (path, text) => {
    expect(isAboutLink(nav(`https://e.be${path}`, text), "https://e.be/")).toBe(true);
    expect(isAboutLink(nav(`https://e.be${path}`, ""), "https://e.be/")).toBe(true);
  });
});

describe("#7 a one-page site's menu seen from its other pages", () => {
  it("'/#over' and '/#contact' lead to the home page's sections", () => {
    const d = page("https://janpeeters.be/privacy/", [nav("https://janpeeters.be/#over", "Over"), nav("https://janpeeters.be/#contact", "Mail me")]);
    expect(value(d)).toBe("about page · contact page");
    expect(isAboutLink(nav("https://janpeeters.be/nl/#over-mij", ""), "https://janpeeters.be/privacy/")).toBe(true);
  });

  it("but a fragment on a deeper page is not", () => {
    expect(isAboutLink(link("https://janpeeters.be/blog/post/#over", "", { context: "main" }), "https://janpeeters.be/privacy/")).toBe(false);
  });
});

describe("#8 an Impressum doesn't hide a real About and contact section", () => {
  it("German one-page site", () => {
    const d = page("https://e.de/", [link("https://e.de/impressum/", "Impressum"), link("https://e.de/datenschutz/", "Datenschutz")],
      { sectionLinks: [{ id: "ueber-uns", text: "Über uns" }, { id: "kontakt", text: "Kontakt" }] });
    expect(value(d)).toBe("about section · contact section");
  });

  it("while a real About page and an email still come first", () => {
    const d = page("https://e.de/", [link("https://e.de/impressum/", "Impressum"), link("https://e.de/ueber-uns/", "Über uns"), link("mailto:info@e.de", "Mail")],
      { sectionLinks: [{ id: "ueber-uns", text: "Über uns" }, { id: "kontakt", text: "Kontakt" }] });
    expect(value(d)).toBe("about page · email");
  });
});

describe("#9 #10 #11 privacy topic pages and policy pages", () => {
  it.each([
    "https://lawfirm.example/expertise/privacy-and-data-protection/", "https://lawfirm.example/en/practice-areas/data-protection-privacy/",
    "https://consult.example/services/gdpr-data-protection/", "https://techblog.example/online-privacy/", "https://techblog.example/blog/online-privacy/",
    "https://app.example/settings/your-privacy"
  ])("%s is not the privacy policy", (url) => {
    expect(isPrivacyPage(url)).toBe(false);
    expect(value(page(url, [link(new URL("/contact/", url).href, "Contact")]), "Privacy policy")).toBe("not linked");
  });

  it.each([
    ["https://lawfirm.example/", nav("https://lawfirm.example/expertise/privacy-data-protection/", "Privacy & Data Protection")],
    ["https://techblog.example/", nav("https://techblog.example/online-privacy/", "Online privacy")],
    ["https://consult.example/", nav("https://consult.example/services/gdpr-data-protection/", "GDPR data protection")],
    ["https://news.example/", link("https://news.example/tech/privacy/", "Privacy", { context: "main" })]
  ])("a menu or content link to a privacy topic on %s is not the policy", (url, l) => expect(isPrivacyLink(l, url)).toBe(false));

  it.each([
    ["https://e.com/", nav("https://e.com/privacy/", "Privacy")], ["https://e.com/", link("https://e.com/x/", "Privacy & Data Protection")],
    ["https://e.com/", nav("https://e.com/legal/online-privacy/", "Online privacy")], ["https://e.com/", nav("https://e.com/online-privacy-policy/", "Online Privacy Policy")],
    ["https://e.com/", link("https://e.com/privacy-data-protection/", "")]
  ])("while a footer link, a policy place or a document name on %s is", (url, l) => expect(isPrivacyLink(l, url)).toBe(true));

  it.each(["https://www.e.com/be/nl/privacy/", "https://www.e.com/be/fr/confidentialite/", "https://www.e.com/ch/de/datenschutz/", "https://shop.example/pages/privacy",
    "https://acme.blogspot.com/p/privacy.html", "https://e.com/legal/your-privacy/", "https://e.com/privacy/"])("%s is the policy", (url) => expect(isPrivacyPage(url)).toBe(true));
});

describe("#12 #13 #14 more privacy policy names", () => {
  it.each([
    ["Jouw privacy", "/jouw-privacy/"], ["Uw privacy", "/uw-privacy/"], ["Vos données personnelles", "/vos-donnees-personnelles/"],
    ["Protection de vos données personnelles", "/protection-de-vos-donnees-personnelles/"], ["Privacy & GDPR", "/privacy-gdpr/"], ["GDPR-verklaring", "/gdpr-verklaring/"],
    ["Politique RGPD", "/politique-rgpd/"], ["Confidentialité & RGPD", "/confidentialite-rgpd/"], ["Privacy & AVG", "/privacy-avg/"], ["DSGVO-Erklärung", "/dsgvo-erklarung/"],
    ["Politique de cookies et de confidentialité", "/politique-de-cookies-et-de-confidentialite/"], ["Política de cookies y privacidad", "/politica-de-cookies-y-privacidad/"]
  ])("%s, by its text and by its address", (text, path) => {
    expect(isPrivacyLink(link("https://e.be/?page_id=3", text), "https://e.be/")).toBe(true);
    expect(isPrivacyLink(link(`https://e.be${path}`, ""), "https://e.be/")).toBe(true);
  });

  it("but a bare 'GDPR' service page and 'Your privacy choices' are not", () => {
    expect(isPrivacyLink(nav("https://e.be/gdpr/", "GDPR"), "https://e.be/")).toBe(false);
    expect(isPrivacyLink(link("https://e.be/x/", "Your privacy choices"), "https://e.be/")).toBe(false);
  });
});

describe("#15 a Tumblr or Substack post's own platform links", () => {
  it("Tumblr's notes and Reblog button are not sources", () => {
    // content.js marks the notes' links (ol.notes li.note) as comments.
    const links = [ext("https://maherschelaali.tumblr.com/", { comment: true }), ext("https://www.tumblr.com/reblog/guyyanai/163214034256/uhgXmNWF"), ext("https://anotherblog.tumblr.com/", { comment: true })];
    expect(countSources(links, ["https://guyyanai.tumblr.com/post/163214034256/plant"]).sources).toBe(0);
  });

  it("Substack's commenter profiles and sign-in are not, Axios and a tweet are", () => {
    const links = [ext("https://www.axios.com/2024/06/04/openai-letter"), ext("https://x.com/acme/status/1798"), ext("https://substack.com/profile/123456-jan"),
      ext("https://substack.com/@jan"), ext("https://substack.com/sign-in?redirect=%2Fp%2Fbreaking"), ext("https://garymarcus.substack.com/account/login")];
    expect(countSources(links, ["https://garymarcus.substack.com/p/breaking-employees-at-openai-and"]).sources).toBe(2);
  });

  it("another blog's post on the platform still counts", () => {
    expect(countSources([ext("https://anna.substack.com/p/a"), ext("https://anna.tumblr.com/post/1/x")], ["https://jan.substack.com/p/b"]).sources).toBe(2);
  });
});

describe("#16 Blogger's own buttons", () => {
  it("share buttons, the author's profile, Edit Post and comment controls are not sources", () => {
    const links = ["https://www.blogger.com/share-post/123/456?https=true&target=email", "https://www.blogger.com/share-post/123/456?target=twitter",
      "https://www.blogger.com/blog-this.g?u=x", "https://www.blogger.com/profile/0123456789", "https://www.blogger.com/post-edit.g?blogID=1&postID=2",
      "https://www.blogger.com/comment/delete/1/2"].map((h) => ext(h));
    expect(countSources(links, ["https://cookingwithdog.blogspot.com/2013/02/banana-bread.html"])).toMatchObject({ sources: 0, left: { share: 3, social: 1 } });
    expect(isSocialProfile("https://www.blogger.com/profile/0123456789")).toBe(true);
    expect(isShareLink("https://www.blogger.com/share-post/123/456?target=email")).toBe(true);
  });
});

describe("#17 links in the comments", () => {
  it("content.js marks them, and they are not sources", async () => {
    const d = await analyze(html(`<main><article><h1>Post</h1><p>See <a href="https://www.who.int/report">WHO</a>.</p></article>
      <div id="comments"><div class="comment"><a rel="nofollow" href="https://commenter.example/">Anna</a> <a href="https://spam.example/">cheap</a></div></div>
      <div id="substack-comments" class="comments-section"><div class="comment-list"><a href="https://substack.com/profile/1-x?utm_source=comment">X</a></div></div></main>`),
    { url: "https://blog.example/post/" });
    const commenter = d.links.details.find((l) => l.text === "Anna");
    expect(commenter).toMatchObject({ comment: true, ugc: false });
    expect(d.links.details.find((l) => l.text === "WHO")).toMatchObject({ comment: false });
    expect(countSources(d.links.details, ["https://blog.example/post/"]).sources).toBe(1);
  });

  it("Tumblr's notes too", async () => {
    const d = await analyze(html(`<main><article><p>A painting.</p></article><div id="notes"><ol class="notes"><li class="note like"><a rel="nofollow" href="https://maherschelaali.tumblr.com/">m</a></li></ol></div></main>`),
      { url: "https://guyyanai.tumblr.com/post/1/plant" });
    expect(d.links.details.find((l) => l.text === "m")).toMatchObject({ comment: true });
  });
});

describe("#18 a link around the post's own picture", () => {
  it.each(["https://blogger.googleusercontent.com/img/b/R29vZ2xl/abc/s1600/x.jpg", "https://1.bp.blogspot.com/-abc/s1600/x.png",
    "https://substackcdn.com/image/fetch/$s_!Pj04!,f_auto/https%3A%2F%2Fsubstack-post-media.s3.amazonaws.com%2Fx.png", "https://i0.wp.com/e.be/x.jpg",
    "https://cdn.example/photo.webp", "https://e.org/infographic.PNG"])("%s", (h) => {
    // A link around the picture: no text of its own (content.js sets image).
    expect(countSources([ext(h, { text: "", image: true })], ["https://garymarcus.substack.com/p/x"]).sources).toBe(0);
  });

  it("a text link to a source's chart or a Wikipedia file page is a source", () => {
    expect(countSources([ext("https://www.ecdc.europa.eu/sites/default/files/images/flu-map.svg", { text: "ECDC map" }),
      ext("https://en.wikipedia.org/wiki/File:Global_Temperature_Anomaly.svg", { text: "temperature chart" })], ["https://www.vrt.be/vrtnws/nl/x/"]).sources).toBe(2);
  });

  it("while a report page or a PDF still counts", () => {
    expect(countSources([ext("https://www.nytimes.com/2026/01/01/tech/x.html"), ext("https://e.org/report.pdf")], ["https://garymarcus.substack.com/p/x"]).sources).toBe(2);
  });
});

describe("#19 an embedded tweet's photo and cashtag links", () => {
  it("pic.twitter.com links and cashtag searches are the tweet's, the tweets count", () => {
    const links = [ext("http://t.co/C9U5NOtGap", { text: "pic.twitter.com/C9U5NOtGap" }), ext("https://x.com/TheEllenShow/status/440322224407314432?ref_src=twsrc%5Etfw"),
      ext("http://t.co/bAJE6Vom", { text: "pic.x.com/bAJE6Vom" }), ext("https://twitter.com/BarackObama/status/266031293945503744"),
      ext("https://x.com/search?q=%24TSLA&src=ctag&ref_src=twsrc%5Etfw")];
    expect(countSources(links, ["https://e.be/post/"]).sources).toBe(2);
  });

  it("while a t.co link with its own text is a source", () => {
    expect(countSources([ext("https://t.co/abc", { text: "the study" })], ["https://e.be/post/"]).sources).toBe(1);
  });
});

describe("#20 a .gov, .edu, .int or .org with the same name is not the page's own", () => {
  it.each([
    ["https://www.health.com/how-much-exercise", ["https://health.gov/x.pdf", "https://www.cdc.gov/y", "https://www.who.int/z"], 3],
    ["https://weather.com/x", ["https://www.weather.gov/y"], 1], ["https://opensource.com/x", ["https://opensource.org/licenses"], 1],
    ["https://www.nature.com/x", ["https://www.nature.org/y"], 1], ["https://www.irs.com/x", ["https://www.irs.gov/y"], 1]
  ])("%s", (url, cited, n) => expect(countSources(cited.map((h) => ext(h)), [url]).sources).toBe(n));

  it("while bbc.co.uk on bbc.com and ikea.be on ikea.com stay one owner", () => {
    expect(countSources([ext("https://www.bbc.co.uk/news/x")], ["https://www.bbc.com/news/y"]).sources).toBe(0);
    expect(countSources([ext("https://www.ikea.com/z")], ["https://www.ikea.be/nl/y"]).sources).toBe(0);
    expect(countSources([ext("https://www.amazon.com.au/x")], ["https://www.amazon.com/y"]).sources).toBe(0);
  });
});

describe("#21 #22 YouTube's and Vimeo's own pages, and a network's home page", () => {
  it.each(["https://www.youtube.com/static?gl=GB&template=terms", "https://www.youtube.com/howyoutubeworks/", "https://www.youtube.com/watch_videos?video_ids=a,b",
    "https://www.youtube.com/attribution_link?u=/watch?v=abc", "https://vimeo.com/76979871", "https://vimeo.com/channels/staffpicks/123"])("%s is not a profile", (h) => {
    expect(isSocialProfile(h)).toBe(false);
  });

  it.each(["https://www.youtube.com/eitofficial", "https://vimeo.com/staff", "https://vimeo.com", "https://twitter.com/", "https://www.instagram.com/"])("%s is not a source", (h) => {
    expect(isSocialProfile(h)).toBe(true);
  });

  it("Vimeo's embed credit line counts once", () => {
    const links = [ext("https://vimeo.com/76979871", { text: "The New Vimeo Player" }), ext("https://vimeo.com/staff", { text: "Vimeo Staff" }), ext("https://vimeo.com", { text: "Vimeo" })];
    expect(countSources(links, ["https://e.be/post/"]).sources).toBe(1);
  });
});

describe("#25 a linked byline with another prefix or a date", () => {
  it.each([
    ["Geschreven door Jan Peeters", "/jan-peeters/"], ["Written by Jan Peeters", "/blog/jan-peeters/"], ["By Jan Peeters · 5 December 2026", "/blog/jan-peeters/"],
    ["Door: Jan Peeters", "/redacteuren/jan-peeters/"], ["Jan Peeters | 5 december 2026", "/x/jan/"], ["Par Jan Peeters, journaliste", "/equipe-jan/"]
  ])("%s", (byline, path) => {
    const d = article("https://blog.example/post/", undefined, { schema: [], authorByline: byline, authorLinks: [{ href: `https://blog.example${path}`, text: "Jan Peeters" }] });
    expect(row(analyzeEEAT(d), "Author details")).toMatchObject({ ok: true, value: "author page · no bio · no profiles" });
  });
});

describe("#26 a query loop's author is not this page's byline", () => {
  it("a block-theme blog index", async () => {
    const d = await analyze(html(`<main><h1>Blog</h1><ul class="wp-block-post-template"><li><h2>Post 1</h2><div class="wp-block-post-author-name"><a href="/author/jan/">Jan Peeters</a></div></li>
      <li><h2>Post 2</h2><div class="wp-block-post-author-name"><a href="/author/an/">An Janssens</a></div></li></ul></main>`), { url: "https://site.example/blog/" });
    expect(d.authorByline).toBe("");
    expect(row(analyzeEEAT(d), "Author byline").value).toBe("not detected");
  });

  it("a post's 'More posts' loop", async () => {
    const d = await analyze(html(`<main><article><h1>Post</h1><div class="wp-block-post-author-name"><a href="/author/jan/">Jan Peeters</a></div><p>Text</p></article>
      <div class="wp-block-query"><ul class="wp-block-post-template"><li><div class="wp-block-post-author-name"><a href="/author/an/">An Janssens</a></div></li></ul></div></main>`),
    { url: "https://site.example/post/" });
    expect(d.authorByline).toBe("Jan Peeters");
    const without = await analyze(html(`<main><article><h1>Post</h1><p>Text</p></article>
      <div class="wp-block-query"><ul class="wp-block-post-template"><li><div class="wp-block-post-author-name"><a href="/author/an/">An Janssens</a></div></li></ul></div></main>`),
    { url: "https://site.example/post/" });
    expect(without.authorByline).toBe("");
  });
});

describe("#27 Yoast's 'site represents a person' home page", () => {
  it("is the owner's home page", () => {
    const d = { url: "https://jan.be/", og: { type: "website" }, links: { details: [link("mailto:jan@jan.be", "Mail")] }, schema: [{ raw: { "@graph": [
      { "@type": "WebPage", "@id": "https://jan.be/", url: "https://jan.be/", about: { "@id": "https://jan.be/#/schema/person/7a1b2c" } },
      { "@type": "WebSite", "@id": "https://jan.be/#website", publisher: { "@id": "https://jan.be/#/schema/person/7a1b2c" } },
      { "@type": ["Person", "Organization"], "@id": "https://jan.be/#/schema/person/7a1b2c", name: "Jan Peeters", logo: { "@type": "ImageObject", url: "https://jan.be/logo.png" }, sameAs: ["https://github.com/jan"] }
    ] } }] };
    expect(value(d)).toBe("home page about the owner · email");
    expect(row(analyzeEEAT(d), "Person entity")).toMatchObject({ ok: true });
  });
});

describe("#28 a Person url with www or http is this home", () => {
  it.each(["https://www.jan.be/", "http://jan.be/", "http://www.jan.be"])("%s", (url) => {
    const d = { url: "https://jan.be/", og: { type: "website" }, links: { details: [link("mailto:jan@jan.be", "Mail")] },
      schema: [{ raw: { "@type": "Person", name: "Jan Peeters", url, sameAs: ["https://github.com/jan"] } }] };
    expect(value(d)).toBe("home page about the owner · email");
  });

  it("but not another site's address", () => {
    const d = { url: "https://jan.be/", links: { details: [] }, schema: [{ raw: { "@type": "Person", name: "Jan", url: "https://www.jan.nl/" } }] };
    expect(value(d)).toMatch(/^no about page/);
  });
});

describe("#29 a sameAs to the site's home in a folder", () => {
  it.each(["https://www.example.be/blog", "https://www.example.be/wp/", "https://www.example.be/nl/", "https://www.example.be/index.html"])("%s is no author page", (same) => {
    const d = article("https://www.example.be/blog/btw-2027/", { "@type": "Person", name: "An Peeters", sameAs: [same] });
    expect(row(analyzeEEAT(d), "Author details")).toMatchObject({ ok: false, value: "no author page · no bio · no profiles" });
  });

  it.each(["https://www.example.be/team/an/", "https://www.example.be/over-ons/an-peeters/"])("%s is", (same) => {
    const d = article("https://www.example.be/blog/btw-2027/", { "@type": "Person", name: "An Peeters", sameAs: [same] });
    expect(row(analyzeEEAT(d), "Author details").value).toBe("author page · no bio · no profiles");
  });
});
