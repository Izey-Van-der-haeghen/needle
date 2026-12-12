// Step 17 of 1.1.0, X3, as merged after steps 20 (Accessibility basics), 23b (refresh targets), 19 (Core Web
// Vitals from this visit), 12 (how a missing page answers), 6 (robots.txt's Try a change), 21 (Dates on this page)
// and 24 (JSON-LD starters): what the tracker
// compares, for every finding ID Needle has, through each ID's own trigger (tests/fixtures/finding-triggers.js).
// A finding is compared only when its check runs in every audit (FX_SOURCES); every other check is named in the
// line that says which aren't, so a new ID or a new check can't slip past either.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as changes from "../lib/changes.js";
import { FINDING_INFO, FINDING_IDS, collectFindings } from "../lib/findings.js";
import { analyzeTechnical } from "../lib/technical.js";
import { analyzeAIAccess } from "../lib/geo.js";
import { TRIGGERS } from "./fixtures/finding-triggers.js";

const { runOf, compareRun, notComparedLine, FX_VERSION, FX_SOURCES } = changes;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const T0 = new Date(2027, 1, 1, 12).getTime();
const DAY = 24 * 60 * 60 * 1000;
// The server check of a page that answered itself, with robots.txt and the sitemap read: nothing skips the record.
const OK_TECH = { status: 200, raw: {}, redirected: false, robotsTxt: { pathAllowed: { allowed: true, rule: null } }, sitemap: { ok: true } };
const record = (input, at) => {
  const found = collectFindings(input);
  return { found: [...found, ...(found.leftOut || [])].map((f) => f.id), run: runOf(found, { at, ran: FX_SOURCES, cfg: "100|0x0|ratio", nv: "1.1.0", tech: OK_TECH }) };
};
const compare = (prev, cur) => compareRun({ v: FX_VERSION, prev, cur });
const names = (items) => items.map((x) => x.name);

describe("every finding ID, through its own trigger", () => {
  it.each(FINDING_IDS)("%s is recorded only when its check runs in every audit", (id) => {
    const { found, run } = record(TRIGGERS[id][0].input, T0);
    expect(found).toContain(id);
    expect(Object.hasOwn(run.ids, id)).toBe(FX_SOURCES.includes(FINDING_INFO[id].src));
  });

  it("the line names each check that isn't compared, once: as many names as such checks", () => {
    const others = [...new Set(Object.values(FINDING_INFO).map((e) => e.src))].filter((src) => !FX_SOURCES.includes(src));
    const line = notComparedLine();
    expect(line).toMatch(/ aren't compared\.$/);
    const listed = line.replace(/ aren't compared\.$/, "").split(/, | and /);
    expect(listed).toHaveLength(others.length);
    expect(new Set(listed.map((n) => n.toLowerCase())).size).toBe(others.length);
  });
});

describe("the checks steps 12, 20, 21, 23b and 24 added", () => {
  it("how a missing page answers (step 12) runs on a click: its findings are never recorded, so never fixed or new", () => {
    for (const id of ["soft-404", "soft-404-redirect", "missing-page-error"]) {
      const input = TRIGGERS[id][0].input;
      expect(input.missingPage).toBeTruthy();
      const ran = record(input, T0);
      const { missingPage, ...withoutCheck } = input;
      const notRun = record(withoutCheck, T0 + DAY);
      expect(ran.found).toContain(id);
      expect(notRun.found).not.toContain(id);
      // Pressed in the first audit only, then in the second only: neither reads as fixed or new.
      for (const t of [compare(ran.run, notRun.run), compare(notRun.run, ran.run)]) {
        expect([...t.fixed, ...t.added, ...t.open, ...t.notCompared].map((x) => x.id)).not.toContain(id);
      }
    }
  });

  it("a stored record that claims the missing-page check ran still doesn't make its finding fixed", () => {
    const forged = { at: T0, nv: "1.1.0", cfg: "", ran: [...FX_SOURCES, "missing-page"], ids: { "soft-404": 1, "lang": 1 } };
    const now = { at: T0 + DAY, nv: "1.1.0", cfg: "", ran: [...FX_SOURCES], ids: { "lang": 1 } };
    const t = compare(forged, now);
    expect(t.fixed).toEqual([]);
    expect(t.open.map((x) => x.id)).toEqual(["lang"]);
  });

  it("Accessibility basics (step 20) is read with the page in every audit: its findings are compared", () => {
    const ids = ["a11y-aria-ref", "a11y-button-name", "a11y-field-label", "a11y-link-name", "a11y-tabindex", "img-alt-quality"];
    expect(ids.every((id) => FINDING_INFO[id].src === "page")).toBe(true);
    const clean = record(TRIGGERS.lang[0].input, T0 + DAY);
    for (const id of ids) {
      const before = record(TRIGGERS[id][0].input, T0);
      expect(before.run.ids[id]).toBeGreaterThan(0);
      const t = compare(before.run, { ...clean.run, ids: Object.fromEntries(Object.entries(before.run.ids).filter(([k]) => k !== id)) });
      expect(names(t.fixed)).toEqual([FINDING_INFO[id].name]);
    }
  });

  it("Dates on this page (step 21) and starter placeholders (step 24) are read with the page in every audit: compared", () => {
    const clean = record(TRIGGERS.lang[0].input, T0 + DAY);
    for (const id of ["dates-conflict", "schema-placeholder"]) {
      expect(FINDING_INFO[id].src).toBe("page");
      const before = record(TRIGGERS[id][0].input, T0);
      expect(before.run.ids[id]).toBeGreaterThan(0);
      const t = compare(before.run, { ...clean.run, ids: Object.fromEntries(Object.entries(before.run.ids).filter(([k]) => k !== id)) });
      expect(names(t.fixed)).toEqual([FINDING_INFO[id].name]);
    }
  });

  it("the release check (step 23b's staging refresh included) isn't compared; a local address in the refresh is, as the page's", () => {
    const staging = TRIGGERS["staging-refs"].map((t) => record(t.input, T0));
    expect(staging.every((r) => r.found.includes("staging-refs") && !Object.hasOwn(r.run.ids, "staging-refs"))).toBe(true);
    const local = TRIGGERS["local-refs"].map((t) => record(t.input, T0));
    expect(local.every((r) => r.run.ids["local-refs"] > 0)).toBe(true);
  });
});

// Step 27a (seam review 2, findings-1 and findings-3). A check can run in every audit and still miss what a finding
// needs: the AI checks or the page after JavaScript don't finish, robots.txt answers 503 or takes too long to match
// for a crawler, the sitemap can't be checked, or the server sends a stub that moves on at once instead of the page.
// The site didn't change, so nothing the audit records may read as fixed, new or changed: each finding that comes
// and goes with one of them is left out of the comparison by its source or by FX_NEEDS. Every input popup.js gives
// collectFindings, and every part of the server check, is named below, so a new one can't slip past either.
const OUT_OF_TIME = { allowed: null, rule: null, unchecked: true };
const verdict = (v) => v != null && typeof v.allowed === "boolean";
const withRobots = (i, over) => ({ ...i, tech: { ...i.tech, robotsTxt: { ...i.tech.robotsTxt, ...over } } });
const CLICK_ONLY = { hreflangCluster: "alternates", release: "release", homeSignals: "home", missingPage: "missing-page" };
/**
 * Each way to miss something, as a change to a trigger's input (null where it doesn't apply), with the findings
 * that report the miss itself and so may rightly be new or fixed ("robots.txt answers HTTP 503" is news).
 */
const MISSES = {
  "the AI checks didn't finish": { miss: (i) => (i.geo ? { ...i, geo: null } : null), own: [] },
  "the page after JavaScript wasn't read": { miss: (i) => (i.rendered ? { ...i, rendered: null } : null), own: [] },
  "robots.txt answered 503": {
    miss: (i) => (i.tech?.robotsTxt?.pathAllowed == null ? null : {
      ...withRobots(i, { ok: false, status: 503, text: "", sitemaps: [], pathAllowed: null, bingAllowed: null }),
      // The AI checks then read no rules: every bot may read the page (popup.js loadGEO).
      geo: i.geo && { ...i.geo, aiAccess: { ...i.geo.aiAccess, cloudflareManaged: false,
        bots: (i.geo.aiAccess?.bots || []).map(({ unchecked, ...b }) => ({ ...b, allowed: true, rule: null })) } }
    }),
    own: ["robots-unreachable"]
  },
  "robots.txt took too long to match for Googlebot": { miss: (i) => (verdict(i.tech?.robotsTxt?.pathAllowed) ? withRobots(i, { pathAllowed: OUT_OF_TIME }) : null), own: [] },
  "robots.txt took too long to match for Bingbot": { miss: (i) => (verdict(i.tech?.robotsTxt?.bingAllowed) ? withRobots(i, { bingAllowed: OUT_OF_TIME }) : null), own: [] },
  "robots.txt took too long to match for the AI bots": {
    miss: (i) => ((i.geo?.aiAccess?.bots || []).some(verdict) ? { ...i, geo: { ...i.geo, aiAccess: { ...i.geo.aiAccess, bots: i.geo.aiAccess.bots.map((b) => ({ ...b, ...OUT_OF_TIME })) } } } : null),
    own: []
  },
  "the sitemap couldn't be checked": {
    miss: (i) => (i.tech?.sitemap && !i.tech.sitemap.unchecked ? { ...i, tech: { ...i.tech, sitemap: { ok: false, unchecked: true, reason: "on another site, not checked" } } } : null),
    own: []
  },
  // A cookie bounce: the stub has no text, noindex or canonical of the page's, and reloads itself at once.
  "the server sent a stub that moves on at once": {
    miss: (i) => (!i.tech || i.tech.headers?.refresh || i.tech.raw?.view?.refresh ? null : { ...i, tech: { ...i.tech,
      raw: { ...i.tech.raw, robots: "", canonical: "", wordCount: 5, view: { ...i.tech.raw?.view, refresh: { delay: 0, url: i.tech.finalUrl, self: true } } } } }),
    own: ["meta-refresh-reload"]
  },
  "a check that runs on a click wasn't pressed": {
    miss: (i) => (Object.keys(CLICK_ONLY).some((k) => i[k]) ? Object.fromEntries(Object.entries(i).filter(([k]) => !Object.hasOwn(CLICK_ONLY, k))) : null),
    own: []
  },
  // The link check and image sizes write their results into the page's own data (popup.js: checkedStatus on
  // each link, bytes on each image), so they ride along in onpage, which every audit reads.
  "the link check and image sizes weren't pressed": {
    miss: (i) => {
      const links = i.onpage?.links?.details;
      const images = i.onpage?.images;
      const checked = Array.isArray(links) && links.some((l) => l && Object.hasOwn(l, "checkedStatus"));
      const measured = Array.isArray(images) && images.some((im) => im && Object.hasOwn(im, "bytes"));
      if (!checked && !measured) return null;
      return { ...i, onpage: { ...i.onpage,
        ...(checked ? { links: { ...i.onpage.links, details: links.map(({ checkedStatus, ...l }) => l) } } : {}),
        ...(measured ? { images: images.map(({ bytes, ...im }) => im) } : {}) } };
    },
    own: []
  }
};
/** robots.txt's verdicts, one per crawler, by where the server check keeps them: each is missed on its own above. */
const VERDICT_MISSES = { pathAllowed: "robots.txt took too long to match for Googlebot", bingAllowed: "robots.txt took too long to match for Bingbot" };
/** The parts of the AI checks' robots.txt reading (geo.aiAccess) that findings read, by the miss above that covers them. */
const AI_ACCESS_MISSES = { bots: "robots.txt took too long to match for the AI bots", cloudflareManaged: "robots.txt answered 503" };
/** A trigger's input as an audit the tracker compares: the server check of the page itself. */
const asAudit = (input) => ({ ...input, tech: input.tech && { ...input.tech, raw: input.tech.raw || { wordCount: 600 } } });
// Before step 27a the record was made from every finding, a click's too.
const forRecord = changes.withoutClickChecks || ((input) => input);
/** Its record as popup.js findingsRun makes it: the page after JavaScript and the AI checks count when they are in. */
const runFor = (i, at) => runOf(collectFindings(forRecord(i)), { at, ran: ["page", ...(i.rendered ? ["rendered"] : []), ...(i.geo ? ["ai"] : [])],
  cfg: "100|0x0|ratio", nv: "1.1.0", tech: i.tech, geo: i.geo });
/** Every finding ID an input gives, the ones a noindex page leaves out too. */
const foundIds = (i) => { const f = collectFindings(i); return [...f, ...(f.leftOut || [])].map((x) => x.id).sort().join(); };

describe("an audit that misses a check or a file: nothing it records reads as fixed, new or changed", () => {
  it.each(Object.keys(MISSES))("%s, for every trigger of every finding", (name) => {
    const { miss, own } = MISSES[name];
    let compared = 0;
    let changed = 0;
    for (const [id, list] of Object.entries(TRIGGERS)) {
      list.forEach((trigger, k) => {
        const full = asAudit(trigger.input);
        const missed = miss(full);
        if (!missed) return;
        const a = runFor(full, T0);
        const b = runFor(missed, T0 + DAY);
        if (a.skip || b.skip) return;
        compared++;
        if (foundIds(full) !== foundIds(missed)) changed++;
        for (const t of [compare(a, b), compare(b, a)]) {
          const moved = [...t.fixed, ...t.added, ...t.open.filter((x) => x.before !== x.after)].map((x) => x.id).filter((x) => !own.includes(x));
          expect(moved, `${id}#${k} (${trigger.note || "its only trigger"}), when ${name}`).toEqual([]);
        }
      });
    }
    // The miss applies to some triggers and changes what the audit finds: the check above is not empty.
    expect(compared).toBeGreaterThan(0);
    expect(changed).toBeGreaterThan(0);
  });

  it("every input popup.js gives collectFindings is read in every audit, missed on purpose above, or a check that runs on a click", () => {
    // onpage also carries the link check's and image sizes' results after a click: missed on purpose above.
    const READ_EVERY_AUDIT = ["onpage", "imageRules", "...snippetPx()", "now", "titleLink"];
    const MISSED_ABOVE = { tech: "the server check: its robots.txt, sitemap and server HTML", geo: "the AI checks", rendered: "the page after JavaScript" };
    const src = readFileSync(path.join(ROOT, "popup.js"), "utf8");
    const body = /\nfunction findingInputs\(.*\) \{[\s\S]*?return \{([\s\S]*?)\};\n\}/.exec(src)?.[1];
    expect(body, "findingInputs in popup.js").toBeTruthy();
    const keys = body.split(",").map((s) => s.trim()).filter(Boolean).map((s) => (s.startsWith("...") ? s : s.split(":")[0].trim()));
    expect(keys.length).toBeGreaterThanOrEqual(12);
    for (const k of keys) expect(READ_EVERY_AUDIT.includes(k) || Object.hasOwn(MISSED_ABOVE, k) || Object.hasOwn(CLICK_ONLY, k), `${k}: say here how it comes into a record`).toBe(true);
    // A check that runs on a click is never recorded, so its findings are never fixed or new; and the record is made
    // without it, so it can't fold a finding that is (the release check's staging-refs takes canonical-elsewhere's place).
    for (const src of Object.values(CLICK_ONLY)) expect(FX_SOURCES).not.toContain(src);
    expect([...(changes.CLICK_INPUTS || [])].sort()).toEqual(Object.keys(CLICK_ONLY).sort());
  });

  it("every part of the server check is the answer itself (a compared audit is the page's own 2xx) or missed on purpose above", async () => {
    const ANSWER = ["status", "finalUrl", "redirected", "fetchError", "headers"];
    const MISSED = ["robotsTxt", "sitemap", "raw"];
    const NOT_READ_BY_FINDINGS = ["html"];
    const fx = JSON.parse(readFileSync(path.join(ROOT, "dev/preview/fixtures/riverside.json"), "utf8"));
    const answer = (reqs) => reqs.map((r) => {
      const p = fx.pages[r.url];
      return p ? { ok: p.status < 400, status: p.status, url: r.url, redirected: false, headers: p.headers, text: p.text, truncated: false, ms: 40 }
        : { ok: false, status: 404, url: r.url, redirected: false, headers: {}, text: "", truncated: false, ms: 20 };
    });
    const tech = await analyzeTechnical(fx.url, async (reqs) => answer(reqs), { keepHtml: true });
    for (const k of Object.keys(tech)) expect([...ANSWER, ...MISSED, ...NOT_READ_BY_FINDINGS], `tech.${k}: say here how it comes into a record`).toContain(k);
    // robots.txt: the file's answer (missed above as a 503), and one verdict per crawler, each missed on its own
    // above. A new verdict needs its own row here, and its own input in lib/changes.js inputsOf.
    const ROBOTS_FILE = ["ok", "status", "text", "sitemaps", "error", "truncated", "softNotFound"];
    for (const k of Object.keys(tech.robotsTxt)) expect([...ROBOTS_FILE, ...Object.keys(VERDICT_MISSES)], `robotsTxt.${k}: a verdict? Miss it above`).toContain(k);
    expect(Object.keys(tech.robotsTxt)).toEqual(expect.arrayContaining(Object.keys(VERDICT_MISSES)));
    // The AI checks read robots.txt for each AI bot: the parts findings read are missed above, the counts aren't read.
    const COUNTS = ["blockedCount", "blockedSearchCount", "totalCount"];
    const aiAccess = analyzeAIAccess(tech.robotsTxt, new URL(fx.url).pathname);
    for (const k of Object.keys(aiAccess)) expect([...Object.keys(AI_ACCESS_MISSES), ...COUNTS], `geo.aiAccess.${k}: say here how it comes into a record`).toContain(k);
    expect(readFileSync(path.join(ROOT, "lib/findings.js"), "utf8")).not.toMatch(new RegExp(COUNTS.join("|")));
    for (const row of [...Object.values(VERDICT_MISSES), ...Object.values(AI_ACCESS_MISSES)]) expect(Object.keys(MISSES)).toContain(row);
  });
});
