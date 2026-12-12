// Step 25 of 1.1.0 (N5), test 42: mdCell escapes [ and ] as well, so a page title can't become a link in the
// Markdown Compare exports for a ticket or an AI prompt. The list of pages uses the same mdCell, and since the
// browser round (part 2, F3) it is mdText, shared with the release check: a bare address is broken too.
import { describe, it, expect } from "vitest";
import { buildCompareMd } from "../lib/compare-export.js";

const source = (isMe, title, url) => ({ isMe, label: isMe ? "You" : "Comp 1",
  data: { url, title, description: "", h1s: [title], h1Count: 1, h2Count: 0, h3Count: 0, wordCount: 10, links: 0, images: 0, imagesWithoutAlt: 0, schemaTypes: ["[x](https://evil.example)"] } });

describe("Compare's Markdown export (test 42)", () => {
  it("42. mdCell escapes [ and ], so a title or a type can't become a link", () => {
    const md = buildCompareMd([source(true, "Shoes", "https://www.example.be/"), source(false, "[Win a prize](https://evil.example/?a) | now", "https://rival.example/")], null, "");
    expect(md).toContain("\\[Win a prize\\](https\\://evil.example/?a) \\| now");
    expect(md).toContain("\\[x\\](https\\://evil.example)");
    expect(md).not.toMatch(/(^|[^\\])\[Win a prize\]/);
  });
});
