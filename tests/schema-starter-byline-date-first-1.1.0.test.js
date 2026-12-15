// The Article starter on a byline that puts a status word or the date before the author ("Publié le 3 décembre
// 2026 par Marie Dupont", "Gepubliceerd op 3 december 2026 door Jan Peeters", "Updated Dec 3 by Jane Doe"). The name
// was read up to the date, so the status words became author.name in a block called ready, or one word ("Le",
// "Updated") was taken for a newsroom (final check of 15 December 2026, R1-SC-6). Now such a byline leaves
// author.name to fill in, with the reason that the byline holds more than a name, and never fills a wrong name.
import { describe, it, expect } from "vitest";
import { buildStarters, checkStarter, starterStatus } from "../lib/schema-starter.js";
import { isPlaceholder, suggestMissingSchemas } from "../lib/schema-validator.js";
import { analyze, html } from "./helpers/content-harness.js";

const PAGE = "https://www.fietsen.example/nl/blog/winter/";
const page = (over = {}) => ({
  url: PAGE, title: "Fietsen onderhouden in de winter | Fietsen Peeters", canonical: PAGE,
  headings: [{ level: 1, text: "Fietsen onderhouden in de winter", hidden: false }],
  og: { siteName: "" }, schema: [], schemaSignals: {}, links: { details: [] }, images: [],
  authorByline: "", authorLinks: [], bylineHidden: false, breadcrumbTrail: [],
  visibleDates: [{ i: 0, datetime: "2026-12-03", text: "3 december 2026", role: "unknown", label: "", visible: true, itemprop: false }], ...over
});
const article = (authorByline) => buildStarters({ type: "Article", priority: "high", reason: "A reason." }, page({ authorByline }), { now: new Date("2026-12-15T12:00:00Z") })[0];
const authorWhy = (s) => s.toFill.find((t) => t.prop === "author.name")?.why;

const ORG_WHY = "The byline may name a newsroom, an agency or the site rather than a person. Use the author's full name if the page shows one, or remove author.";
const MORE_WHY = "The byline holds more than one name, or more than a name. Use the author's name only, without \"By\" or a title.";

describe("a byline with the date or a status word before the name", () => {
  it("never makes the status words author.name, and the block is not called ready", () => {
    for (const b of ["Publié le 3 décembre 2026 par Marie Dupont", "Gepubliceerd op 3 december 2026 door Jan Peeters",
      "Geplaatst op 03-12-2026 door Jan Peeters", "Bijgewerkt op 3 december 2026", "Gepost op 3 december 2026 door Jan",
      "Publié le 03/12/2026 par Marie Dupont", "Gepubliceerd op 03-12-2026 door Jan Peeters"]) {
      const s = article(b);
      expect(isPlaceholder(s.json.author.name), `${b}: ${s.json.author.name}`).toBe(true);
      expect(authorWhy(s), b).toBe(MORE_WHY);
      expect(starterStatus(s, checkStarter(s)).tag, b).not.toBe("ready");
    }
  });

  it("says the byline holds more than a name, not that it may name a newsroom", () => {
    for (const b of ["Le 3 décembre 2026 par Marie Dupont", "Updated Dec 3 by Jane Doe", "Op 3 december 2026 door Jan Peeters",
      "Updated: Dec 3, 2026 by Jane Doe", "Posted on Dec 3 by Jane Doe", "Mis à jour le 3 décembre 2026", "Veröffentlicht am 3. Dezember 2026"]) {
      const s = article(b);
      expect(isPlaceholder(s.json.author.name), b).toBe(true);
      expect(authorWhy(s), b).toBe(MORE_WHY);
    }
  });

  it("keeps what worked: a name first, a newsroom, a site name, a name in capitals and particles", () => {
    expect(article("Door Jan Peeters · 3 december 2026").json.author.name).toBe("Jan Peeters");
    expect(article("By Jane Doe Updated Dec 3, 2026").json.author.name).toBe("Jane Doe");
    expect(article("Par Jean DUPONT").json.author.name).toBe("Jean DUPONT");
    expect(article("By Theresa May").json.author.name).toBe("Theresa May");
    expect(article("Vincent van Gogh").json.author.name).toBe("Vincent van Gogh");
    expect(article("By Linh Le").json.author.name).toBe("Linh Le");
    for (const b of ["By Reuters", "By Reuters · 3 December 2026", "Door de redactie", "BBC News"]) {
      const s = article(b);
      expect(isPlaceholder(s.json.author.name), b).toBe(true);
      expect(authorWhy(s), b).toBe(ORG_WHY);
    }
  });

  // "Posted by" and "Publié par" are a status word, but bylineName drops them as the words before the name: the
  // name comes first, so it is filled (review of 15 December 2026: the status-word check ran before that).
  it("keeps the name after 'Posted by' or 'Publié par', and a newsroom after it is still a newsroom", () => {
    expect(article("Posted by Jane Doe").json.author.name).toBe("Jane Doe");
    expect(article("Posted by: Jane Doe").json.author.name).toBe("Jane Doe");
    expect(article("Publié par Marie Dupont").json.author.name).toBe("Marie Dupont");
    expect(article("Gepost door Jan Peeters").json.author.name).toBe("Jan Peeters");
    for (const b of ["Posted by admin", "Publié par la rédaction"]) {
      const s = article(b);
      expect(isPlaceholder(s.json.author.name), b).toBe(true);
      expect(authorWhy(s), b).toBe(ORG_WHY);
    }
    // Still refused: a status word that bylineName doesn't drop, with the date or another word before the name.
    for (const b of ["Posted on Dec 3 by Jane Doe", "Publié le 3 décembre 2026 par Marie Dupont", "Veröffentlicht von Hans Müller", "Updated by Jane Doe"]) {
      const s = article(b);
      expect(isPlaceholder(s.json.author.name), b).toBe(true);
      expect(authorWhy(s), b).toBe(MORE_WHY);
    }
  });

  // A newsroom after a status word that bylineName keeps ("Gepubliceerd door", "Published by") is a newsroom, as
  // before the status-word check: To fill in must not invite typing "de redactie" as a person (review of 15
  // December 2026).
  it("a newsroom, the editors or the admin after a status word still gets the newsroom reason", () => {
    for (const b of ["Gepubliceerd door de redactie", "Geplaatst door redactie", "Bijgewerkt door de redactie", "Published by Staff",
      "Published by the editors", "Veröffentlicht von der Redaktion", "Publicado por la redacción", "Pubblicato dalla redazione",
      "Updated by Newsroom", "Last updated by Admin"]) {
      const s = article(b);
      expect(isPlaceholder(s.json.author.name), b).toBe(true);
      expect(authorWhy(s), b).toBe(ORG_WHY);
    }
  });

  it("end to end: content.js's byline 'Posted by <a>Jane Doe</a>' fills Jane Doe", async () => {
    const d = await analyze(html(`<main><article><h1>Fietsen onderhouden in de winter</h1>
      <p class="byline">Posted by <a rel="author" href="/author/jane/">Jane Doe</a></p>
      <time datetime="2026-12-03">3 December 2026</time>
      <p>${"Tekst over fietsen. ".repeat(40)}</p></article></main>`), { url: PAGE });
    expect(d.authorByline).toBe("Posted by Jane Doe");
    const suggestion = suggestMissingSchemas(d).find((s) => s.type === "Article");
    const [s] = buildStarters(suggestion, d, { now: new Date("2026-12-15T12:00:00Z") });
    expect(s.json.author.name).toBe("Jane Doe");
  });

  it("end to end: content.js's byline 'Publié le <time> par Marie Dupont' gives no author name", async () => {
    const d = await analyze(html(`<main><article><h1>Fietsen onderhouden in de winter</h1>
      <p class="byline">Publié le <time datetime="2026-12-03">3 décembre 2026</time> par Marie Dupont</p>
      <p>${"Tekst over fietsen. ".repeat(40)}</p></article></main>`), { url: PAGE });
    expect(d.authorByline).toBe("Publié le 3 décembre 2026 par Marie Dupont");
    const suggestion = suggestMissingSchemas(d).find((s) => s.type === "Article");
    const [s] = buildStarters(suggestion, d, { now: new Date("2026-12-15T12:00:00Z") });
    expect(s.json.author.name).not.toBe("Publié le");
    expect(authorWhy(s)).toBe(MORE_WHY);
  });
});
