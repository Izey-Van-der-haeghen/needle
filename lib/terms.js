/**
 * Word and phrase frequency of a text, and where a target keyphrase appears.
 * Stopword lists cover English, Dutch, French and German page text.
 */
import { hasNoSpaces } from "./words.js";

const STOP = new Set(`
a about above after again against all also am an and any are as at be because been before being below between both but by
can could did do does doing down during each few for from further had has have having he her here hers him his how i if in
into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she should
so some such than that the their them then there these they this those through to too under until up very was we were what
when where which while who whom why will with would you your yours get got one two also via per
de het een en van in is dat op te zijn met voor niet aan er ook als bij door om tot uit maar dan wat nog naar kan je jij u
uw we wij ze zij hij ik mijn onze ons hun hem haar die dit deze meer veel geen wel al worden wordt werd zo of over na ook
heeft hebben had was waren zal zullen kunnen moet moeten hoe waar wie wanneer omdat dus toch alleen nu hier daar elk
le la les un une des du de et en est que qui dans pour par sur au aux ce ces se sa son ses il elle ils elles nous vous
je tu on ne pas plus ou mais avec sans sous comme être avoir fait été sont leur leurs y a l d qu c s n m t j votre vos notre nos
der die das ein eine einer eines und in ist zu den dem des mit von für auf im nicht sich es auch an als wie wir sie er ich
du aus bei nach noch nur oder aber so wenn dass sind war wird werden hat haben kann können zum zur am vom
`.trim().split(/\s+/));

// Soft hyphens, joiners and the word joiner sit inside words (Fiets&shy;herstel); they are not
// breaks. A zero-width space is one (Thai text marks word boundaries with it), so it stays.
const INVISIBLE = /\u00AD|\u200C|\u200D|\u2060|\uFEFF/g;

/**
 * Lower-case words, letters and digits only (accents kept). Combining marks belong to their word,
 * as in Hindi, Thai, Hebrew with vowel points, or accents typed as separate marks.
 */
export function tokenize(text) {
  return (String(text || "").replace(INVISIBLE, "").normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}]+)?/gu) || [])
    .flatMap((w) => w.split(/['’]/));
}

const isContent = (w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w);

let segmenter = null;
/**
 * tokenize, with each run of Japanese, Chinese, Thai, Lao, Khmer or Myanmar text split into its words by
 * Intl.Segmenter (granularity "word", isWordLike), as lib/words.js counts them: those scripts put no spaces
 * between words (final check R1-3). Text without them gives tokenize's tokens, unchanged.
 * @param {string} text
 * @returns {string[]}
 */
function wordTokens(text) {
  const tokens = tokenize(text);
  if (!hasNoSpaces(text) || typeof Intl.Segmenter !== "function") return tokens;
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "word" });
  return tokens.flatMap((w) => (hasNoSpaces(w) ? [...segmenter.segment(w)].filter((s) => s.isWordLike).map((s) => s.segment) : [w]));
}

/** Two words of a phrase as the page writes them: words in a script without spaces run on, others get a space. */
const joinWords = (...ws) => ws.reduce((a, b) => (hasNoSpaces(Array.from(a).at(-1)) && hasNoSpaces(Array.from(b)[0]) ? `${a}${b}` : `${a} ${b}`));

/**
 * Most frequent words and 2- and 3-word phrases.
 * @param {string} text
 * @param {number} [limit=15]
 * @returns {{total: number, words: Array<{term, count, pct}>, phrases2: Array, phrases3: Array}}
 */
export function termFrequency(text, limit = 15) {
  const tokens = wordTokens(text);
  const total = tokens.length;
  const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const words = new Map();
  const p2 = new Map();
  const p3 = new Map();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (isContent(t)) count(words, t);
    const b = tokens[i + 1];
    if (b && isContent(t) && isContent(b)) count(p2, joinWords(t, b));
    const c = tokens[i + 2];
    if (b && c && isContent(t) && isContent(c)) count(p3, joinWords(t, b, c));
  }
  const top = (map, min) => [...map.entries()]
    .filter(([, n]) => n >= min)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term, n]) => ({ term, count: n, pct: total ? Math.round((n / total) * 1000) / 10 : 0 }));
  return { total, words: top(words, 2), phrases2: top(p2, 2), phrases3: top(p3, 2) };
}

// Without accents, and ß as ss ("STRASSE" is "straße").
const fold = (s) => String(s || "").replace(INVISIBLE, "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss");

/** Text compared as people read it: without accents, ignoring case, with single spaces ("Rivèrside  BIKES" is "riverside bikes"). */
export const foldText = (s) => fold(s).replace(/\s+/g, " ").trim();

/**
 * A word and its forms without one plural ending, so "class" and "classes",
 * "repair" and "repairs", "fiets" and "fietsen", "vélo" and "vélos" match.
 * shortcut: no real stemmer, enough for EN, NL, FR and DE plurals; a few unrelated
 * pairs (car, care) match too.
 */
function wordForms(w) {
  const out = new Set([w]);
  for (const end of ["es", "en", "s", "e"]) if (w.endsWith(end) && w.length - end.length >= 3) out.add(w.slice(0, -end.length));
  return out;
}
const sameWord = (a, b) => { for (const f of a) if (b.has(f)) return true; return false; };

/**
 * The content words of a text, lower case, each once, in their order: no stop words, digits or
 * one-letter words. Accents stay; sharedKeyWords compares without them.
 * @param {string} text
 * @param {{without?: string[]}} [opts] - phrases left out first (a site name), as whole runs of words
 * @returns {string[]}
 */
export function keyWords(text, { without = [] } = {}) {
  let tokens = tokenize(text);
  // Each phrase in `without` (a site name) goes first, as a whole run of words, ignoring case and accents.
  for (const phrase of without) {
    const p = tokenize(phrase).map(fold);
    if (!p.length) continue;
    const folded = tokens.map(fold);
    const kept = [];
    for (let i = 0; i < tokens.length;) {
      if (p.every((w, j) => folded[i + j] === w)) { i += p.length; continue; }
      kept.push(tokens[i]);
      i++;
    }
    tokens = kept;
  }
  return [...new Set(tokens.filter(isContent))];
}

/** Words of 5 letters or more count as the end of a compound word: "herstelling" in "fietsherstelling". */
const COMPOUND_MIN = 5;
/** Do two sets of word forms name the same thing: a form in common, or one form the end of the other? */
function related(a, b) {
  for (const x of a) {
    for (const y of b) {
      if (x === y) return true;
      const [short, long] = [...x].length <= [...y].length ? [x, y] : [y, x];
      if ([...short].length >= COMPOUND_MIN && long.endsWith(short)) return true;
    }
  }
  return false;
}

/**
 * The words of a that b has too, ignoring case, accents and plural endings. A word of 5 letters or more
 * also matches a longer word that ends with it, both ways ("herstelling" and "fietsherstelling"), so
 * compound words in Dutch and German match their parts. Shortcut: the rule can't tell a compound's last
 * part from a word that merely ends the same way ("stelling" matches "herstelling").
 * @param {string[]} a
 * @param {string[]} b
 * @returns {string[]} the words of a, as given
 */
export function sharedKeyWords(a, b) {
  const others = (b || []).map((w) => wordForms(fold(w)));
  return (a || []).filter((w) => {
    const forms = wordForms(fold(w));
    return others.some((o) => related(forms, o));
  });
}

/** Do two words name the same thing, across case, accents, plural endings and compounds? */
export const sameKeyWord = (a, b) => related(wordForms(fold(a)), wordForms(fold(b)));

/**
 * Question words at the start of a heading, in Needle's languages (English, Dutch, French, German,
 * Spanish, Italian). lib/geo.js's question check reads them; C3 (step 14) uses them too.
 */
export const QUESTION_WORDS = Object.freeze(["what", "how", "why", "when", "where", "who", "which", "is", "are", "does", "do", "can",
  "wat", "hoe", "waarom", "wanneer", "waar", "wie", "welke", "welk", "kan", "kun", "kunt", "moet",
  "comment", "pourquoi", "quand", "où", "qui", "quel", "quelle", "quels", "quelles", "combien", "est-ce", "peut-on",
  "was", "warum", "wann", "wo", "wer", "welche", "welcher", "welches", "kann",
  "qué", "cómo", "por qué", "cuándo", "dónde", "quién", "cuál", "cuánto",
  "cosa", "perché", "quando", "chi", "quale", "quanto"]);

/**
 * A language tag's main language, lower case ("nl-BE" is "nl"); "" for an empty or malformed tag.
 * Norwegian Bokmål (nb) and Nynorsk (nn) count as Norwegian (no), the code keyword data uses.
 * @param {string} tag
 * @returns {string}
 */
export function primaryLanguage(tag) {
  const main = String(tag ?? "").trim().split(/[-_]/)[0].toLowerCase();
  if (!/^[a-z]{2,3}$/.test(main)) return "";
  return main === "nb" || main === "nn" ? "no" : main;
}

/**
 * The words a phrase is matched by. Text with Japanese, Chinese or Thai is split into words first (wordTokens),
 * and only its other words are folded: Thai tone and vowel marks and Japanese voicing marks are spelling, not
 * accents, so folding them would make ข้าว (rice) and ขาว (white), or ベッド (bed) and ヘッド (head), one word.
 * Other text as before.
 */
const matchWords = (s) => (hasNoSpaces(s) ? wordTokens(s).map((w) => (hasNoSpaces(w) ? w : fold(w))).filter(Boolean) : tokenize(fold(s)));

/** How often a phrase occurs in a text, as whole words, ignoring case, accents and plural endings. */
export function countPhrase(text, phrase) {
  const t = matchWords(text).map(wordForms);
  const p = matchWords(phrase).map(wordForms);
  if (!p.length) return 0;
  let n = 0;
  for (let i = 0; i + p.length <= t.length; i++) {
    if (p.every((f, j) => sameWord(t[i + j], f))) { n++; i += p.length - 1; }
  }
  return n;
}

/**
 * Where a keyphrase appears on the page.
 * @param {string} phrase
 * @param {{url: string, title: string, description: string, headings: Array<{level, text}>, images: Array<{alt}>}} page
 * @param {string} mainText
 * @returns {Array<{place: string, found: boolean, detail: string}>}
 */
export function keywordPlacement(phrase, page, mainText) {
  // Each part of the path on its own: one escape that isn't UTF-8 (%E9) mustn't hide the rest.
  const slug = (() => {
    try {
      return new URL(page.url).pathname.split("/").map((seg) => { try { return decodeURIComponent(seg); } catch { return seg; } }).join(" ").replace(/[-_.]+/g, " ");
    } catch { return ""; }
  })();
  const h1 = (page.headings || []).filter((h) => h.level === 1 && !h.hidden).map((h) => h.text).join(" ");
  const subs = (page.headings || []).filter((h) => h.level > 1 && !h.hidden);
  const subHits = subs.filter((h) => countPhrase(h.text, phrase) > 0).length;
  const words = wordTokens(mainText);
  const intro = words.slice(0, 100).join(" ");
  const inBody = countPhrase(mainText, phrase);
  const altHits = (page.images || []).filter((i) => countPhrase(i.alt, phrase) > 0).length;
  const phraseLen = Math.max(1, wordTokens(phrase).length);
  const density = words.length ? Math.round((inBody * phraseLen / words.length) * 1000) / 10 : 0;
  return [
    { place: "Title", found: countPhrase(page.title, phrase) > 0, detail: "" },
    { place: "Meta description", found: countPhrase(page.description, phrase) > 0, detail: "" },
    { place: "H1", found: countPhrase(h1, phrase) > 0, detail: "" },
    { place: "Subheadings", found: subHits > 0, detail: `${subHits} of ${subs.length}` },
    { place: "URL", found: countPhrase(slug, phrase) > 0, detail: "" },
    { place: "First 100 words", found: countPhrase(intro, phrase) > 0, detail: "" },
    { place: "Main content", found: inBody > 0, detail: `${inBody} time${inBody === 1 ? "" : "s"}, ${density}% of words` },
    { place: "Image alt text", found: altHits > 0, detail: `${altHits} image${altHits === 1 ? "" : "s"}` }
  ];
}
