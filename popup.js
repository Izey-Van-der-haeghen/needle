import { charCount, snippetLength } from './lib/snippet.js';
import { validateSchema, detectFaqDuplicates, collectAllSchemaTypes, suggestMissingSchemas } from './lib/schema-validator.js';
import { getCache, setCache, cacheKey, cachedCall, pageId, formatAge } from './lib/cache.js';
import { LOCATIONS, LANGUAGES, FEATURE_LABELS, serpCostText } from './lib/serp.js';
import { analyzeAIAccess, analyzeEEAT, analyzeCitability, aiReadinessScore, fetchLlmsTxt, AI_SCORE_NOTE, keepsOutOfAnswers, schemaAuthor } from './lib/geo.js';
import { buildHtmlReport, mayLoadPageImage, LOCAL_NOT_LOADED, LOCAL_NO_THUMB, ROBOTS_NOT_CHECKED_NOTE } from './lib/export.js';
import { buildCompareCsv, buildCompareMd, compareExportFilename, buildUrlListCsv, buildUrlListMd, urlListFilename } from './lib/compare-export.js';
import { classifyIntent } from './lib/intent.js';
import { readableHost } from './lib/idn.js';
import { plural, pageText, escapeHtml, tag, row, pixelWidth, pixelTag, charTag, fmtKB, cachedBanner, cwvTag, timeAgo, fmtNum, SNIPPET, sheetCell, tsv, hasUncleanFilename, popupSizeForZoom, isHtmlDocument, notHtmlNotice, localDate, inlineImageLabel, displayUrl, pathSlug, nameBit, pageToggle, skipButton, nextFocusableAfter } from './lib/popup-helpers.js';
import { computeHealthScore, computeIndexability, detectMarketFromUrl, snippetDirectives, limitsSnippets, robotsBlocksIndexing, copilotUse, canonicalFromLinkHeader, checkTurnedAway, pageRobotsHeader, notVerifiedNote } from './lib/popup-compute.js';
import { sendWithRetry, safeSendTabMessage, waitForTabLoad } from './lib/popup-messaging.js';
import { readableError } from './lib/errors.js';
import { initTheme, setTheme } from './lib/theme.js';
import { validateHreflang } from './lib/hreflang.js';
import { analyzeTechnical, readSitemaps, listedLine, sitemapLabel, lineAsWritten } from './lib/technical.js';
import { pageFetcher, fetchInPage } from './lib/page-fetch.js';
import { extensionFetcher, routedFetcher } from './lib/fetch-router.js';
import { parseOtherHost, sameHostPath, tabPath, readReleaseSide, buildRelease, buildReleaseMd } from './lib/release.js';
import { releaseHtml } from './lib/views/release.js';
import { fetchCompetitor } from './lib/compare.js';
import { parseCompetitorHtml, serverOnpage } from './lib/parse-competitor.js';
import { parseUrlList, listNote, listInputError, checkUrlList, listVerdict, stopNotice, listHostKey } from './lib/url-list.js';
import { urlListHtml, urlListRunningHtml, urlListLoadingText } from './lib/views/url-list.js';
import { ROBOTS_MAX_BYTES } from './lib/robots.js';
import { getSecrets, getPrefs, getImageRules, SITE_CHOICE_KEYS } from './lib/settings.js';
import { imageSizeIssues, discoverCheck, applyImageRules, isContentImage, DEFAULT_IMAGE_RULES, LEAD_IMAGE_MIN_WIDTH, lazyNote, measureNote } from './lib/image-rules.js';
import { hasOrigins, requestOrigins, ALL_SITES, DATAFORSEO, NEEDS_PERMISSION } from './lib/permissions.js';
import { DFS_COST } from './lib/offpage.js';
import { CWV_GOOD, CWV_POOR } from './lib/crux.js';
import { BING_ORIGINS } from './lib/bing.js';
import { storeUrl } from './lib/links.js';
import { buildIssuesMarkdown, buildWriterMarkdown } from './lib/handoff.js';
import { collectFindings } from './lib/findings.js';
import { buildAiPrompt } from './lib/ai-prompt.js';
import { aiProductVerdicts } from './lib/ai-verdict.js';
import { aiProductsHtml, aiProductsSummary, AI_PRODUCTS_ANNOUNCE_MS, usagePrefsHtml } from './lib/views/ai-products.js';
import { refreshRowsHtml } from './lib/views/refresh.js';
import { platformCardHtml } from './lib/views/platform.js';
import { a11yCardHtml, a11yCardInnerHtml } from './lib/views/a11y.js';
import { datesBlockHtml } from './lib/views/dates.js';
import { worthAddingHtml } from './lib/views/schema-starter.js';
import { buildStarters, checkStarter, starterStatus, starterText } from './lib/schema-starter.js';
import { readUsagePrefs } from './lib/ai-prefs.js';
import { snapshotOf, recordSnapshot, recordFindings, hasFindingsRecord, runOf, snapText, snapshotKey, adoptOldKey, withoutClickChecks, samePage } from './lib/changes.js';
import { termFrequency, keywordPlacement } from './lib/terms.js';
import { readability } from './lib/readability.js';
import { findInSitemaps, sitemapCheckHint, sitemapCheckLine } from './lib/sitemap-check.js';
import { checkHostVariants, variantsLoadingText } from './lib/variants.js';
import { checkHreflangCluster, alternatesOf, CLUSTER_MAX } from './lib/hreflang-cluster.js';
import { urlKey, withoutTracking } from './lib/urls.js';
import { noConnection, MAX_LINKS, linksOverLimit } from './lib/link-checker.js';
import { whatsNewFor, CHANGELOG_URL } from './lib/whats-new.js';
import { MAX_IMAGES as MAX_MEASURED_IMAGES } from './lib/image-sizer.js';
import { CONTEXT_NAME, BOT_KIND_LABEL, botStatus, signalStatus, llmsStatus, schemaIssueLabel, HREFLANG_LEVEL, h1Status, copilotRow, aiListCheckedLine, vitalStatus } from './lib/labels.js';
import { fetchWithTimeout, readTextCapped, fetchPageText } from './lib/fetch-helper.js';
import { isLocalUrl, isSafeHttpUrl } from './lib/url-safety.js';
import { withStoreLock } from './lib/store-lock.js';
import { setIn, withPaths } from './lib/state-paths.js';
import { confirmClick } from './lib/confirm-button.js';
import { handlerTable, hookList } from './lib/registry.js';
import { ICON } from './lib/views/icons.js';
import { findingsCardHtml } from './lib/views/findings.js';
import { trackerLine, movedSentence } from './lib/views/fix-tracker.js';
import { filterFindings, filterNote } from './lib/fix-info.js';
import { canPrompt, buildFindingPrompt, promptUsesMainText } from './lib/finding-prompts.js';
import { serverView, crawlerModel, crawlerTargets } from './lib/crawler-view.js';
import { crawlerViewHtml, crawlerShowLabel } from './lib/views/crawler-view.js';
import { boxIndexes, topOtherPicks, pickStatus, splitPicks, leftOutNote, sameSearch, searchMarket, fromSearchLine, MAX_PICKS } from './lib/serp-picks.js';
import { titleRewriteRisk, sameTitlePages } from './lib/title-link.js';
import { titleLinkHtml } from './lib/views/title-link.js';
import { siteModel, isHomePage, homeFromPage, readHomePage, faviconFacts, homeHeadline, homeProblems } from './lib/site-name.js';
import { serpPreviewHtml, serpSiteHtml, siteBlockHtml } from './lib/views/serp-preview.js';
import { summariseVitals, vitalsAnnouncement, VITALS_NAME } from './lib/vitals.js';
import { vitalsHtml } from './lib/views/vitals.js';
import { checkMissingPage } from './lib/missing-page.js';
import { missingPageHtml } from './lib/views/missing-page.js';
import { compareRobots, parseTestPaths, prefillPath, liveState, initialDraft, testerHeadline } from './lib/robots-tester.js';
import { robotsTryFormHtml, robotsTryResultHtml } from './lib/views/robots-tester.js';

const DFS_LOOKUP_COST = DFS_COST.rankedKeywords + DFS_COST.domainOverview;
/** Dollar amount with at most 3 decimals and no trailing zeros, e.g. $0.025. */
const usd = (n) => `$${Number(n).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll('.tab')];
// By role, not by class: <html> carries "side-panel" in the side panel and must never be hidden.
const panels = [...document.querySelectorAll('[role="tabpanel"]')];

let currentTab = null;
let pageUrl = '';
let onpageData = null;
let onpageAge = 0;
let technicalData = null;
let technicalAge = 0;
let renderedData = null;
// The current audit came from Refresh: don't bring back saved link-check or llms.txt answers.
let refreshForced = false;
// Result of "Check the alternates" for Fix this first: {rows, total}; null until it has run on this page.
let hreflangCluster = null;
// What the release check found on live for Fix this first ({stagingHost, refs}): only when this tab is
// live, and null until the check has run for this audit.
let releaseCheck = null;
// Title in Google's same-title check for this audit: from showChanges' read of the snapshots; null until then.
let titleLinkSame = null;
// The favicon address that didn't show in the Google preview in this audit (a muted note, never a finding).
let faviconFailed = '';
// "Check the home page" in this audit: {state: 'loading'|'error'|'done', signals?, title?, detail?}; null until pressed.
let homeCheck = null;
// The fix tracker (X3) for this audit: {state: 'pending'} while it waits for the checks, {state: 'ready',
// model} with compareRun's result or {skip}; null without an earlier audit to compare with.
let fixTracker = null;
// Resolves once this audit's snapshot and findings are recorded (the report waits for it).
let fixTrackerReady = Promise.resolve();
// The audit whose findings were recorded: each audit records once, and an audit that is over never.
let pageRecordedGen = 0;
// The page after JavaScript for this audit: the record waits for it (afterTechnical).
let renderedDone = Promise.resolve();
// "I've fixed it, check again" (X3): {gen: null} once the reloaded page has loaded, until the audit of it starts
// (a Refresh-like audit: the popup's own, or the side panel's followTabs); then {gen} of that audit, whose record
// gives focus to the line or says it. Any other audit says nothing. null when not pressed, on another tab
// (startForTab), when the reload didn't happen, and FIX_CHECK_LIMIT_MS after the reload.
let fixCheckRequested = null;
let fixCheckTimer = null;
// The ticket of the check-again waiting for its reload: its button is busy while that ticket is current. Another tab
// (startForTab) or a Refresh ends it, and a wait that ends after a newer press leaves that press's ticket alone.
let fixCheckTicket = null;
const fixCheckBusy = () => !!fixCheckTicket && !fixCheckTicket.stale;
// Why the last check-again didn't reload (a sentence), or where its reload ended ({movedTo}): under its button
// until the next audit.
let fixCheckNote = '';
// The page on screen will be read again once it has loaded (readAgainWhenLoaded): a read of it said the page itself
// hadn't loaded yet (its readyState; Chrome's polled tab.status can't tell, as it also counts frames that are still
// loading), or a navigation will replace it (a pendingUrl in its tab, the side panel's reload). Such a read is
// provisional: it is drawn, but neither saved for later nor recorded in History or the snapshots. While a navigation
// is under way (provisionalReads), every read is, a Refresh's too. The read once the page has loaded is the audit: it
// comes with Chrome's 'complete' for the tab (followTabs, readAgainOnceLoaded), or when the page says it has loaded
// (probeLoad: no 'complete' comes while a frame keeps the tab loading). waitForLoad sets both.
let readAgainWhenLoaded = false;
let provisionalReads = false;
// probeLoad's round, counted: each waitForLoad ends the one before.
let loadProbe = 0;
// A re-read that waits while the reader types in "Check a keyword" (waitWhileTyping): {box, then, stale}, the box it
// waits on, what runs once they leave it, and whether that is stale by then.
let rereadDeferred = null;
// The last read of the page on screen: its document's token (content.js) and whether it had loaded. A read again of
// that same document once loaded would find nothing new (rereadIfNewDocument). A saved read (the 5-minute cache) has
// the token of the document it read: the tab has that document still unless the page was reloaded since.
let lastRead = null;
// The checks the reader started (whileChecking) that are still running, each with the ticket of the audit it was
// started on, and what runs once the last of the audit on screen has ended: the view's read once its page has loaded
// waits for them (rereadAfterChecks). A check of an earlier audit (before Refresh, or on another tab in the side
// panel) drops its answer, so nothing waits for it.
const checksRunning = new Map();
const checkOfThisAudit = () => [...checksRunning.values()].some((ticket) => !ticket.stale);
let afterChecks = null;
// Side panel: each tab's last onUpdated status ('loading' once a navigation has started its new page, 'complete' once
// the tab has loaded). onUpdated says 'complete' once per navigation.
const tabLoads = new Map();
// How often a view that waits for its page to load asks the page whether it has (probeLoad).
const LOAD_PROBE_MS = 2000;
// "Clear history and snapshots" in this view, counted: a record that waited for its checks draws nothing after it.
let historyClears = 0;
let geoData = null;
let mainText = null;
let currentFindings = [];
let techPending = false; // the server check is still running for this audit
let imageMeasureNote = ''; // the last "Measure them" result, kept when the images card redraws
// The file sizes "Measure them" got for this document, by image address; and the images of this read that a re-read of
// the same document gave them to (onSameDocument), which the audit's record leaves out (pageWithoutCarriedSizes).
let measuredBytes = new Map();
let carriedSizes = new Set();
// The link check on screen, for a re-read of the same document to keep: {results, savedAt} (0 for a check just run).
let linkCheckShown = null;
// Every audit gets a number. An answer that arrives after the side panel moved to
// another tab, or after Refresh, carries an older number and is dropped.
let tabGen = 0; // bumped when the view switches to a tab
let auditGen = 0; // bumped on every on-page and technical run, Refresh included

/** The current audit's ticket. A check takes it before its first await and drops its answer when
 *  ticket.stale is true: the audit it was for is over (Refresh, or the side panel moved to another
 *  tab). The test pattern is in tests/helpers/stale.js. */
function auditTicket() {
  const gen = auditGen;
  return { gen, get stale() { return gen !== auditGen; } };
}

// The audit's hook points (PLAN 2.7). A feature adds its own reset or follow-up with .add(fn) instead
// of editing loadOnpageAndTechnical. Each hook gets {ticket, refresh}: onAuditStart before anything is
// read, afterOnpage once the On-page tab shows the page, afterTechnical once the server check answered
// or failed. A hook that throws is reported and the others still run (lib/registry.js).
const onAuditStart = hookList('onAuditStart');
const afterOnpage = hookList('afterOnpage');
const afterTechnical = hookList('afterTechnical');
// The view's own read once its page has loaded, of the document already on screen (hook.sameDoc: the same token from
// content.js), keeps what the reader asked for on it: the link check, image sizes, the alternates … An onAuditStart
// hook puts its result in hook.kept (an object only for such a read) before it clears it; onSameDocument hooks put it
// back before On-page is drawn, and afterOnpage and afterTechnical hooks draw what isn't drawn from it.
const onSameDocument = hookList('onSameDocument');

// Requests that should stop when this view closes (link check, image sizes) carry this id;
// the worker aborts them when this view's port disconnects, and sends link-check progress over it.
// The speed test finishes on its own (its result is cached for the next time).
const VIEW_ID = crypto.randomUUID();
let viewPort = null;
function viewId() {
  if (!viewPort) {
    try {
      viewPort = chrome.runtime.connect({ name: `view:${VIEW_ID}` });
      viewPort.onDisconnect.addListener(() => { void chrome.runtime.lastError; viewPort = null; });
      viewPort.onMessage.addListener((m) => {
        // Link check progress: visible only; screen readers keep the one "Checking N links…" status.
        const el = m?.type === 'progress' && m.task === 'links' ? $('link-check-progress') : null;
        if (el) el.textContent = `${fmtNum(m.done)} of ${fmtNum(m.total)} checked`;
      });
    } catch { viewPort = null; }
  }
  return VIEW_ID;
}
/** What the export includes: {psi, psiError, dfs, dfsError}. */
const offpageData = { psi: null, psiError: null, dfs: null, dfsError: null };
let popupState = {};
let leftOutAnnounceTimer = null;
let aiProductsAnnounceTimer = null;
let saveStateTimer = null;
let prefs = { defaultLocation: 2840, defaultLanguage: 'en' };
let shortcutsOn = true;
let csvSeparator = ',';
let imageRules = { ...DEFAULT_IMAGE_RULES };

// ---------------------------------------------------------------------------
// Small UI helpers
// ---------------------------------------------------------------------------

/** Announce a status message to screen readers. */
function announce(msg) {
  const el = $('sr-status');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 30);
}

/** Replace an element's HTML and put keyboard focus back where it was (by id). */
function rerender(el, html) {
  if (!el) return;
  const activeId = document.activeElement?.id;
  const inside = activeId && el.contains(document.activeElement);
  el.innerHTML = html;
  if (inside) ($(activeId) || el.querySelector('[data-focus-fallback]'))?.focus();
}

/** Mark a run button busy without disabling it, so keyboard focus stays on it. */
function setBusy(btn, busy) {
  if (!btn) return;
  btn.setAttribute('aria-disabled', String(!!busy));
}
// A busy button ignores clicks (unlike a disabled button, it keeps focus).
document.addEventListener('click', (e) => {
  if (e.target.closest?.('button[aria-disabled="true"]')) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

/** announce: false when the caller says one sentence for several notices (Compare). */
function errorBox(title, detail, actionsHtml = '', { announce: say = true } = {}) {
  if (say) announce(title);
  // Chrome's own network texts ("Failed to fetch") become plain words.
  const plain = typeof detail === 'string' ? (detail ? readableError({ message: detail }) : '') : detail;
  return `<div class="notice notice-bad">
    <strong>${escapeHtml(title)}</strong>
    ${plain ? `<div>${escapeHtml(plain)}</div>` : ''}
    ${actionsHtml ? `<div class="actions">${actionsHtml}</div>` : ''}
  </div>`;
}

function loading(text) {
  return `<div class="loading" role="status">${escapeHtml(text)}</div>`;
}

let toastTimer = null;
function showToast(msg) {
  let el = $('copy-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'copy-toast';
    el.className = 'copy-toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.innerHTML = `${ICON.check}<span></span>`;
  el.querySelector('span').textContent = msg;
  // Measure the toast in its usual place at the bottom, not where the last toast went.
  el.classList.remove('toast-top');
  void el.offsetWidth;
  el.classList.add('visible');
  const a = document.activeElement?.getBoundingClientRect?.();
  const t = el.getBoundingClientRect();
  el.classList.toggle('toast-top', !!a && a.bottom > t.top - 4 && a.top < t.bottom + 4);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 1800);
}

/** Copy text and show it on the button without losing its original label. */
async function copyWithFeedback(btn, text, toast) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    showToast('Could not copy');
    return;
  }
  if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
  // Keep the width, so the next button doesn't move under the pointer.
  if (!btn.classList.contains('icon-only')) btn.style.minWidth = `${btn.offsetWidth}px`;
  btn.classList.add('copied');
  if (btn.classList.contains('icon-only')) btn.innerHTML = ICON.check;
  else btn.textContent = 'Copied';
  showToast(toast || 'Copied');
  clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.classList.remove('copied');
    btn.innerHTML = btn.dataset.label;
    btn.style.minWidth = '';
  }, 1500);
}

// One copy listener for the whole popup (PLAN 2.2). A button with data-copy-fn="<name>" copies what
// registerCopy(name, fn, toast) gave for that name, in any tab, and shows COPY_TOASTS' words for it.
// fn gets the button and the event, so one name serves a button per item (data-* on the button says which).
const copyFns = handlerTable('copy');
const COPY_TOASTS = new Map();
function registerCopy(name, fn, toast = 'Copied') {
  copyFns.add(name, fn);
  COPY_TOASTS.set(name, toast);
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-copy-fn]');
  if (!btn) return;
  const fn = copyFns.get(btn.dataset.copyFn);
  // A copy nobody registered is a bug, but the reader pressed a button: say it didn't work.
  if (!fn) { showToast('Could not copy'); return; }
  copyWithFeedback(btn, fn(btn, e), COPY_TOASTS.get(btn.dataset.copyFn));
});

// Click actions by button id, in any tab (PLAN 2.7): onAction('kw-check', fn) instead of a branch in a
// panel's else-if chain. fn gets the button and the event. A busy button never gets here: the capture
// listener above stops its click.
const actions = handlerTable('click action');
const onAction = (id, fn) => actions.add(id, fn);
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('button[id]');
  const fn = btn && actions.get(btn.id);
  if (fn) fn(btn, e);
});

// "Skip past the 13 links" (skipButton): focus goes to the first control after the list, or to the tab
// panel when nothing follows it.
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-skip-list]');
  if (btn) (nextFocusableAfter($(btn.dataset.skipList)) || btn.closest('[role="tabpanel"]'))?.focus();
});

function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
const bareHost = (u) => hostOf(u).replace(/^www\./, '');

/** Button that asks Chrome for access to other sites (must run from a click). */
function permissionNotice(why) {
  announce('Needle needs your permission for this');
  return `<div class="notice">
    <strong>Needle needs your permission for this</strong>
    <div>${escapeHtml(why)} Chrome will ask once; you can take it back in Settings any time.</div>
    <div class="actions"><button type="button" class="secondary-btn" data-grant="all-sites">Allow access to websites</button></div>
  </div>`;
}

function dfsPermissionNotice({ announce: say = true } = {}) {
  if (say) announce('Allow Needle to contact DataForSEO');
  return `<div class="notice">
    <strong>Allow Needle to contact DataForSEO</strong>
    <div>Keyword lookups and Google results come from api.dataforseo.com, with your own login.</div>
    <div class="actions"><button type="button" class="secondary-btn" data-grant="dataforseo">Allow DataForSEO</button></div>
  </div>`;
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-grant]');
  if (!btn) return;
  const origins = btn.dataset.grant === 'dataforseo' ? DATAFORSEO : ALL_SITES;
  const granted = await requestOrigins(origins);
  if (granted) {
    showToast('Access granted');
    const panel = btn.closest('[role="tabpanel"]');
    btn.closest('.notice')?.remove();
    const retry = btn.dataset.retry;
    // The pressed button is gone: keep focus on what the retry runs (or the element it names), else in the panel.
    ($(btn.dataset.focus || retry) || panel)?.focus({ preventScroll: true });
    if (retry === 'measure-images') whileChecking(measureImages());
    else if (retry === 'panel-retry') chrome.tabs.get(currentTab.id).then(startForTab).catch(() => {});
    else if (retry && $(retry)) $(retry).click();
    // Whichever button granted it, the Sitemap card reads the sitemap it offered access for (review M7). Only the
    // card's own Allow announces it: another check announces its own result, maybe on another tab.
    if (origins === ALL_SITES && technicalData?.sitemap?.needsAccess) rereadSitemap({ announce: retry === 'sitemap-read' });
  }
});

// ---------------------------------------------------------------------------
// Popup state (inputs, last tab) survives closing the popup
// ---------------------------------------------------------------------------

async function loadPopupState() {
  const r = await chrome.storage.local.get('popupState');
  popupState = r.popupState || {};
}

// Another Needle view (a side panel in another window, the popup next to the panel) saves the same
// popupState. Each view writes only the paths it changed onto the stored copy, and takes over the
// other views' changes, so one view never puts back an old copy of the rest.
let dirtyPaths = [];

async function flushState() {
  clearTimeout(saveStateTimer);
  if (!dirtyPaths.length) return;
  const paths = dirtyPaths;
  dirtyPaths = [];
  await withStoreLock('popupState', async () => {
    const { popupState: stored } = await chrome.storage.local.get('popupState');
    const merged = withPaths(stored, popupState, paths);
    await chrome.storage.local.set({ popupState: merged });
    popupState = withPaths(merged, popupState, dirtyPaths);
  });
}

function queueSaveState() {
  clearTimeout(saveStateTimer);
  saveStateTimer = setTimeout(flushState, 150);
}

/** path: "a.b" or ["marketByHost", "www.example.com"] (host names contain dots). undefined removes it. */
function setStatePath(path, value) {
  const parts = Array.isArray(path) ? path : path.split('.');
  setIn(popupState, parts, value);
  dirtyPaths.push(parts);
  queueSaveState();
}

chrome.storage.local.onChanged.addListener((changes) => {
  if (!('popupState' in changes)) return;
  popupState = withPaths(changes.popupState.newValue, popupState, dirtyPaths);
});

// Save typed input even when the popup closes within the debounce window. There is no time to read
// the stored copy first; the copy in memory follows the other views, so it is written as it is.
window.addEventListener('pagehide', () => {
  clearTimeout(saveStateTimer);
  if (dirtyPaths.length) chrome.storage.local.set({ popupState });
});

// ---------------------------------------------------------------------------
// Tabs (ARIA tablist with arrow-key navigation)
// ---------------------------------------------------------------------------

const tabScroll = {};
function selectTab(name, { focus = false } = {}) {
  // Each tab keeps its own scroll position (they share one scrolling <main>).
  const main = document.querySelector('main');
  const current = tabs.find((t) => t.classList.contains('active'))?.dataset.tab;
  if (main && current && current !== name) tabScroll[current] = main.scrollTop;
  tabs.forEach((t) => {
    const on = t.dataset.tab === name;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  });
  panels.forEach((p) => {
    const on = p.id === `panel-${name}`;
    p.classList.toggle('active', on);
    p.hidden = !on;
  });
  if (main && current !== name) main.scrollTop = tabScroll[name] || 0;
  setStatePath('activeTab', name);
}

tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t.dataset.tab));
  t.addEventListener('keydown', (e) => {
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (next) {
      e.preventDefault();
      selectTab(next.dataset.tab, { focus: true });
    }
  });
});

// ---------------------------------------------------------------------------
// Dropdowns and market
// ---------------------------------------------------------------------------

function populateSelect(sel, items) {
  sel.innerHTML = items.map((l) => `<option value="${escapeHtml(l.code)}">${escapeHtml(l.name)}</option>`).join('');
}

/** The market for a site: the one chosen for it, else detected from the domain and page language, else the default. */
function marketFor(url, lang = '') {
  const saved = popupState.marketByHost?.[hostOf(url)];
  if (saved?.locationCode && saved?.languageCode) return { code: saved.locationCode, lang: saved.languageCode };
  return detectMarketFromUrl(url, lang) || { code: prefs.defaultLocation, lang: prefs.defaultLanguage };
}

function marketForPage() {
  return marketFor(pageUrl, onpageData?.lang || '');
}

/** Put this site's market in the keyword and Google-results pickers. */
function applyMarket() {
  const market = marketForPage();
  setSelectValue($('offpage-location'), market.code);
  setSelectValue($('offpage-language'), market.lang);
  const serp = popupState.serpMarketByHost?.[hostOf(pageUrl)];
  setSelectValue($('serp-location'), serp?.locationCode ?? market.code);
  setSelectValue($('serp-language'), serp?.languageCode ?? market.lang);
}

function getOffpageSelection() {
  return {
    locationCode: parseInt($('offpage-location')?.value, 10) || prefs.defaultLocation,
    languageCode: $('offpage-language')?.value || prefs.defaultLanguage
  };
}

function setSelectValue(sel, value) {
  if (!sel) return;
  if (![...sel.options].some((o) => o.value === String(value))) return;
  sel.value = String(value);
}

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

/** True when this page runs in Chrome's side panel instead of the toolbar popup. */
const IS_PANEL = !(chrome.extension?.getViews?.({ type: 'popup' }) || []).includes(window);
// theme-boot.js already set this before the first paint; this keeps the two in step.
document.documentElement.classList.toggle('side-panel', IS_PANEL);

/**
 * Browser zoom (also Chrome's default page zoom) applies to the popup, but Chrome caps a
 * popup at 800 × 600 screen pixels, so from about 110 % the 560 × 600 layout is cut off.
 * Fit the layout to the cap instead. outerWidth is in screen pixels, innerWidth in CSS pixels.
 */
function fitPopupToZoom() {
  // In an iframe (the store-image frame) outerWidth belongs to the outer window.
  if (IS_PANEL || window.top !== window || !window.outerWidth || !window.innerWidth) return;
  const size = popupSizeForZoom(window.outerWidth / window.innerWidth);
  const root = document.documentElement.style;
  if (size) {
    root.setProperty('--popup-w', `${size.width}px`);
    root.setProperty('--popup-h', `${size.height}px`);
  } else {
    root.removeProperty('--popup-w');
    root.removeProperty('--popup-h');
  }
}
fitPopupToZoom();
window.addEventListener('resize', fitPopupToZoom);

async function init() {
  await initTheme();
  labelThemeToggle();
  await loadPopupState();
  prefs = await getPrefs();
  imageRules = await getImageRules();
  const sync = await chrome.storage.sync.get(['popupShortcuts', 'csvSeparator']);
  shortcutsOn = sync.popupShortcuts !== false;
  csvSeparator = sync.csvSeparator === ';' ? ';' : ',';
  // The side panel stays open while the user changes Settings: follow them.
  chrome.storage.sync.onChanged?.addListener(async (changes) => {
    if ('popupShortcuts' in changes) shortcutsOn = changes.popupShortcuts.newValue !== false;
    if ('csvSeparator' in changes) csvSeparator = changes.csvSeparator.newValue === ';' ? ';' : ',';
    if (['defaultLocation', 'defaultLanguage'].some((k) => k in changes)) prefs = await getPrefs();
    if (['imgMaxKB', 'imgWidth', 'imgHeight', 'imgMode'].some((k) => k in changes)) {
      imageRules = await getImageRules();
      if (onpageData) {
        redrawImages();
      }
      if (vitalsData) drawVitals();
    }
  });

  populateSelect($('serp-location'), LOCATIONS);
  populateSelect($('serp-language'), LANGUAGES);
  populateSelect($('offpage-location'), LOCATIONS);
  populateSelect($('offpage-language'), LANGUAGES);
  $('dfs-cost').textContent = `about ${usd(DFS_LOOKUP_COST)} per lookup`;

  restoreInputs();
  showSerpCosts();
  attachStatePersistence();
  if ('pendingCompare' in popupState) setStatePath('pendingCompare', undefined); // older versions kept it here
  if (popupState.activeTab) selectTab(popupState.activeTab);
  // "Compare this link's page" from the right-click menu: now, or while this view is open.
  const { pendingCompare, whatsNew } = await chrome.storage.local.get(['pendingCompare', 'whatsNew']);
  pendingWhatsNew = whatsNew ? whatsNewFor(chrome.runtime.getManifest().version, whatsNew.from) : null;
  applyPendingCompare(pendingCompare);
  chrome.storage.local.onChanged.addListener((changes) => {
    if (changes.pendingCompare?.newValue) applyPendingCompare(changes.pendingCompare.newValue);
  });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  restoreUrlList(tab?.url || '');
  if (IS_PANEL) {
    followTabs();
    // The toolbar button and the right-click menu ask an open panel to audit their tab.
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (msg?.type !== 'AUDIT_TAB' || sender.tab) return;
      chrome.windows.getCurrent().then(async (win) => {
        if (win.id === msg.windowId) startWithLoadWait(await chrome.tabs.get(msg.tabId));
      }).catch(() => {});
    });
  } else {
    readAgainOnceLoaded();
  }
  await startWithLoadWait(tab);
}

/** Put the link from the right-click menu in the first competitor field and show Compare. */
function applyPendingCompare(p) {
  if (!p?.url) return;
  // Read once, used or not: a link right-clicked a while ago is gone too, not left in storage for good.
  chrome.storage.local.remove('pendingCompare').catch(() => {});
  if (Date.now() - (p.ts || 0) > 60 * 1000) return;
  const inp = document.querySelector('.competitor-url[data-idx="0"]');
  if (inp) inp.value = p.url;
  setStatePath('compare.competitorUrls', [...document.querySelectorAll('.competitor-url')].map((i) => i.value));
  showCompareMode('competitors');
  selectTab('compare');
}

/**
 * Audit one tab. In the side panel this runs again whenever the active tab changes.
 * @param {Object} tab
 * @param {{reason?: string}} [opts] - why, for loadOnpageAndTechnical: 'moved', a check-again's reload ended on
 *   this address
 */
async function startForTab(tab, { reason } = {}) {
  const tg = ++tabGen;
  ++auditGen;
  psiRunning = false;
  dfsRunning = false;
  currentTab = tab;
  currentFindings = [];
  // A check-again on the tab before says nothing here, and its button isn't busy here.
  fixCheckRequested = null;
  fixCheckTicket = null;
  issuesShown = false;
  findingsFilter = 'all'; // another page starts with every finding shown
  pageUrl = tab?.url || '';
  onpageData = null;
  technicalData = null;
  renderedData = null;
  hreflangCluster = null;
  resetRelease();
  geoData = null;
  mainText = null;
  Object.assign(offpageData, { psi: null, psiError: null, dfs: null, dfsError: null });
  rerender($('psi-result'), '');
  rerender($('dfs-result'), '');
  rerender($('crux-result'), '');
  rerender($('bing-result'), '');
  resetVitals(/^https?:/.test(pageUrl));
  $('run-psi').textContent = 'Run speed test';
  $('export-audit-header').hidden = true;
  $('current-url').textContent = pageUrl ? displayUrl(pageUrl) : '—';
  $('current-url').title = displayUrl(pageUrl);

  const webPage = !!tab && /^https?:/.test(pageUrl);
  $('run-psi').disabled = !webPage;
  $('run-crux').disabled = !webPage;
  $('run-bing').disabled = !webPage;
  $('run-dfs').disabled = !webPage;
  ['run-psi', 'run-crux', 'run-bing', 'run-dfs'].forEach((id) => setBusy($(id), false));
  // Chrome hides a tab's address from the side panel until Needle may read that tab.
  if (IS_PANEL && tab && !tab.url && !(await hasOrigins(ALL_SITES))) {
    if (tg !== tabGen) return;
    $('panel-onpage').innerHTML = panelAccessNotice();
    $('panel-technical').innerHTML = '';
    $('panel-ai').innerHTML = '';
    return;
  }
  if (tg !== tabGen) return;
  if (!webPage) {
    const msg = `<div class="empty-state">
      <h2>Open a web page to audit it</h2>
      <p>Needle works on regular http and https pages. Chrome doesn't let extensions read its own pages (like this new tab), the Chrome Web Store or local files.</p>
    </div>`;
    $('panel-onpage').innerHTML = msg;
    $('panel-technical').innerHTML = msg;
    $('panel-ai').innerHTML = msg;
    renderExternalTools();
    autoRestoreSerpResult();
    return;
  }

  applyMarket();
  renderExternalTools();
  // Before the audit: added later, the note would push the results down.
  // After an update the user knows Needle already: "what's new" replaces the welcome note.
  if (!showWhatsNewIfNeeded()) showOnboardingIfNeeded();
  await loadOnpageAndTechnical(false, { reason });
  if (tg !== tabGen) return;
  restoreOffpageFromCache();
  autoRestoreSerpResult();
  autoRestoreCompareResult();
}

/**
 * Whether the page on screen is to be read again once it has loaded (readAgainWhenLoaded). navigating: a navigation
 * will replace it, so every read until then is provisional (provisionalReads); else only a read that says its page
 * hadn't loaded is. While the view waits, probeLoad asks the page.
 */
function waitForLoad(on, { navigating = on } = {}) {
  readAgainWhenLoaded = on;
  provisionalReads = on && navigating;
  ++loadProbe;
  if (on) probeLoad();
}

/**
 * While the view waits for its page to load, ask the page every LOAD_PROBE_MS whether it has, with no navigation under
 * way in its tab: Chrome's 'complete' doesn't come while a frame keeps the tab loading, nor when it came before the
 * read said the page was loading. Once it has, the page is read again (readAgainLoaded).
 */
function probeLoad() {
  const round = loadProbe;
  const ask = async (tab) => {
    const now = await tabNow(tab);
    if (!now || now.pendingUrl) return null;
    const reply = await safeSendTabMessage(tab.id, { type: 'READY_STATE' }).catch(() => null);
    return reply?.readyState === 'complete' ? now : null;
  };
  const next = () => setTimeout(async () => {
    if (round !== loadProbe) return;
    // A check-again waiting for its reload asks the page itself (waitForTabLoad): the audit once it has loaded is the
    // check's (side panel; the toolbar popup doesn't wait for its load then).
    const loaded = fixCheckBusy() ? null : await ask(currentTab);
    if (round !== loadProbe || !readAgainWhenLoaded) return;
    if (loaded) readAgainLoaded(loaded);
    else next();
  }, LOAD_PROBE_MS);
  next();
}

/**
 * The page on screen has loaded: read it again, and that read is the audit. now: its tab as Chrome has it. In the
 * toolbar popup a load that ended on another address (a redirect) is an audit of that page, as a check-again's reload
 * that ends there; the side panel follows its tab there itself (followTabs).
 */
function readAgainLoaded(now) {
  if (rereadAfterTyping()) return;
  waitForLoad(false);
  readIfStillHere(now);
}

/**
 * The read once the page has loaded (readAgainLoaded, or later: rereadAfterChecks), of the address on screen. now: its
 * tab as Chrome has it. A tab that has moved to another address is audited there: by the toolbar popup here, by the
 * side panel as it follows its tab (followTabs).
 */
function readIfStillHere(now) {
  if (now && !samePage(now.url, pageUrl)) {
    if (!IS_PANEL) startForTab(now);
    return;
  }
  rereadIfNewDocument();
}

/**
 * Read the page again (readAgainLoaded), unless the last read was of this same document once it had loaded. Chrome
 * reports a page's own History API call on its own address (a single-page app replacing its state) as the tab
 * loading at the address on screen, then complete: the side panel's sign of a reload (followTabs). Read again, the same
 * document would be recorded as a second audit, compared with the one just made.
 */
async function rereadIfNewDocument() {
  const last = lastRead;
  if (last?.doc && (last.loaded || checkOfThisAudit())) {
    const gen = auditGen;
    const tab = currentTab;
    const reply = await safeSendTabMessage(tab.id, { type: 'READY_STATE' }).catch(() => null);
    if (gen !== auditGen || tab !== currentTab) return;
    if (reply?.doc === last.doc && (last.loaded || rereadAfterChecks())) return;
  }
  loadOnpageAndTechnical(true, { reason: 'reread' });
}

/**
 * The document on screen has loaded while a check the reader started on it runs (whileChecking): read again now, the
 * check's answer would be dropped (its audit is over). The read waits until the last such check of this audit has
 * ended, then runs if this audit is still the one on screen, once the reader isn't typing in "Check a keyword"
 * (waitWhileTyping), and if the tab is still on its address (readIfStillHere: the page can move on meanwhile); the
 * re-read keeps the answer (hook.kept). Returns whether it waits.
 */
function rereadAfterChecks() {
  if (!checkOfThisAudit()) return false;
  const gen = auditGen;
  const tg = tabGen;
  const stale = () => gen !== auditGen || tg !== tabGen;
  const reread = async () => {
    const tab = currentTab;
    const now = await tabNow(tab);
    if (tab !== currentTab || stale()) return;
    readIfStillHere(now);
  };
  afterChecks = () => {
    if (stale()) return;
    if (!waitWhileTyping(reread, stale)) reread();
  };
  return true;
}

/**
 * Run a check the reader started (the link check, Measure them, the alternates …) as one the re-read once the page
 * has loaded waits for (rereadAfterChecks).
 * @param {Promise<*>} run - the check, running
 */
function whileChecking(run) {
  const p = Promise.resolve(run);
  checksRunning.set(p, auditTicket());
  const done = () => {
    checksRunning.delete(p);
    if (checkOfThisAudit() || !afterChecks) return;
    const next = afterChecks;
    afterChecks = null;
    next();
  };
  p.then(done, done);
  return p;
}

/**
 * The reader is typing in "Check a keyword": the re-read once the page has loaded (readAgainLoaded) would redraw
 * On-page under them. It waits until they leave the box (waitWhileTyping), then runs if this audit is still the one on
 * screen and still waits for its page. Returns whether the re-read waits.
 */
function rereadAfterTyping() {
  const tg = tabGen;
  const gen = auditGen;
  const stale = () => tg !== tabGen || gen !== auditGen || !readAgainWhenLoaded;
  const waits = waitWhileTyping(async () => {
    const tab = currentTab;
    const now = await tabNow(tab);
    if (tab !== currentTab || stale()) return;
    readAgainLoaded(now);
  }, stale, { takesOver: true });
  // The page has loaded: no need to ask it again.
  if (waits) ++loadProbe;
  return waits;
}

/**
 * While the reader is typing in "Check a keyword", a re-read would redraw On-page under them, and a digit typed
 * meanwhile would reach the tab shortcuts. Then `then` runs once they leave the box, unless stale() says by then that
 * it is no longer due; the phrase and its check carry over (loadOnpageAndTechnical). Only while the reader can be
 * typing: the box stays the focused element of a side panel that lost focus to the page (its blur came then), and that
 * panel reads a reload at once. One re-read waits at a time: one already waiting keeps its place unless it is stale,
 * or takesOver (the read of a page that has loaded, rereadAfterTyping: it ends in the same read, rereadIfNewDocument,
 * and ends the wait for the load first). Returns whether it waits.
 * @param {function(): *} then
 * @param {function(): boolean} stale
 * @param {{takesOver?: boolean}} [opts]
 */
function waitWhileTyping(then, stale, { takesOver = false } = {}) {
  const box = $('kw-input');
  if (!box || document.activeElement !== box || !document.hasFocus()) return false;
  const waiting = rereadDeferred?.box === box ? rereadDeferred : null;
  if (waiting && !takesOver && !waiting.stale()) return true;
  rereadDeferred = { box, then, stale };
  if (waiting) return true;
  box.addEventListener('blur', () => {
    const wait = rereadDeferred;
    if (wait?.box !== box) return;
    rereadDeferred = null;
    setTimeout(() => { if (!wait.stale()) wait.then(); }, 0);
  }, { once: true });
  return true;
}

/**
 * Audit a tab the view comes to: the toolbar popup's tab as it opens; the side panel's as it opens, follows its tab
 * (followTabs) or is asked by the toolbar button or the right-click menu. A page that hasn't loaded yet is read now and
 * again once it has (loadOnpageAndTechnical): only that second read is recorded.
 */
function startWithLoadWait(tab) {
  // Only a web page is read (startForTab), so only a web page is waited for. A navigation under way (a pendingUrl)
  // will replace the page now in the tab; else each read says whether its page had loaded.
  waitForLoad(/^https?:/.test(tab?.url || '') && !!tab?.pendingUrl);
  return startForTab(tab);
}

/** Side panel: follow the active tab of this window. */
function followTabs() {
  let timer = null;
  const later = (delay = 400) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;
      // A #fragment (an anchor, a scroll-spy menu) is the same page: don't restart the audit.
      if (tab.id !== currentTab?.id || pageId(tab.url || '') !== pageId(pageUrl)) {
        startWithLoadWait(tab);
      } else if (readAgainWhenLoaded && tabLoads.get(tab.id) === 'complete') {
        // The page on screen was read before it had loaded, and its tab has loaded now.
        readAgainLoaded(tab);
      }
    }, delay);
  };
  // The tabs Chrome has named an address for in onUpdated since the panel began listening.
  const named = new Set();
  chrome.tabs.onActivated.addListener(() => later());
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status) tabLoads.set(tabId, info.status);
    // Chrome names a tab's address in the event only when it differs from the last one it reported for that tab.
    const firstNamed = !!info.url && !named.has(tabId);
    if (info.url) named.add(tabId);
    if (tabId !== currentTab?.id) return;
    // A reload starts loading at the address on screen, so it comes without the address, or with it as the first one
    // Chrome names for the tab (the first reload of a page the panel was opened on). Once Chrome has named one, a
    // loading at the address on screen is a move back to it in the same document (Back after an anchor, a menu that
    // drops the #fragment): no reload. A #fragment is another address: no reload either.
    if (info.status === 'loading' && (!info.url || (firstNamed && info.url === pageUrl))) waitForLoad(true);
    if (info.status === 'complete') later();
    // A new address while the page doesn't reload (a single-page app): give its new view time to render.
    else if (info.url) later(info.status === 'loading' ? 400 : 1200);
  });
}

/**
 * Toolbar popup: it stays on the page it opened on, and it stays open while its tab loads. When a read of that page
 * said it hadn't loaded yet (loadOnpageAndTechnical), the popup reads it again once Chrome says the tab has loaded, or
 * the page says it has (probeLoad): that read is the audit (readAgainLoaded). Any other load starts nothing: a
 * check-again waits for its own reload.
 */
function readAgainOnceLoaded() {
  let timer = null;
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (tabId !== currentTab?.id || info.status !== 'complete' || !readAgainWhenLoaded) return;
    clearTimeout(timer);
    // As the side panel does: give the loaded page's scripts a moment.
    timer = setTimeout(async () => {
      const tab = currentTab;
      const now = await tabNow(tab);
      if (tab !== currentTab || !readAgainWhenLoaded) return;
      readAgainLoaded(now);
    }, 400);
  });
}

function panelAccessNotice() {
  // Said as permissionNotice says its title: a screen-reader user hears why the switch shows no audit.
  announce('Click the Needle button to audit this tab');
  return `<div class="notice"><strong>Click the Needle button to audit this tab</strong>
    <div>The side panel can read a tab after you click Needle's toolbar button on it, or after you allow access to websites.</div>
    <div class="actions"><button type="button" class="primary-btn" data-grant="all-sites" data-retry="panel-retry">Allow access to websites</button></div></div>`;
}

/** What changed since the version the user had, set by the update in background.js. */
let pendingWhatsNew = null;

/** "Needle was updated": once after an update, until "Got it". Returns whether it shows. */
function showWhatsNewIfNeeded() {
  if (document.querySelector('.whats-new')) return true;
  if (!pendingWhatsNew) return false;
  const w = pendingWhatsNew;
  const banner = document.createElement('div');
  banner.className = 'notice whats-new';
  // Only the newest version's lines, folded away: open, the note would hide the verdict (at 200 % zoom
  // it filled the popup). Older versions are in the changelog.
  const newest = w.sections[0];
  banner.innerHTML = `
    <h2>Needle was updated to ${escapeHtml(w.version)}</h2>
    ${newest ? `<details class="sub"><summary>What's new</summary>
      <ul class="plain-list">${newest.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
      ${w.sections.length > 1 ? `<p class="muted">More changed since ${escapeHtml(w.from)}: see the full changelog.</p>` : ''}
    </details>` : ''}
    <div class="actions">
      <button type="button" class="primary-btn" data-whats-new-dismiss>Got it</button>
      <a class="link-btn" href="${escapeHtml(CHANGELOG_URL)}" target="_blank" rel="noopener noreferrer">Full changelog</a>
    </div>`;
  document.querySelector('main').prepend(banner);
  banner.querySelector('[data-whats-new-dismiss]').addEventListener('click', () => {
    banner.remove();
    pendingWhatsNew = null;
    chrome.storage.local.remove('whatsNew').catch(() => {});
    // Someone who updated knows Needle: the welcome note shouldn't come back next time.
    setStatePath('onboardingDismissed', true);
    // The note is gone with the button: put keyboard focus on the active tab (a panel's inset ring
    // would cover its first line), without scrolling.
    document.querySelector('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
  });
  return true;
}

async function showOnboardingIfNeeded() {
  if (popupState.onboardingDismissed || document.querySelector('.onboarding')) return;
  const banner = document.createElement('div');
  banner.className = 'notice onboarding';
  banner.innerHTML = `
    <h2>Welcome to Needle</h2>
    <details class="sub"><summary>What Needle reads, and when</summary><div>Needle reads the page you open it on and, in the side panel, the next pages you open on the same website in that tab. With access to websites on, the side panel also reads each tab you switch to and each page you open in it. Nothing leaves your browser unless you start a check that says so, like the speed test or a keyword lookup.</div></details>
    <div class="actions">
      <button type="button" class="primary-btn" data-onb-dismiss>Got it</button>
      <button type="button" class="link-btn" data-action="open-options">Settings and API keys</button>
    </div>`;
  document.querySelector('main').prepend(banner);
  banner.querySelector('[data-onb-dismiss]').addEventListener('click', () => {
    banner.remove();
    setStatePath('onboardingDismissed', true);
    // As the update note: the pressed button is gone, so focus goes to the active tab.
    document.querySelector('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
  });
}

function restoreInputs() {
  const s = popupState.serp || {};
  ['serp-keyword', 'serp-device', 'serp-mydomain'].forEach((id) => {
    if (s[id] != null && $(id)) $(id).value = s[id];
  });
  const c = popupState.compare || {};
  if (c.selfUrl != null) $('compare-self').value = c.selfUrl;
  if (c.keyword != null) $('compare-keyword').value = c.keyword;
  if (Array.isArray(c.competitorUrls)) {
    c.competitorUrls.forEach((url, i) => {
      const inp = document.querySelector(`.competitor-url[data-idx="${i}"]`);
      if (inp) inp.value = url || '';
    });
    visibleComps = Math.max(1, Math.min(3, Math.max(c.visibleComps || 1, c.competitorUrls.filter(Boolean).length)));
  }
  updateCompSlots();
  const r = popupState.release || {};
  if (r.role === 'live' || r.role === 'staging') $('release-role').value = r.role;
  if (typeof r.host === 'string') $('release-host').value = r.host;
  showReleaseRole();
  if (typeof popupState.urlList?.text === 'string') $('list-urls').value = popupState.urlList.text;
  showCompareMode(popupState.compareMode, { save: false });
}

/** The cost next to each keyword that starts a Google search, for the keyword as it stands: an operator costs 5 times as much. */
function showSerpCosts() {
  document.querySelectorAll('[data-serp-cost]').forEach((el) => { el.textContent = serpCostText($(el.dataset.serpCost)?.value, el.dataset.serpPer); });
}

function attachStatePersistence() {
  ['offpage-location', 'offpage-language'].forEach((id) => {
    $(id).addEventListener('change', () => {
      const host = hostOf(pageUrl);
      if (host) setStatePath(['marketByHost', host], getOffpageSelection());
      // A market change shows that market's saved result, if any. It never bills by itself.
      offpageData.dfs = null;
      offpageData.dfsError = null;
      restoreDfsFromCache({ clearOnMiss: true });
    });
  });
  ['serp-keyword', 'serp-device', 'serp-mydomain'].forEach((id) => {
    const handler = () => setStatePath(`serp.${id}`, $(id).value);
    $(id).addEventListener('input', handler);
    $(id).addEventListener('change', handler);
  });
  // The Google-results market is remembered per site, like the keyword market.
  ['serp-location', 'serp-language'].forEach((id) => {
    $(id).addEventListener('change', () => {
      const host = hostOf(pageUrl);
      if (host) setStatePath(['serpMarketByHost', host], { locationCode: parseInt($('serp-location').value, 10), languageCode: $('serp-language').value });
    });
  });
  $('compare-self').addEventListener('input', () => setStatePath('compare.selfUrl', $('compare-self').value));
  $('compare-keyword').addEventListener('input', () => setStatePath('compare.keyword', $('compare-keyword').value));
  ['serp-keyword', 'compare-keyword'].forEach((id) => $(id).addEventListener('input', showSerpCosts));
  document.querySelectorAll('.competitor-url').forEach((inp) => {
    inp.addEventListener('input', () => {
      setStatePath('compare.competitorUrls', [...document.querySelectorAll('.competitor-url')].map((i) => i.value));
    });
  });
}

// ---------------------------------------------------------------------------
// On-page and technical
// ---------------------------------------------------------------------------

/**
 * Audit the page on screen: read it, ask the server, then run the checks that follow. An audit whose read says the
 * page itself hadn't loaded, or that starts or ends while a navigation will replace the page (provisionalReads, a
 * pendingUrl), is drawn, never recorded: the view reads the page again once it has loaded (readAgainWhenLoaded).
 * @param {boolean} [forceRefresh] - a fresh look: no saved page read or server answer
 * @param {{reason?: string}} [opts] - why it runs, past forceRefresh: 'reread', the view's own read once its tab has
 *   loaded or reloaded (no recheck the reader asked for, unless check-again reloaded the tab); 'moved', a
 *   check-again's reload ended on this address (a fresh look at a new page, no recheck: it says where it moved)
 */
async function loadOnpageAndTechnical(forceRefresh = false, { reason } = {}) {
  const gen = ++auditGen;
  // The view's own read once its page has loaded keeps what the reader asked for on the document on screen, when it
  // reads that same document (onSameDocument). Not after a check-again: it reloaded the page to check it anew.
  const keptDoc = reason === 'reread' && !fixCheckRequested ? lastRead?.doc || null : null;
  const hook = { ticket: auditTicket(), refresh: forceRefresh, reason, kept: keptDoc ? {} : null, sameDoc: false };
  // Refresh means a fresh look at everything, the saved link check and llms.txt answer included. So does the page a
  // check-again's reload ended on: the reader asked to check it as it is now.
  const fresh = forceRefresh || reason === 'moved';
  refreshForced = fresh;
  issuesShown = false; // reading the page again takes the marks off it
  // A report made now must not mix the new page read with the last server check or AI checks.
  technicalData = null;
  renderedData = null;
  geoData = null;
  mainText = null;
  $('export-audit-header').hidden = true;
  const tab = currentTab;
  const url = pageUrl;
  const startedProvisional = provisionalReads;
  let loaded = true;
  techPending = true;
  onAuditStart.run(hook);
  // "No change since your audit just now" is for a Refresh or check-again the reader asked for (onAuditStart gave
  // the check-again its audit), not for the view's own re-read.
  const recheck = forceRefresh && (reason !== 'reread' || fixCheckRequested?.gen === gen);
  const onpagePanel = $('panel-onpage');
  const technicalPanel = $('panel-technical');
  // A refresh keeps the reader where they were: the same cards open, at the same scroll position.
  const keep = forceRefresh ? {
    open: [...onpagePanel.querySelectorAll('details.card[open][id]')].map((d) => d.id),
    main: document.querySelector('main')?.scrollTop || 0,
    win: window.scrollY
  } : null;
  // The view's own re-read can come while the reader types in robots.txt "Try a change": its box stays.
  const keptTry = reason === 'reread' ? robotsTryToKeep() : null;
  // And the keyword typed in On-page meanwhile, with its check if it ran (waitWhileTyping).
  const keptKeyword = reason === 'reread' && $('kw-input')?.value.trim()
    ? { phrase: $('kw-input').value, checked: !!$('kw-result')?.childElementCount } : null;
  // The redraw takes focus from a control in these tabs: the re-read gives it back once each is drawn (giveFocusBack).
  const heldFocus = reason === 'reread' ? focusIn([onpagePanel, technicalPanel, $('panel-ai')]) : null;
  rerender(onpagePanel, loading('Reading the page…'));
  drawTechnical(loading('Checking the server…'), keptTry, { waiting: true });
  rerender($('panel-ai'), loading('Checking AI search access…'));
  const id = pageId(url);
  const onKey = cacheKey('onpage', id);
  const techKey = cacheKey('technical', id);

  // A tab Chrome reports as loading is read anew: only a fresh read says whether the page itself has loaded.
  const onCached = fresh || tab?.status === 'loading' || provisionalReads ? null : await getCache(onKey);
  const techCached = fresh ? null : await getCache(techKey);
  if (gen !== auditGen) return;

  const opPromise = onCached
    ? Promise.resolve({ data: onCached.data, age: onCached.age, cached: true })
    : safeSendTabMessage(tab.id, { type: 'ANALYZE_ONPAGE' }).then((data) => ({ data, age: 0 })).catch((e) => ({ error: e.message, noAccess: !!e.noAccess }));
  const techPromise = techCached
    ? Promise.resolve({ data: techCached.data, age: techCached.age, cached: true })
    : crossSiteFetcher().then((crossFetcher) => analyzeTechnical(url, pageFetcher(tab.id), { crossFetcher, keepHtml: true })).then((data) => ({ data, age: 0 })).catch((e) => ({ error: e.message }));

  // The on-page panel renders as soon as the page is read; the server check fills in after.
  const op = await opPromise;
  if (gen !== auditGen) return;
  if (op.data && !isHtmlDocument(op.data.contentType)) {
    // A text file, XML or image: an audit would only list false alarms.
    onpageData = null;
    techPending = false;
    const notice = notHtmlNotice(op.data.contentType, url);
    rerender(onpagePanel, notice);
    rerender(technicalPanel, notice);
    rerender($('panel-ai'), notice);
    resetVitals(false, 'Needs an HTML page.');
    announce("This isn't an HTML page");
    return;
  }
  if (op.error || !op.data) {
    onpageData = null;
    lastRead = null;
    const noAccess = !!op.noAccess;
    if (IS_PANEL && noAccess) {
      rerender(onpagePanel, panelAccessNotice());
      rerender(technicalPanel, '');
      rerender($('panel-ai'), '');
      return;
    }
    rerender($('panel-ai'), '<p class="muted">The AI checks need the page itself; see the On-page tab.</p>');
    rerender(onpagePanel, errorBox('Needle could not read this page', op.error || 'No answer from the page.',
      `<button type="button" class="primary-btn" data-refresh="onpage">Try again</button>`));
  } else {
    onpageData = op.data;
    onpageAge = op.age;
    // The page says whether it had loaded when it was read (a saved read had). One that hadn't is read again once it
    // has; one that had ends the wait, unless a navigation will replace it.
    loaded = !op.data.readyState || op.data.readyState === 'complete';
    lastRead = { doc: op.data.doc, loaded };
    hook.sameDoc = !!keptDoc && !op.cached && op.data.doc === keptDoc;
    if (!loaded) { if (!readAgainWhenLoaded) waitForLoad(true, { navigating: false }); }
    else if (readAgainWhenLoaded && !provisionalReads) waitForLoad(false);
    // A provisional read (the view will read the page again once it has loaded) is never saved: an audit later, after
    // the reader left the tab and came back, would take the half-loaded page from the cache and record it. The page as
    // read, without what a re-read of the same document puts back in it (onSameDocument).
    if (!op.cached && loaded && !startedProvisional && !provisionalReads) setCache(onKey, hook.sameDoc ? structuredClone(op.data) : op.data);
    if (hook.sameDoc) onSameDocument.run(hook);
    applyImageRules(onpageData.images, imageRules);
    rerender(onpagePanel, renderOnpage(onpageData, onpageAge));
    attachOnpageHandlers();
    afterOnpage.run(hook);
    // Most findings and the page's own verdict need only the page: show them now, so the
    // cards below don't jump when the server check arrives.
    renderVerdict();
    renderExternalTools();
    // The page's <html lang> picks the language in multilingual markets (fr-BE → French).
    applyMarket();
    if (keep) {
      keep.open.forEach((id) => { if ($(id)) $(id).open = true; });
      const main = document.querySelector('main');
      if (main) main.scrollTop = keep.main;
      window.scrollTo(0, keep.win);
    }
    if (keptKeyword && $('kw-input')) {
      $('kw-input').value = keptKeyword.phrase;
      // Checked again on the loaded page, without a word: the audit says its own sentence.
      if (keptKeyword.checked) checkKeyword({ quiet: true });
    }
  }
  giveFocusBack(heldFocus, onpagePanel);

  const tech = await techPromise;
  if (gen !== auditGen) return;
  // The server HTML as a crawler without JavaScript reads it (X1): read once, after the On-page tab has
  // been drawn, and saved with the server check. The HTML itself is never saved.
  if (typeof tech.data?.html === 'string') {
    const { html } = tech.data;
    delete tech.data.html;
    if (tech.data.raw) {
      await afterPaint();
      if (gen !== auditGen) return;
      tech.data.raw.view = timedServerView(html, tech.data);
    }
  }
  techPending = false;
  if (tech.error) {
    technicalData = null;
    // When the page itself can't be read, the On-page tab already says why (one alert, not two).
    // With the page read, "Page analysed" below says the failure in its one sentence.
    rerender(technicalPanel, onpageData
      ? errorBox('The server check failed', tech.error, `<button type="button" class="primary-btn" data-refresh="onpage">Try again</button>`, { announce: false })
      : '<p class="muted">The server check needs the page too; see the On-page tab.</p>');
  } else {
    technicalData = tech.data;
    technicalAge = tech.age;
    // A failed page fetch is not a result worth keeping.
    if (!tech.cached && tech.data.status) setCache(techKey, tech.data);
    drawTechnical(renderTechnical(technicalData, technicalAge), keptTry);
  }
  afterTechnical.run(hook);
  // After the robots.txt tester put its own focus back (afterTechnical).
  giveFocusBack(heldFocus, technicalPanel);

  if (onpageData) {
    renderVerdict();
    // The report button appears once every check has answered, so a report is never half done.
    // An analyser that throws on a page Needle didn't foresee must not leave the AI tab on
    // "Checking AI search access…" for good: it says so, with a way to try again.
    const geoDone = loadGEO(gen).catch((e) => {
      if (gen === auditGen) rerender($('panel-ai'), errorBox('The AI checks failed on this page', e?.message || '', `<button type="button" class="primary-btn" data-refresh="onpage">Try again</button>`));
    }).finally(() => {
      if (gen !== auditGen) return;
      $('export-audit-header').hidden = false;
      giveFocusBack(heldFocus, $('panel-ai'));
    });
    const verdict = computeIndexability(onpageData, technicalData);
    const health = computeHealthScore(onpageData, technicalData, snippetPx());
    // The audit's record holds no check run on a click: its score is the page's without the sizes Measure them got.
    const recorded = carriedSizes.size ? computeHealthScore(pageWithoutCarriedSizes(), technicalData, snippetPx()) : health;
    // One sentence once the server check is in: the verdict and the score, as the screen shows them. The page a
    // check-again's reload ended on says where it moved in the same sentence, so neither cuts the other off.
    announce(`Page analysed: ${verdict.verdict}, score ${health.score}${tech.error ? '. The server check failed' : ''}${reason === 'moved' ? `. ${movedSentence(url)}` : ''}`);
    // Without a server answer the score is incomplete and the headers are unknown: that is no change
    // to record ("X-Robots-Tag: noindex → (empty)"), and no score for the history.
    const serverAnswered = !!technicalData?.status;
    // The tab can move on while an audit runs (a redirect or a refresh after the load, a script): its read is then
    // no audit of this address, and neither History nor the snapshots file it here.
    const now = await tabNow(tab);
    if (gen !== auditGen) return;
    if (now && !samePage(now.url, url)) {
      // The toolbar popup doesn't follow its tab: a check-again whose reload moved on only now (a redirect that was
      // still on its way) audits the new address, as checkAgainAfterFix does when it sees the move at once.
      if (!IS_PANEL && fixCheckRequested?.gen === gen) { startForTab(now, { reason: 'moved' }); return; }
      titleLinkSame = { unchecked: 'other-page' };
      renderTitleLink();
      renderFindings();
      return;
    }
    // A navigation under way will replace the page read: it is read again once that has landed and loaded.
    if (now?.pendingUrl && !provisionalReads) waitForLoad(true);
    // A read of a page that hadn't loaded, or one a navigation replaces, is provisional: History and the snapshots
    // file the read made once the page has loaded.
    const provisional = startedProvisional || provisionalReads || !loaded;
    if (!provisional) saveToHistory(pageId(withoutTracking(url)), onpageData.title || '', verdict.level, serverAnswered ? recorded?.score ?? null : null);
    if (serverAnswered) fixTrackerReady = showChanges(recorded?.score ?? null, gen, geoDone, { recheck, provisional });
  }
}

/**
 * Where keyboard focus is inside one of these tab panels (not on the panel itself), for giveFocusBack; else null.
 * @param {(HTMLElement|null)[]} panels
 */
function focusIn(panels) {
  const el = document.activeElement;
  const panel = el && panels.find((p) => p && p !== el && p.contains(el));
  return panel ? { panel, el, id: el.id || '' } : null;
}

/**
 * After panel is drawn again: when the redraw took focus from the control in it (focusIn), focus that control again
 * if it is drawn again (the same id), else the panel, as Refresh keeps focus in the panel. Never when the control
 * stayed or the reader has put focus somewhere since.
 * @param {{panel: HTMLElement, el: HTMLElement, id: string}|null} held
 * @param {HTMLElement|null} panel
 */
function giveFocusBack(held, panel) {
  if (!held || !panel || held.panel !== panel || held.el.isConnected) return;
  if (document.activeElement && document.activeElement !== document.body) return;
  const again = held.id ? $(held.id) : null;
  if (again && panel.contains(again)) again.focus({ preventScroll: true });
  // A control inside a fold that is closed now can't take focus.
  if (document.activeElement !== again) panel.focus({ preventScroll: true });
}

/** The audit's tab as Chrome has it now, to see whether it is still on the audit's address (samePage), or null for a
 *  tab that is gone: that counts as still there, as an address Chrome doesn't give does (the page read fails then). */
async function tabNow(tab) {
  return tab ? chrome.tabs.get(tab.id).catch(() => null) : null;
}

/** Snippet widths of the page's title and description; the score, the findings and the report use them. */
const snippetPx = () => ({
  titlePx: pixelWidth(onpageData?.title || '', SNIPPET.titleFont),
  descPx: pixelWidth(onpageData?.description || '', SNIPPET.descFont)
});

// The Show/Hide on page toggles say their state in their label only. With aria-pressed as well, a
// screen reader said "Hide on page, toggle button, pressed": the same state twice.
const shownOnPage = (btn) => btn?.textContent === 'Hide on page';
function setPageToggle(btn, on, offLabel = 'Show on page') {
  if (!btn) return;
  btn.removeAttribute('aria-pressed');
  btn.textContent = on ? 'Hide on page' : offLabel;
}

let showAllFindings = false;
// Fix this first's filter (X2): all, self ("What I can fix myself") or quick ("Quick wins"). Kept while the
// card redraws (the link check, the AI checks), back to all on another page (startForTab), and never saved:
// a forgotten filter could hide a critical finding.
let findingsFilter = 'all';
/** The findings as the filter shows them: what the list, "Show all on page" and its skip button act on. */
const filteredFindings = () => filterFindings(currentFindings, findingsFilter);
// Whether marks are on the page: "all" from "Show all on page", "one" from one finding's "Show N on page",
// "crawler" from the crawler card's "Show N on page" (crawlerShown says which), false for none. Kept here, not read from the button: Fix this first can redraw while the page answers,
// and the new button must still say "Hide on page".
let issuesShown = false;
function setIssuesButton() {
  setPageToggle($('toggle-issues'), issuesShown, 'Show all on page');
  setCrawlerToggles();
}

/** What collectFindings reads: the audit's data as it stands. Fix this first, the copies and the report
 *  all take their findings from one list (currentFindings), built from these. */
function findingInputs(now = new Date()) {
  // Today's date: Bing's Copilot rules change on set days.
  return { onpage: onpageData, tech: technicalData, geo: geoData, rendered: renderedData, imageRules, hreflangCluster, ...snippetPx(), now,
    release: releaseCheck, titleLink: titleLinkModel(), homeSignals: homeSignalsNow(), missingPage };
}

/** "Fix this first": every problem from every check, most important first. */
function renderFindings() {
  const slot = $('findings-slot');
  if (!slot || !onpageData) return;
  const leftOutBefore = currentFindings.leftOut?.length || 0;
  currentFindings = collectFindings(findingInputs());
  const f = currentFindings;
  // A noindex header arrives with the server check, after the first list: announce the shorter list.
  if (f.leftOut?.length && f.leftOut.length !== leftOutBefore) {
    clearTimeout(leftOutAnnounceTimer);
    const n = f.leftOut.length;
    // Said for this audit only: after Refresh or another tab it would cut off the next audit's own sentence.
    const ticket = auditTicket();
    leftOutAnnounceTimer = setTimeout(() => { if (!ticket.stale) announce(`${plural(n, 'finding')} left out while the page is noindex`); }, 1500);
  }
  const open = $('findings-card') ? $('findings-card').open : true;
  // Re-renders (AI checks, link check, image sizes) keep what the reader opened and focused.
  const openWhy = new Set([...slot.querySelectorAll('details.sub[open]')].map((d) => d.dataset.fid));
  // "Copy prompt" only where the prompt has the data it needs (X20).
  const prompts = new Set(f.filter((x) => canPrompt(x, onpageData)).map((x) => x.id));
  rerender(slot, findingsCardHtml({ findings: f, open, showAll: showAllFindings, openWhy, issuesShown, filter: findingsFilter, prompts,
    tracker: { ...(fixTracker || { state: 'none' }), note: fixCheckNote, busy: fixCheckBusy() } }));
}

/** Press a Fix this first filter: draw the card again (focus stays on the button), say the line under it
 *  that matters (what it hides, or that nothing is left), and move "Show all on page"'s marks to the new
 *  list. One finding's marks stay as they are: a filter never marks what the reader didn't ask to see. */
async function setFindingsFilter(value) {
  findingsFilter = value;
  renderFindings();
  const note = filterNote(currentFindings, findingsFilter);
  if (note) announce(note);
  // The crawler card's marks are not findings: a filter leaves them, and the card's own button, as they are.
  if (!issuesShown || issuesShown === 'crawler') return;
  const list = filteredFindings();
  // With no place on the page, the list has no "Show all on page" button to take the marks off: take them off now.
  const on = list.some((x) => x.targets?.length);
  if (on && issuesShown === 'one') return;
  if (!on) issuesShown = false;
  if (!(await showIssuesOnPage(list, on)) && on) { issuesShown = false; setIssuesButton(); }
}

/** Mark findings on the page: all of them, or one finding's elements. Resolves false when the page didn't answer. */
async function showIssuesOnPage(findings, on = true) {
  try {
    if (!on) {
      await safeSendTabMessage(currentTab.id, { type: 'UNHIGHLIGHT_ISSUES' });
      return true;
    }
    const items = findings.flatMap((x) => (x.targets || []).map((target) => ({ target, label: x.title.replace(/^\d+ /, ''), severity: x.severity })));
    const res = await safeSendTabMessage(currentTab.id, { type: 'HIGHLIGHT_ISSUES', items });
    const parts = [`${res.shown} marked on the page`];
    if (res.hidden) parts.push(`${res.hidden} hidden`);
    if (res.missing) parts.push(`${res.missing} not found (refresh?)`);
    showToast(parts.join(', '));
    return true;
  } catch (e) {
    showToast(e.message);
    return false;
  }
}

/** The same-title check as it stands: showChanges' answer, or what it waits for. */
function sameTitleNow() {
  if (titleLinkSame) return titleLinkSame;
  if (techPending) return { unchecked: 'waiting' };
  return technicalData?.status ? { unchecked: 'reading' } : { unchecked: 'failed' };
}

/** "Title in Google" for the block, Fix this first and the report; null without a page or a title. */
function titleLinkModel() {
  return onpageData ? titleRewriteRisk({ onpage: onpageData, sameTitle: sameTitleNow() }) : null;
}

/** Draw "Title in Google" under the preview. It opens itself when it newly holds a finding, and keeps what the reader opened. */
function renderTitleLink() {
  const slot = $('title-link-slot');
  if (!slot) return;
  const model = titleLinkModel();
  const prev = $('title-link');
  const finding = !!model?.causes.some((c) => c.finding);
  const open = prev ? prev.open || (finding && prev.dataset.finding !== '1') : finding;
  rerender(slot, titleLinkHtml(model, { open, sameOpen: !!$('title-link-same')?.open, externalIcon: ICON.external }));
}

/** The home page's signals: what "Check the home page" read, or this page's own when it is the home page; else null. */
function homeSignalsNow(d = onpageData) {
  if (homeCheck?.state === 'done') return homeCheck.signals;
  return d && isHomePage(d.url) ? homeFromPage(d, technicalData) : null;
}

/** The site name and favicon (the home page's once known), for the Google preview and the fold under "Title in Google". */
function siteNow(d = onpageData) {
  return siteModel({ onpage: d, home: homeSignalsNow(d), robotsTxt: technicalData?.robotsTxt || null, mayLoad: canPreview, failed: faviconFailed, now: new Date() });
}

/** Draw "Site name and favicon" under "Title in Google". It opens itself when it newly holds a finding, and keeps what the reader opened. */
function renderSiteBlock() {
  const slot = $('site-block-slot');
  if (!slot) return;
  const m = siteNow();
  const prev = $('site-block');
  const finding = homeProblems(m?.issues) > 0;
  const open = prev ? prev.open || (finding && prev.dataset.finding !== '1') : finding;
  // Until the server check answers, the button waits: the result needs its robots.txt and X-Robots-Tag.
  rerender(slot, siteBlockHtml(m, { open, localNote: LOCAL_NOT_LOADED, externalIcon: ICON.external, check: homeCheck || { state: techPending ? 'waiting' : 'idle' } }));
}

/** The favicon's size as Chrome draws it: an image the popup loads without a referrer; null when it doesn't load within 10 s. */
function measureFavicon(href) {
  return new Promise((resolve) => {
    const img = new Image();
    let timer = 0;
    const done = (size) => { clearTimeout(timer); img.onload = img.onerror = null; resolve(size); };
    timer = setTimeout(() => done(null), 10000);
    img.referrerPolicy = 'no-referrer';
    img.onload = () => done({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => done(null);
    img.src = href;
  });
}

/**
 * "Check the home page": read the home page from the tab (one request, without cookies), then its favicon's
 * headers, then draw the favicon once to measure it. On the home page itself only the favicon is left to
 * check. Only on the reader's click, once the server check has answered (its robots.txt and X-Robots-Tag
 * decide the result, so the headline it says is the one that stays); an answer for an audit that is over
 * is dropped.
 */
async function checkHomePage() {
  const btn = $('home-check');
  if (!onpageData || !currentTab || techPending || btn?.getAttribute('aria-disabled') === 'true') return;
  const ticket = auditTicket();
  const page = onpageData;
  homeCheck = { state: 'loading' };
  renderSiteBlock();
  const fetcher = pageFetcher(currentTab.id);
  let signals;
  try {
    const home = isHomePage(page.url) ? homeFromPage(page, technicalData) : await readHomePage(fetcher, page.url);
    if (ticket.stale) return;
    signals = await faviconFacts(home, { fetcher, pageUrl: page.url, mayLoad: canPreview, measure: measureFavicon, stale: () => ticket.stale });
  } catch (e) {
    if (ticket.stale) return;
    homeCheck = { state: 'error', title: 'Needle could not read the home page', detail: e?.message || '' };
    renderSiteBlock();
    announce(homeCheck.title);
    return;
  }
  if (ticket.stale) return;
  homeCheck = { state: 'done', signals };
  const m = siteNow();
  rerender($('g-site'), serpSiteHtml(m));
  renderSiteBlock();
  renderFindings();
  announce(homeHeadline(m.issues).text);
}

/** Compare with the last audit of this page on this device (its address without tracking parameters) and show
 *  what changed, as soon as the server check is in: the snapshot is written then, so a popup closed early still
 *  records it. The fix tracker (X3) holds its place meanwhile and records this audit's findings once the page
 *  after JavaScript and the AI checks are in
 *  (checksDone): from the same read when nothing moved (one read and one write per audit, as before), else in
 *  a second short write. The Web Lock is never held while it waits. recheck: a Refresh or a check-again the reader
 *  asked for. provisional: a read made while the view will read its tab again once it has loaded, compared and
 *  drawn but never written (the read once the tab has loaded is the audit). loadOnpageAndTechnical calls it only
 *  while the tab is on pageUrl. */
async function showChanges(score, gen = auditGen, checksDone = Promise.resolve(), { recheck = false, provisional = false } = {}) {
  if (!$('changes-slot') || !onpageData || pageRecordedGen === gen) return;
  pageRecordedGen = gen;
  // The page without tracking parameters, as History keys it: an ad or campaign click is the same page.
  const id = snapshotKey(pageUrl);
  const snap = snapshotOf(onpageData, technicalData?.status ? technicalData : null, score);
  const now = Date.now();
  const rendered = renderedDone;
  const cleared = historyClears;
  // Title in Google counts the other pages with this title from the same read: the store (up to 4 MB) is
  // read once per audit. It gets the address as opened: a 1.0.3 key of this page, cut short inside a
  // parameter's name, is told apart as this page only by that address starting with it.
  const page = { url: pageId(pageUrl), title: onpageData.title, canonical: onpageData.canonical || canonicalFromLinkHeader(technicalData?.headers?.link || ''), now };
  let same = null;
  let res = null;
  let pending = false;
  try {
    res = await withStoreLock('snapshots', async () => {
      const { snapshots: stored = {} } = await chrome.storage.local.get('snapshots');
      // 1.0.3 kept a page under the address as opened: read that entry once, as this page's (or drop it when the
      // page has its own).
      const snapshots = adoptOldKey(stored, id, pageId(pageUrl));
      same = sameTitlePages(snapshots, page);
      pending = hasFindingsRecord(snapshots, id);
      const r = recordSnapshot(snapshots, id, snap, now);
      if (!provisional) await chrome.storage.local.set({ snapshots: r.store });
      return r;
    });
  } catch (e) {
    // A full or broken store: no changes to show, and the same-title row says it couldn't read them.
    console.error('[Needle snapshots]', e);
  }
  if (gen !== auditGen) return;
  titleLinkSame = same || { unchecked: 'unreadable' };
  // The tracker holds its place while the checks run, where there is an audit to compare with.
  fixTracker = res && pending ? { state: 'pending' } : null;
  renderTitleLink();
  renderFindings();
  drawChanges(res);
  if (!res) return;
  await settledOrLimit([rendered, checksDone], FIX_RECORD_WAIT_MS);
  if (gen !== auditGen || cleared !== historyClears) return;
  const key = snapText(id);
  const run = findingsRun(now);
  let rec = recordFindings({ [key]: res.store[key] }, id, run, now, { lastAt: res.lastAt });
  if (rec.changed && !provisional) {
    try {
      rec = await withStoreLock('snapshots', async () => {
        // An audit that is over, or a history cleared meanwhile, records nothing; another view may have
        // written meanwhile: read again.
        if (gen !== auditGen || cleared !== historyClears) return null;
        const { snapshots = {} } = await chrome.storage.local.get('snapshots');
        const r = recordFindings(snapshots, id, run, now, { lastAt: res.lastAt });
        if (r.changed) await chrome.storage.local.set({ snapshots: r.store });
        return r;
      });
    } catch (e) {
      console.error('[Needle snapshots]', e);
      rec = null;
    }
  }
  if (gen !== auditGen || cleared !== historyClears) return;
  fixTracker = rec?.tracker ? { state: 'ready', model: rec.tracker, recheck } : null;
  renderFindings();
  // The audit of the page "I've fixed it, check again" reloaded.
  if (fixCheckRequested?.gen === gen) tellFixTracker(gen);
}

/** "Changed since your audit …": what changed in the fields the snapshot keeps, or nothing. */
function drawChanges(res) {
  const slot = $('changes-slot');
  if (!slot || !res?.changes.length) return;
  const fmt = (v) => (v === '' || v == null ? '(empty)' : String(v));
  rerender(slot, `<details class="card collapsible" open>
    <summary><h2 class="card-title">Changed since your audit ${escapeHtml(timeAgo(res.since))}</h2> ${tag(plural(res.changes.length, 'change'), 'info')}</summary>
    <div class="card-body"><table class="data-table"><thead><tr><th scope="col">What</th><th scope="col">Before</th><th scope="col">Now</th></tr></thead><tbody>
      ${res.changes.map((c) => `<tr><th scope="row">${escapeHtml(c.label)}</th><td>${escapeHtml(fmt(c.before))}</td><td>${escapeHtml(fmt(c.after))}</td></tr>`).join('')}
    </tbody></table><p class="muted">Compared with your previous audit of this page in this browser.</p></div>
  </details>`);
}

// ---------------------------------------------------------------------------
// The fix tracker (X3): what got fixed since the last audit, and "I've fixed it, check again"
// ---------------------------------------------------------------------------

// The record waits this long at most for the page after JavaScript and the AI checks.
const FIX_RECORD_WAIT_MS = 30000;
// The line is told this long after the record, so "Page analysed" (said when the server check is in) is heard first.
const FIX_TELL_MS = 2500;
// A check-again whose audit never started (the side panel didn't read the reloaded tab) waits no longer than this.
const FIX_CHECK_LIMIT_MS = 90000;
const FIX_CHECK_NOTES = {
  failed: "Needle couldn't reload the tab. Reload it yourself, then press Refresh.",
  'not-reloaded': "The page wasn't reloaded. Reload it yourself, then press Refresh.",
  timeout: "The page hasn't finished loading. When it has, press Refresh."
};

/** Resolves when every promise has settled, or after ms. */
function settledOrLimit(promises, ms) {
  let timer;
  return Promise.race([Promise.allSettled(promises), new Promise((r) => { timer = setTimeout(r, ms); })]).finally(() => clearTimeout(timer));
}

/** This audit's findings as the tracker records them: IDs and counts of the checks that ran, made without the
 *  checks that run on a click, with what the server check and the AI checks read (lib/changes.js runOf). */
function findingsRun(now) {
  const ran = ['page', ...(renderedData ? ['rendered'] : []), ...(geoData ? ['ai'] : [])];
  const r = imageRules;
  return runOf(collectFindings(withoutClickChecks(findingInputs())), { at: now, ran, cfg: `${r.maxKB}|${r.width}x${r.height}|${r.mode}`,
    nv: chrome.runtime.getManifest().version, tech: technicalData, geo: geoData });
}

/** After a check-again: focus to the line when the redraw left focus nowhere, else say it. Never both. Without
 *  an earlier audit there is no line: "Page analysed" said it all. */
function tellFixTracker(gen) {
  fixCheckRequested = null;
  clearTimeout(fixCheckTimer);
  if (!fixTracker) return;
  setTimeout(() => {
    if (gen !== auditGen || fixTracker?.state !== 'ready') return;
    const summary = $('fix-tracker-summary');
    const lost = !document.activeElement || document.activeElement === document.body || document.activeElement === $('panel-onpage');
    if (summary && lost && $('findings-card')?.open && !$('panel-onpage').hidden && !document.body.classList.contains('history-open')) summary.focus();
    else announce(trackerLine(fixTracker.model, { listEmpty: !currentFindings.length, recheck: fixTracker.recheck }));
  }, FIX_TELL_MS);
}

/** Wait for the audit of the reloaded page: the next Refresh-like audit to start is it (onAuditStart). */
function awaitFixCheckAudit() {
  fixCheckRequested = { gen: null };
  clearTimeout(fixCheckTimer);
  fixCheckTimer = setTimeout(() => { fixCheckRequested = null; }, FIX_CHECK_LIMIT_MS);
}

/** "I've fixed it, check again": reload the tab past the browser cache, then audit it as Refresh does. */
async function checkAgainAfterFix(btn) {
  if (!currentTab || fixCheckBusy()) return;
  const tab = currentTab;
  const url = pageUrl;
  // The reload ends the audit on screen: a check still running for it drops its answer (an in-tab request dies with
  // the page, and that failure is no answer of the site's). The check's own ticket comes after, so a Refresh or
  // another tab meanwhile still ends it; its button is busy while that ticket is current.
  ++auditGen;
  const ticket = auditTicket();
  fixCheckTicket = ticket;
  setBusy(btn, true);
  fixCheckNote = '';
  // A check-again before this one says nothing now: this one's audit will.
  fixCheckRequested = null;
  clearTimeout(fixCheckTimer);
  // The toolbar popup opened while its page was loading waits for that load no more (readAgainOnceLoaded): the
  // check's reload is the page's next load, and its audit the page's audit.
  if (!IS_PANEL) waitForLoad(false);
  renderFindings(); // busy, and without the last note
  announce('Reloading the page to check it again');
  let result;
  try {
    // The page is asked too: a frame that keeps loading keeps Chrome from saying the tab has loaded.
    result = await waitForTabLoad(chrome.tabs, tab.id, () => safeSendTabMessage(tab.id, { type: 'READY_STATE' }));
  } catch {
    result = 'failed';
  }
  // The wait is over for this press only: a newer one keeps its busy state.
  if (fixCheckTicket === ticket) fixCheckTicket = null;
  // Refresh or another tab took over meanwhile: only the button is ours to put back. That audit isn't the
  // check's, so it says nothing of it.
  if (ticket.stale) { renderFindings(); return; }
  if (result === 'complete') {
    // The redraw removes the button: keep keyboard focus in the panel (it is not replaced), as Refresh does.
    if (document.activeElement?.id === 'fix-check-again') $('panel-onpage').focus();
    // The side panel audits a reloaded tab itself (followTabs; while a frame keeps the tab loading, probeLoad once the
    // page says it has loaded): one audit, not two. A reload that ended on another address is a new page there, as
    // any page the tab moves on to.
    if (IS_PANEL) {
      setBusy($('fix-check-again'), false);
      awaitFixCheckAudit();
      return;
    }
    await new Promise((r) => setTimeout(r, 400));
    if (ticket.stale) return;
    // The reload can end on another address (a redirect, an instant refresh, a script): that is another page.
    // The popup audits it as a new one, as the side panel does when its tab moves on, and says why ('moved').
    const now = await tabNow(tab);
    if (ticket.stale) return;
    if (now && !samePage(now.url, url)) {
      startForTab(now, { reason: 'moved' });
      return;
    }
    awaitFixCheckAudit();
    loadOnpageAndTechnical(true);
    return;
  }
  // No reload, or not loaded yet: no audit, so never "checked as it is now".
  fixCheckNote = FIX_CHECK_NOTES[result];
  renderFindings();
  announce(fixCheckNote);
}
onAction('fix-check-again', (btn) => checkAgainAfterFix(btn));
/** The tracker's comparison for the copies and the report, or null. */
const fixTrackerModel = () => (fixTracker?.state === 'ready' ? fixTracker.model : null);

// The best answer the server check can give: a 200 for this address, with a canonical to itself.
// Its real answer can't make a score check better than that.
const bestServerAnswer = (url) => ({ status: 200, finalUrl: url, headers: { link: `<${url}>; rel="canonical"` } });

function renderVerdict() {
  const slot = $('verdict-slot');
  if (!slot || !onpageData) return;
  const verdict = computeIndexability(onpageData, techPending ? { pending: true } : technicalData);
  const health = computeHealthScore(onpageData, technicalData, snippetPx());
  // While the server check runs, each check is also scored with the best answer. A check that fails
  // even then is missing already (no viewport fails Technical basics). One that passes then, but not
  // without an answer, waits for the server check.
  const best = techPending ? computeHealthScore(onpageData, bestServerAnswer(onpageData.url), snippetPx()) : health;
  const bestScore = new Map(best.checks.map((c) => [c.label, c.score]));
  const waiting = health.checks.filter((c) => c.score < 1 && bestScore.get(c.label) === 1).map((c) => c.label);
  const failing = best.checks.filter((c) => c.score < 1);
  const hasIssues = verdict.issues.length && verdict.issues[0].msg !== 'All checks passed';
  const sym = verdict.level === 'good' ? '✓' : verdict.level === 'warn' ? '!' : verdict.level === 'pending' ? '…' : '✗';
  const scoreOpen = !!slot.querySelector('.score-details')?.open;
  rerender(slot, `
    <div class="verdict verdict-${verdict.level}">
      <div class="verdict-head">
        <span class="verdict-sym" aria-hidden="true">${sym}</span>
        <h2 class="verdict-title">${escapeHtml(verdict.verdict)}</h2>
        <span class="health" title="A checklist score for this page, not a ranking prediction">${techPending ? '<span class="muted">Score <span aria-hidden="true">…</span><span class="visually-hidden">after the server check</span></span>' : `Score ${health.score}<span class="muted">/100</span>`}</span>
      </div>
      ${hasIssues ? `<ul class="verdict-reasons">${verdict.issues.map((iss) => `<li>${escapeHtml(iss.msg)}${iss.hint ? `<div class="hint">${escapeHtml(iss.hint)}</div>` : ''}</li>`).join('')}</ul>` : ''}
      ${failing.length || waiting.length ? `<details class="score-details"${scoreOpen ? ' open' : ''}><summary id="score-summary">${failing.length ? `What the score is missing (${failing.length})` : 'What the score is waiting for'}</summary>
        <p class="muted">A checklist score for this page, not a ranking prediction.</p>
        <ul class="plain-list">${failing.map((c) => `<li>${escapeHtml(c.label)}: ${Math.round(c.score * 100)}%</li>`).join('')}${waiting.length ? `<li class="muted">${escapeHtml(new Intl.ListFormat('en-GB').format(waiting))}: waiting for the server check</li>` : ''}</ul>
      </details>` : ''}
    </div>`);
  renderFindings();
}

/** Resolves once the browser has drawn what is on screen now: after a frame, then a task. A hidden page
 *  gets no frames, so a timer stands in after 100 ms. */
function afterPaint() {
  return new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => setTimeout(go, 0));
    setTimeout(go, 100);
  });
}

/** The crawler view of the server HTML (lib/crawler-view.js), with how long the parse took. */
function timedServerView(html, tech) {
  const t0 = performance.now();
  const view = serverView(html, tech.finalUrl, { truncated: !!tech.raw.truncated });
  if (view) view.parseMs = Math.round(performance.now() - t0);
  return view;
}

// What the crawler card lists, and whose marks its "Show N on page" put on the page ("headings", "links"
// or null). The marks are Fix this first's overlay (issuesShown): its Hide on page and Esc take them off.
let crawlerParts = null;
let crawlerShown = null;

/** "What crawlers without JavaScript get" (X1), in the Technical tab. */
function renderCrawlerView() {
  const slot = $('rendering-slot');
  if (!slot || !technicalData?.raw) return;
  if (!renderedData) {
    crawlerParts = null;
    rerender(slot, '<p class="muted">Needle could not compare the server HTML with the page after JavaScript. Refresh to try again.</p>');
    return;
  }
  const model = crawlerModel({ tech: technicalData, rendered: renderedData, onpage: onpageData });
  crawlerParts = model.parts;
  rerender(slot, crawlerViewHtml(model, { externalIcon: ICON.external, shown: issuesShown ? crawlerShown : null }));
}

/** The crawler card's two toggles say whether their own marks are on the page. */
function setCrawlerToggles() {
  if (!issuesShown) crawlerShown = null;
  for (const kind of ['headings', 'links']) {
    const n = crawlerParts?.[kind]?.added.length || 0;
    setPageToggle($(`cv-show-${kind}`), issuesShown && crawlerShown === kind, crawlerShowLabel(n));
  }
}

/** Mark the headings or links only after JavaScript on the page, or take the marks off again (the review's m5). */
async function toggleCrawlerMarks(kind) {
  const on = !(issuesShown && crawlerShown === kind);
  issuesShown = on && 'crawler';
  crawlerShown = on ? kind : null;
  setIssuesButton();
  const marks = [{ title: 'Only after JavaScript', severity: 'low', targets: crawlerTargets(crawlerParts, kind) }];
  if (!(await showIssuesOnPage(marks, on)) && on) { issuesShown = false; setIssuesButton(); }
}
onAction('cv-show-headings', () => toggleCrawlerMarks('headings'));
onAction('cv-show-links', () => toggleCrawlerMarks('links'));

async function loadRendered(gen = auditGen) {
  if (!technicalData?.raw) return;
  let rendered = null;
  try {
    rendered = await safeSendTabMessage(currentTab.id, { type: 'GET_RENDERED' });
  } catch {}
  if (gen !== auditGen) return;
  renderedData = rendered;
  renderCrawlerView();
  renderFindings();
  // ChatGPT search's and Perplexity's JavaScript rows read the page after JavaScript too.
  if (geoData) renderAiProducts(gen, undefined, { onlyIfChanged: true });
}

// ---------------------------------------------------------------------------
// GEO (AI search readiness)
// ---------------------------------------------------------------------------

/** The page's path and query, as robots.txt reads it. */
const robotsPath = () => { try { const u = new URL(withoutTracking(pageUrl)); return u.pathname + u.search; } catch { return '/'; } };

/**
 * "Can AI products use this page?" (lib/ai-verdict.js), into its own slot so it can be drawn again
 * alone. The report prints what was drawn (geoData.verdicts). It announces its title and counts after
 * "Page analysed" and the noindex note, never cutting them off (AI_PRODUCTS_ANNOUNCE_MS), if the AI tab
 * is on screen then and the audit is still this page's.
 */
function renderAiProducts(gen = auditGen, sourcesOpen = !!$('ai-products-sources')?.open, { onlyIfChanged = false } = {}) {
  const slot = $('ai-products-slot');
  if (!slot || !geoData || gen !== auditGen) return;
  const verdicts = aiProductVerdicts({ onpage: onpageData, tech: technicalData, aiAccess: geoData.aiAccess, path: robotsPath(), prefs: geoData.prefs, now: new Date(), rendered: renderedData });
  // Drawn again when the page after JavaScript arrives: only when that changes a verdict, and only then announced.
  if (onlyIfChanged && JSON.stringify(verdicts) === JSON.stringify(geoData.verdicts)) return;
  geoData.verdicts = verdicts;
  rerender(slot, aiProductsHtml(geoData.verdicts, { sourcesOpen, externalIcon: ICON.external }));
  clearTimeout(aiProductsAnnounceTimer);
  const summary = aiProductsSummary(geoData.verdicts);
  aiProductsAnnounceTimer = setTimeout(() => { if (gen === auditGen && !$('panel-ai').hidden) announce(summary); }, AI_PRODUCTS_ANNOUNCE_MS);
}

async function loadGEO(gen = auditGen) {
  if (!onpageData) return;
  const pagePath = robotsPath();
  const aiAccess = analyzeAIAccess(technicalData?.robotsTxt?.ok ? technicalData.robotsTxt : null, pagePath);
  const eeat = analyzeEEAT(onpageData);
  const citability = analyzeCitability(onpageData);
  let llmsTxt = null;
  const origin = (() => { try { return new URL(pageUrl).origin; } catch { return ''; } })();
  if (origin) {
    const tabId = currentTab.id;
    try {
      llmsTxt = (await cachedCall(cacheKey('llms', origin), async () => {
        const r = await fetchLlmsTxt(origin, pageFetcher(tabId));
        // A network failure says nothing about the files: don't keep it for an hour.
        if (r.summary.error && r.full.error) throw new Error(r.summary.error);
        return r;
      }, { force: refreshForced })).data;
    } catch {}
  }
  if (gen !== auditGen) return;
  const slot = $('panel-ai');
  if (!slot) return;
  const score = aiReadinessScore(aiAccess, eeat, citability);
  // A 4xx robots.txt means "no rules"; 429 and 5xx mean crawlers stay away, so nothing is known.
  const robotsKnown = !!technicalData?.robotsTxt?.ok || ((technicalData?.robotsTxt?.status || 0) >= 400 && technicalData.robotsTxt.status < 500 && technicalData.robotsTxt.status !== 429);
  // Usage preferences (Content-Signal, the training group): information only, never scored or a finding.
  const usagePrefs = readUsagePrefs(technicalData?.robotsTxt || null, pagePath);
  geoData = { aiAccess, eeat, citability, llmsTxt, score, robotsKnown, prefs: usagePrefs };
  renderFindings();

  // allowed is null when robots.txt had too many rules to check in time (lib/robots.js): neither blocked nor allowed.
  const blockedSearch = aiAccess.bots.filter((b) => b.allowed === false && keepsOutOfAnswers(b));
  const uncheckedSearch = aiAccess.bots.filter((b) => b.allowed === null && keepsOutOfAnswers(b));
  const signalRows = (rows, failText) => rows.map((s) => `
    <div class="row"><div class="k">${escapeHtml(s.label)}</div>
      <div class="v">${tag(...signalStatus(s, failText))} <span class="muted">${escapeHtml(s.value)}</span>
      ${s.hint && !s.ok ? `<div class="hint">${escapeHtml(s.hint)}</div>` : ''}</div></div>`).join('');

  // X14: the dates by source, under Trust signals.
  const datesBlock = datesBlockHtml(onpageData, new Date());
  rerender(slot, `
    <div id="ai-products-slot"></div>
    <div class="card">
      <h2>AI search readiness ${!robotsKnown ? tag(`${score.score}/100, robots.txt not read`, 'neutral') : aiAccess.bots.some((b) => b.unchecked) ? tag(`${score.score}/100, ${plural(aiAccess.bots.filter((b) => b.unchecked).length, 'bot')} not checked`, 'neutral') : tag(`${score.score}/100`, score.level)}</h2>
      <p class="muted">Can AI search engines reach and quote this page? ${escapeHtml(AI_SCORE_NOTE)}</p>
      ${aiAccess.cloudflareManaged ? '<div class="hint">Cloudflare manages this robots.txt. Its AI Crawl Control may also block AI bots at the network level (HTTP 403 or 402), even ones allowed below. Check AI Crawl Control in the Cloudflare dashboard.</div>' : ''}
      <h3>AI crawlers in robots.txt ${!robotsKnown ? tag('robots.txt not read', 'warn') : blockedSearch.length ? tag(`${plural(blockedSearch.length, 'AI answer bot')} blocked`, 'bad') : uncheckedSearch.length ? tag(`${plural(uncheckedSearch.length, 'AI answer bot')} not checked`, 'neutral') : tag('AI answer bots allowed', 'good')}</h3>
      <p class="muted">${escapeHtml(aiListCheckedLine())}</p>
      <ul class="bot-list">
        ${aiAccess.bots.map((b) => `
          <li>
            ${tag(...botStatus(b, robotsKnown))}
            <span class="bot-name">${escapeHtml(b.ua)}</span>
            <span class="muted">${escapeHtml(b.vendor)} · ${BOT_KIND_LABEL[b.kind]}</span>
            ${b.allowed === false && b.rule ? `<span class="mono bot-rule">${escapeHtml(b.rule)}</span>` : ''}
            <span class="bot-purpose">${escapeHtml(b.purpose)}</span>
          </li>`).join('')}
      </ul>
      ${usagePrefsHtml(usagePrefs)}
      <h3>llms.txt <span class="muted">(information only)</span></h3>
      ${row('/llms.txt', !llmsTxt ? tag('could not check', 'neutral') : llmsTxt.summary?.ok ? tag(llmsTxt.summary.size ? `found, ${fmtKB(llmsTxt.summary.size)}` : 'found', 'good') : tag(...llmsStatus(llmsTxt.summary)))}
      ${row('/llms-full.txt', !llmsTxt ? tag('could not check', 'neutral') : tag(...llmsStatus(llmsTxt.full)))}
      <p class="muted">A proposed file that points AI tools to your key pages. Google says no special file is needed for its AI features.</p>
      <h3>Trust signals (E-E-A-T)</h3>
      ${signalRows(eeat, 'missing')}
      ${datesBlock}
      <h3>Easy to quote</h3>
      ${signalRows(citability, 'low')}
    </div>`);
  // Every audit draws the AI tab from "Checking AI search access…", so the sources fold starts closed.
  renderAiProducts(gen, false);
}

// ---------------------------------------------------------------------------
// Speed and keywords (PageSpeed Insights, DataForSEO)
// ---------------------------------------------------------------------------

async function restoreOffpageFromCache() {
  const tg = tabGen;
  // The same key the worker keeps them under: the page without campaign parameters.
  const psi = await getCache(cacheKey('psi', pageId(withoutTracking(pageUrl))));
  if (tg !== tabGen) return;
  if (psi) {
    offpageData.psi = psi.data;
    rerender($('psi-result'), renderPsi(psi.data, psi.age));
    $('run-psi').textContent = 'Run again';
  }
  restoreDfsFromCache();
}

async function restoreDfsFromCache({ clearOnMiss = false } = {}) {
  // A lookup is running, or just showed its answer or error: leave it.
  if (dfsRunning) return;
  const tg = tabGen;
  const { locationCode, languageCode } = getOffpageSelection();
  const hit = await getCache(cacheKey('dfs', `${pageId(withoutTracking(pageUrl))}|${locationCode}|${languageCode}`));
  if (tg !== tabGen) return;
  if (hit) {
    offpageData.dfs = hit.data;
    rerender($('dfs-result'), renderDfs(hit.data, hit.age));
    $('run-dfs').textContent = 'Look up again';
  } else if (clearOnMiss) {
    rerender($('dfs-result'), '');
    $('run-dfs').textContent = 'Look up keywords';
  }
}

let psiRunning = false;
async function runPsi(force = false) {
  if (psiRunning || !/^https?:/.test(pageUrl)) return;
  const tg = tabGen;
  const { psiKey } = await getSecrets();
  if (!psiKey) {
    announce('Add your free Google API key first');
    rerender($('psi-result'), `<div class="notice"><strong>Add your free Google API key</strong>
      <div>Needle runs the speed test with your own free Google API key: create one in Google Cloud, then paste it in Settings.</div>
      <div class="actions"><button type="button" class="secondary-btn" data-action="open-options" data-section="h-psi">Open Settings</button>
        <a class="link-btn" href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(pageUrl)}" target="_blank" rel="noopener noreferrer">Test on the PageSpeed Insights website ${ICON.external}</a></div></div>`);
    return;
  }
  if (tabGen !== tg) return;
  psiRunning = true;
  const btn = $('run-psi');
  setBusy(btn, true);
  rerender($('psi-result'), loading('Running Lighthouse on mobile and desktop. This takes 20 to 60 seconds…'));
  announce('Speed test started');
  try {
    const res = await sendWithRetry({ type: 'RUN_PSI', url: withoutTracking(pageUrl), force });
    if (tg !== tabGen) return;
    offpageData.psi = res.data;
    offpageData.psiError = null;
    rerender($('psi-result'), renderPsi(res.data, res.age));
    announce('Speed test finished');
    btn.textContent = 'Run again';
  } catch (e) {
    if (tg !== tabGen) return;
    offpageData.psiError = e.message;
    const keyMissing = /API key/.test(e.message);
    rerender($('psi-result'), errorBox('The speed test did not finish', e.message,
      keyMissing ? `<button type="button" class="secondary-btn" data-action="open-options" data-section="h-psi">Add a key in Settings</button>
        <a class="link-btn" href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(pageUrl)}" target="_blank" rel="noopener">Open PageSpeed Insights ${ICON.external}</a>` : ''));
  } finally {
    if (tg === tabGen) {
      psiRunning = false;
      setBusy(btn, false);
    }
  }
}

let dfsRunning = false;
async function runDfs(force = false) {
  if (dfsRunning || !/^https?:/.test(pageUrl)) return;
  const tg = tabGen;
  const { dfsLogin, dfsPassword } = await getSecrets();
  if (!dfsLogin || !dfsPassword) {
    announce('Add your DataForSEO login first');
    rerender($('dfs-result'), `<div class="notice"><strong>Add your DataForSEO login first</strong>
      <div>DataForSEO is a pay-per-use data provider. Needle uses your own account; it has no account of its own.</div>
      <div class="actions"><button type="button" class="secondary-btn" data-action="open-options" data-section="h-dfs">Open Settings</button></div></div>`);
    return;
  }
  if (tg !== tabGen) return;
  dfsRunning = true;
  const btn = $('run-dfs');
  setBusy(btn, true);
  const { locationCode, languageCode } = getOffpageSelection();
  rerender($('dfs-result'), loading('Asking DataForSEO…'));
  try {
    const res = await sendWithRetry({ type: 'RUN_DFS', url: withoutTracking(pageUrl), locationCode, languageCode, force });
    if (tg !== tabGen) return;
    offpageData.dfs = res.data;
    offpageData.dfsError = null;
    rerender($('dfs-result'), renderDfs(res.data, res.age));
    btn.textContent = 'Look up again';
    announce('Keyword lookup finished');
  } catch (e) {
    if (tg !== tabGen) return;
    if (e.message === NEEDS_PERMISSION) {
      rerender($('dfs-result'), dfsPermissionNotice().replace('data-grant="dataforseo"', 'data-grant="dataforseo" data-retry="run-dfs"'));
    } else {
      offpageData.dfsError = e.message;
      rerender($('dfs-result'), errorBox('The keyword lookup failed', e.message,
        `<button type="button" class="link-btn" data-action="open-options" data-section="h-dfs">Check Settings</button>`));
    }
  } finally {
    if (tg === tabGen) {
      dfsRunning = false;
      setBusy(btn, false);
    }
  }
}

// ---------------------------------------------------------------------------
// Core Web Vitals from this visit (N1): what Chrome recorded on this device since the page started loading
// ---------------------------------------------------------------------------

// The last reading, for the report: {at, reply}. Never stored or sent; every audit asks the page again.
let vitalsData = null;

/**
 * Empty the card for a new audit or another tab. On a tab Needle can't audit, or a page that isn't HTML
 * (`note`), Measure again can't be pressed.
 * @param {boolean} [webPage]
 * @param {string} [note] - what the card says instead, as plain text
 */
function resetVitals(webPage = true, note = '') {
  vitalsData = null;
  rerender($('vitals-result'), note ? `<p class="muted">${escapeHtml(note)}</p>` : '');
  $('vitals-measure').disabled = !webPage;
  setBusy($('vitals-measure'), false);
}

/**
 * Ask the tab what Chrome recorded (GET_VITALS) and draw it. The read after each audit says nothing, an
 * error included (it would talk over "Page analysed", review C9); Measure again says one sentence. An
 * answer for an audit that is over (Refresh, or the side panel moved to another tab) is dropped.
 * @param {{stale: boolean}} ticket - auditTicket()
 * @param {{say?: boolean}} [opts]
 */
async function loadVitals(ticket, { say = false } = {}) {
  if (!currentTab) return;
  const btn = $('vitals-measure');
  const box = $('vitals-result');
  setBusy(btn, true);
  // The page answers at once, or within a second of its load (content.js VITALS_SETTLE_MS: Chrome reports the largest
  // element only after the frame that painted it): the automatic read draws nothing until then, so no status line comes
  // and goes.
  rerender(box, say ? loading('Reading the speed measurements…') : '');
  try {
    const reply = await safeSendTabMessage(currentTab.id, { type: 'GET_VITALS' });
    if (ticket.stale) return;
    const summary = summariseVitals(reply);
    if (summary.state === 'invalid') throw new Error('The page gave no speed measurements. Reload the page, then choose Measure again.');
    vitalsData = { at: Date.now(), reply };
    drawVitals();
    if (say) announce(vitalsAnnouncement(summary));
  } catch (e) {
    if (ticket.stale) return;
    vitalsData = null;
    rerender(box, errorBox(`${VITALS_NAME} could not be read`, e?.message || '', '', { announce: say }));
  } finally {
    if (!ticket.stale) setBusy(btn, false);
  }
}
/** The card for the last reading, with the image size limit from Settings (also when Settings change it). */
function drawVitals() {
  rerender($('vitals-result'), vitalsHtml(summariseVitals(vitalsData.reply), { maxKB: imageRules.maxKB }));
}
onAuditStart.add(() => resetVitals());
afterOnpage.add(({ ticket }) => loadVitals(ticket));
onAction('vitals-measure', () => loadVitals(auditTicket(), { say: true }));

$('run-psi').addEventListener('click', () => runPsi(!!offpageData.psi));
$('run-crux').addEventListener('click', () => runCrux());
$('run-bing').addEventListener('click', () => runBing());

/** A small line chart of weekly values with the "good" threshold. */
function sparkline(values, good, poor, fmt) {
  const pts = values.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (pts.length < 2) return '<span class="muted">not enough weeks</span>';
  const W = 220, H = 46, pad = 4;
  const max = Math.max(...pts.map(([, v]) => v), poor) * 1.05;
  const x = (i) => pad + (i / (values.length - 1)) * (W - 2 * pad);
  const y = (v) => H - pad - (v / max) * (H - 2 * pad);
  const last = pts[pts.length - 1];
  const first = pts[0];
  const desc = `From ${fmt(first[1])} to ${fmt(last[1])} over ${values.length} weeks; good is under ${fmt(good)}.`;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(desc)}">
    <line x1="${pad}" x2="${W - pad}" y1="${y(good)}" y2="${y(good)}" class="spark-good"/>
    <polyline points="${pts.map(([i, v]) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" class="spark-line"/>
    <circle cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="3.2" class="spark-dot"/>
  </svg>`;
}

function renderCrux(d, age, formFactor) {
  const metric = (key, label, fmt) => {
    const vals = d[key] || [];
    const lastVal = [...vals].reverse().find((v) => v != null);
    // The same words and limits as "Core Web Vitals from this visit" (lib/labels.js).
    const [word, kind] = vitalStatus(key, lastVal);
    return `<div class="crux-row"><div><strong>${label}</strong> ${lastVal != null ? `${escapeHtml(fmt(lastVal))} ${tag(word, kind)}` : tag('no data', 'neutral')}</div>${sparkline(vals, CWV_GOOD[key], CWV_POOR[key], fmt)}</div>`;
  };
  return `${cachedBanner(age, null)}
    <p class="muted">${formFactor === 'DESKTOP' ? 'Desktop' : 'Mobile'}: ${d.scope === 'page' ? 'this page' : 'the whole site (not enough data for this page alone)'}, weeks ending ${escapeHtml(d.weeks[0] || '')} to ${escapeHtml(d.weeks[d.weeks.length - 1] || '')}. The dashed line is Google's "good" limit.</p>
    ${metric('lcp', 'LCP', (v) => `${(v / 1000).toFixed(2)} s`)}
    ${metric('inp', 'INP', (v) => `${Math.round(v)} ms`)}
    ${metric('cls', 'CLS', (v) => v.toFixed(2))}`;
}

async function runCrux() {
  const { psiKey } = await getSecrets();
  if (!psiKey) {
    announce('Add a Google API key first');
    rerender($('crux-result'), `<div class="notice"><strong>Add a Google API key first</strong><div>The same key as for PageSpeed, with the Chrome UX Report API turned on.</div>
      <div class="actions"><button type="button" class="secondary-btn" data-action="open-options" data-section="h-psi">Open Settings</button></div></div>`);
    return;
  }
  const tg = tabGen;
  const btn = $('run-crux');
  setBusy(btn, true);
  rerender($('crux-result'), loading('Asking the Chrome UX Report…'));
  try {
    const formFactor = $('crux-desktop').checked ? 'DESKTOP' : 'PHONE';
    const res = await sendWithRetry({ type: 'RUN_CRUX', url: withoutTracking(pageUrl), formFactor });
    if (tg === tabGen) { rerender($('crux-result'), renderCrux(res.data, res.age, formFactor)); announce('Core Web Vitals trend ready'); }
  } catch (e) {
    if (tg === tabGen) rerender($('crux-result'), errorBox('No trend available', e.message));
  } finally {
    if (tg === tabGen) setBusy(btn, false);
  }
}

async function runBing() {
  const { bingKey } = await getSecrets();
  if (!bingKey) {
    announce('Add your Bing Webmaster Tools API key first');
    rerender($('bing-result'), `<div class="notice"><strong>Add your Bing Webmaster Tools API key</strong><div>In Bing Webmaster Tools: Settings, then API Access. Settings in Needle shows the steps.</div>
      <div class="actions"><button type="button" class="secondary-btn" data-action="open-options" data-section="h-bing">Open Settings</button></div></div>`);
    return;
  }
  const tg = tabGen;
  const btn = $('run-bing');
  setBusy(btn, true);
  rerender($('bing-result'), loading('Asking Bing Webmaster Tools…'));
  try {
    const res = await sendWithRetry({ type: 'RUN_BING', url: withoutTracking(pageUrl) });
    if (tg !== tabGen) return;
    const d = res.data;
    announce('Bing data ready');
    rerender($('bing-result'), `${cachedBanner(res.age, null)}
      ${row('Site in your account', `<span class="mono">${escapeHtml(d.site)}</span>`)}
      ${d.crawl ? row('Last crawled by Bing', `${escapeHtml(d.crawl.lastCrawled || 'unknown')}${d.crawl.status ? ` <span class="muted">HTTP ${d.crawl.status}</span>` : ''}`) : ''}
      ${row('Clicks and impressions', `${plural(d.clicks, 'click')} · ${plural(d.impressions, 'impression')} <span class="muted">(the period Bing keeps)</span>`)}
      ${d.queries.length ? `<table class="data-table"><thead><tr><th scope="col">Query</th><th scope="col">Clicks</th><th scope="col">Impr.</th><th scope="col">Pos.</th></tr></thead><tbody>
        ${d.queries.map((q) => `<tr><td>${escapeHtml(q.query)}</td><td class="num">${fmtNum(q.clicks)}</td><td class="num">${fmtNum(q.impressions)}</td><td class="num">${q.position ?? '—'}</td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">Bing has no search data for this page yet.</p>'}`);
  } catch (e) {
    if (tg !== tabGen) return;
    if (e.message === NEEDS_PERMISSION) {
      announce('Allow Needle to contact Bing Webmaster Tools');
      rerender($('bing-result'), `<div class="notice"><strong>Allow Needle to contact Bing Webmaster Tools</strong><div>Requests go to ssl.bing.com with your own key.</div>
        <div class="actions"><button type="button" class="secondary-btn" data-grant-bing>Allow Bing</button></div></div>`);
    } else {
      rerender($('bing-result'), errorBox('No Bing data', e.message));
    }
  } finally {
    if (tg === tabGen) setBusy(btn, false);
  }
}

document.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-grant-bing]')) return;
  if (await requestOrigins(BING_ORIGINS)) runBing();
});
$('run-dfs').addEventListener('click', () => runDfs(!!offpageData.dfs));

function renderPsi(d, age) {
  if (!d) return '';
  const scoreTag = (n) => n == null ? tag('—', 'neutral') : tag(String(n), n >= 90 ? 'good' : n >= 50 ? 'warn' : 'bad');
  const col = (p, label) => {
    if (!p) return '';
    if (p.error) return `<div class="psi-col"><h3>${label}</h3>${errorBox('Not available', p.error)}</div>`;
    const field = p.hasFieldData ? `
      ${p.originFallback ? `<p class="muted">Not enough real-user data for this page; these are whole-site numbers.</p>` : ''}
      ${row('LCP', p.lcp != null ? `${(p.lcp / 1000).toFixed(2)} s ${cwvTag(p.lcpCategory)}` : 'no data')}
      ${row('INP', p.inp != null ? `${fmtNum(p.inp)} ms ${cwvTag(p.inpCategory)}` : 'no data')}
      ${row('CLS', p.cls != null ? `${p.cls.toFixed(2)} ${cwvTag(p.clsCategory)}` : 'no data')}`
      : `<p class="muted">No real-user (Chrome UX Report) data for this page.</p>`;
    return `<div class="psi-col">
      <h3>${label}</h3>
      ${row('Performance', scoreTag(p.performanceScore))}
      ${row('Accessibility', scoreTag(p.accessibilityScore))}
      ${row('Best practices', scoreTag(p.bestPracticesScore))}
      ${row('SEO', scoreTag(p.seoScore))}
      ${field}
      ${p.opportunities?.length ? `<details><summary>${plural(p.opportunities.length, 'thing')} to improve</summary>
        <ul class="plain-list">${p.opportunities.slice(0, 10).map((o) => `<li>${escapeHtml(o.title)}${o.displayValue ? ` <span class="muted">${escapeHtml(o.displayValue)}</span>` : ''}</li>`).join('')}</ul>
      </details>` : ''}
    </div>`;
  };
  return `${cachedBanner(age, null)}<div class="psi-grid">${col(d.mobile, 'Mobile')}${col(d.desktop, 'Desktop')}</div>`;
}

function renderDfs(d, age) {
  if (!d) return '';
  const locName = LOCATIONS.find((l) => l.code === d.locationCode)?.name || d.locationCode;
  const langName = LANGUAGES.find((l) => l.code === d.languageCode)?.name || d.languageCode;
  return `${cachedBanner(age, null)}
    <h3>${escapeHtml(bareHost(pageUrl))} in ${escapeHtml(locName)}, ${escapeHtml(langName)}</h3>
    ${row('Organic keywords (whole site)', fmtNum(d.organicKeywords))}
    ${row('Estimated monthly organic visits', fmtNum(d.organicTraffic))}
    <h3>Top keywords for this page</h3>
    ${d.topKeywords?.length
      ? `<table class="data-table"><thead><tr><th scope="col">Keyword</th><th scope="col">Position</th><th scope="col">Volume</th></tr></thead><tbody>
          ${d.topKeywords.map((k) => `<tr><td>${escapeHtml(k.keyword)}</td><td class="num">${k.pos ? `#${k.pos}${k.isFeaturedSnippet ? ' <span class="muted">snippet</span>' : ''}` : '—'}</td><td class="num">${fmtNum(k.volume)}</td></tr>`).join('')}
        </tbody></table>`
      : `<p class="muted">DataForSEO has no rankings for this exact URL in this market.</p>`}
    ${d.cost ? `<p class="muted">This lookup cost ${usd(d.cost)}.</p>` : ''}`;
}

function renderExternalTools() {
  const el = $('external-tools');
  if (!el) return;
  if (!/^https?:/.test(pageUrl)) { el.innerHTML = ''; return; }
  const host = hostOf(pageUrl);
  const domainOnly = host.replace(/^www\./, '');
  let origin = '';
  try { origin = new URL(pageUrl).origin + '/'; } catch {}
  const enc = encodeURIComponent(pageUrl);
  // Country for keyword tools from the domain: any two-letter country domain (uk → gb), else the US.
  const tld = host.split('.').pop();
  const country = /^[a-z]{2}$/.test(tld) ? (tld === 'uk' ? 'gb' : tld) : 'us';
  const titleKw = (onpageData?.title || '').split(/[|–—-]/)[0].trim();
  const links = [
    ['PageSpeed Insights', `https://pagespeed.web.dev/analysis?url=${enc}`],
    ['Rich Results Test', `https://search.google.com/test/rich-results?url=${enc}`],
    ['Schema.org validator', `https://validator.schema.org/#url=${enc}`],
    ['Search Console (URL-prefix property)', `https://search.google.com/search-console?resource_id=${encodeURIComponent(origin)}`],
    ['Search Console (domain property)', `https://search.google.com/search-console?resource_id=${encodeURIComponent('sc-domain:' + domainOnly)}`],
    ['Ahrefs: this URL', `https://app.ahrefs.com/site-explorer?target=${enc}&mode=exact`],
    ['Ahrefs: whole domain', `https://app.ahrefs.com/site-explorer?target=${encodeURIComponent(host)}&mode=subdomains`],
    ...(titleKw ? [[`Ahrefs Keywords Explorer: "${titleKw.slice(0, 40)}"`, `https://app.ahrefs.com/keywords-explorer?country=${country}&input=${encodeURIComponent(titleKw)}`]] : []),
    ['SE Ranking: domain', `https://online.seranking.com/research.competitor.html/research/overview?domain=${encodeURIComponent(domainOnly)}`],
    ['Wayback Machine', `https://web.archive.org/web/*/${pageUrl}`],
    ['Facebook sharing debugger', `https://developers.facebook.com/tools/debug/?q=${enc}`],
    ['LinkedIn Post Inspector', `https://www.linkedin.com/post-inspector/inspect/${enc}`],
    ['Social card preview (opengraph.xyz)', `https://www.opengraph.xyz/url/${enc}`]
  ];
  el.innerHTML = `<details class="card collapsible">
    <summary><h2 class="card-title">Open in other tools</h2></summary>
    <p class="muted">These open the tool's own site in a new tab with this URL filled in. Some need an account there.</p>
    <ul class="plain-list">${links.map(([label, href]) => `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ${ICON.external}</a></li>`).join('')}</ul>
  </details>`;
}

// ---------------------------------------------------------------------------
// SERP
// ---------------------------------------------------------------------------

function myDomainFromInput(value) {
  const v = (value || '').trim();
  if (!v) return bareHost(pageUrl);
  try { return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.replace(/^www\./, ''); } catch { return v.replace(/^www\./, ''); }
}

function serpParams() {
  return {
    keyword: $('serp-keyword').value.trim(),
    locationCode: parseInt($('serp-location').value, 10),
    languageCode: $('serp-language').value,
    device: $('serp-device').value
  };
}

let serpRunning = false;
async function loadSerp(force = false) {
  if (serpRunning) return;
  const result = $('serp-result');
  const params = serpParams();
  const myDomain = myDomainFromInput($('serp-mydomain').value);
  if (!params.keyword) {
    rerender(result, errorBox('Type a keyword first', ''));
    $('serp-keyword').focus();
    return;
  }
  const { dfsLogin, dfsPassword } = await getSecrets();
  if (!dfsLogin || !dfsPassword) {
    announce('Add your DataForSEO login first');
    rerender(result, `<div class="notice"><strong>Add your DataForSEO login first</strong>
      <div>Google results come from DataForSEO, a pay-per-use provider, through your own account.</div>
      <div class="actions"><button type="button" class="secondary-btn" data-action="open-options" data-section="h-dfs">Open Settings</button></div></div>`);
    return;
  }
  serpRunning = true;
  setBusy($('run-serp'), true);
  rerender(result, loading('Searching Google through DataForSEO…'));
  try {
    const res = await sendWithRetry({ type: 'FETCH_SERP', params, force });
    rerender(result, renderSerp(res.data, myDomain, res.age));
    announce('Search results ready');
  } catch (e) {
    if (e.message === NEEDS_PERMISSION) rerender(result, dfsPermissionNotice().replace('data-grant="dataforseo"', 'data-grant="dataforseo" data-retry="run-serp"'));
    else rerender(result, errorBox('The search failed', e.message));
  } finally {
    serpRunning = false;
    setBusy($('run-serp'), false);
  }
}

async function autoRestoreSerpResult() {
  const params = serpParams();
  if (!params.keyword) return;
  const hit = await getCache(cacheKey('serp', `${params.keyword}|${params.locationCode}|${params.languageCode}|${params.device}`));
  if (hit) rerender($('serp-result'), renderSerp(hit.data, myDomainFromInput($('serp-mydomain').value), hit.age));
}

$('run-serp').addEventListener('click', () => loadSerp(false));
// The search on screen, with fetchedAt: when it was made (a saved answer is `age` old), for Compare's
// "From your Google search: …, 12 min ago" (C4, review correction 12).
let lastSerp = null;
// C4: the results ticked for Compare, by address. Drawing the same search again keeps them (the side panel
// draws the saved search for every tab it follows); another search starts with none.
let serpPicks = new Set();
// "Find my site" as the search was drawn: "Pick the top 3 other sites" leaves that domain out.
let serpMe = '';
registerCopy('serpTsv', () => (lastSerp ? tsv(['Position', 'Title', 'URL', 'Domain', 'Snippet', 'Featured snippet'],
  lastSerp.organic.map((o) => [o.position, o.title, o.url, o.domain, o.snippet, o.isFeaturedSnippet ? 'yes' : ''])) : ''), 'Results copied: paste into a spreadsheet');
$('serp-keyword').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadSerp(false); });

function renderAiOverview(ai, me) {
  if (!ai) return '';
  if (!ai.present) return `<div class="card"><h2>AI Overview</h2><p class="muted">Google showed no AI Overview for this search (one that loads later may be missed).</p></div>`;
  const cited = me && ai.references.some((r) => (r.domain || '').replace(/^www\./, '') === me);
  return `<div class="card"><h2>AI Overview</h2>
    ${me ? `<p>${cited ? tag(`${me} is cited`, 'good') : tag(`${me} is not cited`, 'warn')}</p>` : ''}
    ${ai.references.length ? `<p class="muted">Sources it cites:</p><ol class="plain-list">${ai.references.slice(0, 15).map((r) => `<li>${escapeHtml(r.domain)} ${isSafeHttpUrl(r.url) ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.title || r.url)}</a>` : ''}</li>`).join('')}</ol>` : '<p class="muted">No cited sources were returned.</p>'}
  </div>`;
}

function renderSerp(d, myDomain, age) {
  if (!d) return '';
  // A box for each result Compare can load, one per page: Google can list a page twice.
  const boxed = boxIndexes(d.organic);
  const pickable = new Set([...boxed].map((i) => d.organic[i].url));
  serpPicks = new Set(sameSearch(lastSerp, d) ? [...serpPicks].filter((u) => pickable.has(u)).slice(0, MAX_PICKS) : []);
  lastSerp = { ...d, fetchedAt: Date.now() - (age || 0) };
  const me = (myDomain || '').replace(/^www\./, '');
  serpMe = me;
  const mine = d.organic.filter((o) => (o.domain || '').replace(/^www\./, '') === me);
  const top = mine[0];
  const features = Object.entries(d.features || {}).map(([type, info]) => `${FEATURE_LABELS[type] || type.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}${info.count > 1 ? ` (${info.count})` : ''}`);
  const intent = classifyIntent(d.keyword, d.organic);
  const locName = LOCATIONS.find((l) => l.code === d.locationCode)?.name || d.locationCode;
  const langName = LANGUAGES.find((l) => l.code === d.languageCode)?.name || d.languageCode;

  const banner = me
    ? top
      ? `<div class="notice notice-good"><strong>${escapeHtml(me)} ranks #${top.position}</strong>${top.isFeaturedSnippet ? ' (featured snippet)' : ''}${mine.length > 1 ? ` <span class="muted">${mine.length} URLs in the top ${d.organic.length}</span>` : ''}</div>`
      : `<div class="notice"><strong>${escapeHtml(me)} is not in the top ${d.organic.length}</strong></div>`
    : '';

  return `${cachedBanner(age, 'serp')}
    <p class="muted">${escapeHtml(d.keyword)} · ${escapeHtml(locName)} · ${escapeHtml(langName)} · ${escapeHtml(d.device)}${d.cost ? ` · cost ${usd(d.cost)}` : ''}</p>
    ${banner}
    ${intent ? `<p>Search intent: ${tag(intent.label, 'info')} <span class="muted">${escapeHtml(intent.description)} (${escapeHtml(intent.confidence)} confidence)</span></p>` : ''}
    ${features.length ? `<div class="card"><h2>On this results page</h2><p>${features.map((f) => `<span class="chip">${escapeHtml(f)}</span>`).join(' ')}</p></div>` : ''}
    ${renderAiOverview(d.aiOverview, me)}
    <div class="card">
      <h2>Top ${plural(d.organic.length, 'result')}</h2>
      <div class="actions"><button type="button" class="secondary-btn" data-copy-fn="serpTsv">Copy results as table</button>
        ${boxed.size ? `<button type="button" class="secondary-btn" id="serp-top3">Pick the top 3 other sites</button>
        <button type="button" class="secondary-btn" id="serp-compare" aria-describedby="serp-pick-status">Compare with this page</button>
        <span id="serp-pick-status" class="muted" role="status">${escapeHtml(pickStatus(serpPicks.size))}</span>` : ''}</div>
      <ol class="serp-list">
        ${d.organic.map((o, i) => {
          const isMe = me && (o.domain || '').replace(/^www\./, '') === me;
          const safe = isSafeHttpUrl(o.url) ? o.url : '';
          return `<li class="serp-item${isMe ? ' is-me' : ''}">
            <div class="serp-head"><span class="serp-pos">#${o.position}</span> <span class="serp-domain">${escapeHtml(o.domain)}</span>
              ${isMe ? tag('your site', 'good') : ''}${o.isFeaturedSnippet ? tag('featured snippet', 'info') : ''}${boxed.has(i) ? serpPickBox(o, i) : ''}</div>
            ${safe ? `<a class="serp-title" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(o.title || o.url || o.domain || 'Untitled result')}</a>` : `<div class="serp-title">${escapeHtml(o.title)}</div>`}
            <div class="serp-snippet">${escapeHtml(o.snippet)}</div>
            ${o.rating ? `<div class="muted">Rating ${escapeHtml(o.rating.value)} (${plural(o.rating.count, 'review')})</div>` : ''}
          </li>`;
        }).join('') || '<li class="muted">No organic results.</li>'}
      </ol>
    </div>`;
}

// ---------------------------------------------------------------------------
// SERP results to Compare (C4): tick up to 3 results, compare them with this page on the search in hand
// ---------------------------------------------------------------------------

/** A result's Compare box: its label is the target, and its id keeps keyboard focus through a redraw. */
function serpPickBox(o, i) {
  const on = serpPicks.has(o.url);
  const off = !on && serpPicks.size >= MAX_PICKS;
  return `<label class="serp-pick"><input type="checkbox" id="serp-pick-${i}" data-serp-pick="${i}"${on ? ' checked' : ''}${off ? ' disabled' : ''}> Compare<span class="visually-hidden"> #${escapeHtml(String(o.position ?? i + 1))} ${escapeHtml(o.domain || hostOf(o.url))}</span></label>`;
}

const serpPickBoxes = () => [...document.querySelectorAll('#serp-result [data-serp-pick]')];
const setSerpPickStatus = (text) => { const el = $('serp-pick-status'); if (el) el.textContent = text; };

/** Take the ticks from the boxes; at three the other boxes go off, and the status line says why. */
function syncSerpPicks() {
  const boxes = serpPickBoxes();
  serpPicks = new Set(boxes.filter((b) => b.checked).map((b) => lastSerp?.organic[Number(b.dataset.serpPick)]?.url).filter(Boolean));
  const full = serpPicks.size >= MAX_PICKS;
  boxes.forEach((b) => { b.disabled = full && !b.checked; });
  setSerpPickStatus(pickStatus(serpPicks.size));
}

$('serp-result').addEventListener('change', (e) => { if (e.target.matches?.('[data-serp-pick]')) syncSerpPicks(); });
onAction('serp-top3', () => {
  const top = new Set(topOtherPicks(lastSerp?.organic, serpMe));
  serpPickBoxes().forEach((b) => { b.checked = top.has(Number(b.dataset.serpPick)); });
  syncSerpPicks();
});
onAction('serp-compare', () => sendSerpToCompare());

// The search handed to Compare ({keyword, data, note, pages}): Compare takes its Google positions from it while
// its keyword is the same, without a second paid search. Kept for the "Allow access" retry; Clear and another
// page forget it. note: the picks left out as this page, shown while Compare holds the pages handed over.
let serpForCompare = null;
onAuditStart.add(({ refresh }) => { if (!refresh) serpForCompare = null; });

/** "Compare with this page": the ticked results go to Compare's competitor mode, with the search's keyword. */
function sendSerpToCompare() {
  if (!lastSerp) return;
  // Compare ignores a press while it runs: filling its fields now would leave them out of step with its result.
  if (compareRunning) { setSerpPickStatus("A comparison is still running. Try again when it's done."); return; }
  const picks = serpPickBoxes().filter((b) => b.checked).map((b) => {
    const i = Number(b.dataset.serpPick);
    const o = lastSerp.organic[i];
    return o && { url: o.url, position: o.position ?? i + 1 };
  }).filter(Boolean).slice(0, MAX_PICKS);
  if (!picks.length) { setSerpPickStatus('Pick 1 to 3 results first'); return; }
  // "This page" is this tab. On a tab that isn't a web page there is none, and Compare's "Your page" stays You.
  const webTab = /^https?:/.test(pageUrl);
  const { kept, leftOut } = splitPicks(picks, webTab ? pageUrl : $('compare-self').value.trim());
  const note = leftOutNote(leftOut);
  if (!kept.length) { setSerpPickStatus(`${note}. Pick another result.`); return; }
  setSerpPickStatus(note || pickStatus(picks.length));
  // "Your page", typed in Compare earlier and kept until Clear, gives way to this tab, as the competitor fields do.
  if (webTab) { $('compare-self').value = ''; setStatePath('compare.selfUrl', ''); }

  // As "Compare this link's page" does, for up to three fields: what was typed there is replaced.
  const fields = [...document.querySelectorAll('.competitor-url')];
  fields.forEach((inp, i) => { inp.value = kept[i]?.url || ''; });
  visibleComps = Math.max(1, Math.min(MAX_PICKS, kept.length));
  updateCompSlots();
  const keyword = String(lastSerp.keyword || '').trim();
  $('compare-keyword').value = keyword;
  showSerpCosts();
  setStatePath('compare.competitorUrls', fields.map((inp) => inp.value));
  setStatePath('compare.keyword', keyword);
  setStatePath('compare.visibleComps', visibleComps);
  // pages: "Your page" and the competitor fields, as loadCompare reads them.
  serpForCompare = { keyword, data: lastSerp, note, pages: JSON.stringify([$('compare-self').value.trim(), ...fields.map((inp) => inp.value.trim()).filter(Boolean)]) };

  showCompareMode('competitors');
  selectTab('compare');
  $('run-compare').focus();
  // The SERP tab's status line is out of sight now: the sentence says the note too.
  announce(`Comparing ${plural(kept.length, 'result')} with this page${note ? `. ${note}` : ''}`);
  loadCompare(false, { serp: serpForCompare });
}

// ---------------------------------------------------------------------------
// Compare
// ---------------------------------------------------------------------------

let visibleComps = 1;
function updateCompSlots() {
  document.querySelectorAll('.comp-slot').forEach((slot) => {
    slot.hidden = parseInt(slot.dataset.idx, 10) >= visibleComps;
  });
  $('add-competitor').hidden = visibleComps >= 3;
}

$('add-competitor').addEventListener('click', () => {
  if (visibleComps < 3) visibleComps++;
  updateCompSlots();
  setStatePath('compare.visibleComps', visibleComps);
  document.querySelector(`.competitor-url[data-idx="${visibleComps - 1}"]`)?.focus();
});

// Bumped by every Compare run and by Clear: a restore that started earlier then leaves the result alone.
let compareGen = 0;

$('clear-compare').addEventListener('click', () => {
  compareGen++;
  serpForCompare = null;
  $('compare-self').value = '';
  $('compare-keyword').value = '';
  showSerpCosts();
  document.querySelectorAll('.competitor-url').forEach((inp) => { inp.value = ''; });
  visibleComps = 1;
  updateCompSlots();
  rerender($('compare-result'), '');
  setStatePath('compare', { visibleComps: 1, competitorUrls: [], selfUrl: '', keyword: '' });
});

$('run-compare').addEventListener('click', () => loadCompare(false));

/** The current tab, measured from its served HTML exactly like the competitors. */
async function snapshotCurrentTab() {
  try {
    const [r] = await fetchInPage(currentTab.id, [{ url: pageId(pageUrl), maxBytes: 5 * 1024 * 1024 }]);
    if (r?.ok && r.text) return parseCompetitorHtml(r.text, r.url || pageUrl);
  } catch {}
  return null;
}

const normUrl = (u) => urlKey(u) || u;

/** asked: the address Compare loaded, when the page answered from another (a redirect): Google listed that one. */
function serpPositionFor(url, serpData, asked = '') {
  if (!serpData?.organic) return null;
  const exact = serpData.organic.find((o) => normUrl(o.url) === normUrl(url)) || (asked ? serpData.organic.find((o) => normUrl(o.url) === normUrl(asked)) : null);
  if (exact) return { position: exact.position, exact: true };
  const host = bareHost(url);
  const sameSite = serpData.organic.find((o) => (o.domain || '').replace(/^www\./, '') === host);
  return sameSite ? { position: sameSite.position, exact: false, url: sameSite.url } : null;
}

// Compare's Google positions: no DataForSEO login, so no request was sent.
const NEEDS_LOGIN = 'needs-login';
/** The title of the notice Compare shows instead of Google positions: on screen and in the announcement. */
function serpNoticeTitle(serpError, keyword) {
  if (serpError === NEEDS_LOGIN) return 'Add your DataForSEO login for Google positions';
  if (serpError === NEEDS_PERMISSION) return 'Allow Needle to contact DataForSEO';
  return `No Google positions for "${keyword}"`;
}

let compareRunning = false;
/** serp: the SERP tab's search, handed over with "Compare with this page" (C4); without it, the one handed earlier. */
async function loadCompare(force = false, { serp } = {}) {
  if (compareRunning) return;
  compareGen++;
  const result = $('compare-result');
  const selfUrl = $('compare-self').value.trim();
  const keyword = $('compare-keyword').value.trim();
  const competitorUrls = [...document.querySelectorAll('.competitor-url')].map((i) => i.value.trim()).filter(Boolean);

  if (!competitorUrls.length) { rerender(result, errorBox('Add at least one competitor URL', '')); return; }
  const bad = [...competitorUrls, ...(selfUrl ? [selfUrl] : [])].find((u) => !/^https?:\/\//i.test(u));
  if (bad) { rerender(result, errorBox('URLs must start with https:// or http://', bad)); return; }
  if (!selfUrl && !/^https?:/.test(pageUrl)) { rerender(result, errorBox('Fill in your page', 'This tab is not a web page.')); return; }

  if (!(await hasOrigins(ALL_SITES))) {
    rerender(result, permissionNotice('To read competitor pages, Needle has to load them from their sites.').replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="run-compare"'));
    return;
  }

  compareRunning = true;
  setBusy($('run-compare'), true);
  rerender(result, loading(`Loading ${competitorUrls.length + 1} pages…`));
  try {
    let oldest = 0;
    const fetchOne = async (url) => {
      const r = await cachedCall(cacheKey('compare', url), () => fetchCompetitor(url), { force });
      oldest = Math.max(oldest, r.age || 0);
      return r.data;
    };
    const meData = selfUrl ? await fetchOne(selfUrl) : (await snapshotCurrentTab());
    if (!meData) throw new Error('Needle could not read this tab. Reload it and try again.');

    const settled = await Promise.allSettled(competitorUrls.map(fetchOne));
    const failures = [];
    const sources = [{ label: 'You', data: meData, isMe: true, asked: selfUrl || pageUrl }];
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') sources.push({ label: `Competitor ${i + 1}`, data: r.value, isMe: false, asked: competitorUrls[i] });
      else failures.push(`${competitorUrls[i]}: ${readableError(r.reason, { network: 'could not connect: the address may be wrong, or the site refuses automated requests. Open it in a tab to check.' })}`);
    });

    let serpData = null;
    let serpError = null;
    // The search the SERP tab handed over, for this keyword: its positions, and no second paid search (C4).
    // Refresh reloads the pages only: the positions stay that search's, and its line under "Google for …" says so.
    const handed = serp || serpForCompare;
    const fromSearch = keyword && handed?.keyword === keyword ? handed.data : null;
    // The picks left out as this page, said again in Compare while it holds the pages the handoff filled in.
    const leftOutLine = fromSearch && handed.note && handed.pages === JSON.stringify([selfUrl, ...competitorUrls]) ? handed.note : '';
    if (fromSearch) serpData = fromSearch;
    else if (keyword) {
      // Without a login there is nothing to ask DataForSEO: say so, as Search Google does.
      const { dfsLogin, dfsPassword } = await getSecrets();
      if (!dfsLogin || !dfsPassword) serpError = NEEDS_LOGIN;
      else {
        const market = marketFor(meData.url || pageUrl, meData.lang);
        try {
          serpData = (await sendWithRetry({ type: 'FETCH_SERP', params: { keyword, locationCode: market.code, languageCode: market.lang, device: 'desktop' }, force })).data;
        } catch (e) {
          serpError = e.message;
        }
      }
    }
    if (serpData) sources.forEach((s) => { s.serp = serpPositionFor(s.data.url, serpData, s.asked); s.serpPosition = s.serp?.exact ? s.serp.position : null; });

    // The notices don't announce themselves: one sentence says them all, in the order they show.
    const failTitle = failures.length ? `${plural(failures.length, 'page')} could not be loaded` : '';
    const failHtml = failTitle ? errorBox(failTitle, failures.join(' · '), '', { announce: false }) : '';
    const compared = sources.filter((s) => s.data).length >= 2;
    rerender(result, failHtml + cachedBanner(oldest, 'compare') + renderCompareMulti(sources, serpData, keyword, serpError, fromSearch, leftOutLine));
    attachCompareExportHandlers(sources, serpData, keyword, fromSearch ? searchMarket(fromSearch) : '');
    announce([
      compared ? 'Comparison ready' : 'Nothing to compare: at least two pages must load',
      failTitle,
      compared && keyword && serpError && serpNoticeTitle(serpError, keyword)
    ].filter(Boolean).join('. '));
  } catch (e) {
    rerender(result, errorBox('The comparison failed', e.message));
  } finally {
    compareRunning = false;
    setBusy($('run-compare'), false);
  }
}

async function autoRestoreCompareResult() {
  const readInputs = () => JSON.stringify([$('compare-self').value.trim(), ...[...document.querySelectorAll('.competitor-url')].map((i) => i.value.trim()).filter(Boolean)]);
  const inputs = readInputs();
  const [selfUrl, ...competitorUrls] = JSON.parse(inputs);
  if (compareRunning || !competitorUrls.length || (!selfUrl && !/^https?:/.test(pageUrl))) return;
  const gen = auditGen;
  const cgen = compareGen;
  const hits = await Promise.all(competitorUrls.map((u) => getCache(cacheKey('compare', u))));
  if (hits.some((h) => !h)) return;
  // With "Your page" empty, "You" is the current tab, read as loadCompare reads it.
  const me = selfUrl ? await getCache(cacheKey('compare', selfUrl)) : { data: await snapshotCurrentTab(), age: 0 };
  // Reading the tab takes a while. A Compare run, Clear or an edited address meanwhile wins.
  if (gen !== auditGen || cgen !== compareGen || readInputs() !== inputs || !me?.data) return;
  const sources = [me, ...hits].map((h, i) => ({ label: i === 0 ? 'You' : `Competitor ${i}`, data: h.data, isMe: i === 0 }));
  rerender($('compare-result'), cachedBanner(Math.max(...[me, ...hits].map((h) => h.age || 0)), 'compare') + renderCompareMulti(sources, null, '', null));
  attachCompareExportHandlers(sources, null, '');
}

/**
 * The comparison. Its notices don't announce: loadCompare says one sentence for all of them.
 * fromSearch: the SERP tab's search when the positions come from it (C4), named under "Google for …", with
 * leftOut: "#2 is this page: left out" when the handoff left a pick out.
 */
function renderCompareMulti(sources, serpData, keyword, serpError, fromSearch = null, leftOut = '') {
  const active = sources.filter((s) => s.data);
  if (active.length < 2) return errorBox('Nothing to compare', 'At least two pages must load.', '', { announce: false });

  const headers = active.map((s) => `<th scope="col" class="${s.isMe ? 'you' : ''}">${escapeHtml(s.label)}<small>${escapeHtml(bareHost(s.data.url))}</small></th>`).join('');
  const table = (title, rowsHtml) => `<div class="card compare-scroll"><h2>${escapeHtml(title)}</h2>
    <table class="compare-table"><thead><tr><th scope="col"><span class="visually-hidden">Metric</span></th>${headers}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`;

  const textRow = (label, get) => `<tr><th scope="row">${escapeHtml(label)}</th>${active.map((s) => `<td>${escapeHtml(String(get(s.data) ?? '—').slice(0, 300))}</td>`).join('')}</tr>`;
  // better: "lower" marks the lowest value as best (text + style, not colour alone).
  const numRow = (label, get, better = null, fmt = fmtNum) => {
    const vals = active.map((s) => get(s.data));
    const nums = vals.filter((v) => typeof v === 'number');
    const best = better === 'lower' ? Math.min(...nums) : better === 'higher' ? Math.max(...nums) : null;
    const distinct = new Set(nums).size > 1;
    return `<tr><th scope="row">${escapeHtml(label)}</th>${vals.map((v) => {
      const isBest = better && distinct && v === best;
      return `<td class="${isBest ? 'best' : ''}">${v == null ? '—' : escapeHtml(fmt(v))}${isBest ? ' <span class="best-mark">best</span>' : ''}</td>`;
    }).join('')}</tr>`;
  };
  // As the On-page card: characters as a reader counts them, judged by the snippet width.
  const lenRow = (label, field) => `<tr><th scope="row">${escapeHtml(label)}</th>${active.map((s) => {
    const text = s.data?.[field] || '';
    const n = charCount(text);
    const fit = snippetLength(field, n, pixelWidth(text, field === 'title' ? SNIPPET.titleFont : SNIPPET.descFont));
    return `<td>${n ? tag(String(n), fit === 'ok' ? 'good' : 'warn') : tag('empty', 'bad')}</td>`;
  }).join('')}</tr>`;

  let serpBlock = '';
  if (keyword && serpData) {
    const intent = classifyIntent(keyword, serpData.organic);
    const posRow = `<tr><th scope="row">Google position</th>${active.map((s) => {
      if (!s.serp) return '<td><span class="muted">not in top 20</span></td>';
      return s.serp.exact ? `<td>#${s.serp.position}</td>` : `<td><span class="muted">this page not ranking; same site #${s.serp.position}</span></td>`;
    }).join('')}</tr>`;
    const ai = serpData.aiOverview;
    const aiRow = ai?.present ? `<tr><th scope="row">Cited in AI Overview</th>${active.map((s) => {
      const host = bareHost(s.data.url);
      const hit = ai.references.find((r) => normUrl(r.url) === normUrl(s.data.url)) || ai.references.find((r) => (r.domain || '').replace(/^www\./, '') === host);
      return `<td>${hit ? tag(normUrl(hit.url) === normUrl(s.data.url) ? 'this page' : 'same site', 'good') : '<span class="muted">no</span>'}</td>`;
    }).join('')}</tr>` : '';
    serpBlock = `<div class="card compare-scroll"><h2>Google for "${escapeHtml(keyword)}"</h2>
      ${fromSearch ? `<p class="muted">${escapeHtml(fromSearchLine(fromSearch))}</p>` : ''}
      ${fromSearch && leftOut ? `<p class="muted">${escapeHtml(leftOut)}.</p>` : ''}
      ${intent ? `<p>Search intent: ${tag(intent.label, 'info')}</p>` : ''}
      ${ai ? `<p class="muted">${ai.present ? 'Google shows an AI Overview for this search.' : 'No AI Overview for this search.'}</p>` : ''}
      <table class="compare-table"><thead><tr><th scope="col"><span class="visually-hidden">Metric</span></th>${headers}</tr></thead><tbody>${posRow}${aiRow}</tbody></table></div>`;
  } else if (keyword && serpError === NEEDS_LOGIN) {
    // Neutral, as in Search Google: a missing login is not an error, and the rest of the comparison stands.
    serpBlock = `<div class="notice"><strong>${escapeHtml(serpNoticeTitle(serpError, keyword))}</strong>
      <div>The comparison below doesn't need it.</div>
      <div class="actions"><button type="button" class="secondary-btn" data-action="open-options" data-section="h-dfs">Open Settings</button></div></div>`;
  } else if (keyword && serpError === NEEDS_PERMISSION) {
    serpBlock = dfsPermissionNotice({ announce: false }).replace('data-grant="dataforseo"', 'data-grant="dataforseo" data-retry="run-compare"');
  } else if (keyword && serpError) {
    serpBlock = errorBox(serpNoticeTitle(serpError, keyword), serpError, '', { announce: false });
  }

  const typeKey = (t) => (Array.isArray(t) ? t.join(',') : String(t));
  const allTypes = [...new Set(active.flatMap((s) => (s.data.schemaTypes || []).map(typeKey)))].sort();
  const schemaRows = allTypes.map((type) => `<tr><th scope="row">${escapeHtml(type)}</th>${active.map((s) => {
    const has = (s.data.schemaTypes || []).some((t) => typeKey(t) === type);
    return `<td>${has ? tag('yes', 'good') : '<span class="muted">no</span>'}</td>`;
  }).join('')}</tr>`).join('');
  const meTypes = new Set((active[0].data.schemaTypes || []).map(typeKey));
  const missing = [...new Set(active.slice(1).flatMap((s) => (s.data.schemaTypes || []).map(typeKey)))].filter((t) => !meTypes.has(t));

  return `
    ${serpBlock}
    ${table('Title and meta', `
      ${textRow('Title', (d) => d.title)}
      ${lenRow('Title length', 'title')}
      ${textRow('Description', (d) => d.description)}
      ${lenRow('Description length', 'description')}
      ${textRow('Canonical', (d) => d.canonical)}
      ${textRow('Robots', (d) => d.robots || 'not set')}
      ${textRow('Language', (d) => d.lang)}`)}
    ${table('Headings', `
      ${textRow('H1', (d) => (d.h1s || []).join(' | '))}
      ${numRow('H1 count', (d) => d.h1Count)}
      ${numRow('H2 count', (d) => d.h2Count)}
      ${numRow('H3 count', (d) => d.h3Count)}`)}
    ${table('Content and links', `
      ${numRow('Words', (d) => d.wordCount)}
      ${numRow('Links', (d) => d.links)}
      ${numRow('Images', (d) => d.images)}
      ${numRow('Images without alt', (d) => d.imagesWithoutAlt, 'lower')}`)}
    ${allTypes.length ? `${table('Structured data', schemaRows)}
      ${missing.length ? `<p class="muted">Competitors use ${plural(missing.length, 'type')} you don't: ${missing.map((m) => `<strong>${escapeHtml(m)}</strong>`).join(', ')}</p>` : ''}` : ''}
    <div class="card">
      <h2>Export</h2>
      <div class="actions">
        <button type="button" class="secondary-btn" data-compare-export="copy-csv">Copy CSV</button>
        <button type="button" class="secondary-btn" data-compare-export="copy-md">Copy Markdown</button>
        <button type="button" class="secondary-btn" data-compare-export="dl-csv">Download CSV</button>
        <button type="button" class="secondary-btn" data-compare-export="dl-md">Download Markdown</button>
      </div>
    </div>`;
}

/** search: the SERP tab's search the positions come from (C4), named in the export's position row. */
function attachCompareExportHandlers(sources, serpData, keyword, search = '') {
  const active = sources.filter((s) => s.data);
  document.querySelectorAll('[data-compare-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.compareExport;
      const isCsv = kind.endsWith('csv');
      if (kind.startsWith('copy')) {
        copyWithFeedback(btn, isCsv ? buildCompareCsv(active, serpData, keyword, { search }) : buildCompareMd(active, serpData, keyword, { search }));
      } else {
        const text = isCsv
          ? buildCompareCsv(active, serpData, keyword, { forExcel: true, separator: csvSeparator, search })
          : buildCompareMd(active, serpData, keyword, { search });
        download(compareExportFilename(active, keyword, isCsv ? 'csv' : 'md'), text, isCsv ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8');
        showToast('Downloaded');
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Compare modes, and the release check (this page on another host)
// ---------------------------------------------------------------------------

/**
 * Show one Compare mode: its radio, its form and its result box ([data-compare-mode]). Another mode is one
 * more radio with its elements. An unknown mode shows the first, competitor pages.
 */
function showCompareMode(mode, { save = true } = {}) {
  const radios = [...document.querySelectorAll('input[name="compare-mode"]')];
  const radio = radios.find((r) => r.value === mode) || radios[0];
  radio.checked = true;
  document.querySelectorAll('#panel-compare [data-compare-mode]').forEach((el) => { el.hidden = el.dataset.compareMode !== radio.value; });
  if (save) setStatePath('compareMode', radio.value);
}
document.querySelectorAll('input[name="compare-mode"]').forEach((r) => {
  r.addEventListener('change', () => { if (r.checked) showCompareMode(r.value); });
});

/** The host field names the other side: staging when this tab is live, live when it shows staging. */
function showReleaseRole() {
  const staging = $('release-role').value === 'staging';
  $('release-host-label').textContent = staging ? 'Live host' : 'Staging host';
  $('release-host').placeholder = staging ? 'www.example.com' : 'staging.example.com';
}

/** The path both hosts are asked for: this tab's. */
function showReleasePath() {
  const el = $('release-path');
  if (!/^https?:/.test(pageUrl)) { el.textContent = ''; return; }
  const dropped = parseOtherHost($('release-host').value, pageUrl).droppedPath;
  el.textContent = `Same path: ${displayUrl(tabPath(pageUrl))} (from this tab)${dropped ? '. Needle uses only the host; the path comes from this tab.' : ''}`;
}

const saveRelease = () => setStatePath('release', { role: $('release-role').value, host: $('release-host').value });
$('release-role').addEventListener('change', () => { showReleaseRole(); saveRelease(); });
$('release-host').addEventListener('input', () => { showReleasePath(); saveRelease(); });

// Bumped by every release check and by Clear: a check that started before then draws nothing. A check
// that started in an audit that is over drops its answer by its ticket (auditTicket).
let releaseGen = 0;
let releaseRunning = false;
// The last result, for Copy Markdown.
let releaseModel = null;

/** A new audit, another tab, or Clear: the release check's result and its finding belonged to the one before. */
function resetRelease() {
  releaseCheck = null;
  releaseModel = null;
  rerender($('release-result'), '');
  showReleasePath();
}
onAuditStart.add(({ kept }) => {
  if (kept && releaseModel) kept.release = { check: releaseCheck, model: releaseModel, shown: [...$('release-result').childNodes] };
  resetRelease();
});
// A re-read of the same document keeps the release check's result, drawn as it was.
onSameDocument.add(({ kept }) => {
  if (!kept.release) return;
  ({ check: releaseCheck, model: releaseModel } = kept.release);
  $('release-result').replaceChildren(...kept.release.shown);
});

// Clears this mode only: Compare's competitor inputs and result stay (and its Clear leaves these alone).
onAction('clear-release', () => {
  const hadFinding = !!releaseCheck;
  releaseGen++;
  $('release-host').value = '';
  saveRelease();
  resetRelease();
  if (hadFinding) renderFindings();
});
onAction('run-release', () => whileChecking(runReleaseCheck()));
registerCopy('releaseMarkdown', () => (releaseModel ? buildReleaseMd(releaseModel) : ''));

/**
 * Load this tab's path on both hosts: the tab's own through the tab, the other through the extension page.
 * Both without cookies, and only the page and robots.txt on each.
 */
async function runReleaseCheck() {
  if (releaseRunning) return;
  const result = $('release-result');
  const typed = parseOtherHost($('release-host').value, pageUrl);
  const gen = ++releaseGen;
  if (typed.error) {
    rerender(result, errorBox(typed.error.title, typed.error.detail));
    return;
  }
  const ticket = auditTicket();
  // Refresh, another tab or Clear since the press: this answer is for what was there then.
  const stale = () => ticket.stale || gen !== releaseGen;
  releaseRunning = true;
  setBusy($('run-release'), true);
  const tab = currentTab;
  const url = pageUrl;
  const role = $('release-role').value;
  try {
    const access = await hasOrigins(ALL_SITES);
    if (stale()) return;
    if (!access) {
      rerender(result, permissionNotice(`To load this page from ${readableHost(typed.host)}, Needle has to request it from that site.`).replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="run-release"'));
      return;
    }
    const tabOrigin = new URL(url).origin;
    const tabUrl = sameHostPath(url, tabOrigin);
    const otherUrl = sameHostPath(url, typed.origin);
    rerender(result, loading(`Loading ${displayUrl(tabPath(tabUrl))} on both hosts… Keep Needle open while it runs.`));
    const [tabSide, otherSide] = await Promise.all([
      readReleaseSide(tabUrl, routedFetcher({ inPage: pageFetcher(tab.id), origin: tabOrigin, pageUrl: tabUrl }), { Parser: DOMParser }),
      readReleaseSide(otherUrl, routedFetcher({ inPage: null, extension: extensionFetcher(), origin: typed.origin, pageUrl: otherUrl }), { Parser: DOMParser })
    ]);
    if (stale()) return;
    const model = buildRelease({ tabSide, otherSide, role });
    releaseModel = model;
    rerender(result, releaseHtml(model));
    releaseCheck = model.forFindings;
    renderFindings();
    announce(model.verdict.text);
  } catch (e) {
    if (!stale()) rerender(result, errorBox('The release check failed', e?.message || ''));
  } finally {
    releaseRunning = false;
    setBusy($('run-release'), false);
  }
}

// ---------------------------------------------------------------------------
// Many pages of one site (Compare's third mode): lib/url-list.js checks them, lib/views/url-list.js draws them
// ---------------------------------------------------------------------------

// Bumped by every run and by Clear: a run that started before then draws nothing. Not the audit's
// generation: the list is about its own site, so a new audit or another tab leaves it running.
let listGen = 0;
let listAbort = null;
// The result on screen, for the exports: {result, host}.
let listShown = null;

/** The list as typed, read against the tab (for paths, and whether local addresses may be listed). */
const typedList = (tabUrl = pageUrl) => parseUrlList($('list-urls').value, { tabUrl, allowLocal: isLocalUrl(tabUrl) });
const listCacheKey = (parsed) => cacheKey('urllist', parsed.key);

function showListNote(tabUrl) {
  $('list-note').textContent = $('list-urls').value.trim() ? listNote(typedList(tabUrl)).join(' ') : '';
}

function drawUrlList(result, host, age = 0) {
  listShown = { result, host };
  rerender($('list-result'), `${cachedBanner(age, 'urllist')}${urlListHtml(result, { host })}`);
}

/** On opening: the note for the saved list, and the site's last result when it was for this same list. */
async function restoreUrlList(tabUrl) {
  if (!$('list-urls').value.trim()) return;
  showListNote(tabUrl);
  const parsed = typedList(tabUrl);
  if (!parsed.urls.length) return;
  const gen = listGen;
  const hit = await getCache(listCacheKey(parsed));
  if (!hit?.data?.result || gen !== listGen || listAbort) return;
  if ((hit.data.urls || []).join('\n') !== parsed.urls.join('\n')) return;
  drawUrlList(hit.data.result, hit.data.host || parsed.host, hit.age);
}

$('list-urls').addEventListener('input', () => {
  $('list-urls').removeAttribute('aria-invalid');
  showListNote();
  setStatePath('urlList.text', $('list-urls').value.slice(0, 20000));
});

/** Load each page of the list from its site, without cookies; nothing is requested before this press. */
async function runUrlList() {
  if (listAbort) return;
  const field = $('list-urls');
  const out = $('list-result');
  const parsed = typedList();
  const gen = ++listGen;
  const bad = listInputError(field.value, parsed);
  if (bad) {
    field.setAttribute('aria-invalid', 'true');
    rerender(out, errorBox(bad.title, bad.detail || ''));
    return;
  }
  const ctrl = new AbortController();
  listAbort = ctrl;
  setBusy($('run-list'), true);
  try {
    if (!(await hasOrigins(ALL_SITES))) {
      if (gen !== listGen) return;
      rerender(out, permissionNotice('To load the pages, Needle requests each one from its site.').replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="run-list"'));
      out.querySelector('[data-grant]')?.focus();
      return;
    }
    if (gen !== listGen) return;
    const total = parsed.urls.length;
    rerender(out, urlListRunningHtml(total, loading(urlListLoadingText(total, parsed.host))));
    const site = parsed.key;
    const allowLocal = isLocalUrl(pageUrl);
    const result = await checkUrlList(parsed.urls, {
      fetchPage: (url, signal) => fetchPageText(url, { signal, allowLocal, sameSite: (u) => listHostKey(u) === site }),
      fetchRobots: (origin, signal) => fetchPageText(`${origin}/robots.txt`, { signal, allowLocal, maxBytes: ROBOTS_MAX_BYTES, anyType: true }),
      parse: (html, url) => serverOnpage(html, url, DOMParser),
      measure: { titlePx: (t) => pixelWidth(t, SNIPPET.titleFont), descPx: (t) => pixelWidth(t, SNIPPET.descFont) },
      signal: ctrl.signal,
      onProgress: (done, n) => { const p = gen === listGen && $('list-progress'); if (p) p.textContent = `${fmtNum(done)} of ${fmtNum(n)}`; }
    });
    if (gen !== listGen) return;
    // Focus on Stop moves to the result's heading (its data-focus-fallback): the button is gone.
    drawUrlList(result, parsed.host);
    announce(stopNotice(result, parsed.host) || listVerdict(result).text);
    setCache(listCacheKey(parsed), { urls: parsed.urls, host: parsed.host, result }).catch(() => {});
  } catch (e) {
    if (gen === listGen) rerender(out, errorBox('Checking the pages failed', e?.message || ''));
  } finally {
    if (listAbort === ctrl) {
      listAbort = null;
      setBusy($('run-list'), false);
    }
  }
}
onAction('run-list', () => runUrlList());
onAction('stop-list', () => listAbort?.abort());

// Clears this mode only: Compare's other modes keep their inputs and results (and their Clear leaves these alone).
onAction('clear-list', () => {
  listGen++;
  listAbort?.abort();
  listAbort = null;
  setBusy($('run-list'), false);
  listShown = null;
  $('list-urls').value = '';
  $('list-urls').removeAttribute('aria-invalid');
  $('list-note').textContent = '';
  rerender($('list-result'), '');
  setStatePath('urlList.text', '');
});

registerCopy('listCsv', () => (listShown ? buildUrlListCsv(listShown.result) : ''));
registerCopy('listMd', () => (listShown ? buildUrlListMd(listShown.result, { host: listShown.host }) : ''));
for (const ext of ['csv', 'md']) {
  onAction(`list-download-${ext}`, () => {
    if (!listShown) return;
    const { result, host } = listShown;
    const csv = ext === 'csv';
    download(urlListFilename(host, ext), csv ? buildUrlListCsv(result, { forExcel: true, separator: csvSeparator }) : buildUrlListMd(result, { host }),
      csv ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8');
    showToast('Downloaded');
  });
}

// A page opened from the list: the toolbar popup closes as its tab opens, so the next popup starts on
// On-page, for that page's full audit. (The side panel stays, and audits the new tab.) Only marked here:
// pagehide writes it as the popup closes, and flushState would empty dirtyPaths before its own write.
document.addEventListener('click', (e) => {
  if (IS_PANEL || !e.target.closest?.('[data-list-page]')) return;
  setStatePath('activeTab', 'onpage');
});

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

let linkFilter = { kind: 'all', ctx: 'all', checkStatus: 'all' };
let imageFilter = { kind: 'all' };

const CONTEXT_LETTER = { header: 'H', nav: 'N', breadcrumb: 'B', main: 'M', sidebar: 'S', footer: 'F', other: 'O' };
// The context comes from content.js's own list (header, nav, main …); escaped all the same, like every value in HTML.
const ctxMark = (c) => `<span class="ctx-mark ctx-${escapeHtml(c)}" aria-hidden="true">${CONTEXT_LETTER[c] || '?'}</span>`;

function getFilteredLinks() {
  if (!onpageData?.links?.details) return [];
  return onpageData.links.details.filter((l) => {
    if (linkFilter.kind === 'internal' && !l.internal) return false;
    if (linkFilter.kind === 'external' && !l.external) return false;
    if (linkFilter.kind === 'nofollow' && !l.nofollow) return false;
    if (linkFilter.kind === 'broken' && !l.broken) return false;
    if (linkFilter.ctx !== 'all' && l.context !== linkFilter.ctx) return false;
    if (linkFilter.checkStatus !== 'all' && l.checkedStatus?.kind !== linkFilter.checkStatus) return false;
    return true;
  });
}

function linkCheckHint(l) {
  const cs = l.checkedStatus;
  if (!cs) return '';
  // The URL gets its own line in the code font, like the link's own URL above it (long URLs wrap there).
  // A public link that lands on the user's own network: no advice to link there (lib/link-checker.js).
  if (cs.kind === 'redirect' && cs.local) return `<div class="hint">Redirects to a local-network address, which Needle doesn't check:<div class="item-url">${escapeHtml(displayUrl(cs.finalUrl || ''))}</div></div>`;
  if (cs.kind === 'redirect' && cs.finalUrl && cs.finalUrl !== l.href) return `<div class="hint">Redirects. Link straight to the final URL:<div class="item-url">${escapeHtml(displayUrl(cs.finalUrl))}</div></div>`;
  if (cs.kind === 'ok' && cs.language && cs.finalUrl) return `<div class="hint">Looks like it opens the reader's language version. Keep this link: it works for every language.<div class="item-url">${escapeHtml(displayUrl(cs.finalUrl))}</div></div>`;
  if (cs.kind === 'broken' && cs.oneWordHost) return '<div class="hint">Not requested: an address without a dot only works on the reader\'s own network.</div>';
  if (cs.kind === 'broken') return `<div class="hint">${cs.status ? `HTTP ${cs.status}` : 'No answer'}. Fix or remove this link.</div>`;
  if (cs.kind === 'blocked') return `<div class="hint">The site refused an automated check (HTTP ${cs.status}). Open it to be sure.</div>`;
  if (cs.kind === 'timeout') return `<div class="hint">${cs.hostTimedOut ? 'Not requested: this website already gave no answer on another link.' : 'No answer within 8 seconds, twice.'} Try again later.</div>`;
  return '';
}

const CHECK_LABEL = { ok: ['works', 'good'], redirect: ['redirects', 'warn'], broken: ['broken', 'bad'], blocked: ['refused check', 'neutral'], timeout: ['timed out', 'warn'], skipped: ['not checked', 'neutral'] };

function renderLinkList() {
  const list = $('link-list');
  if (!list) return;
  const filtered = getFilteredLinks();
  if (!filtered.length) { list.innerHTML = `<p class="muted">${onpageData?.links?.details?.length ? 'No links match this filter.' : 'This page has no links.'}</p>`; return; }
  const shown = filtered.slice(0, 200);
  // rerender: the link check draws the list again, and focus on its skip button stays.
  rerender(list, `${skipButton(shown.length, 'links', 'link-items')}<ul class="item-list" id="link-items">${shown.map((l) => {
    const flags = [];
    if (l.external) flags.push(tag('external', 'info'));
    if (l.nofollow) flags.push(tag('nofollow', 'info'));
    if (l.ugc) flags.push(tag('ugc', 'info'));
    if (l.sponsored) flags.push(tag('sponsored', 'info'));
    if (l.broken) flags.push(tag('empty href', 'warn'));
    if (l.checkedStatus) {
      const [label, kind] = CHECK_LABEL[l.checkedStatus.kind] || [l.checkedStatus.kind, 'neutral'];
      flags.push(tag(l.checkedStatus.status ? `${label} (${l.checkedStatus.status})` : label, kind));
    }
    // Each locate button names its link, so a screen reader's list of buttons tells them apart.
    const row = `link-${escapeHtml(String(l.index))}`;
    return `<li class="item">
      <button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify({ kind: 'link', index: l.index, href: l.href }))}" aria-label="${escapeHtml(`Show this link on the page: ${nameBit(l.text || displayUrl(l.href))}`)}" title="Show this link on the page" aria-describedby="${row}-text ${row}-url">${ICON.locate}</button>
      <div class="item-body">
        <div class="item-meta">${ctxMark(l.context)}<span class="muted">${escapeHtml(CONTEXT_NAME[l.context] || l.context)}</span> ${flags.join(' ')}</div>
        <div class="item-title" id="${row}-text">${escapeHtml(l.text) || '<em class="muted">no link text</em>'}</div>
        <div class="item-url" id="${row}-url">${escapeHtml(displayUrl(l.href))}</div>
        ${linkCheckHint(l)}
      </div>
    </li>`;
  }).join('')}</ul>${filtered.length > 200 ? `<p class="muted">First 200 of ${fmtNum(filtered.length)} links.</p>` : ''}`);
}

async function runLinkCheck() {
  const btn = $('check-broken');
  if (!onpageData?.links?.details || !btn) return;
  const urls = [...new Set(onpageData.links.details.filter((l) => /^https?:/.test(l.href)).map((l) => l.href))];
  if (!urls.length) return;
  const key = cacheKey('linkcheck', pageId(pageUrl));
  const ticket = auditTicket();
  const access = await hasOrigins(ALL_SITES);
  if (ticket.stale) return;
  if (!access) {
    rerender($('link-check-status'), permissionNotice('To check whether links work, Needle has to request each linked page.').replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="check-broken"'));
    return;
  }
  setBusy(btn, true);
  // The check stops at MAX_LINKS (lib/link-checker.js): a bigger page hears so from the start.
  const starting = urls.length > MAX_LINKS ? `Checking the first ${fmtNum(MAX_LINKS)} of ${plural(urls.length, 'link')}…` : `Checking ${plural(urls.length, 'link')}…`;
  rerender($('link-check-status'), `${loading(starting)}<span class="muted" id="link-check-progress" aria-hidden="true"></span>`);
  try {
    const res = await sendWithRetry({ type: 'CHECK_LINKS', urls, pageUrl, viewId: viewId() });
    // Every link failed without an answer: that's the connection, not the links. Don't keep it.
    if (noConnection(res.data)) {
      if (!ticket.stale) rerender($('link-check-status'), errorBox('No internet connection', 'None of the links answered. Check the connection and try again.'));
      return;
    }
    await setCache(key, res.data);
    if (!ticket.stale) applyLinkCheckResults(res.data, 0);
  } catch (e) {
    if (!ticket.stale) rerender($('link-check-status'), errorBox('The link check stopped', e.message));
  } finally {
    setBusy(btn, false);
  }
}

/**
 * Links the link check reports without requesting them (lib/link-checker.js), and why: they aren't
 * "checked". A one-word address (http://intranet/), a local-network address on a public page, and a
 * link to a website that already gave no answer on another link.
 */
const NOT_REQUESTED = [
  [(r) => r.oneWordHost, 'link to an address without a dot', 'links to addresses without a dot'],
  [(r) => r.kind === 'skipped', 'link to a local-network address', 'links to local-network addresses'],
  [(r) => r.hostTimedOut, 'link to a website that already gave no answer', 'links to websites that already gave no answer']
];

/**
 * The link check's summary: what the requested links did, then what was not requested and why, the links past the
 * check's limit included (overLimit, linksOverLimit).
 */
function linkCheckSummary(results, overLimit = 0) {
  const notRequested = (r) => NOT_REQUESTED.some(([is]) => is(r));
  const checked = results.filter((r) => !notRequested(r));
  const count = (k) => checked.filter((r) => r.kind === k).length;
  const parts = [['ok', 'works', 'work'], ['redirect', 'redirects', 'redirect'], ['broken', 'broken', 'broken'], ['blocked', 'refused the check', 'refused the check'], ['timeout', 'timed out', 'timed out']]
    .filter(([k]) => count(k)).map(([k, one, many]) => plural(count(k), one, many));
  const reasons = NOT_REQUESTED.map(([is, one, many]) => [results.filter(is).length, one, many])
    .filter(([n]) => n).map(([n, one, many]) => plural(n, one, many));
  if (overLimit) reasons.push(`${plural(overLimit, 'link')} after the first ${fmtNum(MAX_LINKS)}`);
  return [
    checked.length || !reasons.length ? `${plural(checked.length, 'link')} checked${parts.length ? `: ${parts.join(', ')}` : ''}` : '',
    reasons.length ? `Not requested: ${reasons.join(', ')}` : ''
  ].filter(Boolean).join('. ');
}

/**
 * Show a link check's results: on each link, in the summary and in Fix this first.
 * @param {Object[]} results
 * @param {number} ageMs - how long ago a saved result was saved; 0 for a check just run
 * @param {{say?: boolean}} [opts] - say the summary (a re-read that keeps the check on screen doesn't)
 */
function applyLinkCheckResults(results, ageMs, { say = true } = {}) {
  linkCheckShown = { results, savedAt: ageMs ? Date.now() - ageMs : 0 };
  const map = new Map(results.map((r) => [r.url, r]));
  onpageData.links.details.forEach((l) => { const r = map.get(l.href); if (r) l.checkedStatus = r; });
  const summary = linkCheckSummary(results, linksOverLimit(onpageData.links.details.map((l) => l.href), results));
  rerender($('link-check-status'), `<p>${escapeHtml(summary)}${ageMs ? ` <span class="muted">(saved ${escapeHtml(formatAge(ageMs))})</span>` : ''}</p>`);
  $('check-broken').textContent = 'Check again';
  renderCheckFilters();
  renderLinkList();
  renderFindings();
  // Screen readers hear the whole summary, the links that were not requested included.
  if (say) announce(summary);
}

const FILTER_GROUP_NAME = { kind: 'Filter links by type', ctx: 'Filter links by place on the page', checkStatus: 'Filter links by check result' };
function filterButtons(group, options, current, name = FILTER_GROUP_NAME[group] || 'Filter') {
  return `<div class="filter-row" role="group" aria-label="${escapeHtml(name)}" data-filter-group="${group}">${options.map(([val, label]) =>
    `<button type="button" class="filter-btn${current === val ? ' active' : ''}" aria-pressed="${current === val}" data-filter-val="${escapeHtml(val)}">${label}</button>`).join('')}</div>`;
}

function renderCheckFilters() {
  const container = $('check-filters');
  if (!container || !onpageData?.links?.details) return;
  const d = onpageData.links.details;
  const kinds = ['ok', 'redirect', 'broken', 'blocked', 'timeout'].filter((k) => d.some((l) => l.checkedStatus?.kind === k));
  if (!kinds.length) { container.innerHTML = ''; return; }
  container.innerHTML = filterButtons('checkStatus', [['all', 'Any status'], ...kinds.map((k) => [k, `${CHECK_LABEL[k][0]} ${fmtNum(d.filter((l) => l.checkedStatus?.kind === k).length)}`])], linkFilter.checkStatus);
}

function linkHighlightFilter() {
  const filter = {
    internal: linkFilter.kind === 'internal' || linkFilter.kind === 'external' ? linkFilter.kind : 'all',
    nofollowOnly: linkFilter.kind === 'nofollow',
    brokenOnly: linkFilter.kind === 'broken',
    contexts: linkFilter.ctx === 'all' ? [] : [linkFilter.ctx]
  };
  if (linkFilter.checkStatus !== 'all') filter.hrefs = getFilteredLinks().map((l) => l.href);
  return filter;
}

async function setLinkHighlight(on) {
  try {
    const res = await safeSendTabMessage(currentTab.id, on ? { type: 'HIGHLIGHT_LINKS', filter: linkHighlightFilter() } : { type: 'UNHIGHLIGHT_LINKS' });
    setPageToggle($('toggle-links'), on);
    $('highlight-count').textContent = on ? `${res?.matched || 0} marked on the page` : '';
  } catch (e) {
    showToast(e.message);
  }
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

function getBodyImages() {
  return (onpageData?.images || []).filter(isContentImage);
}

const imgMissingAlt = (i) => i.altMissing ?? !i.alt;

function imageIssues(img) {
  const out = [];
  if (img.brokenLoad) out.push(['does not load', 'bad']);
  if (imgMissingAlt(img)) out.push(['no alt attribute', 'warn']);
  out.push(...imageSizeIssues(img, imageRules));
  if (img.lazyAboveFold) out.push(['lazy-loaded above the fold', 'warn']);
  if (img.missingDims) out.push(['no width/height (layout shift)', 'warn']);
  if (hasUncleanFilename(img.src)) out.push(['unclear file name', 'warn']);
  return out;
}

function getFilteredImages() {
  return getBodyImages().filter((i) => {
    if (imageFilter.kind === 'issues') return imageIssues(i).length > 0;
    if (imageFilter.kind === 'no-alt') return imgMissingAlt(i);
    if (imageFilter.kind === 'oversized') return i.bytes > imageRules.maxKB * 1024;
    if (imageFilter.kind === 'size') return imageSizeIssues(i, imageRules).some(([t]) => !/^over /.test(t));
    if (imageFilter.kind === 'unclean-name') return hasUncleanFilename(i.src);
    if (imageFilter.kind === 'broken') return i.brokenLoad;
    return true;
  }).sort((a, b) => (b.bytes || 0) - (a.bytes || 0));
}

function imageFilename(src) {
  if (/^data:/i.test(src)) return inlineImageLabel(src);
  try {
    const u = new URL(src);
    return decodeURIComponent(u.pathname.split('/').pop() || u.hostname || src);
  } catch {
    return src.split('?')[0].split('/').pop() || src;
  }
}

/** Read the page's images again (lazy ones may have loaded), keeping every other result. */
async function recheckImages() {
  const btn = $('recheck-images');
  if (!btn || !currentTab || !onpageData) return;
  const gen = auditGen;
  setBusy(btn, true);
  try {
    const fresh = await safeSendTabMessage(currentTab.id, { type: 'ANALYZE_ONPAGE' });
    if (gen !== auditGen || !fresh?.images) return;
    // Sizes measured earlier stay with their file.
    const bytes = new Map(onpageData.images.filter((i) => i.bytes).map((i) => [i.src, i.bytes]));
    fresh.images.forEach((i) => { if (!i.bytes && bytes.has(i.src)) i.bytes = bytes.get(i.src); });
    onpageData.images = fresh.images;
    // content.js numbered its accessibility items anew with the images: keep the two from one reading.
    onpageData.a11y = fresh.a11y;
    renderA11yCard();
    redrawImages();
    announce(lazyNote(getBodyImages()) || 'Images checked again');
    ($('recheck-images') || $('images-card')?.querySelector('summary'))?.focus({ preventScroll: true });
  } catch (e) {
    showToast(e.message);
  } finally {
    setBusy($('recheck-images'), false);
  }
}

/** The page read, without the file sizes a re-read of the same document put back (carriedSizes): what its record scores. */
function pageWithoutCarriedSizes() {
  const images = onpageData.images.map((i) => (carriedSizes.has(i) ? { ...i, bytes: 0 } : i));
  applyImageRules(images, imageRules);
  return { ...onpageData, images };
}

/**
 * Apply the image rules again and redraw what depends on them: the Images card and the verdict. Accessibility
 * basics reads alt texts, not sizes, so it stays as it is (and keeps the reader's place in it).
 */
function redrawImages() {
  applyImageRules(onpageData.images, imageRules);
  renderImagesCard();
  renderVerdict();
}

/** Draw Accessibility basics again in place, after "Check again" read the page anew: its rows count the page's images
 *  too. The row lists the reader opened stay open, as Fix this first keeps its open folds. */
function renderA11yCard() {
  const card = $('a11y-card');
  if (!card) return;
  const open = new Set([...card.querySelectorAll('details.sub[open][data-row]')].map((d) => d.dataset.row));
  const inner = a11yCardInnerHtml(onpageData, { open });
  card.hidden = !inner;
  rerender(card, inner);
}

function renderImagesCard() {
  const card = $('images-card');
  if (!card) return;
  const imgs = getBodyImages();
  const lazyNoteText = lazyNote(imgs);
  const counts = {
    issues: imgs.filter((i) => imageIssues(i).length).length,
    noAlt: imgs.filter(imgMissingAlt).length,
    oversized: imgs.filter((i) => i.bytes > imageRules.maxKB * 1024).length,
    size: imgs.filter((i) => imageSizeIssues(i, imageRules).some(([t]) => !/^over /.test(t))).length,
    unclean: imgs.filter((i) => hasUncleanFilename(i.src)).length,
    broken: imgs.filter((i) => i.brokenLoad).length
  };
  // A data: image has no server to ask, so it isn't counted (its "Measure it" button would do nothing).
  const unknownSizes = imgs.filter((i) => !i.bytes && /^https?:/.test(i.src)).length;
  const opts = [['all', `All ${imgs.length}`]];
  if (counts.issues) opts.push(['issues', `With issues ${counts.issues}`]);
  if (counts.noAlt) opts.push(['no-alt', `No alt ${counts.noAlt}`]);
  if (counts.oversized) opts.push(['oversized', `Over ${imageRules.maxKB} KB ${counts.oversized}`]);
  if (counts.size) opts.push(['size', `Size or shape ${counts.size}`]);
  if (counts.unclean) opts.push(['unclean-name', `Unclear name ${counts.unclean}`]);
  if (counts.broken) opts.push(['broken', `Not loading ${counts.broken}`]);
  const body = card.querySelector('.card-body');
  rerender(body, imgs.length
    ? `${filterButtons('kind', opts, imageFilter.kind, 'Filter images by type')}
      <div class="actions"><button type="button" class="secondary-btn copy-btn" data-copy-fn="imagesTsv">Copy as table<span class="visually-hidden"> (images)</span></button></div>
      ${(() => {
        // The Discover check, on articles only (as in Fix this first).
        const lead = discoverCheck(imgs, onpageData);
        if (!lead) return '';
        const big = lead.width >= LEAD_IMAGE_MIN_WIDTH;
        return `<p>${big ? tag(`Main image ${lead.width} px wide`, 'good')
          : lead.wideEnough ? `${tag(`Share image ${lead.shareWidth} px wide`, 'good')} <span class="muted">The largest image on the page is ${lead.width} px.</span>`
          : tag(`Main image only ${lead.width} px wide`, 'warn')}
          <span class="muted">Google recommends at least ${LEAD_IMAGE_MIN_WIDTH} px for large previews in Discover.</span></p>`;
      })()}
      ${imageRules.width ? `<p class="muted">Your size rule: ${imageRules.mode === 'exact' ? `exactly ${imageRules.width}×${imageRules.height}` : `the shape of ${imageRules.width}×${imageRules.height}`} (Settings).</p>` : ''}
      ${unknownSizes ? `<p class="muted" id="image-size-note">${plural(unknownSizes, 'file size')} unknown. <button type="button" class="link-btn" id="measure-images">${unknownSizes === 1 ? 'Measure it' : 'Measure them'}</button></p>` : ''}
      <p class="muted" id="image-size-status">${escapeHtml(imageMeasureNote)}</p>
      ${lazyNoteText ? `<p class="muted">${escapeHtml(lazyNoteText)} <button type="button" class="link-btn" id="recheck-images">Check again</button></p>` : ''}
      <div id="image-items">${imageListHtml()}</div>`
    : `<p class="muted">No content images found. Images in the header, menu, sidebar and footer, SVGs, backgrounds and images under 200 px are left out.</p>`);
  const sum = card.querySelector('.card-sum');
  if (sum) sum.innerHTML = counts.issues ? tag(`${counts.issues} with issues`, 'warn') : imgs.length ? tag('no issues', 'good') : '';
}

/**
 * May the popup load this page-chosen image (a thumbnail, the og:image or twitter:image preview)? The
 * same rule as the downloaded report (mayLoadPageImage in lib/export.js): an address written as local
 * loads only when the audited page is local too.
 */
function canPreview(src) {
  return mayLoadPageImage(src, pageUrl);
}

/** A social preview's image, or a box that says why there is none. */
function socialImage(src, none) {
  if (!src) return `<div class="social-empty">${escapeHtml(none)}</div>`;
  return canPreview(src) ? `<img src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer">` : `<div class="social-empty">${LOCAL_NOT_LOADED}</div>`;
}

const IMAGES_SHOWN = 100;
/** The image list with its skip button, drawn together so the button's count follows the filter. */
function imageListHtml() {
  const filtered = getFilteredImages();
  return `${skipButton(Math.min(filtered.length, IMAGES_SHOWN), 'images', 'image-list')}<ul class="item-list" id="image-list">${renderImageItems(filtered)}</ul>`;
}

function renderImageItems(filtered) {
  if (!filtered.length) return '<li class="muted">No images match this filter.</li>';
  // The list stops at 100: say so in the list itself, so a filter change redraws the note too.
  // Copy as table copies every image, whatever the filter.
  const more = filtered.length > IMAGES_SHOWN
    ? `<li class="muted">First ${IMAGES_SHOWN} of ${fmtNum(filtered.length)} images. Copy as table lists all ${fmtNum(getBodyImages().length)}.</li>` : '';
  return filtered.slice(0, IMAGES_SHOWN).map((img) => {
    const issues = imageIssues(img);
    const safe = isSafeHttpUrl(img.src) && !img.brokenLoad;
    const preview = safe && canPreview(img.src);
    const dims = img.naturalWidth ? `${img.naturalWidth}×${img.naturalHeight}` : 'size unknown';
    // .item-meta is a flex row: "alt:" and the alt text stay one item, so a long alt wraps after "alt:".
    // A thumbnail left out says why in the row's text, which keyboard, touch and screen reader users get too.
    return `<li class="item image-item">
      ${!safe ? '<span class="thumb thumb-empty" aria-hidden="true">✗</span>'
        : preview ? `<img class="thumb" src="${escapeHtml(img.src)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : '<span class="thumb" aria-hidden="true"></span>'}
      <div class="item-body" id="image-${escapeHtml(String(img.domIndex))}-row">
        <div class="item-title" title="${escapeHtml(img.src)}">${escapeHtml(imageFilename(img.src))}</div>
        <div class="item-meta">${[escapeHtml(dims), img.brokenLoad ? '' : /^data:/i.test(img.src) ? 'inline' : img.bytes ? escapeHtml(fmtKB(img.bytes)) : 'file size unknown', safe && !preview ? LOCAL_NO_THUMB : ''].filter(Boolean).join(' · ')}</div>
        <div class="item-meta">${imgMissingAlt(img) ? '<em>no alt attribute</em>' : img.alt ? `<span>alt: ${pageText(img.alt)}</span>` : '<span class="muted">empty alt (decorative)</span>'}</div>
        ${issues.length ? `<div class="item-meta">${issues.map(([t, k]) => tag(t, k)).join(' ')}</div>` : ''}
      </div>
      <button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify({ kind: 'image', index: img.domIndex, src: img.src }))}" aria-label="${escapeHtml(`Show this image on the page: ${nameBit(imageFilename(img.src))}`)}" title="Show this image on the page" aria-describedby="image-${escapeHtml(String(img.domIndex))}-row">${ICON.locate}</button>
    </li>`;
  }).join('') + more;
}

/** Ask servers for image sizes the browser didn't expose. Needs site access. */
async function measureImages() {
  const missing = [...new Set(getBodyImages().filter((i) => !i.bytes && /^https?:/.test(i.src)).map((i) => i.src))];
  if (!missing.length) return;
  const ticket = auditTicket();
  const access = await hasOrigins(ALL_SITES);
  if (ticket.stale) return;
  if (!access) {
    const note = $('image-size-note');
    if (note) note.outerHTML = permissionNotice('To measure image files, Needle asks each image server for the file size.').replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="measure-images"');
    document.querySelector('[data-retry="measure-images"]')?.focus({ preventScroll: true });
    return;
  }
  const btn = $('measure-images');
  const hadFocus = document.activeElement === btn;
  setBusy(btn, true);
  // The button says it is busy, in place: no line moves, and keyboard focus stays on it.
  if (btn) btn.textContent = `Measuring ${plural(missing.length, 'image')}…`;
  else if ($('image-size-status')) $('image-size-status').textContent = `Measuring ${plural(missing.length, 'image')}…`;
  try {
    const res = await sendWithRetry({ type: 'FETCH_IMAGE_SIZES', urls: missing, pageUrl, viewId: viewId() });
    if (ticket.stale) return;
    const sizes = res.data || {};
    onpageData.images.forEach((i) => {
      if (sizes[i.src] != null) i.bytes = sizes[i.src];
    });
    missing.forEach((u) => { if (sizes[u] != null) measuredBytes.set(u, sizes[u]); });
    const got = missing.filter((u) => sizes[u] != null).length;
    // Count web files, not <img> elements: a slider can show the same file twice, and a data: image has no file.
    const known = new Set(getBodyImages().map((i) => i.src).filter((s) => /^https?:/.test(s))).size - missing.length;
    imageMeasureNote = measureNote({ got, asked: Math.min(missing.length, MAX_MEASURED_IMAGES), missing: missing.length, known });
    redrawImages();
    announce(imageMeasureNote);
    // The button is gone once every size is known: keep focus in the images card.
    if (hadFocus) ($('measure-images') || $('images-card')?.querySelector('summary'))?.focus();
  } catch (e) {
    // The button and status line are the new audit's now, maybe measuring again: leave them.
    if (ticket.stale) return;
    setBusy($('measure-images'), false);
    if ($('measure-images')) $('measure-images').textContent = missing.length === 1 ? 'Measure it' : 'Measure them';
    if ($('image-size-status')) $('image-size-status').textContent = e.message;
  }
}

// ---------------------------------------------------------------------------
// On-page rendering
// ---------------------------------------------------------------------------

/**
 * Cut text to what fits in maxPx, the way Google adds an ellipsis. It cuts between characters as a
 * reader sees them (graphemes), so an emoji, a flag or a letter with its accent is never split.
 */
function truncateToPx(text, maxPx, font) {
  if (!text || pixelWidth(text, font) <= maxPx) return text || '';
  const chars = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((g) => g.segment);
  const upTo = (n) => chars.slice(0, n).join('');
  let lo = 0;
  let hi = chars.length;
  let fit = '';
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const slice = upTo(mid).replace(/\s+\S*$/, '') + '…';
    if (pixelWidth(slice, font) <= maxPx) { fit = slice; lo = mid + 1; } else { hi = mid - 1; }
  }
  return fit || upTo(20) + '…';
}

/** og:image: 1.91:1 at 1200 px wide or more is the safe size for every network. */
function ogSizeVerdict(w, h) {
  if (!w || !h) return null;
  const ratio = w / h;
  const okRatio = ratio >= 1.8 && ratio <= 2.0;
  if (w >= 1200 && okRatio) return ['good', `${w}×${h}`];
  if (w >= 600 && okRatio) return ['warn', `${w}×${h}, small (1200 px wide is best)`];
  return ['warn', `${w}×${h}, may be cropped (use 1200×630)`];
}

/**
 * The Structured data card's status. Needle validates JSON-LD only; microdata and RDFa types are listed, never
 * checked, so they never earn "valid" (docs/scores.md). A page with both says which format was validated.
 * @param {number} jsonLd - JSON-LD blocks validated
 * @param {number} errors - errors in them
 * @param {number} microdata - microdata and RDFa types found
 */
function schemaStatusTag(jsonLd, errors, microdata) {
  if (!jsonLd) return microdata ? tag('types listed', 'neutral') : tag('none found', 'warn');
  if (errors) return tag(plural(errors, 'error'), 'bad');
  return tag(microdata ? 'JSON-LD valid' : 'valid', 'good');
}

function renderOnpage(d, age) {
  const titleLen = charCount(d.title);
  const descLen = charCount(d.description);
  const titlePx = pixelWidth(d.title || '', SNIPPET.titleFont);
  const descPx = pixelWidth(d.description || '', SNIPPET.descFont);
  const host = bareHost(d.url);

  let prev = 0;
  const headingsTree = d.headings.map((h, i) => {
    const skipped = prev > 0 && h.level > prev + 1;
    const from = prev;
    prev = h.level;
    return `<li class="h-row" style="--indent:${(h.level - 1) * 14}px">
      <button type="button" class="locate" data-highlight="${escapeHtml(JSON.stringify({ kind: 'heading', index: i, level: h.level, text: h.text }))}" aria-label="${escapeHtml(`Show this heading on the page: H${h.level} ${nameBit(h.text)}`)}" title="Show this heading on the page" aria-describedby="heading-${i}-level heading-${i}-text">${ICON.locate}</button>
      <span class="h-level" id="heading-${i}-level">H${h.level}</span>
      <span class="h-text" id="heading-${i}-text">${escapeHtml(h.text) || '<em class="muted">empty heading</em>'}</span>
      ${skipped ? tag(`skips from H${from}`, 'warn') : ''}
    </li>`;
  }).join('');

  const validated = validateSchema(d.schema || []);
  const faqDupes = detectFaqDuplicates(d.schema || []);
  const jsonLdTypes = collectAllSchemaTypes(d.schema || []);
  const microdataTypes = d.microdataTypes || [];
  const allTypes = [...new Set([...jsonLdTypes, ...microdataTypes])].sort();
  const suggestions = suggestMissingSchemas(d);
  const schemaErrors = validated.reduce((n, s) => n + s.issues.filter((i) => i.level === 'error').length, 0);

  // The same author the AI tab's E-E-A-T check reads (also an @id reference to a Person node).
  const author = schemaAuthor(d.schema) || d.authorMeta || d.authorByline || '';

  const ogImage = isSafeHttpUrl(d.og?.image) ? d.og.image : '';
  let ogW = d.og?.imageWidth || 0;
  let ogH = d.og?.imageHeight || 0;
  if ((!ogW || !ogH) && ogImage) {
    const match = (d.images || []).find((i) => i.src === ogImage);
    if (match) { ogW = ogW || match.naturalWidth; ogH = ogH || match.naturalHeight; }
  }
  const ogSize = ogImage ? ogSizeVerdict(ogW, ogH) : null;
  const twitterImage = isSafeHttpUrl(d.twitter?.image) ? d.twitter.image : ogImage;
  const metaField = (label, value, extra = '') => `<div class="meta-field"><div class="meta-label">${escapeHtml(label)} ${extra}</div><div class="meta-value">${value}</div></div>`;
  const missing = (text) => `<em class="missing">${escapeHtml(text)}</em>`;
  const ctxOrder = ['header', 'nav', 'breadcrumb', 'main', 'sidebar', 'footer', 'other'];

  return `
    ${cachedBanner(age, 'onpage', { always: true })}
    <div id="verdict-slot"><div class="loading" role="status">Checking indexability…</div></div>
    <div id="findings-slot"></div>
    <div id="changes-slot"></div>

    <details class="card collapsible" open>
      <summary><h2 class="card-title">Title and description</h2></summary>
      <div class="card-body">
        ${metaField('Title', d.title ? escapeHtml(d.title) : missing('No title'),
          `${charTag(titleLen, 30, 60, 70, titlePx > 0)} ${d.title ? pixelTag(titlePx, SNIPPET.titleIdealPx, SNIPPET.titleMaxPx) : ''} ${d.title ? `<button type="button" class="icon-only copy-btn" data-copy-fn="title" aria-label="Copy title" title="Copy title">${ICON.copy}</button>` : ''}`)}
        ${metaField('Meta description', d.description ? escapeHtml(d.description) : missing('No meta description'),
          `${charTag(descLen, 70, 160, 170, descPx > 0)} ${d.description ? pixelTag(descPx, SNIPPET.descIdealPx, SNIPPET.descMaxPx) : ''} ${d.description ? `<button type="button" class="icon-only copy-btn" data-copy-fn="description" aria-label="Copy description" title="Copy description">${ICON.copy}</button>` : ''}`)}
        ${serpPreviewHtml({ title: truncateToPx(d.title || '', SNIPPET.titleMaxPx, SNIPPET.titleFont), description: truncateToPx(d.description || '', SNIPPET.descMaxPx, SNIPPET.descFont), site: siteNow(d) })}
        <p class="muted">This shows where Google would cut your title and description. Google may also show other text.</p>
        <div id="title-link-slot"></div>
        <div id="site-block-slot"></div>
        <details class="sub">
          <summary>More meta tags</summary>
          ${metaField('URL', `<span class="mono">${escapeHtml(displayUrl(d.url))}</span>`)}
          ${metaField('Canonical', d.canonical ? `<span class="mono">${escapeHtml(displayUrl(d.canonical))}</span>` : missing('No canonical'))}
          ${metaField('Robots', d.robots ? escapeHtml(d.robots) : '<span class="muted">not set (indexable by default)</span>')}
          ${metaField('Language', d.lang ? escapeHtml(d.lang) : missing('No lang attribute on <html>'))}
          ${metaField('Viewport', d.viewport ? escapeHtml(d.viewport) : missing('No viewport tag: the page is not mobile-friendly'))}
          ${metaField('Author', author ? escapeHtml(author) : '<span class="muted">not found</span>')}
          ${metaField('Meta keywords', d.keywords ? escapeHtml(d.keywords) : '<span class="muted">not set (Google ignores this tag)</span>')}
          <div class="actions">
            <button type="button" class="secondary-btn copy-btn" data-copy-fn="metaTsv">Copy as table<span class="visually-hidden"> (meta tags)</span></button>
            <button type="button" class="secondary-btn copy-btn" data-copy-fn="fullJson">Copy all data (JSON)</button>
          </div>
        </details>
      </div>
    </details>

    <details class="card collapsible" id="headings-card">
      <summary><h2 class="card-title">Headings (${fmtNum(d.headings.length)})</h2>
        ${tag(...h1Status(d.headings))}</summary>
      <div class="card-body">
        <p class="muted">${[1, 2, 3, 4, 5, 6].map((l) => `H${l}: ${fmtNum(d.headings.filter((h) => h.level === l).length)}`).join(' · ')}</p>
        <div class="actions">
          ${pageToggle('toggle-headings', 'headings')}
          <button type="button" class="secondary-btn copy-btn" data-copy-fn="headingsMarkdown">Copy as Markdown</button>
        </div>
        ${skipButton(d.headings.length, 'headings', 'h-tree')}<ul class="h-tree" id="h-tree">${headingsTree || '<li class="muted">No headings on this page.</li>'}</ul>
      </div>
    </details>

    <details class="card collapsible" id="links-card">
      <summary><h2 class="card-title">Links (${fmtNum(d.links.total)})</h2>
        <span class="muted">${fmtNum(d.links.internal)} internal · ${fmtNum(d.links.external)} external</span></summary>
      <div class="card-body">
        ${d.links.total ? `<div class="actions">
          ${pageToggle('toggle-links', 'links')}
          <button type="button" class="secondary-btn" id="check-broken">Check if links work</button>
          <button type="button" class="secondary-btn copy-btn" data-copy-fn="linksTsv">Copy as table<span class="visually-hidden"> (links)</span></button>
          <span id="highlight-count" class="muted" role="status"></span>
        </div>` : ''}
        <div id="link-check-status"></div>
        ${d.links.total ? `${filterButtons('kind', [['all', 'All'], ['internal', `Internal ${fmtNum(d.links.internal)}`], ['external', `External ${fmtNum(d.links.external)}`], ['nofollow', `Nofollow ${fmtNum(d.links.nofollow)}`], ...(d.links.broken ? [['broken', `Empty href ${fmtNum(d.links.broken)}`]] : [])], 'all')}
        ${filterButtons('ctx', [['all', 'Anywhere'], ...ctxOrder.filter((c) => d.links.byContext[c]).map((c) => [c, `${ctxMark(c)}${CONTEXT_NAME[c]} ${fmtNum(d.links.byContext[c])}`])], 'all')}` : ''}
        <div id="check-filters"></div>
        <div id="link-list"></div>
      </div>
    </details>

    <details class="card collapsible" id="images-card">
      <summary><h2 class="card-title">Content images</h2> <span class="card-sum"></span></summary>
      <div class="card-body"></div>
    </details>

    <details class="card collapsible" id="schema-card">
      <summary><h2 class="card-title">Structured data</h2>
        ${schemaStatusTag(validated.length, schemaErrors, microdataTypes.length)}
        ${suggestions.length ? tag(plural(suggestions.length, 'suggestion'), 'info') : ''}</summary>
      <div class="card-body">
        ${allTypes.length ? `<p>${allTypes.map((t) => `<span class="chip">${escapeHtml(t)}${microdataTypes.includes(t) && !jsonLdTypes.includes(t) ? ' <span class="muted">microdata or RDFa</span>' : ''}</span>`).join(' ')}</p>` : '<p class="muted">No JSON-LD, microdata or RDFa on this page.</p>'}
        ${microdataTypes.length ? `<p class="muted">Microdata and RDFa types are listed; Needle doesn't check their properties.</p>` : ''}
        ${worthAddingHtml(suggestions, d)}
        ${faqDupes.length ? `<div class="notice"><strong>${plural(faqDupes.length, 'repeated FAQ question')}</strong>
          <ul class="plain-list">${faqDupes.map((q) => `<li>"${escapeHtml(q.question)}" appears ${q.count} times</li>`).join('')}</ul>
          <div class="hint">Usually a template or plugin mistake. Keep each question once.</div></div>` : ''}
        ${validated.map((s, i) => {
          const errors = s.issues.filter((x) => x.level === 'error');
          const warns = s.issues.filter((x) => x.level === 'warn');
          return `<details class="sub"${errors.length ? ' open' : ''}>
            <summary>${escapeHtml(s.types.join(', ') || 'Unknown type')} #${i + 1} ${errors.length ? tag(plural(errors.length, 'error'), 'bad') : warns.length ? tag(plural(warns.length, 'warning'), 'warn') : tag('valid', 'good')}</summary>
            ${s.issues.length ? `<ul class="plain-list">${s.issues.map((iss) => `<li>${tag(...schemaIssueLabel(iss))} ${escapeHtml(iss.msg)}</li>`).join('')}</ul>` : ''}
            <pre class="code" tabindex="0" role="region" aria-label="${escapeHtml(`JSON-LD #${i + 1}: ${s.types.join(', ') || 'Unknown type'}`)}">${escapeHtml(JSON.stringify(s.raw, null, 2))}</pre>
          </details>`;
        }).join('')}
        <div class="actions">
          ${validated.length ? `<button type="button" class="secondary-btn copy-btn" data-copy-fn="schemaAll">Copy all JSON-LD</button>` : ''}
          <a class="link-btn" href="https://search.google.com/test/rich-results?url=${encodeURIComponent(d.url)}" target="_blank" rel="noopener noreferrer">Rich Results Test ${ICON.external}</a>
        </div>
      </div>
    </details>

    ${d.hreflang.length || d.hreflangOutsideHead ? `
    <details class="card collapsible">
      <summary><h2 class="card-title">Hreflang (${d.hreflang.length})</h2></summary>
      <div class="card-body">${renderHreflang(d)}</div>
    </details>` : ''}

    <details class="card collapsible" id="content-card">
      <summary><h2 class="card-title">Content and keywords</h2> <span class="muted">${plural(d.mainContentWordCount ?? d.wordCount, 'word')}</span></summary>
      <div class="card-body">
        ${row('Words in the main content', d.mainContentWordCount != null ? `${fmtNum(d.mainContentWordCount)} <span class="muted">(${escapeHtml(d.mainContentSelector)})</span>` : '<span class="muted">main content not detected</span>')}
        ${row('Words on the whole page', `${fmtNum(d.wordCount)} <span class="muted">incl. menus and footer</span>`)}
        ${row('Text to HTML ratio', `${d.textRatio}%`)}
        <div id="text-analysis"><div class="loading" role="status">Reading the text…</div></div>
        <h3>Check a keyword</h3>
        <div class="inline-form">
          <label class="field"><span>Keyword or phrase</span><input type="text" id="kw-input" placeholder="e.g. trail running shoes" autocomplete="off"></label>
          <button type="button" class="secondary-btn" id="kw-check">Check<span class="visually-hidden"> keyword</span></button>
        </div>
        <div id="kw-result"></div>
      </div>
    </details>

    <details class="card collapsible">
      <summary><h2 class="card-title">Social previews</h2>
        ${ogImage ? (ogSize ? tag(ogSize[1], ogSize[0]) : tag('image size unknown', 'neutral')) : tag('no og:image', 'warn')}</summary>
      <div class="card-body social-grid">
        <figure class="social-card">
          <figcaption>Facebook, LinkedIn, Slack</figcaption>
          ${socialImage(ogImage, 'No og:image')}
          <div class="social-body"><div class="muted">${escapeHtml(host)}</div><strong>${pageText(d.og?.title || d.title) || missing('No title')}</strong><div>${pageText(d.og?.description || d.description)}</div></div>
        </figure>
        <figure class="social-card">
          <figcaption>X (${escapeHtml(d.twitter?.card || 'no card type')}${!d.twitter?.title && d.og?.title ? ', uses og: tags' : ''})</figcaption>
          ${socialImage(twitterImage, 'No image')}
          <div class="social-body"><div class="muted">${escapeHtml(host)}</div><strong>${pageText(d.twitter?.title || d.og?.title || d.title) || missing('No title')}</strong></div>
        </figure>
      </div>
    </details>

    ${a11yCardHtml(d)}
  `;
}

async function loadTextAnalysis() {
  const box = $('text-analysis');
  if (!box || mainText != null) return;
  const gen = auditGen;
  try {
    const res = await safeSendTabMessage(currentTab.id, { type: 'GET_MAIN_TEXT' });
    if (gen !== auditGen) return;
    mainText = res?.text || '';
    const read = readability(mainText, res?.lang || onpageData?.lang);
    const tf = termFrequency(mainText, 10);
    const readHtml = !read.supported
      ? `<p class="muted">Readability is scored for English, Dutch, French and German pages; this page is "${escapeHtml(read.lang)}".</p>`
      : read.tooShort ? '<p class="muted">Too little text to score readability.</p>'
      : `${row('Readability', `${tag(`${read.score}/100, ${read.band}`, read.score >= 60 ? 'good' : read.score >= 30 ? 'warn' : 'bad')} <span class="muted">${escapeHtml(read.formula)}</span>`)}
         ${row('Average sentence', plural(read.avgSentence, 'word'))}
         ${row('Long sentences (25+ words)', `${fmtNum(read.longSentences)} of ${fmtNum(read.sentences)}`)}`;
    const list = (items) => items.length ? `<ol class="plain-list">${items.map((x) => `<li>${escapeHtml(x.term)} <span class="muted">${x.count}× (${x.pct}%)</span></li>`).join('')}</ol>` : '<p class="muted">None repeated.</p>';
    rerender(box, `<h3>Readability</h3>${readHtml}
      <p class="muted">A rough guide from sentence and word length. Plain language helps every reader.</p>
      <details class="sub"><summary>Most used words and phrases</summary>
        <div class="term-grid"><div><h3>Words</h3>${list(tf.words)}</div><div><h3>2-word phrases</h3>${list(tf.phrases2)}</div><div><h3>3-word phrases</h3>${list(tf.phrases3)}</div></div>
      </details>`);
  } catch (e) {
    if (gen === auditGen) rerender(box, `<p class="muted">Could not read the text: ${escapeHtml(e.message)}</p>`);
  }
}

/** @param {{quiet?: boolean}} [opts] - quiet: no announcement (the re-read's check, waitWhileTyping) */
async function checkKeyword({ quiet = false } = {}) {
  const phrase = $('kw-input')?.value.trim();
  if (!phrase || !onpageData) return;
  const gen = auditGen;
  if (mainText == null) await loadTextAnalysis();
  if (gen !== auditGen) return;
  const rows = keywordPlacement(phrase, onpageData, mainText || '');
  const found = rows.filter((r) => r.found).length;
  if (!quiet) announce(`"${phrase}" appears in ${found} of ${rows.length} places`);
  rerender($('kw-result'), `<p>"${escapeHtml(phrase)}" appears in ${found} of ${rows.length} places.</p>
    ${rows.map((r) => row(escapeHtml(r.place), `${r.found ? tag('yes', 'good') : tag('no', 'warn')} <span class="muted">${escapeHtml(r.detail)}</span>`)).join('')}
    <p class="muted">Plural forms count too. Use the phrase where it reads naturally; repeating it more doesn't help.</p>`);
}

/** Load every hreflang alternate and check status, canonical, noindex and return links. */
async function runHreflangCluster() {
  const box = $('hreflang-cluster');
  if (!box || !onpageData?.hreflang?.length) return;
  const btn = $('hreflang-check');
  // Busy while it runs: a second Enter would load every alternate again.
  if (btn?.getAttribute('aria-disabled') === 'true') return;
  const ticket = auditTicket();
  const access = await hasOrigins(ALL_SITES);
  if (ticket.stale) return;
  if (!access) {
    rerender(box, permissionNotice('To check the alternates, Needle loads each of them from its site.').replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="hreflang-check"'));
    return;
  }
  // A campaign link (?utm_…) is the same page: alternates link back to the URL without it.
  const self = withoutTracking(pageUrl);
  const total = alternatesOf(self, onpageData.hreflang).length;
  rerender(box, loading(total > CLUSTER_MAX ? `Loading the first ${CLUSTER_MAX} of ${total} alternates…` : `Loading ${plural(total, 'alternate')}…`));
  // Alternates are chosen by the page: never request addresses on the user's own network.
  const pageIsLocal = isLocalUrl(pageUrl);
  const load = async (url) => {
    if (!pageIsLocal && isLocalUrl(url)) throw new Error('local-network address, not requested');
    const r = await fetchWithTimeout(url, { credentials: 'omit', redirect: 'follow', cache: 'no-store' }, 15000);
    if (!pageIsLocal && isLocalUrl(r.url)) {
      try { await r.body?.cancel(); } catch {}
      throw new Error('redirects to a local-network address');
    }
    const html = r.ok ? (await readTextCapped(r, 2 * 1024 * 1024)).text : '';
    return { status: r.status, url: r.url || url, html, headers: { 'x-robots-tag': r.headers.get('x-robots-tag') || '' } };
  };
  const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
  setBusy(btn, true);
  let rows;
  try {
    rows = await checkHreflangCluster(self, onpageData.hreflang, load, parse);
  } finally {
    setBusy(btn, false);
  }
  if (ticket.stale) return;
  hreflangCluster = { rows, total };
  renderFindings();
  drawHreflangCluster();
}

/** Draw the alternates check's result (hreflangCluster) under its button, and say its headline unless say is false. */
function drawHreflangCluster({ say = true } = {}) {
  const box = $('hreflang-cluster');
  if (!box || !hreflangCluster) return;
  const { rows, total } = hreflangCluster;
  const bad = rows.filter((r) => r.problems.length).length;
  const partly = total > rows.length ? ` <span class="muted">Checked the first ${rows.length} of ${total} alternates.</span>` : '';
  const headline = rows.length === 1 ? (bad ? 'The alternate has problems' : 'The alternate links back')
    : bad ? `${fmtNum(bad)} of ${plural(rows.length, 'alternate')} with problems`
    : `All ${plural(rows.length, rows.length === total ? 'alternate' : 'checked alternate')} link back`;
  if (say) announce(headline);
  rerender(box, `<p>${tag(headline, bad ? 'warn' : 'good')}${partly}</p>
    <table class="data-table"><thead><tr><th scope="col" class="lang">hreflang</th><th scope="col">Alternate</th><th scope="col">Result</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td class="mono lang">${escapeHtml(r.lang)}</td><td class="mono">${escapeHtml(displayUrl(r.href))}</td><td>${r.problems.length ? r.problems.map((p) => tag(p, 'warn')).join(' ') : tag('ok', 'good')}</td></tr>`).join('')}
    </tbody></table>
    <p class="muted">Google ignores hreflang pairs that don't link back to each other.${bad ? ' Added to Fix this first.' : ''}</p>`);
}

function renderHreflang(d) {
  const issues = validateHreflang(d.hreflang, withoutTracking(pageUrl));
  if (d.hreflangOutsideHead) issues.unshift({ level: 'error', msg: `${plural(d.hreflangOutsideHead, 'hreflang link')} outside <head>`, hint: 'Google only reads hreflang links in <head>.' });
  const passed = !issues.some((iss) => iss.level !== 'info');
  const issueHtml = `${passed ? `<p>${tag('All hreflang checks passed', 'good')}</p>` : ''}${issues.length
    ? `<ul class="plain-list">${issues.map((iss) => `<li>${tag(...HREFLANG_LEVEL[iss.level])} ${escapeHtml(iss.msg)}${iss.hint ? `<div class="hint">${escapeHtml(iss.hint)}</div>` : ''}</li>`).join('')}</ul>` : ''}`;
  return `${issueHtml}<table class="data-table"><thead><tr><th scope="col" class="lang">hreflang</th><th scope="col">URL</th></tr></thead><tbody>
    ${d.hreflang.map((h) => `<tr><td class="mono lang">${escapeHtml(h.lang)}</td><td class="mono">${escapeHtml(displayUrl(h.href))}</td></tr>`).join('')}</tbody></table>
    ${d.hreflang.length > 1 ? `<div class="actions"><button type="button" class="secondary-btn" id="hreflang-check">Check the alternates</button></div><div id="hreflang-cluster"></div>` : ''}`;
}

function attachOnpageHandlers() {
  mainText = null;
  $('content-card')?.addEventListener('toggle', (e) => { if (e.target.open) loadTextAnalysis(); });
  $('kw-input')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') checkKeyword(); });
  linkFilter = { kind: 'all', ctx: 'all', checkStatus: 'all' };
  imageFilter = { kind: 'all' };
  renderLinkList();
  renderImagesCard();
}

// The fix tracker (X3): each audit starts without the last one's comparison and note; showChanges draws them.
// The first Refresh-like audit after a check-again's reload is the check's own.
onAuditStart.add(({ ticket, refresh, reason }) => {
  fixTracker = null;
  fixTrackerReady = Promise.resolve();
  renderedDone = Promise.resolve();
  // A check-again whose reload ended on this address says so under its button (startForTab, 'moved').
  fixCheckNote = reason === 'moved' ? { movedTo: pageUrl } : '';
  if (refresh && fixCheckRequested?.gen === null) fixCheckRequested.gen = ticket.gen;
});

// Title in Google: drawn with the page, again when the server check is in, and once showChanges has read
// the earlier audits. Each audit starts without the last one's same-title result.
onAuditStart.add(() => { titleLinkSame = null; });
// The last audit's noindex sentence, if it is still to come, isn't said for this one.
onAuditStart.add(() => clearTimeout(leftOutAnnounceTimer));
afterOnpage.add(() => renderTitleLink());
afterTechnical.add(() => renderTitleLink());

// Site name and favicon: drawn with the page, and again once the server check's robots.txt is in. Each
// audit tries the favicon again and starts without the last one's home page check.
onAuditStart.add(({ kept }) => {
  if (kept && homeCheck?.state !== 'loading') kept.home = homeCheck;
  faviconFailed = '';
  homeCheck = null;
});
// A re-read of the same document keeps the home page check (the Google preview draws its site name from it).
onSameDocument.add(({ kept }) => { homeCheck = kept.home || null; });
afterOnpage.add(() => renderSiteBlock());
afterTechnical.add(() => renderSiteBlock());
onAction('home-check', () => whileChecking(checkHomePage()));
// A favicon that doesn't show in the preview: the empty circle and a muted note, never a finding. The popup
// isn't Googlebot-Image: a hotlink rule, a Cross-Origin-Resource-Policy or a slow network can stop it alone.
// Error events don't bubble, so this listens while they go down to the image.
document.addEventListener('error', (e) => {
  if (e.target?.id !== 'g-favicon') return;
  faviconFailed = e.target.getAttribute('src') || '';
  rerender($('g-site'), serpSiteHtml(siteNow()));
  renderSiteBlock();
}, true);

// Each audit starts without the last one's alternates check, image sizes and image-size note, and without its link
// check on screen; a re-read of the same document keeps them (onSameDocument).
onAuditStart.add(({ kept }) => {
  if (kept) Object.assign(kept, { hreflang: hreflangCluster, sizes: { note: imageMeasureNote, bytes: measuredBytes }, links: linkCheckShown });
  hreflangCluster = null; // the hreflang card is drawn again without its check result
  imageMeasureNote = '';
  measuredBytes = new Map();
  carriedSizes = new Set();
  linkCheckShown = null;
});
onSameDocument.add(({ kept }) => {
  hreflangCluster = kept.hreflang;
  imageMeasureNote = kept.sizes.note;
  measuredBytes = kept.sizes.bytes;
  // A size the page itself now gives stays the page's.
  (onpageData.images || []).forEach((i) => {
    if (i.bytes || !measuredBytes.has(i.src)) return;
    i.bytes = measuredBytes.get(i.src);
    carriedSizes.add(i);
  });
});
afterOnpage.add(({ sameDoc }) => { if (sameDoc && hreflangCluster) drawHreflangCluster({ say: false }); });
// The saved link check comes back with the page, unless Refresh asked for a fresh look. A re-read of the same document
// keeps the one on screen, without a word: the audit says its own sentence.
afterOnpage.add(({ ticket, refresh, sameDoc, kept }) => {
  if (sameDoc && kept.links) {
    applyLinkCheckResults(kept.links.results, kept.links.savedAt ? Date.now() - kept.links.savedAt : 0, { say: false });
    return;
  }
  if (refresh) return;
  getCache(cacheKey('linkcheck', pageId(pageUrl))).then((hit) => { if (hit && !ticket.stale && onpageData) applyLinkCheckResults(hit.data, hit.age); });
});
// The server check is in: compare its raw HTML with the rendered page (nothing to compare when it failed).
afterTechnical.add(({ ticket }) => { renderedDone = loadRendered(ticket.gen); });

// Delegated handlers for everything inside the on-page panel.
$('panel-onpage').addEventListener('click', async (e) => {
  const filterBtn = e.target.closest('.filter-btn');
  if (filterBtn) {
    const groupEl = filterBtn.closest('[data-filter-group]');
    const group = groupEl.dataset.filterGroup;
    // Fix this first's filters draw the whole card again, their own row included.
    if (group === 'findings') { setFindingsFilter(filterBtn.dataset.filterVal); return; }
    groupEl.querySelectorAll('.filter-btn').forEach((b) => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
    filterBtn.classList.add('active');
    filterBtn.setAttribute('aria-pressed', 'true');
    if (filterBtn.closest('#images-card')) {
      imageFilter[group] = filterBtn.dataset.filterVal;
      $('image-items').innerHTML = imageListHtml();
    } else {
      linkFilter[group] = filterBtn.dataset.filterVal;
      renderLinkList();
      if (shownOnPage($('toggle-links'))) setLinkHighlight(true);
    }
    return;
  }
  // "Show N on page" names its finding by ID: the drawn list can be a part of the whole (top 8, a filter).
  const show = e.target.closest('[data-finding-show]');
  const finding = show && currentFindings.find((x) => x.id === show.dataset.findingShow);
  if (finding) {
    issuesShown = 'one';
    crawlerShown = null; // the finding's marks replace the crawler card's
    setIssuesButton();
    if (!(await showIssuesOnPage([finding]))) { issuesShown = false; setIssuesButton(); }
  }
});

onAction('toggle-links', (t) => setLinkHighlight(!shownOnPage(t)));
onAction('check-broken', () => whileChecking(runLinkCheck()));
onAction('measure-images', () => whileChecking(measureImages()));
onAction('kw-check', () => checkKeyword());
onAction('findings-more', () => { showAllFindings = !showAllFindings; renderFindings(); });
// "Show all findings" under a filter goes with the filter: focus goes to "All", which is now pressed.
onAction('findings-unfilter', async () => {
  const done = setFindingsFilter('all');
  $('filter-findings-all')?.focus();
  await done;
});
onAction('recheck-images', () => recheckImages());
onAction('toggle-issues', async () => {
  const on = !issuesShown;
  issuesShown = on && 'all';
  crawlerShown = null; // every finding's marks replace the crawler card's
  setIssuesButton();
  if (!(await showIssuesOnPage(filteredFindings(), on)) && on) { issuesShown = false; setIssuesButton(); }
});
onAction('hreflang-check', () => whileChecking(runHreflangCluster()));
onAction('toggle-headings', async (t) => {
  const on = !shownOnPage(t);
  try {
    await safeSendTabMessage(currentTab.id, { type: on ? 'HIGHLIGHT_HEADINGS' : 'UNHIGHLIGHT_HEADINGS' });
    setPageToggle(t, on);
  } catch (err) { showToast(err.message); }
});

registerCopy('title', () => onpageData?.title || '', 'Title copied');
registerCopy('description', () => onpageData?.description || '', 'Description copied');
/** Tab-separated table that pastes cleanly into Sheets or Excel. */
registerCopy('metaTsv', () => {
  if (!onpageData) return '';
  const d = onpageData;
  const h1s = d.headings.filter((h) => h.level === 1 && !h.hidden);
  return [
    ['url', d.url], ['title', d.title], ['title_length', charCount(d.title)],
    ['description', d.description], ['description_length', charCount(d.description)],
    ['canonical', d.canonical], ['robots', d.robots], ['lang', d.lang],
    ['og_title', d.og.title], ['og_description', d.og.description], ['og_image', d.og.image],
    ['h1', h1s.map((h) => h.text).join(' | ')], ['h1_count', h1s.length], ['word_count', d.wordCount]
  ].map((r) => r.map(sheetCell).join('\t')).join('\n');
});
registerCopy('headingsMarkdown', () => (onpageData?.headings || []).map((h) => `${'#'.repeat(h.level)} ${h.text}`).join('\n'));
registerCopy('fullJson', () => JSON.stringify({ onpage: onpageData, technical: technicalData }, null, 2));
registerCopy('issuesMarkdown', () => (onpageData ? buildIssuesMarkdown(onpageData, technicalData, { findings: currentFindings, tracker: fixTrackerModel() }) : ''), 'Issues copied as Markdown');
registerCopy('writerMarkdown', () => (onpageData ? buildWriterMarkdown(onpageData, { findings: currentFindings }) : ''), 'Content fixes copied as Markdown');
registerCopy('aiPrompt', () => (onpageData ? buildAiPrompt({ onpage: onpageData, tech: technicalData, findings: currentFindings }) : ''), 'Prompt copied: paste it into your AI assistant');
// "Copy prompt" under one finding (X20): built at the click from what is loaded, with a new nonce.
registerCopy('findingPrompt', (btn) => {
  const finding = currentFindings.find((x) => x.id === btn.dataset.finding);
  return (finding && onpageData && buildFindingPrompt({ finding, onpage: onpageData, mainText })) || '';
}, 'Prompt copied: paste it into your AI assistant');
// thin's and desc-*'s prompts carry the main text, which Needle reads on request: opening their Why and how
// starts reading it, so it is there when the reader presses Copy prompt inside that fold.
document.addEventListener('toggle', (e) => {
  const fold = e.target;
  if (fold.open && fold.matches?.('#findings-slot details.sub') && promptUsesMainText(fold.dataset.fid)) loadTextAnalysis();
}, true);
registerCopy('linksTsv', () => tsv(['URL', 'Link text', 'Region', 'Type', 'rel', 'Status'], (onpageData?.links?.details || []).map((l) => [
  l.href, l.text, CONTEXT_NAME[l.context] || l.context, l.internal ? 'internal' : l.external ? 'external' : 'other',
  [l.nofollow && 'nofollow', l.ugc && 'ugc', l.sponsored && 'sponsored'].filter(Boolean).join(' '),
  l.checkedStatus ? `${l.checkedStatus.kind}${l.checkedStatus.status ? ' ' + l.checkedStatus.status : ''}` : ''
])), 'Links copied: paste into a spreadsheet');
registerCopy('imagesTsv', () => tsv(['URL', 'Alt', 'Width', 'Height', 'KB', 'Issues'], getBodyImages().map((i) => [
  i.src, (i.altMissing ?? !i.alt) ? '(no alt attribute)' : i.alt, i.naturalWidth || '', i.naturalHeight || '',
  i.bytes ? (i.bytes / 1024).toFixed(1) : '', imageIssues(i).map(([t]) => t).join('; ')
])), 'Images copied: paste into a spreadsheet');
registerCopy('schemaAll', () => JSON.stringify((onpageData?.schema || []).map((s) => s.raw), null, 2));
// X16: Copy builds the starter again at the click from the page as it is loaded (pure functions), so it never
// writes a stale one; with the moment it was drawn (data-now), so after midnight it is still the one shown. A
// starter the page no longer suggests, or one that isn't ready, says it couldn't copy.
const starterCopy = (btn) => {
  const suggestion = onpageData && suggestMissingSchemas(onpageData).find((s) => s.type === btn.dataset.suggestion);
  const starter = suggestion && buildStarters(suggestion, onpageData, { now: Number(btn.dataset.now) || Date.now() })[Number(btn.dataset.starter) || 0];
  if (!starter || !starterStatus(starter, checkStarter(starter)).canCopy) { showToast('Could not copy'); return ''; }
  return starterText(starter);
};
registerCopy('schemaStarter', starterCopy, "Starter copied: add it to the page's HTML, then test it");
registerCopy('schemaStarterFill', starterCopy, 'Starter copied: fill in the REPLACE values, then test it');

// ---------------------------------------------------------------------------
// Technical rendering
// ---------------------------------------------------------------------------

/** Snippet and AI controls, when the server turned Needle's check away: what it reads, and why only that. */
const SNIPPET_HEADER_UNVERIFIED = "Only the robots meta tag is read here: Needle's check didn't get the page, so its X-Robots-Tag header isn't verified.";

function renderTechnical(d, age) {
  // A bot check, 429 or 503 on Needle's check (checkTurnedAway) is a warning with a note, as the verdict says "Not verified".
  const away = checkTurnedAway(d);
  const statusTag = !d.status ? tag('not reachable', 'bad')
    : away ? `${tag(String(d.status), 'warn')} <span class="muted">${escapeHtml(away.note)}</span>`
      : tag(String(d.status), d.status < 300 ? 'good' : d.status < 400 ? 'warn' : 'bad');
  // Such an answer's redirect, the address it ended on and its X-Robots-Tag are its own: shown as they came, as
  // information with a note, and never read as the page's rules (pageRobotsHeader), as the verdict and the AI card don't.
  const awayNote = away ? ` <span class="muted">${escapeHtml(notVerifiedNote(away))}</span>` : '';
  const rawXrt = d.headers['x-robots-tag'];
  const xrt = pageRobotsHeader(d);
  const robots = d.robotsTxt || {};
  // A crawler's robots.txt verdict for this URL. allowed null: the rules were too many to check in time, no verdict either way.
  const robotsVerdict = (v) => v.allowed === null
    ? `${tag('not checked', 'neutral')} <span class="muted">${escapeHtml(ROBOTS_NOT_CHECKED_NOTE)}</span>`
    : v.allowed ? tag('allowed', 'good') : `${tag('blocked', 'bad')} <span class="mono">${escapeHtml(v.rule || '')}</span>`;
  return `
    ${cachedBanner(age, 'onpage', { always: true })}
    <div class="card">
      <h2>Server answer</h2>
      ${d.fetchError ? `<p class="muted">${escapeHtml(d.fetchError)}</p>` : ''}
      ${row('HTTP status', statusTag)}
      ${row('Final URL', `<span class="mono">${escapeHtml(displayUrl(d.finalUrl))}</span>${d.redirected ? awayNote : ''}`)}
      ${row('Redirects', d.redirected ? `${tag('this URL redirects', away ? 'info' : 'warn')}${awayNote}` : 'none')}
      ${refreshRowsHtml(d)}
      ${row('X-Robots-Tag', rawXrt ? `${tag(rawXrt, !away && robotsBlocksIndexing(rawXrt) ? 'bad' : 'info')}${awayNote}` : '<span class="muted">not set</span>')}
      ${row('HTTPS', /^https:/.test(d.finalUrl) ? tag('yes', 'good') : tag('no', 'bad'))}
      ${row('HSTS', d.headers['strict-transport-security'] ? tag('on', 'good') : '<span class="muted">not set</span>')}
      <div class="actions"><button type="button" class="secondary-btn" id="variants-check">Check http, https and www versions</button></div>
      <div id="variants-result"></div>
      <div class="actions"><button type="button" class="secondary-btn" id="missing-page-check">Check how a missing page answers</button></div>
      <div id="missing-page-result"></div>
      ${onpageData ? row('Mixed content', onpageData.mixedContent?.length
        ? `${tag(plural(onpageData.mixedContent.length, 'http: file'), 'bad')}<ul class="plain-list mono">${onpageData.mixedContent.slice(0, 5).map((m) => `<li>${escapeHtml(m.url)}</li>`).join('')}</ul>`
        : /^https:/.test(d.finalUrl) ? tag('none', 'good') : '<span class="muted">not an https page</span>') : ''}
    </div>

    ${onpageData ? (() => {
      const dirs = snippetDirectives(onpageData.robots, xrt);
      const limited = dirs.some(limitsSnippets) || onpageData.dataNosnippetCount > 0;
      // The page's own rules for Copilot, dated (Bing changes what it reads on 1 February and after 1 March 2027).
      const copilot = copilotRow(copilotUse(onpageData.robots, xrt, d.robotsTxt, new Date()));
      return `<div class="card">
      <h2>Snippet and AI controls</h2>
      <p class="muted">These limit what Google may quote in results and in AI Overviews.</p>
      ${row('Directives', dirs.length ? dirs.map((x) => tag(x, limitsSnippets(x) ? 'warn' : 'info')).join(' ') : `<span class="muted">${away ? 'none in the robots meta tag' : 'none (Google may quote freely)'}</span>`)}
      ${away ? `<div class="hint">${escapeHtml(SNIPPET_HEADER_UNVERIFIED)}</div>` : ''}
      ${copilot ? row('Microsoft Copilot', `${copilot.status ? tag(...copilot.status) : ''}${copilot.notes.map((n) => `<div class="hint">${escapeHtml(n)}</div>`).join('')}`) : ''}
      ${row('data-nosnippet', `${onpageData.dataNosnippetCount ? `${plural(onpageData.dataNosnippetCount, 'element')} kept out of snippets` : '<span class="muted">none</span>'}${onpageData.dataNosnippetIgnored ? `<div class="hint">${fmtNum(onpageData.dataNosnippetIgnored)} more on other elements, which Google ignores: use it on a span, div or section.</div>` : ''}`)}
      ${limited ? '<div class="hint">Some text may not be quoted in search snippets or AI answers. Check that this is intended.</div>' : ''}
    </div>`;
    })() : ''}

    <div class="card">
      <h2>robots.txt</h2>
      ${row('File', robots.ok ? tag('found', 'good') : robots.status >= 400 && robots.status < 500 && robots.status !== 429 ? '<span class="muted">none (everything allowed)</span>' : tag(robots.status ? `HTTP ${robots.status}` : 'not reachable', 'warn'))}
      ${robots.pathAllowed ? row('This URL for Googlebot', robotsVerdict(robots.pathAllowed)) : ''}
      ${robots.bingAllowed ? row('This URL for Bingbot', robotsVerdict(robots.bingAllowed)) : ''}
      ${row('Sitemaps listed', robots.sitemaps?.length ? fmtNum(robots.sitemaps.length) : '<span class="muted">none</span>')}
      ${robots.sitemaps?.length ? `<ul class="plain-list mono">${robots.sitemaps.slice(0, 10).map((s) => `<li>${escapeHtml(listedLine(s))}</li>`).join('')}</ul>${robots.sitemaps.length > 10 ? `<p class="muted">…and ${fmtNum(robots.sitemaps.length - 10)} more. The downloaded report lists them all.</p>` : ''}` : ''}
      ${robots.ok ? `<details class="sub"><summary>Show robots.txt</summary><pre class="code" tabindex="0" role="region" aria-label="robots.txt">${escapeHtml((robots.text || '').slice(0, 20000))}</pre></details>` : ''}
      ${robotsTryFormHtml({ hint: initialDraft(d.robotsTxt || null).hint })}
    </div>

    <div class="card" id="sitemap-card">${sitemapCardHtml(d)}</div>

    <div class="card">
      <h2>Response headers</h2>
      ${Object.keys(d.headers).length ? Object.entries(d.headers).map(([k, v]) => row(`<span class="mono">${escapeHtml(k)}</span>`, `<span class="mono">${escapeHtml(v)}</span>`)).join('') : '<p class="muted">None of the usual SEO headers were sent.</p>'}
    </div>

    <div id="rendering-slot"></div>
    ${onpageData ? platformCardHtml(onpageData) : ''}
  `;
}

/**
 * "Allow access to websites" for a sitemap on another site; `retry` runs after the grant, and focus goes to the
 * element `focus` names (by default the one `retry` names).
 */
const allowSitesButton = (retry, focus = '') => `<div class="actions"><button type="button" class="secondary-btn" data-grant="all-sites" data-retry="${retry}"${focus ? ` data-focus="${focus}"` : ''}>Allow access to websites</button></div>`;

/** The extension page's fetcher for other sites, when the user allowed access to websites (lib/fetch-router.js). */
const crossSiteFetcher = async () => ((await hasOrigins(ALL_SITES)) ? extensionFetcher() : null);

/**
 * The Sitemap card: its rows, then "Is this page in the sitemap?" and its result. A re-read redraws the rows only.
 */
function sitemapCardHtml(d) {
  return `<h2>Sitemap</h2>
      <div id="sitemap-rows">${sitemapRowsHtml(d.sitemap || {})}</div>
      ${d.sitemap?.ok || d.robotsTxt?.sitemaps?.length ? `<div class="actions"><button type="button" class="secondary-btn" id="sitemap-check">Is this page in the sitemap?</button></div><div id="sitemap-result"></div>` : ''}`;
}

/**
 * The Sitemap card's rows. A sitemap on another site that Needle may not read yet offers access, quietly: the
 * card is drawn on every audit, so it announces nothing. `reading`: the re-read after the grant is running.
 */
function sitemapRowsHtml(s, { reading = false } = {}) {
  // A robots.txt line that isn't a full address is named as written, else the address's path (lib/technical.js).
  const path = sitemapLabel(s);
  const host = s.host ? nameBit(readableHost(s.host)) : '';
  // "on another site, not checked" names its site in the hint below instead.
  const where = host && !(s.unchecked && s.needsAccess) ? ` <span class="muted">on ${escapeHtml(host)}</span>` : '';
  const notes = [{ rss: 'RSS feed', atom: 'Atom feed', text: 'text file' }[s.format], s.compressed && 'compressed (.gz)']
    .filter(Boolean).map((n) => ` <span class="muted">${escapeHtml(n)}</span>`).join('');
  const accessHost = s.needsAccess ? escapeHtml(nameBit(readableHost(s.accessHost || s.host || ''))) : '';
  const offer = !s.needsAccess ? ''
    : reading ? loading('Reading the sitemap…')
    : `<div class="hint">${s.accessHost ? 'robots.txt also names a sitemap on' : "It's on"} <span class="wrap-anywhere">${accessHost}</span>. Needle can read it with access to websites.</div>${allowSitesButton('sitemap-read', 'sitemap-check')}`;
  // A break after each "/" but the first, and after each "_" (a hyphen gives one already): a long path wraps there, and
  // inside a part only when it is wider than the column (.row .k wraps anywhere, R-D-2). With text-wrap: pretty on the
  // label a real path rarely ends with a letter or two, or a lone "/", on a line of its own (R-1F-1, R-E-1, measured as K4).
  return `${row(`<span class="sitemap-path">${escapeHtml(path).replace(/(?!^)\//g, '/<wbr>').replaceAll('_', '_<wbr>')}</span>`, s.ok ? `${tag('valid', 'good')}${notes}${where}`
        // On another site, compressed in a way Needle can't unpack, or not a web address: no sign of a problem.
        : `${tag(s.reason || 'not found', s.unchecked ? 'neutral' : 'warn')}${where}`)}
      ${offer}
      ${s.urlCount != null ? row(s.isIndex ? 'Sitemaps in this index' : 'URLs listed', `${fmtNum(s.urlCount)}${s.truncated ? ' <span class="muted">(first 5 MB)</span>' : ''}`) : ''}`;
}

/**
 * After the user allowed access to websites: read the sitemap again, also on another site, and keep it. The card
 * says it is reading meanwhile; a new audit that starts before the answer comes drops it. `announce`: say the
 * result (the card's own Allow); otherwise the card changes quietly.
 */
async function rereadSitemap({ announce: say = true } = {}) {
  const data = technicalData;
  const rows = $('sitemap-rows');
  if (!data || !currentTab || !rows || rows.querySelector('.loading')) return;
  const gen = auditGen;
  rerender(rows, sitemapRowsHtml(data.sitemap || {}, { reading: true }));
  let sitemap;
  try {
    sitemap = await readSitemaps(pageUrl, data.robotsTxt || { sitemaps: [] }, pageFetcher(currentTab.id), { crossFetcher: await crossSiteFetcher() });
  } catch (e) {
    if (gen === auditGen && technicalData === data) rerender($('sitemap-rows'), `${sitemapRowsHtml(data.sitemap || {})}${errorBox('Needle could not read the sitemap again', e.message, '', { announce: say })}`);
    return;
  }
  if (gen !== auditGen || technicalData !== data) return;
  const updated = { ...data, sitemap };
  technicalData = updated;
  rerender($('sitemap-rows'), sitemapRowsHtml(sitemap));
  renderFindings();
  const host = sitemap.host ? `, on ${nameBit(readableHost(sitemap.host))}` : '';
  if (say) announce(`Sitemap: ${sitemap.ok ? 'valid' : sitemap.reason || 'not found'}${host}`);
  // Saved too, so Needle opened again within 15 minutes doesn't offer access that is already granted. The saved
  // server check keeps its own time: only the sitemap was read again. One that was never saved stays unsaved.
  const key = cacheKey('technical', pageId(pageUrl));
  const saved = await getCache(key);
  if (saved && technicalData === updated) setCache(key, updated, { ts: saved.ts });
}

async function runSitemapCheck() {
  const box = $('sitemap-result');
  if (!box || !technicalData) return;
  // Busy while it runs: a second click would read up to 15 sitemap files again.
  const btn = $('sitemap-check');
  if (btn?.getAttribute('aria-disabled') === 'true') return;
  setBusy(btn, true);
  try { await sitemapCheck(box); } finally { setBusy(btn, false); }
}

async function sitemapCheck(box) {
  const origin = (() => { try { return new URL(pageUrl).origin; } catch { return ''; } })();
  const starts = technicalData.robotsTxt?.sitemaps?.length ? technicalData.robotsTxt.sitemaps : [technicalData.sitemap?.url || `${origin}/sitemap.xml`];
  rerender(box, loading('Reading the sitemaps…'));
  const gen = auditGen;
  try {
    const r = await findInSitemaps(withoutTracking(pageUrl), starts, pageFetcher(currentTab.id), { crossFetcher: await crossSiteFetcher() });
    if (gen !== auditGen) return;
    // At Needle's limit of files, never "not listed": the page may be in one it didn't read (sitemapCheckLine).
    const line = sitemapCheckLine(r);
    announce(line.said);
    // Why files couldn't be read, and the button that lets Needle read those on another site.
    const hint = sitemapCheckHint(r);
    const why = `<div class="hint">${escapeHtml(hint.text)}</div>${hint.offerAccess ? allowSitesButton('sitemap-check') : ''}`;
    rerender(box, r.found
      // The file's address, cut at 200 characters: a hostile sitemap index can list one of a million (review, 17 December).
      ? `<p>${tag(line.tag, line.kind)} in <span class="mono wrap-anywhere">${escapeHtml(lineAsWritten(displayUrl(r.sitemap)))}</span></p>`
      : `<p>${tag(line.tag, line.kind)}${line.note ? ` <span class="muted">${escapeHtml(line.note)}</span>` : ''}</p>${why}`);
  } catch (e) {
    rerender(box, errorBox('The sitemap check failed', e.message));
  }
}

async function runVariantsCheck() {
  const box = $('variants-result');
  if (!box) return;
  const btn = $('variants-check');
  if (btn?.getAttribute('aria-disabled') === 'true') return;
  setBusy(btn, true);
  try { await variantsCheck(box); } finally { setBusy(btn, false); }
}

async function variantsCheck(box) {
  const ticket = auditTicket();
  const access = await hasOrigins(ALL_SITES);
  if (ticket.stale) return;
  if (!access) {
    rerender(box, permissionNotice('http and https count as different sites, so Needle needs access to request both.').replace('data-grant="all-sites"', 'data-grant="all-sites" data-retry="variants-check"'));
    return;
  }
  rerender(box, loading(variantsLoadingText(pageUrl)));
  const r = await checkHostVariants(pageUrl);
  if (ticket.stale) return;
  // Each version: no answer (offline, a wrong address, a timeout), an HTTP error, or a page.
  const noAnswer = r.variants.filter((v) => v.error || !v.status).length;
  const httpErrors = r.variants.filter((v) => !v.error && v.status >= 400);
  const pages = r.variants.length - noAnswer - httpErrors.length;
  const codes = `HTTP ${[...new Set(httpErrors.map((v) => v.status))].join(', ')}`;
  // One headline, shown and announced, so the screen and the screen reader say the same.
  let headline = 'Versions end on different URLs';
  let kind = 'bad';
  if (r.consistent) {
    [headline, kind] = [`All versions end on ${r.target}`, 'good'];
  } else if (!pages) {
    // Nothing to compare: say what happened, and claim nothing about redirects.
    const why = !httpErrors.length ? 'none of them answered'
      : !noAnswer ? `all answered with an error (${codes})`
      : `${fmtNum(httpErrors.length)} answered with an error (${codes}), ${fmtNum(noAnswer)} did not answer`;
    [headline, kind] = [`Needle could not check the versions: ${why}`, 'neutral'];
  } else if (r.target) {
    const failed = [
      httpErrors.length && `${plural(httpErrors.length, 'version')} ${httpErrors.length === 1 ? 'answers' : 'answer'} with an error (${codes})`,
      noAnswer && `${plural(noAnswer, 'version')} could not be checked`
    ].filter(Boolean).join(', ');
    [headline, kind] = [`${failed}; ${pages === 1 ? 'the other ends on' : 'the others end on'} ${r.target}`, httpErrors.length ? 'bad' : 'warn'];
  }
  announce(headline);
  rerender(box, `<p>${tag(headline, kind)}</p>
    <table class="data-table"><thead><tr><th scope="col">You type</th><th scope="col">You end on</th></tr></thead><tbody>
    ${r.variants.map((v) => `<tr><td class="mono">${escapeHtml(displayUrl(v.url))}</td><td class="mono">${v.error ? tag(v.error, 'bad') : `${escapeHtml(displayUrl(v.finalUrl))} <span class="muted">${v.status}</span>`}</td></tr>`).join('')}
    </tbody></table>
    ${r.consistent || !pages ? '' : '<div class="hint">Redirect every version (http and https, with and without www) to one address with a permanent (301) redirect.</div>'}`);
}

onAction('sitemap-check', () => whileChecking(runSitemapCheck()));
onAction('variants-check', () => whileChecking(runVariantsCheck()));
// A re-read of the same document keeps the sitemap and http/https/www results, drawn as they were (a check still
// running has none: the re-read waited for it, rereadAfterChecks).
const RESULT_BOXES = ['sitemap-result', 'variants-result'];
onAuditStart.add(({ kept }) => {
  if (kept) kept.shown = Object.fromEntries(RESULT_BOXES.map((id) => [id, $(id) && !$(id).querySelector('.loading') ? [...$(id).childNodes] : []]));
});
afterTechnical.add(({ sameDoc, kept }) => {
  if (!sameDoc) return;
  Object.entries(kept.shown).forEach(([id, nodes]) => { if (nodes.length && $(id)) $(id).replaceChildren(...nodes); });
});

// How a missing page answers (X19). The last result, for Fix this first and the report: null until the
// check ran in this audit. Nothing is requested before the click.
let missingPage = null;
onAuditStart.add(({ kept }) => {
  if (kept) kept.missingPage = missingPage;
  missingPage = null;
});
onSameDocument.add(({ kept }) => { missingPage = kept.missingPage || null; });
afterTechnical.add(({ sameDoc }) => { if (sameDoc && missingPage && $('missing-page-result')) rerender($('missing-page-result'), missingPageHtml(missingPage)); });

/**
 * Ask this site for a made-up address, once per click (a new address each time): through the tab (same
 * origin, no cookies), and through the extension page only when the tab got no answer and access to websites
 * was granted (lib/missing-page.js).
 */
async function runMissingPageCheck() {
  const box = $('missing-page-result');
  const btn = $('missing-page-check');
  if (!box || btn?.getAttribute('aria-disabled') === 'true') return;
  setBusy(btn, true);
  const ticket = auditTicket();
  try {
    rerender(box, loading('Requesting a made-up address on this site…'));
    const extension = await crossSiteFetcher();
    if (ticket.stale) return;
    const result = await checkMissingPage(pageUrl, { inPage: pageFetcher(currentTab.id), extension, pageRaw: technicalData?.raw || null });
    if (ticket.stale) return;
    missingPage = result;
    rerender(box, missingPageHtml(result));
    announce(result.headline);
    renderFindings();
  } finally {
    setBusy(btn, false);
  }
}
onAction('missing-page-check', () => whileChecking(runMissingPageCheck()));

// robots.txt "Try a change" (X8). Drafts live here only, never in chrome.storage: one per site (origin), so a page
// on another site never shows this site's edit, and the edit is back when the side panel returns to the site. A
// draft exists only for a site where the reader pressed Try a change. {text, seed, paths, open}: seed is the text
// the editor started with, and a draft still equal to it follows the live file (unreadable before, or published
// since). A draft keeps up with typing and is put back, with the caret, when the Technical tab is drawn again.
const robotsDrafts = new Map();
const siteOrigin = () => { try { return new URL(pageUrl).origin; } catch { return ''; } };
const robotsDraft = () => robotsDrafts.get(siteOrigin()) || null;
/** The tester's field or button that had focus when an audit started, with the caret: given back after the redraw. */
let robotsTryFocus = null;
const ROBOTS_TRY_IDS = ['robots-try', 'robots-try-text', 'robots-try-paths', 'robots-try-run', 'robots-try-copy'];

/** Show this site's draft in the box (values through .value, never as HTML), open or closed as the reader left it. */
function showRobotsDraft() {
  const box = $('robots-try-box');
  const draft = robotsDraft();
  if (!box || !draft) return;
  $('robots-try-text').value = draft.text;
  $('robots-try-paths').value = draft.paths;
  box.hidden = !draft.open;
  $('robots-try').setAttribute('aria-expanded', String(draft.open));
}

onAction('robots-try', () => {
  if (!$('robots-try-box') || !technicalData) return;
  let draft = robotsDraft();
  if (!draft) {
    const text = initialDraft(technicalData.robotsTxt || null).text;
    draft = { text, seed: text, paths: prefillPath(robotsPath(), pageUrl), open: false };
    robotsDrafts.set(siteOrigin(), draft);
  }
  draft.open = !draft.open;
  showRobotsDraft();
});
document.addEventListener('input', (e) => {
  const field = e.target.id === 'robots-try-text' ? 'text' : e.target.id === 'robots-try-paths' ? 'paths' : null;
  const draft = field && robotsDraft();
  if (draft) draft[field] = e.target.value;
});
onAuditStart.add(() => {
  const el = document.activeElement;
  robotsTryFocus = ROBOTS_TRY_IDS.includes(el?.id) ? { id: el.id, start: el.selectionStart, end: el.selectionEnd } : null;
});
afterTechnical.add(() => {
  const draft = robotsDraft();
  if (!draft || !$('robots-try-box') || !technicalData) return;
  if (draft.text === draft.seed) draft.text = draft.seed = initialDraft(technicalData.robotsTxt || null).text;
  showRobotsDraft();
  // Focus comes back only when the redraw took it away, never from where the reader moved it since.
  const el = robotsTryFocus && (draft.open || robotsTryFocus.id === 'robots-try') && $(robotsTryFocus.id);
  if (el && (!document.activeElement || document.activeElement === document.body)) {
    el.focus();
    if (typeof robotsTryFocus.start === 'number') el.setSelectionRange(robotsTryFocus.start, robotsTryFocus.end);
  }
  robotsTryFocus = null;
});
/** The tester's box when it is open with focus in it, for the view's own re-read to keep (drawTechnical); else null. */
function robotsTryToKeep() {
  const box = $('robots-try-box');
  return box && !box.hidden && box.contains(document.activeElement) ? box : null;
}

/** The kept box takes the new box's note on the live file (initialDraft's, from this server check) and the editor's description with it. */
function takeLiveHint(kept, fresh) {
  kept.querySelector('#robots-try-live-hint')?.remove();
  const hint = fresh.querySelector('#robots-try-live-hint');
  if (hint) kept.querySelector('#robots-try-hint')?.after(hint);
  const describedBy = fresh.querySelector('#robots-try-text')?.getAttribute('aria-describedby');
  if (describedBy) kept.querySelector('#robots-try-text')?.setAttribute('aria-describedby', describedBy);
}

/**
 * Draw the Technical tab. kept: the tester's box when the side panel reads the page again on its own while the
 * reader is in it (robotsTryToKeep). It stays the node it is, so keys typed meanwhile go on into it (never to the
 * 1–6 tab shortcuts) and focus and caret stay put: under the loading line while the server check runs (waiting,
 * its Test button busy: a test needs that check's robots.txt), then in the new box's place. Without a new box (the
 * server check failed) it goes with the rest. A test's result goes too: it was for the last server check.
 * @param {string} html
 * @param {HTMLElement|null} [kept]
 * @param {{waiting?: boolean}} [opts]
 */
function drawTechnical(html, kept = null, { waiting = false } = {}) {
  const focused = kept?.contains(document.activeElement) ? document.activeElement : null;
  const caret = typeof focused?.selectionStart === 'number' ? [focused.selectionStart, focused.selectionEnd, focused.selectionDirection] : null;
  rerender($('panel-technical'), html);
  if (!kept) return;
  const fresh = $('robots-try-box');
  if (fresh) {
    takeLiveHint(kept, fresh);
    fresh.replaceWith(kept);
  } else if (waiting) {
    $('panel-technical').append(kept);
  }
  if (!kept.isConnected) return;
  kept.querySelector('#robots-try-result')?.replaceChildren();
  setBusy(kept.querySelector('#robots-try-run'), waiting);
  // The box never left: where focus is now is the reader's doing, and afterTechnical gives nothing back.
  robotsTryFocus = null;
  // In one go with the redraw: no key typed meanwhile can reach the page's shortcuts. Setting the selection again is
  // a guard only: a field keeps its selection when it is moved (jsdom does, so the tests can't show it matters).
  if (focused) {
    focused.focus({ preventScroll: true });
    if (caret) focused.setSelectionRange(...caret);
  }
}

registerCopy('robotsDraft', () => {
  const text = $('robots-try-text')?.value || '';
  // An empty editor: say so, instead of a button that does nothing.
  if (!text) showToast('Nothing to copy: the editor is empty');
  return text;
}, 'Edited robots.txt copied');

/** Test the draft against the live file for every crawler, on the paths given (lib/robots-tester.js). */
async function runRobotsTry() {
  const box = $('robots-try-result');
  const btn = $('robots-try-run');
  if (!box || !technicalData || btn?.getAttribute('aria-disabled') === 'true') return;
  const { paths, notes } = parseTestPaths($('robots-try-paths').value, pageUrl);
  if (!paths.length) {
    rerender(box, robotsTryResultHtml(null, notes));
    announce(testerHeadline(null).text);
    return;
  }
  setBusy(btn, true);
  const ticket = auditTicket();
  try {
    rerender(box, loading('Testing the change…'));
    const robots = technicalData.robotsTxt || null;
    const result = await compareRobots(robots?.ok ? robots.text || '' : '', $('robots-try-text').value, paths,
      { live: liveState(robots), cancelled: () => ticket.stale });
    if (!result || ticket.stale) return;
    rerender(box, robotsTryResultHtml(result, notes));
    announce(testerHeadline(result).text);
  } finally {
    setBusy(btn, false);
  }
}
onAction('robots-try-run', () => runRobotsTry());

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

/** History keeps this many characters of a title: a page can make its <title> megabytes long. */
const HISTORY_TITLE_MAX = 200;
/**
 * History leaves out a page whose address is longer than this. A page can make its own address megabytes
 * long too (history.pushState; the side panel audits each new address), and a cut address would open
 * another page. A sitemap may list only addresses under 2,048 characters (sitemaps.org).
 */
const HISTORY_URL_MAX = 2048;
const historyKeeps = (url) => String(url ?? '').length <= HISTORY_URL_MAX;
/** History shows this many characters of an address; its buttons keep the whole address. */
const HISTORY_SHOWN_MAX = 200;

/** The first max characters of a text, counted by code point (an emoji is never cut in half). */
function clipText(s, max) {
  let out = '';
  let n = 0;
  for (const ch of String(s ?? '')) {
    if (n++ === max) break;
    out += ch;
  }
  return out;
}

/**
 * The address as the history shows it: readable (displayUrl), cut to HISTORY_SHOWN_MAX characters with
 * "…" when longer. Each entry stores this copy; the url itself stays whole, so its links keep working.
 */
function historyShown(url) {
  const full = displayUrl(url);
  const cut = clipText(full, HISTORY_SHOWN_MAX);
  return cut.length < full.length ? `${cut}…` : cut;
}

async function saveToHistory(url, title, verdict = 'neutral', healthScore = null) {
  await withStoreLock('history', async () => {
    const { history = [] } = await chrome.storage.local.get('history');
    const previous = history.find((h) => h.url === url);
    // Keep the last *different* score, so reopening the popup doesn't reset the change.
    const previousScore = previous
      ? (previous.healthScore !== healthScore ? previous.healthScore : previous.previousScore ?? null)
      : null;
    const rest = history.filter((h) => h.url !== url && historyKeeps(h.url));
    if (historyKeeps(url)) rest.unshift({ url, shown: historyShown(url), title, verdict, healthScore, previousScore, ts: Date.now() });
    // Every entry: one saved before the limits would otherwise hold its megabytes for 49 more audits.
    await chrome.storage.local.set({ history: rest.slice(0, 50).map((h) => ({ ...h, title: clipText(h.title, HISTORY_TITLE_MAX) })) });
  });
}

function closeHistory() {
  $('history-panel').hidden = true;
  $('history-panel').removeAttribute('role');
  document.body.classList.remove('history-open');
  $('open-history').setAttribute('aria-expanded', 'false');
  $('open-history').focus();
}

async function toggleHistory() {
  const panel = $('history-panel');
  const btn = $('open-history');
  if (!panel.hidden) {
    closeHistory();
    return;
  }
  const { history = [] } = await chrome.storage.local.get('history');
  $('history-list').innerHTML = history.length
    ? `<ul class="item-list">${history.map((h) => {
        const delta = h.healthScore != null && h.previousScore != null ? h.healthScore - h.previousScore : 0;
        const verdictWord = { good: 'indexable', warn: 'check', bad: 'not indexable' }[h.verdict] || '';
        return `<li class="item history-item">
          <div class="item-body">
            <div class="item-title">${escapeHtml(h.title || 'Untitled page')}</div>
            <div class="item-url">${escapeHtml(h.shown ?? historyShown(h.url))}</div>
            <div class="item-meta muted">${escapeHtml(timeAgo(h.ts))}${h.healthScore != null ? ` · score ${h.healthScore}${delta ? ` (${delta > 0 ? '+' : ''}${delta})` : ''}` : ''}${verdictWord ? ` · ${verdictWord}` : ''}</div>
          </div>
          <div class="history-actions">
            <button type="button" class="link-btn history-here" data-url="${escapeHtml(h.url)}">Audit again here</button>
            <button type="button" class="link-btn history-open" data-url="${escapeHtml(h.url)}">New tab</button>
          </div>
        </li>`;
      }).join('')}</ul>`
    : '<p class="muted">Pages you audit show up here.</p>';
  $('history-list').querySelectorAll('.history-open').forEach((b) => b.addEventListener('click', () => {
    if (isSafeHttpUrl(b.dataset.url)) chrome.tabs.create({ url: b.dataset.url });
  }));
  // Load the page in the current tab; reopen Needle there to audit it.
  $('history-list').querySelectorAll('.history-here').forEach((b) => b.addEventListener('click', async () => {
    if (!isSafeHttpUrl(b.dataset.url) || !currentTab) return;
    await chrome.tabs.update(currentTab.id, { url: b.dataset.url });
    if (!IS_PANEL) window.close();
  }));
  panel.hidden = false;
  document.body.classList.add('history-open');
  $('history-panel').setAttribute('role', 'main');
  btn.setAttribute('aria-expanded', 'true');
  $('close-history').focus();
}

$('open-history').addEventListener('click', toggleHistory);
$('close-history').addEventListener('click', closeHistory);
confirmClick($('clear-history'), async () => {
  // A findings record still waiting for its checks draws nothing from here on (showChanges).
  historyClears++;
  await withStoreLock('history', () => withStoreLock('snapshots', () => chrome.storage.local.set({ history: [], snapshots: {} })));
  // A link right-clicked for Compare that never reached a view names a page too.
  await chrome.storage.local.remove('pendingCompare');
  // The country and language picked per website name those sites too.
  SITE_CHOICE_KEYS.forEach((k) => setStatePath(k, undefined));
  if (pageUrl) applyMarket();
  flushState();
  // Title in Google counted other pages from those snapshots: none are left, nor its finding from them.
  if (titleLinkSame && 'audited' in titleLinkSame) {
    titleLinkSame = { audited: 0, same: [] };
    renderTitleLink();
    renderFindings();
  }
  // The fix tracker compared with an audit that is gone now.
  if (fixTracker) {
    fixTracker = null;
    renderFindings();
  }
  $('history-list').innerHTML = '<p class="muted">History and snapshots cleared.</p>';
  announce('History and snapshots cleared');
});

// ---------------------------------------------------------------------------
// Header actions, refresh, locate, export
// ---------------------------------------------------------------------------

$('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());

/** Label the theme switch with where a click takes you. */
function labelThemeToggle() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
  $('toggle-theme').setAttribute('aria-label', label);
  $('toggle-theme').title = label;
}
$('toggle-theme').addEventListener('click', async () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  await setTheme(dark ? 'light' : 'dark');
  labelThemeToggle();
  announce(dark ? 'Light theme' : 'Dark theme');
});
document.addEventListener('click', (e) => {
  const opt = e.target.closest("[data-action='open-options']");
  if (!opt) return;
  // Straight to the right section (Google key, DataForSEO, Bing) instead of the top of Settings.
  if (opt.dataset.section) chrome.tabs.create({ url: chrome.runtime.getURL(`options.html#${opt.dataset.section}`) });
  else chrome.runtime.openOptionsPage();
});

document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-refresh]');
  if (!r) return;
  // The button disappears with the panel's content; keep keyboard focus in the panel (it is not replaced).
  if (r.matches(':focus')) r.closest('[role="tabpanel"]')?.focus();
  const kind = r.dataset.refresh;
  if (kind === 'onpage') loadOnpageAndTechnical(true);
  else if (kind === 'serp') loadSerp(true);
  else if (kind === 'compare') loadCompare(true);
  else if (kind === 'urllist') runUrlList();
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-highlight]');
  if (!el || !currentTab) return;
  try {
    const res = await safeSendTabMessage(currentTab.id, { type: 'HIGHLIGHT', target: JSON.parse(el.dataset.highlight) });
    if (res?.ok && res.hidden) showToast('Found, but hidden on the page (in a menu, slider or closed tab).');
    else if (res?.ok) { if (!IS_PANEL) window.close(); }
    else showToast('Not found on the page any more. Click Refresh to update.');
  } catch (err) {
    showToast(err.message);
  }
});

/** The two house fonts as data URLs, so the downloaded report looks like Needle offline too (about 100 KB). */
async function reportFontCss() {
  const face = async (family, file, extra) => {
    try {
      const buf = new Uint8Array(await (await fetch(chrome.runtime.getURL(`fonts/${file}`))).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return `@font-face { font-family: "${family}"; src: url(data:font/woff2;base64,${btoa(bin)}) format("woff2"); ${extra} font-display: swap; }`;
    } catch { return ''; }
  };
  return (await Promise.all([
    face('Atkinson Hyperlegible Next', 'atkinson-hyperlegible-next-latin.woff2', 'font-weight: 200 800;'),
    face('Martian Mono', 'martian-mono-latin.woff2', 'font-weight: 100 800; font-stretch: 75% 112.5%;')
  ])).join('\n');
}

$('export-audit-header').addEventListener('click', async () => {
  if (!onpageData) return;
  // The tracker's comparison is recorded just after the AI checks: a report made then still has it.
  const ticket = auditTicket();
  await fixTrackerReady;
  if (ticket.stale || !onpageData) return;
  const { theme = 'auto' } = await chrome.storage.sync.get('theme');
  const html = buildHtmlReport({
    url: pageUrl,
    onpage: onpageData,
    technical: technicalData,
    offpage: offpageData,
    geo: geoData,
    health: computeHealthScore(onpageData, technicalData, snippetPx()),
    verdict: computeIndexability(onpageData, technicalData),
    theme,
    version: chrome.runtime.getManifest().version,
    findings: currentFindings,
    rendered: renderedData,
    titleLink: titleLinkModel(),
    homeSignals: homeSignalsNow(),
    vitals: vitalsData && { ...vitalsData, maxKB: imageRules.maxKB },
    missingPage,
    tracker: fixTrackerModel(),
    ...snippetPx(),
    storeLink: await storeUrl(),
    fontCss: await reportFontCss()
  });
  download(`seo-audit-${hostOf(pageUrl) || 'page'}${pathSlug(pageUrl)}-${localDate()}.html`, html, 'text/html');
  showToast('Report downloaded');
});

// ---------------------------------------------------------------------------
// Keyboard shortcuts: 1–6 switch tabs, / jumps to the search field, Esc clears
// page highlights. Single keys can be turned off in Settings (WCAG 2.1.4).
// ---------------------------------------------------------------------------

const TAB_KEYS = { 1: 'onpage', 2: 'technical', 3: 'ai', 4: 'offpage', 5: 'compare', 6: 'serp' };
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('history-panel').hidden) { closeHistory(); return; }
  // Esc clears the marks from anywhere, a text field too; other single keys are typing there.
  if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && currentTab && /^https?:/.test(pageUrl)) {
    safeSendTabMessage(currentTab.id, { type: 'UNHIGHLIGHT_LINKS' }).catch(() => {});
    safeSendTabMessage(currentTab.id, { type: 'UNHIGHLIGHT_HEADINGS' }).catch(() => {});
    safeSendTabMessage(currentTab.id, { type: 'UNHIGHLIGHT_ISSUES' }).catch(() => {});
    ['toggle-links', 'toggle-headings'].forEach((id) => {
      const b = $(id);
      setPageToggle(b, false);
    });
    issuesShown = false;
    setIssuesButton();
    if ($('highlight-count')) $('highlight-count').textContent = '';
    return;
  }
  if (e.target.matches?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!shortcutsOn) return;
  if (TAB_KEYS[e.key]) {
    if (!$('history-panel').hidden) closeHistory();
    selectTab(TAB_KEYS[e.key], { focus: true });
    return;
  }
  if (e.key === '/') {
    const active = tabs.find((t) => t.classList.contains('active'))?.dataset.tab;
    const target = active === 'serp' ? 'serp-keyword' : active === 'compare' ? ($('compare-mode-release').checked ? 'release-host' : $('compare-mode-list').checked ? 'list-urls' : 'compare-keyword') : null;
    if (target) { e.preventDefault(); $(target).focus(); }
  }
});

init();
