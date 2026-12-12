# Contributing to Needle

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.

## Before you start

- **Bugs:** open an issue with the page you audited (if it is public), what you expected and what Needle showed. A screenshot helps.
- **Ideas:** open an issue first, so we can agree on the shape before you write code.
- **Security problems:** don't open a public issue; see [SECURITY.md](SECURITY.md).

## What Needle stands for

Changes should keep these promises (see [PRODUCT.md](PRODUCT.md)):

1. **Minimal permissions.** No new permission without a clear need. Access to websites stays optional and is asked for by the feature that needs it.
2. **Nothing leaves the browser by itself.** A page address or keyword is sent to another service only when the user starts a check that says so. No analytics, no server, no remote code.
3. **Accurate or explicit.** A check that couldn't measure something says so, instead of guessing.
4. **Plain language.** Every problem says why it matters and how to fix it, in English.
5. **Accessible.** Built to WCAG 2.2 AA in light and dark: contrast, visible focus, full keyboard use, status as word and symbol, not colour alone.

## Working on the code

```
npm install
npm test
```

- Plain JavaScript ES modules, no build step and no runtime dependencies. Please don't add one without discussing it first.
- Load the folder with **Load unpacked** in `chrome://extensions` to try your change in Chrome, or run `node dev/preview/serve.js` to work on the popup in a normal tab.
- Every fix comes with a test. Logic goes in `lib/`, where it can be tested without a browser; `content.js` has its own jsdom harness in `tests/helpers/`.
- Interface text, code comments and docs are in English.
- `npm run package` must still build, and `npm run lint:extension` must pass.

## Adding or changing a finding

Every finding Needle can show has a permanent ID, such as `canonical-missing`. A new finding needs, in the same change:

- an entry in `FINDING_INFO` in `lib/findings.js`: one line, in sorted order;
- a trigger in `tests/fixtures/finding-triggers.js`: one input per distinct title, explanation or fix;
- the ID at the end of the pinned list in `tests/finding-registry.test.js`;
- its page in `docs/findings/`, complete: run `node tools/docs.mjs`, which writes a first version of the page and updates the index in `docs/README.md`, then write the page as described below.

The tests fail on a finding ID that isn't registered, and on a docs page that no longer matches the code or isn't complete. After changing a finding's text, run `node tools/docs.mjs` again: it rewrites only the generated parts of each page.

A new ID's page must be complete in the same change: CI builds the store package on every push and pull request, and `npm run package` refuses to build while any page is incomplete or `docs/` is out of date. The first version `node tools/docs.mjs` writes is only a starting point, with its sections marked "Not written yet". A complete page has "When Needle shows it", "How to fix it" and "Sources" written, in that order, with no TODO or comment left. Each source is one bullet that links an official page, quotes it word for word and ends with "Checked D Month YYYY."; a rule or limit that no official page gives starts with "Needle's own rule" and says what it is. Tests by others go under "Further reading", never under "Sources". `node tools/docs.mjs --complete` lists every page that isn't complete and what it still lacks, including `docs/scores.md` and `docs/url-list.md`.

An ID is permanent: its docs page and the links to it depend on it. Don't rename one; if you must, map the old ID to the new one in `FINDING_ID_RENAMES` in `lib/findings.js`, and add the new one to the pinned list. When Needle stops showing a finding, its ID goes into `FINDING_ID_RETIRED` with the day it stopped, stays in the pinned list and is never used again. Its page stays too, with the line "Needle no longer shows this (since D Month YYYY)." under its title.

## Pull requests

- Keep a pull request to one change, and describe what it fixes and how you checked it.
- Make sure `npm test` and `npm run lint:extension` pass.
- By contributing you agree that your work is published under the [MIT licence](LICENSE).
