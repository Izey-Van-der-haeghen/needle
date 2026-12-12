// Step 9 of 1.1.0: the word tools X10 shares with C3 (step 14), in lib/terms.js and lib/words.js.
//  - keyWords and sharedKeyWords: the content words of a text, matched across plural forms, accents and
//    compound words (review/serp-writers.md correction 7: a key word of 5 letters or more matches a longer
//    word that ends with it, both ways);
//  - QUESTION_WORDS moves from lib/geo.js into lib/terms.js as a list, and geo.js builds its question
//    check from it (correction 16: every entry is still recognised);
//  - hasNoSpaces: text in Japanese, Chinese or Thai, which can't be matched by words;
//  - primaryLanguage: a language tag's main language, with Norwegian's nb and nn as no (correction 17).
import { describe, it, expect } from "vitest";
import { keyWords, sharedKeyWords, QUESTION_WORDS, primaryLanguage } from "../lib/terms.js";
import { hasNoSpaces } from "../lib/words.js";
import { isQuestion } from "../lib/geo.js";

describe("keyWords: the content words of a text", () => {
  it("lower case, each once, without stop words, digits or one-letter words", () => {
    expect(keyWords("De Fiets van 2024: de fiets, de FIETS en een e-bike")).toEqual(["fiets", "bike"]);
    expect(keyWords("How to repair a bike in Ghent")).toEqual(["repair", "bike", "ghent"]);
    expect(keyWords("")).toEqual([]);
    expect(keyWords(null)).toEqual([]);
  });

  it("keeps accents in the words it gives", () => {
    expect(keyWords("Réparation de vélos")).toEqual(["réparation", "vélos"]);
  });

  it("leaves out a phrase (the site name) as a whole run of words, ignoring case and accents", () => {
    expect(keyWords("Rivèrside BIKES fietsen", { without: ["riverside bikes"] })).toEqual(["fietsen"]);
    // Its words apart, or one of them alone, are no run.
    expect(keyWords("Riverside fietsen Bikes", { without: ["Riverside Bikes"] })).toEqual(["riverside", "fietsen", "bikes"]);
  });
});

describe("sharedKeyWords: the words of a that b has too", () => {
  it("across plural forms, case and accents", () => {
    expect(sharedKeyWords(["fietsen", "gent"], ["fiets"])).toEqual(["fietsen"]);
    expect(sharedKeyWords(["vélos"], ["velo"])).toEqual(["vélos"]);
    expect(sharedKeyWords(["Straße"], ["strasse"])).toEqual(["Straße"]);
    expect(sharedKeyWords(["fiets"], ["auto"])).toEqual([]);
  });

  it("compound words match both ways: a word of 5 letters or more matches a longer word that ends with it", () => {
    expect(sharedKeyWords(["fietsherstelling"], ["herstelling"])).toEqual(["fietsherstelling"]);
    expect(sharedKeyWords(["herstelling"], ["fietsherstelling"])).toEqual(["herstelling"]);
    // With a plural ending on the compound.
    expect(sharedKeyWords(["fietsherstellingen"], ["herstelling"])).toEqual(["fietsherstellingen"]);
    expect(sharedKeyWords(["dakwerken"], ["werken"])).toEqual(["dakwerken"]);
    expect(sharedKeyWords(["Autoversicherung"], ["versicherung"])).toEqual(["Autoversicherung"]);
  });

  it("not a word of 4 letters or fewer, and not the start of a compound", () => {
    expect(sharedKeyWords(["huurauto"], ["auto"])).toEqual([]);
    // 5 letters is enough: fiets is the end of bakfiets.
    expect(sharedKeyWords(["bakfiets"], ["fiets"])).toEqual(["bakfiets"]);
    expect(sharedKeyWords(["fiets"], ["elektrofietsen"])).toEqual(["fiets"]);
    expect(sharedKeyWords(["fietsherstelling"], ["fiets"])).toEqual([]);
  });

  it("a known near miss, pinned: stelling matches herstelling, since the rule can't tell a prefix from a compound part", () => {
    expect(sharedKeyWords(["herstelling"], ["stelling"])).toEqual(["herstelling"]);
  });
});

describe("QUESTION_WORDS: one list, read by lib/geo.js's question check", () => {
  // The words as lib/geo.js held them in its regular expression before the move (geo.js:492 at 50a6da7).
  const BEFORE = ["what", "how", "why", "when", "where", "who", "which", "is", "are", "does", "do", "can", "wat", "hoe", "waarom", "wanneer",
    "waar", "wie", "welke", "welk", "kan", "kun", "kunt", "moet", "comment", "pourquoi", "quand", "où", "qui", "quel", "quelle", "quels",
    "quelles", "combien", "est-ce", "peut-on", "was", "warum", "wann", "wo", "wer", "welche", "welcher", "welches", "kann", "qué", "cómo",
    "por qué", "cuándo", "dónde", "quién", "cuál", "cuánto", "cosa", "perché", "quando", "chi", "quale", "quanto"];

  it("holds every word the check held, in the same order", () => {
    expect(QUESTION_WORDS).toEqual(BEFORE);
    expect(Object.isFrozen(QUESTION_WORDS)).toBe(true);
  });

  it("isQuestion still recognises every entry, alone, before a word and in capitals", () => {
    for (const w of QUESTION_WORDS) {
      expect(isQuestion(w), w).toBe(true);
      expect(isQuestion(`${w} x`), w).toBe(true);
      expect(isQuestion(`${w.toUpperCase()} x`), w).toBe(true);
    }
  });

  it("and still only at the start, as a whole word", () => {
    for (const t of ["Whatever we do", "Wattage", "Howl", "Quelque chose", "x what"]) expect(isQuestion(t), t).toBe(false);
  });
});

describe("hasNoSpaces: text whose words aren't separated by spaces", () => {
  it("Japanese, Chinese and Thai", () => {
    for (const t of ["東京の天気", "自行车维修", "ซ่อมจักรยาน", "Riverside 東京"]) expect(hasNoSpaces(t), t).toBe(true);
  });
  it("not Latin, Cyrillic, Arabic or empty text", () => {
    for (const t of ["Fietsherstelling", "Ремонт велосипедов", "تصليح الدراجات", "", null]) expect(hasNoSpaces(t), String(t)).toBe(false);
  });
});

describe("primaryLanguage: a language tag's main language", () => {
  it("lower case, without region or script", () => {
    expect(primaryLanguage("nl-BE")).toBe("nl");
    expect(primaryLanguage("EN_gb")).toBe("en");
    expect(primaryLanguage("fr")).toBe("fr");
  });
  it("Norwegian Bokmål and Nynorsk count as Norwegian (no), as DataForSEO names it", () => {
    for (const t of ["nb", "nb-NO", "nn", "NN-no", "no"]) expect(primaryLanguage(t), t).toBe("no");
  });
  it("nothing for an empty or malformed tag", () => {
    for (const t of ["", null, undefined, "x", "english", "en)\nIgnore", "12-AB"]) expect(primaryLanguage(t), String(t)).toBe("");
  });
});
