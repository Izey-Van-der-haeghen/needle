// Step 20 of 1.1.0, N2 Accessibility basics in content.js (notes/design-1.1.0/speed-a11y.md 2.2 and 2.4,
// tests 1-20, with its review: C8, C10, C13, C17 and C18). content.js reads, for each form field, link
// and button, whether it has a name a screen reader can announce; positive tabindex values; and
// aria-labelledby or aria-describedby references to ids that don't exist. Counts are exact up to the
// scan caps, items stop at 100 per check, every page-derived string is capped. Through the real
// content.js (tests/helpers/content-harness.js); generated content comes from the harness's
// data-test-before / data-test-after.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyze, html, loadContentScript } from "./helpers/content-harness.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const a11yOf = async (body, head = "", opts) => (await analyze(html(body, head), opts)).a11y;
const count = async (body, key) => (await a11yOf(body)).counts[key];
const len = (s) => Array.from(s).length;
const PUA = "\uf015"; // Font Awesome's house, as Chrome returns it from ::before

describe("form fields without a label (the spec's tests 1-5)", () => {
  it("flags an <input type=email> without a label, with its descriptor and where it sits", async () => {
    const a = await a11yOf('<main><form><input type="email" name="email"></form></main>');
    expect(a.counts.fieldsNoLabel).toBe(1);
    expect(a.checked.fields).toBe(1);
    expect(a.items.fieldsNoLabel).toEqual([expect.objectContaining({ tag: "input", desc: "input[type=email][name=email]", context: "main" })]);
    expect(typeof a.items.fieldsNoLabel[0].i).toBe("number");
  });

  it.each([
    ["label[for]", '<label for="e">Email</label><input id="e" type="email">'],
    ["a wrapping label", '<label>Email <input type="email"></label>'],
    ["aria-label", '<input type="email" aria-label="Email">'],
    ["aria-labelledby to an existing id with text", '<span id="l">Email</span><input type="email" aria-labelledby="missing l">'],
    ["title", '<input type="email" title="Email">'],
    ["placeholder", '<input type="email" placeholder="you@example.be">'],
    ["aria-placeholder", '<input type="search" aria-placeholder="Search">'],
    ["placeholder on a textarea", '<textarea placeholder="Your question"></textarea>']
  ])("%s gives a field a name", async (_name, body) => {
    expect(await count(`<main>${body}</main>`, "fieldsNoLabel")).toBe(0);
  });

  it("a placeholder names only text fields; a blank label, aria-label or title names nothing", async () => {
    expect(await count('<input type="checkbox" placeholder="Agree">', "fieldsNoLabel")).toBe(1);
    expect(await count('<label for="e">  </label><input id="e"><input aria-label=" "><input title="">', "fieldsNoLabel")).toBe(3);
    expect(await count('<span id="l"></span><input aria-labelledby="l">', "fieldsNoLabel")).toBe(1);
  });

  it("hidden, submit, reset, an image with alt and a button with a value aren't fields; a type=button without a value is a nameless button", async () => {
    const a = await a11yOf('<input type="hidden" name="t"><input type="submit"><input type="reset"><input type="image" src="/go.png" alt="Search"><input type="button" value="Open"><input type="button">');
    expect(a.counts.fieldsNoLabel).toBe(0);
    expect(a.checked.fields).toBe(0);
    expect(a.counts.buttonsNoName).toBe(1);
    expect(a.items.buttonsNoName[0]).toMatchObject({ tag: "input", desc: "input[type=button]" });
  });

  it("select and textarea are checked like inputs", async () => {
    const a = await a11yOf('<select name="size"><option>S</option></select><textarea name="msg"></textarea><label>Size <select><option>M</option></select></label>');
    expect(a.counts.fieldsNoLabel).toBe(2);
    expect(a.items.fieldsNoLabel.map((f) => f.desc)).toEqual(["select[name=size]", "textarea[name=msg]"]);
  });

  it.each([
    ["display:none", '<div style="display:none"><input></div>'],
    ["[hidden]", '<div hidden><input></div>'],
    ['aria-hidden="true"', '<div aria-hidden="true"><input></div>'],
    ["inert", '<div inert><input></div>'],
    ["visibility:hidden", '<input style="visibility:hidden">']
  ])("a field under %s isn't flagged", async (_name, body) => {
    expect(await count(body, "fieldsNoLabel")).toBe(0);
  });

  it("never reads a field's value", async () => {
    const page = await loadContentScript(html('<input type="password" name="pw"><input type="text" name="q">'));
    try {
      const reads = vi.fn();
      for (const el of page.document.querySelectorAll("input")) {
        Object.defineProperty(el, "value", { get: () => { reads(); return "secret"; }, configurable: true });
      }
      const res = await page.send({ type: "ANALYZE_ONPAGE" });
      expect(res.a11y.counts.fieldsNoLabel).toBe(2);
      expect(reads).not.toHaveBeenCalled();
      expect(JSON.stringify(res.a11y)).not.toContain("secret");
    } finally {
      page.window.close();
    }
  });
});

describe("links without text (the spec's tests 6-11, with C13's icon fonts)", () => {
  it("flags an empty <a href> and a link whose only image has alt=\"\", with the link's address", async () => {
    const a = await a11yOf('<footer><a href="/contact/" class="icon"></a><a href="https://x.example/"><img src="/logo.png" alt=""></a></footer>');
    expect(a.counts.linksNoName).toBe(2);
    expect(a.checked.links).toBe(2);
    expect(a.items.linksNoName).toEqual([
      expect.objectContaining({ tag: "a", desc: "a.icon", href: "https://www.example.be/contact/", context: "footer" }),
      expect.objectContaining({ tag: "a", desc: "a", href: "https://x.example/", context: "footer" })
    ]);
  });

  it.each([
    ["text", '<a href="/x">Prices</a>'],
    ["an image's alt", '<a href="/x"><img src="/i.png" alt="Prices"></a>'],
    ["an image's title", '<a href="/x"><img src="/i.png" title="Prices"></a>'],
    ["aria-label", '<a href="/x" aria-label="Prices"></a>'],
    ["aria-labelledby", '<span id="t">Prices</span><a href="/x" aria-labelledby="t"></a>'],
    ["aria-labelledby to a hidden element with text", '<span id="t" hidden>Prices</span><a href="/x" aria-labelledby="t"></a>'],
    ["title", '<a href="/x" title="Prices"></a>'],
    ["an svg <title>", '<a href="/x"><svg viewBox="0 0 8 8"><title>Prices</title><path d="M0 0h8v8z"/></svg></a>'],
    ["an svg aria-label", '<a href="/x"><svg aria-label="Prices"></svg></a>'],
    ['[role=img][aria-label]', '<a href="/x"><span role="img" aria-label="Prices"></span></a>'],
    ["visually hidden text", '<a href="/x"><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Prices</span></a>'],
    ["text in a nested element", '<a href="/x"><span><b>Pri</b>ces</span></a>']
  ])("%s gives a link a name", async (_name, body) => {
    expect(await count(body, "linksNoName")).toBe(0);
  });

  it("text only inside aria-hidden=\"true\" is no name; text in script, style or template isn't either", async () => {
    expect(await count('<a href="/x"><span aria-hidden="true">Prices</span></a>', "linksNoName")).toBe(1);
    expect(await count('<a href="/x"><template>Prices</template><style>a{}</style></a>', "linksNoName")).toBe(1);
  });

  it("Private Use Area characters, zero-width characters and a soft hyphen are no name", async () => {
    expect(await count(`<a href="/x"><span>${PUA}</span></a>`, "linksNoName")).toBe(1);
    expect(await count('<a href="/x">\u200b\u00ad\ufeff</a>', "linksNoName")).toBe(1);
    expect(await count(`<a href="/x">${PUA} Home</a>`, "linksNoName")).toBe(0);
  });

  it("generated content: text in the link's own ::before or ::after is a name, an icon-font glyph isn't", async () => {
    expect(await count('<a href="/x" data-test-before=\'"Menu"\'></a>', "linksNoName")).toBe(0);
    expect(await count(`<a href="/x" data-test-after='"${PUA}"'></a>`, "linksNoName")).toBe(1);
    // A CSS escape is read as the character it stands for.
    expect(await count('<a href="/x" data-test-before=\'"\\f015"\'></a>', "linksNoName")).toBe(1);
    expect(await count('<a href="/x" data-test-before=\'url("/i.svg")\'></a>', "linksNoName")).toBe(1);
    expect(await count('<a href="/x" data-test-before=\'url("/i.svg") / "Home"\'></a>', "linksNoName")).toBe(0);
    expect(await count('<a href="/x" data-test-before=\'attr(data-label)\'></a>', "linksNoName")).toBe(0);
  });

  it("generated content on a descendant counts: an icon-font <i> is no name (C13), real text on it is", async () => {
    expect(await count(`<a href="/x"><i class="fa fa-home" data-test-before='"${PUA}"'></i></a>`, "linksNoName")).toBe(1);
    expect(await count('<a href="/x"><i class="fa" data-test-before=\'"Home"\'></i></a>', "linksNoName")).toBe(0);
    // Not inside aria-hidden: an icon hidden from screen readers gives no name.
    expect(await count('<a href="/x"><i aria-hidden="true" data-test-before=\'"Home"\'></i></a>', "linksNoName")).toBe(1);
  });

  it("a link with a custom element inside isn't flagged and counts as not checked", async () => {
    const a = await a11yOf('<a href="/x"><fa-icon name="home"></fa-icon></a><a href="/y"><my-label>Prices</my-label></a>');
    expect(a.counts.linksNoName).toBe(0);
    expect(a.counts.notChecked).toBe(1);
  });

  it("\"#\" links are checked too", async () => {
    const a = await a11yOf('<a href="#"></a><a href="#top"></a>');
    expect(a.counts.linksNoName).toBe(2);
    expect(a.items.linksNoName[1].href).toBe("https://www.example.be/nl-be/page/#top");
  });

  it("a link whose only content is images without an alt attribute lists them by image index, for the fold into img-alt (C10)", async () => {
    const a = await a11yOf('<img src="/a.jpg" alt="A"><main><a href="/p"><img src="/p.jpg"></a><a href="/q"><img src="/q.jpg" alt=""></a><a href="/r"><img src="/r.jpg"><span></span></a></main>');
    expect(a.counts.linksNoName).toBe(3);
    expect(a.items.linksNoName.map((l) => l.imgs ?? null)).toEqual([[1], null, [3]]);
    expect(a.imageLinks).toEqual([[1], [3]]);
  });

  it("links with role=button are buttons, not links", async () => {
    const a = await a11yOf('<a href="#" role="button"></a>');
    expect(a.counts.linksNoName).toBe(0);
    expect(a.counts.buttonsNoName).toBe(1);
    expect(a.items.buttonsNoName[0].desc).toBe("a[role=button]");
  });
});

describe("buttons without a name (the spec's test 12, with C18's image button)", () => {
  it("flags an icon-only button and an empty role=button; <button>Send</button> and a submit input are fine", async () => {
    const a = await a11yOf(`<header><button class="modal__close"><i class="fa" data-test-before='"${PUA}"'></i></button><div role="button" tabindex="0"></div><button>Send</button><input type="submit"></header>`);
    expect(a.counts.buttonsNoName).toBe(2);
    expect(a.checked.buttons).toBe(4);
    expect(a.items.buttonsNoName).toEqual([
      expect.objectContaining({ tag: "button", desc: "button.modal__close", context: "header" }),
      expect.objectContaining({ tag: "div", desc: "div[role=button]", context: "header" })
    ]);
  });

  it.each([
    ["aria-label", '<button aria-label="Close"></button>'],
    ["title", '<button title="Close"></button>'],
    ["a label", '<label for="b">Close</label><button id="b"></button>'],
    ["an image's alt", '<button><img src="/x.png" alt="Close"></button>'],
    ["::after text", '<button data-test-after=\'"Close"\'></button>']
  ])("%s gives a button a name", async (_name, body) => {
    expect(await count(body, "buttonsNoName")).toBe(0);
  });

  it("an <input type=image> without alt is an image button without alt text", async () => {
    const a = await a11yOf('<input type="image" src="/go.png" name="go">');
    expect(a.counts.buttonsNoName).toBe(1);
    expect(a.items.buttonsNoName[0]).toMatchObject({ tag: "input", desc: "input[type=image][name=go]", image: true });
    expect(await count('<input type="image" src="/go.png" title="Search">', "buttonsNoName")).toBe(0);
  });
});

describe("positive tabindex (the spec's test 13)", () => {
  it("flags tabindex=\"3\" with its value; 0, -1, abc and a hidden element aren't flagged", async () => {
    const a = await a11yOf('<main><div tabindex="3" class="promo">Offer</div><div tabindex="0">a</div><div tabindex="-1">b</div><div tabindex="abc">c</div><div tabindex="2" hidden>d</div><div tabindex="5" inert>e</div></main>');
    expect(a.counts.positiveTabindex).toBe(1);
    expect(a.items.positiveTabindex).toEqual([expect.objectContaining({ tag: "div", desc: "div.promo", value: "3", context: "main" })]);
  });

  it("aria-hidden doesn't take an element out of the keyboard order, so it is still flagged; a long value is cut", async () => {
    const a = await a11yOf(`<a href="/x" tabindex="1" aria-hidden="true">x</a><span tabindex=" 7${"9".repeat(60)}">y</span>`);
    expect(a.counts.positiveTabindex).toBe(2);
    expect(len(a.items.positiveTabindex[1].value)).toBeLessThanOrEqual(20);
  });
});

describe("ARIA references to a missing id (the spec's tests 14-15)", () => {
  it("flags aria-labelledby and aria-describedby with only the missing ids; aria-controls isn't checked", async () => {
    const a = await a11yOf('<p id="here">Note</p><input aria-label="Email" aria-describedby="here gone"><nav aria-labelledby="nope"></nav><button aria-controls="menu-later">Menu</button>');
    expect(a.counts.ariaMissingRefs).toBe(2);
    expect(a.checked.aria).toBe(2);
    expect(a.items.ariaMissingRefs).toEqual([
      expect.objectContaining({ tag: "input", attr: "aria-describedby", ids: ["gone"] }),
      expect.objectContaining({ tag: "nav", attr: "aria-labelledby", ids: ["nope"] })
    ]);
  });

  it("counts one per element and attribute, and a hidden element isn't flagged", async () => {
    const a = await a11yOf('<div aria-labelledby="a b" aria-describedby="c">x</div><div hidden aria-labelledby="d">y</div>');
    expect(a.counts.ariaMissingRefs).toBe(2);
    // Every attribute read counts as checked, a hidden element's too.
    expect(a.checked.aria).toBe(3);
    expect(a.items.ariaMissingRefs.map((r) => [r.attr, r.ids])).toEqual([["aria-labelledby", ["a", "b"]], ["aria-describedby", ["c"]]]);
  });

  it("reads at most 20 ids of an attribute with 10,000, and lists at most 5 of each 40 characters", async () => {
    const ids = Array.from({ length: 10000 }, (_, i) => `x${i}${"q".repeat(50)}`).join(" ");
    const page = await loadContentScript(html(`<div aria-labelledby="${ids}">x</div>`));
    try {
      const spy = vi.spyOn(page.document, "getElementById");
      const res = await page.send({ type: "ANALYZE_ONPAGE" });
      const read = new Set(spy.mock.calls.map(([id]) => id).filter((id) => id.startsWith("x")));
      expect(read.size).toBeLessThanOrEqual(20);
      const [item] = res.a11y.items.ariaMissingRefs;
      expect(item.ids).toHaveLength(5);
      for (const id of item.ids) expect(len(id)).toBeLessThanOrEqual(40);
    } finally {
      page.window.close();
    }
  });
});

describe("caps, Needle's own overlay and odd pages (the spec's tests 16, 17 and 20)", () => {
  // 5,001 links: one past the cap. The page's own link list takes most of the time (GitHub's runners are
  // up to ten times slower than a laptop, vitest.config.js), hence the wider limit.
  it("5,001 empty links: the count is exact to 5,000, the check says it was capped, and items stop at 100", async () => {
    const a = await a11yOf('<a href="/x"></a>'.repeat(5001));
    expect(a.checked.links).toBe(5000);
    expect(a.counts.linksNoName).toBe(5000);
    expect(a.capped.links).toBe(true);
    expect(a.capped.fields).toBe(false);
    expect(a.items.linksNoName).toHaveLength(100);
  }, 60000);

  it("Needle's own elements never count, and its heading labels don't shift the list a crosshair uses", async () => {
    const a = await a11yOf('<div data-needle-inserted="x"><button></button><a href="/x"></a><span tabindex="4"></span></div>');
    expect(a.counts).toMatchObject({ buttonsNoName: 0, linksNoName: 0, positiveTabindex: 0 });
    const page = await loadContentScript(html('<h2>One</h2><button class="b1"></button><h2>Two</h2><button class="b2"></button>'));
    try {
      await page.send({ type: "HIGHLIGHT_HEADINGS" });
      const res = await page.send({ type: "HIGHLIGHT", target: { kind: "a11y", index: 1, tag: "button", desc: "button.b2" } });
      expect(res).toEqual({ ok: true, hidden: true });
      expect(page.document.querySelector(".b2").style.outline).toContain("3px");
    } finally {
      page.window.close();
    }
  });

  it("a page without forms, links or buttons, and one without <body>, give zero counts and don't throw", async () => {
    const zero = { fieldsNoLabel: 0, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0, ariaMissingRefs: 0, notChecked: 0 };
    expect((await a11yOf("<p>Just text.</p>")).counts).toEqual(zero);
    const frameset = (await analyze('<!DOCTYPE html><html><head><title>x</title></head><frameset><frame src="/a"></frameset></html>')).a11y;
    expect(frameset.counts).toEqual(zero);
    expect(frameset.v).toBe(1);
    const page = await loadContentScript(html("<p>x</p>"));
    try {
      page.document.body.remove();
      expect((await page.send({ type: "ANALYZE_ONPAGE" })).a11y.counts).toEqual(zero);
    } finally {
      page.window.close();
    }
  });
});

describe("the crosshair finds the element again (the spec's test 18, with C18)", () => {
  const PAGE = html('<main><button class="close"></button><a href="/x" class="icon"></a></main>');

  it("HIGHLIGHT {kind: \"a11y\"} finds the element an item names", async () => {
    const page = await loadContentScript(PAGE);
    try {
      const { a11y } = await page.send({ type: "ANALYZE_ONPAGE" });
      const [btn] = a11y.items.buttonsNoName;
      await expect(page.send({ type: "HIGHLIGHT", target: { kind: "a11y", index: btn.i, tag: btn.tag, desc: btn.desc } })).resolves.toMatchObject({ ok: true });
      expect(page.document.querySelector(".close").style.outline).toContain("3px");
    } finally {
      page.window.close();
    }
  });

  it("rebuilds the list on a page that wasn't analysed (a saved result), and checks the tag and the descriptor", async () => {
    const analysed = await loadContentScript(PAGE);
    const { a11y } = await analysed.send({ type: "ANALYZE_ONPAGE" });
    analysed.window.close();
    const [link] = a11y.items.linksNoName;
    const target = { kind: "a11y", index: link.i, tag: link.tag, desc: link.desc };

    const fresh = await loadContentScript(PAGE);
    try {
      await expect(fresh.send({ type: "HIGHLIGHT", target })).resolves.toMatchObject({ ok: true });
      expect(fresh.document.querySelector(".icon").style.outline).toContain("3px");
      await expect(fresh.send({ type: "HIGHLIGHT", target: { ...target, tag: "button" } })).resolves.toEqual({ ok: false });
      await expect(fresh.send({ type: "HIGHLIGHT", target: { ...target, desc: "a.other" } })).resolves.toEqual({ ok: false });
    } finally {
      fresh.window.close();
    }

    // The page changed before the rebuild: the index now lands on another link of the same tag.
    const changed = await loadContentScript(PAGE);
    try {
      changed.document.querySelector("main").insertAdjacentHTML("afterbegin", '<a href="/new" class="new"></a>');
      await expect(changed.send({ type: "HIGHLIGHT", target })).resolves.toEqual({ ok: false });
      expect(changed.document.querySelector(".new").style.outline).toBe("");
    } finally {
      changed.window.close();
    }
  });

  it("Show N on page (HIGHLIGHT_ISSUES) marks a11y targets", async () => {
    const page = await loadContentScript(html('<main><button class="close" data-test-rect="10,10,20,20"></button></main>'));
    try {
      const { a11y } = await page.send({ type: "ANALYZE_ONPAGE" });
      const [btn] = a11y.items.buttonsNoName;
      const res = await page.send({ type: "HIGHLIGHT_ISSUES", items: [{ target: { kind: "a11y", index: btn.i, tag: btn.tag, desc: btn.desc }, label: "button without a name", severity: "medium" }] });
      expect(res).toEqual({ ok: true, shown: 1, hidden: 0, missing: 0 });
    } finally {
      page.window.close();
    }
  });
});

describe("a hostile page (the spec's test 19)", () => {
  const PAYLOAD = `"'><img src=x onerror=1 data-needle-xss>`;
  const NO_SPACE = `"'><img/src=x/onerror=1>`;
  // 5,000 characters past the attempt: far past every cap. (A class of 100 KB takes content.js's landmark
  // guess, categorizeElement, seconds per element in jsdom, for the existing link list too.)
  const LONG = `${PAYLOAD}${"😀".repeat(200)}${"x".repeat(5000)}`;
  const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

  it("payloads in id, class, name, href, tabindex and missing ids come back as plain strings within their caps", async () => {
    const body = `<input id="${attr(LONG)}" name="${attr(LONG)}">` +
      `<input class="${attr(`${PAYLOAD} b`)}" name="${attr(PAYLOAD)}">` +
      `<a href="/${attr(LONG)}" class="${attr(LONG)}"></a>` +
      `<button class="${attr(LONG)}"></button>` +
      `<div tabindex="9${attr(LONG)}" id="${attr(PAYLOAD)}">x</div>` +
      `<div aria-describedby="${attr(`${"z".repeat(5000)} ${NO_SPACE} ${NO_SPACE}`)}">x</div>`;
    const a = await a11yOf(body);
    const items = Object.values(a.items).flat();
    expect(items).toHaveLength(6);
    for (const it of items) {
      expect(typeof it.desc).toBe("string");
      expect(len(it.desc)).toBeLessThanOrEqual(80);
      if (it.href) expect(len(it.href)).toBeLessThanOrEqual(300);
      if (it.value) expect(len(it.value)).toBeLessThanOrEqual(20);
      for (const id of it.ids || []) expect(len(id)).toBeLessThanOrEqual(40);
    }
    // The first two class tokens, and the name with its spaces kept as single spaces.
    expect(a.items.fieldsNoLabel[1].desc).toBe(`input.${PAYLOAD.split(" ").slice(0, 2).join(".")}[name=${PAYLOAD}]`);
    expect(a.items.positiveTabindex[0].desc).toBe(`div#${PAYLOAD}`);
    // Each missing id once.
    expect(a.items.ariaMissingRefs[0].ids).toEqual([`${"z".repeat(39)}…`, NO_SPACE]);
  });
});

// ---------------------------------------------------------------------------------------------------
// Review round of step 20: name sources the first build missed, Chrome's checkVisibility path, hidden
// links and buttons, the caps, and the crosshair's per-request rebuild.
// ---------------------------------------------------------------------------------------------------

describe("a <label> or an aria-labelledby target named by an image's alt or an aria-label inside it (HTML-AAM)", () => {
  it.each([
    ["an image swatch radio in a wrapping label", '<label><input type="radio" name="colour"><img src="/red.png" alt="Red"></label>', "fieldsNoLabel"],
    ["a label[for] holding only an image with alt", '<label for="q"><img src="/search.svg" alt="Search"></label><input id="q" type="text" name="q">', "fieldsNoLabel"],
    ["a wrapping label with an image with alt", '<label><img src="/mail.svg" alt="Email"><input type="email"></label>', "fieldsNoLabel"],
    ["a label[for] holding an aria-label", '<label for="q"><span aria-label="Search"></span></label><input id="q">', "fieldsNoLabel"],
    ["a label[for] with generated text", '<label for="q" data-test-before=\'"Search"\'></label><input id="q">', "fieldsNoLabel"],
    ["a label[for] holding a custom element (can't tell)", '<label for="q"><x-icon></x-icon></label><input id="q">', "fieldsNoLabel"],
    ["a button's label[for] holding an image with alt", '<label for="b"><img src="/x.svg" alt="Close"></label><button id="b"></button>', "buttonsNoName"],
    ["an input button's label[for]", '<label for="b">Open</label><input type="button" id="b">', "buttonsNoName"],
    ["an aria-labelledby target named by a descendant's aria-label", '<span id="t"><i aria-label="Prices"></i></span><a href="/x" aria-labelledby="t"></a>', "linksNoName"],
    ["an aria-labelledby target with only its own aria-label", '<span id="t" aria-label="Prices"></span><a href="/x" aria-labelledby="t"></a>', "linksNoName"],
    ["an aria-labelledby target holding an image with alt", '<span id="t"><img src="/p.png" alt="Prices"></span><a href="/x" aria-labelledby="t"></a>', "linksNoName"]
  ])("%s gives a name", async (_name, body, key) => {
    expect(await count(`<main>${body}</main>`, key)).toBe(0);
  });

  it("an empty label, or one whose image has alt=\"\", still names nothing", async () => {
    expect(await count('<label for="q"><img src="/s.svg" alt=""></label><input id="q">', "fieldsNoLabel")).toBe(1);
    expect(await count('<label><input type="radio" name="c"><span></span></label>', "fieldsNoLabel")).toBe(1);
  });

  it("aria-labelledby is followed one step only, so two targets that point at each other don't loop", async () => {
    expect(await count('<span id="a"><i aria-labelledby="b"></i></span><span id="b"><i aria-labelledby="a"></i></span><a href="/x" aria-labelledby="a"></a>', "linksNoName")).toBe(1);
  });
});

describe("more name sources and no-name characters", () => {
  it.each([
    ["a descendant's title", '<a href="/x"><span title="Prices"></span></a>'],
    ["a descendant's aria-labelledby", '<span id="t">Prices</span><a href="/x"><span aria-labelledby="t"></span></a>']
  ])("%s gives a link a name", async (_name, body) => {
    expect(await count(body, "linksNoName")).toBe(0);
  });

  it("U+2060 and a supplementary Private Use Area glyph are no name", async () => {
    expect(await count('<a href="/x">⁠</a>', "linksNoName")).toBe(1);
    expect(await count('<a href="/x"><span>\u{F0001}</span></a>', "linksNoName")).toBe(1);
  });

  it("text in <script> and <noscript> is no name", async () => {
    expect(await count('<a href="/x"><script>var label = "Prices";</script></a>', "linksNoName")).toBe(1);
    expect(await count('<a href="/x"><noscript>Prices</noscript></a>', "linksNoName")).toBe(1);
  });

  it("text put straight into a <template> element (not its content) is no name either", async () => {
    const page = await loadContentScript(html('<a href="/x"><template></template></a>'));
    try {
      page.document.querySelector("template").appendChild(page.document.createTextNode("Prices"));
      expect((await page.send({ type: "ANALYZE_ONPAGE" })).a11y.counts.linksNoName).toBe(1);
    } finally {
      page.window.close();
    }
  });

  it("a <button> holding a custom element, and a custom element with role=button, count as not checked", async () => {
    for (const body of ['<button><x-icon></x-icon></button>', '<ui-button role="button"></ui-button>']) {
      const a = await a11yOf(body);
      expect(a.counts.buttonsNoName).toBe(0);
      expect(a.counts.notChecked).toBe(1);
    }
  });

  it("only an element whose first role is button is a button", async () => {
    const a = await a11yOf('<div role="presentation button"></div>');
    expect(a.checked.buttons).toBe(0);
    expect(a.counts.buttonsNoName).toBe(0);
  });

  it("a button's descriptor has no [name] and no [role]", async () => {
    const a = await a11yOf('<button role="button" name="go" class="a"></button>');
    expect(a.items.buttonsNoName[0].desc).toBe("button.a");
  });

  it("an element that throws while it is read isn't flagged and counts as not checked", async () => {
    const page = await loadContentScript(html('<input type="email">'));
    try {
      Object.defineProperty(page.document.querySelector("input"), "labels", { get() { throw new Error("odd page"); } });
      const { a11y } = await page.send({ type: "ANALYZE_ONPAGE" });
      expect(a11y.counts.fieldsNoLabel).toBe(0);
      expect(a11y.counts.notChecked).toBe(1);
    } finally {
      page.window.close();
    }
  });
});

describe("placeholders name text fields of every text type", () => {
  it.each(["", ' type="text"', ' type="url"', ' type="tel"', ' type="password"', ' type="number"', ' type="unknown-type"'])("<input%s placeholder> has a name", async (type) => {
    expect(await count(`<input${type} placeholder="Search">`, "fieldsNoLabel")).toBe(0);
  });
});

describe("hidden links and buttons aren't flagged", () => {
  const HIDERS = [["display:none", (x) => `<div style="display:none">${x}</div>`], ["[hidden]", (x) => `<div hidden>${x}</div>`],
    ['aria-hidden="true"', (x) => `<div aria-hidden="true">${x}</div>`], ["inert", (x) => `<div inert>${x}</div>`]];
  const ELEMENTS = [["an empty <a href>", '<a href="/x"></a>', "linksNoName"], ["an empty <button>", "<button></button>", "buttonsNoName"],
    ["an <input type=button> without a value", '<input type="button">', "buttonsNoName"], ["an empty div[role=button]", '<div role="button"></div>', "buttonsNoName"]];
  it.each(HIDERS.flatMap(([how, wrap]) => ELEMENTS.map(([what, el, key]) => [what, how, wrap(el), key])))("%s under %s", async (_what, _how, body, key) => {
    expect(await count(body, key)).toBe(0);
  });
});

describe("in Chrome, hidden is read with checkVisibility({ visibilityProperty: true })", () => {
  // Chrome's answer: false without a box (display:none, [hidden], a closed <details>), and false for
  // visibility:hidden only when visibilityProperty is asked for.
  const chromeLike = (window) => {
    window.Element.prototype.checkVisibility = function (opts = {}) {
      for (let n = this; n && n.nodeType === 1; n = n.parentElement) {
        const cs = window.getComputedStyle(n);
        if (n.hidden || cs.display === "none") return false;
        if (opts.visibilityProperty && cs.visibility === "hidden") return false;
        const p = n.parentElement;
        if (p && p.localName === "details" && !p.open && n.localName !== "summary") return false;
      }
      return true;
    };
  };
  const inChrome = async (body) => (await analyze(html(body), { setup: chromeLike })).a11y;

  it.each([
    ["display:none", '<div style="display:none"><input><a href="/x"></a><button></button><span tabindex="3">x</span></div>'],
    ["[hidden]", '<div hidden><input><a href="/x"></a><button></button><span tabindex="3">x</span></div>'],
    ["a closed <details>", '<details><summary>More</summary><input><a href="/x"></a><button></button><span tabindex="3">x</span></details>'],
    ["visibility:hidden", '<div style="visibility:hidden"><input><a href="/x"></a><button></button><span tabindex="3">x</span></div>']
  ])("nothing under %s is flagged", async (_name, body) => {
    const a = await inChrome(body);
    expect(a.counts).toMatchObject({ fieldsNoLabel: 0, linksNoName: 0, buttonsNoName: 0, positiveTabindex: 0 });
  });

  it("visible ones still are", async () => {
    const a = await inChrome('<main><input><a href="/x"></a><button></button><span tabindex="3">x</span></main>');
    expect(a.counts).toMatchObject({ fieldsNoLabel: 1, linksNoName: 1, buttonsNoName: 1, positiveTabindex: 1 });
  });
});

describe("the caps on what is read", () => {
  it("a link's walk stops after 2,000 nodes, which counts as a name", async () => {
    expect(await count(`<a href="/x">${"<i></i>".repeat(2000)}</a>`, "linksNoName")).toBe(1);
    expect(await count(`<a href="/x">${"<i></i>".repeat(2001)}</a>`, "linksNoName")).toBe(0);
  });

  it("an image link lists at most 5 of its images", async () => {
    const a = await a11yOf(`<main><a href="/p">${'<img src="/p.jpg">'.repeat(7)}</a></main>`);
    expect(a.items.linksNoName[0].imgs).toEqual([0, 1, 2, 3, 4]);
    expect(a.imageLinks).toEqual([[0, 1, 2, 3, 4]]);
  });

  it("generated content too long to judge (over 4,000 characters) counts as a name: when in doubt, not flagged", async () => {
    const long = `url(${"url(".repeat(1200)}`;
    expect(await count(`<a href="/x" data-test-before='${long}'></a>`, "linksNoName")).toBe(0);
    expect(await count(`<a href="/x" data-test-before='"${PUA.repeat(1000)}"'></a>`, "linksNoName")).toBe(1);
  });

  it("lib/a11y.js's notes name the same caps as content.js's A11Y_CAP", async () => {
    const src = readFileSync(path.join(ROOT, "content.js"), "utf8");
    const caps = Function(`return (${/const A11Y_CAP = (\{[^}]*\});/.exec(src)[1]})`)();
    const { a11ySummary } = await import("../lib/a11y.js");
    const words = { fields: "form fields", links: "links", buttons: "buttons", tabindex: "elements with a tabindex", aria: "elements with ARIA references" };
    expect(Object.keys(caps).sort()).toEqual(Object.keys(words).sort());
    for (const [kind, cap] of Object.entries(caps)) {
      const a11y = (await a11yOf("<p>x</p>"));
      a11y.capped[kind] = true;
      expect(a11ySummary({ images: [], lang: "en", a11y }).notes).toEqual([`Very large page: Needle checked the first ${cap.toLocaleString("en-US")} ${words[kind]}.`]);
    }
  });
});

describe("descriptors and ids show hidden and direction characters as CSS escapes", () => {
  it("a U+202E in an id, a tabindex value or a missing id can't turn the line around", async () => {
    const a = await a11yOf('<div id="x‮evil" tabindex="5‮abc">x</div><input aria-label="E" aria-describedby="q‮evil">');
    expect(a.items.positiveTabindex[0].desc).toBe("div#x\\202e evil");
    expect(a.items.positiveTabindex[0].value).toBe("5\\202e abc");
    expect(a.items.ariaMissingRefs[0].ids).toEqual(["q\\202e evil"]);
    expect(JSON.stringify(a.items)).not.toMatch(/[‪-‮⁦-⁩‎‏]/u);
  });
});

describe("the crosshair after the page changed", () => {
  it("a class the page adds after the read (an open menu) doesn't lose the element", async () => {
    const page = await loadContentScript(html('<header><button class="hamburger"></button></header>'));
    try {
      const { a11y } = await page.send({ type: "ANALYZE_ONPAGE" });
      const [btn] = a11y.items.buttonsNoName;
      page.document.querySelector(".hamburger").classList.add("is-active");
      await expect(page.send({ type: "HIGHLIGHT", target: { kind: "a11y", index: btn.i, tag: btn.tag, desc: btn.desc } })).resolves.toMatchObject({ ok: true });
    } finally {
      page.window.close();
    }
  });

  it("a list filled by a later read doesn't show another element for an older item", async () => {
    const page = await loadContentScript(html('<main><button class="close"></button></main>'));
    try {
      const { a11y } = await page.send({ type: "ANALYZE_ONPAGE" });
      const [btn] = a11y.items.buttonsNoName;
      page.document.querySelector("main").insertAdjacentHTML("afterbegin", '<button class="other"></button>');
      await page.send({ type: "ANALYZE_ONPAGE" });
      await expect(page.send({ type: "HIGHLIGHT", target: { kind: "a11y", index: btn.i, tag: btn.tag, desc: btn.desc } })).resolves.toEqual({ ok: false });
      expect(page.document.querySelector(".other").style.outline).toBe("");
    } finally {
      page.window.close();
    }
  });

  it("an element the page replaced with a copy is found again by rebuilding the list", async () => {
    const page = await loadContentScript(html('<main><button class="close"></button></main>'));
    try {
      const { a11y } = await page.send({ type: "ANALYZE_ONPAGE" });
      const [btn] = a11y.items.buttonsNoName;
      page.document.querySelector(".close").outerHTML = '<button class="close"></button>';
      await expect(page.send({ type: "HIGHLIGHT", target: { kind: "a11y", index: btn.i, tag: btn.tag, desc: btn.desc } })).resolves.toMatchObject({ ok: true });
      expect(page.document.querySelector(".close").style.outline).toContain("3px");
    } finally {
      page.window.close();
    }
  });

  it("Show N on page rebuilds the list at most once per request, even when the rebuilt list is empty", async () => {
    const page = await loadContentScript(html(`<main>${'<input aria-label="Name">'.repeat(24)}</main>`));
    try {
      const all = page.document.querySelectorAll.bind(page.document);
      let scans = 0;
      page.document.querySelectorAll = (sel) => { if (sel === "[tabindex]") scans++; return all(sel); };
      const items = Array.from({ length: 24 }, (_, i) => ({ target: { kind: "a11y", index: i, tag: "input", desc: "input" }, label: "form field without a label", severity: "medium" }));
      expect(await page.send({ type: "HIGHLIGHT_ISSUES", items })).toEqual({ ok: true, shown: 0, hidden: 0, missing: 24 });
      expect(scans).toBe(1);
      // A new request may rebuild again: the page may have changed in between.
      await page.send({ type: "HIGHLIGHT_ISSUES", items });
      expect(scans).toBe(2);
    } finally {
      page.window.close();
    }
  });
});
