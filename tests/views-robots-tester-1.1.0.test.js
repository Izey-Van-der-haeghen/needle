// @vitest-environment jsdom
// Step 6 of 1.1.0 (X8): the robots.txt tester's HTML (lib/views/robots-tester.js). The editor is drawn empty:
// popup.js sets its value through .value, so a "</textarea>" in robots.txt can't end it. The result shows the
// headline the popup says, then only the verdicts that changed (or have no verdict), per path, with the rule
// that decides each; status as a word with a symbol. Rules, paths and notes come from the site or the reader,
// so they are escaped.
import { describe, it, expect } from "vitest";
import { robotsTryFormHtml, robotsTryResultHtml } from "../lib/views/robots-tester.js";
import { compareRobots, testerHeadline } from "../lib/robots-tester.js";
import { ROBOTS_NOT_CHECKED_NOTE } from "../lib/export.js";

const MARK = "data-needle-xss";
const PAYLOAD = `"'><img src=x onerror=1 ${MARK}>`;
const parse = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d; };
const injected = (el) => [...el.querySelectorAll(`[${MARK}], img[src="x"], [onerror]`)];
/** A tag's words, without its aria-hidden symbol, and its symbol. */
const words = (t) => { const c = t.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return c.textContent.trim(); };
const sym = (t) => t.querySelector('[aria-hidden="true"]')?.textContent || "";
const noYield = async () => {};
const UNCHECKED_CELL = { allowed: null, rule: null, unchecked: true };
let cases = 0;
const fresh = (text) => `# view case ${++cases}\n${text}`;

describe("the editor", () => {
  it("labels both fields, describes the editor with its hint, and draws them empty", () => {
    const box = parse(robotsTryFormHtml());
    const btn = box.querySelector("#robots-try");
    expect(btn.textContent).toBe("Try a change");
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(btn.getAttribute("aria-controls")).toBe("robots-try-box");
    expect(box.querySelector("#robots-try-box").hidden).toBe(true);
    for (const id of ["robots-try-text", "robots-try-paths"]) {
      const field = box.querySelector(`#${id}`);
      expect(field.tagName, id).toBe("TEXTAREA");
      expect(field.value, id).toBe("");
      expect(box.querySelector(`label[for="${id}"]`)?.textContent.trim(), id).toBeTruthy();
      expect(field.getAttribute("spellcheck"), id).toBe("false");
    }
    expect(box.querySelector('label[for="robots-try-paths"]').textContent).toContain("up to 5");
    const hint = box.querySelector(`#${box.querySelector("#robots-try-text").getAttribute("aria-describedby")}`);
    expect(hint.textContent).toContain("Nothing is published or saved");
    expect(hint.textContent).toContain("Closing Needle discards the edit: copy it first.");
    expect(hint.textContent).toContain("as Google's open-source parser does");
    // Test, then Copy, after the two fields: the order Tab reaches them in. No Reset (review scope). Each has
    // an id, so a redraw can give focus back to it (PLAN 2.7).
    expect([...box.querySelectorAll("textarea, button")].map((el) => el.id))
      .toEqual(["robots-try", "robots-try-text", "robots-try-paths", "robots-try-run", "robots-try-copy"]);
    expect(box.querySelector("#robots-try-copy").dataset.copyFn).toBe("robotsDraft");
    expect(box.querySelector("#robots-try-result")).not.toBeNull();
    // Without a hint about the live file, the editor is described by its own hint only.
    expect(box.querySelector("#robots-try-text").getAttribute("aria-describedby")).toBe("robots-try-hint");
  });

  it("shows the hint about the live file as text, and makes it part of the editor's description", () => {
    const box = parse(robotsTryFormHtml({ hint: `Needle couldn't read the live file (${PAYLOAD}).` }));
    expect(injected(box)).toEqual([]);
    expect(box.textContent).toContain(MARK);
    const ids = box.querySelector("#robots-try-text").getAttribute("aria-describedby").split(" ");
    expect(ids).toEqual(["robots-try-hint", "robots-try-live-hint"]);
    expect(box.querySelector("#robots-try-live-hint").textContent).toBe(`Needle couldn't read the live file (${PAYLOAD}).`);
  });
});

describe("the result", () => {
  it("leads with the headline the popup says, and the number of crawlers in muted text", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    const result = await compareRobots(live, `${live}\nUser-agent: GPTBot\nDisallow: /\n`, ["/a", "/b"], { yieldFn: noYield });
    const box = parse(robotsTryResultHtml(result));
    const head = box.querySelector("p .tag");
    expect(words(head)).toBe(testerHeadline(result).text);
    expect(words(head)).toBe("Tested 2 paths: 2 verdicts change");
    expect(sym(head)).toBe("!");
    expect(head.parentElement.querySelector(".muted").textContent).toBe("22 crawlers each");
  });

  it("lists only the changed verdicts, per path, in a table with a caption, column and row headers", async () => {
    const live = fresh("User-agent: *\nDisallow: /blog/\n");
    const result = await compareRobots(live, `${live}\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /blog/\n`, ["/blog/", "/shop/"], { yieldFn: noYield });
    const box = parse(robotsTryResultHtml(result));
    const [blog, shop] = box.querySelectorAll("table");
    expect(blog.querySelector("caption").textContent).toBe("Verdicts for /blog/");
    expect([...blog.querySelectorAll("thead th")].map((th) => [th.textContent, th.getAttribute("scope")])).toEqual([["Crawler", "col"], ["Live file", "col"], ["Your edit", "col"]]);
    const rows = [...blog.querySelectorAll("tbody tr")];
    // Googlebot and Applebot (which follows Googlebot's group) are allowed now; GPTBot already was blocked.
    expect(rows.map((tr) => tr.querySelector('th[scope="row"]').firstChild.textContent.trim())).toEqual(["Googlebot", "Applebot"]);
    const [live0, edit0] = rows[0].querySelectorAll("td");
    expect(words(live0.querySelector(".tag"))).toBe("blocked");
    // A blocked Googlebot is a problem: bad, with ✗ (review 17).
    expect(sym(live0.querySelector(".tag"))).toBe("✗");
    expect(live0.querySelector(".mono").textContent).toBe("Disallow: /blog/");
    expect([...edit0.querySelectorAll(".tag")].map(words)).toEqual(["allowed", "changed"]);
    expect(edit0.querySelector(".mono").textContent).toBe("Allow: /blog/");
    expect(rows[0].querySelector('th[scope="row"] .muted').textContent).toBe("Google Search");
    expect(shop.querySelector("caption").textContent).toBe("Verdicts for /shop/");
    expect([...shop.querySelectorAll("tbody th")].map((th) => th.firstChild.textContent.trim())).toEqual(["GPTBot"]);
    // A blocked training bot is a fact, not a problem: info, no symbol.
    const gpt = shop.querySelector("tbody td:last-child .tag");
    expect([words(gpt), gpt.classList.contains("info"), sym(gpt)]).toEqual(["blocked", true, ""]);
  });

  it("says when a path has no verdict changes, instead of an empty table", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    const box = parse(robotsTryResultHtml(await compareRobots(live, live, ["/same/"], { yieldFn: noYield })));
    expect(box.querySelector("table")).toBeNull();
    const [head, line] = box.querySelectorAll("p");
    expect(words(head.querySelector(".tag"))).toBe("Tested 1 path: no verdict changes");
    expect(line.querySelector(".mono").textContent).toBe("/same/");
    expect(words(line.querySelector(".tag"))).toBe("no verdict changes");
  });

  it("marks a cut path, a cut edit, and cells without a verdict with the existing note", () => {
    const row = (ua, before, after) => ({ ua, kind: "training", label: "training", before, after, changed: false });
    const result = { live: "file", changed: 0, cutBytes: true, paths: [{ path: "/long", cut: true, rows: [
      row("GPTBot", { allowed: null, rule: null, unchecked: true }, { allowed: true, rule: null }),
      row("CCBot", { allowed: true, rule: null }, { allowed: true, rule: null })
    ] }] };
    const box = parse(robotsTryResultHtml(result));
    expect(box.querySelector("caption").textContent).toBe("Verdicts for /long (cut)");
    expect(box.textContent).toContain("Google reads only the first 500 KiB of robots.txt; the rest of your edit was ignored.");
    expect([...box.querySelectorAll("tbody th")].map((th) => th.firstChild.textContent.trim())).toEqual(["GPTBot"]);
    const cell = box.querySelector("tbody td");
    expect(words(cell.querySelector(".tag"))).toBe("not checked");
    expect(cell.querySelector(".muted").textContent).toBe(ROBOTS_NOT_CHECKED_NOTE);
  });

  it("lists a row whose edit ran out of time, with the note in the Your edit column", () => {
    const result = { live: "file", changed: 0, cutBytes: false, paths: [{ path: "/a", cut: false, rows: [
      { ua: "GPTBot", kind: "training", label: "training", before: { allowed: true, rule: null }, after: UNCHECKED_CELL, changed: false },
      { ua: "CCBot", kind: "training", label: "training", before: { allowed: true, rule: null }, after: { allowed: true, rule: null }, changed: false }
    ] }] };
    const box = parse(robotsTryResultHtml(result));
    expect(words(box.querySelector("p .tag"))).toBe("Tested 1 path: no verdict changes found, 1 not checked");
    expect([...box.querySelectorAll("tbody th")].map((th) => th.firstChild.textContent.trim())).toEqual(["GPTBot"]);
    const [live, edit] = box.querySelectorAll("tbody td");
    expect(words(live.querySelector(".tag"))).toBe("allowed");
    expect(words(edit.querySelector(".tag"))).toBe("not checked");
    expect(edit.querySelector(".muted").textContent).toBe(ROBOTS_NOT_CHECKED_NOTE);
  });

  it("with an unreadable live file, lists what the edit blocks or couldn't check, and says nothing blocked elsewhere", () => {
    const UNKNOWN = { allowed: null, rule: null, unknown: true };
    const row = (ua, after) => ({ ua, kind: "training", label: "training", before: UNKNOWN, after, changed: false });
    const result = { live: "unknown", changed: 0, cutBytes: false, paths: [
      { path: "/a", cut: false, rows: [row("GPTBot", UNCHECKED_CELL), row("CCBot", { allowed: true, rule: null })] },
      { path: "/b", cut: false, rows: [row("GPTBot", { allowed: true, rule: null }), row("CCBot", { allowed: true, rule: null })] }
    ] };
    const box = parse(robotsTryResultHtml(result));
    expect(words(box.querySelector("p .tag"))).toBe("Tested 2 paths: no blocked verdicts in your edit, 1 not checked, live file unknown");
    // /a: the row that ran out of time is listed, as not checked.
    expect([...box.querySelectorAll("tbody th")].map((th) => th.firstChild.textContent.trim())).toEqual(["GPTBot"]);
    expect([...box.querySelectorAll("tbody td")].map((td) => words(td.querySelector(".tag")))).toEqual(["unknown", "not checked"]);
    // /b: nothing blocked, which is all the tester can say without the live file: no "no verdict changes".
    const line = box.querySelector("p.robots-try-path");
    expect(line.querySelector(".mono").textContent).toBe("/b");
    const t = line.querySelector(".tag");
    expect([words(t), t.classList.contains("info")]).toEqual(["nothing blocked", true]);
    expect(box.textContent).not.toContain("no verdict changes");
  });

  it("shows a blocked Claude-User as a problem, as the AI tab does: its vendor says it follows robots.txt", async () => {
    const live = fresh("User-agent: *\nAllow: /\n");
    const result = await compareRobots(live, `${live}\nUser-agent: Claude-User\nDisallow: /\n`, ["/a"], { yieldFn: noYield });
    const edit = parse(robotsTryResultHtml(result)).querySelector("tbody td:last-child .tag");
    expect([words(edit), edit.classList.contains("bad"), sym(edit)]).toEqual(["blocked", true, "✗"]);
  });

  it("shows a live file that isn't there as allowed with no file, and an unreadable one as unknown", async () => {
    const edited = fresh("User-agent: GPTBot\nDisallow: /\n");
    const none = parse(robotsTryResultHtml(await compareRobots("", edited, ["/a"], { live: "none", yieldFn: noYield })));
    const cell = none.querySelector("tbody td");
    expect([words(cell.querySelector(".tag")), cell.querySelector(".muted").textContent]).toEqual(["allowed", "(no file)"]);
    const unknown = parse(robotsTryResultHtml(await compareRobots("", edited, ["/a"], { live: "unknown", yieldFn: noYield })));
    expect(words(unknown.querySelector("p .tag"))).toBe("Tested 1 path: 1 blocked verdict in your edit, live file unknown");
    // Only what the edit blocks is listed; no "changed" mark, since nothing is known to compare with.
    expect([...unknown.querySelectorAll("tbody th")].map((th) => th.firstChild.textContent.trim())).toEqual(["GPTBot"]);
    expect([...unknown.querySelectorAll("tbody td")].map((td) => [...td.querySelectorAll(".tag")].map(words).join(" "))).toEqual(["unknown", "blocked"]);
  });

  it("lists the paths field's notes, and says when there was no path to test", () => {
    const box = parse(robotsTryResultHtml(null, ["Line 2: https://other.example is another site; this robots.txt applies only to https://www.example.be."]));
    expect(words(box.querySelector("p .tag"))).toBe("No path to test");
    expect(box.textContent).toContain("Line 2: https://other.example is another site");
    expect(box.textContent).toContain("Type a path such as /blog/, one per line.");
  });

  it("lets every note and hint break anywhere: a quoted line can be 100 characters without a space", () => {
    const note = `Line 1: "ftp://${"a".repeat(90)}…" isn't a path or a web address.`;
    const empty = parse(robotsTryResultHtml(null, [note]));
    const tested = parse(robotsTryResultHtml({ live: "file", changed: 0, cutBytes: true, paths: [{ path: "/a", cut: false, rows: [] }] }, [note]));
    for (const box of [empty, tested]) {
      const hints = [...box.querySelectorAll(".hint")];
      expect(hints.length).toBeGreaterThan(1);
      for (const h of hints) expect(h.classList.contains("wrap-anywhere"), h.textContent).toBe(true);
    }
  });

  it("cuts a long rule to 300 characters: a robots.txt line can be as long as the file", () => {
    const long = `Disallow: /${"x".repeat(5000)}`;
    const result = { live: "file", changed: 1, cutBytes: false, paths: [{ path: "/x", cut: false, rows: [
      { ua: "Googlebot", kind: "search", label: "Google Search", before: { allowed: true, rule: null }, after: { allowed: false, rule: long }, changed: true }
    ] }] };
    const shownRule = parse(robotsTryResultHtml(result)).querySelector("tbody td:last-child .mono").textContent;
    expect([...shownRule]).toHaveLength(300);
    expect(shownRule.endsWith("…")).toBe(true);
    expect(long.startsWith(shownRule.slice(0, -1))).toBe(true);
  });

  it("draws rules, paths and notes from the site or the reader as text", () => {
    const hostile = { allowed: false, rule: `Disallow: /${PAYLOAD}` };
    const result = { live: "file", changed: 1, cutBytes: false, paths: [{ path: `/${PAYLOAD}`, cut: false, rows: [
      { ua: "Googlebot", kind: "search", label: "Google Search", before: { allowed: true, rule: `Allow: /${PAYLOAD}` }, after: hostile, changed: true }
    ] }, { path: `/${PAYLOAD}2`, cut: true, rows: [] }] };
    const box = parse(robotsTryResultHtml(result, [`Line 3: "${PAYLOAD}" isn't a path or a web address.`]));
    expect(injected(box).map((el) => el.outerHTML)).toEqual([]);
    expect(box.querySelector("caption").textContent).toContain(MARK);
    expect(box.querySelector("tbody td:last-child .mono").textContent).toBe(`Disallow: /${PAYLOAD}`);
    expect(box.textContent.split(MARK).length - 1).toBe(5);
  });
});
