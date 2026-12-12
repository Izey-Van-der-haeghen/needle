// Build the Chrome Web Store upload: dist/needle-<version>.zip with only the
// files the extension needs. Run: npm run package
//
// It refuses to build when a file outside the allow-list is referenced, when
// the manifest version and package.json disagree, when the shipped files
// mention things that must not be published, or when docs/ ("How Needle
// decides", linked from every finding's Learn more) isn't ready: a generated
// part out of date, or a page that isn't complete (tools/docs.mjs).
import { readFileSync, statSync, mkdirSync, mkdtempSync, existsSync, rmSync, utimesSync } from "node:fs";
import { join, relative } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { packagedFiles, notPackaged, copyPackage, ZIP_TIME } from "./package-files.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// The allow-list (INCLUDE) is in tools/package-files.mjs.
// Things that must never ship: local paths, API keys pasted into code, placeholders,
// plus private words listed one per line in tools/forbidden.local.txt (git-ignored).
const FORBIDDEN = [/\/Users\//, /api[_-]?key\s*[:=]\s*["'][A-Za-z0-9_-]{20,}/i, /\[support email\]/];
const localList = join(ROOT, "tools", "forbidden.local.txt");
if (existsSync(localList)) {
  for (const word of readFileSync(localList, "utf8").split(/\r?\n/).map((w) => w.trim()).filter(Boolean)) {
    FORBIDDEN.push(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  }
}

const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8"));
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
if (manifest.version !== pkg.version || lock.version !== pkg.version || lock.packages?.[""]?.version !== pkg.version) {
  console.error(`manifest.json (${manifest.version}), package.json (${pkg.version}) and package-lock.json (${lock.version} / ${lock.packages?.[""]?.version}) disagree on the version.`);
  process.exit(1);
}

// The release gate for docs/: the page of every finding ID registered now, scores.md and url-list.md must
// match the code and be complete. docs/ isn't in the zip, but every finding's Learn more opens its page.
// CI runs this on every push, in UTC, so a "Checked" date may be tomorrow (incompleteDocs' default).
// Loaded here, after the version check: tools/docs.mjs reads lib/ and the findings' triggers.
const { staleDocs, incompleteDocs } = await import("./docs.mjs");
const stale = staleDocs(ROOT);
const incomplete = incompleteDocs(ROOT);
if (stale.length || incomplete.length) {
  console.error("Refusing to package: docs/ isn't ready.");
  if (stale.length) console.error(`docs/ is out of date (run node tools/docs.mjs):\n${stale.map((p) => `  ${p}`).join("\n")}`);
  if (incomplete.length) console.error(`Not complete (node tools/docs.mjs --complete lists the same):\n${incomplete.map((p) => `  ${p.path}: ${p.gaps.join("; ")}`).join("\n")}`);
  process.exit(1);
}

let files;
try { files = packagedFiles(ROOT); } catch (e) { console.error(e.message); process.exit(1); }

for (const f of files) {
  if (!/\.(js|json|html|css|txt)$/.test(f)) continue;
  const text = readFileSync(join(ROOT, f), "utf8");
  for (const re of FORBIDDEN) {
    if (re.test(text)) { console.error(`Refusing to package: ${f} matches ${re}`); process.exit(1); }
  }
}

// Every file the pages, the manifest, the stylesheets and the scripts load must be in the package.
const missing = notPackaged(ROOT, files, manifest);
if (missing.length) { console.error(`Referenced but not packaged: ${missing.join(", ")}`); process.exit(1); }

const outDir = join(ROOT, "dist");
mkdirSync(outDir, { recursive: true });
const zip = join(outDir, `needle-${manifest.version}.zip`);
if (existsSync(zip)) rmSync(zip);
// zip stores each file's modification time. A copy with one fixed time on every file makes the zip
// depend only on the files' contents: the same commit always gives the same zip, byte for byte.
// TZ=UTC because zip writes the time in local time.
const stage = copyPackage(ROOT, mkdtempSync(join(tmpdir(), "needle-package-")));
try {
  for (const f of files) utimesSync(join(stage, f), ZIP_TIME, ZIP_TIME);
  execFileSync("zip", ["-X", "-q", zip, ...files], { cwd: stage, env: { ...process.env, TZ: "UTC" } });
} finally {
  rmSync(stage, { recursive: true, force: true });
}
const kb = (statSync(zip).size / 1024).toFixed(0);
console.log(`Wrote ${relative(ROOT, zip)} (${files.length} files, ${kb} KB)`);
