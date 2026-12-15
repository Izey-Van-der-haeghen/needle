// Final check of 1.1.0, R1-3: "Check a keyword" and "Most used words and phrases" on Japanese, Chinese and Thai
// pages. Those scripts put no spaces between words, so the keyword check matched whole clauses and found a keyword
// in none of the 8 places, and the word list showed whole sentences. Text in those scripts is now split into words
// with Intl.Segmenter (granularity "word", isWordLike), as lib/words.js counts them, before accents are folded
// (folding drops Thai vowel and tone marks). Latin text goes the same way as before: tests/terms.test.js.
import { describe, it, expect } from "vitest";
import { termFrequency, countPhrase, keywordPlacement, tokenize } from "../lib/terms.js";

const JA = {
  url: "https://example.jp/tokyo/hotels/",
  title: "東京のおすすめホテル10選",
  description: "東京で泊まるなら、このホテルが便利です。",
  headings: [{ level: 1, text: "東京のおすすめホテル" }, { level: 2, text: "ホテルを選ぶときは" }],
  images: [{ alt: "東京のホテルの客室" }, { alt: "朝食" }]
};
const JA_BODY = "東京には多くのホテルがあります。ホテルを選ぶときは、場所が大切です。";
const places = (rows) => Object.fromEntries(rows.map((r) => [r.place, r]));

describe("the keyword check on text without spaces between words", () => {
  it("finds a Japanese keyword in every place it is", () => {
    const r = places(keywordPlacement("ホテル", JA, JA_BODY));
    for (const place of ["Title", "Meta description", "H1", "Subheadings", "First 100 words", "Main content", "Image alt text"]) expect(r[place].found, place).toBe(true);
    expect(r.Subheadings.detail).toBe("1 of 1");
    expect(r["Image alt text"].detail).toBe("1 image");
    // Twice in the main content, as a share of its words, not of its clauses.
    expect(r["Main content"].detail).toMatch(/^2 times, \d+(\.\d)?% of words$/);
    expect(parseFloat(r["Main content"].detail.split(", ")[1])).toBeLessThan(25);
    // The URL's words are English here.
    expect(r.URL.found).toBe(false);
  });

  it("a keyword written as one run matches across the words it is made of", () => {
    const r = places(keywordPlacement("おすすめホテル", JA, JA_BODY));
    expect([r.Title.found, r.H1.found, r["Main content"].found]).toEqual([true, true, false]);
  });

  it("counts Chinese, Thai and Japanese as whole words, never inside another word", () => {
    expect(countPhrase("北京酒店推荐，最好的北京酒店", "酒店")).toBe(2);
    expect(countPhrase("โรงแรมในกรุงเทพ โรงแรมราคาถูก", "โรงแรม")).toBe(2);
    expect(countPhrase("โรงแรมในกรุงเทพ", "กรุงเทพ")).toBe(1);
    expect(countPhrase("東京都のホテル", "京都")).toBe(0);
    expect(countPhrase("東京都のホテル", "東京")).toBe(1);
  });

  // Thai tone and vowel marks and Japanese voicing marks are spelling, not accents: without them, other words match.
  it("keeps Thai tone and vowel marks and Japanese voicing marks", () => {
    expect(countPhrase("ข้าวขาว", "ข้าว")).toBe(1); // rice, white: "rice" once
    expect(countPhrase("ข่าวล่าสุด", "ข้าว")).toBe(0); // latest news: no "rice"
    expect(countPhrase("กินข้าว", "กัน")).toBe(0); // eat rice: no "together"
    expect(countPhrase("ダブルベッドの部屋", "ヘッド")).toBe(0); // double-bed room: no "head"
    expect(countPhrase("ダブルベッドの部屋", "ベッド")).toBe(1);
    const thai = { url: "https://example.th/", title: "", description: "", headings: [], images: [] };
    const main = places(keywordPlacement("ขาว", thai, "ข้าวหอมมะลิ ข้าวกล้อง ข้าวเหนียว"))["Main content"]; // no "white"
    expect([main.found, main.detail]).toEqual([false, "0 times, 0% of words"]);
  });

  it("a Latin word next to Japanese text still matches without its accents", () => {
    expect(countPhrase("Caféのメニュー", "cafe")).toBe(1);
    expect(countPhrase("ＨＯＴＥＬとホテル", "ホテル")).toBe(1);
  });

  it("a Latin keyword next to Japanese text", () => {
    expect(countPhrase("iPhoneを安く買う", "iPhone")).toBe(1);
    expect(countPhrase("iPhoneを安く買う方法とiPhoneの選び方", "iphone")).toBe(2);
  });
});

describe("Most used words and phrases on text without spaces between words", () => {
  it("lists words, not clauses, and joins a phrase's words as the page writes them", () => {
    const tf = termFrequency("東京のおすすめホテル。大阪のおすすめホテル。ホテルの予約。");
    expect(tf.words.map((w) => [w.term, w.count])).toContainEqual(["ホテル", 3]);
    expect(tf.words.map((w) => w.term)).toContain("おすすめ");
    expect(tf.words.every((w) => w.term.length <= 4)).toBe(true);
    expect(tf.phrases2.map((p) => [p.term, p.count])).toContainEqual(["おすすめホテル", 2]);
    // The total is the number of words, as the word count counts them.
    expect(tf.total).toBeGreaterThan(8);
  });

  it("leaves Latin words and their phrases as they were", () => {
    const text = "Trail running shoes need grip. Trail running shoes need drainage.";
    expect(termFrequency(text)).toEqual(termFrequency(text.toUpperCase().toLowerCase()));
    expect(termFrequency(text).phrases2.map((p) => p.term)).toContain("trail running");
    expect(tokenize("東京のホテル")).toEqual(["東京のホテル"]);
  });
});
