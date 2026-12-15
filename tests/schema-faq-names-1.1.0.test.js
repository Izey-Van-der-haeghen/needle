// A question's name in FAQPage markup is any JSON-LD value: a language-tagged value ({"@value": …, "@language": …}),
// an array, a number, null or an object. The repeated-question check (detectFaqDuplicates) read it as text and threw
// on anything but a string, so On-page, Technical, AI and Fix this first stayed in their loading state (final check
// of 15 December 2026, R1-SC-2). Now a name counts as text only when it is text, and a language-tagged name is read.
import { describe, it, expect } from "vitest";
import { detectFaqDuplicates, validateSchema } from "../lib/schema-validator.js";
import { collectFindings } from "../lib/findings.js";

const ctx = "https://schema.org";
const faq = (...names) => ({ type: "FAQPage", raw: { "@context": ctx, "@type": "FAQPage",
  mainEntity: names.map((name) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text: "Vanaf 50 euro per m²." } })) } });
const page = { url: "https://www.daken.example/faq/", title: "Veelgestelde vragen over daken", description: "d".repeat(120),
  canonical: "https://www.daken.example/faq/", headings: [{ level: 1, text: "Vragen" }], images: [], links: { details: [] }, og: {} };
const tech = { status: 200, headers: {}, robotsTxt: { ok: true, pathAllowed: { allowed: true } } };

const ODD = [123, true, null, {}, { "@language": "nl" }, { "@value": 5 }, [], [7], [{}], { "@id": "#q" }];

describe("FAQ question names that aren't plain text", () => {
  it("no name of any JSON value makes the check throw", () => {
    for (const name of [...ODD, { "@value": "Wat kost een dak?", "@language": "nl" }, ["Wat kost een dak?"]]) {
      expect(() => detectFaqDuplicates([faq(name, name)]), JSON.stringify(name)).not.toThrow();
    }
  });

  it("a name without text is no question to compare", () => {
    for (const name of ODD) expect(detectFaqDuplicates([faq(name, name)]), JSON.stringify(name)).toEqual([]);
  });

  it("a language-tagged name is read as its text, so two of them are a repeated question", () => {
    const tagged = { "@value": " Wat kost een dak? ", "@language": "nl" };
    expect(detectFaqDuplicates([faq(tagged, "wat kost  een dak?")])).toEqual([{ question: "Wat kost een dak?", count: 2, schemaIndexes: [0] }]);
  });

  it("an array name is read as its first text", () => {
    expect(detectFaqDuplicates([faq(["Wat kost een dak?", "Prijs dak"], "Wat kost een dak?")]))
      .toEqual([{ question: "Wat kost een dak?", count: 2, schemaIndexes: [0] }]);
  });

  it("the question is always handed on as text, never as the page's object", () => {
    const [dupe] = detectFaqDuplicates([faq({ "@value": "Q?", "@language": "nl" }, { "@value": "Q?" })]);
    expect(typeof dupe.question).toBe("string");
  });

  it("the Structured data label of a question names a language-tagged name too", () => {
    const raw = { "@context": ctx, "@type": "QAPage", mainEntity: [{ "@type": "Question", name: { "@value": "Wat kost een dak?", "@language": "nl" } }, { "@type": "Question", name: 42 }] };
    expect(validateSchema([{ raw }])[0].issues.map((i) => i.msg)).toEqual([
      'mainEntity 1 "Wat kost een dak?" › Question: missing required "acceptedAnswer" or "suggestedAnswer"',
      'mainEntity 2 › Question: missing required "acceptedAnswer" or "suggestedAnswer"'
    ]);
  });

  it("Fix this first is drawn from such a page, with the repeated question in it", () => {
    for (const name of [123, ["Wat kost een dak?"], { "@value": "Wat kost een dak?", "@language": "nl" }]) {
      let findings;
      expect(() => { findings = collectFindings({ onpage: { ...page, schema: [faq(name, name)] }, tech }); }, JSON.stringify(name)).not.toThrow();
      expect(findings.length, JSON.stringify(name)).toBeGreaterThan(0);
    }
    const findings = collectFindings({ onpage: { ...page, schema: [faq({ "@value": "Wat kost een dak?", "@language": "nl" }, "Wat kost een dak?")] }, tech });
    expect(findings.find((f) => f.id === "schema-faq-dupes")?.examples).toEqual(["Wat kost een dak?"]);
  });
});
