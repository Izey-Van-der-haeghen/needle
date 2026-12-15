# How Needle decides

Needle checks the page in your tab and lists what to fix first. Each finding it can show has a page here: the text Needle shows, taken from its code, when Needle shows it, how to fix it, and the sources it rests on.

Where a rule rests on official documentation, its page quotes it with the date it was checked; where it is Needle's own rule or limit, the page says so.

In Needle, severity orders the list, from critical to low. It is Needle's judgement of how much a problem can cost, not a measured effect. On a page set to noindex, Needle leaves out the findings that only matter in search results, and says so.

- [How the scores are computed](scores.md): the indexing verdict, the checklist score and the AI readiness score.
- [Many pages of one site](url-list.md): which rules Compare runs on a list of pages, and which it leaves out.

## Findings

<!-- generated:index (node tools/docs.mjs) -->

### Indexing

| Finding | ID | Severity |
|---|---|---|
| [Canonical link outside `<head>`](findings/canonical-body.md) | `canonical-body` | Medium |
| [The canonical points to another URL](findings/canonical-elsewhere.md) | `canonical-elsewhere` | High |
| [JavaScript changes the canonical](findings/canonical-js.md) | `canonical-js` | High |
| [No canonical URL](findings/canonical-missing.md) | `canonical-missing` | Medium |
| [Several different canonical URLs](findings/canonical-multiple.md) | `canonical-multiple` | High |
| [The page answers with an HTTP error](findings/http-error.md) | `http-error` | Critical or Medium |
| [The page points at a local address](findings/local-refs.md) | `local-refs` | High |
| [The page redirects with a meta refresh or Refresh header](findings/meta-refresh.md) | `meta-refresh` | High or Medium |
| [The page tells Bing not to index it](findings/noindex-bing.md) | `noindex-bing` | Medium |
| [The X-Robots-Tag header keeps the page out of search](findings/noindex-header.md) | `noindex-header` | Critical |
| [Server HTML says noindex; JavaScript removes it](findings/noindex-js.md) | `noindex-js` | Critical |
| [The robots meta tag keeps the page out of search](findings/noindex-meta.md) | `noindex-meta` | Critical |
| [The server check failed](findings/not-verified.md) | `not-verified` | Medium |
| [This URL redirects](findings/redirect.md) | `redirect` | High |
| [robots.txt blocks Google from this page](findings/robots-blocked.md) | `robots-blocked` | Critical |
| [robots.txt blocks Bing from this page](findings/robots-blocked-bing.md) | `robots-blocked-bing` | High |
| [robots.txt is too complex to check fully](findings/robots-too-complex.md) | `robots-too-complex` | Low |
| [Needle couldn't read robots.txt](findings/robots-unchecked.md) | `robots-unchecked` | Low |
| [robots.txt answers with an error](findings/robots-unreachable.md) | `robots-unreachable` | High |
| [The live page points at the staging site](findings/staging-refs.md) | `staging-refs` | High |

### Content

| Finding | ID | Severity |
|---|---|---|
| [Meta description outside `<head>`](findings/desc-body.md) | `desc-body` | High |
| [Meta description may be cut off](findings/desc-long.md) | `desc-long` | Low |
| [No meta description](findings/desc-missing.md) | `desc-missing` | Medium |
| [Meta description is short](findings/desc-short.md) | `desc-short` | Low |
| [An H1 is hidden on the page](findings/h1-hidden.md) | `h1-hidden` | Medium |
| [No H1 heading](findings/h1-missing.md) | `h1-missing` | High |
| [Several H1 headings](findings/h1-multiple.md) | `h1-multiple` | Low |
| [Headings that skip a level](findings/heading-skips.md) | `heading-skips` | Low |
| [No language on `<html>`](findings/lang.md) | `lang` | Medium |
| [Little main content](findings/thin.md) | `thin` | Low |
| [Title may be cut off in results](findings/title-long.md) | `title-long` | Medium |
| [No title](findings/title-missing.md) | `title-missing` | Critical |
| [Google may show a different title](findings/title-rewrite.md) | `title-rewrite` | Low |
| [Title is short in results](findings/title-short.md) | `title-short` | Low |

### Images

| Finding | ID | Severity |
|---|---|---|
| [Images without an alt attribute](findings/img-alt.md) | `img-alt` | Medium |
| [Alt texts that don't describe the image](findings/img-alt-quality.md) | `img-alt-quality` | Low |
| [Images shown larger than the file](findings/img-blurry.md) | `img-blurry` | Low |
| [Images that don't load](findings/img-broken.md) | `img-broken` | High |
| [Images without width and height](findings/img-dims.md) | `img-dims` | Low |
| [Images over your file-size limit](findings/img-heavy.md) | `img-heavy` | Low |
| [Images lazy-loaded above the fold](findings/img-lazy-top.md) | `img-lazy-top` | Medium |
| [Main image for large Discover previews](findings/img-lead.md) | `img-lead` | Low |
| [Images that don't match your size rule](findings/img-rule.md) | `img-rule` | Low |

### Links

| Finding | ID | Severity |
|---|---|---|
| [Broken links](findings/link-broken.md) | `link-broken` | High |
| [Links with an empty href](findings/link-empty.md) | `link-empty` | Low |
| [Links that redirect](findings/link-redirect.md) | `link-redirect` | Low |

### Structured data

| Finding | ID | Severity |
|---|---|---|
| [Dates that disagree or lie in the future](findings/dates-conflict.md) | `dates-conflict` | Low |
| [Repeated FAQ questions](findings/schema-faq-dupes.md) | `schema-faq-dupes` | Low |
| [Structured data that can't be read](findings/schema-invalid.md) | `schema-invalid` | High |
| [Placeholders left in structured data](findings/schema-placeholder.md) | `schema-placeholder` | Medium |
| [Required properties missing in structured data](findings/schema-required.md) | `schema-required` | Medium |
| [Structured data worth adding](findings/schema-suggest.md) | `schema-suggest` | Low |
| [Home page: the site name differs between WebSite data and og:site\_name](findings/site-name.md) | `site-name` | Low |

### International

| Finding | ID | Severity |
|---|---|---|
| [Hreflang problems](findings/hreflang.md) | `hreflang` | High or Medium |
| [Hreflang alternates with problems](findings/hreflang-alternates.md) | `hreflang-alternates` | Medium |
| [Hreflang links outside `<head>`](findings/hreflang-body.md) | `hreflang-body` | High |

### Technical

| Finding | ID | Severity |
|---|---|---|
| [Home page: the favicon doesn't follow Google's guidelines](findings/favicon.md) | `favicon` | Low |
| [Much of the text needs JavaScript](findings/js-content.md) | `js-content` | Medium |
| [The page reloads itself with a meta refresh or Refresh header](findings/meta-refresh-reload.md) | `meta-refresh-reload` | Low |
| [Missing pages answer with a server error](findings/missing-page-error.md) | `missing-page-error` | Medium |
| [Files loaded over http](findings/mixed-content.md) | `mixed-content` | High |
| [The page isn't served over HTTPS](findings/no-https.md) | `no-https` | High |
| [No valid sitemap found](findings/sitemap.md) | `sitemap` | Low |
| [Missing pages answer as if they exist](findings/soft-404.md) | `soft-404` | Medium or Low |
| [Missing pages redirect to another page](findings/soft-404-redirect.md) | `soft-404-redirect` | Medium |
| [No viewport meta tag](findings/viewport.md) | `viewport` | High |

### AI search

| Finding | ID | Severity |
|---|---|---|
| [robots.txt blocks AI answer bots](findings/ai-blocked.md) | `ai-blocked` | High |
| [Cloudflare may also block AI bots](findings/ai-cloudflare.md) | `ai-cloudflare` | Low |
| [Google-Extended is blocked](findings/ai-google-extended.md) | `ai-google-extended` | Low |
| [Kept out of Microsoft Copilot answers (ai-grounding)](findings/copilot-grounding.md) | `copilot-grounding` | Low |
| [Bing no longer reads noarchive or nocache for Copilot](findings/copilot-legacy.md) | `copilot-legacy` | Low |
| [Kept out of Microsoft Copilot answers (noarchive)](findings/copilot-noarchive.md) | `copilot-noarchive` | Low |
| [Copilot shows only the link (nocache)](findings/copilot-nocache.md) | `copilot-nocache` | Low |
| [Trust signals missing or weak](findings/eeat.md) | `eeat` | Low |
| [Snippets are limited](findings/nosnippet.md) | `nosnippet` | Medium |

### Social

| Finding | ID | Severity |
|---|---|---|
| [No og:image](findings/og-image.md) | `og-image` | Low |

### Accessibility

| Finding | ID | Severity |
|---|---|---|
| [ARIA references to a missing ID](findings/a11y-aria-ref.md) | `a11y-aria-ref` | Low |
| [Buttons without a name](findings/a11y-button-name.md) | `a11y-button-name` | Medium |
| [Form fields without a label](findings/a11y-field-label.md) | `a11y-field-label` | Medium |
| [Links without text](findings/a11y-link-name.md) | `a11y-link-name` | Medium |
| [Elements with a positive tabindex](findings/a11y-tabindex.md) | `a11y-tabindex` | Low |

<!-- /generated -->

Found a mistake on these pages? Please open an issue: https://github.com/Izey-Van-der-haeghen/needle/issues
